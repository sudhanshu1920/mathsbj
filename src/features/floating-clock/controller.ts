import { Capacitor, registerPlugin } from '@capacitor/core';
import type { PluginListenerHandle } from '@capacitor/core';
import { App } from '@capacitor/app';
import { FLOATING_CLOCK_STRINGS } from './strings';
import { applyClockCommand, normalizeClockState } from './clockEngine';
import {
  DEFAULT_CLOCK_SETTINGS,
  normalizeDigitOffsetDp,
  DEFAULT_CLOCK_STATE,
  type ClockCommand,
  type ClockSettings,
  type ClockState,
  type FloatingClockPermissions,
} from './types';

export const FLOATING_CLOCK_PREFS_KEY = 'math-master.floating-clock.v1';

type FloatingClockEvent = 'stateChanged' | 'countdownFinished' | 'overlayVisibilityChanged' | 'permissionsChanged';
type FloatingClockEventListener = (state: ClockState) => void;

interface NativeFloatingClockPlugin {
  getPermissionStatus(): Promise<FloatingClockPermissions>;
  getSettings(): Promise<ClockSettings>;
  requestOverlayPermission(): Promise<void>;
  requestNotificationPermission(): Promise<{ granted: boolean }>;
  requestExactAlarmPermission(): Promise<void>;
  show(): Promise<ClockState>;
  hide(): Promise<ClockState>;
  stopAll(): Promise<ClockState>;
  getState(): Promise<ClockState>;
  command(options: ClockCommand): Promise<ClockState>;
  updateSettings(settings: Partial<ClockSettings>): Promise<void>;
  addListener(eventName: FloatingClockEvent, listener: FloatingClockEventListener): Promise<PluginListenerHandle>;
}

const NativeFloatingClock = registerPlugin<NativeFloatingClockPlugin>('FloatingClock');

export interface FloatingClockController {
  readonly native: boolean;
  getState(): Promise<ClockState>;
  getSettings(): ClockSettings;
  refreshSettings(): Promise<ClockSettings>;
  saveSettings(settings: ClockSettings): Promise<void>;
  getPermissionStatus(): Promise<FloatingClockPermissions>;
  requestOverlayPermission(): Promise<void>;
  requestNotificationPermission(): Promise<boolean>;
  requestExactAlarmPermission(): Promise<void>;
  show(): Promise<ClockState>;
  hide(): Promise<ClockState>;
  stopAll(): Promise<ClockState>;
  command(command: ClockCommand): Promise<ClockState>;
  addListener(event: FloatingClockEvent, listener: FloatingClockEventListener): Promise<PluginListenerHandle | { remove: () => void }>;
}

const boundedInteger = (value: unknown, fallback: number, minimum: number, maximum: number): number => {
  const numeric = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(numeric)
    ? Math.max(minimum, Math.min(maximum, Math.round(numeric)))
    : fallback;
};

const VALID_THEMES = new Set<ClockSettings['theme']>(['auto', 'dark', 'light', 'accent']);
const clampSettings = (settings: Partial<ClockSettings>): ClockSettings => ({
  ...DEFAULT_CLOCK_SETTINGS,
  ...settings,
  theme: settings.theme && VALID_THEMES.has(settings.theme) ? settings.theme : 'auto',
  showSeconds: typeof settings.showSeconds === 'boolean' ? settings.showSeconds : DEFAULT_CLOCK_SETTINGS.showSeconds,
  use24h: typeof settings.use24h === 'boolean' ? settings.use24h : DEFAULT_CLOCK_SETTINGS.use24h,
  showDate: typeof settings.showDate === 'boolean' ? settings.showDate : DEFAULT_CLOCK_SETTINGS.showDate,
  lockPosition: typeof settings.lockPosition === 'boolean' ? settings.lockPosition : DEFAULT_CLOCK_SETTINGS.lockPosition,
  snapToEdge: typeof settings.snapToEdge === 'boolean' ? settings.snapToEdge : DEFAULT_CLOCK_SETTINGS.snapToEdge,
  alertSound: typeof settings.alertSound === 'boolean' ? settings.alertSound : DEFAULT_CLOCK_SETTINGS.alertSound,
  alertVibrate: typeof settings.alertVibrate === 'boolean' ? settings.alertVibrate : DEFAULT_CLOCK_SETTINGS.alertVibrate,
  sizePct: boundedInteger(settings.sizePct, 100, 50, 220),
  compactDigitSizePct: boundedInteger(settings.compactDigitSizePct, 100, 40, 350),
  compactLogoSizePct: boundedInteger(settings.compactLogoSizePct, 100, 60, 180),
  compactLogoVisible: typeof settings.compactLogoVisible === 'boolean' ? settings.compactLogoVisible : true,
  compactLogoOffsetXDp: boundedInteger(settings.compactLogoOffsetXDp, 0, -48, 48),
  compactLogoOffsetYDp: boundedInteger(settings.compactLogoOffsetYDp, 0, -24, 24),
  compactButtonSizePct: boundedInteger(settings.compactButtonSizePct, 100, 60, 180),
  compactButtonOffsetXDp: boundedInteger(settings.compactButtonOffsetXDp, 0, -120, 120),
  compactButtonOffsetYDp: boundedInteger(settings.compactButtonOffsetYDp, 0, -60, 60),
  compactDigitOffsetXDp: normalizeDigitOffsetDp(settings.compactDigitOffsetXDp, -120, 120),
  compactDigitOffsetYDp: normalizeDigitOffsetDp(settings.compactDigitOffsetYDp, -60, 60),
  expandedDigitOffsetXDp: normalizeDigitOffsetDp(settings.expandedDigitOffsetXDp, -120, 120),
  expandedDigitOffsetYDp: normalizeDigitOffsetDp(settings.expandedDigitOffsetYDp, -60, 60),
  compactWidthDp: boundedInteger(settings.compactWidthDp, 144, 80, 420),
  compactHeightDp: boundedInteger(settings.compactHeightDp, 40, 24, 160),
  cornerRadiusDp: boundedInteger(settings.cornerRadiusDp, 32, 0, 80),
  opacityPct: boundedInteger(settings.opacityPct, 100, 30, 100),
  ringSeconds: boundedInteger(settings.ringSeconds, 20, 5, 120),
  lastCountdownMs: Number.isFinite(Number(settings.lastCountdownMs))
    ? Math.max(0, Math.floor(Number(settings.lastCountdownMs))) : 0,
  presetsMs: Array.isArray(settings.presetsMs)
    ? settings.presetsMs.filter((value) => Number.isFinite(value) && value > 0).slice(0, 6)
    : [],
});

function readSaved(): { state: ClockState; settings: ClockSettings } {
  try {
    const raw = localStorage.getItem(FLOATING_CLOCK_PREFS_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : null;
    if (!parsed || typeof parsed !== 'object') {
      return { state: DEFAULT_CLOCK_STATE(), settings: { ...DEFAULT_CLOCK_SETTINGS } };
    }
    const record = parsed as { state?: unknown; settings?: Partial<ClockSettings> };
    return {
      state: normalizeClockState(record.state),
      settings: clampSettings({ ...DEFAULT_CLOCK_SETTINGS, ...record.settings }),
    };
  } catch {
    return { state: DEFAULT_CLOCK_STATE(), settings: { ...DEFAULT_CLOCK_SETTINGS } };
  }
}

class WebFloatingClockController implements FloatingClockController {
  readonly native = false;
  private readonly listeners = new Map<FloatingClockEvent, Set<FloatingClockEventListener>>();
  private state = readSaved().state;
  private settings = readSaved().settings;
  private audioContext: AudioContext | null = null;
  private persistTimer: ReturnType<typeof setTimeout> | null = null;

  constructor() {
    window.addEventListener('storage', (event) => {
      if (event.key === FLOATING_CLOCK_PREFS_KEY) {
        const saved = readSaved();
        this.state = saved.state;
        this.settings = saved.settings;
        this.emit('stateChanged');
      }
    });
    document.addEventListener('visibilitychange', () => {
      this.state = normalizeClockState(this.state, Date.now());
      this.checkCountdown();
      this.persist();
      this.emit('stateChanged');
    });
  }

  async getState(): Promise<ClockState> {
    this.state = normalizeClockState(this.state, Date.now());
    if (this.checkCountdown()) this.persist();
    return { ...this.state, timer: { ...this.state.timer, laps: [...this.state.timer.laps] }, countdown: { ...this.state.countdown } };
  }

  getSettings(): ClockSettings { return { ...this.settings, presetsMs: [...this.settings.presetsMs] }; }
  async refreshSettings(): Promise<ClockSettings> { return this.getSettings(); }

  async saveSettings(settings: ClockSettings): Promise<void> {
    this.settings = clampSettings(settings);
    this.schedulePersist();
    this.emit('stateChanged');
  }

  async getPermissionStatus(): Promise<FloatingClockPermissions> {
    return { overlay: false, notifications: 'Notification' in window && Notification.permission === 'granted', exactAlarm: false };
  }

  async requestOverlayPermission(): Promise<void> { /* Web fallback cannot request Android permissions. */ }
  async requestNotificationPermission(): Promise<boolean> {
    if (!('Notification' in window)) return false;
    return (await Notification.requestPermission()) === 'granted';
  }
  async requestExactAlarmPermission(): Promise<void> { /* Web fallback cannot request Android permissions. */ }

  async show(): Promise<ClockState> {
    this.state.overlayVisible = true;
    this.persist();
    this.emit('overlayVisibilityChanged');
    this.emit('stateChanged');
    return this.getState();
  }
  async hide(): Promise<ClockState> {
    this.state.overlayVisible = false;
    this.persist();
    this.emit('overlayVisibilityChanged');
    this.emit('stateChanged');
    return this.getState();
  }
  async stopAll(): Promise<ClockState> {
    this.state.timer = { running: false, stopped: false, startedAtMs: null, accumulatedMs: 0, laps: [] };
    this.state.countdown = { running: false, endsAtMs: null, remainingMs: 0, finished: false };
    this.state.overlayVisible = false;
    this.persist();
    this.emit('stateChanged');
    return this.getState();
  }
  async command(command: ClockCommand): Promise<ClockState> {
    if (command.type === 'countdown' && command.action === 'start') {
      try {
        this.audioContext ??= new AudioContext();
        void this.audioContext.resume().catch(() => undefined);
      } catch {
        // Audio remains an optional fallback when the browser blocks it.
      }
    }
    const now = Date.now();
    if (command.type === 'countdown' && command.action === 'start' && command.durationMs && command.durationMs > 0) {
      this.state.countdown.remainingMs = Math.floor(command.durationMs);
      this.state.countdown.finished = false;
      this.state.countdown.stopped = false;
    }
    this.state = applyClockCommand(this.state, command, now);
    if (command.type === 'countdown' && command.action === 'start' && this.state.countdown.running) {
      this.settings.lastCountdownMs = this.state.countdown.remainingMs;
    }
    if (command.type === 'countdown' && command.action === 'reset' && this.settings.lastCountdownMs > 0) {
      this.state.countdown.remainingMs = this.settings.lastCountdownMs;
    }
    if (command.type === 'countdown' && command.action === 'add') {
      this.settings.lastCountdownMs = this.state.countdown.running && this.state.countdown.endsAtMs !== null
        ? Math.max(0, this.state.countdown.endsAtMs - now)
        : this.state.countdown.remainingMs;
    }
    this.checkCountdown();
    this.persist();
    this.emit('stateChanged');
    return this.getState();
  }

  async addListener(event: FloatingClockEvent, listener: FloatingClockEventListener): Promise<{ remove: () => void }> {
    const eventListeners = this.listeners.get(event) ?? new Set();
    eventListeners.add(listener);
    this.listeners.set(event, eventListeners);
    return { remove: () => eventListeners.delete(listener) };
  }

  private checkCountdown(): boolean {
    if (this.state.countdown.running && this.state.countdown.endsAtMs !== null
      && this.state.countdown.endsAtMs <= Date.now()) {
      this.state.countdown.running = false;
      this.state.countdown.endsAtMs = null;
      this.state.countdown.remainingMs = 0;
      this.state.countdown.finished = true;
      this.state.countdown.stopped = true;
      this.emit('countdownFinished');
      if (this.settings.alertSound) this.beep();
      if (this.settings.alertVibrate) navigator.vibrate?.([0, 250, 140, 250]);
      if ('Notification' in window && Notification.permission === 'granted') {
        new Notification(FLOATING_CLOCK_STRINGS.countdownComplete, { body: FLOATING_CLOCK_STRINGS.clockRunningNotification });
      }
      return true;
    }
    return false;
  }

  private beep() {
    try {
      this.audioContext ??= new AudioContext();
      const oscillator = this.audioContext.createOscillator();
      const gain = this.audioContext.createGain();
      oscillator.type = 'sine';
      oscillator.frequency.value = 880;
      oscillator.connect(gain);
      gain.connect(this.audioContext.destination);
      gain.gain.setValueAtTime(0.16, this.audioContext.currentTime);
      oscillator.start();
      oscillator.stop(this.audioContext.currentTime + 0.35);
    } catch {
      // Audio may be unavailable until the browser has received a user gesture.
    }
  }

  private persist() {
    try {
      localStorage.setItem(FLOATING_CLOCK_PREFS_KEY, JSON.stringify({
        state: this.state,
        settings: this.settings,
      }));
    } catch {
      // The in-memory clock remains usable if browser storage is blocked.
    }
  }

  private schedulePersist() {
    if (this.persistTimer !== null) clearTimeout(this.persistTimer);
    this.persistTimer = setTimeout(() => {
      this.persistTimer = null;
      this.persist();
    }, 400);
  }

  private emit(event: FloatingClockEvent) {
    const snapshot = { ...this.state };
    this.listeners.get(event)?.forEach((listener) => listener(snapshot));
  }
}

class NativeFloatingClockController implements FloatingClockController {
  readonly native = true;
  private settings = clampSettings(readSaved().settings);
  private settingsRevision = 0;
  private settingsReadSequence = 0;
  private persistTimer: ReturnType<typeof setTimeout> | null = null;

  constructor() {
    const flush = () => this.flushLocalSettings();
    window.addEventListener('pagehide', flush);
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') flush();
    });
  }

  async getState(): Promise<ClockState> { return NativeFloatingClock.getState(); }
  getSettings(): ClockSettings { return { ...this.settings, presetsMs: [...this.settings.presetsMs] }; }

  async refreshSettings(): Promise<ClockSettings> {
    const readSequence = ++this.settingsReadSequence;
    const revisionAtStart = this.settingsRevision;
    const refreshed = clampSettings(await NativeFloatingClock.getSettings());
    if (readSequence !== this.settingsReadSequence || revisionAtStart !== this.settingsRevision) {
      return this.getSettings();
    }
    this.settings = refreshed;
    return this.getSettings();
  }

  async saveSettings(settings: ClockSettings): Promise<void> {
    const previousSettings = this.settings;
    const nextSettings = clampSettings(settings);
    const patch: Partial<ClockSettings> = {};
    for (const key of Object.keys(nextSettings) as (keyof ClockSettings)[]) {
      if (JSON.stringify(previousSettings[key]) !== JSON.stringify(nextSettings[key])) {
        Object.assign(patch, { [key]: nextSettings[key] });
      }
    }

    this.settingsRevision += 1;
    this.settingsReadSequence += 1;
    this.settings = nextSettings;
    this.scheduleLocalPersistence();

    // Send each frame's minimal delta immediately. Native service coalesces the
    // deltas at the next Choreographer frame; never serialize writes behind a
    // promise queue or issue a read-back for every slider sample.
    if (Object.keys(patch).length > 0) {
      const revision = this.settingsRevision;
      try {
        await NativeFloatingClock.updateSettings(patch);
      } catch (error) {
        if (this.settingsRevision === revision) {
          this.settings = previousSettings;
          this.scheduleLocalPersistence();
        }
        throw error;
      }
    }
  }

  private scheduleLocalPersistence() {
    if (this.persistTimer !== null) clearTimeout(this.persistTimer);
    this.persistTimer = setTimeout(() => this.flushLocalSettings(), 400);
  }

  private flushLocalSettings() {
    if (this.persistTimer !== null) {
      clearTimeout(this.persistTimer);
      this.persistTimer = null;
    }
    try {
      localStorage.setItem(FLOATING_CLOCK_PREFS_KEY, JSON.stringify({ settings: this.settings }));
    } catch {
      // Native preferences remain authoritative if WebView storage is unavailable.
    }
  }

  getPermissionStatus(): Promise<FloatingClockPermissions> { return NativeFloatingClock.getPermissionStatus(); }
  requestOverlayPermission(): Promise<void> { return NativeFloatingClock.requestOverlayPermission(); }
  async requestNotificationPermission(): Promise<boolean> {
    return (await NativeFloatingClock.requestNotificationPermission()).granted;
  }
  requestExactAlarmPermission(): Promise<void> { return NativeFloatingClock.requestExactAlarmPermission(); }
  show(): Promise<ClockState> { return NativeFloatingClock.show(); }
  hide(): Promise<ClockState> { return NativeFloatingClock.hide(); }
  stopAll(): Promise<ClockState> { return NativeFloatingClock.stopAll(); }
  command(command: ClockCommand): Promise<ClockState> { return NativeFloatingClock.command(command); }
  addListener(event: FloatingClockEvent, listener: FloatingClockEventListener) {
    return NativeFloatingClock.addListener(event, listener);
  }
}

let controller: FloatingClockController | null = null;
export function getFloatingClockController(): FloatingClockController {
  if (controller) return controller;
  controller = Capacitor.isNativePlatform()
    ? new NativeFloatingClockController()
    : new WebFloatingClockController();
  return controller;
}

export async function syncFloatingClockOnResume(): Promise<void> {
  const clock = getFloatingClockController();
  await clock.getState();
}

void App.addListener('resume', () => { void syncFloatingClockOnResume().catch(() => undefined); }).catch(() => undefined);
