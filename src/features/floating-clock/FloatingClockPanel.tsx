import { useEffect, useMemo, useRef, useState } from 'react';
import { App } from '@capacitor/app';
import { toast } from 'sonner';
import { Clock, Hourglass, LockKeyhole, Pause, Play, RotateCcw, Timer, Vibrate, Volume2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { elapsedTimerMs, formatClockDate, formatClockTime, formatDuration, remainingCountdownMs } from './clockEngine';
import { FLOATING_CLOCK_STRINGS as strings } from './strings';
import { useFloatingClock } from './useFloatingClock';
import { DEFAULT_CLOCK_SETTINGS, type ClockMode, type ClockSettings } from './types';

const FloatingClockPanel = () => {
  const { state, settings, permissions, permissionsLoading, stateLoading, native, controller, command, saveSettings, refresh } = useFloatingClock();
  const [permissionExplainer, setPermissionExplainer] = useState(false);
  const [duration, setDuration] = useState(settings.lastCountdownMs);
  const [hours, setHours] = useState('00');
  const [minutes, setMinutes] = useState('00');
  const [seconds, setSeconds] = useState('00');
  const [helpOpen, setHelpOpen] = useState(false);
  const [sizePreviewPct, setSizePreviewPct] = useState<number | null>(null);
  const pendingOverlayEnable = useRef(false);
  const countdownInputsInitialized = useRef(false);
  const pendingSettingsRef = useRef<ClockSettings | null>(null);
  const pendingSettingsDirtyKeysRef = useRef<Set<keyof ClockSettings>>(new Set());
  const latestSettingsRef = useRef(settings);
  const settingsFrameRef = useRef<number | null>(null);
  const saveSettingsRef = useRef(saveSettings);
  saveSettingsRef.current = saveSettings;
  const persistSettings = (nextSettings: ClockSettings): Promise<void> => {
    if (settingsFrameRef.current !== null) {
      cancelAnimationFrame(settingsFrameRef.current);
      settingsFrameRef.current = null;
    }
    pendingSettingsRef.current = null;
    pendingSettingsDirtyKeysRef.current.clear();
    latestSettingsRef.current = nextSettings;
    return saveSettingsRef.current(nextSettings);
  };
  const preview = useMemo(() => {
    if (state.mode === 'clock') return formatClockTime(new Date(), settings.use24h, settings.showSeconds);
    if (state.mode === 'timer') return formatDuration(elapsedTimerMs(state.timer, state.nowMs));
    const remainingMs = remainingCountdownMs(state.countdown, state.nowMs);
    return formatDuration(remainingMs > 0 ? remainingMs : duration || settings.lastCountdownMs);
  }, [state, settings.use24h, settings.showSeconds, duration, settings.lastCountdownMs]);

  useEffect(() => {
    if (sizePreviewPct !== null && settings.sizePct === sizePreviewPct) setSizePreviewPct(null);
  }, [settings.sizePct, sizePreviewPct]);

  useEffect(() => {
    const pending = pendingSettingsRef.current;
    if (!pending) {
      latestSettingsRef.current = settings;
      return;
    }
    // Preserve only fields the user has actually changed in the not-yet-flushed
    // animation-frame batch; merge all other values from the latest native state.
    const merged = { ...settings };
    for (const key of pendingSettingsDirtyKeysRef.current) {
      Object.assign(merged, { [key]: pending[key] });
    }
    pendingSettingsRef.current = merged;
    latestSettingsRef.current = merged;
  }, [settings]);

  useEffect(() => {
    return () => {
      if (settingsFrameRef.current !== null) cancelAnimationFrame(settingsFrameRef.current);
      if (pendingSettingsRef.current) void saveSettingsRef.current(pendingSettingsRef.current);
    };
  }, []);

  useEffect(() => {
    if (countdownInputsInitialized.current) return;
    const initialDuration = settings.lastCountdownMs > 0 ? settings.lastCountdownMs : state.countdown.remainingMs;
    setDuration(initialDuration);
    setHours(String(Math.floor(initialDuration / 3_600_000)).padStart(2, '0'));
    setMinutes(String(Math.floor((initialDuration % 3_600_000) / 60_000)).padStart(2, '0'));
    setSeconds(String(Math.floor((initialDuration % 60_000) / 1000)).padStart(2, '0'));
    if (initialDuration > 0) countdownInputsInitialized.current = true;
  }, [settings.lastCountdownMs, state.countdown.remainingMs]);

  useEffect(() => {
    if (!native) return;
    let disposed = false;
    const resume = App.addListener('resume', async () => {
      if (disposed || !pendingOverlayEnable.current) return;
      pendingOverlayEnable.current = false;
      try {
        const status = await controller.getPermissionStatus();
        if (!disposed && status.overlay) {
          await controller.show();
          if (!disposed) await refresh();
        }
      } catch {
        if (!disposed) toast.error(strings.commandError);
      }
    }).catch(() => null);
    return () => {
      disposed = true;
      void resume.then((handle) => handle?.remove());
    };
  }, [native, controller, refresh]);

  const changeSetting = (key: keyof ClockSettings, value: ClockSettings[keyof ClockSettings]) => {
    const nextSettings = { ...(pendingSettingsRef.current ?? latestSettingsRef.current), [key]: value } as ClockSettings;
    pendingSettingsRef.current = nextSettings;
    pendingSettingsDirtyKeysRef.current.add(key);
    latestSettingsRef.current = nextSettings;
    if (settingsFrameRef.current !== null) return;
    settingsFrameRef.current = requestAnimationFrame(() => {
      settingsFrameRef.current = null;
      const pending = pendingSettingsRef.current;
      pendingSettingsRef.current = null;
      if (pending) void persistSettings(pending);
    });
  };
  const commitSetting = (key: keyof ClockSettings, value: ClockSettings[keyof ClockSettings]) => {
    const nextSettings = { ...(pendingSettingsRef.current ?? latestSettingsRef.current), [key]: value } as ClockSettings;
    if (settingsFrameRef.current !== null) {
      cancelAnimationFrame(settingsFrameRef.current);
      settingsFrameRef.current = null;
    }
    pendingSettingsRef.current = null;
    pendingSettingsDirtyKeysRef.current.clear();
    latestSettingsRef.current = nextSettings;
    void persistSettings(nextSettings);
  };
  const flushPendingSettings = () => {
    if (settingsFrameRef.current !== null) {
      cancelAnimationFrame(settingsFrameRef.current);
      settingsFrameRef.current = null;
    }
    const pending = pendingSettingsRef.current;
    pendingSettingsRef.current = null;
    pendingSettingsDirtyKeysRef.current.clear();
    if (pending) void persistSettings(pending);
  };
  const selectMode = (mode: ClockMode) => { void command({ type: 'setMode', mode }); };
  const syncDurationInputs = (ms: number) => {
    countdownInputsInitialized.current = true;
    const safeMs = Math.max(0, Math.floor(ms));
    setDuration(safeMs);
    setHours(String(Math.floor(safeMs / 3_600_000)).padStart(2, '0'));
    setMinutes(String(Math.floor((safeMs % 3_600_000) / 60_000)).padStart(2, '0'));
    setSeconds(String(Math.floor((safeMs % 60_000) / 1000)).padStart(2, '0'));
  };
  const startCountdown = async (ms: number) => {
    if (ms <= 0) return;
    syncDurationInputs(ms);
    await persistSettings({ ...latestSettingsRef.current, lastCountdownMs: ms });
    await command({ type: 'countdown', action: 'start', durationMs: ms });
  };
  const addCountdownTime = (addMs: number) => {
    const nextDuration = Math.max(0, state.countdown.running
      ? remainingCountdownMs(state.countdown, state.nowMs)
      : (duration || state.countdown.remainingMs)) + addMs;
    syncDurationInputs(nextDuration);
    void command({ type: 'countdown', action: 'add', addMs });
  };
  const savePreset = () => {
    const h = Math.max(0, Math.min(99, Math.floor(Number(hours) || 0)));
    const m = Math.max(0, Math.min(59, Math.floor(Number(minutes) || 0)));
    const s = Math.max(0, Math.min(59, Math.floor(Number(seconds) || 0)));
    const ms = (h * 3600 + m * 60 + s) * 1000;
    if (!Number.isFinite(ms) || ms <= 0) return;
    const currentSettings = latestSettingsRef.current;
    const presetsMs = [...currentSettings.presetsMs.filter((value) => value !== ms), ms].slice(-6);
    void persistSettings({ ...currentSettings, lastCountdownMs: ms, presetsMs });
    syncDurationInputs(ms);
  };
  const removePreset = (ms: number) => {
    const currentSettings = latestSettingsRef.current;
    const presetsMs = currentSettings.presetsMs.filter((value) => value !== ms);
    void persistSettings({ ...currentSettings, presetsMs });
  };
  const toggleOverlay = async (enabled: boolean) => {
    try {
      if (!enabled) {
        await controller.hide();
        await refresh();
        return;
      }
      if (native && !permissions.overlay) {
        setPermissionExplainer(true);
        return;
      }
      await controller.show();
      await refresh();
    } catch {
      toast.error(strings.commandError);
    }
  };
  const openOverlayPermission = async () => {
    setPermissionExplainer(false);
    pendingOverlayEnable.current = true;
    try {
      await controller.requestOverlayPermission();
      await refresh();
    } catch {
      pendingOverlayEnable.current = false;
      toast.error(strings.commandError);
    }
  };
  const fixNotification = async () => {
    try {
      await controller.requestNotificationPermission();
      await refresh();
    } catch {
      toast.error(strings.commandError);
    }
  };
  const fixExactAlarm = async () => {
    try {
      await controller.requestExactAlarmPermission();
      await refresh();
    } catch {
      toast.error(strings.commandError);
    }
  };
  const control = async (action: 'start' | 'pause' | 'reset' | 'lap') => {
    if (state.mode === 'timer') await command({ type: 'timer', action });
    else if (state.mode === 'countdown') {
      if (action === 'reset') await command({ type: 'countdown', action: 'reset' });
      else if (action === 'pause') await command({ type: 'countdown', action: 'pause' });
      else if (action === 'start') {
        if (duration > 0 && (state.countdown.remainingMs <= 0 || duration !== state.countdown.remainingMs)) {
          await startCountdown(duration);
        } else {
          await command({ type: 'countdown', action: 'start' });
        }
      }
    }
  };
  const chooseCountdown = (ms: number) => {
    void startCountdown(ms);
  };
  const updateDurationPart = (label: string, value: string) => {
    const maxPart = label === strings.hours ? 99 : 59;
    const sanitized = value === '' ? '' : String(Math.max(0, Math.min(maxPart, Math.floor(Number(value) || 0))));
    if (label === strings.hours) setHours(sanitized);
    else if (label === strings.minutes) setMinutes(sanitized);
    else setSeconds(sanitized);
    const nextHours = Number(label === strings.hours ? sanitized : hours) || 0;
    const nextMinutes = Number(label === strings.minutes ? sanitized : minutes) || 0;
    const nextSeconds = Number(label === strings.seconds ? sanitized : seconds) || 0;
    setDuration(Math.max(0, (nextHours * 3600 + nextMinutes * 60 + nextSeconds) * 1000));
  };

  const permissionsBlock = useMemo(() => (
    <section className="floating-clock-section floating-clock-permissions flex flex-col gap-3 rounded-2xl border border-border/70 bg-card/30 p-4" aria-label={strings.permissionsLabel}>
      <div className="flex min-h-[1.75rem] items-center justify-between gap-3">
        <Label htmlFor="floating-clock-enabled" className="min-w-0 cursor-pointer text-sm font-semibold leading-snug">{strings.showOverApps}</Label>
        {stateLoading ? (
          <span className="shrink-0 rounded-full bg-muted px-2.5 py-1 text-xs text-muted-foreground">Syncing…</span>
        ) : (
          <Switch id="floating-clock-enabled" checked={state.overlayVisible} onCheckedChange={(value) => void toggleOverlay(value)} />
        )}
      </div>
      {native ? (
        permissionsLoading ? (
          <div className="min-h-[6.5rem] space-y-2.5 border-t border-border/60 pt-3">
            <span className="inline-flex items-center rounded-full bg-muted px-2.5 py-1 text-xs text-muted-foreground">Checking Android permissions…</span>
          </div>
        ) : (
          <div className="min-h-[6.5rem] space-y-2.5 border-t border-border/60 pt-3">
            {([
              ['overlay', strings.overlayRequired, true],
              ['notifications', strings.notifications, false],
              ['exactAlarm', strings.exactAlarms, false],
            ] as const).map(([key, label, required]) => (
              <div key={key} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1.5 text-xs">
                <span className="min-w-0 break-words leading-snug">{label}{required ? ` · ${strings.required}` : ` · ${strings.recommended}`}</span>
                <div className="flex min-w-[6.25rem] flex-wrap items-center justify-end gap-2">
                  <span className={`inline-flex min-w-[2.6rem] items-center justify-center rounded-full px-2 py-0.5 text-[11px] font-semibold transition-colors duration-200 ${permissions[key] ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-300' : 'bg-muted text-muted-foreground'}`}>
                    {permissions[key] ? strings.on : strings.off}
                  </span>
                  {!permissions[key] && <Button size="sm" variant="outline" className="h-8 shrink-0 rounded-lg px-2.5 text-xs font-medium" onClick={() => {
                    if (key === 'overlay') void openOverlayPermission();
                    else if (key === 'notifications') void fixNotification();
                    else void fixExactAlarm();
                  }}>{strings.fix}</Button>}
                </div>
              </div>
            ))}
            {(!permissions.notifications || !permissions.exactAlarm) && (
              <div className="space-y-1 rounded-xl border border-border/50 bg-background/40 px-3 py-2 text-[11px] leading-relaxed text-muted-foreground">
                {!permissions.notifications && <p>{strings.notificationHint}</p>}
                {!permissions.exactAlarm && <p>{strings.exactAlarmHint}</p>}
              </div>
            )}
          </div>
        )
      ) : <p className="border-t border-border/60 pt-2 text-xs text-muted-foreground">{strings.overlayFallback}</p>}
    </section>
  // eslint-disable-next-line react-hooks/exhaustive-deps
  ), [native, permissions, permissionsLoading, state.overlayVisible, stateLoading]);

  const modesBlock = stateLoading ? (
    <section className="floating-clock-section floating-clock-modes flex min-h-[12.5rem] items-center justify-center rounded-2xl border border-border/70 bg-card/30 p-4">
      <span className="inline-flex rounded-full bg-muted px-3 py-1.5 text-xs text-muted-foreground">Syncing native clock state…</span>
    </section>
  ) : (
    <Tabs value={state.mode} onValueChange={(value) => selectMode(value as ClockMode)} className="floating-clock-section floating-clock-modes space-y-3 rounded-2xl border border-border/70 bg-card/30 p-4">
      <TabsList className="grid w-full grid-cols-3 rounded-xl bg-muted/60 p-1">
        <TabsTrigger value="clock" className="rounded-lg text-xs font-semibold">{strings.clock}</TabsTrigger>
        <TabsTrigger value="timer" className="rounded-lg text-xs font-semibold">{strings.timer}</TabsTrigger>
        <TabsTrigger value="countdown" className="rounded-lg text-xs font-semibold">{strings.countdown}</TabsTrigger>
      </TabsList>
      <div className="floating-clock-preview rounded-2xl border border-emerald-400/20 bg-[linear-gradient(145deg,#123b3615,#0b202415)] p-4 text-center">
        <div className="inline-flex items-center justify-center gap-1.5 rounded-full border border-emerald-400/20 bg-emerald-500/10 px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wider text-emerald-700 dark:text-emerald-200">
          {state.mode === 'clock' ? <Clock size={13} /> : state.mode === 'countdown' ? <Hourglass size={13} /> : <Timer size={13} />}
          <span>{strings[state.mode]}</span>
        </div>
        <div className="floating-clock-mode-readout mx-auto mt-2 inline-flex w-auto min-w-[168px] max-w-full items-center justify-center gap-3 overflow-hidden whitespace-nowrap rounded-full border border-emerald-300/35 bg-[linear-gradient(145deg,rgba(12,56,49,0.94),rgba(7,30,34,0.96))] px-5 py-2.5 text-white shadow-[0_8px_24px_rgba(0,0,0,0.28),inset_0_1px_0_rgba(167,243,208,0.2)]">
          <span className="flex shrink-0 items-center justify-center text-emerald-200" aria-hidden="true">
            {state.mode === 'clock' ? <Clock size={16} /> : state.mode === 'countdown' ? <Hourglass size={16} /> : <Timer size={16} />}
          </span>
          <p className="floating-clock-mode-readout-time shrink-0 text-2xl text-center font-bold tracking-wider tabular-nums leading-none text-white sm:text-[26px]" aria-live="polite">{preview}</p>
        </div>
        {state.mode === 'clock' && settings.showDate && <p className="mt-1 text-xs text-muted-foreground">{formatClockDate(new Date())}</p>}
        {state.mode === 'timer' && (
          <div className="mt-3.5 flex flex-wrap items-center justify-center gap-2">
            <Button className="h-9 min-w-[5.75rem] gap-1.5 rounded-xl px-3.5 text-xs font-semibold" onClick={() => void control(state.timer.running ? 'pause' : 'start')} aria-label={state.timer.running ? strings.pause : strings.start}>
              {state.timer.running ? <Pause size={16} /> : <Play size={16} />}
              {state.timer.running ? strings.pause : state.timer.accumulatedMs > 0 && !state.timer.stopped ? strings.resume : strings.start}
            </Button>
            <Button className="h-9 min-w-[4.75rem] rounded-xl px-3.5 text-xs font-semibold" variant="outline" onClick={() => void control('lap')} disabled={!state.timer.running || state.timer.laps.length >= 99}>{strings.lap}</Button>
            <Button className="h-9 min-w-[5.25rem] gap-1.5 rounded-xl px-3.5 text-xs font-semibold" variant="outline" onClick={() => void control('reset')} aria-label={strings.reset}><RotateCcw size={15} />{strings.reset}</Button>
          </div>
        )}
        {state.mode === 'countdown' && (
          <div className="mt-3.5 flex flex-wrap items-center justify-center gap-2">
            <Button className="h-9 min-w-[5.75rem] gap-1.5 rounded-xl px-3.5 text-xs font-semibold" onClick={() => void control(state.countdown.running ? 'pause' : 'start')} disabled={!state.countdown.running && state.countdown.remainingMs <= 0 && duration <= 0}>
              {state.countdown.running ? <Pause size={15} /> : <Play size={15} />}
              {state.countdown.running ? strings.pause : strings.start}
            </Button>
            <Button className="h-9 min-w-[5.25rem] gap-1.5 rounded-xl px-3.5 text-xs font-semibold" variant="outline" onClick={() => void command({ type: 'countdown', action: 'reset' })}><RotateCcw size={15} />{strings.reset}</Button>
          </div>
        )}
      </div>
      <TabsContent value="clock" className="mt-0 text-xs leading-relaxed text-muted-foreground">{strings.liveLocalTime}</TabsContent>
      <TabsContent value="timer" className="mt-0 space-y-2">
        {state.timer.laps.length > 0 && (
          <div className="max-h-28 space-y-1 overflow-y-auto rounded-lg bg-muted/40 p-2 text-xs">
            {[...state.timer.laps].reverse().map((lap) => <div key={lap.number} className="flex justify-between font-mono tabular-nums">
              <span>{strings.lapLabel} {lap.number}</span><span>{formatDuration(lap.splitMs)}</span><span>{formatDuration(lap.totalMs)}</span>
            </div>)}
          </div>
        )}
      </TabsContent>
      <TabsContent value="countdown" className="mt-0 space-y-3">
        <div className="grid grid-cols-3 gap-2">
          {([
            [strings.hours, hours],
            [strings.minutes, minutes],
            [strings.seconds, seconds],
          ] as const).map(([label, value]) => (
            <label key={label} className="space-y-1 text-xs text-muted-foreground">
              {label}
              <Input type="number" min="0" max={label === strings.hours ? 99 : 59} value={value}
                onChange={(event) => updateDurationPart(label, event.target.value)} aria-label={label} />
            </label>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {[5, 10, 15, 25, 45, 60].map((minute) => <Button key={minute} size="sm" variant="outline" className="h-9 rounded-xl border border-slate-200/80 bg-white px-3.5 py-2 text-xs font-medium hover:bg-slate-50 active:bg-slate-100 dark:border-white/10 dark:bg-white/5 dark:hover:bg-white/10" onClick={() => chooseCountdown(minute * 60_000)}>{minute}{strings.minutesShort}</Button>)}
          {settings.presetsMs.map((ms, index) => (
            <span key={`${ms}-${index}`} className="inline-flex items-center overflow-hidden rounded-xl border border-border/60 bg-secondary">
              <Button size="sm" variant="secondary" className="h-8 rounded-none px-2.5 text-xs" onClick={() => chooseCountdown(ms)}>{formatDuration(ms)}</Button>
              <button
                type="button"
                aria-label={`Remove ${formatDuration(ms)} preset`}
                className="flex h-8 w-7 items-center justify-center border-l border-border/50 text-xs text-muted-foreground transition-colors hover:bg-destructive/15 hover:text-destructive"
                onClick={() => removePreset(ms)}
              >
                ×
              </button>
            </span>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" className="h-9 rounded-xl border border-slate-200/80 bg-white px-3.5 py-2 text-xs font-medium hover:bg-slate-50 active:bg-slate-100 dark:border-white/10 dark:bg-white/5 dark:hover:bg-white/10" variant="outline" onClick={savePreset} disabled={settings.presetsMs.length >= 6}>{strings.savePreset}</Button>
          <Button size="sm" className="h-9 rounded-xl border border-slate-200/80 bg-white px-3.5 py-2 text-xs font-medium hover:bg-slate-50 active:bg-slate-100 dark:border-white/10 dark:bg-white/5 dark:hover:bg-white/10" variant="outline" onClick={() => addCountdownTime(60_000)}>{strings.addMinute}</Button>
          <Button size="sm" className="h-9 rounded-xl border border-slate-200/80 bg-white px-3.5 py-2 text-xs font-medium hover:bg-slate-50 active:bg-slate-100 dark:border-white/10 dark:bg-white/5 dark:hover:bg-white/10" variant="outline" onClick={() => addCountdownTime(300_000)}>{strings.addFiveMinutes}</Button>
        </div>
        {duration <= 0 && <p className="text-[11px] text-muted-foreground">{strings.noDuration}</p>}
      </TabsContent>
    </Tabs>
  );

  const resetDigits = () => void persistSettings({ ...latestSettingsRef.current, compactDigitSizePct: DEFAULT_CLOCK_SETTINGS.compactDigitSizePct, compactDigitOffsetXDp: 0, compactDigitOffsetYDp: 0 });
  const resetLogo = () => void persistSettings({ ...latestSettingsRef.current, compactLogoSizePct: DEFAULT_CLOCK_SETTINGS.compactLogoSizePct, compactLogoOffsetXDp: 0, compactLogoOffsetYDp: 0 });
  const resetButton = () => void persistSettings({ ...latestSettingsRef.current, compactButtonSizePct: DEFAULT_CLOCK_SETTINGS.compactButtonSizePct, compactButtonOffsetXDp: 0, compactButtonOffsetYDp: 0 });
  const rangeControl = (label: string, value: number, min: number, max: number, step: number, onChange: (value: number) => void, suffix = 'dp', ariaLabel?: string, onCommit?: () => void) => (
    <label className="block min-w-0 space-y-2 text-xs">
      <span className="flex items-center justify-between gap-2 whitespace-nowrap">
        <span className="min-w-0 truncate text-muted-foreground">{label}</span>
        <span className="shrink-0 rounded-md bg-muted px-2 py-0.5 font-mono tabular-nums">{value}{suffix === '%' ? '%' : ` ${suffix}`}</span>
      </span>
      <input aria-label={ariaLabel ?? label} className="floating-clock-slider w-full touch-pan-y accent-primary" type="range" min={min} max={max} step={step} value={value} onChange={(event) => onChange(Number(event.target.value))} onPointerUp={() => { onCommit?.(); flushPendingSettings(); }} onTouchEnd={flushPendingSettings} onKeyUp={() => { onCommit?.(); flushPendingSettings(); }} />
    </label>
  );

  const settingsBlock = useMemo(() => (
    <div className="floating-clock-settings-grid">
      <section className="floating-clock-section floating-clock-display space-y-4 rounded-xl border border-border/70 bg-card/30 p-4">
        <div className="flex items-center justify-between gap-3">
          <h3 className="text-sm font-semibold">{strings.display}</h3>
          <Button size="sm" variant="outline" className="shrink-0 gap-1.5 rounded-full" onClick={() => { setSizePreviewPct(DEFAULT_CLOCK_SETTINGS.sizePct); void persistSettings({ ...DEFAULT_CLOCK_SETTINGS, presetsMs: [...DEFAULT_CLOCK_SETTINGS.presetsMs] }); }}>
            <RotateCcw size={13} />Reset All
          </Button>
        </div>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <div className="space-y-3">
            {rangeControl(strings.size, sizePreviewPct ?? settings.sizePct, 50, 220, 1, (v) => { setSizePreviewPct(v); changeSetting('sizePct', v); }, '%', undefined, () => commitSetting('sizePct', latestSettingsRef.current.sizePct))}
            <div className="grid grid-cols-[minmax(0,1fr)_repeat(5,minmax(0,1fr))] items-center gap-1.5">
              <span className="min-w-0 text-xs text-muted-foreground">{strings.sizePresets}</span>
              {([{ label: 'S', value: 80 }, { label: 'M', value: 100 }, { label: 'L', value: 130 }, { label: 'XL', value: 160 }, { label: 'MAX', value: 195 }] as const).map((preset) => (
                <Button key={preset.value} className="h-8 w-full min-w-0 px-1" size="sm" variant={(sizePreviewPct ?? settings.sizePct) === preset.value ? 'default' : 'outline'} onClick={() => { setSizePreviewPct(preset.value); commitSetting('sizePct', preset.value); }}>{preset.label}</Button>
              ))}
            </div>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {rangeControl(strings.opacity, settings.opacityPct, 30, 100, 1, (v) => changeSetting('opacityPct', v), '%')}
            {rangeControl('Corner radius', settings.cornerRadiusDp, 0, 80, 1, (v) => changeSetting('cornerRadiusDp', v), 'dp', 'Compact clock corner radius')}
            {rangeControl('Compact width', settings.compactWidthDp, 80, 420, 1, (v) => changeSetting('compactWidthDp', v), 'dp', 'Compact clock width')}
            {rangeControl('Compact height', settings.compactHeightDp, 24, 160, 1, (v) => changeSetting('compactHeightDp', v), 'dp', 'Compact clock height')}
          </div>
        </div>
        <div className="border-t border-border/60 pt-4">
          <div className="grid grid-cols-1 items-stretch gap-3 md:grid-cols-3">
            <div className="flex min-w-0 flex-col gap-3 rounded-xl border border-border/60 bg-background/35 p-3">
              <h4 className="text-xs font-semibold">Timer Digits</h4>
              {rangeControl('Digit size', settings.compactDigitSizePct, 40, 350, 1, (v) => changeSetting('compactDigitSizePct', v), '%', 'Compact timer digit size')}
              {rangeControl('Horizontal (X)', settings.compactDigitOffsetXDp, -120, 120, 1, (v) => changeSetting('compactDigitOffsetXDp', v), 'dp', 'Compact timer digits horizontal position')}
              {rangeControl('Vertical (Y)', settings.compactDigitOffsetYDp, -60, 60, 1, (v) => changeSetting('compactDigitOffsetYDp', v), 'dp', 'Compact timer digits vertical position')}
              <Button className="mt-auto w-full rounded-xl py-2 text-xs font-medium" size="sm" variant="outline" onClick={resetDigits}>Reset Digits</Button>
            </div>
            <div className="flex min-w-0 flex-col gap-3 rounded-xl border border-border/60 bg-background/35 p-3">
              <h4 className="text-xs font-semibold">Timer Logo</h4>
              <div className="flex items-center justify-between gap-3 text-xs"><span className="font-medium">Logo visibility</span><Switch checked={settings.compactLogoVisible} onCheckedChange={(value) => changeSetting('compactLogoVisible', value)} aria-label="Show compact timer logo" /></div>
              {rangeControl('Logo size', settings.compactLogoSizePct, 60, 180, 5, (v) => changeSetting('compactLogoSizePct', v), '%')}
              {rangeControl('Horizontal (X)', settings.compactLogoOffsetXDp, -48, 48, 1, (v) => changeSetting('compactLogoOffsetXDp', v))}
              {rangeControl('Vertical (Y)', settings.compactLogoOffsetYDp, -24, 24, 1, (v) => changeSetting('compactLogoOffsetYDp', v))}
              <Button className="mt-auto w-full rounded-xl py-2 text-xs font-medium" size="sm" variant="outline" onClick={resetLogo}>Reset Logo</Button>
            </div>
            <div className="flex min-w-0 flex-col gap-3 rounded-xl border border-border/60 bg-background/35 p-3">
              <h4 className="text-xs font-semibold">Operation Button</h4>
              {rangeControl('Button size', settings.compactButtonSizePct, 60, 180, 5, (v) => changeSetting('compactButtonSizePct', v), '%')}
              {rangeControl('Horizontal (X)', settings.compactButtonOffsetXDp, -120, 120, 1, (v) => changeSetting('compactButtonOffsetXDp', v), 'dp', 'Operation button horizontal position')}
              {rangeControl('Vertical (Y)', settings.compactButtonOffsetYDp, -60, 60, 1, (v) => changeSetting('compactButtonOffsetYDp', v), 'dp', 'Operation button vertical position')}
              <Button className="mt-auto w-full rounded-xl py-2 text-xs font-medium" size="sm" variant="outline" onClick={resetButton}>Reset Button</Button>
            </div>
          </div>
        </div>
        <div className="grid grid-cols-1 gap-x-8 gap-y-3 border-t border-border/60 pt-4 md:grid-cols-2">
          <label className="flex items-center justify-between gap-3 text-sm">{strings.theme}
            <select className="floating-clock-select rounded-lg border border-border bg-background px-2 py-1" value={settings.theme} onChange={(event) => changeSetting('theme', event.target.value as ClockSettings['theme'])}>
              <option value="auto">{strings.autoTheme}</option><option value="dark">{strings.darkTheme}</option><option value="light">{strings.lightTheme}</option><option value="accent">{strings.accentTheme}</option>
            </select>
          </label>
          {([['showSeconds', strings.showSeconds], ['use24h', strings.twentyFourHour], ['showDate', strings.showDate]] as const).map(([key, label]) => (
            <div key={key} className="flex items-center justify-between gap-3 text-sm">{label}<Switch checked={settings[key]} onCheckedChange={(value) => changeSetting(key, value)} /></div>
          ))}
        </div>
      </section>
      <section className="floating-clock-section flex flex-col space-y-3 rounded-xl border border-border/70 bg-card/30 p-4">
        <h3 className="text-sm font-semibold">{strings.behavior}</h3>
        <div className="flex items-center justify-between text-sm"><span className="flex items-center gap-2"><LockKeyhole size={15} />{strings.lockPosition}</span><Switch checked={settings.lockPosition} onCheckedChange={(value) => changeSetting('lockPosition', value)} /></div>
        <div className="flex items-center justify-between text-sm"><span>{strings.snapToEdge}</span><Switch checked={settings.snapToEdge} onCheckedChange={(value) => changeSetting('snapToEdge', value)} /></div>
      </section>
      <section className="floating-clock-section flex flex-col space-y-3 rounded-xl border border-border/70 bg-card/30 p-4">
        <h3 className="text-sm font-semibold">{strings.alerts}</h3>
        <div className="flex items-center justify-between text-sm"><span className="flex items-center gap-2"><Volume2 size={15} />{strings.alertSound}</span><Switch checked={settings.alertSound} onCheckedChange={(value) => changeSetting('alertSound', value)} /></div>
        <div className="flex items-center justify-between text-sm"><span className="flex items-center gap-2"><Vibrate size={15} />{strings.alertVibration}</span><Switch checked={settings.alertVibrate} onCheckedChange={(value) => changeSetting('alertVibrate', value)} /></div>
        <label className="flex items-center justify-between gap-3 text-sm">{strings.ringDuration}
          <select className="floating-clock-select rounded-lg border border-border bg-background px-2 py-1" value={settings.ringSeconds} onChange={(event) => changeSetting('ringSeconds', Number(event.target.value))}>
            {[5, 10, 20, 30, 60, 120].map((value) => <option key={value} value={value}>{value}{strings.secondsShort}</option>)}
          </select>
        </label>
      </section>
      <section className="floating-clock-section col-span-full rounded-xl border border-border/70 bg-card/30 p-4">
        <button type="button" className="w-full text-left text-sm font-semibold" aria-expanded={helpOpen} onClick={() => setHelpOpen(!helpOpen)}>{strings.overlayHelp}</button>
        <div className={`floating-clock-help-panel${helpOpen ? ' is-open' : ''}`} aria-hidden={!helpOpen}>
          <div>
            <p className="mt-2 text-xs leading-relaxed text-muted-foreground">{strings.overlayHelpText} {strings.rebootHint}</p>
          </div>
        </div>
      </section>
    </div>
  // eslint-disable-next-line react-hooks/exhaustive-deps
  ), [settings, sizePreviewPct, helpOpen]);

  const content = (
    <div className="floating-clock-content">
      {permissionsBlock}
      {modesBlock}
      {settingsBlock}
    </div>
  );

  return (
    <>
      <div className="floating-clock-page">{content}</div>
      <Dialog open={permissionExplainer} onOpenChange={setPermissionExplainer}>
        <DialogContent>
          <DialogHeader><DialogTitle>{strings.permissionTitle}</DialogTitle><DialogDescription>{strings.permissionIntro}</DialogDescription></DialogHeader>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setPermissionExplainer(false)}>{strings.notNow}</Button>
            <Button onClick={() => void openOverlayPermission()}>{strings.openSettings}</Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
};

export default FloatingClockPanel;
