import { useCallback, useEffect, useRef, useState } from 'react';
import { App } from '@capacitor/app';
import { toast } from 'sonner';
import { getFloatingClockController } from './controller';
import { FLOATING_CLOCK_STRINGS } from './strings';
import { DEFAULT_CLOCK_STATE, type ClockCommand, type ClockSettings, type ClockState } from './types';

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
      setPermissions(nextPermissions);
      if (settingsVersionAtStart === settingsWriteVersion.current && !settingsWritePending.current) {
        setSettings(nextSettings);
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
      setState(next);
      if (controller.native) {
        if (settingsWritePending.current) {
          settingsRefreshQueued.current = true;
          return;
        }
        const settingsVersionAtStart = settingsWriteVersion.current;
        void controller.refreshSettings().then((nextSettings) => {
          if (active && !settingsWritePending.current && settingsVersionAtStart === settingsWriteVersion.current) {
            setSettings(nextSettings);
          }
        }).catch(() => {
          if (active) toast.error(FLOATING_CLOCK_STRINGS.refreshError);
        });
      }
    };
    const listeners = Promise.all([
      controller.addListener('stateChanged', update),
      controller.addListener('overlayVisibilityChanged', update),
      controller.addListener('permissionsChanged', () => { if (active) void refresh(); }),
      App.addListener('resume', () => { if (active) void refresh(); }),
    ]).catch(() => []);
    const tick = window.setInterval(() => {
      if (!controller.native) void controller.getState().then(update).catch(() => undefined);
      else if (active) setState((current) => ({ ...current, nowMs: current.nowMs + 1000 }));
    }, 1000);
    return () => {
      active = false;
      mounted.current = false;
      refreshSequence.current += 1;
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
            if (mounted.current && writeVersion === settingsWriteVersion.current) setSettings(actual);
          }).catch(() => {
            if (mounted.current) toast.error(FLOATING_CLOCK_STRINGS.refreshError);
          });
        } else if (mounted.current) setSettings(controller.getSettings());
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
