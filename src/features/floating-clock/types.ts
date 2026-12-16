export type ClockMode = 'clock' | 'timer' | 'countdown';

export interface TimerLap {
  number: number;
  splitMs: number;
  totalMs: number;
}

export interface TimerState {
  running: boolean;
  stopped: boolean;
  startedAtMs: number | null;
  accumulatedMs: number;
  laps: TimerLap[];
}

export interface CountdownState {
  running: boolean;
  stopped?: boolean;
  endsAtMs: number | null;
  remainingMs: number;
  finished: boolean;
}

export interface ClockSettings {
  sizePct: number;
  compactDigitSizePct: number;
  compactLogoSizePct: number;
  compactLogoVisible: boolean;
  compactLogoOffsetXDp: number;
  compactLogoOffsetYDp: number;
  compactButtonSizePct: number;
  compactButtonOffsetXDp: number;
  compactButtonOffsetYDp: number;
  compactDigitOffsetXDp: number;
  compactDigitOffsetYDp: number;
  expandedDigitOffsetXDp: number;
  expandedDigitOffsetYDp: number;
  compactWidthDp: number;
  compactHeightDp: number;
  cornerRadiusDp: number;
  opacityPct: number;
  theme: 'auto' | 'dark' | 'light' | 'accent';
  showSeconds: boolean;
  use24h: boolean;
  showDate: boolean;
  lockPosition: boolean;
  snapToEdge: boolean;
  alertSound: boolean;
  alertVibrate: boolean;
  ringSeconds: number;
  lastCountdownMs: number;
  presetsMs: number[];
}

export interface ClockState {
  mode: ClockMode;
  timer: TimerState;
  countdown: CountdownState;
  nowMs: number;
  overlayVisible: boolean;
}

export interface FloatingClockPermissions {
  overlay: boolean;
  notifications: boolean;
  exactAlarm: boolean;
}

export type ClockCommand =
  | { type: 'setMode'; mode: ClockMode }
  | { type: 'timer'; action: 'start' | 'pause' | 'stop' | 'reset' | 'lap' }
  | { type: 'countdown'; action: 'start' | 'pause' | 'stop' | 'reset' | 'add'; durationMs?: number; addMs?: number };

export const normalizeDigitOffsetDp = (value: unknown, minimum = -24, maximum = 24): number => {
  const numeric = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(numeric) ? Math.max(minimum, Math.min(maximum, Math.round(numeric))) : 0;
};

export const DEFAULT_CLOCK_SETTINGS: ClockSettings = {
  sizePct: 100,
  compactDigitSizePct: 100,
  compactLogoSizePct: 100,
  compactLogoVisible: true,
  compactLogoOffsetXDp: 0,
  compactLogoOffsetYDp: 0,
  compactButtonSizePct: 100,
  compactButtonOffsetXDp: 0,
  compactButtonOffsetYDp: 0,
  compactDigitOffsetXDp: 0,
  compactDigitOffsetYDp: 0,
  expandedDigitOffsetXDp: 0,
  expandedDigitOffsetYDp: 0,
  compactWidthDp: 144,
  compactHeightDp: 40,
  cornerRadiusDp: 32,
  opacityPct: 100,
  theme: 'auto',
  showSeconds: true,
  use24h: false,
  showDate: false,
  lockPosition: false,
  snapToEdge: true,
  alertSound: true,
  alertVibrate: true,
  ringSeconds: 20,
  lastCountdownMs: 0,
  presetsMs: [],
};

export const DEFAULT_CLOCK_STATE = (nowMs = Date.now()): ClockState => ({
  mode: 'clock',
  timer: { running: false, stopped: false, startedAtMs: null, accumulatedMs: 0, laps: [] },
  countdown: { running: false, stopped: false, endsAtMs: null, remainingMs: 0, finished: false },
  nowMs,
  overlayVisible: false,
});
