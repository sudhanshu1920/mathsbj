package com.sudhanshu.mathsbj;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.app.NotificationManager;
import android.app.admin.DevicePolicyManager;
import android.telecom.TelecomManager;
import android.app.AppOpsManager;
import android.app.usage.UsageEvents;
import android.app.usage.UsageStats;
import android.app.usage.UsageStatsManager;
import android.content.Context;
import android.content.ComponentName;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.ApplicationInfo;
import android.content.pm.PackageManager;
import android.nfc.NfcAdapter;
import android.net.Uri;
import android.os.Build;
import android.os.Process;
import android.os.PowerManager;

import androidx.core.app.NotificationManagerCompat;
import android.os.SystemClock;
import android.provider.Settings;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;

import org.json.JSONArray;
import org.json.JSONException;

import java.util.ArrayList;
import java.util.Calendar;
import java.util.Collections;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TimeZone;

public final class StudyModeManager {
    private static final String PREFS = "math_master_study_mode";
    private static final String KEY_ENABLED = "enabled";
    private static final String KEY_PRO_ENABLED = "proStrictModeEnabled";
    private static volatile Set<String> strictExemptPackagesCache = Collections.emptySet();
    private static volatile long strictExemptPackagesCacheAtElapsedMs = 0L;
    private static volatile String strictStudyAllowlistRaw;
    private static volatile Set<String> strictStudyAllowlistCache = Collections.emptySet();
    private static final String KEY_PACKAGES = "selectedPackages";
    private static final String KEY_STUDY_PACKAGES = "studyAppPackages";
    private static final String KEY_REMINDER_INTERVAL_MINUTES = "reminderIntervalMinutes";
    private static final String KEY_SCREEN_TIME_ISLAND_ENABLED = "screenTimeIslandEnabled";
    private static final String KEY_SCREEN_TIME_ISLAND_INTERVAL_MINUTES = "screenTimeIslandIntervalMinutes";
    private static final String KEY_REMINDER_USAGE_MS = "reminderUsageMs";
    private static final String KEY_PENDING_REMINDER_ID = "pendingReminderId";
    private static final String KEY_PENDING_REMINDER_PACKAGE = "pendingReminderPackage";
    private static final String KEY_OPEN_STUDY_APPS_PICKER = "openStudyAppsPicker";
    private static final int DEFAULT_REMINDER_INTERVAL_MINUTES = 2;
    private static final int DEFAULT_SCREEN_TIME_ISLAND_INTERVAL_MINUTES = 5;
    private static volatile Set<String> periodicReminderSystemPackagesCache = Collections.emptySet();
    private static volatile long periodicReminderSystemPackagesCacheAtElapsedMs = 0L;
    private static final String KEY_QUOTE_DECK = "motivationalQuoteDeck";
    private static final String KEY_LAST_QUOTE = "lastMotivationalQuote";
    private static final String KEY_POPUP_THEME = "popupTheme";
    private static final String KEY_POPUP_MODE = "popupMode";
    private static final String KEY_DAYS = "selectedDays";
    private static final String KEY_APPLIED = "appliedPackages";
    private static final String KEY_LAST_STATE = "lastAppliedState";
    private static final String KEY_ACCESSIBILITY_DISCLOSURE_CONSENT = "accessibilityDisclosureConsent";
    private static final String ACTION_BOUNDARY = "com.sudhanshu.mathsbj.STUDY_MODE_BOUNDARY";
    private static final String ACTION_SESSION_BOUNDARY = "com.sudhanshu.mathsbj.STUDY_MODE_SESSION_BOUNDARY";
    private static final String ACTION_FOCUS_SERVICE_RECOVERY = "com.sudhanshu.mathsbj.STUDY_MODE_FOCUS_SERVICE_RECOVERY";
    private static final String ACTION_LIMIT_BOUNDARY = "com.sudhanshu.mathsbj.STUDY_MODE_LIMIT_BOUNDARY";
    private static final String KEY_FOCUS_RECOVERY_ALARM_AT_WALL_MS = "focusRecoveryAlarmAtWallMs";
    private static final String KEY_USAGE_LIMIT_ENABLED = "usageLimitEnabled";
    private static final String KEY_USAGE_LIMIT_DAILY_MINUTES = "usageLimitDailyMinutes";
    private static final String KEY_PAUSE_BEFORE_OPEN_ENABLED = "pauseBeforeOpenEnabled";
    private static final String KEY_USAGE_LIMIT_UNLOCK_WINDOW_MINUTES = "usageLimitUnlockWindowMinutes";
    private static final String KEY_USAGE_LIMIT_LOCK_UNTIL_MS = "usageLimitLockUntilMs";
    private static final String KEY_USAGE_LIMIT_LOCK_DAY_KEY = "usageLimitLockDayKey";
    private static final String KEY_USAGE_LIMIT_UNLOCK_UNTIL_MS = "usageLimitUnlockUntilMs";
    private static final String KEY_USAGE_LIMIT_HEADS_UP_10_DAY_KEY = "usageLimitHeadsUp10DayKey";
    private static final String KEY_USAGE_LIMIT_HEADS_UP_2_DAY_KEY = "usageLimitHeadsUp2DayKey";
    private static final String KEY_USAGE_LIMIT_ONBOARDING_DONE = "usageLimitOnboardingDone";
    private static final String KEY_USAGE_LIMIT_BASELINE_MINUTES = "usageLimitBaselineMinutes";
    private static final String KEY_USAGE_LIMIT_SNAPSHOT_USAGE_MS = "usageLimitSnapshotUsageMs";
    private static final String KEY_USAGE_LIMIT_SNAPSHOT_DAY_KEY = "usageLimitSnapshotDayKey";
    private static final String KEY_USAGE_LIMIT_SNAPSHOT_AT_MS = "usageLimitSnapshotAtMs";
    private static final String KEY_NFC_UNLOCK_ENABLED = "nfcUnlockEnabled";
    private static final String KEY_NFC_TAG_MODE = "nfcTagMode";
    private static final String KEY_NFC_TAG_SALT = "nfcTagSalt";
    private static final String KEY_NFC_TAG_ID_HASH = "nfcTagIdHash";
    private static final String KEY_NFC_REGISTERED_AT_MS = "nfcRegisteredAtMs";
    private static final String KEY_REEL_LIMIT_ENABLED = "reelLimitEnabled";
    private static final String KEY_REEL_LIMIT_DAILY_COUNT = "reelLimitDailyCount";
    private static final String KEY_REEL_COUNT = "reelCount";
    private static final String KEY_REEL_COUNT_DAY_KEY = "reelCountDayKey";
    private static final String KEY_REEL_LOCK_UNTIL_MS = "reelLockUntilMs";
    private static final String KEY_REEL_LOCK_DAY_KEY = "reelLockDayKey";
    private static final String ACTION_REEL_BOUNDARY = "com.sudhanshu.mathsbj.STUDY_MODE_REEL_BOUNDARY";
    private static final long FOCUS_RECOVERY_ALARM_DELAY_MS = 1200L;
    private static final long FOCUS_RECOVERY_PENDING_WINDOW_MS = 15_000L;
    private static final int ALARM_REQUEST_CODE = 9527;
    private static final int ALARM_BACKUP_REQUEST_CODE = 9528;
    private static final int SESSION_ALARM_REQUEST_CODE = 9529;
    private static final int FOCUS_RECOVERY_ALARM_REQUEST_CODE = 9530;
    private static final int LIMIT_BOUNDARY_ALARM_REQUEST_CODE = 9531;
    private static final int REEL_BOUNDARY_ALARM_REQUEST_CODE = 9532;
    private static final int FOCUS_NOTIFICATION_ID = 9528;

    public static final String REASON_NONE = StudyModeLimitPolicy.REASON_NONE;
    public static final String REASON_SCHEDULE = StudyModeLimitPolicy.REASON_SCHEDULE;
    public static final String REASON_SESSION = StudyModeLimitPolicy.REASON_SESSION;
    public static final String REASON_USAGE_LIMIT = StudyModeLimitPolicy.REASON_USAGE_LIMIT;
    public static final String REASON_REEL_LIMIT = "reel_limit";

    private StudyModeManager() {}

    private static volatile StudyModeSessionStore sessionStoreInstance;
    private static final Object SESSION_STORE_LOCK = new Object();

    private static StudyModeSessionStore sessionStore(Context context) {
        StudyModeSessionStore current = sessionStoreInstance;
        if (current != null) return current;
        synchronized (SESSION_STORE_LOCK) {
            if (sessionStoreInstance == null) {
                sessionStoreInstance = new StudyModeSessionStore(context.getApplicationContext());
            }
            return sessionStoreInstance;
        }
    }

    private static SharedPreferences prefs(Context context) {
        return context.getApplicationContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    public static boolean hasAccessibilityDisclosureConsent(Context context) {
        return prefs(context).getBoolean(KEY_ACCESSIBILITY_DISCLOSURE_CONSENT, false);
    }

    public static void recordAccessibilityDisclosureConsent(Context context) {
        boolean saved = prefs(context).edit()
            .putBoolean(KEY_ACCESSIBILITY_DISCLOSURE_CONSENT, true)
            .commit();
        if (!saved) throw new IllegalStateException("Unable to save Accessibility disclosure consent.");
    }

    public static boolean isEnabled(Context context) {
        return prefs(context).getBoolean(KEY_ENABLED, false);
    }

    /** Persisted Pro selection is never effective while the Study Mode master switch is off. */
    public static boolean isProEnabled(Context context) {
        return context != null && isEnabled(context)
            && prefs(context).getBoolean(KEY_PRO_ENABLED, false);
    }

    /** The strict allowlist is enforced only during an active Study Mode schedule/session. */
    public static boolean isProStrictModeActive(Context context) {
        return context != null && isProEnabled(context)
            && (isScheduleActive(context) || isSessionActive(context));
    }

    public static synchronized void setProEnabled(Context context, boolean enabled) {
        if (context == null) throw new IllegalArgumentException("Study Mode context is unavailable.");
        if (enabled && !isEnabled(context)) {
            throw new IllegalArgumentException("Turn Study Mode on before enabling PRO.");
        }
        if (!prefs(context).edit().putBoolean(KEY_PRO_ENABLED, enabled).commit()) {
            throw new IllegalStateException("PRO setting could not be saved locally.");
        }
        StudyModeFocusService.onProModeChanged();
        reconcile(context);
    }

    public static int getStartHour(Context context) { return prefs(context).getInt("startHour", 9); }
    public static int getStartMinute(Context context) { return prefs(context).getInt("startMinute", 0); }
    public static int getEndHour(Context context) { return prefs(context).getInt("endHour", 18); }
    public static int getEndMinute(Context context) { return prefs(context).getInt("endMinute", 0); }

    public static int getReminderIntervalMinutes(Context context) {
        int value = prefs(context).getInt(KEY_REMINDER_INTERVAL_MINUTES, DEFAULT_REMINDER_INTERVAL_MINUTES);
        return StudyModeUsageAccumulator.isValidInterval(value) ? value : DEFAULT_REMINDER_INTERVAL_MINUTES;
    }

    public static synchronized void setReminderIntervalMinutes(Context context, int value) {
        if (!StudyModeUsageAccumulator.isValidInterval(value)) {
            throw new IllegalArgumentException("Reminder interval must be an integer from 1 to 10 minutes.");
        }
        if (!prefs(context).edit().putInt(KEY_REMINDER_INTERVAL_MINUTES, value)
            .putLong(KEY_REMINDER_USAGE_MS, 0L).commit()) {
            throw new IllegalStateException("Reminder interval could not be saved.");
        }
        StudyModeFocusService.onReminderIntervalChanged(context, value);
    }

    public static boolean isScreenTimeIslandEnabled(Context context) {
        return prefs(context).getBoolean(KEY_SCREEN_TIME_ISLAND_ENABLED, true);
    }

    public static int getScreenTimeIslandIntervalMinutes(Context context) {
        int value = prefs(context).getInt(
            KEY_SCREEN_TIME_ISLAND_INTERVAL_MINUTES, DEFAULT_SCREEN_TIME_ISLAND_INTERVAL_MINUTES);
        return StudyModeUsageAccumulator.isValidInterval(value)
            ? value : DEFAULT_SCREEN_TIME_ISLAND_INTERVAL_MINUTES;
    }

    public static synchronized void setScreenTimeIsland(Context context, boolean enabled, int minutes) {
        if (context == null) throw new IllegalArgumentException("Study Mode context is unavailable.");
        if (!StudyModeUsageAccumulator.isValidInterval(minutes)) {
            throw new IllegalArgumentException("Screen Time Island interval must be an integer from 1 to 10 minutes.");
        }
        if (!prefs(context).edit()
            .putBoolean(KEY_SCREEN_TIME_ISLAND_ENABLED, enabled)
            .putInt(KEY_SCREEN_TIME_ISLAND_INTERVAL_MINUTES, minutes)
            .commit()) {
            throw new IllegalStateException("Screen Time Island settings could not be saved.");
        }
        StudyModeFocusService.onScreenTimeIslandSettingsChanged(context);
    }

    public static long getReminderUsageMs(Context context) {
        return Math.max(0L, prefs(context).getLong(KEY_REMINDER_USAGE_MS, 0L));
    }

    public static void saveReminderUsageMs(Context context, long value) {
        prefs(context).edit().putLong(KEY_REMINDER_USAGE_MS, Math.max(0L, value)).apply();
    }

    public static void clearReminderUsageMs(Context context) {
        prefs(context).edit().putLong(KEY_REMINDER_USAGE_MS, 0L).apply();
    }

    public static void savePendingPeriodicReminder(Context context, String reminderId, String packageName) {
        if (reminderId == null || reminderId.isEmpty() || packageName == null || packageName.isEmpty()) return;
        prefs(context).edit()
            .putString(KEY_PENDING_REMINDER_ID, reminderId)
            .putString(KEY_PENDING_REMINDER_PACKAGE, packageName)
            .commit();
    }

    public static String getPendingPeriodicReminderId(Context context) {
        return prefs(context).getString(KEY_PENDING_REMINDER_ID, "");
    }

    public static String getPendingPeriodicReminderPackage(Context context) {
        return prefs(context).getString(KEY_PENDING_REMINDER_PACKAGE, "");
    }

    public static void clearPendingPeriodicReminder(Context context) {
        prefs(context).edit()
            .remove(KEY_PENDING_REMINDER_ID)
            .remove(KEY_PENDING_REMINDER_PACKAGE)
            .commit();
    }

    /** Launch the existing app shell and carry a one-shot request to its Study Apps picker. */
    public static boolean openStudyAppsSelection(Context context) {
        if (context == null) return false;
        try {
            Intent launch = context.getPackageManager().getLaunchIntentForPackage(context.getPackageName());
            if (launch == null || launch.getComponent() == null
                || !context.getPackageName().equals(launch.getComponent().getPackageName())) return false;
            if (!prefs(context).edit().putBoolean(KEY_OPEN_STUDY_APPS_PICKER, true).commit()) return false;
            launch.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK
                | Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP);
            context.startActivity(launch);
            return true;
        } catch (Exception error) {
            prefs(context).edit().putBoolean(KEY_OPEN_STUDY_APPS_PICKER, false).apply();
            return false;
        }
    }

    public static boolean consumeOpenStudyAppsPickerRequest(Context context) {
        SharedPreferences preferences = prefs(context);
        boolean requested = preferences.getBoolean(KEY_OPEN_STUDY_APPS_PICKER, false);
        if (!requested) return false;
        return preferences.edit().putBoolean(KEY_OPEN_STUDY_APPS_PICKER, false).commit();
    }

    /** Study Apps are a separate allowlist; blocked/session packages always win. */
    private static Set<String> getStrictExemptPackages(Context context) {
        long now = SystemClock.elapsedRealtime();
        Set<String> cached = strictExemptPackagesCache;
        if (strictExemptPackagesCacheAtElapsedMs > 0L
            && now - strictExemptPackagesCacheAtElapsedMs < 60_000L) return cached;
        synchronized (StudyModeManager.class) {
            now = SystemClock.elapsedRealtime();
            if (strictExemptPackagesCacheAtElapsedMs > 0L
                && now - strictExemptPackagesCacheAtElapsedMs < 60_000L) {
                return strictExemptPackagesCache;
            }
            Set<String> exempt = getProtectedPackages(context);
            Collections.addAll(exempt,
                "com.android.intentresolver",
                "com.google.android.documentsui",
                "com.android.documentsui");
            strictExemptPackagesCache = Collections.unmodifiableSet(exempt);
            strictExemptPackagesCacheAtElapsedMs = now;
            return strictExemptPackagesCache;
        }
    }

    public static void invalidateStrictExemptPackageCache() {
        synchronized (StudyModeManager.class) {
            strictExemptPackagesCache = Collections.emptySet();
            strictExemptPackagesCacheAtElapsedMs = 0L;
        }
    }

    private static Set<String> getStrictStudyAllowlist(Context context) {
        String raw = prefs(context).getString(KEY_STUDY_PACKAGES, "[]");
        if (raw.equals(strictStudyAllowlistRaw)) return strictStudyAllowlistCache;
        synchronized (StudyModeManager.class) {
            raw = prefs(context).getString(KEY_STUDY_PACKAGES, "[]");
            if (raw.equals(strictStudyAllowlistRaw)) return strictStudyAllowlistCache;
            Set<String> allowed = new HashSet<>(getSelectedStudyAppPackages(context));
            strictStudyAllowlistCache = Collections.unmodifiableSet(allowed);
            strictStudyAllowlistRaw = prefs(context).getString(KEY_STUDY_PACKAGES, "[]");
            return strictStudyAllowlistCache;
        }
    }

    public static boolean isSelectedStudyAppPackage(Context context, String packageName) {
        if (!isVisibleApplication(context, packageName)
            || getEnforcedPackages(context).contains(packageName)) return false;
        try {
            JSONArray values = new JSONArray(prefs(context).getString(KEY_STUDY_PACKAGES, "[]"));
            for (int i = 0; i < values.length(); i++) {
                if (packageName.equals(values.optString(i, ""))) return true;
            }
        } catch (JSONException ignored) {
            // Corrupt Study Apps data fails closed: treat the app as non-study.
        }
        return false;
    }

    /**
     * Exempt transient Android system surfaces, the current Home app and keyboard.
     * Settings is intentionally not globally exempt.
     */
    public static boolean isPeriodicReminderExemptPackage(Context context, String packageName) {
        if (context == null || packageName == null || packageName.isEmpty()
            || context.getPackageName().equals(packageName)) return true;
        if ("com.android.systemui".equals(packageName)
            || "com.android.permissioncontroller".equals(packageName)
            || "com.google.android.permissioncontroller".equals(packageName)
            || "com.android.packageinstaller".equals(packageName)
            || "com.google.android.packageinstaller".equals(packageName)
            || "com.android.intentresolver".equals(packageName)
            || "com.google.android.documentsui".equals(packageName)
            || "com.android.documentsui".equals(packageName)) return true;
        return getPeriodicReminderSystemPackages(context).contains(packageName);
    }

    private static Set<String> getPeriodicReminderSystemPackages(Context context) {
        long now = SystemClock.elapsedRealtime();
        Set<String> cached = periodicReminderSystemPackagesCache;
        if (periodicReminderSystemPackagesCacheAtElapsedMs > 0L
            && now - periodicReminderSystemPackagesCacheAtElapsedMs < 5L * 60L * 1000L) return cached;
        synchronized (StudyModeManager.class) {
            now = SystemClock.elapsedRealtime();
            if (periodicReminderSystemPackagesCacheAtElapsedMs > 0L
                && now - periodicReminderSystemPackagesCacheAtElapsedMs < 5L * 60L * 1000L) {
                return periodicReminderSystemPackagesCache;
            }
            Set<String> resolvedPackages = new HashSet<>();
            try {
                Intent home = new Intent(Intent.ACTION_MAIN);
                home.addCategory(Intent.CATEGORY_HOME);
                android.content.pm.PackageManager pm = context.getPackageManager();
                android.content.pm.ResolveInfo resolved = Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU
                    ? pm.resolveActivity(home, android.content.pm.PackageManager.ResolveInfoFlags.of(0L))
                    : pm.resolveActivity(home, 0);
                if (resolved != null && resolved.activityInfo != null) {
                    resolvedPackages.add(resolved.activityInfo.packageName);
                }
            } catch (RuntimeException ignored) {}
            try {
                String inputMethod = Settings.Secure.getString(
                    context.getContentResolver(), Settings.Secure.DEFAULT_INPUT_METHOD);
                if (inputMethod != null) {
                    int separator = inputMethod.indexOf('/');
                    if (separator > 0) resolvedPackages.add(inputMethod.substring(0, separator));
                }
            } catch (RuntimeException ignored) {}
            periodicReminderSystemPackagesCache = Collections.unmodifiableSet(resolvedPackages);
            periodicReminderSystemPackagesCacheAtElapsedMs = now;
            return periodicReminderSystemPackagesCache;
        }
    }

    public static Set<Integer> getSelectedDays(Context context) {
        Set<Integer> result = new HashSet<>();
        JSONArray values;
        try {
            values = new JSONArray(prefs(context).getString(KEY_DAYS, "[1,2,3,4,5,6]"));
            for (int i = 0; i < values.length(); i++) {
                int day = values.optInt(i, -1);
                if (day >= 1 && day <= 7) result.add(day);
            }
        } catch (JSONException ignored) {
            return result;
        }
        return result;
    }

    public static List<String> getSelectedPackages(Context context) {
        List<String> result = new ArrayList<>();
        JSONArray values;
        try {
            values = new JSONArray(prefs(context).getString(KEY_PACKAGES, "[]"));
            Set<String> seen = new HashSet<>();
            for (int i = 0; i < values.length(); i++) {
                String name = values.optString(i, "");
                if (!name.isEmpty() && seen.add(name) && isInstalledSelectablePackage(context, name)) {
                    result.add(name);
                }
            }
        } catch (JSONException ignored) {
            return result;
        }
        if (result.size() != valuesLength(prefs(context).getString(KEY_PACKAGES, "[]"))) {
            saveStringArray(prefs(context), KEY_PACKAGES, result);
        }
        Collections.sort(result);
        return result;
    }


    /**
     * Study Apps are a separate quick-launch collection. Blocked packages always
     * win if older/corrupt preferences contain the same package in both lists.
     */
    public static synchronized List<String> getSelectedStudyAppPackages(Context context) {
        SharedPreferences preferences = prefs(context);
        String raw = preferences.getString(KEY_STUDY_PACKAGES, "[]");
        List<String> result = new ArrayList<>();
        Set<String> seen = new HashSet<>();
        Set<String> blocked = new HashSet<>(getSelectedPackages(context));
        blocked.addAll(getEnforcedPackages(context));
        try {
            JSONArray values = new JSONArray(raw);
            for (int i = 0; i < values.length(); i++) {
                String packageName = values.optString(i, "");
                if (!packageName.isEmpty() && seen.add(packageName)
                    && !blocked.contains(packageName)
                    && isInstalledSelectablePackage(context, packageName)) {
                    result.add(packageName);
                }
            }
        } catch (JSONException ignored) {
            // A corrupt shortcut list must never affect the authoritative block list.
        }
        Collections.sort(result);
        if (!raw.equals(toJson(result))) {
            preferences.edit().putString(KEY_STUDY_PACKAGES, toJson(result)).commit();
        }
        return result;
    }

    public static synchronized void savePopupAppearance(Context context, String theme, String mode) {
        String[] allowedThemes = {
            "arctic-blue", "deep-space", "titanium-silver", "midnight-violet", "sapphire",
            "ocean-cyan", "emerald-glass", "aurora", "soft-rose", "sunset-gold",
            "graphite", "pearl-white", "indigo", "forest", "mint"
        };
        boolean validTheme = false;
        if (theme != null) {
            for (String value : allowedThemes) if (value.equals(theme)) validTheme = true;
        }
        if (!validTheme || !("dark".equals(mode) || "light".equals(mode))) return;
        prefs(context).edit()
            .putString(KEY_POPUP_THEME, theme)
            .putString(KEY_POPUP_MODE, mode)
            .apply();
    }

    public static synchronized String getNextMotivationalQuote(Context context) {
        String[] quotes = {
            "आज की मेहनत, कल की सफलता बनेगी।",
            "सपने पूरे करने हैं तो पढ़ाई से दोस्ती करो।",
            "हर मिनट की पढ़ाई तुम्हें मंज़िल के करीब ले जाती है।",
            "खुद पर विश्वास रखो, तुम कर सकते हो!",
            "आज थोड़ा और पढ़ लो, कल खुद पर गर्व होगा।",
            "मोबाइल नहीं, अपने सपनों पर ध्यान दो।",
            "सफलता का रास्ता अनुशासन से होकर जाता है।",
            "एकाग्रता ही सफलता की सबसे बड़ी ताकत है।",
            "हार मत मानो, तुम्हारी मेहनत रंग लाएगी।",
            "पढ़ाई आज की, सफलता कल की।",
            "हर छोटा प्रयास बड़े परिणाम की शुरुआत है।",
            "अपने लक्ष्य को याद करो और आगे बढ़ते रहो।",
            "समय की कदर करो, यही सफलता की चाबी है।",
            "आज का फोकस ही कल का भविष्य बनाएगा।",
            "तुम्हारा मुकाबला किसी और से नहीं, खुद से है।",
            "हर दिन थोड़ा बेहतर बनो, सफलता जरूर मिलेगी।",
            "मेहनत कभी बेकार नहीं जाती।",
            "अपने लक्ष्य पर ध्यान दो, मंज़िल करीब है।",
            "आज का समय तुम्हारे भविष्य की नींव है।",
            "रुकना नहीं है, बस लगातार आगे बढ़ते रहना है।"
        };
        SharedPreferences preferences = prefs(context);
        List<Integer> deck = new ArrayList<>();
        int last = preferences.getInt(KEY_LAST_QUOTE, -1);
        try {
            JSONArray saved = new JSONArray(preferences.getString(KEY_QUOTE_DECK, "[]"));
            Set<Integer> seen = new HashSet<>();
            for (int i = 0; i < saved.length(); i++) {
                int value = saved.optInt(i, -1);
                if (value >= 0 && value < quotes.length && value != last && seen.add(value)) deck.add(value);
            }
        } catch (JSONException ignored) {
            deck.clear();
        }
        if (deck.isEmpty()) {
            for (int i = 0; i < quotes.length; i++) if (i != last) deck.add(i);
            Collections.shuffle(deck);
        }
        int next = deck.remove(deck.size() - 1);
        JSONArray remaining = new JSONArray();
        for (Integer value : deck) remaining.put(value);
        preferences.edit()
            .putString(KEY_QUOTE_DECK, remaining.toString())
            .putInt(KEY_LAST_QUOTE, next)
            .commit();
        return quotes[next];
    }

    public static boolean launchStudyApp(Context context, String packageName) {
        if (packageName == null || !getSelectedStudyAppPackages(context).contains(packageName)) return false;
        if (getSelectedPackages(context).contains(packageName)
            || getEnforcedPackages(context).contains(packageName)
            || !isInstalledSelectablePackage(context, packageName)) return false;
        try {
            Intent launch = context.getPackageManager().getLaunchIntentForPackage(packageName);
            if (launch == null || launch.getComponent() == null
                || !packageName.equals(launch.getComponent().getPackageName())) return false;
            launch.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_RESET_TASK_IF_NEEDED);
            context.startActivity(launch);
            return true;
        } catch (Exception error) {
            return false;
        }
    }

    private static int valuesLength(String raw) {
        try { return new JSONArray(raw).length(); }
        catch (JSONException ignored) { return -1; }
    }

    private static void saveStringArray(SharedPreferences preferences, String key, List<String> values) {
        JSONArray array = new JSONArray();
        for (String value : values) array.put(value);
        preferences.edit().putString(key, array.toString()).apply();
    }

    public static Set<String> getProtectedPackages(Context context) {
        Set<String> protectedPackages = new HashSet<>();
        Collections.addAll(protectedPackages,
            context.getPackageName(),
            "com.android.phone",
            "com.android.server.telecom",
            "com.android.emergency",
            "com.android.settings",
            "com.android.systemui",
            "com.android.permissioncontroller",
            "com.google.android.permissioncontroller",
            "com.android.packageinstaller",
            "com.google.android.packageinstaller",
            "com.google.android.dialer",
            "com.android.dialer",
            "com.google.android.gms");

        try {
            TelecomManager telecom = (TelecomManager) context.getSystemService(Context.TELECOM_SERVICE);
            String defaultDialer = telecom == null ? null : telecom.getDefaultDialerPackage();
            if (defaultDialer != null) protectedPackages.add(defaultDialer);
        } catch (Exception ignored) {}

        try {
            Intent homeIntent = new Intent(Intent.ACTION_MAIN);
            homeIntent.addCategory(Intent.CATEGORY_HOME);
            android.content.pm.PackageManager pm = context.getPackageManager();
            android.content.pm.ResolveInfo home = Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU
                ? pm.resolveActivity(homeIntent, android.content.pm.PackageManager.ResolveInfoFlags.of(0L))
                : pm.resolveActivity(homeIntent, 0);
            if (home != null && home.activityInfo != null) {
                protectedPackages.add(home.activityInfo.packageName);
            }
        } catch (Exception ignored) {}

        try {
            String inputMethod = android.provider.Settings.Secure.getString(
                context.getContentResolver(), android.provider.Settings.Secure.DEFAULT_INPUT_METHOD);
            if (inputMethod != null) {
                int separator = inputMethod.indexOf('/');
                if (separator > 0) protectedPackages.add(inputMethod.substring(0, separator));
            }
        } catch (Exception ignored) {}

        try {
            String defaultSms = android.provider.Telephony.Sms.getDefaultSmsPackage(context);
            if (defaultSms != null) protectedPackages.add(defaultSms);
        } catch (Exception ignored) {}
        return protectedPackages;
    }

    public static boolean isVisibleApplication(Context context, String packageName) {
        return packageName != null
            && packageName.matches("[A-Za-z0-9_]+(\\.[A-Za-z0-9_]+)+")
            && !packageName.equals(context.getPackageName());
    }

    public static boolean isSelectableApplication(
        Context context, String packageName, Set<String> protectedPackages
    ) {
        return isVisibleApplication(context, packageName)
            && protectedPackages != null
            && !protectedPackages.contains(packageName);
    }

    public static boolean isInstalledSelectablePackage(Context context, String packageName) {
        if (!isSelectableApplication(context, packageName, getProtectedPackages(context))) return false;
        try {
            android.content.pm.PackageManager pm = context.getPackageManager();
            ApplicationInfo info = Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU
                ? pm.getApplicationInfo(packageName, android.content.pm.PackageManager.ApplicationInfoFlags.of(0L))
                : pm.getApplicationInfo(packageName, 0);
            if (info == null || !info.enabled) return false;

            return hasLaunchableActivity(context, packageName);
        } catch (Exception ignored) {
            return false;
        }
    }

    public static boolean isSystemApplication(ApplicationInfo info) {
        return info != null && (info.flags
            & (ApplicationInfo.FLAG_SYSTEM | ApplicationInfo.FLAG_UPDATED_SYSTEM_APP)) != 0;
    }

    public static boolean hasLaunchableActivity(Context context, String packageName) {
        if (!isVisibleApplication(context, packageName)) return false;
        android.content.pm.PackageManager pm = context.getPackageManager();
        String[] launcherCategories = {
            Intent.CATEGORY_LAUNCHER,
            Intent.CATEGORY_LEANBACK_LAUNCHER,
            Intent.CATEGORY_INFO
        };
        for (String category : launcherCategories) {
            try {
                Intent query = new Intent(Intent.ACTION_MAIN);
                query.addCategory(category);
                query.setPackage(packageName);
                List<android.content.pm.ResolveInfo> matches = Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU
                    ? pm.queryIntentActivities(query, android.content.pm.PackageManager.ResolveInfoFlags.of(0L))
                    : pm.queryIntentActivities(query, 0);
                for (android.content.pm.ResolveInfo match : matches) {
                    if (match.activityInfo != null && match.activityInfo.enabled
                        && match.activityInfo.applicationInfo != null
                        && match.activityInfo.applicationInfo.enabled) return true;
                }
            } catch (Exception ignored) {
                // Try the next launcher category supported by OEM and TV-style apps.
            }
        }
        return false;
    }

    private static boolean isInstalledPackage(Context context, String packageName) {
        try {
            context.getPackageManager().getApplicationInfo(packageName, 0);
            return true;
        } catch (Exception ignored) {
            return false;
        }
    }

    public static boolean hasUsageAccess(Context context) {
        try {
            AppOpsManager appOps = (AppOpsManager) context.getSystemService(Context.APP_OPS_SERVICE);
            if (appOps == null) return false;
            int mode;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                mode = appOps.unsafeCheckOpNoThrow(AppOpsManager.OPSTR_GET_USAGE_STATS,
                    Process.myUid(), context.getPackageName());
            } else {
                mode = appOps.checkOpNoThrow(AppOpsManager.OPSTR_GET_USAGE_STATS,
                    Process.myUid(), context.getPackageName());
            }
            return mode == AppOpsManager.MODE_ALLOWED;
        } catch (Exception ignored) {
            return false;
        }
    }

    public static boolean hasForegroundMonitoringPermission(Context context) {
        return hasUsageAccess(context);
    }

    public static boolean hasForegroundMonitoringSource(Context context) {
        return hasForegroundMonitoringPermission(context);
    }

    public static boolean isAccessibilityWindowMonitoringRequired(Context context) {
        return false;
    }

    public static boolean hasOverlayPermission(Context context) {
        return Build.VERSION.SDK_INT < Build.VERSION_CODES.M || Settings.canDrawOverlays(context);
    }

    public static boolean isXiaomiDevice() {
        String manufacturer = Build.MANUFACTURER == null ? "" : Build.MANUFACTURER.toLowerCase(java.util.Locale.ROOT);
        String brand = Build.BRAND == null ? "" : Build.BRAND.toLowerCase(java.util.Locale.ROOT);
        return manufacturer.contains("xiaomi") || manufacturer.contains("redmi")
            || manufacturer.contains("poco") || brand.contains("xiaomi")
            || brand.contains("redmi") || brand.contains("poco");
    }

    public static boolean isBatteryOptimizationIgnored(Context context) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.M) return true;
        try {
            PowerManager powerManager = (PowerManager) context.getSystemService(Context.POWER_SERVICE);
            return powerManager != null
                && powerManager.isIgnoringBatteryOptimizations(context.getPackageName());
        } catch (Exception ignored) {
            return false;
        }
    }

    public static boolean areNotificationsEnabled(Context context) {
        try {
            return NotificationManagerCompat.from(context).areNotificationsEnabled();
        } catch (Exception ignored) {
            return false;
        }
    }

    public static boolean hasExactAlarmPermission(Context context) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S) return true;
        AlarmManager manager = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
        return manager != null && manager.canScheduleExactAlarms();
    }

    public static boolean isPolicyOwner(Context context) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.N) return false;
        DevicePolicyManager policy = (DevicePolicyManager) context.getSystemService(Context.DEVICE_POLICY_SERVICE);
        if (policy == null) return false;
        try {
            return policy.isDeviceOwnerApp(context.getPackageName())
                || policy.isProfileOwnerApp(context.getPackageName());
        } catch (Exception ignored) {
            return false;
        }
    }

    public static boolean isScheduleValid(Context context) {
        int startHour = getStartHour(context);
        int startMinute = getStartMinute(context);
        int endHour = getEndHour(context);
        int endMinute = getEndMinute(context);
        return startHour >= 0 && startHour <= 23 && endHour >= 0 && endHour <= 23
            && startMinute >= 0 && startMinute <= 59 && endMinute >= 0 && endMinute <= 59
            && (startHour != endHour || startMinute != endMinute)
            && !getSelectedDays(context).isEmpty();
    }

    public static boolean isScheduleActive(Context context) {
        if (!isEnabled(context) || !isScheduleValid(context)) return false;
        Calendar now = Calendar.getInstance();
        int minuteOfDay = now.get(Calendar.HOUR_OF_DAY) * 60 + now.get(Calendar.MINUTE);
        int start = getStartHour(context) * 60 + getStartMinute(context);
        int end = getEndHour(context) * 60 + getEndMinute(context);
        int today = toIsoWeekday(now.get(Calendar.DAY_OF_WEEK));
        int yesterday = today == 1 ? 7 : today - 1;
        Set<Integer> days = getSelectedDays(context);

        if (start < end) return days.contains(today) && minuteOfDay >= start && minuteOfDay < end;
        return (days.contains(today) && minuteOfDay >= start)
            || (days.contains(yesterday) && minuteOfDay < end);
    }

    private static int toIsoWeekday(int calendarDay) {
        return calendarDay == Calendar.SUNDAY ? 7 : calendarDay - 1;
    }

    private static Calendar nextTransition(Context context, long afterMillis) {
        if (!isScheduleValid(context)) return null;
        int start = getStartHour(context) * 60 + getStartMinute(context);
        int end = getEndHour(context) * 60 + getEndMinute(context);
        boolean overnight = end < start;
        Set<Integer> days = getSelectedDays(context);
        Calendar base = Calendar.getInstance();
        base.setTimeInMillis(afterMillis);
        base.set(Calendar.HOUR_OF_DAY, 12);
        base.set(Calendar.MINUTE, 0);
        base.set(Calendar.SECOND, 0);
        base.set(Calendar.MILLISECOND, 0);
        Calendar next = null;

        for (int offset = -1; offset <= 8; offset++) {
            Calendar studyDay = (Calendar) base.clone();
            studyDay.add(Calendar.DAY_OF_MONTH, offset);
            if (!days.contains(toIsoWeekday(studyDay.get(Calendar.DAY_OF_WEEK)))) continue;

            Calendar startAt = (Calendar) studyDay.clone();
            startAt.set(Calendar.HOUR_OF_DAY, getStartHour(context));
            startAt.set(Calendar.MINUTE, getStartMinute(context));
            startAt.set(Calendar.SECOND, 0);
            startAt.set(Calendar.MILLISECOND, 0);

            Calendar endAt = (Calendar) studyDay.clone();
            if (overnight) endAt.add(Calendar.DAY_OF_MONTH, 1);
            endAt.set(Calendar.HOUR_OF_DAY, getEndHour(context));
            endAt.set(Calendar.MINUTE, getEndMinute(context));
            endAt.set(Calendar.SECOND, 0);
            endAt.set(Calendar.MILLISECOND, 0);

            if (startAt.getTimeInMillis() > afterMillis
                && (next == null || startAt.before(next))) next = startAt;
            if (endAt.getTimeInMillis() > afterMillis
                && (next == null || endAt.before(next))) next = endAt;
        }
        return next;
    }

    public static long getCurrentSessionEndMillis(Context context) {
        StudyModeSessionStore.Session session = sessionStore(context).getActiveSession(context);
        if (session != null) {
            if (session.durationSeconds <= 0) return 0L;
            long remaining = Math.max(0L, session.durationSeconds - session.elapsedSeconds);
            return System.currentTimeMillis() + remaining * 1000L;
        }
        if (!isScheduleActive(context)) return 0L;
        Calendar now = Calendar.getInstance();
        int minuteOfDay = now.get(Calendar.HOUR_OF_DAY) * 60 + now.get(Calendar.MINUTE);
        int start = getStartHour(context) * 60 + getStartMinute(context);
        int end = getEndHour(context) * 60 + getEndMinute(context);
        int today = toIsoWeekday(now.get(Calendar.DAY_OF_WEEK));
        Set<Integer> days = getSelectedDays(context);
        Calendar result = (Calendar) now.clone();
        if (start > end && days.contains(today) && minuteOfDay >= start) {
            result.add(Calendar.DAY_OF_MONTH, 1);
        }
        result.set(Calendar.HOUR_OF_DAY, getEndHour(context));
        result.set(Calendar.MINUTE, getEndMinute(context));
        result.set(Calendar.SECOND, 0);
        result.set(Calendar.MILLISECOND, 0);
        return result.getTimeInMillis();
    }

    public static long getCurrentSessionRemainingSeconds(Context context) {
        StudyModeSessionStore.Session session = sessionStore(context).getActiveSession(context);
        if (session != null) {
            if (session.durationSeconds <= 0) return -1L;
            return Math.max(0L, session.durationSeconds - session.elapsedSeconds);
        }
        long end = getCurrentSessionEndMillis(context);
        return end > 0L ? Math.max(0L, (end - System.currentTimeMillis()) / 1000L) : -1L;
    }

    public static synchronized void saveConfig(
        Context context,
        List<String> requestedPackages,
        List<String> requestedStudyApps,
        boolean resolveStudyAppConflicts,
        int startHour,
        int startMinute,
        int endHour,
        int endMinute,
        Set<Integer> days
    ) {
        if (startHour < 0 || startHour > 23 || endHour < 0 || endHour > 23
            || startMinute < 0 || startMinute > 59 || endMinute < 0 || endMinute > 59) {
            throw new IllegalArgumentException("Choose valid start and end times.");
        }
        if (startHour == endHour && startMinute == endMinute) {
            throw new IllegalArgumentException("Start time and end time cannot be the same.");
        }
        if (days == null || days.isEmpty()) {
            throw new IllegalArgumentException("Select at least one repeat day.");
        }

        List<String> acceptedBlocked = new ArrayList<>();
        if (requestedPackages != null) {
            Set<String> seen = new HashSet<>();
            for (String name : requestedPackages) {
                if (name != null && seen.add(name) && isInstalledSelectablePackage(context, name)) {
                    acceptedBlocked.add(name);
                }
            }
        }
        if (acceptedBlocked.isEmpty()) {
            throw new IllegalArgumentException("Select at least one installed launchable app.");
        }
        Collections.sort(acceptedBlocked);

        List<String> requestedStudy = requestedStudyApps == null
            ? getSelectedStudyAppPackages(context) : requestedStudyApps;
        List<String> acceptedStudy = new ArrayList<>();
        Set<String> seenStudy = new HashSet<>();
        for (String name : requestedStudy) {
            if (name == null || name.isEmpty() || !seenStudy.add(name)) continue;
            if (acceptedBlocked.contains(name)) {
                if (resolveStudyAppConflicts) continue;
                throw new IllegalArgumentException(
                    "Blocked Apps take priority. Remove this app from one list before saving.");
            }
            if (isInstalledSelectablePackage(context, name)) acceptedStudy.add(name);
        }
        Collections.sort(acceptedStudy);

        JSONArray dayArray = new JSONArray();
        for (int day = 1; day <= 7; day++) if (days.contains(day)) dayArray.put(day);

        // Both package collections and the schedule are committed together so
        // concurrent UI state cannot leave a package in both active lists.
        boolean committed = prefs(context).edit()
            .putString(KEY_PACKAGES, toJson(acceptedBlocked))
            .putString(KEY_STUDY_PACKAGES, toJson(acceptedStudy))
            .putString(KEY_DAYS, dayArray.toString())
            .putInt("startHour", startHour)
            .putInt("startMinute", startMinute)
            .putInt("endHour", endHour)
            .putInt("endMinute", endMinute)
            .commit();
        if (!committed) throw new IllegalStateException("Study Mode settings could not be saved locally.");
        StudyModeSessionStore.Session activeSession = sessionStore(context).getActiveSession(context);
        if (activeSession != null) {
            sessionStore(context).updateActivePackages(activeSession.id, acceptedBlocked);
        }
        StudyModeFocusService.onStudyAppsChanged();
        reconcile(context);
        // The native widget reads the same persisted Study Apps allowlist; refresh only its
        // screen-time instances after the canonical selection has been committed.
        MathMasterHomeWidgetProvider.refreshScreenTimeWidgets(context);
    }

    private static String toJson(List<String> values) {
        JSONArray array = new JSONArray();
        for (String value : values) array.put(value);
        return array.toString();
    }

    public static synchronized void setEnabled(Context context, boolean enabled) {
        if (enabled) {
            if (!isScheduleValid(context)) throw new IllegalArgumentException("Choose a valid schedule and at least one repeat day.");
            if (getSelectedPackages(context).isEmpty()) throw new IllegalArgumentException("Select at least one installed launchable app.");
        }
        if (!enabled) {
            StudyModeSessionStore.Session activeSession = sessionStore(context).getActiveSession(context);
            if (activeSession != null) {
                restoreSessionDnd(context, activeSession);
                sessionStore(context).finishSession(context, activeSession.id, "ended");
            }
            cancelSessionExpiry(context);
            clearReminderUsageMs(context);
            clearPendingPeriodicReminder(context);
        }
        SharedPreferences.Editor enabledEditor = prefs(context).edit().putBoolean(KEY_ENABLED, enabled);
        if (!enabled) enabledEditor.putBoolean(KEY_PRO_ENABLED, false);
        if (!enabledEditor.commit()) {
            throw new IllegalStateException("Study Mode enabled state could not be saved.");
        }
        if (!enabled) StudyModeFocusService.onProModeChanged();
        reconcile(context);
    }

    public static List<String> getEnforcedPackages(Context context) {
        Set<String> combined = new HashSet<>();
        if (isScheduleActive(context) || isUsageLimitBlockingNow(context)) {
            combined.addAll(getSelectedPackages(context));
        }
        if (isReelBlockingNow(context)) {
            for (String packageName : getSelectedPackages(context)) {
                if (StudyModeReelPolicy.isReelCapablePackage(packageName)) combined.add(packageName);
            }
        }
        StudyModeSessionStore.Session session = sessionStore(context).getActiveSession(context);
        if (session != null && session.selectedPackages != null) {
            for (String packageName : session.selectedPackages) {
                if (isInstalledSelectablePackage(context, packageName)) combined.add(packageName);
            }
        }
        List<String> result = new ArrayList<>(combined);
        Collections.sort(result);
        return result;
    }

    /** Device Owner mode suspends the full installed launchable complement of Study Apps. */
    public static List<String> getPolicyEnforcedPackages(Context context) {
        if (!isProStrictModeActive(context)) return getEnforcedPackages(context);
        try {
            android.content.pm.PackageManager pm = context.getPackageManager();
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R
                && pm.checkPermission("android.permission.QUERY_ALL_PACKAGES", context.getPackageName())
                    != android.content.pm.PackageManager.PERMISSION_GRANTED) {
                throw new IllegalStateException("QUERY_ALL_PACKAGES is required to build the strict allowlist inventory.");
            }
            List<ApplicationInfo> installed = Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU
                ? pm.getInstalledApplications(android.content.pm.PackageManager.ApplicationInfoFlags.of(0L))
                : pm.getInstalledApplications(0);
            Set<String> launchable = new HashSet<>();
            String[] categories = {
                Intent.CATEGORY_LAUNCHER,
                Intent.CATEGORY_LEANBACK_LAUNCHER,
                Intent.CATEGORY_INFO
            };
            for (String category : categories) {
                Intent query = new Intent(Intent.ACTION_MAIN);
                query.addCategory(category);
                List<android.content.pm.ResolveInfo> matches = Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU
                    ? pm.queryIntentActivities(query, android.content.pm.PackageManager.ResolveInfoFlags.of(0L))
                    : pm.queryIntentActivities(query, 0);
                for (android.content.pm.ResolveInfo match : matches) {
                    if (match != null && match.activityInfo != null && match.activityInfo.enabled
                        && match.activityInfo.applicationInfo != null
                        && match.activityInfo.applicationInfo.enabled) {
                        launchable.add(match.activityInfo.packageName);
                    }
                }
            }
            Set<String> allowed = getStrictStudyAllowlist(context);
            Set<String> exempt = getStrictExemptPackages(context);
            List<String> restricted = new ArrayList<>();
            for (ApplicationInfo info : installed) {
                if (info == null || !info.enabled || info.packageName == null
                    || !launchable.contains(info.packageName)
                    || !isVisibleApplication(context, info.packageName)
                    || exempt.contains(info.packageName)
                    || allowed.contains(info.packageName)) continue;
                restricted.add(info.packageName);
            }
            Collections.sort(restricted);
            return restricted;
        } catch (RuntimeException inventoryFailure) {
            throw new IllegalStateException(
                "Strict Study Apps inventory could not be verified; keeping existing restrictions.", inventoryFailure);
        }
    }

    public static boolean isSessionActive(Context context) {
        return sessionStore(context).getActiveSession(context) != null;
    }

    public static boolean shouldEnforceNow(Context context) {
        return isScheduleActive(context) || isSessionActive(context)
            || isUsageLimitEnforced(context) || isReelBlockingNow(context);
    }

    public static String getRestrictionReason(Context context, String packageName) {
        if (context == null || packageName == null || packageName.isEmpty()
            || !isVisibleApplication(context, packageName)) return REASON_NONE;
        StudyModeSessionStore.Session session = sessionStore(context).getActiveSession(context);
        if (session != null) {
            if (isProStrictModeActive(context)) {
                if (!getStrictExemptPackages(context).contains(packageName)
                    && !getStrictStudyAllowlist(context).contains(packageName)) {
                    return REASON_SESSION;
                }
            } else if (session.selectedPackages != null && session.selectedPackages.contains(packageName)) {
                return REASON_SESSION;
            }
        }
        if (isScheduleActive(context)) {
            if (isProStrictModeActive(context)) {
                if (!getStrictExemptPackages(context).contains(packageName)
                    && !getStrictStudyAllowlist(context).contains(packageName)) {
                    return REASON_SCHEDULE;
                }
            } else if (getSelectedPackages(context).contains(packageName)) {
                return REASON_SCHEDULE;
            }
        }
        if (isUsageLimitBlockingNow(context) && getSelectedPackages(context).contains(packageName)) {
            return REASON_USAGE_LIMIT;
        }
        if (isReelBlockingNow(context)
            && StudyModeReelPolicy.isReelCapablePackage(packageName)
            && getSelectedPackages(context).contains(packageName)) {
            return REASON_REEL_LIMIT;
        }
        return REASON_NONE;
    }

    public static boolean isPackageSelected(Context context, String packageName) {
        return packageName != null && getEnforcedPackages(context).contains(packageName);
    }

    /** Single policy predicate shared by foreground and Accessibility window detection. */
    public static boolean isPackageRestricted(Context context, String packageName) {
        if (context == null || !isVisibleApplication(context, packageName)
            || !shouldEnforceNow(context)) return false;
        if (isProStrictModeActive(context)) {
            if (getStrictExemptPackages(context).contains(packageName)) return false;
            return !getStrictStudyAllowlist(context).contains(packageName);
        }
        // Keep normal Study Mode behavior identical when PRO is disabled.
        return getEnforcedPackages(context).contains(packageName);
    }

    /** Stable diagnostic context for a foreground blocking request. */
    public static String getActiveSessionId(Context context) {
        StudyModeSessionStore.Session active = sessionStore(context).getActiveSession(context);
        if (active != null && active.id != null && !active.id.isEmpty()) return active.id;
        return isScheduleActive(context) ? "scheduled" : "none";
    }

    public static boolean hasNotificationPolicyAccess(Context context) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.M) return false;
        NotificationManager manager = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
        return manager != null && manager.isNotificationPolicyAccessGranted();
    }

    public static synchronized JSObject startSession(
        Context context,
        String sessionType,
        int durationSeconds,
        boolean enforced,
        boolean shouldEnableDnd
    ) {
        if (durationSeconds < 0 || durationSeconds > 24 * 60 * 60) {
            throw new IllegalArgumentException("Focus duration must be between 0 and 24 hours.");
        }
        List<String> selected = getSelectedPackages(context);
        if (selected.isEmpty()) {
            throw new IllegalArgumentException("Select at least one app before starting a focus session.");
        }

        StudyModeSessionStore store = sessionStore(context);
        expireSessionIfNeeded(context);
        StudyModeSessionStore.Session active = store.getActiveSession(context);
        if (active == null) {
            active = store.startSession(context, sessionType, durationSeconds, selected, enforced, shouldEnableDnd);
            if (active == null) throw new IllegalStateException("The focus session could not be saved locally.");
            applySessionDndIfRequested(context, active);
        }
        scheduleSessionExpiry(context);
        reconcile(context);
        return getStatus(context);
    }

    public static synchronized JSObject endSession(Context context, String sessionId) {
        StudyModeSessionStore.Session active = sessionStore(context).getActiveSession(context);
        if (active != null && (sessionId == null || sessionId.isEmpty() || sessionId.equals(active.id))) {
            restoreSessionDnd(context, active);
            sessionStore(context).finishSession(context, active.id, "ended");
        }
        cancelSessionExpiry(context);
        reconcile(context);
        return getStatus(context);
    }

    public static JSArray getSessionHistory(Context context) {
        JSArray result = new JSArray();
        for (JSObject item : sessionStore(context).getHistory(30)) result.put(item);
        return result;
    }

    private static void expireSessionIfNeeded(Context context) {
        completeExpiredSession(context);
    }

    public static synchronized boolean completeExpiredSession(Context context) {
        StudyModeSessionStore store = sessionStore(context);
        StudyModeSessionStore.Session active = store.getActiveSession(context);
        if (active == null || active.durationSeconds <= 0 || active.elapsedSeconds < active.durationSeconds) return false;
        restoreSessionDnd(context, active);
        boolean completed = store.finishSession(context, active.id, "completed");
        cancelSessionExpiry(context);
        return completed;
    }

    public static String getSessionNotificationText(Context context) {
        if (!isPolicyOwner(context) && shouldEnforceNow(context)
            && (!hasForegroundMonitoringPermission(context) || !hasOverlayPermission(context))) {
            return "App blocking paused · required permission is off";
        }
        StudyModeSessionStore.Session session = sessionStore(context).getActiveSession(context);
        if (session != null) {
            long elapsed = Math.max(0L, session.elapsedSeconds);
            if (session.durationSeconds > 0) {
                long remaining = Math.max(0L, session.durationSeconds - elapsed);
                return "Focus session · " + formatDuration(remaining) + " remaining";
            }
            return "Focus session · " + formatDuration(elapsed) + " elapsed";
        }
        if (isScheduleActive(context)) return "Scheduled focus is active";
        if (isUsageLimitBlockingNow(context)) {
            long lockUntil = getUsageLimitLockUntilMs(context);
            return lockUntil > 0L
                ? "Daily limit reached · locked until "
                    + android.text.format.DateFormat.getTimeFormat(context).format(new java.util.Date(lockUntil))
                : "Daily limit reached";
        }
        if (isUsageLimitUnlockActive(context)) {
            long remSeconds = Math.max(0L, (getUsageLimitUnlockUntilMs(context) - System.currentTimeMillis()) / 1000L);
            return "Daily limit unlocked · " + formatDuration(remSeconds) + " left";
        }
        if (isUsageLimitEnforced(context)) {
            long limitMs = StudyModeLimitPolicy.dailyLimitMillis(getUsageLimitDailyMinutes(context));
            long usedMs = getUsageLimitTodayUsageMs(context);
            long remMin = Math.max(0L, Math.round(Math.max(0L, limitMs - usedMs) / 60_000d));
            return "Daily limit monitoring · " + remMin + "m left today";
        }
        return "Scheduled focus is active";
    }

    public static String getSessionNotificationTitle(Context context) {
        StudyModeSessionStore.Session session = sessionStore(context).getActiveSession(context);
        if (session == null) {
            if (!isScheduleActive(context) && isUsageLimitEnforced(context)) {
                return "Daily Limit active";
            }
            return "Study Mode is active";
        }
        String label = session.type == null ? "Study" : session.type;
        return "Study Mode · " + label.substring(0, 1).toUpperCase(java.util.Locale.ROOT)
            + label.substring(1);
    }

    private static String formatDuration(long totalSeconds) {
        long hours = totalSeconds / 3600L;
        long minutes = (totalSeconds % 3600L) / 60L;
        if (hours > 0) return hours + "h " + minutes + "m";
        return minutes + "m";
    }

    private static void applySessionDndIfRequested(Context context, StudyModeSessionStore.Session session) {
        if (session == null || !session.shouldEnableDnd || Build.VERSION.SDK_INT < Build.VERSION_CODES.M
            || !hasNotificationPolicyAccess(context)) return;
        NotificationManager manager = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
        if (manager == null) return;
        try {
            int original = manager.getCurrentInterruptionFilter();
            // Do not override an existing user-selected DND profile.
            if (original != NotificationManager.INTERRUPTION_FILTER_ALL) return;
            // Persist the intended restore state before changing the system setting.
            sessionStore(context).saveDndState(session.id, original, true);
            manager.setInterruptionFilter(NotificationManager.INTERRUPTION_FILTER_NONE);
        } catch (Exception error) {
            sessionStore(context).saveDndState(session.id, -1, false);
        }
    }

    private static void restoreSessionDnd(Context context, StudyModeSessionStore.Session session) {
        if (session == null || !session.dndApplied || session.originalDndFilter < 0
            || Build.VERSION.SDK_INT < Build.VERSION_CODES.M || !hasNotificationPolicyAccess(context)) return;
        try {
            NotificationManager manager = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
            if (manager != null && manager.getCurrentInterruptionFilter() == NotificationManager.INTERRUPTION_FILTER_NONE) {
                // Restore only if the current filter is still the one set by this session.
                manager.setInterruptionFilter(session.originalDndFilter);
            }
        } catch (Exception ignored) {
            // A later explicit user action can restore DND; never fail session cleanup.
        }
        sessionStore(context).saveDndState(session.id, -1, false);
    }

    private static void scheduleSessionExpiry(Context context) {
        StudyModeSessionStore.Session session = sessionStore(context).getActiveSession(context);
        if (session == null || session.durationSeconds <= 0) {
            cancelSessionExpiry(context);
            return;
        }
        long remaining = Math.max(1L, session.durationSeconds - session.elapsedSeconds);
        long trigger = SystemClock.elapsedRealtime() + remaining * 1000L;
        AlarmManager manager = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
        if (manager == null) return;
        PendingIntent pending = sessionBoundaryPendingIntent(context);
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S && !manager.canScheduleExactAlarms()) {
                manager.setAndAllowWhileIdle(AlarmManager.ELAPSED_REALTIME_WAKEUP, trigger, pending);
            } else if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                manager.setExactAndAllowWhileIdle(AlarmManager.ELAPSED_REALTIME_WAKEUP, trigger, pending);
            } else {
                manager.setExact(AlarmManager.ELAPSED_REALTIME_WAKEUP, trigger, pending);
            }
        } catch (Exception denied) {
            try {
                manager.setAndAllowWhileIdle(AlarmManager.ELAPSED_REALTIME_WAKEUP, trigger, pending);
            } catch (Exception ignored) {}
        }
    }

    private static PendingIntent sessionBoundaryPendingIntent(Context context) {
        Intent intent = new Intent(context, StudyModeAlarmReceiver.class);
        intent.setAction(ACTION_SESSION_BOUNDARY);
        int flags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) flags |= PendingIntent.FLAG_IMMUTABLE;
        return PendingIntent.getBroadcast(context, SESSION_ALARM_REQUEST_CODE, intent, flags);
    }

    private static void cancelSessionExpiry(Context context) {
        AlarmManager manager = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
        if (manager == null) return;
        PendingIntent pending = sessionBoundaryPendingIntent(context);
        manager.cancel(pending);
        pending.cancel();
    }

    private static PendingIntent focusServiceRecoveryPendingIntent(Context context) {
        Intent intent = new Intent(context, StudyModeAlarmReceiver.class);
        intent.setAction(ACTION_FOCUS_SERVICE_RECOVERY);
        int flags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) flags |= PendingIntent.FLAG_IMMUTABLE;
        return PendingIntent.getBroadcast(context, FOCUS_RECOVERY_ALARM_REQUEST_CODE, intent, flags);
    }

    private static void cancelFocusServiceRecoveryAlarm(Context context) {
        AlarmManager manager = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
        PendingIntent pending = focusServiceRecoveryPendingIntent(context);
        if (manager != null) manager.cancel(pending);
        pending.cancel();
        prefs(context).edit().remove(KEY_FOCUS_RECOVERY_ALARM_AT_WALL_MS).apply();
    }

    /**
     * Accessibility callbacks run while the Activity is in the background. Do not
     * start a foreground service directly from that callback: Android 12+ can reject
     * it. When the monitor service is gone, schedule one user-session-scoped exact
     * alarm; its BroadcastReceiver is an allowed FGS-start entry point.
     */
    public static synchronized boolean requestFocusServiceRecovery(Context context, String reason) {
        Context app = context.getApplicationContext();
        String recoveryReason = reason == null || reason.trim().isEmpty() ? "unspecified" : reason;

        if (!hasAccessibilityDisclosureConsent(app) || !shouldEnforceNow(app)
            || (!isUsageLimitEnforced(app) && getEnforcedPackages(app).isEmpty())) {
            cancelFocusServiceRecoveryAlarm(app);
            return false;
        }

        // Device-owner package suspension is already enforced by Android itself.
        if (isPolicyOwner(app)) return true;

        if (!hasForegroundMonitoringPermission(app) || !hasOverlayPermission(app)) {
            setLastState(app, "permission_required");
            logStudyModeDiagnostic(app, "PROCESS_RECOVERY_FAILED", recoveryReason + "_permissions_missing");
            return false;
        }

        if (StudyModeFocusService.isMonitoringHealthy() || StudyModeFocusService.isMonitorStarting()
            || StudyModeFocusService.isStarting()) {
            cancelFocusServiceRecoveryAlarm(app);
            return true;
        }

        if (StudyModeFocusService.isRunning() && !StudyModeFocusService.isStopping()) {
            boolean recovered = StudyModeFocusService.requestMonitorRecovery(recoveryReason);
            if (!recovered) {
                setLastState(app, "monitoring_unavailable");
                logStudyModeDiagnostic(app, "PROCESS_RECOVERY_FAILED", recoveryReason + "_monitor_thread_recovery_failed");
            }
            return recovered;
        }

        if (!hasExactAlarmPermission(app)) {
            setLastState(app, "permission_required");
            logStudyModeDiagnostic(app, "PROCESS_RECOVERY_FAILED", recoveryReason + "_exact_alarm_permission_missing");
            return false;
        }

        AlarmManager alarmManager = (AlarmManager) app.getSystemService(Context.ALARM_SERVICE);
        if (alarmManager == null) {
            setLastState(app, "monitoring_unavailable");
            logStudyModeDiagnostic(app, "PROCESS_RECOVERY_FAILED", recoveryReason + "_alarm_manager_unavailable");
            return false;
        }

        long nowWallMs = System.currentTimeMillis();
        long existingDueWallMs = prefs(app).getLong(KEY_FOCUS_RECOVERY_ALARM_AT_WALL_MS, 0L);
        if (existingDueWallMs > nowWallMs
            && existingDueWallMs - nowWallMs <= FOCUS_RECOVERY_PENDING_WINDOW_MS) {
            return true; // One pending recovery alarm is enough for repeated events.
        }

        PendingIntent pending = focusServiceRecoveryPendingIntent(app);
        long triggerElapsedMs = SystemClock.elapsedRealtime() + FOCUS_RECOVERY_ALARM_DELAY_MS;
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                alarmManager.setExactAndAllowWhileIdle(
                    AlarmManager.ELAPSED_REALTIME_WAKEUP, triggerElapsedMs, pending);
            } else {
                alarmManager.setExact(AlarmManager.ELAPSED_REALTIME_WAKEUP, triggerElapsedMs, pending);
            }

            boolean saved = prefs(app).edit()
                .putLong(KEY_FOCUS_RECOVERY_ALARM_AT_WALL_MS, nowWallMs + FOCUS_RECOVERY_ALARM_DELAY_MS)
                .commit();
            if (!saved) {
                alarmManager.cancel(pending);
                pending.cancel();
                setLastState(app, "monitoring_unavailable");
                logStudyModeDiagnostic(app, "PROCESS_RECOVERY_FAILED", recoveryReason + "_recovery_alarm_state_not_saved");
                return false;
            }

            logStudyModeDiagnostic(app, "PROCESS_RECOVERY_STARTED",
                recoveryReason + "_exact_alarm_scheduled");
            return true;
        } catch (SecurityException permissionRevoked) {
            cancelFocusServiceRecoveryAlarm(app);
            setLastState(app, "permission_required");
            logStudyModeDiagnostic(app, "PROCESS_RECOVERY_FAILED",
                recoveryReason + "_exact_alarm_security_exception");
            return false;
        } catch (RuntimeException alarmFailure) {
            cancelFocusServiceRecoveryAlarm(app);
            setLastState(app, "monitoring_unavailable");
            logStudyModeDiagnostic(app, "PROCESS_RECOVERY_FAILED",
                recoveryReason + "_" + alarmFailure.getClass().getSimpleName());
            return false;
        }
    }

    /** Called only by StudyModeAlarmReceiver for the scheduled exact-alarm action. */
    public static synchronized void onFocusServiceRecoveryAlarm(Context context) {
        Context app = context.getApplicationContext();
        cancelFocusServiceRecoveryAlarm(app);
        logStudyModeDiagnostic(app, "PROCESS_RECOVERY_STARTED", "exact_alarm_callback");
        if (!shouldEnforceNow(app) || (!isUsageLimitEnforced(app) && getEnforcedPackages(app).isEmpty())) {
            logStudyModeDiagnostic(app, "PROCESS_RECOVERY_FAILED", "exact_alarm_session_no_longer_active");
            return;
        }

        reconcile(app);
        if (!isPolicyOwner(app) && !StudyModeFocusService.isRunning()
            && !StudyModeFocusService.isStarting()) {
            setLastState(app, "service_start_blocked");
            logStudyModeDiagnostic(app, "PROCESS_RECOVERY_FAILED", "exact_alarm_service_start_not_accepted");
        }
    }

    public static synchronized void reconcile(Context context) {
        Context app = context.getApplicationContext();
        expireSessionIfNeeded(app);
        expireUsageLimitStateIfNeeded(app);
        expireReelLimitStateIfNeeded(app);

        boolean scheduleEnabled = isEnabled(app);
        boolean scheduleValid = scheduleEnabled && isScheduleValid(app) && !getSelectedPackages(app).isEmpty();
        boolean scheduleActive = scheduleValid && isScheduleActive(app);
        if (scheduleValid) scheduleNextBoundary(app);
        else cancelBoundaryAlarm(app);

        StudyModeSessionStore.Session activeSession = sessionStore(app).getActiveSession(app);
        if (activeSession != null) scheduleSessionExpiry(app);
        else cancelSessionExpiry(app);

        boolean usageLimitEnforced = isUsageLimitEnforced(app);
        if (usageLimitEnforced) scheduleLimitBoundaryAlarm(app);
        else cancelLimitBoundaryAlarm(app);

        boolean reelLimitEnforced = isReelLimitEnforced(app);
        if (reelLimitEnforced) scheduleReelBoundaryAlarm(app);
        else cancelReelBoundaryAlarm(app);

        List<String> packages;
        try {
            packages = isPolicyOwner(app) ? getPolicyEnforcedPackages(app) : getEnforcedPackages(app);
        } catch (RuntimeException strictInventoryFailure) {
            setLastState(app, "policy_failed");
            logStudyModeDiagnostic(app, "PRO_ALLOWLIST_INVENTORY_FAILED",
                strictInventoryFailure.getClass().getSimpleName());
            return;
        }
        boolean suspendActive = shouldEnforceNow(app)
            && (isProStrictModeActive(app) || !packages.isEmpty());
        boolean reelBlocking = isReelBlockingNow(app);
        boolean active = suspendActive || usageLimitEnforced || reelBlocking;

        if (!active || StudyModeFocusService.isRunning() || StudyModeFocusService.isStarting()) {
            cancelFocusServiceRecoveryAlarm(app);
        }

        if (isPolicyOwner(app)) {
            if (!hasExactAlarmPermission(app) && suspendActive) {
                boolean released = releaseSuspendedPackages(app);
                stopFocusShield(app);
                setLastState(app, released ? "exact_alarm_required" : "policy_failed");
                return;
            }
            boolean success = applyPackageSuspension(app, packages, suspendActive);
            if (!active && success) {
                stopFocusShield(app);
                setLastState(app, scheduleEnabled ? "waiting_for_schedule" : "disabled");
            } else if (active && success) {
                // DevicePolicyManager keeps the selected packages suspended independently
                // of the foreground notification/service process.
                if (activeSession != null || usageLimitEnforced || reelBlocking) {
                    if ((!StudyModeFocusService.isRunning() || StudyModeFocusService.isStopping())
                        && !StudyModeFocusService.isStarting()) {
                        StudyModeFocusService.markStarting();
                        startFocusShield(app);
                    }
                } else {
                    stopFocusShield(app);
                }
                setLastState(app, suspendActive ? "system_suspension"
                    : (usageLimitEnforced ? "usage_limit_monitoring" : "reel_limit_monitoring"));
            }
            return;
        }

        if (!releaseSuspendedPackages(app)) {
            stopFocusShield(app);
            setLastState(app, "policy_failed");
            return;
        }
        if (!active) {
            stopFocusShield(app);
            setLastState(app, scheduleEnabled ? "waiting_for_schedule" : "disabled");
            return;
        }
        if (!hasForegroundMonitoringPermission(app) || !hasOverlayPermission(app)) {
            stopFocusShield(app);
            setLastState(app, "permission_required");
            return;
        }

        try {
            if (StudyModeFocusService.isRunning() && !StudyModeFocusService.isStopping()) {
                if (!StudyModeFocusService.isMonitoringHealthy()
                    && !StudyModeFocusService.requestMonitorRecovery("manager_reconcile")) {
                    setLastState(app, "monitoring_unavailable");
                    return;
                }
            } else if (!StudyModeFocusService.isStarting()) {
                StudyModeFocusService.markStarting();
                Intent service = new Intent(app, StudyModeFocusService.class);
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) app.startForegroundService(service);
                else app.startService(service);
            }
            setLastState(app, StudyModeFocusService.getMonitoringState());
        } catch (Exception error) {
            StudyModeFocusService.clearStarting();
            boolean startRestricted = Build.VERSION.SDK_INT >= Build.VERSION_CODES.S
                && "ForegroundServiceStartNotAllowedException".equals(error.getClass().getSimpleName());
            setLastState(app, startRestricted ? "monitoring_unavailable" : "service_start_blocked");
            logStudyModeDiagnostic(app,
                startRestricted ? "FOREGROUND_START_RESTRICTED" : "FOREGROUND_START_FAILED",
                error.getClass().getSimpleName());
        }
    }

    public static void logStudyModeDiagnostic(Context context, String event, String reason) {
        if (context == null || event == null || event.isEmpty()) return;
        if ((context.getApplicationInfo().flags & ApplicationInfo.FLAG_DEBUGGABLE) == 0) return;
        String safeReason = reason == null || reason.isEmpty() ? "unspecified" : reason;
        android.util.Log.d("MathMasterStudyMode",
            "event=" + event
                + " timestampMs=" + System.currentTimeMillis()
                + " result=observed"
                + " reason=" + safeReason);
    }

    private static void setLastState(Context context, String state) {
        prefs(context).edit().putString(KEY_LAST_STATE, state).apply();
    }

    public static void setServiceState(Context context, String state) {
        setLastState(context, state);
    }

    private static boolean isActuallySuspended(DevicePolicyManager policy, Context context, String packageName) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.N || policy == null || packageName == null) return false;
        try {
            return policy.isPackageSuspended(getAdminComponent(context), packageName);
        } catch (Exception ignored) {
            return false;
        }
    }

    private static List<String> getActuallySuspendedPackages(
        DevicePolicyManager policy, Context context, List<String> packages
    ) {
        List<String> suspended = new ArrayList<>();
        for (String packageName : packages) {
            if (isActuallySuspended(policy, context, packageName)) suspended.add(packageName);
        }
        Collections.sort(suspended);
        return suspended;
    }

    private static boolean applyPackageSuspension(Context context, List<String> selected, boolean active) {
        DevicePolicyManager policy = (DevicePolicyManager) context.getSystemService(Context.DEVICE_POLICY_SERVICE);
        if (policy == null || !isPolicyOwner(context)) {
            releaseSuspendedPackages(context);
            setLastState(context, "policy_failed");
            return false;
        }
        if (!active) return releaseSuspendedPackages(context);

        List<String> previouslyManaged = readAppliedPackages(context);
        Set<String> previouslyManagedSet = new HashSet<>(previouslyManaged);
        Set<String> wanted = new HashSet<>(selected);
        List<String> stillManaged = new ArrayList<>();
        List<String> obsolete = new ArrayList<>();
        for (String old : previouslyManaged) if (!wanted.contains(old)) obsolete.add(old);

        if (!obsolete.isEmpty()) {
            try {
                policy.setPackagesSuspended(getAdminComponent(context), obsolete.toArray(new String[0]), false);
            } catch (Exception ignored) {
                // Verify below and retain any package that still needs recovery.
            }
            for (String old : obsolete) {
                if (isActuallySuspended(policy, context, old)) stillManaged.add(old);
            }
        }

        List<String> toSuspend = new ArrayList<>();
        Set<String> suspendedOutsideThisFeature = new HashSet<>();
        for (String packageName : selected) {
            boolean suspended = isActuallySuspended(policy, context, packageName);
            if (previouslyManagedSet.contains(packageName)) {
                if (suspended) stillManaged.add(packageName);
                else toSuspend.add(packageName);
            } else if (suspended) {
                // Do not claim or later release a restriction applied by another administrator.
                suspendedOutsideThisFeature.add(packageName);
            } else {
                toSuspend.add(packageName);
            }
        }

        if (!toSuspend.isEmpty()) {
            try {
                policy.setPackagesSuspended(getAdminComponent(context), toSuspend.toArray(new String[0]), true);
            } catch (Exception ignored) {
                // Individual package state is verified below.
            }
        }

        List<String> verifiedSelected = getActuallySuspendedPackages(policy, context, selected);
        for (String packageName : toSuspend) {
            if (isActuallySuspended(policy, context, packageName)) stillManaged.add(packageName);
        }
        List<String> applied = new ArrayList<>(new HashSet<>(stillManaged));
        Collections.sort(applied);
        saveStringArray(prefs(context), KEY_APPLIED, applied);

        if (selected.isEmpty() || verifiedSelected.containsAll(selected)) {
            setLastState(context, "system_suspension");
            return true;
        }
        if (!verifiedSelected.isEmpty() || !suspendedOutsideThisFeature.isEmpty()) {
            setLastState(context, "partial_suspension");
        } else {
            setLastState(context, "policy_failed");
        }
        return false;
    }

    private static List<String> readAppliedPackages(Context context) {
        List<String> result = new ArrayList<>();
        try {
            JSONArray array = new JSONArray(prefs(context).getString(KEY_APPLIED, "[]"));
            for (int i = 0; i < array.length(); i++) {
                String value = array.optString(i, "");
                if (!value.isEmpty()) result.add(value);
            }
        } catch (JSONException ignored) {}
        return result;
    }

    private static boolean releaseSuspendedPackages(Context context) {
        List<String> previous = readAppliedPackages(context);
        if (previous.isEmpty()) return true;

        List<String> installed = new ArrayList<>();
        for (String name : previous) {
            if (isInstalledPackage(context, name)) installed.add(name);
        }
        if (installed.isEmpty()) {
            saveStringArray(prefs(context), KEY_APPLIED, new ArrayList<>());
            return true;
        }

        DevicePolicyManager policy = (DevicePolicyManager) context.getSystemService(Context.DEVICE_POLICY_SERVICE);
        if (policy == null || !isPolicyOwner(context)) {
            saveStringArray(prefs(context), KEY_APPLIED, installed);
            setLastState(context, "policy_unavailable");
            return false;
        }

        try {
            policy.setPackagesSuspended(getAdminComponent(context), installed.toArray(new String[0]), false);
        } catch (Exception ignored) {
            // Preserve any remaining suspension records so OFF can retry.
        }

        List<String> stillSuspended = getActuallySuspendedPackages(policy, context, installed);
        saveStringArray(prefs(context), KEY_APPLIED, stillSuspended);
        if (!stillSuspended.isEmpty()) {
            setLastState(context, "policy_failed");
            return false;
        }
        return true;
    }

    private static void startFocusShield(Context context) {
        Intent service = new Intent(context, StudyModeFocusService.class);
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) context.startForegroundService(service);
            else context.startService(service);
        } catch (Exception error) {
            StudyModeFocusService.clearStarting();
            boolean startRestricted = Build.VERSION.SDK_INT >= Build.VERSION_CODES.S
                && "ForegroundServiceStartNotAllowedException".equals(error.getClass().getSimpleName());
            setLastState(context, startRestricted ? "monitoring_unavailable" : "service_start_blocked");
            logStudyModeDiagnostic(context,
                startRestricted ? "FOREGROUND_START_RESTRICTED" : "FOREGROUND_START_FAILED",
                error.getClass().getSimpleName());
        }
    }

    private static void stopFocusShield(Context context) {
        cancelFocusServiceRecoveryAlarm(context);
        if (StudyModeFocusService.isRunning()) StudyModeFocusService.markStopping();
        else StudyModeFocusService.clearStarting();
        try { context.stopService(new Intent(context, StudyModeFocusService.class)); }
        catch (Exception ignored) {}
    }

    private static void scheduleNextBoundary(Context context) {
        if (!isEnabled(context) || !isScheduleValid(context)) {
            cancelBoundaryAlarm(context);
            return;
        }
        AlarmManager manager = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
        if (manager == null) return;
        Calendar next = nextTransition(context, System.currentTimeMillis());
        if (next == null) {
            cancelBoundaryAlarm(context);
            return;
        }
        PendingIntent pending = boundaryPendingIntent(context, ALARM_REQUEST_CODE);
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S && !manager.canScheduleExactAlarms()) {
                manager.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, next.getTimeInMillis(), pending);
            } else if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                manager.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, next.getTimeInMillis(), pending);
                // Keep one inexact safety alarm for this same boundary. If exact-alarm
                // access is revoked, Android cancels exact alarms; this backup can still
                // wake the manager later and release any managed-device suspension.
                PendingIntent backup = boundaryPendingIntent(context, ALARM_BACKUP_REQUEST_CODE);
                manager.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, next.getTimeInMillis(), backup);
            } else {
                manager.setExact(AlarmManager.RTC_WAKEUP, next.getTimeInMillis(), pending);
            }
        } catch (SecurityException denied) {
            try {
                manager.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, next.getTimeInMillis(), pending);
                PendingIntent backup = boundaryPendingIntent(context, ALARM_BACKUP_REQUEST_CODE);
                manager.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, next.getTimeInMillis(), backup);
            } catch (Exception ignored) {
                setLastState(context, "schedule_error");
            }
        } catch (Exception error) {
            setLastState(context, "schedule_error");
        }
    }

    private static PendingIntent boundaryPendingIntent(Context context, int requestCode) {
        Intent intent = new Intent(context, StudyModeAlarmReceiver.class);
        intent.setAction(ACTION_BOUNDARY);
        int flags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) flags |= PendingIntent.FLAG_IMMUTABLE;
        return PendingIntent.getBroadcast(context, requestCode, intent, flags);
    }

    private static void cancelBoundaryAlarm(Context context) {
        AlarmManager manager = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
        if (manager != null) {
            PendingIntent pending = boundaryPendingIntent(context, ALARM_REQUEST_CODE);
            PendingIntent backup = boundaryPendingIntent(context, ALARM_BACKUP_REQUEST_CODE);
            manager.cancel(pending);
            manager.cancel(backup);
            pending.cancel();
            backup.cancel();
        }
    }

    public static JSObject getStatus(Context context) {
        JSObject result = new JSObject();
        JSObject config = new JSObject();
        JSArray packages = new JSArray();
        for (String name : getSelectedPackages(context)) packages.put(name);
        JSArray days = new JSArray();
        List<Integer> orderedDays = new ArrayList<>(getSelectedDays(context));
        Collections.sort(orderedDays);
        for (Integer day : orderedDays) days.put(day);

        config.put("enabled", isEnabled(context));
        config.put("selectedPackageNames", packages);
        config.put("startHour", getStartHour(context));
        config.put("startMinute", getStartMinute(context));
        config.put("endHour", getEndHour(context));
        config.put("endMinute", getEndMinute(context));
        config.put("selectedDays", days);

        JSObject permissions = new JSObject();
        boolean accessibilityAvailable = StudyModeWindowRegistry.isAccessibilityServiceAvailable(context);
        boolean accessibilityEnabled = accessibilityAvailable
            && StudyModeWindowRegistry.isAccessibilityServiceEnabled(context);
        boolean accessibilityConsent = hasAccessibilityDisclosureConsent(context);
        boolean accessibilitySnapshotReady = StudyModeWindowRegistry.hasFreshSnapshot();
        permissions.put("usageAccess", hasUsageAccess(context));
        permissions.put("overlay", hasOverlayPermission(context));
        permissions.put("exactAlarm", hasExactAlarmPermission(context));
        permissions.put("batteryOptimizationIgnored", isBatteryOptimizationIgnored(context));
        permissions.put("notificationsEnabled", areNotificationsEnabled(context));
        // HyperOS autostart/background restrictions are OEM-controlled and are
        // not reliably queryable through public Android APIs.
        permissions.put("xiaomiDevice", isXiaomiDevice());
        permissions.put("deviceOwner", isDeviceOwner(context));
        permissions.put("profileOwner", isProfileOwner(context));
        permissions.put("dndAccess", hasNotificationPolicyAccess(context));
        permissions.put("accessibilityAvailable", accessibilityAvailable);
        permissions.put("accessibilityEnabled", accessibilityEnabled);
        permissions.put("accessibilityConsent", accessibilityConsent);
        permissions.put("accessibilitySnapshotReady", accessibilitySnapshotReady);

        List<String> applied = readAppliedPackages(context);
        JSArray appliedArray = new JSArray();
        for (String name : applied) appliedArray.put(name);
        DevicePolicyManager policy = (DevicePolicyManager) context.getSystemService(Context.DEVICE_POLICY_SERVICE);
        List<String> enforcedPackages = getEnforcedPackages(context);
        List<String> policyPackages = enforcedPackages;
        boolean strictInventoryAvailable = true;
        if (isPolicyOwner(context) && isProStrictModeActive(context)) {
            try {
                policyPackages = getPolicyEnforcedPackages(context);
            } catch (RuntimeException inventoryFailure) {
                strictInventoryAvailable = false;
                policyPackages = Collections.emptyList();
            }
        }
        List<String> suspended = isPolicyOwner(context)
            ? getActuallySuspendedPackages(policy, context, policyPackages)
            : new ArrayList<>();
        JSArray enforcedArray = new JSArray();
        for (String name : enforcedPackages) enforcedArray.put(name);
        StudyModeSessionStore.Session activeSession = sessionStore(context).getActiveSession(context);
        JSObject sessionJson = sessionStore(context).getActiveSessionJson(context);
        JSArray suspendedArray = new JSArray();
        for (String name : suspended) suspendedArray.put(name);

        String state = prefs(context).getString(KEY_LAST_STATE, isEnabled(context) ? "waiting_for_schedule" : "disabled");
        boolean enabled = isEnabled(context);
        boolean sessionActive = activeSession != null;
        boolean proEnabled = isProEnabled(context);
        boolean proActive = isProStrictModeActive(context);
        boolean usageLimitEnforced = isUsageLimitEnforced(context);
        boolean reelBlocking = isReelBlockingNow(context);
        boolean suspendActive = shouldEnforceNow(context) && (proActive || !enforcedPackages.isEmpty());
        boolean active = suspendActive || usageLimitEnforced || reelBlocking;
        boolean policyOwner = isPolicyOwner(context);
        boolean usageGranted = hasUsageAccess(context);
        boolean overlayGranted = hasOverlayPermission(context);
        boolean accessibilityMonitoringReady = accessibilityEnabled && accessibilityConsent
            && accessibilitySnapshotReady;
        boolean usageLookupFailed = StudyModeFocusService.hasForegroundLookupFailure();
        if (!enabled && !sessionActive && !usageLimitEnforced && !reelBlocking) {
            if (!"policy_failed".equals(state) && !"policy_unavailable".equals(state)) state = "disabled";
        } else if (!active) {
            state = enabled ? "waiting_for_schedule" : "session_inactive";
        } else if (policyOwner && !hasExactAlarmPermission(context)) {
            state = "exact_alarm_required";
        } else if (policyOwner) {
            if (!strictInventoryAvailable) state = "policy_failed";
            else if (!suspendActive && usageLimitEnforced) state = "usage_limit_monitoring";
            else if (!suspendActive && reelBlocking) state = "reel_limit_monitoring";
            else if ((policyPackages.isEmpty() && proActive) || (!policyPackages.isEmpty() && suspended.containsAll(policyPackages))) state = "system_suspension";
            else if (!suspended.isEmpty()) state = "partial_suspension";
            else if (!"policy_unavailable".equals(state)) state = "policy_failed";
        } else if (isReelLimitEnabled(context) && hasReelCapableBlockedApps(context)
            && (!accessibilityEnabled || !accessibilityConsent)) {
            state = "permission_required";
        } else if ((!usageGranted && (!accessibilityEnabled || !accessibilityConsent)) || !overlayGranted) {
            state = "permission_required";
        } else if (accessibilityEnabled && accessibilityConsent && !accessibilityMonitoringReady) {
            // Advanced multi-window mode is an explicit request for cross-window
            // coverage. UsageStats alone cannot prove that every visible pane was inspected.
            state = "monitoring_unavailable";
        } else if ((!usageGranted || usageLookupFailed) && !accessibilityMonitoringReady) {
            // Without Usage Access, a fresh complete Accessibility snapshot is the fallback.
            state = "monitoring_unavailable";
        } else if (!policyOwner) {
            // Never infer healthy monitoring from the foreground Service flag alone.
            // The Focus Service supplies a fresh HandlerThread heartbeat and verifies
            // the overlay attachment before it reports blocking_active.
            String monitorState = StudyModeFocusService.getMonitoringState();
            if ("focus_shield_running".equals(monitorState)
                || "focus_shield_starting".equals(monitorState)
                || "blocking_pending".equals(monitorState)
                || "blocking_active".equals(monitorState)
                || "monitoring_unavailable".equals(monitorState)
                || "overlay_failed".equals(monitorState)) {
                state = monitorState;
            } else if ("focus_shield_running".equals(state) || "focus_shield_starting".equals(state)
                || "accessibility_disconnected".equals(state)) {
                // Normalize states persisted by versions that did not track monitor health.
                state = "service_stopped";
            }
        }

        boolean exactFallback = Build.VERSION.SDK_INT >= Build.VERSION_CODES.S && !hasExactAlarmPermission(context);
        JSArray studyAppsArray = new JSArray();
        for (String packageName : getSelectedStudyAppPackages(context)) studyAppsArray.put(packageName);
        result.put("studyAppPackages", studyAppsArray);
        result.put("proEnabled", proEnabled);
        result.put("reminderIntervalMinutes", getReminderIntervalMinutes(context));
        result.put("screenTimeIslandEnabled", isScreenTimeIslandEnabled(context));
        result.put("screenTimeIslandIntervalMinutes", getScreenTimeIslandIntervalMinutes(context));
        result.put("config", config);
        result.put("permissions", permissions);
        result.put("scheduleActive", isScheduleActive(context));
        result.put("sessionActive", sessionActive);
        result.put("activeSession", sessionJson);
        result.put("enforcedPackages", enforcedArray);
        result.put("monitoringServiceRunning", StudyModeFocusService.isMonitoringHealthy());
        result.put("enforcementMode", isDeviceOwner(context) ? "device_owner"
            : (isProfileOwner(context) ? "profile_owner"
                : (hasForegroundMonitoringPermission(context) && hasOverlayPermission(context) ? "focus_shield" : "unavailable")));
        result.put("enforcementState", state);
        result.put("appliedPackages", appliedArray);
        result.put("suspendedPackages", suspendedArray);
        result.put("exactAlarmFallback", exactFallback);
        result.put("usageLimit", getUsageLimitStatusJson(context));
        result.put("reelLimit", getReelLimitStatusJson(context));
        result.put("nfc", getNfcStatus(context));
        result.put("usageLimitActive", isUsageLimitBlockingNow(context));
        result.put("reelLimitActive", isReelBlockingNow(context));
        return result;
    }

    // ===================== Daily Usage Limit & NFC Key =====================

    public static boolean isUsageLimitEnabled(Context context) {
        return context != null && prefs(context).getBoolean(KEY_USAGE_LIMIT_ENABLED, false);
    }

    public static int getUsageLimitDailyMinutes(Context context) {
        int raw = prefs(context).getInt(KEY_USAGE_LIMIT_DAILY_MINUTES, StudyModeLimitPolicy.DEFAULT_DAILY_LIMIT_MINUTES);
        return StudyModeLimitPolicy.sanitizeDailyLimitMinutes(raw);
    }

    public static boolean isPauseBeforeOpenEnabled(Context context) {
        return context == null || prefs(context).getBoolean(KEY_PAUSE_BEFORE_OPEN_ENABLED, true);
    }

    public static int getUsageLimitUnlockWindowMinutes(Context context) {
        int raw = prefs(context).getInt(
            KEY_USAGE_LIMIT_UNLOCK_WINDOW_MINUTES, StudyModeLimitPolicy.DEFAULT_UNLOCK_WINDOW_MINUTES);
        return StudyModeLimitPolicy.sanitizeUnlockWindowMinutes(raw);
    }

    public static boolean isUsageLimitOnboardingDone(Context context) {
        return context != null && prefs(context).getBoolean(KEY_USAGE_LIMIT_ONBOARDING_DONE, false);
    }

    public static int getUsageLimitBaselineMinutes(Context context) {
        return context == null ? 0 : Math.max(0, prefs(context).getInt(KEY_USAGE_LIMIT_BASELINE_MINUTES, 0));
    }

    public static long getUsageLimitLockUntilMs(Context context) {
        if (context == null) return 0L;
        SharedPreferences p = prefs(context);
        long until = p.getLong(KEY_USAGE_LIMIT_LOCK_UNTIL_MS, 0L);
        String dayKey = p.getString(KEY_USAGE_LIMIT_LOCK_DAY_KEY, "");
        return StudyModeLimitPolicy.isLockActive(until, dayKey, System.currentTimeMillis(), TimeZone.getDefault())
            ? until : 0L;
    }

    public static long getUsageLimitUnlockUntilMs(Context context) {
        if (context == null) return 0L;
        SharedPreferences p = prefs(context);
        long lockUntil = p.getLong(KEY_USAGE_LIMIT_LOCK_UNTIL_MS, 0L);
        long unlockUntil = p.getLong(KEY_USAGE_LIMIT_UNLOCK_UNTIL_MS, 0L);
        String dayKey = p.getString(KEY_USAGE_LIMIT_LOCK_DAY_KEY, "");
        long now = System.currentTimeMillis();
        TimeZone zone = TimeZone.getDefault();
        if (!StudyModeLimitPolicy.isLockActive(lockUntil, dayKey, now, zone)) return 0L;
        return StudyModeLimitPolicy.isUnlockActive(unlockUntil, dayKey, now, zone) ? unlockUntil : 0L;
    }

    public static boolean isUsageLimitLocked(Context context) {
        return isUsageLimitEnabled(context) && getUsageLimitLockUntilMs(context) > 0L;
    }

    public static boolean isUsageLimitUnlockActive(Context context) {
        return isUsageLimitLocked(context) && getUsageLimitUnlockUntilMs(context) > 0L;
    }

    public static boolean isUsageLimitEnforced(Context context) {
        return context != null && isUsageLimitEnabled(context) && !getSelectedPackages(context).isEmpty();
    }

    public static boolean isUsageLimitBlockingNow(Context context) {
        return isUsageLimitEnforced(context) && isUsageLimitLocked(context) && !isUsageLimitUnlockActive(context);
    }

    public static long getUsageLimitTodayUsageMs(Context context) {
        if (context == null) return 0L;
        SharedPreferences p = prefs(context);
        String todayKey = StudyModeLimitPolicy.localDayKey(System.currentTimeMillis(), TimeZone.getDefault());
        String snapDay = p.getString(KEY_USAGE_LIMIT_SNAPSHOT_DAY_KEY, "");
        if (!todayKey.equals(snapDay)) return 0L;
        return Math.max(0L, p.getLong(KEY_USAGE_LIMIT_SNAPSHOT_USAGE_MS, 0L));
    }

    public static synchronized void setUsageLimitConfig(
        Context context,
        boolean enabled,
        int dailyMinutes,
        boolean pauseBeforeOpenEnabled,
        int unlockWindowMinutes
    ) {
        if (context == null) throw new IllegalArgumentException("Study Mode context is unavailable.");
        if (!StudyModeLimitPolicy.isValidDailyLimitMinutes(dailyMinutes)) {
            throw new IllegalArgumentException("Daily limit must be between 15 and 720 minutes in 5-minute steps.");
        }
        if (!StudyModeLimitPolicy.isValidUnlockWindowMinutes(unlockWindowMinutes)) {
            throw new IllegalArgumentException("Choose a valid unlock window.");
        }
        if (enabled && getSelectedPackages(context).isEmpty()) {
            throw new IllegalArgumentException("Select at least one Blocked App before enabling Daily Limit.");
        }
        SharedPreferences p = prefs(context);
        SharedPreferences.Editor editor = p.edit()
            .putBoolean(KEY_USAGE_LIMIT_ENABLED, enabled)
            .putInt(KEY_USAGE_LIMIT_DAILY_MINUTES, dailyMinutes)
            .putBoolean(KEY_PAUSE_BEFORE_OPEN_ENABLED, pauseBeforeOpenEnabled)
            .putInt(KEY_USAGE_LIMIT_UNLOCK_WINDOW_MINUTES, unlockWindowMinutes);
        if (!enabled) {
            editor.remove(KEY_USAGE_LIMIT_LOCK_UNTIL_MS)
                .remove(KEY_USAGE_LIMIT_LOCK_DAY_KEY)
                .remove(KEY_USAGE_LIMIT_UNLOCK_UNTIL_MS);
            StudyModeNotificationCenter.cancelLimitNotifications(context);
        }
        if (!editor.commit()) {
            throw new IllegalStateException("Daily Limit settings could not be saved locally.");
        }
        if (enabled && hasUsageAccess(context)) {
            evaluateAndApplyUsageLimit(context, queryTodayUsageLimitMs(context, System.currentTimeMillis(), null, 0L),
                System.currentTimeMillis());
        }
        StudyModeFocusService.onUsageLimitSettingsChanged(context);
        reconcile(context);
    }

    public static synchronized void completeLimitOnboarding(
        Context context,
        int dailyMinutes,
        boolean pauseBeforeOpenEnabled,
        int baselineMinutes
    ) {
        if (context == null) throw new IllegalArgumentException("Study Mode context is unavailable.");
        if (!StudyModeLimitPolicy.isValidDailyLimitMinutes(dailyMinutes)) {
            throw new IllegalArgumentException("Daily limit must be between 15 and 720 minutes in 5-minute steps.");
        }
        SharedPreferences.Editor editor = prefs(context).edit()
            .putBoolean(KEY_USAGE_LIMIT_ONBOARDING_DONE, true)
            .putInt(KEY_USAGE_LIMIT_DAILY_MINUTES, dailyMinutes)
            .putBoolean(KEY_PAUSE_BEFORE_OPEN_ENABLED, pauseBeforeOpenEnabled)
            .putInt(KEY_USAGE_LIMIT_BASELINE_MINUTES, Math.max(0, baselineMinutes));
        if (!editor.commit()) {
            throw new IllegalStateException("Daily Limit onboarding state could not be saved.");
        }
        StudyModeFocusService.onUsageLimitSettingsChanged(context);
        reconcile(context);
    }

    public static synchronized boolean expireUsageLimitStateIfNeeded(Context context) {
        if (context == null) return false;
        SharedPreferences p = prefs(context);
        long now = System.currentTimeMillis();
        TimeZone zone = TimeZone.getDefault();
        String todayKey = StudyModeLimitPolicy.localDayKey(now, zone);
        long lockUntil = p.getLong(KEY_USAGE_LIMIT_LOCK_UNTIL_MS, 0L);
        String lockDayKey = p.getString(KEY_USAGE_LIMIT_LOCK_DAY_KEY, "");
        long unlockUntil = p.getLong(KEY_USAGE_LIMIT_UNLOCK_UNTIL_MS, 0L);
        boolean changed = false;
        SharedPreferences.Editor editor = p.edit();

        if (lockUntil > 0L && !StudyModeLimitPolicy.isLockActive(lockUntil, lockDayKey, now, zone)) {
            editor.remove(KEY_USAGE_LIMIT_LOCK_UNTIL_MS)
                .remove(KEY_USAGE_LIMIT_LOCK_DAY_KEY)
                .remove(KEY_USAGE_LIMIT_UNLOCK_UNTIL_MS);
            StudyModeNotificationCenter.cancelLimitNotifications(context);
            changed = true;
        } else if (unlockUntil > 0L && !StudyModeLimitPolicy.isUnlockActive(unlockUntil, lockDayKey, now, zone)) {
            editor.remove(KEY_USAGE_LIMIT_UNLOCK_UNTIL_MS);
            changed = true;
        }
        String snapDay = p.getString(KEY_USAGE_LIMIT_SNAPSHOT_DAY_KEY, "");
        if (!snapDay.isEmpty() && !todayKey.equals(snapDay)) {
            editor.putLong(KEY_USAGE_LIMIT_SNAPSHOT_USAGE_MS, 0L)
                .putString(KEY_USAGE_LIMIT_SNAPSHOT_DAY_KEY, todayKey)
                .putLong(KEY_USAGE_LIMIT_SNAPSHOT_AT_MS, now);
            changed = true;
        }
        if (changed) editor.commit();
        return changed;
    }

    public static synchronized void startUsageLimitLock(Context context, long lockUntilMs, String dayKey) {
        if (context == null || lockUntilMs <= 0L) return;
        prefs(context).edit()
            .putLong(KEY_USAGE_LIMIT_LOCK_UNTIL_MS, lockUntilMs)
            .putString(KEY_USAGE_LIMIT_LOCK_DAY_KEY, dayKey)
            .remove(KEY_USAGE_LIMIT_UNLOCK_UNTIL_MS)
            .commit();
        scheduleLimitBoundaryAlarm(context);
        StudyModeNotificationCenter.showLimitLocked(context, getUsageLimitDailyMinutes(context), lockUntilMs);
    }

    public static synchronized void grantUsageLimitUnlock(Context context, String source) {
        if (context == null) throw new IllegalArgumentException("Study Mode context is unavailable.");
        if (!"nfc".equals(source) && !"challenge".equals(source)) {
            throw new IllegalArgumentException("Unsupported unlock source.");
        }
        long now = System.currentTimeMillis();
        TimeZone zone = TimeZone.getDefault();
        long lockUntil = getUsageLimitLockUntilMs(context);
        String lockDayKey = prefs(context).getString(KEY_USAGE_LIMIT_LOCK_DAY_KEY, "");
        if (lockUntil <= now) return;
        int windowMinutes = getUsageLimitUnlockWindowMinutes(context);
        long unlockUntil = StudyModeLimitPolicy.computeUnlockUntilMs(windowMinutes, lockUntil, now, zone);
        prefs(context).edit()
            .putLong(KEY_USAGE_LIMIT_UNLOCK_UNTIL_MS, unlockUntil)
            .putString(KEY_USAGE_LIMIT_LOCK_DAY_KEY, lockDayKey.isEmpty() ? StudyModeLimitPolicy.localDayKey(now, zone) : lockDayKey)
            .commit();
        StudyModeNotificationCenter.showUnlocked(context, windowMinutes);
        StudyModeFocusService.onUsageLimitSettingsChanged(context);
        reconcile(context);
    }

    public static synchronized StudyModeLimitPolicy.Evaluation evaluateAndApplyUsageLimit(
        Context context,
        long todayUsageMs,
        long nowMs
    ) {
        SharedPreferences p = prefs(context);
        TimeZone zone = TimeZone.getDefault();
        String todayKey = StudyModeLimitPolicy.localDayKey(nowMs, zone);
        boolean sent10 = todayKey.equals(p.getString(KEY_USAGE_LIMIT_HEADS_UP_10_DAY_KEY, ""));
        boolean sent2 = todayKey.equals(p.getString(KEY_USAGE_LIMIT_HEADS_UP_2_DAY_KEY, ""));

        p.edit()
            .putLong(KEY_USAGE_LIMIT_SNAPSHOT_USAGE_MS, Math.max(0L, todayUsageMs))
            .putString(KEY_USAGE_LIMIT_SNAPSHOT_DAY_KEY, todayKey)
            .putLong(KEY_USAGE_LIMIT_SNAPSHOT_AT_MS, nowMs)
            .commit();

        StudyModeLimitPolicy.Evaluation eval = StudyModeLimitPolicy.evaluate(
            isUsageLimitEnabled(context),
            getUsageLimitDailyMinutes(context),
            todayUsageMs,
            p.getLong(KEY_USAGE_LIMIT_LOCK_UNTIL_MS, 0L),
            p.getString(KEY_USAGE_LIMIT_LOCK_DAY_KEY, ""),
            p.getLong(KEY_USAGE_LIMIT_UNLOCK_UNTIL_MS, 0L),
            sent10,
            sent2,
            nowMs,
            zone
        );

        if (eval.shouldStartLock) {
            startUsageLimitLock(context, eval.lockUntilMs, eval.dayKey);
        } else if (eval.headsUpThresholdMinutes == 2) {
            p.edit().putString(KEY_USAGE_LIMIT_HEADS_UP_2_DAY_KEY, eval.dayKey).commit();
            StudyModeNotificationCenter.showLimitHeadsUp(context, 2, eval.todayUsageMs, eval.limitMs);
        } else if (eval.headsUpThresholdMinutes == 10) {
            p.edit().putString(KEY_USAGE_LIMIT_HEADS_UP_10_DAY_KEY, eval.dayKey).commit();
            StudyModeNotificationCenter.showLimitHeadsUp(context, 10, eval.todayUsageMs, eval.limitMs);
        }
        return eval;
    }

    public static Map<String, Long> queryTodayPackageTotals(
        Context context,
        long nowWallMs,
        String livePackage,
        long liveSinceWallMs
    ) {
        Map<String, Long> totals = new HashMap<>();
        if (context == null || !hasUsageAccess(context)) return totals;
        TimeZone zone = TimeZone.getDefault();
        long dayStartMs = StudyModeLimitPolicy.dayStartMillis(nowWallMs, zone);
        long eventsStartMs = dayStartMs - 24L * 60L * 60L * 1000L;
        UsageStatsManager usageManager = (UsageStatsManager) context.getSystemService(Context.USAGE_STATS_SERVICE);
        if (usageManager == null) return totals;

        ArrayList<StudyModeDayUsage.Event> events = new ArrayList<>();
        int mappedEvents = 0;
        try {
            UsageEvents stream = usageManager.queryEvents(eventsStartMs, nowWallMs);
            if (stream != null) {
                UsageEvents.Event event = new UsageEvents.Event();
                while (stream.hasNextEvent()) {
                    stream.getNextEvent(event);
                    int rawType = event.getEventType();
                    int mappedType = -1;
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                        if (rawType == UsageEvents.Event.ACTIVITY_RESUMED) mappedType = StudyModeDayUsage.ACTIVITY_RESUMED;
                        else if (rawType == UsageEvents.Event.ACTIVITY_PAUSED) mappedType = StudyModeDayUsage.ACTIVITY_PAUSED;
                    } else {
                        if (rawType == UsageEvents.Event.MOVE_TO_FOREGROUND) mappedType = StudyModeDayUsage.MOVE_TO_FOREGROUND;
                        else if (rawType == UsageEvents.Event.MOVE_TO_BACKGROUND) mappedType = StudyModeDayUsage.MOVE_TO_BACKGROUND;
                    }
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                        if (rawType == UsageEvents.Event.SCREEN_NON_INTERACTIVE) mappedType = StudyModeDayUsage.SCREEN_NON_INTERACTIVE;
                        else if (rawType == UsageEvents.Event.KEYGUARD_SHOWN) mappedType = StudyModeDayUsage.KEYGUARD_SHOWN;
                        else if (rawType == UsageEvents.Event.DEVICE_SHUTDOWN) mappedType = StudyModeDayUsage.DEVICE_SHUTDOWN;
                    }
                    if (mappedType >= 0) {
                        events.add(new StudyModeDayUsage.Event(
                            event.getTimeStamp(), event.getPackageName(), event.getClassName(), mappedType));
                        mappedEvents++;
                    }
                }
            }
        } catch (RuntimeException unavailable) {
            events.clear();
            mappedEvents = 0;
        }

        if (mappedEvents > 0) {
            StudyModeDayUsage.Result result = StudyModeDayUsage.aggregate(dayStartMs, nowWallMs, zone, events);
            if (livePackage != null && !livePackage.isEmpty()
                && !result.isPackageActiveAtEnd(livePackage)
                && liveSinceWallMs > 0L && liveSinceWallMs <= nowWallMs) {
                events.add(new StudyModeDayUsage.Event(
                    Math.max(dayStartMs, liveSinceWallMs),
                    livePackage,
                    "__limit_live_session__",
                    StudyModeDayUsage.ACTIVITY_RESUMED
                ));
                result = StudyModeDayUsage.aggregate(dayStartMs, nowWallMs, zone, events);
            }
            totals.putAll(result.totals());
            return totals;
        }

        try {
            List<UsageStats> daily = usageManager.queryUsageStats(
                UsageStatsManager.INTERVAL_DAILY, dayStartMs, nowWallMs);
            if (daily != null) {
                for (UsageStats stats : daily) {
                    if (stats == null || stats.getPackageName() == null) continue;
                    long fg = Math.max(0L, stats.getTotalTimeInForeground());
                    if (fg <= 0L) continue;
                    String pkg = stats.getPackageName();
                    Long prev = totals.get(pkg);
                    long base = prev == null ? 0L : prev;
                    totals.put(pkg, fg > Long.MAX_VALUE - base ? Long.MAX_VALUE : base + fg);
                }
            }
        } catch (RuntimeException ignored) {}
        return totals;
    }

    public static long queryTodayUsageLimitMs(
        Context context,
        long nowWallMs,
        String livePackage,
        long liveSinceWallMs
    ) {
        if (context == null || !hasUsageAccess(context)) return getUsageLimitTodayUsageMs(context);
        List<String> selected = getSelectedPackages(context);
        if (selected.isEmpty()) return 0L;
        long dayStartMs = StudyModeLimitPolicy.dayStartMillis(nowWallMs, TimeZone.getDefault());
        Map<String, Long> totals = queryTodayPackageTotals(context, nowWallMs, livePackage, liveSinceWallMs);
        return StudyModeUsageQuota.sumSelectedUsageFromTotals(totals, selected, dayStartMs, nowWallMs);
    }

    public static JSObject refreshUsageLimit(Context context) {
        long now = System.currentTimeMillis();
        if (context != null && hasUsageAccess(context)) {
            long usageMs = queryTodayUsageLimitMs(context, now, null, 0L);
            StudyModeLimitPolicy.Evaluation eval = evaluateAndApplyUsageLimit(context, usageMs, now);
            if (eval.shouldStartLock) {
                reconcile(context);
            }
        }
        return getUsageLimitStatusJson(context);
    }

    public static JSObject queryUsageBaseline(Context context) {
        JSObject out = new JSObject();
        JSArray appsArray = new JSArray();
        if (context == null || !hasUsageAccess(context)) {
            out.put("todayTotalMs", 0L);
            out.put("requiresUsageAccess", true);
            out.put("apps", appsArray);
            return out;
        }
        long now = System.currentTimeMillis();
        long dayStartMs = StudyModeLimitPolicy.dayStartMillis(now, TimeZone.getDefault());
        Map<String, Long> totals = queryTodayPackageTotals(context, now, null, 0L);
        List<String> selected = getSelectedPackages(context);
        StudyModeUsageQuota.Baseline baseline = StudyModeUsageQuota.buildBaseline(
            totals, selected, dayStartMs, now, 12);
        PackageManager pm = context.getPackageManager();
        for (StudyModeUsageQuota.AppUsageEntry entry : baseline.apps) {
            String label = entry.packageName;
            try {
                CharSequence resolved = pm.getApplicationLabel(pm.getApplicationInfo(entry.packageName, 0));
                if (resolved != null && resolved.length() > 0) label = resolved.toString();
            } catch (Exception ignored) {}
            JSObject item = new JSObject();
            item.put("packageName", entry.packageName);
            item.put("label", label);
            item.put("usageMs", entry.usageMs);
            appsArray.put(item);
        }
        out.put("todayTotalMs", baseline.totalMs);
        out.put("requiresUsageAccess", false);
        out.put("apps", appsArray);
        return out;
    }

    public static JSObject getUsageLimitStatusJson(Context context) {
        JSObject json = new JSObject();
        long now = System.currentTimeMillis();
        boolean enabled = isUsageLimitEnabled(context);
        int dailyMinutes = getUsageLimitDailyMinutes(context);
        long limitMs = StudyModeLimitPolicy.dailyLimitMillis(dailyMinutes);
        long todayUsageMs = getUsageLimitTodayUsageMs(context);
        long remainingMs = Math.max(0L, limitMs - todayUsageMs);
        long lockUntilMs = getUsageLimitLockUntilMs(context);
        long unlockUntilMs = getUsageLimitUnlockUntilMs(context);
        boolean locked = enabled && lockUntilMs > now;
        boolean unlockActive = locked && unlockUntilMs > now;
        SharedPreferences p = prefs(context);
        json.put("enabled", enabled);
        json.put("dailyMinutes", dailyMinutes);
        json.put("todayUsageMs", todayUsageMs);
        json.put("limitMs", limitMs);
        json.put("remainingMs", remainingMs);
        json.put("locked", locked);
        json.put("lockUntilMs", locked ? lockUntilMs : 0L);
        json.put("unlockActive", unlockActive);
        json.put("unlockUntilMs", unlockActive ? unlockUntilMs : 0L);
        json.put("unlockWindowMinutes", getUsageLimitUnlockWindowMinutes(context));
        json.put("pauseBeforeOpenEnabled", isPauseBeforeOpenEnabled(context));
        json.put("onboardingDone", isUsageLimitOnboardingDone(context));
        json.put("baselineMinutes", getUsageLimitBaselineMinutes(context));
        json.put("snapshotAtMs", p.getLong(KEY_USAGE_LIMIT_SNAPSHOT_AT_MS, 0L));
        json.put("requiresUsageAccess", !hasUsageAccess(context));
        return json;
    }

    private static PendingIntent limitBoundaryPendingIntent(Context context) {
        Intent intent = new Intent(context, StudyModeAlarmReceiver.class);
        intent.setAction(ACTION_LIMIT_BOUNDARY);
        int flags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) flags |= PendingIntent.FLAG_IMMUTABLE;
        return PendingIntent.getBroadcast(context, LIMIT_BOUNDARY_ALARM_REQUEST_CODE, intent, flags);
    }

    private static void scheduleLimitBoundaryAlarm(Context context) {
        if (context == null || !isUsageLimitEnforced(context)) {
            cancelLimitBoundaryAlarm(context);
            return;
        }
        long now = System.currentTimeMillis();
        TimeZone zone = TimeZone.getDefault();
        long trigger = StudyModeLimitPolicy.nextLocalMidnightMillis(now, zone);
        long unlockUntil = getUsageLimitUnlockUntilMs(context);
        long lockUntil = getUsageLimitLockUntilMs(context);
        if (unlockUntil > now && unlockUntil < trigger) trigger = unlockUntil;
        else if (lockUntil > now && lockUntil < trigger) trigger = lockUntil;

        AlarmManager manager = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
        if (manager == null) return;
        PendingIntent pending = limitBoundaryPendingIntent(context);
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S && !manager.canScheduleExactAlarms()) {
                manager.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, trigger, pending);
            } else if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                manager.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, trigger, pending);
            } else {
                manager.setExact(AlarmManager.RTC_WAKEUP, trigger, pending);
            }
        } catch (Exception denied) {
            try {
                manager.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, trigger, pending);
            } catch (Exception ignored) {}
        }
    }

    private static void cancelLimitBoundaryAlarm(Context context) {
        AlarmManager manager = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
        if (manager == null) return;
        PendingIntent pending = limitBoundaryPendingIntent(context);
        manager.cancel(pending);
        pending.cancel();
    }

    public static synchronized void onLimitBoundaryAlarm(Context context) {
        if (context == null) return;
        expireUsageLimitStateIfNeeded(context);
        reconcile(context);
        StudyModeFocusService.requestImmediateEvaluation();
    }

    // ===================== Reel Limit =====================

    public static boolean isReelLimitEnabled(Context context) {
        return context != null && prefs(context).getBoolean(KEY_REEL_LIMIT_ENABLED, false);
    }

    public static int getReelLimitDailyCount(Context context) {
        int raw = context == null ? StudyModeReelPolicy.DEFAULT_DAILY_REEL_LIMIT
            : prefs(context).getInt(KEY_REEL_LIMIT_DAILY_COUNT, StudyModeReelPolicy.DEFAULT_DAILY_REEL_LIMIT);
        return StudyModeReelPolicy.sanitizeDailyReelLimit(raw);
    }

    public static boolean hasReelCapableBlockedApps(Context context) {
        if (context == null) return false;
        for (String packageName : getSelectedPackages(context)) {
            if (StudyModeReelPolicy.isReelCapablePackage(packageName)) return true;
        }
        return false;
    }

    public static int getReelCountToday(Context context) {
        if (context == null) return 0;
        SharedPreferences p = prefs(context);
        String todayKey = StudyModeLimitPolicy.localDayKey(System.currentTimeMillis(), TimeZone.getDefault());
        if (!todayKey.equals(p.getString(KEY_REEL_COUNT_DAY_KEY, ""))) return 0;
        return Math.max(0, p.getInt(KEY_REEL_COUNT, 0));
    }

    public static long getReelLockUntilMs(Context context) {
        if (context == null) return 0L;
        SharedPreferences p = prefs(context);
        long until = p.getLong(KEY_REEL_LOCK_UNTIL_MS, 0L);
        String dayKey = p.getString(KEY_REEL_LOCK_DAY_KEY, "");
        return StudyModeLimitPolicy.isLockActive(until, dayKey, System.currentTimeMillis(), TimeZone.getDefault())
            ? until : 0L;
    }

    public static boolean isReelLocked(Context context) {
        return isReelLimitEnabled(context) && getReelLockUntilMs(context) > 0L;
    }

    public static boolean isReelLimitEnforced(Context context) {
        return context != null && isReelLimitEnabled(context) && hasReelCapableBlockedApps(context);
    }

    /** Strict: a reel lock has no unlock window, NFC, or challenge override. */
    public static boolean isReelBlockingNow(Context context) {
        return isReelLimitEnforced(context) && isReelLocked(context);
    }

    /** Counting runs whenever the limit is armed, consented, and not yet locked. */
    public static boolean isReelCountingRequired(Context context) {
        return isReelLimitEnforced(context) && !isReelLocked(context)
            && hasAccessibilityDisclosureConsent(context);
    }

    public static synchronized void setReelLimitConfig(Context context, boolean enabled, int dailyCount) {
        if (context == null) throw new IllegalArgumentException("Study Mode context is unavailable.");
        if (!StudyModeReelPolicy.isValidDailyReelLimit(dailyCount)) {
            throw new IllegalArgumentException("Reel limit must be between 5 and 500 reels in 5-reel steps.");
        }
        if (enabled && !hasReelCapableBlockedApps(context)) {
            throw new IllegalArgumentException("Select at least one reel-capable Blocked App before enabling Reel Limit.");
        }
        SharedPreferences.Editor editor = prefs(context).edit()
            .putBoolean(KEY_REEL_LIMIT_ENABLED, enabled)
            .putInt(KEY_REEL_LIMIT_DAILY_COUNT, dailyCount);
        if (!enabled) {
            editor.remove(KEY_REEL_LOCK_UNTIL_MS).remove(KEY_REEL_LOCK_DAY_KEY);
        }
        if (!editor.commit()) {
            throw new IllegalStateException("Reel Limit settings could not be saved locally.");
        }
        if (enabled) {
            // Re-arming with an already exhausted budget locks immediately.
            long nowMs = System.currentTimeMillis();
            TimeZone zone = TimeZone.getDefault();
            StudyModeReelPolicy.Evaluation eval = StudyModeReelPolicy.evaluate(
                true,
                dailyCount,
                getReelCountToday(context),
                prefs(context).getLong(KEY_REEL_LOCK_UNTIL_MS, 0L),
                prefs(context).getString(KEY_REEL_LOCK_DAY_KEY, ""),
                nowMs,
                zone
            );
            if (eval.shouldStartLock) {
                prefs(context).edit()
                    .putLong(KEY_REEL_LOCK_UNTIL_MS, eval.lockUntilMs)
                    .putString(KEY_REEL_LOCK_DAY_KEY, eval.dayKey)
                    .commit();
            }
        }
        StudyModeFocusService.onReelLimitChanged(context);
        reconcile(context);
    }

    /**
     * Records one dwell-verified reel from the Accessibility counter. Returns
     * false when the app is not a blocked reel app or no count was stored.
     */
    public static synchronized boolean recordReelCounted(Context context, String packageName, long nowMs) {
        if (context == null || packageName == null) return false;
        if (!isReelLimitEnabled(context) || !hasAccessibilityDisclosureConsent(context)) return false;
        if (!StudyModeReelPolicy.isCountableReelPackage(packageName, getSelectedPackages(context))) return false;
        if (isReelLocked(context)) return false;
        TimeZone zone = TimeZone.getDefault();
        String todayKey = StudyModeLimitPolicy.localDayKey(nowMs, zone);
        SharedPreferences p = prefs(context);
        int count = todayKey.equals(p.getString(KEY_REEL_COUNT_DAY_KEY, ""))
            ? Math.max(0, p.getInt(KEY_REEL_COUNT, 0)) : 0;
        count++;
        p.edit().putInt(KEY_REEL_COUNT, count)
            .putString(KEY_REEL_COUNT_DAY_KEY, todayKey).commit();
        StudyModeReelPolicy.Evaluation eval = StudyModeReelPolicy.evaluate(
            true,
            getReelLimitDailyCount(context),
            count,
            p.getLong(KEY_REEL_LOCK_UNTIL_MS, 0L),
            p.getString(KEY_REEL_LOCK_DAY_KEY, ""),
            nowMs,
            zone
        );
        if (eval.shouldStartLock) {
            p.edit().putLong(KEY_REEL_LOCK_UNTIL_MS, eval.lockUntilMs)
                .putString(KEY_REEL_LOCK_DAY_KEY, eval.dayKey).commit();
            scheduleReelBoundaryAlarm(context);
            notifyReelLimitReached(context);
        }
        return true;
    }

    private static void notifyReelLimitReached(Context context) {
        try {
            if (StudyModeFocusService.isMonitoringHealthy()) {
                StudyModeFocusService.requestImmediateEvaluation();
            } else {
                // Accessibility callbacks run in the background; use the
                // exact-alarm recovery path instead of starting the FGS directly.
                requestFocusServiceRecovery(context, "reel_limit_reached");
            }
        } catch (RuntimeException ignored) {
            // Transient recovery failure must not break reel counting.
        }
    }

    public static synchronized boolean expireReelLimitStateIfNeeded(Context context) {
        if (context == null) return false;
        SharedPreferences p = prefs(context);
        long now = System.currentTimeMillis();
        TimeZone zone = TimeZone.getDefault();
        String todayKey = StudyModeLimitPolicy.localDayKey(now, zone);
        boolean changed = false;
        SharedPreferences.Editor editor = p.edit();
        long lockUntil = p.getLong(KEY_REEL_LOCK_UNTIL_MS, 0L);
        String lockDayKey = p.getString(KEY_REEL_LOCK_DAY_KEY, "");
        if (lockUntil > 0L && !StudyModeLimitPolicy.isLockActive(lockUntil, lockDayKey, now, zone)) {
            editor.remove(KEY_REEL_LOCK_UNTIL_MS).remove(KEY_REEL_LOCK_DAY_KEY);
            changed = true;
        }
        String countDayKey = p.getString(KEY_REEL_COUNT_DAY_KEY, "");
        if (!countDayKey.isEmpty() && !todayKey.equals(countDayKey)) {
            editor.putInt(KEY_REEL_COUNT, 0).putString(KEY_REEL_COUNT_DAY_KEY, todayKey);
            changed = true;
        }
        if (changed) editor.commit();
        return changed;
    }

    public static JSObject getReelLimitStatusJson(Context context) {
        JSObject json = new JSObject();
        boolean enabled = isReelLimitEnabled(context);
        int dailyCount = getReelLimitDailyCount(context);
        int todayCount = getReelCountToday(context);
        long lockUntilMs = getReelLockUntilMs(context);
        boolean locked = enabled && lockUntilMs > 0L;
        boolean accessibilityAvailable = StudyModeWindowRegistry.isAccessibilityServiceAvailable(context);
        boolean accessibilityEnabled = accessibilityAvailable
            && StudyModeWindowRegistry.isAccessibilityServiceEnabled(context);
        boolean accessibilityConsent = context != null && hasAccessibilityDisclosureConsent(context);
        json.put("enabled", enabled);
        json.put("dailyCount", dailyCount);
        json.put("todayCount", todayCount);
        json.put("remaining", Math.max(0, dailyCount - todayCount));
        json.put("locked", locked);
        json.put("lockUntilMs", locked ? lockUntilMs : 0L);
        json.put("accessibilityAvailable", accessibilityAvailable);
        json.put("accessibilityEnabled", accessibilityEnabled);
        json.put("accessibilityConsent", accessibilityConsent);
        json.put("requiresAccessibility", enabled && hasReelCapableBlockedApps(context)
            && (!accessibilityEnabled || !accessibilityConsent));
        JSArray supported = new JSArray();
        for (String packageName : StudyModeReelPolicy.getReelCapablePackages()) supported.put(packageName);
        json.put("supportedPackages", supported);
        JSArray blocked = new JSArray();
        if (context != null) {
            for (String packageName : getSelectedPackages(context)) {
                if (StudyModeReelPolicy.isReelCapablePackage(packageName)) blocked.put(packageName);
            }
        }
        json.put("blockedPackages", blocked);
        return json;
    }

    private static PendingIntent reelBoundaryPendingIntent(Context context) {
        Intent intent = new Intent(context, StudyModeAlarmReceiver.class);
        intent.setAction(ACTION_REEL_BOUNDARY);
        int flags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) flags |= PendingIntent.FLAG_IMMUTABLE;
        return PendingIntent.getBroadcast(context, REEL_BOUNDARY_ALARM_REQUEST_CODE, intent, flags);
    }

    private static void scheduleReelBoundaryAlarm(Context context) {
        if (context == null || !isReelLimitEnforced(context)) {
            cancelReelBoundaryAlarm(context);
            return;
        }
        long trigger = StudyModeLimitPolicy.nextLocalMidnightMillis(System.currentTimeMillis(), TimeZone.getDefault());
        AlarmManager manager = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
        if (manager == null) return;
        PendingIntent pending = reelBoundaryPendingIntent(context);
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S && !manager.canScheduleExactAlarms()) {
                manager.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, trigger, pending);
            } else if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                manager.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, trigger, pending);
            } else {
                manager.setExact(AlarmManager.RTC_WAKEUP, trigger, pending);
            }
        } catch (Exception denied) {
            try {
                manager.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, trigger, pending);
            } catch (Exception ignored) {}
        }
    }

    private static void cancelReelBoundaryAlarm(Context context) {
        if (context == null) return;
        AlarmManager manager = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
        PendingIntent pending = reelBoundaryPendingIntent(context);
        if (manager != null) manager.cancel(pending);
        pending.cancel();
    }

    public static synchronized void onReelBoundaryAlarm(Context context) {
        if (context == null) return;
        expireReelLimitStateIfNeeded(context);
        reconcile(context);
        StudyModeFocusService.requestImmediateEvaluation();
    }

    // ---- NFC key configuration (UID hash only) ----

    public static boolean isNfcHardwareAvailable(Context context) {
        if (context == null) return false;
        try {
            PackageManager pm = context.getPackageManager();
            return pm.hasSystemFeature(PackageManager.FEATURE_NFC)
                && NfcAdapter.getDefaultAdapter(context) != null;
        } catch (RuntimeException unavailable) {
            return false;
        }
    }

    public static boolean isNfcSystemEnabled(Context context) {
        if (context == null) return false;
        try {
            NfcAdapter adapter = NfcAdapter.getDefaultAdapter(context);
            return adapter != null && adapter.isEnabled();
        } catch (RuntimeException unavailable) {
            return false;
        }
    }

    public static boolean isNfcUnlockEnabled(Context context) {
        return context != null && prefs(context).getBoolean(KEY_NFC_UNLOCK_ENABLED, false);
    }

    public static String getNfcTagMode(Context context) {
        if (context == null) return StudyModeNfcTag.TAG_MODE_REGISTERED;
        return StudyModeNfcTag.sanitizeTagMode(
            prefs(context).getString(KEY_NFC_TAG_MODE, StudyModeNfcTag.TAG_MODE_REGISTERED));
    }

    public static boolean hasRegisteredNfcTag(Context context) {
        if (context == null) return false;
        SharedPreferences p = prefs(context);
        return !p.getString(KEY_NFC_TAG_SALT, "").isEmpty()
            && !p.getString(KEY_NFC_TAG_ID_HASH, "").isEmpty();
    }

    public static String getMaskedNfcTagId(Context context) {
        if (context == null) return "";
        return StudyModeNfcTag.maskHash(prefs(context).getString(KEY_NFC_TAG_ID_HASH, ""));
    }

    public static synchronized void setNfcConfig(Context context, boolean enabled, String tagMode) {
        if (context == null) throw new IllegalArgumentException("Study Mode context is unavailable.");
        if (!StudyModeNfcTag.isValidTagMode(tagMode)) {
            throw new IllegalArgumentException("NFC tag mode must be 'registered' or 'any'.");
        }
        if (!prefs(context).edit()
            .putBoolean(KEY_NFC_UNLOCK_ENABLED, enabled)
            .putString(KEY_NFC_TAG_MODE, tagMode)
            .commit()) {
            throw new IllegalStateException("NFC settings could not be saved locally.");
        }
    }

    public static synchronized String registerNfcTag(Context context, String uidHex) {
        if (context == null) throw new IllegalArgumentException("Study Mode context is unavailable.");
        String normalized = StudyModeNfcTag.normalizeUidHex(uidHex);
        if (normalized.isEmpty()) {
            throw new IllegalArgumentException("Invalid NFC tag ID.");
        }
        String salt = StudyModeNfcTag.generateSaltHex();
        String hash = StudyModeNfcTag.hashUid(salt, normalized);
        prefs(context).edit()
            .putBoolean(KEY_NFC_UNLOCK_ENABLED, true)
            .putString(KEY_NFC_TAG_SALT, salt)
            .putString(KEY_NFC_TAG_ID_HASH, hash)
            .putLong(KEY_NFC_REGISTERED_AT_MS, System.currentTimeMillis())
            .commit();
        return StudyModeNfcTag.maskHash(hash);
    }

    public static boolean matchesNfcTag(Context context, String uidHex) {
        if (context == null) return false;
        SharedPreferences p = prefs(context);
        return StudyModeNfcTag.matches(
            getNfcTagMode(context),
            p.getString(KEY_NFC_TAG_SALT, ""),
            p.getString(KEY_NFC_TAG_ID_HASH, ""),
            uidHex
        );
    }

    public static synchronized void clearNfcTag(Context context) {
        if (context == null) return;
        prefs(context).edit()
            .remove(KEY_NFC_TAG_SALT)
            .remove(KEY_NFC_TAG_ID_HASH)
            .remove(KEY_NFC_REGISTERED_AT_MS)
            .commit();
    }

    public static JSObject getNfcStatus(Context context) {
        JSObject json = new JSObject();
        SharedPreferences p = prefs(context);
        json.put("hardwareAvailable", isNfcHardwareAvailable(context));
        json.put("systemEnabled", isNfcSystemEnabled(context));
        json.put("enabled", isNfcUnlockEnabled(context));
        json.put("tagMode", getNfcTagMode(context));
        json.put("hasRegisteredTag", hasRegisteredNfcTag(context));
        json.put("maskedTagId", getMaskedNfcTagId(context));
        json.put("registeredAtMs", p.getLong(KEY_NFC_REGISTERED_AT_MS, 0L));
        return json;
    }

    /** Shared settings Intent resolver used by StudyModePlugin and permission-health notifications. */
    public static Intent buildPermissionSettingsIntent(Context context, String permission) {
        if (context == null || permission == null) return null;
        String pkg = context.getPackageName();
        switch (permission) {
            case "usage":
                return new Intent(Settings.ACTION_USAGE_ACCESS_SETTINGS);
            case "overlay":
                return new Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION, Uri.parse("package:" + pkg));
            case "oemBackground":
                return new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:" + pkg));
            case "battery":
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                    return new Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS);
                }
                return new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:" + pkg));
            case "notifications":
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                    Intent intent = new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS);
                    intent.putExtra(Settings.EXTRA_APP_PACKAGE, pkg);
                    return intent;
                }
                return new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:" + pkg));
            case "exactAlarm":
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                    return new Intent(Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM, Uri.parse("package:" + pkg));
                }
                return null;
            case "dnd":
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                    return new Intent(Settings.ACTION_NOTIFICATION_POLICY_ACCESS_SETTINGS);
                }
                return null;
            case "nfc":
                return new Intent(Settings.ACTION_NFC_SETTINGS);
            case "accessibility":
                return new Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS);
            default:
                return null;
        }
    }

    private static ComponentName getAdminComponent(Context context) {
        return new ComponentName(context, StudyModeDeviceAdminReceiver.class);
    }

    public static boolean isDeviceOwner(Context context) {
        DevicePolicyManager policy = (DevicePolicyManager) context.getSystemService(Context.DEVICE_POLICY_SERVICE);
        return policy != null && policy.isDeviceOwnerApp(context.getPackageName());
    }

    public static boolean isProfileOwner(Context context) {
        DevicePolicyManager policy = (DevicePolicyManager) context.getSystemService(Context.DEVICE_POLICY_SERVICE);
        return policy != null && policy.isProfileOwnerApp(context.getPackageName());
    }
}
