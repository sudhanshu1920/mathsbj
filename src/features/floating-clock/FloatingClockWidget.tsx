import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Clock3, Grip, Hourglass, Pause, PictureInPicture2, Play, Timer } from 'lucide-react';
import { toast } from 'sonner';
import { useFloatingClock } from './useFloatingClock';
import { elapsedTimerMs, formatClockTime, formatDuration, remainingCountdownMs } from './clockEngine';
import { FLOATING_CLOCK_STRINGS as strings } from './strings';

type PictureInPictureWindow = Window & { documentPictureInPicture?: { requestWindow(options?: { width?: number; height?: number }): Promise<Window> } };

const FloatingClockWidget = () => {
  const { state, settings, command, controller } = useFloatingClock();
  const [position, setPosition] = useState({ x: 16, y: 112 });
  const [pipWindow, setPipWindow] = useState<Window | null>(null);
  const [snapping, setSnapping] = useState(false);
  const drag = useRef<{ x: number; y: number; left: number; top: number } | null>(null);
  const snapTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const visible = state.overlayVisible && !controller.native;
  const [rendered, setRendered] = useState(visible);
  const [entered, setEntered] = useState(visible);
  const [isAnimating, setIsAnimating] = useState(false);

  useEffect(() => {
    const reduceMotion = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (visible) {
      setRendered(true);
      if (reduceMotion) {
        setEntered(true);
        setIsAnimating(false);
        return;
      }
      setIsAnimating(true);
      const frame = window.requestAnimationFrame(() => setEntered(true));
      const done = window.setTimeout(() => setIsAnimating(false), 180);
      return () => {
        window.cancelAnimationFrame(frame);
        window.clearTimeout(done);
      };
    }
    setEntered(false);
    if (reduceMotion) {
      setRendered(false);
      setIsAnimating(false);
      return;
    }
    setIsAnimating(true);
    const timer = window.setTimeout(() => {
      setRendered(false);
      setIsAnimating(false);
    }, 170);
    return () => window.clearTimeout(timer);
  }, [visible]);

  useEffect(() => {
    return () => {
      if (snapTimerRef.current !== null) clearTimeout(snapTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (!pipWindow) return;
    if (!visible) {
      pipWindow.close();
      setPipWindow(null);
      return;
    }
    const close = () => setPipWindow(null);
    pipWindow.addEventListener('pagehide', close);
    return () => pipWindow.removeEventListener('pagehide', close);
  }, [pipWindow, visible]);

  useEffect(() => {
    return () => {
      if (pipWindow && !pipWindow.closed) pipWindow.close();
    };
  }, [pipWindow]);

  const openPictureInPicture = async () => {
    const pip = (window as PictureInPictureWindow).documentPictureInPicture;
    if (!pip) return;
    try {
      const child = await pip.requestWindow({ width: 250, height: 110 });
      document.querySelectorAll('style, link[rel="stylesheet"]').forEach((node) => {
        child.document.head.appendChild(node.cloneNode(true));
      });
      setPipWindow(child);
    } catch {
      toast.error(strings.pictureInPictureError);
    }
  };

  if (!rendered) return null;

  const now = new Date();
  const value = state.mode === 'clock'
    ? formatClockTime(now, settings.use24h, settings.showSeconds)
    : state.mode === 'timer'
      ? formatDuration(elapsedTimerMs(state.timer, state.nowMs))
      : formatDuration(remainingCountdownMs(state.countdown, state.nowMs));
  const ModeIcon = state.mode === 'clock' ? Clock3 : state.mode === 'countdown' ? Hourglass : Timer;
  const setDragPosition = (event: React.PointerEvent<HTMLDivElement>) => {
    if (settings.lockPosition) return;
    if (event.type === 'pointerdown') {
      if (snapTimerRef.current !== null) {
        clearTimeout(snapTimerRef.current);
        snapTimerRef.current = null;
      }
      setSnapping(false);
      drag.current = { x: event.clientX, y: event.clientY, left: position.x, top: position.y };
      event.currentTarget.setPointerCapture(event.pointerId);
    } else if (event.type === 'pointermove' && drag.current) {
      setPosition({
        x: Math.max(0, Math.min(window.innerWidth - 180, drag.current.left + event.clientX - drag.current.x)),
        y: Math.max(0, Math.min(window.innerHeight - 52, drag.current.top + event.clientY - drag.current.y)),
      });
    } else if (event.type === 'pointerup') {
      if (settings.snapToEdge && drag.current) {
        const reduceMotion = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
        if (!reduceMotion) {
          setSnapping(true);
          if (snapTimerRef.current !== null) clearTimeout(snapTimerRef.current);
          snapTimerRef.current = setTimeout(() => {
            snapTimerRef.current = null;
            setSnapping(false);
          }, 260);
        }
        setPosition((current) => ({
          ...current,
          x: current.x + 90 < window.innerWidth / 2 ? 0 : Math.max(0, window.innerWidth - 180),
        }));
      }
      drag.current = null;
    } else if (event.type === 'pointercancel') {
      drag.current = null;
    }
  };
  const lightTheme = settings.theme === 'light';

  const widget = (
    <div
      role="group"
      aria-label={strings.title}
      onPointerDown={setDragPosition}
      onPointerMove={setDragPosition}
      onPointerUp={setDragPosition}
      onPointerCancel={setDragPosition}
      className={`floating-clock-widget fixed left-0 top-0 z-[80] flex select-none items-center gap-2 rounded-full border border-emerald-300/30 px-3 py-2 shadow-[0_8px_32px_#0008,0_0_16px_#2ee59d35] backdrop-blur-xl ${lightTheme ? 'bg-[linear-gradient(145deg,#e8fff5f2,#daf5f2f2)] text-emerald-950' : 'bg-[linear-gradient(145deg,#123b36f2,#0b2024f2)] text-emerald-50'}`}
      data-snapping={snapping ? 'true' : undefined}
      data-entering={isAnimating ? 'true' : undefined}
      style={{
        transform: `translate3d(${pipWindow ? 10 : position.x}px, ${pipWindow ? 8 : position.y}px, 0) scale(${entered ? 1 : 0.92})`,
        opacity: entered ? settings.opacityPct / 100 : 0,
        fontSize: `${settings.sizePct / 100}em`,
        touchAction: 'none',
        cursor: settings.lockPosition ? 'default' : 'grab',
      }}
    >
      <ModeIcon size={14} aria-label={`${strings[state.mode]} mode`} />
      <button
        type="button"
        className="grid h-8 w-8 shrink-0 place-items-center rounded-full transition-transform duration-150 hover:bg-white/10 active:scale-90"
        aria-label={state.mode === 'timer'
          ? (state.timer.running ? strings.pause : strings.start)
          : state.mode === 'countdown'
            ? (state.countdown.running ? strings.pause : strings.start)
            : strings.openFloatingClock}
        onPointerDown={(event) => event.stopPropagation()}
        onClick={() => {
          if (state.mode === 'timer') void command({ type: 'timer', action: state.timer.running ? 'pause' : 'start' });
          else if (state.mode === 'countdown') {
            if (state.countdown.running) {
              void command({ type: 'countdown', action: 'pause' });
            } else {
              void command({
                type: 'countdown',
                action: 'start',
                ...(state.countdown.remainingMs <= 0 && settings.lastCountdownMs > 0
                  ? { durationMs: settings.lastCountdownMs }
                  : {}),
              });
            }
          } else window.dispatchEvent(new CustomEvent('floating-clock-open'));
        }}
      >
        {state.mode === 'clock'
          ? <Grip size={13} aria-hidden="true" />
          : (state.mode === 'timer' ? state.timer.running : state.countdown.running)
            ? <Pause size={13} aria-hidden="true" />
            : <Play size={13} aria-hidden="true" />}
      </button>
      <span className="min-w-[66px] flex-1 text-center font-mono tabular-nums text-sm font-bold">{value}</span>
      {!pipWindow && (window as PictureInPictureWindow).documentPictureInPicture && (
        <button type="button" className="grid h-8 w-8 place-items-center rounded-full hover:bg-white/10"
          aria-label={strings.openPictureInPicture} onPointerDown={(event) => event.stopPropagation()}
          onClick={() => void openPictureInPicture()}>
          <PictureInPicture2 size={13} aria-hidden="true" />
        </button>
      )}
    </div>
  );
  return pipWindow ? createPortal(widget, pipWindow.document.body) : widget;
};

export default FloatingClockWidget;
