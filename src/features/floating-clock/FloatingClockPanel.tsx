import { useEffect, useMemo, useRef, useState } from 'react';
import { App } from '@capacitor/app';
import { toast } from 'sonner';
import { Clock3, LockKeyhole, Pause, Play, RotateCcw, Timer, Vibrate, Volume2 } from 'lucide-react';
import { useDesktopMode } from '@/hooks/use-desktop-mode';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { elapsedTimerMs, formatClockDate, formatClockTime, formatDuration, remainingCountdownMs } from './clockEngine';
import { FLOATING_CLOCK_STRINGS as strings } from './strings';
import { useFloatingClock } from './useFloatingClock';
import { DEFAULT_CLOCK_SETTINGS, type ClockMode, type ClockSettings } from './types';

interface FloatingClockPanelProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  presentation?: 'overlay' | 'page';
}

const FloatingClockPanel = ({ open, onOpenChange, presentation = 'overlay' }: FloatingClockPanelProps) => {
  const desktop = useDesktopMode();
  const { state, settings, permissions, native, controller, command, saveSettings, refresh } = useFloatingClock();
  const [permissionExplainer, setPermissionExplainer] = useState(false);
  const [duration, setDuration] = useState(settings.lastCountdownMs);
  const [hours, setHours] = useState('00');
  const [minutes, setMinutes] = useState('00');
  const [seconds, setSeconds] = useState('00');
  const [helpOpen, setHelpOpen] = useState(false);
  const pendingOverlayEnable = useRef(false);
  const preview = useMemo(() => {
    if (state.mode === 'clock') return formatClockTime(new Date(), DEFAULT_CLOCK_SETTINGS.use24h, DEFAULT_CLOCK_SETTINGS.showSeconds);
    if (state.mode === 'timer') return formatDuration(elapsedTimerMs(state.timer, state.nowMs));
    return formatDuration(remainingCountdownMs(state.countdown, state.nowMs));
  }, [state]);

  useEffect(() => {
    setDuration(settings.lastCountdownMs);
    setHours(String(Math.floor(settings.lastCountdownMs / 3_600_000)).padStart(2, '0'));
    setMinutes(String(Math.floor((settings.lastCountdownMs % 3_600_000) / 60_000)).padStart(2, '0'));
    setSeconds(String(Math.floor((settings.lastCountdownMs % 60_000) / 1000)).padStart(2, '0'));
  }, [settings.lastCountdownMs]);

  useEffect(() => {
    if (!open || !native) return;
    const resume = App.addListener('resume', async () => {
      await refresh();
      if (pendingOverlayEnable.current) {
        pendingOverlayEnable.current = false;
        const status = await controller.getPermissionStatus();
        if (status.overlay) {
          await controller.show();
          await refresh();
        }
      }
    });
    return () => { void resume.then((handle) => handle.remove()); };
  }, [open, native, refresh, controller]);

  const changeSetting = (key: keyof ClockSettings, value: ClockSettings[keyof ClockSettings]) => {
    void saveSettings({ ...settings, [key]: value } as ClockSettings);
  };
  const selectMode = (mode: ClockMode) => { void command({ type: 'setMode', mode }); };
  const startCountdown = async (ms: number) => {
    if (ms <= 0) return;
    setDuration(ms);
    await saveSettings({ ...settings, lastCountdownMs: ms });
    await command({ type: 'countdown', action: 'start', durationMs: ms });
  };
  const savePreset = () => {
    const ms = (Number(hours) * 3600 + Number(minutes) * 60 + Number(seconds)) * 1000;
    if (ms <= 0) return;
    const presetsMs = [...settings.presetsMs.filter((value) => value !== ms), ms].slice(-6);
    void saveSettings({ ...settings, lastCountdownMs: ms, presetsMs });
    setDuration(ms);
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
      else if (action === 'start') await command({ type: 'countdown', action: 'start' });
    }
  };
  const chooseCountdown = (ms: number) => {
    setDuration(ms);
    setHours(String(Math.floor(ms / 3_600_000)).padStart(2, '0'));
    setMinutes(String(Math.floor((ms % 3_600_000) / 60_000)).padStart(2, '0'));
    setSeconds(String(Math.floor((ms % 60_000) / 1000)).padStart(2, '0'));
    void startCountdown(ms);
  };
  const updateDurationPart = (label: string, value: string) => {
    if (label === strings.hours) setHours(value);
    else if (label === strings.minutes) setMinutes(value);
    else setSeconds(value);
    const nextHours = label === strings.hours ? value : hours;
    const nextMinutes = label === strings.minutes ? value : minutes;
    const nextSeconds = label === strings.seconds ? value : seconds;
    setDuration((Number(nextHours) * 3600 + Number(nextMinutes) * 60 + Number(nextSeconds)) * 1000);
  };

  const permissionsBlock = (
    <section className="floating-clock-section floating-clock-permissions space-y-2 rounded-xl border border-border/70 bg-card/30 p-3" aria-label={strings.permissionsLabel}>
      <div className="flex items-center justify-between gap-3">
        <Label htmlFor="floating-clock-enabled" className="text-sm font-semibold">{strings.showOverApps}</Label>
        <Switch id="floating-clock-enabled" checked={state.overlayVisible} onCheckedChange={(value) => void toggleOverlay(value)} />
      </div>
      {native ? (
        <div className="space-y-2 border-t border-border/60 pt-2">
          {([
            ['overlay', strings.overlayRequired, true],
            ['notifications', strings.notifications, false],
            ['exactAlarm', strings.exactAlarms, false],
          ] as const).map(([key, label, required]) => (
            <div key={key} className="flex items-center justify-between gap-3 text-xs">
              <span>{label}{required ? ` · ${strings.required}` : ` · ${strings.recommended}`}</span>
              <div className="flex items-center gap-2">
                <span className={`rounded-full px-2 py-0.5 ${permissions[key] ? 'bg-emerald-500/15 text-emerald-600' : 'bg-muted text-muted-foreground'}`}>
                  {permissions[key] ? strings.on : strings.off}
                </span>
                {!permissions[key] && <Button size="sm" variant="outline" onClick={() => {
                  if (key === 'overlay') void openOverlayPermission();
                  else if (key === 'notifications') void fixNotification();
                  else void fixExactAlarm();
                }}>{strings.fix}</Button>}
              </div>
            </div>
          ))}
          {!permissions.notifications && <p className="text-[11px] leading-relaxed text-muted-foreground">{strings.notificationHint}</p>}
          {!permissions.exactAlarm && <p className="text-[11px] leading-relaxed text-muted-foreground">{strings.exactAlarmHint}</p>}
        </div>
      ) : <p className="border-t border-border/60 pt-2 text-xs text-muted-foreground">{strings.overlayFallback}</p>}
    </section>
  );

  const modesBlock = (
    <Tabs value={state.mode} onValueChange={(value) => selectMode(value as ClockMode)} className="space-y-3">
      <TabsList className="grid w-full grid-cols-3">
        <TabsTrigger value="clock">{strings.clock}</TabsTrigger>
        <TabsTrigger value="timer">{strings.timer}</TabsTrigger>
        <TabsTrigger value="countdown">{strings.countdown}</TabsTrigger>
      </TabsList>
      <div className="floating-clock-preview rounded-2xl border border-emerald-400/20 bg-[linear-gradient(145deg,#123b3615,#0b202415)] p-4 text-center">
        <div className="flex items-center justify-center gap-2 text-xs font-medium uppercase tracking-wide text-muted-foreground">
          {state.mode === 'clock' ? <Clock3 size={14} /> : <Timer size={14} />}
          {state.mode}
        </div>
        <div
          className="mx-auto mt-2 flex max-w-full items-center justify-center overflow-visible border border-emerald-300/30 bg-emerald-950/80 px-2 text-white shadow-lg"
          style={{
            width: `${DEFAULT_CLOCK_SETTINGS.compactWidthDp}px`,
            maxWidth: '100%',
            minHeight: `${DEFAULT_CLOCK_SETTINGS.compactHeightDp}px`,
            borderRadius: `${DEFAULT_CLOCK_SETTINGS.cornerRadiusDp}px`,
          }}
        >
          <p
            className="whitespace-nowrap font-mono font-bold tabular-nums tracking-tight"
            style={{ fontSize: '23px' }}
            aria-live="polite"
          >{preview}</p>
        </div>
        {state.mode === 'clock' && DEFAULT_CLOCK_SETTINGS.showDate && <p className="mt-1 text-xs text-muted-foreground">{formatClockDate(new Date())}</p>}
        {state.mode === 'timer' && (
          <div className="mt-3 flex justify-center gap-2">
            <Button onClick={() => void control(state.timer.running ? 'pause' : 'start')} aria-label={state.timer.running ? strings.pause : strings.start}>
              {state.timer.running ? <Pause size={16} /> : <Play size={16} />}
              {state.timer.running ? strings.pause : state.timer.accumulatedMs > 0 ? strings.resume : strings.start}
            </Button>
            <Button variant="outline" onClick={() => void control('lap')} disabled={!state.timer.running || state.timer.laps.length >= 99}>{strings.lap}</Button>
            <Button variant="outline" onClick={() => void control('reset')} aria-label={strings.reset}><RotateCcw size={16} /></Button>
          </div>
        )}
        {state.mode === 'countdown' && (
          <div className="mt-3 flex justify-center gap-2">
            <Button onClick={() => void control(state.countdown.running ? 'pause' : 'start')} disabled={!state.countdown.running && state.countdown.remainingMs <= 0}>
              {state.countdown.running ? <Pause size={16} /> : <Play size={16} />}
              {state.countdown.running ? strings.pause : strings.start}
            </Button>
            <Button variant="outline" onClick={() => void command({ type: 'countdown', action: 'reset' })}><RotateCcw size={16} />{strings.reset}</Button>
          </div>
        )}
      </div>
      <TabsContent value="clock" className="mt-0 text-xs text-muted-foreground">{strings.liveLocalTime}</TabsContent>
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
        <div className="flex flex-wrap gap-1.5">
          {[5, 10, 15, 25, 45, 60].map((minute) => <Button key={minute} size="sm" variant="outline" onClick={() => chooseCountdown(minute * 60_000)}>{minute}{strings.minutesShort}</Button>)}
          {settings.presetsMs.map((ms, index) => <Button key={`${ms}-${index}`} size="sm" variant="secondary" onClick={() => chooseCountdown(ms)}>{formatDuration(ms)}</Button>)}
        </div>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" onClick={() => chooseCountdown((Number(hours) * 3600 + Number(minutes) * 60 + Number(seconds)) * 1000)}>{strings.start}</Button>
          <Button size="sm" variant="outline" onClick={savePreset} disabled={settings.presetsMs.length >= 6}>{strings.savePreset}</Button>
          <Button size="sm" variant="ghost" onClick={() => void command({ type: 'countdown', action: 'add', addMs: 60_000 })}>{strings.addMinute}</Button>
          <Button size="sm" variant="ghost" onClick={() => void command({ type: 'countdown', action: 'add', addMs: 300_000 })}>{strings.addFiveMinutes}</Button>
        </div>
        {duration <= 0 && <p className="text-[11px] text-muted-foreground">{strings.noDuration}</p>}
      </TabsContent>
    </Tabs>
  );

  const settingsBlock = (
    <div className="space-y-4">
      <section className="floating-clock-section space-y-3 rounded-xl border border-border/70 bg-card/30 p-3">
        <h3 className="text-sm font-semibold">{strings.display}</h3>
        <div className="grid grid-cols-2 gap-3">
          <label className="space-y-1 text-xs">{strings.size} · {settings.sizePct}%
            <input className="w-full accent-primary" type="range" min="80" max="200" value={settings.sizePct} onChange={(event) => changeSetting('sizePct', Number(event.target.value))} />
          </label>
          <div className="col-span-2 flex flex-wrap items-center gap-2">
            <span className="text-xs text-muted-foreground">{strings.sizePresets}</span>
            {([{ label: 'S', value: 80 }, { label: 'M', value: 100 }, { label: 'L', value: 130 }, { label: 'XL', value: 160 }, { label: 'MAX', value: 200 }] as const).map((preset) => (
              <Button key={preset.value} size="sm" variant={settings.sizePct === preset.value ? 'default' : 'outline'}
                onClick={() => changeSetting('sizePct', preset.value)} aria-label={`${strings.size} ${preset.label}`}>
                {preset.label}
              </Button>
            ))}
            <Button size="sm" variant="ghost" onClick={() => void saveSettings({ ...settings, sizePct: 100, compactDigitSizePct: 100, opacityPct: 100, theme: 'auto' })}>
              {strings.resetAppearance}
            </Button>
          </div>
          <div className="col-span-2 grid grid-cols-2 gap-3 rounded-xl border border-border/60 bg-background/35 p-3">
            <label className="space-y-1 text-xs">
              Compact clock width · {settings.compactWidthDp} dp
              <input className="w-full accent-primary" type="range" min="176" max="320" step="2"
                value={settings.compactWidthDp}
                onChange={(event) => changeSetting('compactWidthDp', Number(event.target.value))}
                aria-label="Compact clock width" />
            </label>
            <label className="space-y-1 text-xs">
              Compact clock height · {settings.compactHeightDp} dp
              <input className="w-full accent-primary" type="range" min="34" max="88" step="1"
                value={settings.compactHeightDp}
                onChange={(event) => changeSetting('compactHeightDp', Number(event.target.value))}
                aria-label="Compact clock height" />
            </label>
            <label className="col-span-2 space-y-1 text-xs">
              Compact timer digits · {settings.compactDigitSizePct}%
              <input className="w-full accent-primary" type="range" min="80" max="180" step="5"
                value={settings.compactDigitSizePct}
                onChange={(event) => changeSetting('compactDigitSizePct', Number(event.target.value))}
                aria-label="Compact timer digit size" />
            </label>
            <div className="col-span-2 space-y-3 rounded-lg border border-border/60 p-3">
              <h4 className="text-xs font-semibold">{strings.compactDigitPosition}</h4>
              <label className="block space-y-1 text-xs">{strings.horizontalPosition} · {settings.compactDigitOffsetXDp} dp
                <input className="w-full accent-primary" type="range" min="-24" max="24" step="1" value={settings.compactDigitOffsetXDp} onChange={(event) => changeSetting('compactDigitOffsetXDp', Number(event.target.value))} aria-label="Compact timer digits horizontal position" />
              </label>
              <label className="block space-y-1 text-xs">{strings.verticalPosition} · {settings.compactDigitOffsetYDp} dp
                <input className="w-full accent-primary" type="range" min="-24" max="24" step="1" value={settings.compactDigitOffsetYDp} onChange={(event) => changeSetting('compactDigitOffsetYDp', Number(event.target.value))} aria-label="Compact timer digits vertical position" />
              </label>
              <div className="col-span-2 space-y-3 rounded-lg border border-border/60 p-3">
              <h4 className="text-xs font-semibold">Timer Logo · independent controls</h4>
              <label className="block space-y-1 text-xs">Logo size · {settings.compactLogoSizePct}%
                <input className="w-full accent-primary" type="range" min="60" max="180" step="5" value={settings.compactLogoSizePct} onChange={(event) => changeSetting('compactLogoSizePct', Number(event.target.value))} aria-label="Compact timer logo size" />
              </label>
              <label className="block space-y-1 text-xs">Logo horizontal position · {settings.compactLogoOffsetXDp} dp
                <input className="w-full accent-primary" type="range" min="-48" max="48" step="1" value={settings.compactLogoOffsetXDp} onChange={(event) => changeSetting('compactLogoOffsetXDp', Number(event.target.value))} aria-label="Compact timer logo horizontal position" />
              </label>
              <label className="block space-y-1 text-xs">Logo vertical position · {settings.compactLogoOffsetYDp} dp
                <input className="w-full accent-primary" type="range" min="-24" max="24" step="1" value={settings.compactLogoOffsetYDp} onChange={(event) => changeSetting('compactLogoOffsetYDp', Number(event.target.value))} aria-label="Compact timer logo vertical position" />
              </label>
              <div className="flex justify-end"><Button size="sm" variant="outline" onClick={() => void saveSettings({ ...settings, compactLogoOffsetXDp: 0, compactLogoOffsetYDp: 0 })}>Reset Logo Position</Button></div>
            </div>
            <div className="col-span-2 space-y-3 rounded-lg border border-border/60 p-3">
              <h4 className="text-xs font-semibold">Operation Button · independent controls</h4>
              <label className="block space-y-1 text-xs">Button size · {settings.compactButtonSizePct}%
                <input className="w-full accent-primary" type="range" min="60" max="180" step="5" value={settings.compactButtonSizePct} onChange={(event) => changeSetting('compactButtonSizePct', Number(event.target.value))} aria-label="Compact timer operation button size" />
              </label>
              <label className="block space-y-1 text-xs">Button horizontal position · {settings.compactButtonOffsetXDp} dp
                <input className="w-full accent-primary" type="range" min="-48" max="48" step="1" value={settings.compactButtonOffsetXDp} onChange={(event) => changeSetting('compactButtonOffsetXDp', Number(event.target.value))} aria-label="Compact timer operation button horizontal position" />
              </label>
              <label className="block space-y-1 text-xs">Button vertical position · {settings.compactButtonOffsetYDp} dp
                <input className="w-full accent-primary" type="range" min="-24" max="24" step="1" value={settings.compactButtonOffsetYDp} onChange={(event) => changeSetting('compactButtonOffsetYDp', Number(event.target.value))} aria-label="Compact timer operation button vertical position" />
              </label>
              <div className="flex justify-end"><Button size="sm" variant="outline" onClick={() => void saveSettings({ ...settings, compactButtonOffsetXDp: 0, compactButtonOffsetYDp: 0 })}>Reset Button Position</Button></div>
            </div>
            <h4 className="pt-1 text-xs font-semibold">{strings.expandedDigitPosition}</h4>
              <label className="block space-y-1 text-xs">{strings.horizontalPosition} · {settings.expandedDigitOffsetXDp} dp
                <input className="w-full accent-primary" type="range" min="-24" max="24" step="1" value={settings.expandedDigitOffsetXDp} onChange={(event) => changeSetting('expandedDigitOffsetXDp', Number(event.target.value))} aria-label="Expanded timer digits horizontal position" />
              </label>
              <label className="block space-y-1 text-xs">{strings.verticalPosition} · {settings.expandedDigitOffsetYDp} dp
                <input className="w-full accent-primary" type="range" min="-24" max="24" step="1" value={settings.expandedDigitOffsetYDp} onChange={(event) => changeSetting('expandedDigitOffsetYDp', Number(event.target.value))} aria-label="Expanded timer digits vertical position" />
              </label>
              <div className="flex justify-end">
                <Button size="sm" variant="outline" onClick={() => void saveSettings({ ...settings, compactDigitOffsetXDp: 0, compactDigitOffsetYDp: 0, expandedDigitOffsetXDp: 0, expandedDigitOffsetYDp: 0 })}>{strings.resetDigitPosition}</Button>
              </div>
            </div>
            <label className="col-span-2 space-y-1 text-xs">
              Compact clock corner radius · {settings.cornerRadiusDp} dp
              <input className="w-full accent-primary" type="range" min="4" max="48" step="1"
                value={settings.cornerRadiusDp}
                onChange={(event) => changeSetting('cornerRadiusDp', Number(event.target.value))}
                aria-label="Compact clock corner radius" />
            </label>
            <div className="col-span-2 flex justify-end">
              <Button size="sm" variant="outline" onClick={() => void saveSettings({
                ...settings,
                compactWidthDp: DEFAULT_CLOCK_SETTINGS.compactWidthDp,
                compactHeightDp: DEFAULT_CLOCK_SETTINGS.compactHeightDp,
                cornerRadiusDp: DEFAULT_CLOCK_SETTINGS.cornerRadiusDp,
                compactDigitSizePct: DEFAULT_CLOCK_SETTINGS.compactDigitSizePct,
                compactLogoSizePct: DEFAULT_CLOCK_SETTINGS.compactLogoSizePct,
                compactLogoOffsetXDp: 0,
                compactLogoOffsetYDp: 0,
                compactButtonSizePct: DEFAULT_CLOCK_SETTINGS.compactButtonSizePct,
                compactButtonOffsetXDp: 0,
                compactButtonOffsetYDp: 0,
              })}>Reset compact size</Button>
            </div>
          </div>
          <label className="space-y-1 text-xs">{strings.opacity} · {settings.opacityPct}%
            <input className="w-full accent-primary" type="range" min="30" max="100" value={settings.opacityPct} onChange={(event) => changeSetting('opacityPct', Number(event.target.value))} />
          </label>
        </div>
        <label className="flex items-center justify-between text-sm">{strings.theme}
          <select className="rounded-lg border border-border bg-background px-2 py-1" value={settings.theme} onChange={(event) => changeSetting('theme', event.target.value as ClockSettings['theme'])}>
            <option value="auto">{strings.autoTheme}</option><option value="dark">{strings.darkTheme}</option><option value="light">{strings.lightTheme}</option><option value="accent">{strings.accentTheme}</option>
          </select>
        </label>
        {([
          ['showSeconds', strings.showSeconds],
          ['use24h', strings.twentyFourHour],
          ['showDate', strings.showDate],
        ] as const).map(([key, label]) => <div key={key} className="flex items-center justify-between text-sm">{label}<Switch checked={settings[key]} onCheckedChange={(value) => changeSetting(key, value)} /></div>)}
      </section>
      <section className="space-y-3 rounded-xl border border-border/70 bg-card/30 p-3">
        <h3 className="text-sm font-semibold">{strings.behavior}</h3>
        <div className="flex items-center justify-between text-sm"><span className="flex items-center gap-2"><LockKeyhole size={15} />{strings.lockPosition}</span><Switch checked={settings.lockPosition} onCheckedChange={(value) => changeSetting('lockPosition', value)} /></div>
        <div className="flex items-center justify-between text-sm"><span>{strings.snapToEdge}</span><Switch checked={settings.snapToEdge} onCheckedChange={(value) => changeSetting('snapToEdge', value)} /></div>
      </section>
      <section className="space-y-3 rounded-xl border border-border/70 bg-card/30 p-3">
        <h3 className="text-sm font-semibold">{strings.alerts}</h3>
        <div className="flex items-center justify-between text-sm"><span className="flex items-center gap-2"><Volume2 size={15} />{strings.alertSound}</span><Switch checked={settings.alertSound} onCheckedChange={(value) => changeSetting('alertSound', value)} /></div>
        <div className="flex items-center justify-between text-sm"><span className="flex items-center gap-2"><Vibrate size={15} />{strings.alertVibration}</span><Switch checked={settings.alertVibrate} onCheckedChange={(value) => changeSetting('alertVibrate', value)} /></div>
        <label className="flex items-center justify-between text-sm">{strings.ringDuration}
          <select className="rounded-lg border border-border bg-background px-2 py-1" value={settings.ringSeconds} onChange={(event) => changeSetting('ringSeconds', Number(event.target.value))}>
            {[10, 20, 30, 60, 120].map((value) => <option key={value} value={value}>{value}{strings.secondsShort}</option>)}
          </select>
        </label>
      </section>
      <section className="rounded-xl border border-border/70 bg-card/30 p-3">
        <button type="button" className="w-full text-left text-sm font-semibold" aria-expanded={helpOpen} onClick={() => setHelpOpen(!helpOpen)}>{strings.overlayHelp}</button>
        {helpOpen && <p className="mt-2 text-xs leading-relaxed text-muted-foreground">{strings.overlayHelpText} {strings.rebootHint}</p>}
      </section>
    </div>
  );

  const content = (
    <div className="space-y-4">
      {permissionsBlock}
      {modesBlock}
      {settingsBlock}
    </div>
  );

  return (
    <>
      {presentation === 'page' ? (
        <div className="floating-clock-page space-y-3">{content}</div>
      ) : desktop ? (
        <Dialog open={open} onOpenChange={onOpenChange}>
          <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl">
            <DialogHeader><DialogTitle>{strings.title}</DialogTitle><DialogDescription>{strings.previewDescription}</DialogDescription></DialogHeader>
            {content}
          </DialogContent>
        </Dialog>
      ) : (
        <Sheet open={open} onOpenChange={onOpenChange}>
          <SheetContent side="bottom" className="max-h-[90dvh] overflow-y-auto rounded-t-2xl px-4 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
            <SheetHeader className="mb-4 pr-8"><SheetTitle>{strings.title}</SheetTitle><SheetDescription>{strings.previewDescription}</SheetDescription></SheetHeader>
            {content}
          </SheetContent>
        </Sheet>
      )}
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
