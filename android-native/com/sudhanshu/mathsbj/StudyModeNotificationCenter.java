package com.sudhanshu.mathsbj;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.text.format.DateFormat;

import java.util.Date;
import java.util.List;

/** Centralized notification channels and builders for Study Mode Focus, Daily Limits, Health, and NFC fallback. */
public final class StudyModeNotificationCenter {
    public static final String CHANNEL_FOCUS = "study_mode_focus";
    public static final String CHANNEL_LIMIT_ALERTS = "study_mode_limit_alerts";
    public static final String CHANNEL_PERMISSION_HEALTH = "study_mode_permission_health";

    public static final int ID_FOCUS = 9528;
    public static final int ID_PERMISSION_HEALTH = 9531;
    public static final int ID_LIMIT_LOCK = 9532;
    public static final int ID_LIMIT_HEADS_UP = 9533;
    public static final int ID_BOOT_REMINDER = 9534;
    public static final int ID_NFC_FALLBACK = 9535;

    private static final int RC_OPEN_DAILY_LIMIT = 9540;
    private static final int RC_OPEN_MATH_CHALLENGE = 9541;
    private static final int RC_OPEN_NFC_UNLOCK = 9542;
    private static final int RC_OPEN_PERMISSION_FIX = 9543;
    private static final int RC_OPEN_BOOT_REMINDER = 9544;
    private static final int RC_OPEN_NFC_FALLBACK = 9545;

    private StudyModeNotificationCenter() {}

    public static void ensureChannels(Context context) {
        if (context == null || Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;
        NotificationManager manager = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
        if (manager == null) return;

        NotificationChannel focus = new NotificationChannel(
            CHANNEL_FOCUS,
            "Study Mode Focus Shield",
            NotificationManager.IMPORTANCE_LOW
        );
        focus.setDescription("Ongoing notification while best-effort Focus Shield monitoring is active.");
        focus.setShowBadge(false);
        manager.createNotificationChannel(focus);

        NotificationChannel limitAlerts = new NotificationChannel(
            CHANNEL_LIMIT_ALERTS,
            "Daily Limit alerts",
            NotificationManager.IMPORTANCE_HIGH
        );
        limitAlerts.setDescription("Alerts when your daily app budget is almost used or locked.");
        limitAlerts.setShowBadge(true);
        manager.createNotificationChannel(limitAlerts);

        NotificationChannel permissionHealth = new NotificationChannel(
            CHANNEL_PERMISSION_HEALTH,
            "Study Mode permission health",
            NotificationManager.IMPORTANCE_HIGH
        );
        permissionHealth.setDescription("Alerts when required Study Mode permissions are turned off.");
        permissionHealth.setShowBadge(true);
        manager.createNotificationChannel(permissionHealth);
    }

    private static int immutableFlags() {
        int flags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) flags |= PendingIntent.FLAG_IMMUTABLE;
        return flags;
    }

    private static PendingIntent deepLinkPendingIntent(Context context, int requestCode, String uriString) {
        Intent intent = new Intent(Intent.ACTION_VIEW, Uri.parse(uriString));
        intent.setPackage(context.getPackageName());
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        return PendingIntent.getActivity(context, requestCode, intent, immutableFlags());
    }

    private static PendingIntent nfcActivityPendingIntent(Context context, int requestCode, String mode) {
        Intent intent = new Intent(context, StudyModeNfcUnlockActivity.class);
        intent.putExtra(StudyModeNfcUnlockActivity.EXTRA_MODE, mode);
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        return PendingIntent.getActivity(context, requestCode, intent, immutableFlags());
    }

    private static Notification.Builder newBuilder(Context context, String channelId) {
        return Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
            ? new Notification.Builder(context, channelId)
            : new Notification.Builder(context);
    }

    private static boolean canPost(Context context) {
        return context != null && StudyModeManager.areNotificationsEnabled(context);
    }

    public static void showLimitHeadsUp(Context context, int minutesLeft, long usedMs, long limitMs) {
        if (!canPost(context)) return;
        ensureChannels(context);
        NotificationManager manager = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
        if (manager == null) return;
        long usedMin = Math.round(Math.max(0L, usedMs) / 60_000d);
        long limitMin = Math.max(1L, Math.round(Math.max(0L, limitMs) / 60_000d));
        String title = minutesLeft <= 2 ? "2 minutes left today" : minutesLeft + " minutes left today";
        String body = "You've used " + usedMin + " of " + limitMin
            + " min across Blocked Apps. They will lock until 12:00 AM when your budget ends.";
        PendingIntent content = deepLinkPendingIntent(context, RC_OPEN_DAILY_LIMIT, "mathmaster://study-mode?fix=permissions");
        Notification notification = newBuilder(context, CHANNEL_LIMIT_ALERTS)
            .setSmallIcon(android.R.drawable.ic_lock_idle_alarm)
            .setContentTitle(title)
            .setContentText(body)
            .setStyle(new Notification.BigTextStyle().bigText(body))
            .setContentIntent(content)
            .setAutoCancel(true)
            .setCategory(Notification.CATEGORY_REMINDER)
            .build();
        try {
            manager.notify(ID_LIMIT_HEADS_UP, notification);
        } catch (RuntimeException ignored) {}
    }

    public static void showLimitLocked(Context context, int limitMinutes, long lockUntilMs) {
        if (!canPost(context)) return;
        ensureChannels(context);
        NotificationManager manager = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
        if (manager == null) return;
        String resetLabel = DateFormat.getTimeFormat(context).format(new Date(lockUntilMs));
        String body = "Daily budget of " + limitMinutes + " min reached. Blocked Apps are locked until " + resetLabel + ".";
        PendingIntent mathChallenge = deepLinkPendingIntent(
            context, RC_OPEN_MATH_CHALLENGE, "mathmaster://study-mode?unlock=1");
        Notification.Builder builder = newBuilder(context, CHANNEL_LIMIT_ALERTS)
            .setSmallIcon(android.R.drawable.ic_lock_lock)
            .setContentTitle("Daily Limit reached")
            .setContentText(body)
            .setStyle(new Notification.BigTextStyle().bigText(body))
            .setContentIntent(mathChallenge)
            .setAutoCancel(true)
            .setCategory(Notification.CATEGORY_STATUS);
        if (StudyModeManager.isNfcHardwareAvailable(context) && StudyModeManager.isNfcUnlockEnabled(context)) {
            PendingIntent nfcIntent = nfcActivityPendingIntent(
                context, RC_OPEN_NFC_UNLOCK, StudyModeNfcUnlockActivity.MODE_UNLOCK);
            builder.addAction(android.R.drawable.ic_lock_lock, "Unlock with NFC", nfcIntent);
        }
        builder.addAction(android.R.drawable.ic_menu_edit, "Math Challenge", mathChallenge);
        try {
            manager.cancel(ID_LIMIT_HEADS_UP);
            manager.notify(ID_LIMIT_LOCK, builder.build());
        } catch (RuntimeException ignored) {}
    }

    public static void showUnlocked(Context context, int unlockWindowMinutes) {
        if (!canPost(context)) return;
        ensureChannels(context);
        NotificationManager manager = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
        if (manager == null) return;
        String body = unlockWindowMinutes <= 0
            ? "Blocked Apps are unlocked for the rest of today."
            : "Blocked Apps are temporarily unlocked for " + unlockWindowMinutes + " min.";
        Notification notification = newBuilder(context, CHANNEL_LIMIT_ALERTS)
            .setSmallIcon(android.R.drawable.ic_lock_idle_alarm)
            .setContentTitle("Daily Limit unlocked")
            .setContentText(body)
            .setAutoCancel(true)
            .setCategory(Notification.CATEGORY_STATUS)
            .build();
        try {
            manager.cancel(ID_LIMIT_LOCK);
            manager.notify(ID_LIMIT_HEADS_UP, notification);
        } catch (RuntimeException ignored) {}
    }

    public static void cancelLimitNotifications(Context context) {
        if (context == null) return;
        NotificationManager manager = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
        if (manager == null) return;
        try {
            manager.cancel(ID_LIMIT_LOCK);
            manager.cancel(ID_LIMIT_HEADS_UP);
        } catch (RuntimeException ignored) {}
    }

    public static void showPermissionHealthAlert(
        Context context,
        List<String> issueCodes,
        String title,
        String message,
        boolean bootReminder
    ) {
        if (!canPost(context) || issueCodes == null || issueCodes.isEmpty()) return;
        ensureChannels(context);
        NotificationManager manager = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
        if (manager == null) return;

        PendingIntent content = null;
        if (issueCodes.size() == 1) {
            Intent direct = StudyModeManager.buildPermissionSettingsIntent(context, issueCodes.get(0));
            if (direct != null) {
                direct.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                content = PendingIntent.getActivity(
                    context,
                    bootReminder ? RC_OPEN_BOOT_REMINDER : RC_OPEN_PERMISSION_FIX,
                    direct,
                    immutableFlags()
                );
            }
        }
        if (content == null) {
            content = deepLinkPendingIntent(
                context,
                bootReminder ? RC_OPEN_BOOT_REMINDER : RC_OPEN_PERMISSION_FIX,
                "mathmaster://study-mode?fix=permissions"
            );
        }
        Notification notification = newBuilder(context, CHANNEL_PERMISSION_HEALTH)
            .setSmallIcon(android.R.drawable.ic_dialog_alert)
            .setContentTitle(title)
            .setContentText(message)
            .setStyle(new Notification.BigTextStyle().bigText(message))
            .setContentIntent(content)
            .setAutoCancel(true)
            .setCategory(Notification.CATEGORY_ERROR)
            .build();
        try {
            manager.notify(bootReminder ? ID_BOOT_REMINDER : ID_PERMISSION_HEALTH, notification);
        } catch (RuntimeException ignored) {}
    }

    public static void cancelPermissionHealthAlerts(Context context) {
        if (context == null) return;
        NotificationManager manager = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
        if (manager == null) return;
        try {
            manager.cancel(ID_PERMISSION_HEALTH);
            manager.cancel(ID_BOOT_REMINDER);
        } catch (RuntimeException ignored) {}
    }

    public static void showNfcUnlockFallbackNotification(Context context) {
        if (!canPost(context)) return;
        ensureChannels(context);
        NotificationManager manager = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
        if (manager == null) return;
        PendingIntent nfcIntent = nfcActivityPendingIntent(
            context, RC_OPEN_NFC_FALLBACK, StudyModeNfcUnlockActivity.MODE_UNLOCK);
        Notification notification = newBuilder(context, CHANNEL_LIMIT_ALERTS)
            .setSmallIcon(android.R.drawable.ic_lock_lock)
            .setContentTitle("Tap to unlock with NFC")
            .setContentText("Open the NFC scanner to unlock your Daily Limit.")
            .setContentIntent(nfcIntent)
            .setAutoCancel(true)
            .setCategory(Notification.CATEGORY_STATUS)
            .build();
        try {
            manager.notify(ID_NFC_FALLBACK, notification);
        } catch (RuntimeException ignored) {}
    }
}
