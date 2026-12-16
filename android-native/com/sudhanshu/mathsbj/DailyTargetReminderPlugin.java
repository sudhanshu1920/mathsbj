package com.sudhanshu.mathsbj;

import android.Manifest;
import android.app.Activity;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.os.Build;

import androidx.core.content.ContextCompat;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

import org.json.JSONArray;
import org.json.JSONException;

import java.text.ParseException;
import java.text.SimpleDateFormat;
import java.util.Calendar;
import java.util.Date;
import java.util.HashSet;
import java.util.Locale;
import java.util.Set;

import java.lang.reflect.Method;

@CapacitorPlugin(
    name = "MathMasterNotifications",
    permissions = {
        @Permission(alias = "postNotifications", strings = { Manifest.permission.POST_NOTIFICATIONS })
    }
)
public class DailyTargetReminderPlugin extends Plugin {
    private static final String PREFS = "math_master_background_notifications";

    @PluginMethod
    public void requestPermission(PluginCall call) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU
            || ContextCompat.checkSelfPermission(getContext(), Manifest.permission.POST_NOTIFICATIONS)
                == PackageManager.PERMISSION_GRANTED) {
            JSObject result = new JSObject();
            result.put("granted", true);
            call.resolve(result);
            return;
        }
        requestPermissionForAlias("postNotifications", call, "notificationPermissionResult");
    }

    @PermissionCallback
    private void notificationPermissionResult(PluginCall call) {
        JSObject result = new JSObject();
        result.put("granted", Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU
            || ContextCompat.checkSelfPermission(getContext(), Manifest.permission.POST_NOTIFICATIONS)
                == PackageManager.PERMISSION_GRANTED);
        call.resolve(result);
    }

    @PluginMethod
    public void syncWidgetProgress(PluginCall call) {
        try {
            Integer targetValue = call.getInt("targetMinutes");
            Double elapsedValue = call.getDouble("elapsedSeconds");
            Integer currentStreak = call.getInt("currentStreak");
            String dayKey = call.getString("dayKey");
            String completedDaysJson = call.getString("completedDaysJson");

            if (targetValue == null || targetValue < 1 || targetValue > 1440
                || elapsedValue == null || Double.isNaN(elapsedValue) || Double.isInfinite(elapsedValue)
                || elapsedValue < 0d || elapsedValue > 86400d
                || currentStreak == null || currentStreak < 0 || currentStreak > 1000000
                || !isValidLocalDateKey(dayKey)) {
                call.reject("Invalid local study progress snapshot.");
                return;
            }

            MathMasterHomeWidgetProvider.syncProgressSnapshot(
                getContext(), targetValue, (long) Math.floor(elapsedValue),
                currentStreak, dayKey, sanitizeCompletedDaysJson(completedDaysJson)
            );
            JSObject result = new JSObject();
            result.put("synced", true);
            call.resolve(result);
        } catch (Exception error) {
            call.reject("Unable to sync local study widget progress.", error);
        }
    }

    @PluginMethod
    public void syncDailyTarget(PluginCall call) {
        try {
            Boolean enabledValue = call.getBoolean("enabled");
            Integer targetValue = call.getInt("targetMinutes");
            Double elapsedValue = call.getDouble("elapsedSeconds");
            String dayKey = call.getString("dayKey");
            String schedule = call.getString("scheduleMinutesJson");
            String marathi = call.getString("marathiMessagesJson");
            String hindi = call.getString("hindiMessagesJson");
            Integer currentStreak = call.getInt("currentStreak");
            String completedDaysJson = call.getString("completedDaysJson");

            int targetMinutes = targetValue == null ? 5 : Math.max(1, targetValue);
            long elapsedSeconds = elapsedValue == null ? 0L : Math.max(0L, (long) Math.floor(elapsedValue));
            boolean completed = elapsedSeconds >= targetMinutes * 60L;
            boolean enabled = Boolean.TRUE.equals(enabledValue);
            String safeDayKey = isValidLocalDateKey(dayKey) ? dayKey : "";

            SharedPreferences preferences = getContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE);
            preferences.edit()
                .putBoolean("enabled", enabled)
                .putInt("targetMinutes", targetMinutes)
                .putLong("elapsedSeconds", elapsedSeconds)
                .putBoolean("completed", completed)
                .putString("dayKey", safeDayKey)
                .putString("scheduleMinutesJson", schedule == null ? "[]" : schedule)
                .putInt("schedulePolicyVersion", DailyTargetReminderReceiver.REMINDER_POLICY_VERSION)
                .putString("marathiMessagesJson", marathi == null ? "[]" : marathi)
                .putString("hindiMessagesJson", hindi == null ? "[]" : hindi)
                .apply();

            String safeCompletedDaysJson = sanitizeCompletedDaysJson(completedDaysJson);
            if (!safeDayKey.isEmpty()) {
                MathMasterHomeWidgetProvider.syncProgressSnapshot(
                    getContext(), targetMinutes, elapsedSeconds,
                    currentStreak == null ? 0 : currentStreak,
                    safeDayKey, safeCompletedDaysJson
                );
            }

            boolean scheduled = false;
            if (enabled && hasNotificationPermission(getContext())) {
                // scheduleNext cancels today\'s remaining alarms if the goal is
                // complete, but leaves the next day\'s noon alarm queued.
                scheduled = DailyTargetReminderReceiver.scheduleNext(getContext());
            } else {
                DailyTargetReminderReceiver.cancelScheduled(getContext());
                DailyTargetReminderReceiver.cancelVisibleReminder(getContext());
            }

            JSObject result = new JSObject();
            boolean syncSucceeded = !enabled || (hasNotificationPermission(getContext()) && scheduled);
            result.put("synced", syncSucceeded);
            result.put("scheduled", enabled && hasNotificationPermission(getContext()) && scheduled);
            if (!syncSucceeded) android.util.Log.w("MathAppReminders", "Notification preference sync could not create a pending reminder alarm.");
            call.resolve(result);
        } catch (Exception error) {
            call.reject("Unable to sync daily target reminders.", error);
        }
    }

    @PluginMethod
    public void consumeNotificationAction(PluginCall call) {
        JSObject result = new JSObject();
        Activity activity = getActivity();
        Intent intent = activity == null ? null : activity.getIntent();
        if (intent == null) {
            call.resolve(result);
            return;
        }
        String action = intent.getStringExtra("mathmaster_notification_action");
        if (action == null || action.isEmpty()) {
            call.resolve(result);
            return;
        }
        result.put("action", action);
        String versionName = intent.getStringExtra("mathmaster_update_version_name");
        String versionCode = intent.getStringExtra("mathmaster_update_version_code");
        String manifestUrl = intent.getStringExtra("mathmaster_update_manifest_url");
        if (versionName != null) result.put("versionName", versionName);
        if (versionCode != null) result.put("versionCode", versionCode);
        if (manifestUrl != null) result.put("updateManifestUrl", manifestUrl);
        intent.removeExtra("mathmaster_notification_action");
        intent.removeExtra("mathmaster_update_version_name");
        intent.removeExtra("mathmaster_update_version_code");
        intent.removeExtra("mathmaster_update_manifest_url");
        call.resolve(result);
    }

    @PluginMethod
    public void setUpdateAlerts(PluginCall call) {
        boolean enabled = Boolean.TRUE.equals(call.getBoolean("enabled"));
        getContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE)
            .edit().putBoolean("updateAlertsEnabled", enabled).apply();
        try {
            // Firebase is optional for local reminders. Wait for the real async
            // topic result instead of reporting subscribed=true immediately.
            Class<?> messagingClass = Class.forName("com.google.firebase.messaging.FirebaseMessaging");
            Object messaging = messagingClass.getMethod("getInstance").invoke(null);
            java.lang.reflect.Method method = messagingClass.getMethod(
                enabled ? "subscribeToTopic" : "unsubscribeFromTopic", String.class);
            Object task = method.invoke(messaging, "math_app_updates");
            Class<?> listenerClass = Class.forName("com.google.android.gms.tasks.OnCompleteListener");
            java.lang.reflect.Method addListener = null;
            Class<?> taskClass = Class.forName("com.google.android.gms.tasks.Task");
            addListener = taskClass.getMethod("addOnCompleteListener", listenerClass);
            Object listener = java.lang.reflect.Proxy.newProxyInstance(
                listenerClass.getClassLoader(),
                new Class<?>[] { listenerClass },
                (proxy, invoked, args) -> {
                    if ("onComplete".equals(invoked.getName()) && args != null && args.length == 1) {
                        Object completedTask = args[0];
                        boolean success = Boolean.TRUE.equals(
                            taskClass.getMethod("isSuccessful").invoke(completedTask));
                        JSObject result = new JSObject();
                        result.put("configured", true);
                        result.put("success", success);
                        result.put("subscribed", success && enabled);
                        if (!success) {
                            android.util.Log.w("MathAppNotifications",
                                "FCM topic subscription operation failed; update push may not be enabled.");
                            result.put("message", "Firebase topic subscription failed.");
                        } else {
                            android.util.Log.i("MathAppNotifications",
                                enabled ? "Subscribed to app update topic." : "Unsubscribed from app update topic.");
                        }
                        call.resolve(result);
                    }
                    return null;
                });
            addListener.invoke(task, listener);
        } catch (ClassNotFoundException missingFirebase) {
            JSObject result = new JSObject();
            result.put("configured", false);
            result.put("subscribed", false);
            result.put("message", "Firebase update notifications are not available on this build.");
            call.resolve(result);
        } catch (Exception error) {
            android.util.Log.w("MathAppNotifications", "Unable to configure FCM update topic.", error);
            JSObject result = new JSObject();
            result.put("configured", true);
            result.put("success", false);
            result.put("subscribed", false);
            result.put("message", "Firebase topic subscription could not be confirmed.");
            call.resolve(result);
        }
    }

    private static boolean isValidLocalDateKey(String value) {
        if (value == null || !value.matches("\\d{4}-\\d{2}-\\d{2}")) return false;
        SimpleDateFormat formatter = new SimpleDateFormat("yyyy-MM-dd", Locale.US);
        formatter.setLenient(false);
        try {
            Date parsed = formatter.parse(value);
            return parsed != null && value.equals(formatter.format(parsed));
        } catch (ParseException invalidDate) {
            return false;
        }
    }

    /** Validate untrusted WebView/backup input before exposing weekly records to launcher widgets. */
    private static String sanitizeCompletedDaysJson(String raw) {
        if (raw == null || raw.length() > 512) return "[]";

        final JSONArray incoming;
        try {
            incoming = new JSONArray(raw);
        } catch (JSONException ignored) {
            return "[]";
        }

        JSONArray accepted = new JSONArray();
        Set<String> seen = new HashSet<>();
        Calendar today = Calendar.getInstance();
        normalizeLocalDate(today);
        Calendar firstAllowed = (Calendar) today.clone();
        firstAllowed.add(Calendar.DAY_OF_MONTH, -6);

        SimpleDateFormat formatter = new SimpleDateFormat("yyyy-MM-dd", Locale.US);
        formatter.setLenient(false);
        int count = Math.min(incoming.length(), 7);
        for (int index = 0; index < count; index++) {
            Object item = incoming.opt(index);
            if (!(item instanceof String)) continue;
            String date = (String) item;
            if (!date.matches("\\d{4}-\\d{2}-\\d{2}") || seen.contains(date)) continue;

            final Date parsed;
            try {
                parsed = formatter.parse(date);
            } catch (ParseException ignored) {
                continue;
            }
            if (parsed == null) continue;

            Calendar candidate = Calendar.getInstance();
            candidate.setTime(parsed);
            normalizeLocalDate(candidate);
            if (candidate.before(firstAllowed) || candidate.after(today)) continue;

            seen.add(date);
            accepted.put(date);
        }
        return accepted.toString();
    }

    private static void normalizeLocalDate(Calendar value) {
        value.set(Calendar.HOUR_OF_DAY, 12);
        value.set(Calendar.MINUTE, 0);
        value.set(Calendar.SECOND, 0);
        value.set(Calendar.MILLISECOND, 0);
    }

    public static boolean hasNotificationPermission(Context context) {
        return Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU
            || ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS)
                == PackageManager.PERMISSION_GRANTED;
    }
}
