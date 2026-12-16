import {
  DEFAULT_CLOCK_STATE,
  type ClockCommand,
  type ClockMode,
  type ClockState,
} from './types';

export function elapsedTimerMs(timer: ClockState['timer'], nowMs: number): number {
  return Math.max(0, timer.accumulatedMs + (timer.running && timer.startedAtMs !== null
    ? nowMs - timer.startedAtMs
    : 0));
}

export function remainingCountdownMs(countdown: ClockState['countdown'], nowMs: number): number {
  return Math.max(0, countdown.running && countdown.endsAtMs !== null
    ? countdown.endsAtMs - nowMs
    : countdown.remainingMs);
}

export function applyClockCommand(state: ClockState, command: ClockCommand, nowMs: number): ClockState {
  const next: ClockState = {
    ...state,
    timer: { ...state.timer, laps: [...state.timer.laps] },
    countdown: { ...state.countdown },
    nowMs,
  };

  if (command.type === 'setMode') {
    next.mode = command.mode;
    return next;
  }

  if (command.type === 'timer') {
    const timer = next.timer;
    if (command.action === 'start' && !timer.running) {
      if (timer.stopped) {
        timer.accumulatedMs = 0;
        timer.laps = [];
      }
      timer.running = true;
      timer.stopped = false;
      timer.startedAtMs = nowMs;
    } else if (command.action === 'pause' && timer.running) {
      timer.accumulatedMs = elapsedTimerMs(timer, nowMs);
      timer.startedAtMs = null;
      timer.running = false;
      timer.stopped = false;
    } else if (command.action === 'stop') {
      if (timer.running) timer.accumulatedMs = elapsedTimerMs(timer, nowMs);
      timer.startedAtMs = null;
      timer.running = false;
      timer.stopped = true;
    } else if (command.action === 'reset') {
      timer.running = false;
      timer.stopped = false;
      timer.startedAtMs = null;
      timer.accumulatedMs = 0;
      timer.laps = [];
    } else if (command.action === 'lap' && timer.running && timer.laps.length < 99) {
      const totalMs = elapsedTimerMs(timer, nowMs);
      const previousTotal = timer.laps.at(-1)?.totalMs ?? 0;
      timer.laps.push({ number: timer.laps.length + 1, splitMs: totalMs - previousTotal, totalMs });
    }
    return next;
  }

  const countdown = next.countdown;
  if (command.action === 'start' && !countdown.running && countdown.remainingMs > 0) {
    countdown.running = true;
    countdown.stopped = false;
    countdown.finished = false;
    countdown.endsAtMs = nowMs + countdown.remainingMs;
  } else if (command.action === 'pause' && countdown.running) {
    countdown.remainingMs = remainingCountdownMs(countdown, nowMs);
    countdown.running = false;
    countdown.stopped = false;
    countdown.endsAtMs = null;
  } else if (command.action === 'stop') {
    if (countdown.running) countdown.remainingMs = remainingCountdownMs(countdown, nowMs);
    countdown.running = false;
    countdown.stopped = true;
    countdown.endsAtMs = null;
    countdown.finished = false;
  } else if (command.action === 'reset') {
    countdown.running = false;
    countdown.stopped = false;
    countdown.endsAtMs = null;
    countdown.finished = false;
  } else if (command.action === 'add' && Number.isFinite(command.addMs) && (command.addMs ?? 0) > 0) {
    const addMs = Math.floor(command.addMs ?? 0);
    if (countdown.running && countdown.endsAtMs !== null) {
      countdown.endsAtMs = Math.max(nowMs, countdown.endsAtMs) + addMs;
    } else countdown.remainingMs += addMs;
    countdown.finished = false;
  }
  return next;
}

export function normalizeClockState(value: unknown, nowMs = Date.now()): ClockState {
  if (!value || typeof value !== 'object') return DEFAULT_CLOCK_STATE(nowMs);
  const input = value as Partial<ClockState>;
  const timer = input.timer;
  const countdown = input.countdown;
  const mode: ClockMode = input.mode === 'timer' || input.mode === 'countdown' ? input.mode : 'clock';
  const laps = Array.isArray(timer?.laps)
    ? timer.laps.filter((lap) => Number.isInteger(lap.number) && lap.number > 0
      && Number.isFinite(lap.splitMs) && Number.isFinite(lap.totalMs)).slice(0, 99)
    : [];
  return {
    mode,
    timer: {
      running: timer?.running === true,
      stopped: timer?.stopped === true,
      startedAtMs: Number.isFinite(timer?.startedAtMs) ? timer.startedAtMs ?? null : null,
      accumulatedMs: Math.max(0, Number.isFinite(timer?.accumulatedMs) ? timer.accumulatedMs ?? 0 : 0),
      laps,
    },
    countdown: {
      running: countdown?.running === true,
      stopped: countdown?.stopped === true,
      endsAtMs: Number.isFinite(countdown?.endsAtMs) ? countdown.endsAtMs ?? null : null,
      remainingMs: Math.max(0, Number.isFinite(countdown?.remainingMs) ? countdown.remainingMs ?? 0 : 0),
      finished: countdown?.finished === true,
    },
    nowMs,
    overlayVisible: input.overlayVisible === true,
  };
}

export function formatDuration(ms: number, showCentiseconds = false): string {
  const safeMs = Math.max(0, Math.floor(ms));
  const totalSeconds = Math.floor(safeMs / 1000);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  const padded = (number: number) => String(number).padStart(2, '0');
  const base = hours > 0
    ? `${padded(hours)}:${padded(minutes)}:${padded(seconds)}`
    : `${padded(minutes)}:${padded(seconds)}`;
  return showCentiseconds ? `${base}.${padded(Math.floor((safeMs % 1000) / 10))}` : base;
}

export function formatClockTime(date: Date, use24h: boolean, showSeconds: boolean): string {
  return new Intl.DateTimeFormat(undefined, {
    hour: '2-digit',
    minute: '2-digit',
    second: showSeconds ? '2-digit' : undefined,
    hour12: !use24h,
  }).format(date);
}

export function formatClockDate(date: Date): string {
  return new Intl.DateTimeFormat(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  }).format(date);
}
