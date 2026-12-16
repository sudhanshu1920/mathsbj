import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from "react";
import {
  ArrowLeft,
  ArrowRight,
  CarFront,
  Check,
  Flag,
  Flame,
  Gauge,
  Pause,
  Play,
  RotateCcw,
  Send,
  Timer,
  Trophy,
  Volume2,
  VolumeX,
  X,
  Zap,
} from "lucide-react";
import type { MCQGameValue } from "@/lib/mcqGame";
import {
  MCQ_GAME_BASE_SPEED_MULTIPLIER,
  MCQ_GAME_CAR_HALF_WIDTH,
  MCQ_GAME_COLLISION_Z,
  MCQ_GAME_GATE_CLEARANCE_Z,
  MCQ_GAME_GATE_HALF_WIDTH,
  MCQ_GAME_GATE_START_Z,
  MCQ_GAME_LANE_X,
  MCQ_GAME_TRAVEL_DISTANCE,
  advanceMCQGameSpeed,
  clampMCQGameLane,
  createMCQGateMappings,
  detectSweptGateCollision,
  resolveMCQGameGateTravelDurationMs,
} from "@/lib/mcqGamePhysics";
import {
  getCarGameLaneAccentIndex,
  getCarGameLevel,
  loadCarGameBestScore,
} from "@/lib/mcqCarGame";
import { setGameImmersiveMode } from "@/lib/gameImmersiveMode";
import { getSettings, setSound } from "@/lib/settings";
import {
  createRacingAudioController,
  playCarBoost,
  playCarStart,
  playClick,
  playSwipe,
  type RacingAudioController,
} from "@/lib/sound";
import "./mcq-game.css";

export interface MCQWithGameOption {
  value: MCQGameValue;
  label: ReactNode;
}

export type CarGamePhase =
  | "INITIALIZING"
  | "READY"
  | "RUNNING"
  | "PLAYER_MOVING"
  | "ANSWER_COLLISION"
  | "CORRECT"
  | "INCORRECT"
  | "TRANSITIONING"
  | "PAUSED"
  | "COMPLETED"
  | "RESTARTING";

export interface MCQWithGameProps {
  questionKey: string | number;
  sessionKey?: string | number;
  questionLabel: ReactNode;
  options: MCQWithGameOption[];
  correctAnswer: MCQGameValue;
  feedback: "correct" | "wrong" | null;
  selectedOption: number | null;
  correctScore: number;
  wrongScore: number;
  durationMs: number;
  progressLabel?: string;
  timerLabel?: string;
  questionNumber?: number;
  totalQuestions?: number;
  remainingQuestions?: number;
  progressPercent?: number;
  difficultyLabel?: string;
  bestScore?: number;
  disabled?: boolean;
  finalSubmitReady: boolean;
  canFinalizeTest: boolean;
  onSelectOption: (
    laneIndex: number,
    optionValue: MCQGameValue,
    gateId: string,
    contactTimestampMs?: number,
  ) => boolean | void;
  onFinalSubmit: () => void;
  onChangeGame?: () => void;
  onRestartGame?: () => void;
  onPauseChange?: (paused: boolean) => void;
}

const TRANSITION_GUARD_MS = 140;
const HOLD_REPEAT_DELAY_MS = 240;
const HOLD_REPEAT_INTERVAL_MS = 210;
const SWIPE_THRESHOLD_PX = 28;
const MAX_FRAME_DELTA_MS = 100;
const MAX_BOOST_SPEED = 2.9;
const LANE_TRAVEL_TIME_FRACTION = 0.82;
const MIN_TRAVEL_DURATION_MS = 2400;
const ROAD_SCROLL_PX_PER_MS = 0.24;
const ROAD_LOOP_PX = 72;
const CURB_LOOP_PX = 56;
const LANE_CENTER_PCT = [12.5, 37.5, 62.5, 87.5] as const;

const CAR_PALETTES = [
  { body: "#0ea5e9", dark: "#0369a1", stripe: "#e0f2fe", glow: "#38bdf8" },
  { body: "#f59e0b", dark: "#b45309", stripe: "#fef3c7", glow: "#fbbf24" },
  { body: "#8b5cf6", dark: "#5b21b6", stripe: "#ede9fe", glow: "#a78bfa" },
  { body: "#f43f5e", dark: "#be123c", stripe: "#ffe4e6", glow: "#fb7185" },
] as const;

function isActivePlayPhase(phase: CarGamePhase): boolean {
  return phase === "RUNNING" || phase === "PLAYER_MOVING";
}

/** Front-facing oncoming rival sports car (driving DOWN the track toward the player). */
const OncomingCarGraphic = ({ accentIndex }: { accentIndex: 0 | 1 | 2 | 3 }) => {
  const palette = CAR_PALETTES[accentIndex];
  return (
    <svg
      className="car-oncoming-svg"
      viewBox="0 0 112 146"
      fill="none"
      aria-hidden="true"
      focusable="false"
    >
      {/* Headlight beams shining downward toward the player */}
      <path d="M18 128L4 146H42L36 128H18Z" fill="#fef08a" opacity="0.28" />
      <path d="M76 128L70 146H108L94 128H76Z" fill="#fef08a" opacity="0.28" />
      {/* Tires */}
      <rect x="6" y="24" width="13" height="28" rx="4" fill="#020617" />
      <rect x="93" y="24" width="13" height="28" rx="4" fill="#020617" />
      <rect x="5" y="84" width="14" height="32" rx="5" fill="#020617" />
      <rect x="93" y="84" width="14" height="32" rx="5" fill="#020617" />
      {/* Side mirrors */}
      <rect x="10" y="64" width="9" height="6" rx="3" fill={palette.dark} />
      <rect x="93" y="64" width="9" height="6" rx="3" fill={palette.dark} />
      {/* Chassis shadow */}
      <rect x="16" y="8" width="80" height="126" rx="22" fill="#020617" opacity="0.38" />
      {/* Rear wing (top edge, facing horizon) */}
      <rect x="20" y="6" width="72" height="9" rx="4" fill="#0f172a" stroke={palette.glow} strokeWidth="1.5" />
      {/* Main body facing down */}
      <path
        d="M27 14H85C92 14 96 22 96 34V96C96 118 84 130 56 130C28 130 16 118 16 96V34C16 22 20 14 27 14Z"
        fill={palette.body}
        stroke={palette.dark}
        strokeWidth="3"
      />
      {/* Racing stripe */}
      <rect x="49" y="14" width="14" height="114" fill={palette.stripe} opacity="0.88" />
      {/* Roof */}
      <rect x="28" y="28" width="56" height="34" rx="11" fill={palette.dark} />
      {/* Front windshield (bottom half of cabin facing player) */}
      <path d="M26 64H86L82 90H30L26 64Z" fill="#0f172a" stroke="#e2e8f0" strokeWidth="1.8" />
      <path d="M33 67L48 67L41 87L32 87L33 67Z" fill="#ffffff" opacity="0.22" />
      {/* Front hood grille & headlights */}
      <rect x="38" y="114" width="36" height="8" rx="4" fill="#0f172a" />
      <rect x="22" y="115" width="16" height="7" rx="3.5" fill="#fef08a" />
      <rect x="74" y="115" width="16" height="7" rx="3.5" fill="#fef08a" />
    </svg>
  );
};

/** Rear-facing hero player race car (driving UP the track). */
const PlayerCarGraphic = ({ boosting }: { boosting: boolean }) => (
  <svg
    className={`car-player-svg${boosting ? " is-boosting" : ""}`}
    viewBox="0 0 116 156"
    fill="none"
    aria-hidden="true"
    focusable="false"
  >
    {/* Headlight beams projecting forward */}
    <path d="M28 18L10 0H44L38 18H28Z" fill="#e0f2fe" opacity="0.24" />
    <path d="M78 18L72 0H106L88 18H78Z" fill="#e0f2fe" opacity="0.24" />
    {/* Nitro exhaust flames */}
    <g className="car-player-flames">
      <path d="M38 130L45 155L52 130Z" fill="#38bdf8" />
      <path d="M41 130L45 147L49 130Z" fill="#fef08a" />
      <path d="M64 130L71 155L78 130Z" fill="#38bdf8" />
      <path d="M67 130L71 147L75 130Z" fill="#fef08a" />
    </g>
    {/* Tires */}
    <rect x="5" y="28" width="14" height="28" rx="5" fill="#020617" />
    <rect x="97" y="28" width="14" height="28" rx="5" fill="#020617" />
    <rect x="4" y="88" width="15" height="34" rx="5" fill="#020617" />
    <rect x="97" y="88" width="15" height="34" rx="5" fill="#020617" />
    {/* Body */}
    <path
      d="M30 20C33 12 44 8 58 8C72 8 83 12 86 20L96 58V114C96 125 87 131 74 131H42C29 131 20 125 20 114V58L30 20Z"
      fill="#f8fafc"
      stroke="#0284c7"
      strokeWidth="3.2"
    />
    {/* Blue racing livery */}
    <rect x="47" y="10" width="8" height="119" fill="#0ea5e9" />
    <rect x="61" y="10" width="8" height="119" fill="#06b6d4" />
    {/* Headlights */}
    <rect x="27" y="15" width="13" height="5" rx="2.5" fill="#fef08a" />
    <rect x="76" y="15" width="13" height="5" rx="2.5" fill="#fef08a" />
    {/* Tinted canopy */}
    <path d="M34 50C39 42 48 39 58 39C68 39 77 42 82 50L79 84C74 90 67 92 58 92C49 92 42 90 37 84L34 50Z" fill="#0f172a" stroke="#38bdf8" strokeWidth="2" />
    <path d="M40 52L53 48L47 74L39 74L40 52Z" fill="#38bdf8" opacity="0.3" />
    {/* Carbon spoiler & taillights */}
    <rect x="18" y="116" width="80" height="10" rx="4" fill="#0f172a" stroke="#38bdf8" strokeWidth="2" />
    <rect x="24" y="126" width="15" height="5" rx="2.5" fill="#ef4444" />
    <rect x="77" y="126" width="15" height="5" rx="2.5" fill="#ef4444" />
  </svg>
);

const MCQWithGame = ({
  questionKey,
  sessionKey,
  questionLabel,
  options,
  correctAnswer,
  feedback,
  selectedOption,
  correctScore,
  wrongScore,
  durationMs,
  progressLabel,
  timerLabel,
  questionNumber,
  totalQuestions,
  remainingQuestions,
  progressPercent,
  difficultyLabel,
  bestScore: bestScoreProp,
  disabled = false,
  finalSubmitReady,
  canFinalizeTest,
  onSelectOption,
  onFinalSubmit,
  onChangeGame,
  onRestartGame,
  onPauseChange,
}: MCQWithGameProps) => {
  const [phase, setPhase] = useState<CarGamePhase>("READY");
  const [playerLane, setPlayerLane] = useState(1);
  const [boosting, setBoosting] = useState(false);
  const [collidedLane, setCollidedLane] = useState<number | null>(null);
  const [showRestartConfirm, setShowRestartConfirm] = useState(false);
  const [showExitConfirm, setShowExitConfirm] = useState(false);
  const [soundEnabled, setSoundEnabled] = useState(() => getSettings().sound);
  const [streak, setStreak] = useState(0);
  const [scorePopId, setScorePopId] = useState(0);
  const [storedBest, setStoredBest] = useState(() => loadCarGameBestScore());

  const viewportRef = useRef<HTMLDivElement | null>(null);
  const roadRef = useRef<HTMLDivElement | null>(null);
  const curbLeftRef = useRef<HTMLDivElement | null>(null);
  const curbRightRef = useRef<HTMLDivElement | null>(null);
  const oncomingRefs = useRef<Array<HTMLDivElement | null>>([]);
  const playerAnchorRef = useRef<HTMLDivElement | null>(null);
  const trackHeightRef = useRef(420);
  const playerHeightRef = useRef(110);
  const oncomingHeightRef = useRef(104);

  const phaseRef = useRef<CarGamePhase>("READY");
  const pausedFromPhaseRef = useRef<CarGamePhase>("RUNNING");
  const laneRef = useRef(1);
  const carXRef = useRef<number>(MCQ_GAME_LANE_X[1]);
  const steerBankRef = useRef(0);
  const gateZRef = useRef<number>(MCQ_GAME_GATE_START_Z);
  const waveElapsedMsRef = useRef(0);
  const roadOffsetRef = useRef(0);
  const curbOffsetRef = useRef(0);
  const speedMultiplierRef = useRef(MCQ_GAME_BASE_SPEED_MULTIPLIER);
  const boostHeldRef = useRef(false);
  const lastTimestampRef = useRef<number | null>(null);
  const frameRef = useRef<number | null>(null);

  const submittedRef = useRef(false);
  const collisionConsumedRef = useRef(false);
  const finalSubmitInvokedRef = useRef(false);
  const hasStartedRef = useRef(false);
  const activeQuestionKeyRef = useRef(String(questionKey));
  const activeSessionKeyRef = useRef(String(sessionKey ?? "default"));
  const previousFeedbackRef = useRef<"correct" | "wrong" | null>(feedback);
  const exitOpenedFromPausedRef = useRef(false);
  const swipeStartRef = useRef<{ pointerId: number; x: number; y: number } | null>(null);
  const steerHoldPointerRef = useRef<{ pointerId: number; direction: -1 | 1 } | null>(null);
  const boostPointerIdRef = useRef<number | null>(null);
  const lastSteerPointerAtRef = useRef(0);
  const repeatTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const repeatIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const transitionTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const reducedMotionRef = useRef(false);
  const racingAudioRef = useRef<RacingAudioController | null>(null);

  const disabledRef = useRef(disabled || finalSubmitReady);
  const feedbackRef = useRef(feedback);
  const durationMsRef = useRef(durationMs);
  const onSelectOptionRef = useRef(onSelectOption);
  const onFinalSubmitRef = useRef(onFinalSubmit);
  const onPauseChangeRef = useRef(onPauseChange);
  const onChangeGameRef = useRef(onChangeGame);
  const onRestartGameRef = useRef(onRestartGame);
  const applyTransformsRef = useRef<() => void>(() => {});
  const scheduleFrameRef = useRef<() => void>(() => {});

  disabledRef.current = disabled || finalSubmitReady;
  feedbackRef.current = feedback;
  durationMsRef.current = durationMs;
  onSelectOptionRef.current = onSelectOption;
  onFinalSubmitRef.current = onFinalSubmit;
  onPauseChangeRef.current = onPauseChange;
  onChangeGameRef.current = onChangeGame;
  onRestartGameRef.current = onRestartGame;

  const safeOptions = useMemo(() => (Array.isArray(options) ? options.slice(0, 4) : []), [options]);
  const gateMappings = useMemo(
    () => createMCQGateMappings(questionKey, safeOptions.map((option) => option.value)),
    [questionKey, safeOptions],
  );
  const gateMappingsRef = useRef(gateMappings);
  gateMappingsRef.current = gateMappings;

  const correctLane = useMemo(
    () => safeOptions.findIndex((option) => String(option.value).trim() === String(correctAnswer).trim()),
    [safeOptions, correctAnswer],
  );
  const resolvedCorrectDisplay = useMemo(() => {
    if (correctLane >= 0 && safeOptions[correctLane]?.label !== undefined) {
      return safeOptions[correctLane]!.label;
    }
    return String(correctAnswer ?? "");
  }, [correctLane, safeOptions, correctAnswer]);

  const hasValidOptions = safeOptions.length > 0 && gateMappings.length > 0;
  const level = getCarGameLevel(correctScore);
  const displayedBestScore = Math.max(storedBest, bestScoreProp ?? 0, correctScore);
  const activeCollisionLane = selectedOption !== null ? selectedOption : collidedLane;
  const isLowTime = Boolean(timerLabel && /^00:0[0-5]$|^[0-3]s$/.test(timerLabel.trim()));

  const computedProgress = useMemo(() => {
    if (typeof progressPercent === "number" && Number.isFinite(progressPercent)) {
      return Math.min(100, Math.max(0, progressPercent));
    }
    if (typeof totalQuestions === "number" && totalQuestions > 0 && typeof questionNumber === "number") {
      return Math.min(100, Math.max(0, Math.round(((questionNumber - (feedback ? 0 : 1)) / totalQuestions) * 100)));
    }
    return undefined;
  }, [progressPercent, totalQuestions, questionNumber, feedback]);

  const clearSteerRepeat = useCallback(() => {
    if (repeatTimeoutRef.current !== null) {
      clearTimeout(repeatTimeoutRef.current);
      repeatTimeoutRef.current = null;
    }
    if (repeatIntervalRef.current !== null) {
      clearInterval(repeatIntervalRef.current);
      repeatIntervalRef.current = null;
    }
    steerHoldPointerRef.current = null;
  }, []);

  const clearTransitionTimer = useCallback(() => {
    if (transitionTimerRef.current !== null) {
      clearTimeout(transitionTimerRef.current);
      transitionTimerRef.current = null;
    }
  }, []);

  const cancelFrame = useCallback(() => {
    if (frameRef.current !== null && typeof window.cancelAnimationFrame === "function") {
      window.cancelAnimationFrame(frameRef.current);
    }
    frameRef.current = null;
    lastTimestampRef.current = null;
  }, []);

  const setBoostState = useCallback((active: boolean) => {
    boostHeldRef.current = active;
    setBoosting((previous) => (previous === active ? previous : active));
  }, []);

  const releaseAllDriveInputs = useCallback(() => {
    clearSteerRepeat();
    swipeStartRef.current = null;
    boostPointerIdRef.current = null;
    setBoostState(false);
  }, [clearSteerRepeat, setBoostState]);

  const setGamePhase = useCallback((next: CarGamePhase) => {
    phaseRef.current = next;
    setPhase((previous) => (previous === next ? previous : next));
  }, []);

  const movePlayerLane = useCallback((direction: -1 | 1) => {
    if (
      !isActivePlayPhase(phaseRef.current) ||
      disabledRef.current ||
      submittedRef.current ||
      feedbackRef.current !== null ||
      finalSubmitReady
    ) return;

    const nextLane = clampMCQGameLane(laneRef.current, direction);
    if (nextLane === laneRef.current) return;
    laneRef.current = nextLane;
    setPlayerLane(nextLane);
    if (reducedMotionRef.current) {
      carXRef.current = MCQ_GAME_LANE_X[nextLane];
      steerBankRef.current = 0;
    }
    setGamePhase("PLAYER_MOVING");
    racingAudioRef.current?.unlock();
    playSwipe();
    applyTransformsRef.current();
  }, [finalSubmitReady, setGamePhase]);

  const commitCollisionAnswer = useCallback((mappingIndex: number, contactTimestampMs: number) => {
    const mapping = gateMappingsRef.current[mappingIndex];
    if (
      !mapping ||
      mapping.questionId !== activeQuestionKeyRef.current ||
      !isActivePlayPhase(phaseRef.current) ||
      disabledRef.current ||
      submittedRef.current ||
      collisionConsumedRef.current ||
      feedbackRef.current !== null
    ) return;

    const questionKeyAtHit = activeQuestionKeyRef.current;
    const previousPhase = phaseRef.current;
    collisionConsumedRef.current = true;
    submittedRef.current = true;
    releaseAllDriveInputs();
    setCollidedLane(mapping.laneIndex);
    setGamePhase("ANSWER_COLLISION");
    cancelFrame();
    applyTransformsRef.current();

    const releaseRejectedCommit = () => {
      if (activeQuestionKeyRef.current !== questionKeyAtHit || feedbackRef.current !== null) return;
      collisionConsumedRef.current = false;
      submittedRef.current = false;
      setCollidedLane(null);
      setGamePhase(previousPhase === "PLAYER_MOVING" ? "RUNNING" : previousPhase);
      scheduleFrameRef.current();
    };

    try {
      const accepted = onSelectOptionRef.current(
        mapping.laneIndex,
        mapping.optionValue,
        mapping.gateId,
        contactTimestampMs,
      );
      if (accepted === false) releaseRejectedCommit();
    } catch (error) {
      releaseRejectedCommit();
      throw error;
    }
  }, [cancelFrame, releaseAllDriveInputs, setGamePhase]);

  // Apply GPU-composited transforms directly to DOM nodes (zero per-frame React renders).
  const applyTransforms = useCallback(() => {
    const trackH = Math.max(220, trackHeightRef.current);
    const road = roadRef.current;
    if (road) {
      road.style.backgroundPositionY = `${roadOffsetRef.current.toFixed(1)}px`;
    }
    const curbOffset = `${curbOffsetRef.current.toFixed(1)}px`;
    if (curbLeftRef.current) curbLeftRef.current.style.backgroundPositionY = curbOffset;
    if (curbRightRef.current) curbRightRef.current.style.backgroundPositionY = curbOffset;

    // Position the player car smoothly across the 4 lanes near the bottom.
    const playerEl = playerAnchorRef.current;
    if (playerEl) {
      const minX = MCQ_GAME_LANE_X[0];
      const maxX = MCQ_GAME_LANE_X[3];
      const normX = (carXRef.current - minX) / (maxX - minX); // 0..1 across lane centers
      const centerPct = LANE_CENTER_PCT[0] + normX * (LANE_CENTER_PCT[3] - LANE_CENTER_PCT[0]);
      const boostLift = phaseRef.current === "CORRECT" ? -18 : 0;
      playerEl.style.transform = `translate3d(calc(${centerPct.toFixed(2)}% - 50%), ${boostLift}px, 0) rotate(${steerBankRef.current.toFixed(1)}deg)`;
    }

    // Position all 4 oncoming answer cars driving DOWN toward the player's front bumper.
    const progress = (gateZRef.current - MCQ_GAME_GATE_START_Z) / MCQ_GAME_TRAVEL_DISTANCE;
    const clampedVisual = Math.max(0, Math.min(1.24, progress));
    const startY = 8;
    const bumperContactY = Math.max(
      startY + 48,
      trackH - 10 - playerHeightRef.current - oncomingHeightRef.current * 0.78,
    );
    const yPx = startY + (bumperContactY - startY) * clampedVisual;
    const scale = 0.72 + Math.min(1.06, clampedVisual) * 0.28;
    const perspectiveSpread = 0.86 + Math.min(1, clampedVisual) * 0.14;
    const fadeOpacity = clampedVisual > 1.08 ? Math.max(0, 1 - (clampedVisual - 1.08) / 0.14) : 1;

    for (let index = 0; index < 4; index += 1) {
      const el = oncomingRefs.current[index];
      if (!el) continue;
      const basePct = LANE_CENTER_PCT[index];
      const lanePct = 50 + (basePct - 50) * perspectiveSpread;
      el.style.transform = `translate3d(calc(${lanePct.toFixed(2)}% - 50%), ${yPx.toFixed(1)}px, 0) scale(${scale.toFixed(3)})`;
      el.style.opacity = fadeOpacity.toFixed(2);
    }
  }, []);
  applyTransformsRef.current = applyTransforms;

  // Main physics + swept collision loop.
  useEffect(() => {
    reducedMotionRef.current =
      typeof window !== "undefined" &&
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    const animate = (timestamp: number) => {
      frameRef.current = null;
      if (!isActivePlayPhase(phaseRef.current) || document.hidden || feedbackRef.current !== null) {
        lastTimestampRef.current = null;
        return;
      }

      const previousTimestamp = lastTimestampRef.current;
      const rawDelta = previousTimestamp === null ? 0 : Math.max(0, timestamp - previousTimestamp);
      const deltaMs = Math.min(MAX_FRAME_DELTA_MS, rawDelta);
      lastTimestampRef.current = timestamp;

      // Speed control (cruising vs held BOOST button / ArrowUp).
      const previousSpeed = speedMultiplierRef.current;
      const nextSpeed = advanceMCQGameSpeed(
        previousSpeed,
        deltaMs,
        boostHeldRef.current,
      );
      const clampedSpeed = Math.min(MAX_BOOST_SPEED, nextSpeed);
      speedMultiplierRef.current = clampedSpeed;
      const averageSpeed = (previousSpeed + clampedSpeed) / 2;
      racingAudioRef.current?.update(clampedSpeed, boostHeldRef.current);

      // Smooth player lateral lane motion.
      const previousCarX = carXRef.current;
      const targetCarX = MCQ_GAME_LANE_X[laneRef.current];
      const alpha = reducedMotionRef.current ? 1 : 1 - Math.exp(-deltaMs / 52);
      let nextCarX = previousCarX + (targetCarX - previousCarX) * alpha;
      if (Math.abs(targetCarX - nextCarX) < 0.02) nextCarX = targetCarX;
      carXRef.current = nextCarX;

      const desiredBank = deltaMs > 0
        ? Math.max(-10, Math.min(10, (nextCarX - previousCarX) * 18))
        : 0;
      steerBankRef.current += (desiredBank - steerBankRef.current) * (reducedMotionRef.current ? 1 : 1 - Math.exp(-deltaMs / 60));
      if (Math.abs(targetCarX - nextCarX) < 0.02 && phaseRef.current === "PLAYER_MOVING") {
        steerBankRef.current = 0;
        setGamePhase("RUNNING");
      }

      // Advance road markings synchronized to live speed.
      if (!reducedMotionRef.current) {
        const scrollStep = deltaMs * ROAD_SCROLL_PX_PER_MS * averageSpeed;
        roadOffsetRef.current = (roadOffsetRef.current + scrollStep) % ROAD_LOOP_PX;
        curbOffsetRef.current = (curbOffsetRef.current + scrollStep) % CURB_LOOP_PX;
      }

      // Advance all four oncoming answer cars together toward the player bumper.
      const travelMs = Math.max(
        MIN_TRAVEL_DURATION_MS,
        resolveMCQGameGateTravelDurationMs(durationMsRef.current) * LANE_TRAVEL_TIME_FRACTION,
      );
      const previousGateZ = gateZRef.current;
      const nextWaveElapsed = waveElapsedMsRef.current + rawDelta * averageSpeed;
      const nextGateZ = MCQ_GAME_GATE_START_Z + MCQ_GAME_TRAVEL_DISTANCE * (nextWaveElapsed / travelMs);
      waveElapsedMsRef.current = nextWaveElapsed;
      gateZRef.current = nextGateZ;

      // Swept AABB collision test against every oncoming car.
      if (
        isActivePlayPhase(phaseRef.current) &&
        !disabledRef.current &&
        !feedbackRef.current &&
        !submittedRef.current &&
        !collisionConsumedRef.current &&
        nextGateZ > previousGateZ
      ) {
        const travelDelta = nextGateZ - previousGateZ;
        const crossingFraction =
          previousGateZ < MCQ_GAME_COLLISION_Z && nextGateZ >= MCQ_GAME_COLLISION_Z
            ? Math.min(1, Math.max(0, (MCQ_GAME_COLLISION_Z - previousGateZ) / travelDelta))
            : 0;
        let hitLaneIndex = -1;
        let closestDist = Number.POSITIVE_INFINITY;
        const carXAtCrossing = previousCarX + (nextCarX - previousCarX) * crossingFraction;

        for (let i = 0; i < gateMappingsRef.current.length; i += 1) {
          const mapping = gateMappingsRef.current[i];
          if (!mapping || mapping.questionId !== activeQuestionKeyRef.current) continue;
          const collided = detectSweptGateCollision({
            previousGateZ,
            gateZ: nextGateZ,
            collisionZ: MCQ_GAME_COLLISION_Z,
            previousCarX,
            carX: nextCarX,
            gateX: MCQ_GAME_LANE_X[mapping.laneIndex],
            carHalfWidth: MCQ_GAME_CAR_HALF_WIDTH,
            gateHalfWidth: MCQ_GAME_GATE_HALF_WIDTH,
          });
          if (!collided) continue;
          const dist = Math.abs(carXAtCrossing - MCQ_GAME_LANE_X[mapping.laneIndex]);
          if (dist < closestDist) {
            closestDist = dist;
            hitLaneIndex = i;
          }
        }

        if (hitLaneIndex >= 0) {
          const contactTimestampMs = (previousTimestamp ?? timestamp) + rawDelta * crossingFraction;
          applyTransforms();
          commitCollisionAnswer(hitLaneIndex, contactTimestampMs);
          return;
        }
      }

      // If player slipped between cars and the wave cleared the bumper, send a fresh pass.
      if (nextGateZ >= MCQ_GAME_COLLISION_Z + MCQ_GAME_GATE_CLEARANCE_Z) {
        waveElapsedMsRef.current = 0;
        gateZRef.current = MCQ_GAME_GATE_START_Z;
      }

      applyTransforms();
      if (isActivePlayPhase(phaseRef.current) && !document.hidden && typeof window.requestAnimationFrame === "function") {
        frameRef.current = window.requestAnimationFrame(animate);
      }
    };

    const scheduleFrame = () => {
      if (
        frameRef.current === null &&
        !document.hidden &&
        isActivePlayPhase(phaseRef.current) &&
        typeof window.requestAnimationFrame === "function"
      ) {
        frameRef.current = window.requestAnimationFrame(animate);
      }
    };
    scheduleFrameRef.current = scheduleFrame;

    if (isActivePlayPhase(phaseRef.current)) {
      applyTransforms();
      scheduleFrame();
    }

    return () => {
      cancelFrame();
      scheduleFrameRef.current = () => {};
    };
  }, [applyTransforms, cancelFrame, commitCollisionAnswer, setGamePhase]);

  // Measure track viewport height for smooth GPU positioning (never inside rAF).
  useEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport) return;
    const measure = () => {
      const rect = viewport.getBoundingClientRect();
      if (rect.height > 120) trackHeightRef.current = rect.height;
      const pRect = playerAnchorRef.current?.getBoundingClientRect();
      if (pRect && pRect.height > 30) playerHeightRef.current = pRect.height;
      const oRect = oncomingRefs.current[0]?.getBoundingClientRect();
      if (oRect && oRect.height > 30) oncomingHeightRef.current = oRect.height;
      applyTransformsRef.current();
    };
    measure();
    let observer: ResizeObserver | undefined;
    if (typeof ResizeObserver !== "undefined") {
      observer = new ResizeObserver(measure);
      observer.observe(viewport);
    }
    window.addEventListener("resize", measure);
    window.addEventListener("orientationchange", measure);
    return () => {
      observer?.disconnect();
      window.removeEventListener("resize", measure);
      window.removeEventListener("orientationchange", measure);
    };
  }, [phase]);

  // Audio lifecycle + global Sound setting synchronization.
  useEffect(() => {
    const controller = createRacingAudioController(MCQ_GAME_BASE_SPEED_MULTIPLIER, MAX_BOOST_SPEED);
    racingAudioRef.current = controller;
    const syncSound = () => setSoundEnabled(getSettings().sound);
    window.addEventListener("settings-updated", syncSound);
    return () => {
      window.removeEventListener("settings-updated", syncSound);
      controller.dispose();
      if (racingAudioRef.current === controller) racingAudioRef.current = null;
    };
  }, []);

  // Pause Quiz Engine timer while on the Start Screen (`READY`) and clean up timers on unmount.
  useEffect(() => {
    onPauseChangeRef.current?.(true);
    setStoredBest(loadCarGameBestScore());
    return () => {
      clearTransitionTimer();
      releaseAllDriveInputs();
      cancelFrame();
      if (phaseRef.current === "READY" || phaseRef.current === "PAUSED") {
        onPauseChangeRef.current?.(false);
      }
    };
  }, [cancelFrame, clearTransitionTimer, releaseAllDriveInputs]);

  const setPausedState = useCallback((nextPaused: boolean, force = false) => {
    if (phaseRef.current === "READY" || phaseRef.current === "COMPLETED") return;
    if (nextPaused && !force && (
      disabledRef.current ||
      feedbackRef.current !== null ||
      submittedRef.current ||
      phaseRef.current === "ANSWER_COLLISION"
    )) return;

    const currentlyPaused = phaseRef.current === "PAUSED";
    if (currentlyPaused === nextPaused) return;

    if (nextPaused) {
      clearTransitionTimer();
      releaseAllDriveInputs();
      cancelFrame();
      pausedFromPhaseRef.current = phaseRef.current === "TRANSITIONING" || phaseRef.current === "PLAYER_MOVING"
        ? "RUNNING"
        : phaseRef.current;
      setGamePhase("PAUSED");
      racingAudioRef.current?.pause();
      onPauseChangeRef.current?.(true);
      return;
    }

    if (document.hidden) return;
    const resumePhase: CarGamePhase = feedbackRef.current
      ? (feedbackRef.current === "correct" ? "CORRECT" : "INCORRECT")
      : submittedRef.current
        ? "ANSWER_COLLISION"
        : pausedFromPhaseRef.current === "PAUSED"
          ? "RUNNING"
          : pausedFromPhaseRef.current;
    setGamePhase(resumePhase);
    racingAudioRef.current?.resume();
    void setGameImmersiveMode(true);
    onPauseChangeRef.current?.(false);
    applyTransformsRef.current();
    if (isActivePlayPhase(resumePhase)) scheduleFrameRef.current();
  }, [cancelFrame, clearTransitionTimer, releaseAllDriveInputs, setGamePhase]);

  // Immersive full-screen lock + safe background auto-pause.
  useEffect(() => {
    const previousHtmlOverflow = document.documentElement.style.overflow;
    const previousBodyOverflow = document.body.style.overflow;
    const previousOverscroll = document.body.style.overscrollBehavior;
    document.documentElement.style.overflow = "hidden";
    document.body.style.overflow = "hidden";
    document.body.style.overscrollBehavior = "none";

    const handleBlur = () => {
      releaseAllDriveInputs();
      if (hasStartedRef.current && phaseRef.current !== "COMPLETED") {
        setPausedState(true, true);
      }
    };
    const handleFocus = () => {
      if (!document.hidden && isActivePlayPhase(phaseRef.current)) {
        racingAudioRef.current?.resume();
      }
    };
    const handleVisibility = () => {
      if (document.hidden) {
        releaseAllDriveInputs();
        if (hasStartedRef.current && phaseRef.current !== "COMPLETED") {
          setPausedState(true, true);
        } else {
          racingAudioRef.current?.pause();
        }
        return;
      }
      if (hasStartedRef.current && phaseRef.current !== "PAUSED" && phaseRef.current !== "READY") {
        void setGameImmersiveMode(true);
        racingAudioRef.current?.resume();
      }
    };

    window.addEventListener("blur", handleBlur);
    window.addEventListener("focus", handleFocus);
    document.addEventListener("visibilitychange", handleVisibility);
    void setGameImmersiveMode(true);

    return () => {
      window.removeEventListener("blur", handleBlur);
      window.removeEventListener("focus", handleFocus);
      document.removeEventListener("visibilitychange", handleVisibility);
      void setGameImmersiveMode(false);
      document.documentElement.style.overflow = previousHtmlOverflow;
      document.body.style.overflow = previousBodyOverflow;
      document.body.style.overscrollBehavior = previousOverscroll;
    };
  }, [releaseAllDriveInputs, setPausedState]);

  // Reset oncoming cars & collision locks on every new question or session.
  useLayoutEffect(() => {
    const nextQuestionKey = String(questionKey);
    const nextSessionKey = String(sessionKey ?? "default");
    const questionChanged = activeQuestionKeyRef.current !== nextQuestionKey;
    const sessionChanged = activeSessionKeyRef.current !== nextSessionKey;
    if (!questionChanged && !sessionChanged) return;

    clearTransitionTimer();
    cancelFrame();
    activeQuestionKeyRef.current = nextQuestionKey;
    submittedRef.current = false;
    collisionConsumedRef.current = false;
    finalSubmitInvokedRef.current = false;
    gateZRef.current = MCQ_GAME_GATE_START_Z;
    waveElapsedMsRef.current = 0;
    lastTimestampRef.current = null;
    setCollidedLane(null);

    if (sessionChanged) {
      activeSessionKeyRef.current = nextSessionKey;
      releaseAllDriveInputs();
      laneRef.current = 1;
      carXRef.current = MCQ_GAME_LANE_X[1];
      steerBankRef.current = 0;
      speedMultiplierRef.current = MCQ_GAME_BASE_SPEED_MULTIPLIER;
      roadOffsetRef.current = 0;
      curbOffsetRef.current = 0;
      setPlayerLane(1);
      setStreak(0);
      setScorePopId(0);
      setShowExitConfirm(false);
      setShowRestartConfirm(false);
      exitOpenedFromPausedRef.current = false;
      setStoredBest(loadCarGameBestScore());
      if (hasStartedRef.current && !document.hidden) {
        setGamePhase("RUNNING");
        onPauseChangeRef.current?.(false);
        applyTransformsRef.current();
        scheduleFrameRef.current();
      } else {
        setGamePhase("READY");
        onPauseChangeRef.current?.(true);
      }
      return;
    }

    if (!hasStartedRef.current || phaseRef.current === "READY") return;
    if (document.hidden || phaseRef.current === "PAUSED") {
      pausedFromPhaseRef.current = "RUNNING";
      setGamePhase("PAUSED");
      return;
    }
    if (finalSubmitReady) {
      setGamePhase("COMPLETED");
      return;
    }

    // Brief transition window clears any leftover collision/input before spawning next cars.
    setBoostState(false);
    setGamePhase("TRANSITIONING");
    applyTransformsRef.current();
    transitionTimerRef.current = setTimeout(() => {
      transitionTimerRef.current = null;
      if (phaseRef.current === "TRANSITIONING" && !feedbackRef.current && !finalSubmitReady) {
        setGamePhase("RUNNING");
        applyTransformsRef.current();
        scheduleFrameRef.current();
      }
    }, TRANSITION_GUARD_MS);
  }, [
    questionKey,
    sessionKey,
    finalSubmitReady,
    cancelFrame,
    clearTransitionTimer,
    releaseAllDriveInputs,
    setBoostState,
    setGamePhase,
  ]);

  // Synchronize visual phase, streak, and boost effects with Quiz Engine feedback.
  useEffect(() => {
    const previous = previousFeedbackRef.current;
    previousFeedbackRef.current = feedback;

    if (finalSubmitReady && !feedback) {
      clearTransitionTimer();
      releaseAllDriveInputs();
      cancelFrame();
      setGamePhase("COMPLETED");
      racingAudioRef.current?.pause();
      return;
    }
    if (!feedback) return;

    clearTransitionTimer();
    releaseAllDriveInputs();
    cancelFrame();
    submittedRef.current = true;
    collisionConsumedRef.current = true;
    const nextPhase: CarGamePhase = feedback === "correct" ? "CORRECT" : "INCORRECT";
    if (phaseRef.current !== "PAUSED") {
      setGamePhase(nextPhase);
    } else {
      pausedFromPhaseRef.current = nextPhase;
    }
    applyTransformsRef.current();

    if (previous !== feedback) {
      if (feedback === "correct") {
        setStreak((current) => current + 1);
        setScorePopId((current) => current + 1);
        playCarBoost();
      } else {
        setStreak(0);
      }
    }
  }, [feedback, finalSubmitReady, cancelFrame, clearTransitionTimer, releaseAllDriveInputs, setGamePhase]);

  const startRace = useCallback(() => {
    if (phaseRef.current !== "READY" && phaseRef.current !== "RESTARTING") return;
    clearTransitionTimer();
    hasStartedRef.current = true;
    submittedRef.current = false;
    collisionConsumedRef.current = false;
    finalSubmitInvokedRef.current = false;
    gateZRef.current = MCQ_GAME_GATE_START_Z;
    waveElapsedMsRef.current = 0;
    lastTimestampRef.current = null;
    speedMultiplierRef.current = MCQ_GAME_BASE_SPEED_MULTIPLIER;
    setCollidedLane(null);
    setShowExitConfirm(false);
    setShowRestartConfirm(false);
    racingAudioRef.current?.unlock();
    playCarStart();
    if (finalSubmitReady) {
      setGamePhase("COMPLETED");
      return;
    }
    const nextPhase: CarGamePhase = feedbackRef.current
      ? (feedbackRef.current === "correct" ? "CORRECT" : "INCORRECT")
      : "RUNNING";
    setGamePhase(nextPhase);
    onPauseChangeRef.current?.(false);
    void setGameImmersiveMode(true);
    applyTransformsRef.current();
    if (isActivePlayPhase(nextPhase)) scheduleFrameRef.current();
  }, [clearTransitionTimer, finalSubmitReady, setGamePhase]);

  const startSteerPointer = (event: ReactPointerEvent<HTMLButtonElement>, direction: -1 | 1) => {
    if (typeof event.button === "number" && event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();
    clearSteerRepeat();
    steerHoldPointerRef.current = { pointerId: event.pointerId, direction };
    lastSteerPointerAtRef.current = performance.now();
    movePlayerLane(direction);
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      // Some WebViews skip pointer capture; state remains isolated by pointerId.
    }
    repeatTimeoutRef.current = setTimeout(() => {
      repeatTimeoutRef.current = null;
      if (!steerHoldPointerRef.current || steerHoldPointerRef.current.pointerId !== event.pointerId) return;
      repeatIntervalRef.current = setInterval(() => {
        if (!steerHoldPointerRef.current || !isActivePlayPhase(phaseRef.current)) {
          clearSteerRepeat();
          return;
        }
        movePlayerLane(direction);
      }, HOLD_REPEAT_INTERVAL_MS);
    }, HOLD_REPEAT_DELAY_MS);
  };

  const endSteerPointer = (event: ReactPointerEvent<HTMLButtonElement>) => {
    if (steerHoldPointerRef.current?.pointerId === event.pointerId) {
      clearSteerRepeat();
    }
  };

  const handleSteerClickFallback = (direction: -1 | 1) => {
    if (performance.now() - lastSteerPointerAtRef.current < 450) return;
    movePlayerLane(direction);
  };

  const startBoostPointer = (event: ReactPointerEvent<HTMLButtonElement>) => {
    if (typeof event.button === "number" && event.button !== 0) return;
    if (!isActivePlayPhase(phaseRef.current) || disabledRef.current || submittedRef.current) return;
    event.preventDefault();
    event.stopPropagation();
    boostPointerIdRef.current = event.pointerId;
    racingAudioRef.current?.unlock();
    setBoostState(true);
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      // Ignore unsupported capture.
    }
  };

  const endBoostPointer = (event: ReactPointerEvent<HTMLButtonElement>) => {
    if (boostPointerIdRef.current === event.pointerId) {
      boostPointerIdRef.current = null;
      setBoostState(false);
    }
  };

  const handleTrackPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!isActivePlayPhase(phaseRef.current) || disabledRef.current || submittedRef.current) return;
    if (swipeStartRef.current !== null) return;
    if (!Number.isFinite(event.clientX) || !Number.isFinite(event.clientY)) return;
    swipeStartRef.current = { pointerId: event.pointerId, x: event.clientX, y: event.clientY };
  };

  const handleTrackPointerUp = (event: ReactPointerEvent<HTMLDivElement>) => {
    const start = swipeStartRef.current;
    if (!start || start.pointerId !== event.pointerId) return;
    swipeStartRef.current = null;
    if (!Number.isFinite(event.clientX) || !Number.isFinite(event.clientY)) return;
    const dx = event.clientX - start.x;
    const dy = event.clientY - start.y;
    if (Math.abs(dx) >= SWIPE_THRESHOLD_PX && Math.abs(dx) > Math.abs(dy) * 1.2) {
      movePlayerLane(dx < 0 ? -1 : 1);
    }
  };

  const handleTrackPointerCancel = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (swipeStartRef.current?.pointerId === event.pointerId) {
      swipeStartRef.current = null;
    }
  };

  const submitWholeTest = useCallback(() => {
    if (!canFinalizeTest || disabled || finalSubmitInvokedRef.current) return;
    finalSubmitInvokedRef.current = true;
    racingAudioRef.current?.unlock();
    playClick();
    onFinalSubmitRef.current();
  }, [canFinalizeTest, disabled]);

  const toggleGameSound = useCallback(() => {
    const nextEnabled = !getSettings().sound;
    setSound(nextEnabled);
    setSoundEnabled(nextEnabled);
    if (nextEnabled) {
      racingAudioRef.current?.unlock();
      playClick();
    } else {
      racingAudioRef.current?.pause();
    }
  }, []);

  const requestExitConfirmation = useCallback(() => {
    if (!onChangeGameRef.current) return;
    if (phaseRef.current === "READY") {
      onChangeGameRef.current();
      return;
    }
    exitOpenedFromPausedRef.current = phaseRef.current === "PAUSED";
    setShowRestartConfirm(false);
    if (!exitOpenedFromPausedRef.current) setPausedState(true, true);
    setShowExitConfirm(true);
  }, [setPausedState]);

  const cancelExitConfirmation = useCallback(() => {
    setShowExitConfirm(false);
    if (!exitOpenedFromPausedRef.current) setPausedState(false);
    exitOpenedFromPausedRef.current = false;
  }, [setPausedState]);

  const confirmExitGame = useCallback(() => {
    setShowExitConfirm(false);
    exitOpenedFromPausedRef.current = false;
    onChangeGameRef.current?.();
  }, []);

  const confirmRestartRace = useCallback(() => {
    clearTransitionTimer();
    releaseAllDriveInputs();
    cancelFrame();
    setShowRestartConfirm(false);
    setShowExitConfirm(false);
    laneRef.current = 1;
    carXRef.current = MCQ_GAME_LANE_X[1];
    steerBankRef.current = 0;
    gateZRef.current = MCQ_GAME_GATE_START_Z;
    waveElapsedMsRef.current = 0;
    roadOffsetRef.current = 0;
    curbOffsetRef.current = 0;
    speedMultiplierRef.current = MCQ_GAME_BASE_SPEED_MULTIPLIER;
    submittedRef.current = false;
    collisionConsumedRef.current = false;
    finalSubmitInvokedRef.current = false;
    hasStartedRef.current = true;
    setPlayerLane(1);
    setCollidedLane(null);
    setStreak(0);
    setGamePhase("RESTARTING");
    onPauseChangeRef.current?.(false);
    onRestartGameRef.current?.();
    setGamePhase("RUNNING");
    applyTransformsRef.current();
    scheduleFrameRef.current();
  }, [cancelFrame, clearTransitionTimer, releaseAllDriveInputs, setGamePhase]);

  const handleStageKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (phaseRef.current === "READY") {
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        startRace();
      }
      return;
    }
    if (event.key === "Escape" || event.key.toLowerCase() === "p") {
      if (phaseRef.current !== "COMPLETED") {
        event.preventDefault();
        setPausedState(phaseRef.current !== "PAUSED");
      }
      return;
    }
    if (event.key.toLowerCase() === "m") {
      event.preventDefault();
      toggleGameSound();
      return;
    }
    if (!isActivePlayPhase(phaseRef.current)) return;

    if (event.key === "ArrowLeft" || event.key.toLowerCase() === "a") {
      event.preventDefault();
      movePlayerLane(-1);
    } else if (event.key === "ArrowRight" || event.key.toLowerCase() === "d") {
      event.preventDefault();
      movePlayerLane(1);
    } else if (event.key === "ArrowUp" || event.key.toLowerCase() === "w" || event.key === " ") {
      event.preventDefault();
      setBoostState(true);
    }
  };

  const handleStageKeyUp = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (event.key === "ArrowUp" || event.key.toLowerCase() === "w" || event.key === " ") {
      setBoostState(false);
    }
  };

  const controlsDisabled = !isActivePlayPhase(phase) || disabled || !!feedback || finalSubmitReady;
  const stageClass = [
    "car-game-stage",
    isActivePlayPhase(phase) ? "is-racing" : "",
    phase === "CORRECT" ? "is-correct-boost" : "",
    phase === "INCORRECT" ? "is-wrong-hit" : "",
    phase === "PAUSED" || phase === "COMPLETED" ? "is-paused" : "",
    boosting ? "is-boosting" : "",
  ].filter(Boolean).join(" ");

  const statusAnnouncement =
    phase === "READY"
      ? "Math Racer ready. Press Play Game to start driving."
      : phase === "PAUSED"
        ? "Race paused."
        : phase === "COMPLETED"
          ? "Race complete."
          : phase === "CORRECT"
            ? "Correct answer collision! Speed boost active."
            : phase === "INCORRECT"
              ? selectedOption === null
                ? `Time's up. Correct answer is ${String(correctAnswer)}.`
                : `Incorrect answer. Correct answer is ${String(correctAnswer)}.`
              : phase === "ANSWER_COLLISION"
                ? "Car collision recorded."
                : `Lane ${playerLane + 1} of 4`;

  return (
    <section
      className="mcq-game-shell car-game-shell"
      aria-label="Math Racer Lane Racing Game"
      data-testid="mcq-game-fullscreen"
      data-phase={phase}
      data-player-lane={playerLane}
    >
      <div
        className={stageClass}
        tabIndex={0}
        role="region"
        aria-label="Four-lane racing track; move left and right to collide with the correct oncoming answer car"
        data-swipe-ignore-app-section="true"
        data-swipe-ignore-back="true"
        onKeyDown={handleStageKeyDown}
        onKeyUp={handleStageKeyUp}
        onContextMenu={(event) => event.preventDefault()}
      >
        {/* Live Racing HUD */}
        <header className="car-game-hud" aria-label="Racing HUD">
          <div className="car-game-hud-row">
            {onChangeGame && (
              <button
                type="button"
                className="car-hud-btn car-hud-btn--exit"
                aria-label="Back to MCQ Games"
                onClick={requestExitConfirmation}
                disabled={phase !== "READY" && (disabled || finalSubmitReady)}
              >
                <ArrowLeft size={16} aria-hidden="true" />
                <span className="car-hud-btn-text">Games</span>
              </button>
            )}

            <div className="car-hud-metrics">
              <div className="car-hud-chip car-hud-chip--score" aria-label={`Score ${correctScore}`}>
                <Trophy size={14} aria-hidden="true" />
                <span>{correctScore}</span>
              </div>
              <div className="car-hud-chip car-hud-chip--correct" aria-label={`${correctScore} correct answers`}>
                <Check size={14} strokeWidth={3} aria-hidden="true" />
                <span>{correctScore}</span>
              </div>
              <div className="car-hud-chip car-hud-chip--wrong" aria-label={`${wrongScore} incorrect answers`}>
                <X size={14} strokeWidth={3} aria-hidden="true" />
                <span>{wrongScore}</span>
              </div>
              <div className="car-hud-chip car-hud-chip--progress" aria-label={`Question ${progressLabel || String(questionNumber ?? 1)}`}>
                <span>{progressLabel || (questionNumber ? `Q${questionNumber}` : "—")}</span>
              </div>
              {typeof remainingQuestions === "number" && (
                <div className="car-hud-chip car-hud-chip--left" aria-label={`${remainingQuestions} questions remaining`}>
                  <span>{remainingQuestions} left</span>
                </div>
              )}
              <div className="car-hud-chip car-hud-chip--level" aria-label={`Level ${level}`}>
                <Zap size={13} aria-hidden="true" />
                <span>LVL {level}</span>
              </div>
              {timerLabel && (
                <div
                  className={`car-hud-chip car-hud-chip--timer${isLowTime ? " is-low-time" : ""}`}
                  aria-label={`Time remaining ${timerLabel}`}
                >
                  <Timer size={14} aria-hidden="true" />
                  <span>{timerLabel}</span>
                </div>
              )}
            </div>

            <div className="car-hud-actions">
              <button
                type="button"
                className="car-hud-icon-btn"
                aria-label={soundEnabled ? "Mute game sound" : "Unmute game sound"}
                data-testid="mcq-game-sound-toggle"
                onClick={toggleGameSound}
              >
                {soundEnabled ? <Volume2 size={17} aria-hidden="true" /> : <VolumeX size={17} aria-hidden="true" />}
              </button>
              {phase !== "READY" && phase !== "COMPLETED" && (
                <button
                  type="button"
                  className="car-hud-icon-btn"
                  aria-label={phase === "PAUSED" ? "Resume game" : "Pause game"}
                  data-testid="car-game-pause"
                  disabled={phase !== "PAUSED" && (disabled || !!feedback || phase === "ANSWER_COLLISION" || submittedRef.current)}
                  onClick={() => setPausedState(phaseRef.current !== "PAUSED")}
                >
                  {phase === "PAUSED" ? <Play size={17} aria-hidden="true" /> : <Pause size={17} aria-hidden="true" />}
                </button>
              )}
              {canFinalizeTest && (
                <button
                  type="button"
                  className="car-hud-btn car-hud-btn--submit"
                  aria-label="Submit complete test"
                  data-testid="mcq-game-submit"
                  disabled={disabled || finalSubmitInvokedRef.current}
                  onClick={submitWholeTest}
                >
                  <Send size={14} aria-hidden="true" />
                  <span>Finish</span>
                </button>
              )}
            </div>
          </div>

          {typeof computedProgress === "number" && (
            <div
              className="car-hud-progress-track"
              role="progressbar"
              aria-label="Race progress"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={computedProgress}
            >
              <div className="car-hud-progress-fill" style={{ transform: `scaleX(${computedProgress / 100})` }} />
            </div>
          )}
        </header>

        {/* Active Gameplay: Question Banner + Full-Screen 4-Lane Highway + Bottom Drive Controls */}
        {phase !== "READY" && (
          <>
            <div className="car-question-wrap">
              <div className={`car-question-board${phase === "CORRECT" ? " is-correct" : ""}${phase === "INCORRECT" ? " is-wrong" : ""}`}>
                <div className="car-question-meta">
                  <span className="car-question-badge">
                    <CarFront size={13} aria-hidden="true" />
                    {questionNumber ? `Question ${questionNumber}` : progressLabel ? `Question ${progressLabel}` : "Math Race"}
                  </span>
                  {difficultyLabel && <span className="car-difficulty-tag">{difficultyLabel}</span>}
                  {streak >= 2 && (
                    <span className="car-streak-tag" data-testid="car-game-streak">
                      <Flame size={13} aria-hidden="true" /> {streak}× Streak
                    </span>
                  )}
                </div>
                <div className="car-question-text">{questionLabel}</div>
                {feedback ? (
                  <div
                    className={`car-feedback-pill car-feedback-pill--${feedback === "correct" ? "correct" : selectedOption === null ? "timeout" : "wrong"}`}
                    role="status"
                    data-testid="car-game-feedback"
                  >
                    {feedback === "correct" ? (
                      <>
                        <Check size={16} strokeWidth={3} aria-hidden="true" />
                        <span>Correct! +1</span>
                      </>
                    ) : selectedOption === null ? (
                      <>
                        <Timer size={16} aria-hidden="true" />
                        <span>Time&apos;s up! Answer: {resolvedCorrectDisplay}</span>
                      </>
                    ) : (
                      <>
                        <X size={16} strokeWidth={3} aria-hidden="true" />
                        <span>Incorrect · Answer: {resolvedCorrectDisplay}</span>
                      </>
                    )}
                  </div>
                ) : null}
              </div>
            </div>

            {/* Interactive 4-Lane Highway Viewport (swipe left/right to steer; oncoming cars are non-clickable) */}
            <div
              ref={viewportRef}
              className="car-track-viewport"
              data-testid="car-track-viewport"
              onPointerDown={handleTrackPointerDown}
              onPointerUp={handleTrackPointerUp}
              onPointerCancel={handleTrackPointerCancel}
            >
              <div className="car-horizon-strip" aria-hidden="true">
                <div className="car-horizon-glow" />
                <div className="car-horizon-skyline" />
              </div>

              <div className="car-highway" aria-hidden="true">
                <div ref={curbLeftRef} className="car-highway-curb car-highway-curb--left" />
                <div ref={roadRef} className="car-highway-asphalt">
                  <div className="car-highway-speed-streaks" />
                  <div className="car-lane-guides">
                    <span className={playerLane === 0 ? "is-active" : ""} />
                    <span className={playerLane === 1 ? "is-active" : ""} />
                    <span className={playerLane === 2 ? "is-active" : ""} />
                    <span className={playerLane === 3 ? "is-active" : ""} />
                  </div>
                </div>
                <div ref={curbRightRef} className="car-highway-curb car-highway-curb--right" />
              </div>

              {/* Four Oncoming Answer-Option Cars (non-clickable — submitted ONLY by real car collision!) */}
              {hasValidOptions ? (
                <div className="car-actors-layer" aria-label="Oncoming answer option cars" data-testid="car-oncoming-layer">
                  {gateMappings.map((mapping, index) => {
                    const option = safeOptions[index];
                    const accentIndex = getCarGameLaneAccentIndex(index);
                    const isHit = activeCollisionLane === index;
                    const isCorrectCar = feedback !== null && correctLane === index;
                    const isWrongHit = feedback === "wrong" && isHit;
                    const isCorrectHit = feedback === "correct" && isHit;
                    const isDimmed = feedback !== null && !isCorrectCar && !isHit;

                    const classes = [
                      "car-oncoming-actor",
                      `car-oncoming-actor--lane-${accentIndex}`,
                      isHit && feedback === null ? "is-hit" : "",
                      isCorrectHit ? "is-correct" : "",
                      isWrongHit ? "is-wrong" : "",
                      feedback === "wrong" && isCorrectCar ? "is-revealed-answer" : "",
                      isDimmed ? "is-dimmed" : "",
                    ].filter(Boolean).join(" ");

                    return (
                      <div
                        key={mapping.gateId}
                        ref={(el) => { oncomingRefs.current[index] = el; }}
                        className={classes}
                        data-testid={`car-option-${index}`}
                        data-gate-id={mapping.gateId}
                        data-option-id={mapping.optionId}
                        data-lane-id={mapping.laneId}
                        aria-label={`Oncoming lane ${index + 1} car: ${String(option?.value ?? mapping.optionValue)}`}
                      >
                        <OncomingCarGraphic accentIndex={accentIndex} />
                        <div className="car-oncoming-plate">
                          <span className="car-oncoming-value">{option?.label ?? String(mapping.optionValue)}</span>
                        </div>
                        {(isCorrectHit || isWrongHit || (feedback === "wrong" && isCorrectCar)) && (
                          <span
                            className={`car-option-status car-option-status--${isWrongHit ? "wrong" : "correct"}`}
                            aria-hidden="true"
                          >
                            {isWrongHit ? <X size={12} strokeWidth={3} /> : <Check size={12} strokeWidth={3} />}
                            <span>{isWrongHit ? "Wrong" : isCorrectHit ? "Correct" : "Answer"}</span>
                          </span>
                        )}
                      </div>
                    );
                  })}

                  {/* Single Player-Controlled Car */}
                  <div
                    ref={playerAnchorRef}
                    className={[
                      "car-player-actor",
                      phase === "CORRECT" ? "is-boost" : "",
                      phase === "INCORRECT" ? "is-shake" : "",
                    ].filter(Boolean).join(" ")}
                    data-testid="car-player"
                    data-lane={playerLane}
                  >
                    {scorePopId > 0 && phase === "CORRECT" && (
                      <span key={scorePopId} className="car-score-pop">+1</span>
                    )}
                    <PlayerCarGraphic boosting={boosting || phase === "CORRECT"} />
                    <span className="car-player-badge">YOU</span>
                  </div>
                </div>
              ) : (
                <div className="car-empty-state" role="alert">
                  <CarFront size={28} aria-hidden="true" />
                  <p>No valid answer options are available for this question.</p>
                  {onRestartGame && (
                    <button type="button" className="car-primary-btn" onClick={confirmRestartRace}>
                      <RotateCcw size={16} aria-hidden="true" /> Restart race
                    </button>
                  )}
                  {canFinalizeTest && (
                    <button type="button" className="car-secondary-btn" onClick={submitWholeTest}>
                      View results
                    </button>
                  )}
                </div>
              )}
            </div>

            {/* Bottom Driving Controls (never overlap question or oncoming cars) */}
            <footer className="car-controls-bar" role="group" aria-label="Car driving controls" data-testid="car-controls-bar">
              <button
                type="button"
                className="car-drive-btn car-drive-btn--steer"
                data-testid="car-control-left"
                aria-label="Steer car left"
                disabled={controlsDisabled || playerLane <= 0}
                onPointerDown={(event) => startSteerPointer(event, -1)}
                onPointerUp={endSteerPointer}
                onPointerCancel={endSteerPointer}
                onLostPointerCapture={endSteerPointer}
                onClick={() => handleSteerClickFallback(-1)}
                onContextMenu={(event) => event.preventDefault()}
              >
                <ArrowLeft size={28} strokeWidth={3} aria-hidden="true" />
                <span>LEFT</span>
              </button>

              <button
                type="button"
                className={`car-drive-btn car-drive-btn--boost${boosting ? " is-active" : ""}`}
                data-testid="car-control-boost"
                aria-label="Hold to boost speed"
                disabled={controlsDisabled}
                onPointerDown={startBoostPointer}
                onPointerUp={endBoostPointer}
                onPointerCancel={endBoostPointer}
                onLostPointerCapture={endBoostPointer}
                onContextMenu={(event) => event.preventDefault()}
              >
                <Gauge size={22} strokeWidth={2.5} aria-hidden="true" />
                <span>BOOST</span>
              </button>

              <button
                type="button"
                className="car-drive-btn car-drive-btn--steer"
                data-testid="car-control-right"
                aria-label="Steer car right"
                disabled={controlsDisabled || playerLane >= 3}
                onPointerDown={(event) => startSteerPointer(event, 1)}
                onPointerUp={endSteerPointer}
                onPointerCancel={endSteerPointer}
                onLostPointerCapture={endSteerPointer}
                onClick={() => handleSteerClickFallback(1)}
                onContextMenu={(event) => event.preventDefault()}
              >
                <span>RIGHT</span>
                <ArrowRight size={28} strokeWidth={3} aria-hidden="true" />
              </button>
            </footer>
          </>
        )}

        {/* Start / Intro Screen */}
        {phase === "READY" && (
          <div className="car-overlay-scrim" role="dialog" aria-modal="true" aria-labelledby="car-game-intro-title">
            <div className="car-intro-card">
              <div className="car-intro-flag" aria-hidden="true">
                <Flag size={16} />
                <span>ARCADE LANE RACING</span>
              </div>
              <h1 id="car-game-intro-title" className="car-intro-title">Math Racer</h1>
              <p className="car-intro-subtitle">
                Steer LEFT or RIGHT into the lane of the right oncoming car and hit it to submit your answer!
              </p>

              <div className="car-intro-preview" aria-hidden="true">
                <div className="car-intro-preview-road">
                  <div className="car-intro-preview-dashes" />
                </div>
                <div className="car-intro-preview-rivals">
                  <div className="car-preview-mini"><OncomingCarGraphic accentIndex={0} /></div>
                  <div className="car-preview-mini"><OncomingCarGraphic accentIndex={1} /></div>
                  <div className="car-preview-mini"><OncomingCarGraphic accentIndex={2} /></div>
                  <div className="car-preview-mini"><OncomingCarGraphic accentIndex={3} /></div>
                </div>
                <div className="car-intro-preview-player">
                  <PlayerCarGraphic boosting />
                </div>
              </div>

              <div className="car-intro-stats">
                <div className="car-intro-stat">
                  <Trophy size={15} aria-hidden="true" />
                  <span>Best</span>
                  <strong>{displayedBestScore > 0 ? displayedBestScore : "—"}</strong>
                </div>
                {difficultyLabel && (
                  <div className="car-intro-stat">
                    <Timer size={15} aria-hidden="true" />
                    <span>Mode</span>
                    <strong>{difficultyLabel}</strong>
                  </div>
                )}
                {typeof totalQuestions === "number" && (
                  <div className="car-intro-stat">
                    <CarFront size={15} aria-hidden="true" />
                    <span>Laps</span>
                    <strong>{totalQuestions}</strong>
                  </div>
                )}
              </div>

              <ul className="car-intro-rules">
                <li>Use <strong>LEFT / RIGHT</strong> buttons, swipe, or arrow keys to switch lanes.</li>
                <li>Four answer cars drive toward you — collide with the right car to answer.</li>
                <li>Hold <strong>BOOST</strong> to rush forward once you spot the answer.</li>
              </ul>

              <button
                type="button"
                className="car-primary-btn car-primary-btn--lg"
                data-testid="car-game-play"
                onClick={startRace}
              >
                <Play size={20} fill="currentColor" aria-hidden="true" />
                <span>Play Game</span>
              </button>

              <div className="car-intro-secondary-row">
                <button type="button" className="car-secondary-btn" onClick={toggleGameSound}>
                  {soundEnabled ? <Volume2 size={16} aria-hidden="true" /> : <VolumeX size={16} aria-hidden="true" />}
                  <span>Sound {soundEnabled ? "On" : "Off"}</span>
                </button>
                {onChangeGame && (
                  <button type="button" className="car-secondary-btn" onClick={requestExitConfirmation}>
                    <ArrowLeft size={16} aria-hidden="true" />
                    <span>MCQ Games</span>
                  </button>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Race Completed Fallback */}
        {phase === "COMPLETED" && (
          <div className="car-overlay-scrim" role="dialog" aria-modal="true" aria-labelledby="car-game-complete-title">
            <div className="car-dialog-card">
              <Flag size={30} className="car-dialog-icon" aria-hidden="true" />
              <h2 id="car-game-complete-title">Race Complete!</h2>
              <p>Score: {correctScore} correct · {wrongScore} incorrect</p>
              <button
                type="button"
                className="car-primary-btn"
                data-testid="car-game-view-results"
                onClick={submitWholeTest}
                disabled={disabled || finalSubmitInvokedRef.current}
              >
                <Trophy size={18} aria-hidden="true" />
                <span>View Results</span>
              </button>
              {onRestartGame && (
                <button type="button" className="car-secondary-btn" onClick={confirmRestartRace}>
                  <RotateCcw size={16} aria-hidden="true" /> Play Again
                </button>
              )}
            </div>
          </div>
        )}

        {/* Pause / Exit / Restart Dialog */}
        {phase === "PAUSED" && (
          <div
            className="car-overlay-scrim"
            role="dialog"
            aria-modal="true"
            aria-labelledby="car-game-dialog-title"
          >
            <div className="car-dialog-card">
              {showExitConfirm ? (
                <>
                  <ArrowLeft size={28} className="car-dialog-icon" aria-hidden="true" />
                  <h2 id="car-game-dialog-title">Leave this race?</h2>
                  <p>Return to MCQ Games selection? Your current run will stay paused until you exit.</p>
                  <button type="button" className="car-secondary-btn" onClick={cancelExitConfirmation}>
                    Stay in Race
                  </button>
                  <button type="button" className="car-primary-btn" onClick={confirmExitGame}>
                    <ArrowLeft size={16} aria-hidden="true" /> Exit to MCQ Games
                  </button>
                </>
              ) : showRestartConfirm ? (
                <>
                  <RotateCcw size={28} className="car-dialog-icon" aria-hidden="true" />
                  <h2 id="car-game-dialog-title">Restart race?</h2>
                  <p>Start a fresh race session and reset the current score and timer.</p>
                  <button type="button" className="car-secondary-btn" onClick={() => setShowRestartConfirm(false)}>
                    Keep Paused
                  </button>
                  <button type="button" className="car-primary-btn" onClick={confirmRestartRace}>
                    <RotateCcw size={16} aria-hidden="true" /> Confirm Restart
                  </button>
                </>
              ) : (
                <>
                  <Pause size={28} className="car-dialog-icon" aria-hidden="true" />
                  <h2 id="car-game-dialog-title">Race Paused</h2>
                  <p>Your car, oncoming traffic, and countdown timer are safely paused.</p>
                  <button type="button" className="car-primary-btn" onClick={() => setPausedState(false)}>
                    <Play size={17} fill="currentColor" aria-hidden="true" /> Resume Race
                  </button>
                  {onRestartGame && (
                    <button type="button" className="car-secondary-btn" onClick={() => setShowRestartConfirm(true)}>
                      <RotateCcw size={16} aria-hidden="true" /> Restart Race
                    </button>
                  )}
                  {onChangeGame && (
                    <button type="button" className="car-secondary-btn" onClick={requestExitConfirmation}>
                      <ArrowLeft size={16} aria-hidden="true" /> Back to MCQ Games
                    </button>
                  )}
                </>
              )}
            </div>
          </div>
        )}

        <p className="sr-only" role="status" aria-live="polite" data-testid="car-game-status">
          {statusAnnouncement}
        </p>
      </div>
    </section>
  );
};

export default MCQWithGame;
