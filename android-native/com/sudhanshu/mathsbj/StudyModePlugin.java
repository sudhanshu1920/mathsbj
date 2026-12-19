package com.sudhanshu.mathsbj;

import android.Manifest;
import android.app.TimePickerDialog;
import android.content.Intent;
import android.content.pm.ApplicationInfo;
import android.content.pm.PackageManager;
import android.content.pm.ResolveInfo;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.drawable.Drawable;
import android.os.Build;
import android.os.SystemClock;
import android.provider.Settings;
import android.util.Log;

import androidx.activity.result.ActivityResult;
import androidx.core.content.ContextCompat;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

import org.json.JSONArray;

import java.io.ByteArrayOutputStream;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Comparator;
import java.util.HashSet;
import java.util.List;
import java.util.Set;

@CapacitorPlugin(
    name = "StudyMode",
    permissions = {
        @Permission(alias = "postNotifications", strings = { Manifest.permission.POST_NOTIFICATIONS })
    }
)
public final class StudyModePlugin extends Plugin {
    private static final String TAG = "StudyModePlugin";
    private static final long APP_CATALOG_CACHE_TTL_MS = 5L * 60L * 1000L;
    private static final Object APP_CATALOG_LOCK = new Object();
    private static volatile List<AppEntry> appCatalogCache = Collections.emptyList();
    private static volatile long appCatalogCacheTimeMs = 0L;
    private static volatile int cachedInstalledPackageCount = 0;
    private static volatile boolean hasAppCatalogCache = false;
    private static volatile long appCatalogRevision = 1L;
    private static volatile long appCatalogCacheRevision = 0L;
    private static volatile int appCatalogPackageChangeSequence = -1;

    public static void invalidateAppCatalogCache() {
        synchronized (APP_CATALOG_LOCK) {
            appCatalogCache = Collections.emptyList();
            appCatalogCacheTimeMs = 0L;
            cachedInstalledPackageCount = 0;
            hasAppCatalogCache = false;
            appCatalogRevision = appCatalogRevision == Long.MAX_VALUE ? 1L : appCatalogRevision + 1L;
            appCatalogPackageChangeSequence = -1;
        }
    }
    @PluginMethod
    public void getAppCatalogRevision(PluginCall call) {
        JSObject result = new JSObject();
        // A WebView cache from a previous Android process is not valid when the
        // native catalogue has not yet been rebuilt in the current process.
        if (hasAppCatalogCache && Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            try {
                if (appCatalogPackageChangeSequence < 0) {
                    invalidateAppCatalogCache();
                } else {
                    android.content.pm.ChangedPackages changes = getContext().getPackageManager()
                        .getChangedPackages(appCatalogPackageChangeSequence);
                    if (changes != null && !changes.getPackageNames().isEmpty()) {
                        // Includes additions, removals, updates and enabled-state changes.
                        invalidateAppCatalogCache();
                    } else if (changes != null) {
                        appCatalogPackageChangeSequence = changes.getSequenceNumber();
                    }
                }
            } catch (RuntimeException cannotVerifyPackageChanges) {
                // Never trust stale app metadata when the package change feed is unavailable.
                invalidateAppCatalogCache();
            }
        }
        result.put("revision", hasAppCatalogCache ? appCatalogCacheRevision : 0L);
        call.resolve(result);
    }

    @PluginMethod
    public void getStatus(PluginCall call) {
        call.resolve(StudyModeManager.getStatus(getContext()));
    }


    @PluginMethod
    public void setPopupAppearance(PluginCall call) {
        String theme = call.getString("theme", "arctic-blue");
        String mode = call.getString("mode", "dark");
        StudyModeManager.savePopupAppearance(getContext(), theme, mode);
        call.resolve();
    }

    @PluginMethod
    public void setReminderIntervalMinutes(PluginCall call) {
        Object rawValue = call.getData().opt("minutes");
        if (!(rawValue instanceof Number)) {
            call.reject("Reminder interval must be a whole number from 1 to 10 minutes.");
            return;
        }
        double numericValue = ((Number) rawValue).doubleValue();
        if (Double.isNaN(numericValue) || Double.isInfinite(numericValue) || numericValue != Math.rint(numericValue)
            || numericValue < 1d || numericValue > 10d) {
            call.reject("Reminder interval must be an integer from 1 to 10 minutes.");
            return;
        }
        try {
            StudyModeManager.setReminderIntervalMinutes(getContext(), (int) numericValue);
            call.resolve(StudyModeManager.getStatus(getContext()));
        } catch (IllegalArgumentException error) {
            call.reject(error.getMessage(), error);
        } catch (Exception error) {
            call.reject("Could not save the reminder interval.", error);
        }
    }

    @PluginMethod
    public void setScreenTimeIsland(PluginCall call) {
        Object rawEnabled = call.getData().opt("enabled");
        Object rawMinutes = call.getData().opt("minutes");
        if (!(rawEnabled instanceof Boolean) || !(rawMinutes instanceof Number)) {
            call.reject("Screen Time Island needs an enabled boolean and a whole-minute interval from 1 to 10.");
            return;
        }
        double minutes = ((Number) rawMinutes).doubleValue();
        if (Double.isNaN(minutes) || Double.isInfinite(minutes) || minutes != Math.rint(minutes)
            || minutes < 1d || minutes > 10d) {
            call.reject("Screen Time Island interval must be an integer from 1 to 10 minutes.");
            return;
        }
        try {
            StudyModeManager.setScreenTimeIsland(getContext(), (Boolean) rawEnabled, (int) minutes);
            call.resolve(StudyModeManager.getStatus(getContext()));
        } catch (IllegalArgumentException error) {
            call.reject(error.getMessage(), error);
        } catch (Exception error) {
            call.reject("Could not save Screen Time Island settings.", error);
        }
    }

    @PluginMethod
    public void previewScreenTimeIsland(PluginCall call) {
        if (!StudyModeManager.hasOverlayPermission(getContext())) {
            call.reject("Allow Display over other apps before previewing Screen Time Island.");
            return;
        }
        try {
            StudyModeFocusService.previewScreenTimeIsland(getContext(), shown -> {
                if (shown) call.resolve();
                else call.reject("Screen Time Island preview could not be shown.");
            });
        } catch (Exception error) {
            call.reject("Screen Time Island preview could not be shown.", error);
        }
    }

    @PluginMethod
    public void consumeOpenStudyAppsPickerRequest(PluginCall call) {
        JSObject result = new JSObject();
        result.put("open", StudyModeManager.consumeOpenStudyAppsPickerRequest(getContext()));
        call.resolve(result);
    }

    @PluginMethod
    public void refresh(PluginCall call) {
        StudyModeManager.reconcile(getContext());
        call.resolve(StudyModeManager.getStatus(getContext()));
    }

    @PluginMethod
    public void setEnabled(PluginCall call) {
        try {
            Boolean enabled = call.getBoolean("enabled");
            if (enabled == null) {
                call.reject("Study Mode enabled state is required.");
                return;
            }
            StudyModeManager.setEnabled(getContext(), enabled);
            call.resolve(StudyModeManager.getStatus(getContext()));
        } catch (IllegalArgumentException error) {
            call.reject(error.getMessage(), error);
        } catch (Exception error) {
            call.reject("Android could not update Study Mode.", error);
        }
    }

    @PluginMethod
    public void setProEnabled(PluginCall call) {
        try {
            Boolean enabled = call.getBoolean("enabled");
            if (enabled == null) {
                call.reject("PRO enabled state is required.");
                return;
            }
            StudyModeManager.setProEnabled(getContext(), enabled);
            call.resolve(StudyModeManager.getStatus(getContext()));
        } catch (IllegalArgumentException error) {
            call.reject(error.getMessage(), error);
        } catch (Exception error) {
            call.reject("Android could not update PRO strict Study Mode.", error);
        }
    }

    @PluginMethod
    public void startSession(PluginCall call) {
        try {
            String type = call.getString("sessionType", "study");
            Integer duration = call.getInt("durationSeconds", 1500);
            Boolean enforced = call.getBoolean("enforced", false);
            Boolean dnd = call.getBoolean("shouldEnableDnd", false);
            if (duration == null || duration < 0 || duration > 24 * 60 * 60) {
                call.reject("Choose a focus duration between 0 and 24 hours.");
                return;
            }
            if (Boolean.TRUE.equals(dnd) && !StudyModeManager.hasNotificationPolicyAccess(getContext())) {
                call.reject("Allow Do Not Disturb access before starting a session with DND enabled.");
                return;
            }
            call.resolve(StudyModeManager.startSession(
                getContext(), type, duration, Boolean.TRUE.equals(enforced), Boolean.TRUE.equals(dnd)
            ));
        } catch (IllegalArgumentException error) {
            call.reject(error.getMessage(), error);
        } catch (Exception error) {
            call.reject("Android could not start the saved focus session.", error);
        }
    }

    @PluginMethod
    public void endSession(PluginCall call) {
        try {
            String sessionId = call.getString("sessionId", "");
            call.resolve(StudyModeManager.endSession(getContext(), sessionId));
        } catch (Exception error) {
            call.reject("Android could not end the focus session.", error);
        }
    }

    @PluginMethod
    public void getSessionHistory(PluginCall call) {
        JSObject result = new JSObject();
        result.put("sessions", StudyModeManager.getSessionHistory(getContext()));
        call.resolve(result);
    }

    @PluginMethod
    public void saveConfig(PluginCall call) {
        try {
            JSONArray rawPackages = call.getData().optJSONArray("selectedPackageNames");
            JSONArray rawDays = call.getData().optJSONArray("selectedDays");
            JSONArray rawStudyApps = call.getData().optJSONArray("studyAppPackageNames");
            List<String> packages = new ArrayList<>();
            List<String> studyApps = rawStudyApps == null ? null : new ArrayList<>();
            Set<Integer> days = new HashSet<>();
            if (rawPackages != null) {
                for (int i = 0; i < rawPackages.length(); i++) {
                    String name = rawPackages.optString(i, "");
                    if (!name.isEmpty()) packages.add(name);
                }
            }
            if (rawStudyApps != null && studyApps != null) {
                for (int i = 0; i < rawStudyApps.length(); i++) {
                    String name = rawStudyApps.optString(i, "");
                    if (!name.isEmpty()) studyApps.add(name);
                }
            }
            if (rawDays != null) {
                for (int i = 0; i < rawDays.length(); i++) {
                    int day = rawDays.optInt(i, -1);
                    if (day >= 1 && day <= 7) days.add(day);
                }
            }

            Integer startHour = call.getInt("startHour");
            Integer startMinute = call.getInt("startMinute");
            Integer endHour = call.getInt("endHour");
            Integer endMinute = call.getInt("endMinute");
            if (startHour == null || startMinute == null || endHour == null || endMinute == null) {
                call.reject("Choose valid start and end times.");
                return;
            }
            StudyModeManager.saveConfig(
                getContext(), packages, studyApps, false, startHour, startMinute, endHour, endMinute, days
            );
            call.resolve(StudyModeManager.getStatus(getContext()));
        } catch (IllegalArgumentException error) {
            call.reject(error.getMessage(), error);
        } catch (Exception error) {
            call.reject("Android could not save Study Mode settings.", error);
        }
    }

    @PluginMethod
    public void listApps(PluginCall call) {
        try {
            android.content.pm.PackageManager pm = getContext().getPackageManager();
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R
                && pm.checkPermission("android.permission.QUERY_ALL_PACKAGES", getContext().getPackageName())
                    != android.content.pm.PackageManager.PERMISSION_GRANTED) {
                call.reject("Full installed-app inventory access is unavailable. Reinstall the private Study Mode build with QUERY_ALL_PACKAGES.");
                return;
            }

            long requestStartedAtMs = SystemClock.elapsedRealtime();
            boolean cacheHit = hasAppCatalogCache
                && requestStartedAtMs - appCatalogCacheTimeMs < APP_CATALOG_CACHE_TTL_MS;
            List<AppEntry> entries = getOrBuildAppCatalog(pm);
            long payloadCharacters = 0L;
            Set<String> protectedPackages = StudyModeManager.getProtectedPackages(getContext());
            JSArray apps = new JSArray();
            for (AppEntry entry : entries) {
                payloadCharacters += entry.packageName.length() + entry.label.length() + entry.iconDataUrl.length();
                JSObject item = new JSObject();
                item.put("packageName", entry.packageName);
                item.put("label", entry.label);
                item.put("iconDataUrl", entry.iconDataUrl);
                item.put("systemApp", entry.systemApp);
                // Protected/default app roles can change without a package install.
                // Re-evaluate selectability on every response while reusing icon work.
                item.put("selectable", StudyModeManager.isSelectableApplication(
                    getContext(), entry.packageName, protectedPackages));
                apps.put(item);
            }
            JSObject result = new JSObject();
            result.put("apps", apps);
            result.put("discoveryScope", "all-installed-packages-filtered-to-launchable");
            result.put("catalogRevision", appCatalogCacheRevision);
            result.put("installedPackageCount", cachedInstalledPackageCount);
            result.put("appCount", entries.size());
            Log.d(TAG, "listApps cacheHit=" + cacheHit
                + " installedPackages=" + cachedInstalledPackageCount
                + " appCount=" + entries.size()
                + " payloadChars~=" + payloadCharacters
                + " elapsedMs=" + (SystemClock.elapsedRealtime() - requestStartedAtMs));
            call.resolve(result);
        } catch (Exception error) {
            call.reject("Unable to read the installed application inventory. Check package visibility access.", error);
        }
    }

    private List<AppEntry> getOrBuildAppCatalog(android.content.pm.PackageManager pm) {
        long now = SystemClock.elapsedRealtime();
        List<AppEntry> cached = appCatalogCache;
        if (hasAppCatalogCache && now - appCatalogCacheTimeMs < APP_CATALOG_CACHE_TTL_MS) {
            return cached;
        }

        synchronized (APP_CATALOG_LOCK) {
            now = SystemClock.elapsedRealtime();
            if (hasAppCatalogCache && now - appCatalogCacheTimeMs < APP_CATALOG_CACHE_TTL_MS) {
                return appCatalogCache;
            }

            List<ApplicationInfo> installedApplications = Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU
                ? pm.getInstalledApplications(android.content.pm.PackageManager.ApplicationInfoFlags.of(0L))
                : pm.getInstalledApplications(0);
            Set<String> launchablePackages = findLaunchablePackages(pm);
            Set<String> seen = new HashSet<>();
            List<AppEntry> entries = new ArrayList<>();

            for (ApplicationInfo info : installedApplications) {
                if (info == null || !info.enabled) continue;
                String packageName = info.packageName;
                if (!StudyModeManager.isVisibleApplication(getContext(), packageName)
                    || !launchablePackages.contains(packageName)
                    || !seen.add(packageName)) continue;

                String label = packageName;
                try {
                    CharSequence appLabel = pm.getApplicationLabel(info);
                    if (appLabel != null && appLabel.length() > 0) label = appLabel.toString();
                } catch (Exception ignored) {
                    // A missing OEM label falls back to the stable package name.
                }

                String iconDataUrl = "";
                try {
                    Drawable icon = pm.getApplicationIcon(info);
                    if (icon != null) iconDataUrl = drawableToDataUrl(icon);
                } catch (Exception ignored) {
                    // Keep an otherwise launchable app visible when its OEM icon is unavailable.
                }

                entries.add(new AppEntry(
                    packageName,
                    label,
                    iconDataUrl,
                    StudyModeManager.isSystemApplication(info)
                ));
            }

            entries.sort(Comparator.comparing(entry -> entry.label.toLowerCase(java.util.Locale.ROOT)));
            appCatalogCache = Collections.unmodifiableList(entries);
            cachedInstalledPackageCount = installedApplications.size();
            appCatalogCacheTimeMs = SystemClock.elapsedRealtime();
            appCatalogCacheRevision = appCatalogRevision;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                try {
                    android.content.pm.ChangedPackages changes = pm.getChangedPackages(0);
                    appCatalogPackageChangeSequence = changes == null ? 0 : changes.getSequenceNumber();
                } catch (RuntimeException unavailable) {
                    appCatalogPackageChangeSequence = -1;
                }
            } else {
                appCatalogPackageChangeSequence = -1;
            }
            hasAppCatalogCache = true;
            return appCatalogCache;
        }
    }

    private Set<String> findLaunchablePackages(android.content.pm.PackageManager pm) {
        Set<String> packages = new HashSet<>();
        String[] categories = {
            Intent.CATEGORY_LAUNCHER,
            Intent.CATEGORY_LEANBACK_LAUNCHER,
            Intent.CATEGORY_INFO
        };
        for (String category : categories) {
            Intent query = new Intent(Intent.ACTION_MAIN);
            query.addCategory(category);
            List<ResolveInfo> activities = Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU
                ? pm.queryIntentActivities(query, android.content.pm.PackageManager.ResolveInfoFlags.of(0L))
                : pm.queryIntentActivities(query, 0);
            for (ResolveInfo resolveInfo : activities) {
                if (resolveInfo.activityInfo == null || !resolveInfo.activityInfo.enabled) continue;
                ApplicationInfo applicationInfo = resolveInfo.activityInfo.applicationInfo;
                if (applicationInfo != null && applicationInfo.enabled) {
                    packages.add(resolveInfo.activityInfo.packageName);
                }
            }
        }
        return packages;
    }

    private String drawableToDataUrl(Drawable drawable) {
        int size = Math.max(48, Math.min(96, Math.round(64 * getContext().getResources().getDisplayMetrics().density)));
        Bitmap bitmap = Bitmap.createBitmap(size, size, Bitmap.Config.ARGB_8888);
        Canvas canvas = new Canvas(bitmap);
        drawable.setBounds(0, 0, size, size);
        drawable.draw(canvas);
        ByteArrayOutputStream stream = new ByteArrayOutputStream();
        bitmap.compress(Bitmap.CompressFormat.PNG, 90, stream);
        bitmap.recycle();
        return "data:image/png;base64," + android.util.Base64.encodeToString(stream.toByteArray(), android.util.Base64.NO_WRAP);
    }

    @PluginMethod
    public void requestNotificationPermission(PluginCall call) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU
            || ContextCompat.checkSelfPermission(getContext(), Manifest.permission.POST_NOTIFICATIONS)
                == PackageManager.PERMISSION_GRANTED) {
            resolveNotificationPermission(call);
            return;
        }
        requestPermissionForAlias("postNotifications", call, "notificationPermissionResult");
    }

    @PermissionCallback
    private void notificationPermissionResult(PluginCall call) {
        resolveNotificationPermission(call);
    }

    private void resolveNotificationPermission(PluginCall call) {
        JSObject result = new JSObject();
        result.put("enabled", StudyModeManager.areNotificationsEnabled(getContext()));
        call.resolve(result);
    }

    @PluginMethod
    public void setUsageLimit(PluginCall call) {
        Object rawEnabled = call.getData().opt("enabled");
        Object rawMinutes = call.getData().opt("dailyMinutes");
        Object rawPause = call.getData().opt("pauseBeforeOpenEnabled");
        Object rawWindow = call.getData().opt("unlockWindowMinutes");
        if (!(rawEnabled instanceof Boolean) || !(rawMinutes instanceof Number)
            || !(rawPause instanceof Boolean) || !(rawWindow instanceof Number)) {
            call.reject("Invalid Daily Limit parameters.");
            return;
        }
        double minutes = ((Number) rawMinutes).doubleValue();
        double window = ((Number) rawWindow).doubleValue();
        if (Double.isNaN(minutes) || Double.isInfinite(minutes) || minutes != Math.rint(minutes)
            || Double.isNaN(window) || Double.isInfinite(window) || window != Math.rint(window)) {
            call.reject("Daily Limit values must be whole numbers.");
            return;
        }
        try {
            StudyModeManager.setUsageLimitConfig(
                getContext(),
                (Boolean) rawEnabled,
                (int) minutes,
                (Boolean) rawPause,
                (int) window
            );
            call.resolve(StudyModeManager.getStatus(getContext()));
        } catch (IllegalArgumentException error) {
            call.reject(error.getMessage(), error);
        } catch (Exception error) {
            call.reject("Could not save Daily Limit settings.", error);
        }
    }

    @PluginMethod
    public void refreshUsageLimit(PluginCall call) {
        try {
            call.resolve(StudyModeManager.refreshUsageLimit(getContext()));
        } catch (Exception error) {
            call.reject("Could not refresh Daily Limit usage.", error);
        }
    }

    @PluginMethod
    public void getUsageBaseline(PluginCall call) {
        try {
            call.resolve(StudyModeManager.queryUsageBaseline(getContext()));
        } catch (Exception error) {
            call.reject("Could not read today's app usage baseline.", error);
        }
    }

    @PluginMethod
    public void setReelLimit(PluginCall call) {
        Object rawEnabled = call.getData().opt("enabled");
        Object rawCount = call.getData().opt("dailyCount");
        if (!(rawEnabled instanceof Boolean) || !(rawCount instanceof Number)) {
            call.reject("Invalid Reel Limit parameters.");
            return;
        }
        double count = ((Number) rawCount).doubleValue();
        if (Double.isNaN(count) || Double.isInfinite(count) || count != Math.rint(count)) {
            call.reject("Reel Limit must be a whole number.");
            return;
        }
        try {
            StudyModeManager.setReelLimitConfig(getContext(), (Boolean) rawEnabled, (int) count);
            call.resolve(StudyModeManager.getStatus(getContext()));
        } catch (IllegalArgumentException error) {
            call.reject(error.getMessage(), error);
        } catch (Exception error) {
            call.reject("Could not save Reel Limit settings.", error);
        }
    }

    @PluginMethod
    public void getReelLimitStatus(PluginCall call) {
        try {
            call.resolve(StudyModeManager.getReelLimitStatusJson(getContext()));
        } catch (Exception error) {
            call.reject("Could not read Reel Limit status.", error);
        }
    }

    @PluginMethod
    public void requestAccessibilityConsent(PluginCall call) {
        try {
            StudyModeManager.recordAccessibilityDisclosureConsent(getContext());
            JSObject result = new JSObject();
            result.put("consent", true);
            result.put("reelLimit", StudyModeManager.getReelLimitStatusJson(getContext()));
            call.resolve(result);
        } catch (Exception error) {
            call.reject("Could not save Accessibility consent.", error);
        }
    }

    @PluginMethod
    public void completeLimitOnboarding(PluginCall call) {
        Object rawMinutes = call.getData().opt("dailyMinutes");
        Object rawPause = call.getData().opt("pauseBeforeOpenEnabled");
        Object rawBaseline = call.getData().opt("baselineMinutes");
        if (!(rawMinutes instanceof Number) || !(rawPause instanceof Boolean)) {
            call.reject("Invalid onboarding parameters.");
            return;
        }
        int baselineMinutes = rawBaseline instanceof Number ? Math.max(0, ((Number) rawBaseline).intValue()) : 0;
        try {
            StudyModeManager.completeLimitOnboarding(
                getContext(),
                ((Number) rawMinutes).intValue(),
                (Boolean) rawPause,
                baselineMinutes
            );
            call.resolve(StudyModeManager.getStatus(getContext()));
        } catch (IllegalArgumentException error) {
            call.reject(error.getMessage(), error);
        } catch (Exception error) {
            call.reject("Could not complete Daily Limit setup.", error);
        }
    }

    @PluginMethod
    public void grantLimitUnlock(PluginCall call) {
        String source = call.getString("source", "");
        if (!"challenge".equals(source)) {
            call.reject("Only Math Challenge unlocks may be granted from the app UI.");
            return;
        }
        try {
            StudyModeManager.grantUsageLimitUnlock(getContext(), "challenge");
            call.resolve(StudyModeManager.getStatus(getContext()));
        } catch (Exception error) {
            call.reject("Could not unlock Daily Limit.", error);
        }
    }

    @PluginMethod
    public void getPermissionHealth(PluginCall call) {
        call.resolve(StudyModePermissionHealth.getHealthJson(getContext()));
    }

    @PluginMethod
    public void getNfcStatus(PluginCall call) {
        call.resolve(StudyModeManager.getNfcStatus(getContext()));
    }

    @PluginMethod
    public void setNfcConfig(PluginCall call) {
        Object rawEnabled = call.getData().opt("enabled");
        String tagMode = call.getString("tagMode", StudyModeNfcTag.TAG_MODE_REGISTERED);
        if (!(rawEnabled instanceof Boolean)) {
            call.reject("NFC enabled state must be a boolean.");
            return;
        }
        try {
            StudyModeManager.setNfcConfig(getContext(), (Boolean) rawEnabled, tagMode);
            call.resolve(StudyModeManager.getNfcStatus(getContext()));
        } catch (IllegalArgumentException error) {
            call.reject(error.getMessage(), error);
        } catch (Exception error) {
            call.reject("Could not save NFC settings.", error);
        }
    }

    @PluginMethod
    public void startNfcUnlock(PluginCall call) {
        String requested = call.getString("mode", StudyModeNfcUnlockActivity.MODE_UNLOCK);
        String mode = StudyModeNfcUnlockActivity.MODE_REGISTER.equals(requested)
            ? StudyModeNfcUnlockActivity.MODE_REGISTER
            : StudyModeNfcUnlockActivity.MODE_UNLOCK;
        try {
            Intent intent = new Intent(getContext(), StudyModeNfcUnlockActivity.class);
            intent.putExtra(StudyModeNfcUnlockActivity.EXTRA_MODE, mode);
            startActivityForResult(call, intent, "nfcUnlockResult");
        } catch (Exception error) {
            call.reject("Unable to launch the NFC scanner.", error);
        }
    }

    @ActivityCallback
    private void nfcUnlockResult(PluginCall call, ActivityResult result) {
        if (call == null) return;
        JSObject out = new JSObject();
        Intent data = result == null ? null : result.getData();
        String action = data == null ? null : data.getStringExtra(StudyModeNfcUnlockActivity.RESULT_ACTION);
        if (action == null || action.isEmpty()) {
            action = result != null && result.getResultCode() == android.app.Activity.RESULT_OK
                ? "unlocked"
                : "cancelled";
        }
        out.put("action", action);
        if (data != null && data.hasExtra(StudyModeNfcUnlockActivity.RESULT_MASKED_TAG)) {
            out.put("maskedTagId", data.getStringExtra(StudyModeNfcUnlockActivity.RESULT_MASKED_TAG));
        }
        out.put("nfc", StudyModeManager.getNfcStatus(getContext()));
        out.put("usageLimit", StudyModeManager.getUsageLimitStatusJson(getContext()));
        call.resolve(out);
    }

    @PluginMethod
    public void clearNfcTag(PluginCall call) {
        StudyModeManager.clearNfcTag(getContext());
        call.resolve(StudyModeManager.getNfcStatus(getContext()));
    }

    @PluginMethod
    public void openPermissionSettings(PluginCall call) {
        String permission = call.getString("permission", "");
        if (("exactAlarm".equals(permission) && Build.VERSION.SDK_INT < Build.VERSION_CODES.S)
            || ("dnd".equals(permission) && Build.VERSION.SDK_INT < Build.VERSION_CODES.M)) {
            call.resolve();
            return;
        }
        Intent intent = StudyModeManager.buildPermissionSettingsIntent(getContext(), permission);
        if (intent == null) {
            call.reject("Unknown Study Mode permission.");
            return;
        }
        try {
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(intent);
            call.resolve();
        } catch (Exception error) {
            try {
                Intent fallback = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
                    android.net.Uri.parse("package:" + getContext().getPackageName()));
                fallback.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                getContext().startActivity(fallback);
                call.resolve();
            } catch (Exception fallbackError) {
                call.reject("Unable to open the Android permission settings.", fallbackError);
            }
        }
    }

    @PluginMethod
    public void showTimePicker(PluginCall call) {
        Integer hour = call.getInt("hour");
        Integer minute = call.getInt("minute");
        String title = call.getString("title", "Study time");
        if (hour == null || minute == null || hour < 0 || hour > 23 || minute < 0 || minute > 59) {
            call.reject("Invalid time supplied to Android time picker.");
            return;
        }
        getActivity().runOnUiThread(() -> {
            TimePickerDialog dialog = new TimePickerDialog(
                getActivity(),
                (view, selectedHour, selectedMinute) -> {
                    JSObject result = new JSObject();
                    result.put("confirmed", true);
                    result.put("hour", selectedHour);
                    result.put("minute", selectedMinute);
                    call.resolve(result);
                },
                hour,
                minute,
                android.text.format.DateFormat.is24HourFormat(getContext())
            );
            dialog.setTitle(title);
            dialog.setOnCancelListener(ignored -> {
                JSObject result = new JSObject();
                result.put("confirmed", false);
                call.resolve(result);
            });
            dialog.show();
        });
    }

    private static final class AppEntry {
        final String packageName;
        final String label;
        final String iconDataUrl;
        final boolean systemApp;

        AppEntry(String packageName, String label, String iconDataUrl, boolean systemApp) {
            this.packageName = packageName;
            this.label = label;
            this.iconDataUrl = iconDataUrl;
            this.systemApp = systemApp;
        }
    }
}
