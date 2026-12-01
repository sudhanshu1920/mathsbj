package com.sudhanshu.mathsbj;

import android.content.Context;
import android.content.SharedPreferences;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

final class FloatingClockStore {
    private static final String PREFS = "math_master_floating_clock_v1";
    private static final String KEY_STATE = "state";
    private static final String KEY_SETTINGS = "settings";

    private FloatingClockStore() {}

    private static SharedPreferences prefs(Context context) {
        return context.getApplicationContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    static JSONObject readState(Context context) {
        try {
            return new JSONObject(prefs(context).getString(KEY_STATE, ""));
        } catch (JSONException | RuntimeException error) {
            return defaultState();
        }
    }

    static JSONObject readSettings(Context context) {
        JSONObject defaults = defaultSettings();
        try {
            JSONObject stored = new JSONObject(prefs(context).getString(KEY_SETTINGS, ""));
            JSONArray presets = stored.optJSONArray("presetsMs");
            defaults.put("sizePct", clamp(stored.optInt("sizePct", 100), 80, 200));
            defaults.put("compactDigitSizePct", clamp(stored.optInt("compactDigitSizePct", 100), 80, 180));
            defaults.put("opacityPct", clamp(stored.optInt("opacityPct", 100), 30, 100));
            defaults.put("theme", validTheme(stored.optString("theme", "auto")));
            defaults.put("showSeconds", stored.optBoolean("showSeconds", true));
            defaults.put("use24h", stored.optBoolean("use24h", false));
            defaults.put("showDate", stored.optBoolean("showDate", false));
            defaults.put("lockPosition", stored.optBoolean("lockPosition", false));
            defaults.put("snapToEdge", stored.optBoolean("snapToEdge", true));
            defaults.put("alertSound", stored.optBoolean("alertSound", true));
            defaults.put("alertVibrate", stored.optBoolean("alertVibrate", true));
            defaults.put("ringSeconds", clamp(stored.optInt("ringSeconds", 20), 5, 120));
            defaults.put("lastCountdownMs", Math.max(0L, stored.optLong("lastCountdownMs", 0L)));
            JSONArray safePresets = new JSONArray();
            if (presets != null) {
                for (int i = 0; i < Math.min(6, presets.length()); i++) {
                    long value = presets.optLong(i, 0L);
                    if (value > 0L) safePresets.put(value);
                }
            }
            defaults.put("presetsMs", safePresets);
            return defaults;
        } catch (JSONException | RuntimeException error) {
            return defaults;
        }
    }

    static void saveState(Context context, JSONObject state) {
        if (!prefs(context).edit().putString(KEY_STATE, state.toString()).commit()) {
            throw new IllegalStateException("Floating Clock state could not be saved.");
        }
    }

    static void saveSettings(Context context, JSONObject settings) {
        if (!prefs(context).edit().putString(KEY_SETTINGS, settings.toString()).commit()) {
            throw new IllegalStateException("Floating Clock settings could not be saved.");
        }
    }

    static JSONObject defaultState() {
        JSONObject state = new JSONObject();
        JSONObject timer = new JSONObject();
        JSONObject countdown = new JSONObject();
        try {
            timer.put("running", false);
            timer.put("stopped", false);
            timer.put("startedAtMs", JSONObject.NULL);
            timer.put("accumulatedMs", 0L);
            timer.put("laps", new JSONArray());
            countdown.put("running", false);
            countdown.put("endsAtMs", JSONObject.NULL);
            countdown.put("remainingMs", 0L);
            countdown.put("finished", false);
            countdown.put("stopped", false);
            state.put("mode", "clock");
            state.put("timer", timer);
            state.put("countdown", countdown);
            state.put("nowMs", android.os.SystemClock.elapsedRealtime());
            state.put("overlayVisible", false);
        } catch (JSONException ignored) {
            // JSONObject keys and values above are fixed and always valid.
        }
        return state;
    }

    static JSONObject defaultSettings() {
        JSONObject settings = new JSONObject();
        try {
            settings.put("sizePct", 100);
            settings.put("compactDigitSizePct", 100);
            settings.put("opacityPct", 100);
            settings.put("theme", "auto");
            settings.put("showSeconds", true);
            settings.put("use24h", false);
            settings.put("showDate", false);
            settings.put("lockPosition", false);
            settings.put("snapToEdge", true);
            settings.put("alertSound", true);
            settings.put("alertVibrate", true);
            settings.put("ringSeconds", 20);
            settings.put("lastCountdownMs", 0L);
            settings.put("presetsMs", new JSONArray());
        } catch (JSONException ignored) {
            // JSONObject keys and values above are fixed and always valid.
        }
        return settings;
    }

    private static int clamp(int value, int minimum, int maximum) {
        return Math.max(minimum, Math.min(maximum, value));
    }

    private static String validTheme(String value) {
        return "dark".equals(value) || "light".equals(value) || "accent".equals(value) ? value : "auto";
    }
}
