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
    private static final String KEY_COMPACT_LAYOUT_VERSION = "compact_layout_version";

    private FloatingClockStore() {}

    private static SharedPreferences prefs(Context context) {
        return context.getApplicationContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    static JSONObject readState(Context context) {
        try {
            JSONObject stored = new JSONObject(prefs(context).getString(KEY_STATE, ""));
            if (stored.optJSONObject("timer") == null || stored.optJSONObject("countdown") == null) {
                return defaultState();
            }
            return stored;
        } catch (JSONException | RuntimeException error) {
            return defaultState();
        }
    }

    static JSONObject readSettings(Context context) {
        SharedPreferences preferences = prefs(context);
        try {
            JSONObject stored = new JSONObject(preferences.getString(KEY_SETTINGS, ""));
            if (preferences.getInt(KEY_COMPACT_LAYOUT_VERSION, 0) < 1) {
                // The former 184dp/38dp defaults created a permanently wide,
                // shallow compact pill. Migrate only those untouched defaults.
                boolean legacyCompactDefaults = stored.optInt("compactWidthDp", 184) == 184
                    && stored.optInt("compactHeightDp", 38) == 38;
                if (legacyCompactDefaults) {
                    stored.put("compactWidthDp", 144);
                    stored.put("compactHeightDp", 40);
                }
                preferences.edit()
                    .putString(KEY_SETTINGS, stored.toString())
                    .putInt(KEY_COMPACT_LAYOUT_VERSION, 1)
                    .apply();
            }
            return normalizeSettings(stored);
        } catch (JSONException | RuntimeException error) {
            return defaultSettings();
        }
    }

    static JSONObject normalizeSettings(JSONObject stored) {
        JSONObject defaults = defaultSettings();
        if (stored == null) return defaults;
        try {
            JSONArray presets = stored.optJSONArray("presetsMs");
            defaults.put("sizePct", clamp(stored.optInt("sizePct", 100), 50, 220));
            defaults.put("compactDigitSizePct", clamp(stored.optInt("compactDigitSizePct", 100), 40, 350));
            defaults.put("compactLogoSizePct", clamp(stored.optInt("compactLogoSizePct", 100), 60, 180));
            defaults.put("compactLogoVisible", stored.optBoolean("compactLogoVisible", true));
            defaults.put("compactLogoOffsetXDp", clamp(stored.optInt("compactLogoOffsetXDp", 0), -48, 48));
            defaults.put("compactLogoOffsetYDp", clamp(stored.optInt("compactLogoOffsetYDp", 0), -24, 24));
            defaults.put("compactButtonSizePct", clamp(stored.optInt("compactButtonSizePct", 100), 60, 180));
            defaults.put("compactButtonOffsetXDp", clamp(stored.optInt("compactButtonOffsetXDp", 0), -120, 120));
            defaults.put("compactButtonOffsetYDp", clamp(stored.optInt("compactButtonOffsetYDp", 0), -60, 60));
            defaults.put("compactDigitOffsetXDp", clamp(stored.optInt("compactDigitOffsetXDp", 0), -120, 120));
            defaults.put("compactDigitOffsetYDp", clamp(stored.optInt("compactDigitOffsetYDp", 0), -60, 60));
            defaults.put("expandedDigitOffsetXDp", clamp(stored.optInt("expandedDigitOffsetXDp", 0), -120, 120));
            defaults.put("expandedDigitOffsetYDp", clamp(stored.optInt("expandedDigitOffsetYDp", 0), -60, 60));
            defaults.put("compactWidthDp", clamp(stored.optInt("compactWidthDp", 144), 80, 420));
            defaults.put("compactHeightDp", clamp(stored.optInt("compactHeightDp", 40), 24, 160));
            defaults.put("cornerRadiusDp", clamp(stored.optInt("cornerRadiusDp", 32), 0, 80));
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
        } catch (JSONException | RuntimeException error) {
            return defaultSettings();
        }
        return defaults;
    }

    static void saveState(Context context, JSONObject state) {
        // SharedPreferences.apply() updates the in-memory snapshot immediately and
        // persists asynchronously, keeping timer/button interactions off disk I/O.
        prefs(context).edit().putString(KEY_STATE, state.toString()).apply();
    }

    static void saveSettings(Context context, JSONObject settings) {
        JSONObject safeSettings = normalizeSettings(settings);
        prefs(context).edit().putString(KEY_SETTINGS, safeSettings.toString()).apply();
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
            settings.put("compactLogoSizePct", 100);
            settings.put("compactLogoVisible", true);
            settings.put("compactLogoOffsetXDp", 0);
            settings.put("compactLogoOffsetYDp", 0);
            settings.put("compactButtonSizePct", 100);
            settings.put("compactButtonOffsetXDp", 0);
            settings.put("compactButtonOffsetYDp", 0);
            settings.put("compactDigitOffsetXDp", 0);
            settings.put("compactDigitOffsetYDp", 0);
            settings.put("expandedDigitOffsetXDp", 0);
            settings.put("expandedDigitOffsetYDp", 0);
            settings.put("compactWidthDp", 144);
            settings.put("compactHeightDp", 40);
            settings.put("cornerRadiusDp", 32);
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
