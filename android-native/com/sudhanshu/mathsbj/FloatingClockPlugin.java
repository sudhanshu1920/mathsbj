package com.sudhanshu.mathsbj;

import android.Manifest;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;

import androidx.core.content.ContextCompat;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

import org.json.JSONException;
import org.json.JSONObject;

import java.lang.ref.WeakReference;

@CapacitorPlugin(
    name = "FloatingClock",
    permissions = {
        @Permission(alias = "postNotifications", strings = { Manifest.permission.POST_NOTIFICATIONS })
    }
)
public final class FloatingClockPlugin extends Plugin {
    private static final Object OPEN_EVENT_LOCK = new Object();
    private static volatile WeakReference<FloatingClockPlugin> activePlugin = new WeakReference<>(null);
    private static boolean pendingOpenFloatingClock;

    @Override public void load() {
        synchronized (OPEN_EVENT_LOCK) {
            activePlugin = new WeakReference<>(this);
            if (pendingOpenFloatingClock) {
                pendingOpenFloatingClock = false;
                notifyListeners("openFloatingClock", new JSObject(), true);
            }
        }
    }

    @PluginMethod
    public void getPermissionStatus(PluginCall call) {
        activePlugin = new WeakReference<>(this);
        call.resolve(permissionStatus());
    }

    @PluginMethod
    public void requestOverlayPermission(PluginCall call) {
        activePlugin = new WeakReference<>(this);
        if (StudyModeManager.hasOverlayPermission(getContext())) {
            call.resolve();
            return;
        }
        try {
            FloatingClockService.hideOverlayForSettings(getContext());
            Intent settings = new Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION,
                Uri.parse("package:" + getContext().getPackageName()));
            getActivity().startActivity(settings);
            call.resolve();
        } catch (RuntimeException error) {
            call.reject("Display over other apps settings could not be opened.", error);
        }
    }

    @PluginMethod
    public void requestNotificationPermission(PluginCall call) {
        activePlugin = new WeakReference<>(this);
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
        boolean granted = StudyModeManager.areNotificationsEnabled(getContext());
        JSObject result = new JSObject();
        result.put("granted", granted);
        call.resolve(result);
        notifyListeners("permissionsChanged", permissionStatus());
        if (!granted) {
            try {
                FloatingClockService.hideOverlayForSettings(getContext());
                Intent settings;
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                    settings = new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS);
                    settings.putExtra(Settings.EXTRA_APP_PACKAGE, getContext().getPackageName());
                } else {
                    settings = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
                        Uri.parse("package:" + getContext().getPackageName()));
                }
                getActivity().startActivity(settings);
            } catch (RuntimeException error) {
                android.util.Log.w("FloatingClockPlugin", "Notification settings could not be opened.", error);
            }
        }
    }

    @PluginMethod
    public void requestExactAlarmPermission(PluginCall call) {
        activePlugin = new WeakReference<>(this);
        if (StudyModeManager.hasExactAlarmPermission(getContext())) {
            call.resolve();
            return;
        }
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S) {
            call.resolve();
            return;
        }
        try {
            FloatingClockService.hideOverlayForSettings(getContext());
            Intent settings = new Intent(Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM,
                Uri.parse("package:" + getContext().getPackageName()));
            getActivity().startActivity(settings);
            call.resolve();
        } catch (RuntimeException error) {
            call.reject("Exact alarm settings could not be opened.", error);
        }
    }

    @PluginMethod
    public void show(PluginCall call) {
        activePlugin = new WeakReference<>(this);
        if (!StudyModeManager.hasOverlayPermission(getContext())) {
            call.reject("Allow Display over other apps before showing the Floating Clock.");
            return;
        }
        try {
            FloatingClockService active = FloatingClockService.activeInstance;
            if (active != null) {
                if (!active.showOverlayNow()) throw new IllegalStateException("Floating Clock overlay could not be attached.");
                call.resolve(toJs(FloatingClockEngine.get(getContext()).getState()));
                return;
            }
            startService(FloatingClockService.ACTION_SHOW);
            call.resolve(toJs(FloatingClockEngine.get(getContext()).getState()));
        } catch (RuntimeException error) {
            call.reject("Floating Clock overlay could not be shown.", error);
        }
    }

    @PluginMethod
    public void hide(PluginCall call) {
        activePlugin = new WeakReference<>(this);
        try {
            FloatingClockService active = FloatingClockService.activeInstance;
            if (active != null) {
                active.hideOverlayNow();
                call.resolve(toJs(FloatingClockEngine.get(getContext()).getState()));
                return;
            }
            getContext().startService(new Intent(getContext(), FloatingClockService.class)
                .setAction(FloatingClockService.ACTION_HIDE));
            call.resolve(toJs(FloatingClockEngine.get(getContext()).setVisible(false)));
        } catch (RuntimeException error) {
            call.reject("Floating Clock could not be hidden.", error);
        }
    }

    @PluginMethod
    public void stopAll(PluginCall call) {
        activePlugin = new WeakReference<>(this);
        try {
            FloatingClockService active = FloatingClockService.activeInstance;
            if (active != null) {
                active.stopAllNow();
                call.resolve(toJs(FloatingClockEngine.get(getContext()).getState()));
                return;
            }
            startService(FloatingClockService.ACTION_STOP_ALL);
            call.resolve(toJs(FloatingClockEngine.get(getContext()).stopAll()));
        } catch (RuntimeException error) {
            call.reject("Floating Clock timers could not be stopped.", error);
        }
    }

    @PluginMethod
    public void getState(PluginCall call) {
        activePlugin = new WeakReference<>(this);
        call.resolve(toJs(FloatingClockEngine.get(getContext()).getState()));
    }

    @PluginMethod
    public void getSettings(PluginCall call) {
        activePlugin = new WeakReference<>(this);
        call.resolve(toJs(FloatingClockEngine.get(getContext()).getSettings()));
    }

    @PluginMethod
    public void command(PluginCall call) {
        activePlugin = new WeakReference<>(this);
        try {
            FloatingClockService active = FloatingClockService.activeInstance;
            JSONObject state;
            if (active != null) {
                state = active.applyCommand(call.getData());
            } else {
                state = FloatingClockEngine.get(getContext()).command(call.getData());
                if (FloatingClockEngine.get(getContext()).shouldRunService()) {
                    startService(FloatingClockService.ACTION_UPDATE);
                }
            }
            JSObject response = toJs(state);
            call.resolve(response);
            // Listener delivery is advisory. A UI/event-dispatch failure after the
            // state transition must never reject an already successful command.
            try {
                emitState(state);
            } catch (RuntimeException error) {
                android.util.Log.w("FloatingClockPlugin", "Clock state event could not be delivered.", error);
            }
        } catch (IllegalArgumentException error) {
            call.reject(error.getMessage(), error);
        } catch (RuntimeException error) {
            call.reject("Floating Clock command could not be applied.", error);
        }
    }

    @PluginMethod
    public void updateSettings(PluginCall call) {
        activePlugin = new WeakReference<>(this);
        try {
            FloatingClockService active = FloatingClockService.activeInstance;
            if (active != null) {
                active.enqueueFastPatch(call.getData());
                call.resolve();
                return;
            }
            FloatingClockEngine.get(getContext()).updateSettings(call.getData());
            call.resolve();
        } catch (IllegalArgumentException error) {
            call.reject(error.getMessage(), error);
        } catch (RuntimeException error) {
            call.reject("Floating Clock settings could not be saved.", error);
        }
    }

    private void startService(String action) {
        Intent service = new Intent(getContext(), FloatingClockService.class).setAction(action);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) ContextCompat.startForegroundService(getContext(), service);
        else getContext().startService(service);
    }

    private JSObject permissionStatus() {
        JSObject result = new JSObject();
        result.put("overlay", StudyModeManager.hasOverlayPermission(getContext()));
        result.put("notifications", StudyModeManager.areNotificationsEnabled(getContext()));
        result.put("exactAlarm", StudyModeManager.hasExactAlarmPermission(getContext()));
        return result;
    }

    private JSObject toJs(JSONObject value) {
        try { return new JSObject(value.toString()); }
        catch (JSONException error) { throw new IllegalStateException("Floating Clock state is invalid.", error); }
    }

    static void emitState(JSONObject state) {
        FloatingClockPlugin plugin = activePlugin.get();
        if (plugin == null) return;
        try { plugin.notifyListeners("stateChanged", new JSObject(state.toString())); }
        catch (JSONException error) { android.util.Log.e("FloatingClockPlugin", "State event could not be serialized.", error); }
    }

    static void emitCountdownFinished(JSONObject state) {
        FloatingClockPlugin plugin = activePlugin.get();
        if (plugin == null) return;
        try { plugin.notifyListeners("countdownFinished", new JSObject(state.toString())); }
        catch (JSONException error) { android.util.Log.e("FloatingClockPlugin", "Countdown event could not be serialized.", error); }
    }

    static void emitOpenFloatingClock() {
        synchronized (OPEN_EVENT_LOCK) {
            FloatingClockPlugin plugin = activePlugin.get();
            if (plugin == null) {
                pendingOpenFloatingClock = true;
                return;
            }
            plugin.notifyListeners("openFloatingClock", new JSObject(), true);
        }
    }

    static void emitNavigateToHome() {
        FloatingClockPlugin plugin = activePlugin.get();
        if (plugin == null) return;
        plugin.notifyListeners("navigateToHome", new JSObject(), true);
    }

    static void emitVisibility(boolean visible) {
        FloatingClockPlugin plugin = activePlugin.get();
        if (plugin == null) return;
        try {
            JSONObject state = FloatingClockEngine.get(plugin.getContext()).setVisible(visible);
            plugin.notifyListeners("overlayVisibilityChanged", new JSObject(state.toString()));
            plugin.notifyListeners("stateChanged", new JSObject(state.toString()));
        } catch (JSONException error) {
            android.util.Log.e("FloatingClockPlugin", "Visibility event could not be serialized.", error);
        }
    }
}
