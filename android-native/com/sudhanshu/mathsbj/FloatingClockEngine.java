package com.sudhanshu.mathsbj;

import android.content.Context;
import android.os.Build;
import android.os.SystemClock;
import android.provider.Settings;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

final class FloatingClockEngine {
    private static volatile FloatingClockEngine instance;
    private final Context context;
    private JSONObject state;
    private JSONObject settings;
    private final int bootCount;

    static FloatingClockEngine get(Context context) {
        FloatingClockEngine current = instance;
        if (current != null) return current;
        synchronized (FloatingClockEngine.class) {
            if (instance == null) instance = new FloatingClockEngine(context.getApplicationContext());
            return instance;
        }
    }

    private FloatingClockEngine(Context source) {
        context = source;
        state = FloatingClockStore.readState(context);
        settings = FloatingClockStore.readSettings(context);
        long now = SystemClock.elapsedRealtime();
        long lastElapsedMs = state.optLong("nowMs", now);
        bootCount = currentBootCount();
        int savedBootCount = state.optInt("bootCount", bootCount);
        if (lastElapsedMs > now || savedBootCount != bootCount) {
            stopRunningEngines();
        }
        state.remove("bootCount");
        tick(now);
        save();
    }

    synchronized JSONObject getState() {
        tick(SystemClock.elapsedRealtime());
        return copy(state);
    }

    synchronized JSONObject getSettings() {
        return copy(settings);
    }

    synchronized JSONObject updateSettings(JSONObject patch) {
        return updateSettings(patch, true);
    }

    synchronized JSONObject updateSettings(JSONObject patch, boolean persist) {
        JSONObject defaults = copy(settings);
        for (String key : new String[] {
            "sizePct", "compactDigitSizePct", "compactDigitOffsetXDp", "compactDigitOffsetYDp",
            "compactLogoSizePct", "compactLogoVisible", "compactLogoOffsetXDp", "compactLogoOffsetYDp",
            "compactButtonSizePct", "compactButtonOffsetXDp", "compactButtonOffsetYDp",
            "expandedDigitOffsetXDp", "expandedDigitOffsetYDp", "compactWidthDp", "compactHeightDp", "cornerRadiusDp",
            "opacityPct", "theme", "showSeconds", "use24h", "showDate",
            "lockPosition", "snapToEdge", "alertSound", "alertVibrate", "ringSeconds",
            "lastCountdownMs", "presetsMs"
        }) {
            if (patch.has(key)) {
                try { defaults.put(key, patch.get(key)); }
                catch (JSONException error) { throw new IllegalArgumentException("Invalid Floating Clock setting: " + key, error); }
            }
        }
        settings = FloatingClockStore.normalizeSettings(defaults);
        if (persist) persistSettings();
        return copy(settings);
    }

    synchronized JSONObject setVisible(boolean visible) {
        try { state.put("overlayVisible", visible); }
        catch (JSONException error) { throw new IllegalStateException(error); }
        save();
        return getState();
    }

    synchronized JSONObject command(JSONObject command) {
        String type = command.optString("type", "");
        long now = SystemClock.elapsedRealtime();
        tick(now);
        try {
            if ("setMode".equals(type)) {
                String mode = command.optString("mode", "");
                if (!"clock".equals(mode) && !"timer".equals(mode) && !"countdown".equals(mode)) {
                    throw new IllegalArgumentException("Floating Clock mode is invalid.");
                }
                state.put("mode", mode);
            } else if ("timer".equals(type)) {
                timerCommand(command.optString("action", ""), now);
            } else if ("countdown".equals(type)) {
                countdownCommand(command, now);
            } else {
                throw new IllegalArgumentException("Floating Clock command is invalid.");
            }
            save();
            return getState();
        } catch (JSONException error) {
            throw new IllegalStateException("Floating Clock command could not be applied.", error);
        }
    }

    synchronized JSONObject finishCountdown() {
        try {
            JSONObject countdown = state.getJSONObject("countdown");
            if (!countdown.optBoolean("running", false)) return getState();
            countdown.put("running", false);
            countdown.put("endsAtMs", JSONObject.NULL);
            countdown.put("remainingMs", 0L);
            countdown.put("finished", true);
            countdown.put("stopped", true);
            save();
            return getState();
        } catch (JSONException error) {
            throw new IllegalStateException(error);
        }
    }

    synchronized JSONObject stopAll() {
        state = FloatingClockStore.defaultState();
        save();
        return getState();
    }

    synchronized boolean isCountdownRunning() {
        tick(SystemClock.elapsedRealtime());
        return state.optJSONObject("countdown") != null
            && state.optJSONObject("countdown").optBoolean("running", false);
    }

    synchronized boolean shouldRunService() {
        tick(SystemClock.elapsedRealtime());
        JSONObject timer = state.optJSONObject("timer");
        JSONObject countdown = state.optJSONObject("countdown");
        return state.optBoolean("overlayVisible", false)
            || (timer != null && timer.optBoolean("running", false))
            || (countdown != null && countdown.optBoolean("running", false));
    }

    private void timerCommand(String action, long now) throws JSONException {
        JSONObject timer = state.getJSONObject("timer");
        boolean running = timer.optBoolean("running", false);
        boolean toggle = "toggle".equals(action) || "stopOrReset".equals(action);

        if ("restart".equals(action)) {
            timer.put("accumulatedMs", 0L);
            timer.put("startedAtMs", now);
            timer.put("running", true);
            timer.put("stopped", false);
            timer.put("laps", new JSONArray());
        } else if ("compactCycle".equals(action)) {
            if (running) {
                // Keep the stopped value visible, but mark this run complete so
                // the next compact Start begins a fresh run from 00:00.
                timer.put("accumulatedMs", timerElapsed(timer, now));
                timer.put("startedAtMs", JSONObject.NULL);
                timer.put("running", false);
                timer.put("stopped", true);
            } else {
                // Compact Start is always a fresh run. Expanded Pause remains
                // resumable because it uses the separate "pause" action.
                timer.put("accumulatedMs", 0L);
                timer.put("laps", new JSONArray());
                timer.put("startedAtMs", now);
                timer.put("running", true);
                timer.put("stopped", false);
            }
        } else if (toggle && running) {
            timer.put("accumulatedMs", timerElapsed(timer, now));
            timer.put("startedAtMs", JSONObject.NULL);
            timer.put("running", false);
            timer.put("stopped", true);
        } else if ((toggle || "start".equals(action)) && !running) {
            // A completed Stop ends the run; a fresh Start always begins at zero.
            // Pause remains resumable because it does not set the stopped flag.
            if (timer.optBoolean("stopped", false)) {
                timer.put("accumulatedMs", 0L);
                timer.put("laps", new JSONArray());
            }
            timer.put("running", true);
            timer.put("stopped", false);
            timer.put("startedAtMs", now);
        } else if ("pause".equals(action) && running) {
            timer.put("accumulatedMs", timerElapsed(timer, now));
            timer.put("startedAtMs", JSONObject.NULL);
            timer.put("running", false);
            timer.put("stopped", false);
        } else if ("stop".equals(action)) {
            if (running) timer.put("accumulatedMs", timerElapsed(timer, now));
            timer.put("startedAtMs", JSONObject.NULL);
            timer.put("running", false);
            timer.put("stopped", true);
        } else if ("reset".equals(action)) {
            timer.put("running", false);
            timer.put("stopped", false);
            timer.put("startedAtMs", JSONObject.NULL);
            timer.put("accumulatedMs", 0L);
            timer.put("laps", new JSONArray());
        } else if ("lap".equals(action) && running) {
            JSONArray laps = timer.optJSONArray("laps");
            if (laps == null) laps = new JSONArray();
            if (laps.length() < 99) {
                long total = timerElapsed(timer, now);
                JSONObject previous = laps.optJSONObject(laps.length() - 1);
                long previousTotal = previous == null ? 0L : previous.optLong("totalMs", 0L);
                JSONObject lap = new JSONObject();
                lap.put("number", laps.length() + 1);
                lap.put("splitMs", total - previousTotal);
                lap.put("totalMs", total);
                laps.put(lap);
                timer.put("laps", laps);
            }
        } else if (!"start".equals(action) && !"toggle".equals(action)
            && !"compactCycle".equals(action) && !"stopOrReset".equals(action) && !"pause".equals(action)
            && !"stop".equals(action) && !"reset".equals(action) && !"lap".equals(action) && !"restart".equals(action)) {
            throw new IllegalArgumentException("Timer action is invalid.");
        }
    }

    private void countdownCommand(JSONObject command, long now) throws JSONException {
        JSONObject countdown = state.getJSONObject("countdown");
        JSONObject settings = this.settings;
        String action = command.optString("action", "");
        boolean running = countdown.optBoolean("running", false);
        boolean toggle = "toggle".equals(action) || "stopOrReset".equals(action);

        if ("restart".equals(action)) {
            long duration = Math.max(0L, settings.optLong("lastCountdownMs", 0L));
            countdown.put("remainingMs", duration);
            countdown.put("endsAtMs", duration > 0L ? now + duration : JSONObject.NULL);
            countdown.put("running", duration > 0L);
            countdown.put("stopped", false);
            countdown.put("finished", false);
        } else if ("compactCycle".equals(action)) {
            if (running) {
                // Freeze the exact remaining duration so Stop never resets the countdown.
                countdown.put("remainingMs", countdownRemaining(countdown, now));
                countdown.put("endsAtMs", JSONObject.NULL);
                countdown.put("running", false);
                countdown.put("stopped", true);
            } else {
                long remaining = Math.max(0L, countdown.optLong("remainingMs", 0L));
                if (remaining <= 0L) {
                    remaining = Math.max(0L, settings.optLong("lastCountdownMs", 0L));
                }
                if (remaining > 0L) {
                    countdown.put("remainingMs", remaining);
                    countdown.put("endsAtMs", now + remaining);
                    countdown.put("running", true);
                    countdown.put("stopped", false);
                    countdown.put("finished", false);
                }
            }
        } else if ((toggle && running) || ("pause".equals(action) && running) || ("stop".equals(action) && running)) {
            // Pause and Compact Stop both freeze the remaining duration; neither resets it.
            countdown.put("remainingMs", countdownRemaining(countdown, now));
            countdown.put("endsAtMs", JSONObject.NULL);
            countdown.put("running", false);
            countdown.put("stopped", "stop".equals(action));
        } else if ((toggle || "start".equals(action)) && !running) {
            long requestedDuration = Math.max(0L, command.optLong("durationMs", 0L));
            if (requestedDuration > 0L) {
                countdown.put("remainingMs", requestedDuration);
                settings.put("lastCountdownMs", requestedDuration);
                FloatingClockStore.saveSettings(context, settings);
            }
            long remaining = Math.max(0L, countdown.optLong("remainingMs", 0L));
            if (remaining <= 0L) {
                remaining = Math.max(0L, settings.optLong("lastCountdownMs", 0L));
                countdown.put("remainingMs", remaining);
            }
            if (remaining > 0L) {
                countdown.put("endsAtMs", now + remaining);
                countdown.put("remainingMs", remaining);
                countdown.put("running", true);
                countdown.put("stopped", false);
                countdown.put("finished", false);
            }
        } else if ("pause".equals(action) || "stop".equals(action)) {
            countdown.put("endsAtMs", JSONObject.NULL);
            countdown.put("running", false);
        } else if ("reset".equals(action)) {
            countdown.put("running", false);
            countdown.put("endsAtMs", JSONObject.NULL);
            countdown.put("finished", false);
            countdown.put("stopped", false);
            countdown.put("remainingMs", Math.max(0L, settings.optLong("lastCountdownMs", 0L)));
        } else if ("add".equals(action)) {
            long addMs = Math.max(0L, command.optLong("addMs", 0L));
            if (addMs > 0L) {
                if (countdown.optBoolean("running", false)) {
                    countdown.put("endsAtMs", Math.max(now, countdown.optLong("endsAtMs", now)) + addMs);
                } else {
                    countdown.put("remainingMs", countdown.optLong("remainingMs", 0L) + addMs);
                }
                countdown.put("finished", false);
                settings.put("lastCountdownMs", countdown.optBoolean("running", false)
                    ? Math.max(0L, countdown.optLong("endsAtMs", now) - now)
                    : countdown.optLong("remainingMs", 0L));
                FloatingClockStore.saveSettings(context, settings);
            }
        } else if (!"start".equals(action) && !"toggle".equals(action)
            && !"compactCycle".equals(action) && !"stopOrReset".equals(action) && !"pause".equals(action)
            && !"stop".equals(action) && !"reset".equals(action) && !"add".equals(action) && !"restart".equals(action)) {
            throw new IllegalArgumentException("Countdown action is invalid.");
        }
    }

    private void tick(long now) {
        try {
            state.put("nowMs", now);
            state.put("bootCount", bootCount);
        } catch (JSONException error) {
            throw new IllegalStateException("Floating Clock state could not be updated.", error);
        }
    }

    private long timerElapsed(JSONObject timer, long now) {
        long elapsed = timer.optLong("accumulatedMs", 0L);
        if (timer.optBoolean("running", false) && !timer.isNull("startedAtMs")) {
            elapsed += Math.max(0L, now - timer.optLong("startedAtMs", now));
        }
        return Math.max(0L, elapsed);
    }

    private long countdownRemaining(JSONObject countdown, long now) {
        if (countdown.optBoolean("running", false) && !countdown.isNull("endsAtMs")) {
            return Math.max(0L, countdown.optLong("endsAtMs", now) - now);
        }
        return Math.max(0L, countdown.optLong("remainingMs", 0L));
    }

    private void stopRunningEngines() {
        JSONObject timer = state.optJSONObject("timer");
        JSONObject countdown = state.optJSONObject("countdown");
        if (timer != null) {
            try {
                timer.put("running", false);
                timer.put("startedAtMs", JSONObject.NULL);
            } catch (JSONException ignored) {}
        }
        if (countdown != null) {
            try {
                countdown.put("running", false);
                countdown.put("endsAtMs", JSONObject.NULL);
            } catch (JSONException ignored) {}
        }
    }

    private int currentBootCount() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.N) return 0;
        try { return Settings.Global.getInt(context.getContentResolver(), Settings.Global.BOOT_COUNT, 0); }
        catch (RuntimeException error) { return 0; }
    }

    private JSONObject copy(JSONObject value) {
        try { return new JSONObject(value.toString()); }
        catch (JSONException error) { throw new IllegalStateException(error); }
    }

    synchronized void persistSettings() {
        FloatingClockStore.saveSettings(context, settings);
    }

    private void save() { FloatingClockStore.saveState(context, state); }
}
