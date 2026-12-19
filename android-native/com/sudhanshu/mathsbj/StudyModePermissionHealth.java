package com.sudhanshu.mathsbj;

import android.content.Context;
import android.content.SharedPreferences;
import android.os.Build;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;

import java.util.ArrayList;
import java.util.Collections;
import java.util.List;

/** Evaluates Study Mode permission health and dispatches deduplicated fix notifications. */
public final class StudyModePermissionHealth {
    private static final String PREFS = "math_master_study_mode";
    private static final String KEY_LAST_ALERT_SIGNATURE = "permissionHealthAlertSignature";

    private StudyModePermissionHealth() {}

    public static final class Report {
        public final List<String> requiredIssues;
        public final List<String> recommendedIssues;
        public final boolean healthy;
        public final long checkedAtMs;

        Report(List<String> requiredIssues, List<String> recommendedIssues, long checkedAtMs) {
            this.requiredIssues = Collections.unmodifiableList(requiredIssues);
            this.recommendedIssues = Collections.unmodifiableList(recommendedIssues);
            this.healthy = requiredIssues.isEmpty();
            this.checkedAtMs = checkedAtMs;
        }
    }

    public static Report evaluate(Context context) {
        List<String> required = new ArrayList<>();
        List<String> recommended = new ArrayList<>();
        if (context == null) return new Report(required, recommended, System.currentTimeMillis());

        boolean policyOwner = StudyModeManager.isPolicyOwner(context);
        if (!policyOwner) {
            if (!StudyModeManager.hasUsageAccess(context)) required.add("usage");
            if (!StudyModeManager.hasOverlayPermission(context)) required.add("overlay");
        }
        if (StudyModeManager.isReelLimitEnabled(context)
            && StudyModeManager.hasReelCapableBlockedApps(context)
            && (!StudyModeWindowRegistry.isAccessibilityServiceEnabled(context)
                || !StudyModeManager.hasAccessibilityDisclosureConsent(context))) {
            required.add("accessibility");
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S && !StudyModeManager.hasExactAlarmPermission(context)) {
            if (policyOwner) required.add("exactAlarm");
            else recommended.add("exactAlarm");
        }
        if (!StudyModeManager.areNotificationsEnabled(context)) {
            recommended.add("notifications");
        }
        if (!StudyModeManager.isBatteryOptimizationIgnored(context)) {
            recommended.add("battery");
        }
        if (StudyModeManager.isXiaomiDevice()) {
            recommended.add("oemBackground");
        }
        return new Report(required, recommended, System.currentTimeMillis());
    }

    public static JSObject getHealthJson(Context context) {
        Report report = evaluate(context);
        JSArray req = new JSArray();
        for (String code : report.requiredIssues) req.put(code);
        JSArray rec = new JSArray();
        for (String code : report.recommendedIssues) rec.put(code);
        JSArray all = new JSArray();
        for (String code : report.requiredIssues) all.put(code);
        for (String code : report.recommendedIssues) all.put(code);

        JSObject result = new JSObject();
        result.put("healthy", report.healthy);
        result.put("requiredIssues", req);
        result.put("recommendedIssues", rec);
        result.put("allIssues", all);
        result.put("checkedAtMs", report.checkedAtMs);
        result.put("activeMonitoring", StudyModeManager.isEnabled(context)
            || StudyModeManager.isSessionActive(context)
            || StudyModeManager.isUsageLimitEnabled(context)
            || StudyModeManager.isReelLimitEnabled(context));
        return result;
    }

    public static void checkAndNotifyIfNeeded(Context context, boolean bootOrReplace) {
        if (context == null) return;
        boolean protectionConfigured = StudyModeManager.isEnabled(context)
            || StudyModeManager.isSessionActive(context)
            || StudyModeManager.isUsageLimitEnabled(context)
            || StudyModeManager.isReelLimitEnabled(context);
        SharedPreferences prefs = context.getApplicationContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        if (!protectionConfigured) {
            prefs.edit().remove(KEY_LAST_ALERT_SIGNATURE).apply();
            StudyModeNotificationCenter.cancelPermissionHealthAlerts(context);
            return;
        }
        Report report = evaluate(context);
        if (report.healthy) {
            prefs.edit().remove(KEY_LAST_ALERT_SIGNATURE).apply();
            StudyModeNotificationCenter.cancelPermissionHealthAlerts(context);
            return;
        }
        String signature = (bootOrReplace ? "boot:" : "run:") + String.join(",", report.requiredIssues);
        String previous = prefs.getString(KEY_LAST_ALERT_SIGNATURE, "");
        if (!bootOrReplace && signature.equals(previous)) return;

        prefs.edit().putString(KEY_LAST_ALERT_SIGNATURE, signature).apply();
        String title = bootOrReplace
            ? "Restore Study Mode protection"
            : "Study Mode permission turned off";
        String text = buildIssueSummary(report.requiredIssues);
        StudyModeNotificationCenter.showPermissionHealthAlert(
            context, report.requiredIssues, title, text, bootOrReplace
        );
    }

    private static String buildIssueSummary(List<String> issues) {
        List<String> labels = new ArrayList<>();
        for (String code : issues) {
            if ("usage".equals(code)) labels.add("Usage Access");
            else if ("overlay".equals(code)) labels.add("Display over other apps");
            else if ("exactAlarm".equals(code)) labels.add("Exact Alarms");
            else if ("accessibility".equals(code)) labels.add("Accessibility (Reel counting)");
            else labels.add(code);
        }
        return "Tap to re-enable: " + String.join(", ", labels) + ".";
    }
}
