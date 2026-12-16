package com.sudhanshu.mathsbj;

import android.app.AlarmManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.res.Configuration;
import android.media.AudioAttributes;
import android.media.MediaPlayer;
import android.net.Uri;
import android.os.Build;
import android.view.Choreographer;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.os.PowerManager;
import android.os.SystemClock;
import android.os.VibrationEffect;
import android.os.Vibrator;
import android.provider.Settings;

import androidx.core.app.NotificationCompat;
import androidx.core.app.ServiceCompat;
import androidx.core.content.ContextCompat;

import org.json.JSONObject;

import java.lang.ref.WeakReference;
import java.util.Iterator;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.FutureTask;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;
import java.util.concurrent.atomic.AtomicBoolean;

public final class FloatingClockService extends Service {
    static final String ACTION_SHOW = "com.sudhanshu.mathsbj.FLOATING_CLOCK_SHOW";
    static final String ACTION_HIDE = "com.sudhanshu.mathsbj.FLOATING_CLOCK_HIDE";
    static final String ACTION_STOP_ALL = "com.sudhanshu.mathsbj.FLOATING_CLOCK_STOP_ALL";
    static final String ACTION_OPEN_APP = "com.sudhanshu.mathsbj.FLOATING_CLOCK_OPEN_APP";
    static final String ACTION_COUNTDOWN_FINISHED = "com.sudhanshu.mathsbj.FLOATING_CLOCK_COUNTDOWN_FINISHED";
    static final String ACTION_STOP_ALERT = "com.sudhanshu.mathsbj.FLOATING_CLOCK_STOP_ALERT";
    static final String ACTION_ADD_MINUTE = "com.sudhanshu.mathsbj.FLOATING_CLOCK_ADD_MINUTE";
    static final String ACTION_UPDATE = "com.sudhanshu.mathsbj.FLOATING_CLOCK_UPDATE";
    static final String CHANNEL_ID = "floating_clock";
    static final String ALERT_CHANNEL_ID = "floating_clock_alert";
    private static final int NOTIFICATION_ID = 9531;
    private static final int ALERT_NOTIFICATION_ID = 9532;
    private static final String PREFS = "math_master_floating_clock_v1";
    private static final String KEY_POSITION_X = "overlay_x";
    private static final String KEY_POSITION_Y = "overlay_y";
    private static final long TICK_MS = 1000L;
    private static volatile WeakReference<FloatingClockService> activeService = new WeakReference<>(null);
    static volatile FloatingClockService activeInstance;

    private final Handler handler = new Handler(Looper.getMainLooper());
    private final Object pendingPatchLock = new Object();
    private JSONObject pendingPatch = new JSONObject();
    private boolean pendingPatchNotifySettings;
    private final AtomicBoolean patchScheduled = new AtomicBoolean(false);
    private final Choreographer.FrameCallback applyPendingPatchFrame = frameTimeNanos -> applyPendingPatch();
    private FloatingClockEngine engine;
    private final Runnable persistSettingsRunnable = () -> {
        if (engine != null) engine.persistSettings();
    };
    private FloatingClockOverlay overlay;
    private MediaPlayer player;
    private Vibrator vibrator;
    private PowerManager.WakeLock alertWakeLock;
    private boolean alerting;
    private boolean foregroundStarted;
    private final Runnable stopAlertRunnable = this::stopAlert;

    private final Runnable tick = new Runnable() {
        @Override public void run() {
            if (engine == null) return;
            PowerManager power = (PowerManager) getSystemService(POWER_SERVICE);
            boolean interactive = power == null || power.isInteractive();
            if (overlay != null) overlay.setScreenInteractive(interactive);
            if (overlay != null && overlay.isVisible() && interactive) overlay.refresh();
            JSONObject state = engine.getState();
            if (interactive) FloatingClockPlugin.emitState(state);
            JSONObject countdown = state.optJSONObject("countdown");
            if (countdown != null && countdown.optBoolean("running", false)
                && countdown.optLong("endsAtMs", Long.MAX_VALUE) <= SystemClock.elapsedRealtime()) {
                finishCountdown();
            }
            if (!engine.shouldRunService() && !alerting) {
                stopSelf();
                return;
            }
            handler.postDelayed(this, overlay != null && overlay.isVisible() && interactive ? TICK_MS : 30_000L);
        }
    };

    private final Runnable stopAfterHideRunnable = () -> {
        if (engine != null && !engine.shouldRunService() && !alerting) {
            handler.removeCallbacks(tick);
            if (foregroundStarted) {
                ServiceCompat.stopForeground(this, ServiceCompat.STOP_FOREGROUND_REMOVE);
                foregroundStarted = false;
            }
            stopSelf();
        }
    };

    @Override public void onCreate() {
        super.onCreate();
        activeService = new WeakReference<>(this);
        activeInstance = this;
        engine = FloatingClockEngine.get(this);
        createChannels();
        vibrator = (Vibrator) getSystemService(VIBRATOR_SERVICE);
    }

    void enqueueFastPatch(JSONObject patch) { enqueueFastPatch(patch, false); }

    void enqueueFastPatch(JSONObject patch, boolean notifySettingsChange) {
        if (patch == null || patch.length() == 0) return;
        synchronized (pendingPatchLock) {
            if (engine != null) {
                try {
                    engine.updateSettings(patch, false);
                } catch (RuntimeException error) {
                    android.util.Log.w("FloatingClockService", "Immediate settings patch failed.", error);
                }
            }
            Iterator<String> keys = patch.keys();
            while (keys.hasNext()) {
                String key = keys.next();
                try { pendingPatch.put(key, patch.get(key)); }
                catch (org.json.JSONException ignored) {}
            }
            pendingPatchNotifySettings |= notifySettingsChange;
            if (patchScheduled.compareAndSet(false, true)) {
                if (Looper.myLooper() == Looper.getMainLooper()) {
                    Choreographer.getInstance().postFrameCallback(applyPendingPatchFrame);
                } else {
                    handler.post(() -> {
                        if (patchScheduled.get()) {
                            Choreographer.getInstance().postFrameCallback(applyPendingPatchFrame);
                        }
                    });
                }
            }
        }
    }

    private void applyPendingPatch() {
        JSONObject patch;
        boolean notifySettingsChange;
        synchronized (pendingPatchLock) {
            patch = pendingPatch;
            pendingPatch = new JSONObject();
            notifySettingsChange = pendingPatchNotifySettings;
            pendingPatchNotifySettings = false;
            patchScheduled.set(false);
        }
        if (engine == null || patch.length() == 0) return;
        try {
            if (overlay != null && overlay.isVisible()) overlay.refresh(false);
            if (notifySettingsChange) FloatingClockPlugin.emitState(engine.getState());
            handler.removeCallbacks(persistSettingsRunnable);
            handler.postDelayed(persistSettingsRunnable, 350L);
        } catch (RuntimeException error) {
            android.util.Log.w("FloatingClockService", "A live settings patch could not be applied.", error);
        }
        synchronized (pendingPatchLock) {
            if (pendingPatch.length() > 0 && patchScheduled.compareAndSet(false, true)) {
                Choreographer.getInstance().postFrameCallback(applyPendingPatchFrame);
            }
        }
    }

    boolean showOverlayNow() {
        if (Looper.myLooper() != Looper.getMainLooper()) {
            FutureTask<Boolean> task = new FutureTask<>(this::showOverlayNow);
            handler.post(task);
            try {
                return Boolean.TRUE.equals(task.get(5L, TimeUnit.SECONDS));
            } catch (InterruptedException interrupted) {
                Thread.currentThread().interrupt();
                return false;
            } catch (ExecutionException | TimeoutException error) {
                android.util.Log.w("FloatingClockService", "Overlay show timed out or failed.", error);
                return false;
            }
        }
        if (!Settings.canDrawOverlays(this)) return false;
        handler.removeCallbacks(stopAfterHideRunnable);
        engine.setVisible(true);
        showOverlay();
        if (overlay != null && overlay.isVisible()) {
            startForegroundSafely();
            handler.removeCallbacks(tick);
            handler.post(tick);
            updateAlarm();
            updateOngoingNotification();
            FloatingClockPlugin.emitVisibility(true);
            return true;
        }
        return false;
    }

    void hideOverlayNow() {
        if (Looper.myLooper() != Looper.getMainLooper()) {
            engine.setVisible(false);
            handler.post(this::hideOverlay);
            return;
        }
        hideOverlay();
    }

    void stopAllNow() {
        if (Looper.myLooper() != Looper.getMainLooper()) {
            engine.stopAll();
            handler.post(this::stopAllNow);
            return;
        }
        cancelAlarm();
        stopAlert();
        handler.removeCallbacks(stopAfterHideRunnable);
        if (overlay != null) overlay.dismiss();
        engine.stopAll();
        FloatingClockPlugin.emitVisibility(false);
        cancelNotifications();
        stopForegroundSafely();
        stopSelf();
    }

    static void stopWhenInactive(Context context) {
        if (context == null) return;
        Context app = context.getApplicationContext();
        Intent intent = new Intent(app, FloatingClockAlarmReceiver.class)
            .setAction(ACTION_COUNTDOWN_FINISHED);
        int flags = PendingIntent.FLAG_NO_CREATE;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) flags |= PendingIntent.FLAG_IMMUTABLE;
        PendingIntent pending = PendingIntent.getBroadcast(app, 9560, intent, flags);
        if (pending != null) {
            AlarmManager alarm = (AlarmManager) app.getSystemService(ALARM_SERVICE);
            if (alarm != null) alarm.cancel(pending);
            pending.cancel();
        }
        NotificationManager manager = (NotificationManager) app.getSystemService(NOTIFICATION_SERVICE);
        if (manager != null) {
            manager.cancel(NOTIFICATION_ID);
            manager.cancel(ALERT_NOTIFICATION_ID);
        }
    }

    JSONObject applyCommand(JSONObject command) {
        JSONObject before = engine.getState();
        // The command is the authoritative state transition. Once it succeeds, UI,
        // alarm and notification refreshes are best-effort side effects and must not
        // turn a successful Reset/Start/Pause into a rejected Capacitor promise.
        JSONObject state = engine.command(command);
        boolean mainThread = Looper.myLooper() == Looper.getMainLooper();
        Runnable refreshUi = () -> {
            if (overlay != null && overlay.isVisible()) {
                try {
                    overlay.refresh(false);
                } catch (RuntimeException error) {
                    android.util.Log.w("FloatingClockService", "Overlay refresh after command failed.", error);
                }
            }
        };
        if (mainThread) refreshUi.run();
        else handler.post(refreshUi);
        if ("countdown".equals(command.optString("type"))) {
            String action = command.optString("action", "");
            if ("start".equals(action) || "restart".equals(action) || "reset".equals(action)
                || "add".equals(action) || "pause".equals(action) || "stop".equals(action)) {
                if (mainThread) {
                    try { stopAlert(); } catch (RuntimeException ignored) {}
                } else {
                    handler.post(() -> {
                        try { stopAlert(); } catch (RuntimeException ignored) {}
                    });
                }
            }
            try {
                updateAlarm();
            } catch (RuntimeException error) {
                android.util.Log.w("FloatingClockService", "Countdown alarm refresh after command failed.", error);
            }
        }
        if (!before.optString("mode").equals(state.optString("mode"))
            || timerOrCountdownRunningChanged(before, state)) {
            try {
                updateOngoingNotification();
            } catch (RuntimeException error) {
                android.util.Log.w("FloatingClockService", "Notification refresh after command failed.", error);
            }
        }
        return state;
    }

    private boolean timerOrCountdownRunningChanged(JSONObject before, JSONObject after) {
        JSONObject bt = before.optJSONObject("timer"), at = after.optJSONObject("timer");
        JSONObject bc = before.optJSONObject("countdown"), ac = after.optJSONObject("countdown");
        return (bt != null && bt.optBoolean("running")) != (at != null && at.optBoolean("running"))
            || (bc != null && bc.optBoolean("running")) != (ac != null && ac.optBoolean("running"));
    }

    @Override public int onStartCommand(Intent intent, int flags, int startId) {
        String action = intent == null ? "" : intent.getAction();
        if (ACTION_STOP_ALL.equals(action)) {
            promoteBeforeStopIfNeeded();
            handler.removeCallbacks(stopAfterHideRunnable);
            cancelAlarm();
            stopAlert();
            if (overlay != null) overlay.dismiss();
            engine.stopAll();
            FloatingClockPlugin.emitVisibility(false);
            cancelNotifications();
            stopForegroundSafely();
            stopSelf();
            return START_NOT_STICKY;
        }

        if (ACTION_HIDE.equals(action)) {
            hideOverlay();
        } else if (ACTION_SHOW.equals(action)) {
            handler.removeCallbacks(stopAfterHideRunnable);
            if (!Settings.canDrawOverlays(this)) {
                engine.setVisible(false);
                FloatingClockPlugin.emitVisibility(false);
            } else {
                engine.setVisible(true);
                showOverlay();
                FloatingClockPlugin.emitVisibility(overlay != null && overlay.isVisible());
            }
        } else if (ACTION_OPEN_APP.equals(action)) {
            openMathMaster();
        } else if (ACTION_COUNTDOWN_FINISHED.equals(action)) {
            finishCountdown();
        } else if (ACTION_STOP_ALERT.equals(action)) {
            stopAlert();
            updateOngoingNotification();
        } else if (ACTION_ADD_MINUTE.equals(action)) {
            JSONObject command = new JSONObject();
            try {
                command.put("type", "countdown");
                command.put("action", "add");
                command.put("addMs", 60_000L);
            } catch (org.json.JSONException ignored) {}
            engine.command(command);
            try {
                command.put("action", "start");
                engine.command(command);
            } catch (org.json.JSONException ignored) {}
            stopAlert();
            updateAlarm();
            if (overlay != null && overlay.isVisible()) overlay.refresh();
            FloatingClockPlugin.emitState(engine.getState());
        } else if (ACTION_UPDATE.equals(action)) {
            if (overlay != null && overlay.isVisible()) overlay.refresh();
        } else if ("android.intent.action.CONFIGURATION_CHANGED".equals(action)) {
            if (overlay != null) overlay.onConfigurationChanged();
        }

        if (engine.shouldRunService() || alerting) {
            // Promote first: a service launched from the countdown alarm must enter
            // foreground promptly before rebuilding and attaching the overlay window.
            startForegroundSafely();
            // A process restart can restore persisted overlayVisible=true while the
            // previous WindowManager view no longer exists. Reattach it before
            // publishing notification/WebView visibility for the recovered state.
            if (engine.getState().optBoolean("overlayVisible", false)
                && (overlay == null || !overlay.isVisible())) {
                if (Settings.canDrawOverlays(this)) {
                    showOverlay();
                } else {
                    onOverlayWindowUnavailable();
                }
            }
            handler.removeCallbacks(tick);
            handler.post(tick);
            updateAlarm();
        } else if (!foregroundStarted) {
            promoteBeforeStopIfNeeded();
            stopForegroundSafely();
            stopSelf();
        }
        updateOngoingNotification();
        return START_NOT_STICKY;
    }

    private void promoteBeforeStopIfNeeded() {
        if (foregroundStarted || Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;
        try {
            startForegroundSafely();
        } catch (RuntimeException ignored) {
            // Best-effort promotion to satisfy Android 8+ startForegroundService contract before stopSelf.
        }
    }

    private void stopForegroundSafely() {
        if (!foregroundStarted) return;
        try {
            ServiceCompat.stopForeground(this, ServiceCompat.STOP_FOREGROUND_REMOVE);
        } catch (RuntimeException ignored) {}
        foregroundStarted = false;
    }

    private void startForegroundSafely() {
        if (foregroundStarted) return;
        Notification notification = buildOngoingNotification();
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
                ServiceCompat.startForeground(this, NOTIFICATION_ID, notification,
                    android.content.pm.ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE);
            } else {
                ServiceCompat.startForeground(this, NOTIFICATION_ID, notification, 0);
            }
            foregroundStarted = true;
        } catch (RuntimeException error) {
            android.util.Log.e("FloatingClockService", "Foreground service could not be started.", error);
            stopSelf();
            throw error;
        }
    }

    private void createChannels() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;
        NotificationManager manager = getSystemService(NotificationManager.class);
        if (manager == null) return;
        NotificationChannel ongoing = new NotificationChannel(CHANNEL_ID,
            getString(R.string.floating_clock_channel), NotificationManager.IMPORTANCE_LOW);
        ongoing.setDescription(getString(R.string.floating_clock_channel_description));
        ongoing.setSound(null, null);
        manager.createNotificationChannel(ongoing);
        NotificationChannel alert = new NotificationChannel(ALERT_CHANNEL_ID,
            getString(R.string.floating_clock_alert_channel), NotificationManager.IMPORTANCE_HIGH);
        alert.setDescription(getString(R.string.floating_clock_alert_channel_description));
        alert.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
        alert.setBypassDnd(false);
        manager.createNotificationChannel(alert);
    }

    private Notification buildOngoingNotification() {
        JSONObject state = engine.getState();
        JSONObject countdown = state.optJSONObject("countdown");
        JSONObject timer = state.optJSONObject("timer");
        String mode = state.optString("mode");
        boolean countdownMode = "countdown".equals(mode)
            && countdown != null && countdown.optBoolean("running", false);
        boolean activeTimer = "timer".equals(mode)
            && timer != null && timer.optBoolean("running", false);
        long base = countdownMode
            ? System.currentTimeMillis() + Math.max(0L,
                countdown.optLong("endsAtMs", SystemClock.elapsedRealtime()) - SystemClock.elapsedRealtime())
            : System.currentTimeMillis() - timerElapsed(state, SystemClock.elapsedRealtime());
        NotificationCompat.Builder builder = new NotificationCompat.Builder(this, CHANNEL_ID)
            .setSmallIcon(android.R.drawable.ic_lock_idle_alarm)
            .setContentTitle(getString(R.string.floating_clock_title))
            .setContentText(engine.getState().optBoolean("overlayVisible")
                ? getString(R.string.floating_clock_visible) : getString(R.string.floating_clock_running))
            .setCategory(NotificationCompat.CATEGORY_SERVICE)
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .setShowWhen(activeTimer || countdownMode)
            .setUsesChronometer(activeTimer || countdownMode)
            .setWhen(base)
            .setChronometerCountDown(countdownMode)
            .setContentIntent(activityPendingIntent(9533))
            .addAction(0, engine.getState().optBoolean("overlayVisible")
                ? getString(R.string.floating_clock_hide) : getString(R.string.floating_clock_show),
                servicePendingIntent(engine.getState().optBoolean("overlayVisible") ? ACTION_HIDE : ACTION_SHOW, 9534))
            .addAction(0, getString(R.string.floating_clock_stop_all),
                servicePendingIntent(ACTION_STOP_ALL, 9535))
            .addAction(0, getString(R.string.floating_clock_open_app),
                activityPendingIntent(9536));
        return builder.build();
    }

    private Notification buildAlertNotification() {
        return new NotificationCompat.Builder(this, ALERT_CHANNEL_ID)
            .setSmallIcon(android.R.drawable.ic_lock_idle_alarm)
            .setContentTitle(getString(R.string.floating_clock_countdown_finished))
            .setContentText(getString(R.string.floating_clock_alert_text))
            .setCategory(NotificationCompat.CATEGORY_ALARM)
            .setPriority(NotificationCompat.PRIORITY_MAX)
            .setAutoCancel(false)
            .setOngoing(true)
            .setVibrate(new long[0])
            .addAction(0, getString(R.string.floating_clock_stop_alert),
                servicePendingIntent(ACTION_STOP_ALERT, 9541))
            .addAction(0, getString(R.string.floating_clock_add_minute),
                servicePendingIntent(ACTION_ADD_MINUTE, 9542))
            .build();
    }

    private PendingIntent activityPendingIntent(int requestCode) {
        Intent open = new Intent(Intent.ACTION_VIEW,
            android.net.Uri.parse("mathmaster://learn?target_route=home"));
        open.setPackage(getPackageName());
        open.putExtra("target_route", "home");
        open.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_REORDER_TO_FRONT);
        int flags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) flags |= PendingIntent.FLAG_IMMUTABLE;
        return PendingIntent.getActivity(this, requestCode, open, flags);
    }

    private PendingIntent servicePendingIntent(String action, int requestCode) {
        Intent intent = new Intent(this, FloatingClockService.class).setAction(action);
        int flags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) flags |= PendingIntent.FLAG_IMMUTABLE;
        return PendingIntent.getService(this, requestCode, intent, flags);
    }

    private void updateOngoingNotification() {
        if (!foregroundStarted) return;
        NotificationManager manager = getSystemService(NotificationManager.class);
        if (manager != null) manager.notify(NOTIFICATION_ID, buildOngoingNotification());
    }

    private void cancelNotifications() {
        NotificationManager manager = getSystemService(NotificationManager.class);
        if (manager != null) {
            manager.cancel(NOTIFICATION_ID);
            manager.cancel(ALERT_NOTIFICATION_ID);
        }
    }

    private void showOverlay() {
        if (!Settings.canDrawOverlays(this)) {
            engine.setVisible(false);
            FloatingClockPlugin.emitVisibility(false);
            return;
        }
        if (overlay == null) overlay = new FloatingClockOverlay(this, engine);
        if (!overlay.show()) {
            engine.setVisible(false);
            FloatingClockPlugin.emitVisibility(false);
        }
    }

    static void hideOverlayForSettings(Context context) {
        FloatingClockService active = activeService.get();
        if (active != null) {
            active.hideOverlayNow();
        } else {
            context.startService(new Intent(context, FloatingClockService.class).setAction(ACTION_HIDE));
        }
    }

    private void hideOverlay() {
        if (Looper.myLooper() != Looper.getMainLooper()) {
            engine.setVisible(false);
            handler.post(this::hideOverlay);
            return;
        }
        if (overlay != null) overlay.dismissAnimated();
        engine.setVisible(false);
        updateOngoingNotification();
        FloatingClockPlugin.emitVisibility(false);
        // Keep the service alive just long enough for the 140ms exit animation.
        // A running timer or completion alert still owns the foreground service.
        handler.removeCallbacks(stopAfterHideRunnable);
        if (!engine.shouldRunService() && !alerting) {
            handler.postDelayed(stopAfterHideRunnable, 180L);
        }
    }

    private void updateAlarm() {
        cancelAlarm();
        JSONObject state = engine.getState();
        JSONObject countdown = state.optJSONObject("countdown");
        if (countdown == null || !countdown.optBoolean("running", false)) return;
        long remaining = Math.max(0L, countdown.optLong("endsAtMs", SystemClock.elapsedRealtime())
            - SystemClock.elapsedRealtime());
        Intent intent = new Intent(this, FloatingClockAlarmReceiver.class)
            .setAction(ACTION_COUNTDOWN_FINISHED);
        int flags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) flags |= PendingIntent.FLAG_IMMUTABLE;
        PendingIntent pending = PendingIntent.getBroadcast(this, 9560, intent, flags);
        AlarmManager manager = (AlarmManager) getSystemService(ALARM_SERVICE);
        if (manager == null) return;
        long at = SystemClock.elapsedRealtime() + remaining;
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S && !manager.canScheduleExactAlarms()) {
                manager.setAndAllowWhileIdle(AlarmManager.ELAPSED_REALTIME_WAKEUP, at, pending);
            } else if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                manager.setExactAndAllowWhileIdle(AlarmManager.ELAPSED_REALTIME_WAKEUP, at, pending);
            } else {
                manager.setExact(AlarmManager.ELAPSED_REALTIME_WAKEUP, at, pending);
            }
        } catch (SecurityException error) {
            manager.setAndAllowWhileIdle(AlarmManager.ELAPSED_REALTIME_WAKEUP, at, pending);
        }
    }

    private void cancelAlarm() {
        Intent intent = new Intent(this, FloatingClockAlarmReceiver.class).setAction(ACTION_COUNTDOWN_FINISHED);
        int flags = PendingIntent.FLAG_NO_CREATE;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) flags |= PendingIntent.FLAG_IMMUTABLE;
        PendingIntent pending = PendingIntent.getBroadcast(this, 9560, intent, flags);
        if (pending == null) return;
        AlarmManager manager = (AlarmManager) getSystemService(ALARM_SERVICE);
        if (manager != null) manager.cancel(pending);
        pending.cancel();
    }

    private void finishCountdown() {
        JSONObject before = engine.getState();
        JSONObject countdown = before.optJSONObject("countdown");
        if (countdown == null || !countdown.optBoolean("running", false)
            || countdown.optLong("endsAtMs", Long.MAX_VALUE) > SystemClock.elapsedRealtime()) return;
        // The alarm may have recreated this service in the background. Promote only
        // after confirming this countdown is genuinely due, before changing its state.
        startForegroundSafely();
        JSONObject state = engine.finishCountdown();
        if (state.optJSONObject("countdown") == null
            || !state.optJSONObject("countdown").optBoolean("finished", false)) return;
        alerting = true;
        JSONObject settings = engine.getSettings();
        acquireAlertWakeLock(settings.optInt("ringSeconds", 20) * 1000L);
        if (settings.optBoolean("alertSound", true)) startRingtone();
        if (settings.optBoolean("alertVibrate", true)) vibrate();
        NotificationManager manager = getSystemService(NotificationManager.class);
        if (manager != null) manager.notify(ALERT_NOTIFICATION_ID, buildAlertNotification());
        handler.removeCallbacks(stopAlertRunnable);
        handler.postDelayed(stopAlertRunnable, settings.optInt("ringSeconds", 20) * 1000L);
        if (overlay != null) overlay.flash();
        FloatingClockPlugin.emitCountdownFinished(state);
        FloatingClockPlugin.emitState(state);
        cancelAlarm();
        updateOngoingNotification();
    }

    private void startRingtone() {
        if (player != null) {
            try { player.stop(); } catch (RuntimeException ignored) {}
            try { player.release(); } catch (RuntimeException ignored) {}
            player = null;
        }
        try {
            Uri uri = android.media.RingtoneManager.getDefaultUri(android.media.RingtoneManager.TYPE_ALARM);
            if (uri == null) uri = android.media.RingtoneManager.getDefaultUri(android.media.RingtoneManager.TYPE_NOTIFICATION);
            if (uri == null) uri = android.media.RingtoneManager.getDefaultUri(android.media.RingtoneManager.TYPE_RINGTONE);
            if (uri == null) return;
            player = new MediaPlayer();
            player.setAudioAttributes(new AudioAttributes.Builder()
                .setUsage(AudioAttributes.USAGE_ALARM)
                .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                .build());
            player.setDataSource(this, uri);
            player.setLooping(true);
            player.prepare();
            player.start();
        } catch (RuntimeException error) {
            if (player != null) player.release();
            player = null;
        } catch (java.io.IOException error) {
            if (player != null) player.release();
            player = null;
        }
    }

    private void vibrate() {
        if (vibrator == null || !vibrator.hasVibrator()) return;
        long[] pattern = {0L, 400L, 250L, 400L};
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                vibrator.vibrate(VibrationEffect.createWaveform(pattern, 0));
            } else {
                vibrator.vibrate(pattern, 0);
            }
        } catch (RuntimeException error) {
            android.util.Log.w("FloatingClockService", "Countdown alert vibration failed.", error);
        }
    }

    private void acquireAlertWakeLock(long timeoutMs) {
        if (alertWakeLock != null) {
            try {
                if (alertWakeLock.isHeld()) alertWakeLock.release();
            } catch (RuntimeException ignored) {}
            alertWakeLock = null;
        }
        try {
            PowerManager power = (PowerManager) getSystemService(POWER_SERVICE);
            if (power == null) return;
            alertWakeLock = power.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "MathMaster:FloatingClockAlert");
            alertWakeLock.setReferenceCounted(false);
            alertWakeLock.acquire(Math.max(5_000L, timeoutMs) + 2_000L);
        } catch (RuntimeException error) {
            alertWakeLock = null;
        }
    }

    private void stopAlert() {
        alerting = false;
        handler.removeCallbacks(stopAlertRunnable);
        if (player != null) {
            try { player.stop(); } catch (RuntimeException ignored) {}
            try { player.release(); } catch (RuntimeException ignored) {}
            player = null;
        }
        if (vibrator != null) {
            try { vibrator.cancel(); } catch (RuntimeException ignored) {}
        }
        if (alertWakeLock != null) {
            try {
                if (alertWakeLock.isHeld()) alertWakeLock.release();
            } catch (RuntimeException ignored) {}
            alertWakeLock = null;
        }
        NotificationManager manager = getSystemService(NotificationManager.class);
        if (manager != null) manager.cancel(ALERT_NOTIFICATION_ID);
    }

    private void openMathMaster() {
        try {
            if (overlay != null && overlay.isVisible()) overlay.collapseForAppLaunch();
            Intent open = new Intent(Intent.ACTION_VIEW,
                android.net.Uri.parse("mathmaster://learn?target_route=home"));
            open.setPackage(getPackageName());
            open.putExtra("target_route", "home");
            open.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_REORDER_TO_FRONT);
            startActivity(open);
        } catch (RuntimeException error) {
            Intent launch = getPackageManager().getLaunchIntentForPackage(getPackageName());
            if (launch != null) {
                launch.setData(android.net.Uri.parse("mathmaster://learn?target_route=home"));
                launch.putExtra("target_route", "home");
                launch.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_REORDER_TO_FRONT);
                startActivity(launch);
            }
        }
    }

    private long timerElapsed(JSONObject state, long now) {
        JSONObject timer = state.optJSONObject("timer");
        if (timer == null) return 0L;
        long elapsed = timer.optLong("accumulatedMs", 0L);
        if (timer.optBoolean("running", false)) {
            elapsed += Math.max(0L, now - timer.optLong("startedAtMs", now));
        }
        return Math.max(0L, elapsed);
    }

    void onOverlayWindowUnavailable() {
        engine.setVisible(false);
        updateOngoingNotification();
        FloatingClockPlugin.emitVisibility(false);
    }

    void refreshCountdownAlarm() {
        updateAlarm();
        updateOngoingNotification();
    }

    @Override public void onDestroy() {
        Choreographer.getInstance().removeFrameCallback(applyPendingPatchFrame);
        JSONObject finalPatch;
        synchronized (pendingPatchLock) {
            finalPatch = pendingPatch;
            pendingPatch = new JSONObject();
            pendingPatchNotifySettings = false;
            patchScheduled.set(false);
        }
        if (engine != null && finalPatch.length() > 0) engine.updateSettings(finalPatch, false);
        handler.removeCallbacks(stopAfterHideRunnable);
        handler.removeCallbacksAndMessages(null);
        stopAlert();
        if (overlay != null) {
            overlay.dismiss();
            overlay = null;
        }
        if (foregroundStarted) {
            ServiceCompat.stopForeground(this, ServiceCompat.STOP_FOREGROUND_REMOVE);
            foregroundStarted = false;
        }
        handler.removeCallbacks(persistSettingsRunnable);
        if (engine != null) engine.persistSettings();
        if (activeService.get() == this) activeService = new WeakReference<>(null);
        if (activeInstance == this) activeInstance = null;
        super.onDestroy();
    }

    @Override public IBinder onBind(Intent intent) { return null; }

    @Override public void onConfigurationChanged(Configuration configuration) {
        super.onConfigurationChanged(configuration);
        if (overlay != null) overlay.onConfigurationChanged();
    }
}
