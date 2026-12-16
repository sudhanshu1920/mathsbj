import { describe, expect, it } from 'vitest';
import { applyClockCommand, elapsedTimerMs, formatDuration, normalizeClockState, remainingCountdownMs } from './clockEngine';
import { DEFAULT_CLOCK_STATE, normalizeDigitOffsetDp } from './types';

describe('Floating Clock engine', () => {
  it('clamps persisted digit offsets to safe integer dp bounds', () => {
    expect(normalizeDigitOffsetDp(-100)).toBe(-24);
    expect(normalizeDigitOffsetDp(100)).toBe(24);
    expect(normalizeDigitOffsetDp(7.6)).toBe(8);
    expect(normalizeDigitOffsetDp('not-a-number')).toBe(0);
    expect(normalizeDigitOffsetDp(null)).toBe(0);
    expect(normalizeDigitOffsetDp(-200, -120, 120)).toBe(-120);
    expect(normalizeDigitOffsetDp(200, -120, 120)).toBe(120);
    expect(normalizeDigitOffsetDp(-100, -60, 60)).toBe(-60);
    expect(normalizeDigitOffsetDp(100, -60, 60)).toBe(60);
  });

  it('keeps elapsed time timestamp-based across pause and resume', () => {
    let state = DEFAULT_CLOCK_STATE(1000);
    state = applyClockCommand(state, { type: 'timer', action: 'start' }, 1000);
    expect(elapsedTimerMs(state.timer, 6500)).toBe(5500);
    state = applyClockCommand(state, { type: 'timer', action: 'pause' }, 6500);
    state = applyClockCommand(state, { type: 'timer', action: 'start' }, 9000);
    expect(elapsedTimerMs(state.timer, 12_000)).toBe(8500);
  });

  it('stops a running stopwatch without discarding elapsed time', () => {
    let state = DEFAULT_CLOCK_STATE(1000);
    state = applyClockCommand(state, { type: 'timer', action: 'start' }, 1000);
    state = applyClockCommand(state, { type: 'timer', action: 'stop' }, 6500);
    expect(state.timer.running).toBe(false);
    expect(state.timer.stopped).toBe(true);
    expect(state.timer.startedAtMs).toBeNull();
    expect(elapsedTimerMs(state.timer, 9000)).toBe(5500);
    state = applyClockCommand(state, { type: 'timer', action: 'start' }, 9000);
    expect(state.timer.stopped).toBe(false);
    expect(elapsedTimerMs(state.timer, 10_000)).toBe(1000);
  });

  it('resets a stopwatch to zero and leaves it stopped', () => {
    let state = DEFAULT_CLOCK_STATE(1000);
    state = applyClockCommand(state, { type: 'timer', action: 'start' }, 1000);
    state = applyClockCommand(state, { type: 'timer', action: 'reset' }, 6500);
    expect(state.timer.running).toBe(false);
    expect(state.timer.accumulatedMs).toBe(0);
    expect(elapsedTimerMs(state.timer, 9000)).toBe(0);
  });

  it('stops a countdown while preserving its remaining duration', () => {
    let state = DEFAULT_CLOCK_STATE(1000);
    state.countdown.remainingMs = 10_000;
    state = applyClockCommand(state, { type: 'countdown', action: 'start' }, 1000);
    state = applyClockCommand(state, { type: 'countdown', action: 'stop' }, 4000);
    expect(state.countdown.running).toBe(false);
    expect(state.countdown.endsAtMs).toBeNull();
    expect(remainingCountdownMs(state.countdown, 9000)).toBe(7000);
  });

  it('records capped laps with split and total times', () => {
    let state = DEFAULT_CLOCK_STATE(0);
    state = applyClockCommand(state, { type: 'timer', action: 'start' }, 0);
    state = applyClockCommand(state, { type: 'timer', action: 'lap' }, 3000);
    state = applyClockCommand(state, { type: 'timer', action: 'lap' }, 8000);
    expect(state.timer.laps).toEqual([
      { number: 1, splitMs: 3000, totalMs: 3000 },
      { number: 2, splitMs: 5000, totalMs: 8000 },
    ]);
    for (let lap = 3; lap <= 100; lap++) {
      state = applyClockCommand(state, { type: 'timer', action: 'lap' }, lap * 1000);
    }
    expect(state.timer.laps).toHaveLength(99);
    expect(state.timer.laps.at(-1)?.number).toBe(99);
  });

  it('keeps countdown duration when switching modes and adjusts live remaining by timestamp', () => {
    let state = DEFAULT_CLOCK_STATE(500);
    state.countdown.remainingMs = 10_000;
    state = applyClockCommand(state, { type: 'countdown', action: 'start' }, 500);
    state = applyClockCommand(state, { type: 'setMode', mode: 'timer' }, 2000);
    expect(remainingCountdownMs(state.countdown, 3000)).toBe(7500);
  });

  it('normalizes corrupt saved state and formats long durations consistently', () => {
    expect(normalizeClockState({ timer: { running: true, accumulatedMs: -4 } }, 123).timer.accumulatedMs).toBe(0);
    expect(formatDuration(3_661_000)).toBe('01:01:01');
  });
});
