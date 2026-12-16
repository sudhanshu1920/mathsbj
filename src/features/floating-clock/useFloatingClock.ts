import { useCallback, useEffect, useRef, useState } from 'react';
import { App } from '@capacitor/app';
import { toast } from 'sonner';
import { getFloatingClockController } from './controller';
import { FLOATING_CLOCK_STRINGS } from './strings';
import { DEFAULT_CLOCK_STATE, type ClockCommand, type ClockSettings, type ClockState } from './types';

function areSettingsEqual(a: ClockSettings, b: ClockSettings): boolean {
  if (a === b) return true;
  if (a.presetsMs.length !== b.presetsMs.length) return false;
  for (let i = 0; i < a.presetsMs.length; i += 1) {
    if (a.presetsMs[i] !== b.presetsMs[i]) return false;
  }
  const keys = Object.keys(a) as (keyof ClockSettings)[];
  for (const key of keys) {
    if (key === 'presetsMs') continue;
    if (a[key] !== b[key]) return false;
  }
  return true;
}

export function useFloatingClock() {
  const controller = getFloatingClockController();
  const [state, setState] = useState<ClockState>(() => DEFAULT_CLOCK_STATE());
  const [permissions, setPermissions] = useState({ overlay: false, notifications: false, exactAlarm: false });
  const [permissionsLoading, setPermissionsLoading] = useState(controller.native);
  const [stateLoading, setStateLoading] = useState(controller.native);
  const [settings, setSettings] = useState<ClockSettings>(() => controller.getSettings());
  const settingsWriteVersion = useRef(0);
  const settingsWritePending = useRef(false);
  const refreshSequence = useRef(0);
  const settingsRefreshQueued = useRef(false);
  const mounted = useRef(false);
  const lastTickAtRef = useRef(Date.now());
  const latestStateRef = useRef(state);
  latestStateRef.current = state;

  const refresh = useCallback(async () => {
    const requestSequence = ++refreshSequence.current;
    const settingsVersionAtStart = settingsWriteVersion.current;
    setPermissionsLoading(controller.native);
    setStateLoading(controller.native);
    try {
      let settingsPromise: Promise<ClockSettings>;
      if (settingsWritePending.current) {
        settingsRefreshQueued.current = true;
        settingsPromise = Promise.resolve(controller.getSettings());
      } else {
        settingsPromise = controller.refreshSettings();
      }
      const [nextState, nextPermissions, nextSettings] = await Promise.all([
        controller.getState(),
        controller.getPermissionStatus(),
        settingsPromise,
      ]);
      if (requestSequence !== refreshSequence.current) return;
      setState(nextState);
      lastTickAtRef.current = Date.now();
      setPermissions((current) => (
        current.overlay === nextPermissions.overlay
        && current.notifications === nextPermissions.notifications
        && current.exactAlarm === nextPermissions.exactAlarm
          ? current
          : nextPermissions
      ));
      if (settingsVersionAtStart === settingsWriteVersion.current && !settingsWritePending.current) {
        setSettings((current) => (areSettingsEqual(current, nextSettings) ? current : nextSettings));
      }
    } catch {
      if (requestSequence === refreshSequence.current) {
        toast.error(FLOATING_CLOCK_STRINGS.refreshError);
      }
    } finally {
      if (requestSequence === refreshSequence.current) {
        setPermissionsLoading(false);
        setStateLoading(false);
      }
    }
  }, [controller]);

  useEffect(() => {
    let active = true;
    mounted.current = true;
    void refresh();
    const update = (next: ClockState) => {
      if (!active) return;
      lastTickAtRef.current = Date.now();
      setState(next);
      if (controller.native) {
        if (settingsWritePending.current) {
          settingsRefreshQueued.current = true;
          return;
        }
        const settingsVersionAtStart = settingsWriteVersion.current;
        void controller.refreshSettings().then((nextSettings) => {
          if (active && !settingsWritePending.current && settingsVersionAtStart === settingsWriteVersion.current) {
            setSettings((current) => (areSettingsEqual(current, nextSettings) ? current : nextSettings));
          }
        }).catch(() => {
          if (active) toast.error(FLOATING_CLOCK_STRINGS.refreshError);
        });
      }
    };
    const handleVisibilityChange = () => {
      if (!active || document.visibilityState !== 'visible') return;
      lastTickAtRef.current = Date.now();
      void refresh();
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);
    const listeners = Promise.all([
      controller.addListener('stateChanged', update),
      controller.addListener('overlayVisibilityChanged', update),
      controller.addListener('permissionsChanged', () => { if (active) void refresh(); }),
      App.addListener('resume', () => { if (active) void refresh(); }),
    ]).catch(() => []);
    const tick = window.setInterval(() => {
      if (document.visibilityState === 'hidden') return;
      const now = Date.now();
      const deltaMs = Math.max(0, Math.min(10_000, now - lastTickAtRef.current));
      if (!controller.native) {
        lastTickAtRef.current = now;
        void controller.getState().then(update).catch(() => undefined);
      } else if (active) {
        const snapshot = latestStateRef.current;
        const needsTick = snapshot.mode === 'clock'
          || (snapshot.mode === 'timer' && snapshot.timer.running)
          || (snapshot.mode === 'countdown' && snapshot.countdown.running);
        if (!needsTick) return;
        lastTickAtRef.current = now;
        setState((current) => ({ ...current, nowMs: current.nowMs + deltaMs }));
      }
    }, 1000);
    return () => {
      active = false;
      mounted.current = false;
      refreshSequence.current += 1;
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.clearInterval(tick);
      void listeners.then((handles) => handles.forEach((handle) => { void handle.remove(); }));
    };
  }, [controller, refresh]);

  const command = useCallback(async (action: ClockCommand) => {
    try {
      const nextState = await controller.command(action);
      if (mounted.current) setState(nextState);
    } catch {
      if (mounted.current) toast.error(FLOATING_CLOCK_STRINGS.commandError);
    }
  }, [controller]);
  const saveSettings = useCallback(async (next: ClockSettings) => {
    const writeVersion = ++settingsWriteVersion.current;
    settingsWritePending.current = true;
    setSettings(next);
    try {
      await controller.saveSettings(next);
      if (writeVersion === settingsWriteVersion.current) {
        settingsWritePending.current = false;
        if (settingsRefreshQueued.current) {
          settingsRefreshQueued.current = false;
          void controller.refreshSettings().then((actual) => {
            if (mounted.current && writeVersion === settingsWriteVersion.current) {
              setSettings((current) => (areSettingsEqual(current, actual) ? current : actual));
            }
          }).catch(() => {
            if (mounted.current) toast.error(FLOATING_CLOCK_STRINGS.refreshError);
          });
        } else if (mounted.current) {
          const saved = controller.getSettings();
          setSettings((current) => (areSettingsEqual(current, saved) ? current : saved));
        }
      }
    } catch {
      if (writeVersion === settingsWriteVersion.current) {
        settingsWritePending.current = false;
        if (settingsRefreshQueued.current) {
          settingsRefreshQueued.current = false;
          void controller.refreshSettings().then((actual) => {
            if (mounted.current && writeVersion === settingsWriteVersion.current) setSettings(actual);
          }).catch(() => {
            if (mounted.current) setSettings(controller.getSettings());
          });
        } else if (mounted.current) setSettings(controller.getSettings());
        if (mounted.current) toast.error(FLOATING_CLOCK_STRINGS.settingsSaveError);
      }
    }
  }, [controller]);

  return { state, permissions, permissionsLoading, stateLoading, settings, native: controller.native, refresh, command, saveSettings, controller };
}
