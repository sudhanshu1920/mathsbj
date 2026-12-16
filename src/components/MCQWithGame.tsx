import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
} from "react";
import {
  ArrowLeft,
  CarFront,
  Check,
  Flag,
  Flame,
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
import { createMCQGateMappings } from "@/lib/mcqGamePhysics";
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
  | "ANSWER_SELECTED"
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
const BASE_AUDIO_SPEED = 1;
const MAX_AUDIO_SPEED = 2.6;

const CAR_PALETTES = [
  { body: "#0ea5e9", dark: "#0369a1", stripe: "#e0f2fe", glow: "#38bdf8", label: "Lane 1" },
  { body: "#f59e0b", dark: "#b45309", stripe: "#fef3c7", glow: "#fbbf24", label: "Lane 2" },
  { body: "#8b5cf6", dark: "#5b21b6", stripe: "#ede9fe", glow: "#a78bfa", label: "Lane 3" },
  { body: "#f43f5e", dark: "#be123c", stripe: "#ffe4e6", glow: "#fb7185", label: "Lane 4" },
] as const;

const OptionCarGraphic = ({ accentIndex }: { accentIndex: 0 | 1 | 2 | 3 }) => {
  const palette = CAR_PALETTES[accentIndex];
  return (
    <svg
      className="car-option-svg"
      viewBox="0 0 120 156"
      fill="none"
      aria-hidden="true"
      focusable="false"
    >
      {/* Wheels */}
      <rect x="6" y="26" width="14" height="30" rx="5" fill="#0f172a" />
      <rect x="100" y="26" width="14" height="30" rx="5" fill="#0f172a" />
      <rect x="4" y="96" width="16" height="36" rx="6" fill="#0f172a" />
      <rect x="100" y="96" width="16" height="36" rx="6" fill="#0f172a" />
      {/* Chassis shadow */}
      <rect x="15" y="10" width="90" height="138" rx="28" fill="#020617" opacity="0.38" />
      {/* Main body */}
      <path
        d="M28 16C28 8 42 4 60 4C78 4 92 8 92 16L99 54V124C99 138 90 148 76 148H44C30 148 21 138 21 124V54L28 16Z"
        fill={palette.body}
        stroke={palette.dark}
        strokeWidth="3"
      />
      {/* Racing stripe */}
      <rect x="52" y="6" width="16" height="140" fill={palette.stripe} opacity="0.9" />
      <rect x="47" y="6" width="2.5" height="140" fill={palette.stripe} opacity="0.45" />
      <rect x="70.5" y="6" width="2.5" height="140" fill={palette.stripe} opacity="0.45" />
      {/* Hood vents / highlight */}
      <path
        d="M32 22C38 14 48 11 60 11C72 11 82 14 88 22L84 44H36L32 22Z"
        fill="#ffffff"
        opacity="0.18"
      />
      {/* Windshield */}
      <path
        d="M33 46C38 40 48 38 60 38C72 38 82 40 87 46L84 68H36L33 46Z"
        fill="#0f172a"
        stroke="#e2e8f0"
        strokeWidth="1.8"
      />
      <path d="M40 47L52 44L47 64L39 64L40 47Z" fill="#ffffff" opacity="0.22" />
      {/* Cabin / roof */}
      <rect x="36" y="66" width="48" height="42" rx="12" fill={palette.dark} opacity="0.92" />
      {/* Rear window */}
      <path d="M39 108H81L85 123H35L39 108Z" fill="#0f172a" stroke="#94a3b8" strokeWidth="1.2" />
      {/* Rear wing spoiler */}
      <rect x="20" y="132" width="80" height="11" rx="4" fill="#0f172a" stroke={palette.glow} strokeWidth="1.8" />
      {/* Taillights */}
      <rect x="26" y="143" width="20" height="6" rx="3" fill="#ff3b5c" />
      <rect x="74" y="143" width="20" height="6" rx="3" fill="#ff3b5c" />
    </svg>
  );
};

const PlayerCarGraphic = ({ boosting }: { boosting: boolean }) => (
  <svg
    className={`car-player-svg${boosting ? " is-boosting" : ""}`}
    viewBox="0 0 120 172"
    fill="none"
    aria-hidden="true"
    focusable="false"
  >
    {/* Headlight beams */}
    <path d="M30 20L10 0H46L39 20H30Z" fill="#e0f2fe" opacity="0.26" />
    <path d="M81 20L74 0H110L90 20H81Z" fill="#e0f2fe" opacity="0.26" />
    {/* Nitro exhaust flames */}
    <g className="car-player-flames">
      <path d="M40 144L47 171L54 144Z" fill="#38bdf8" />
      <path d="M43 144L47 162L51 144Z" fill="#fef08a" />
      <path d="M66 144L73 171L80 144Z" fill="#38bdf8" />
      <path d="M69 144L73 162L77 144Z" fill="#fef08a" />
    </g>
    {/* Tires */}
    <rect x="6" y="34" width="14" height="28" rx="5" fill="#020617" />
    <rect x="100" y="34" width="14" height="28" rx="5" fill="#020617" />
    <rect x="4" y="96" width="16" height="36" rx="6" fill="#020617" />
    <rect x="100" y="96" width="16" height="36" rx="6" fill="#020617" />
    {/* Player Pearl/Electric Cyan GT chassis */}
    <path
      d="M32 24C34 15 46 11 60 11C74 11 86 15 88 24L98 62V124C98 136 89 144 76 144H44C31 144 22 136 22 124V62L32 24Z"
      fill="#f8fafc"
      stroke="#0284c7"
      strokeWidth="3.2"
    />
    {/* Dual racing livery stripes */}
    <rect x="49" y="13" width="8" height="129" fill="#0ea5e9" />
    <rect x="63" y="13" width="8" height="129" fill="#06b6d4" />
    {/* Side aero skirts */}
    <path d="M22 66L16 74V112L22 120Z" fill="#0284c7" />
    <path d="M98 66L104 74V112L98 120Z" fill="#0284c7" />
    {/* Front splitter + headlights */}
    <rect x="28" y="19" width="14" height="6" rx="3" fill="#fef08a" />
    <rect x="78" y="19" width="14" height="6" rx="3" fill="#fef08a" />
    {/* Tinted canopy */}
    <path d="M35 58C40 49 49 46 60 46C71 46 80 49 85 58L82 94C77 100 69 102 60 102C51 102 43 100 38 94L35 58Z" fill="#0f172a" stroke="#38bdf8" strokeWidth="2" />
    <path d="M42 58L55 54L49 82L40 82L42 58Z" fill="#38bdf8" opacity="0.32" />
    {/* Carbon spoiler */}
    <rect x="19" y="128" width="82" height="11" rx="4" fill="#0f172a" stroke="#38bdf8" strokeWidth="2" />
    <rect x="38" y="142" width="18" height="5" rx="2.5" fill="#1e293b" />
    <rect x="64" y="142" width="18" height="5" rx="2.5" fill="#1e293b" />
    {/* Taillights */}
    <rect x="25" y="139" width="15" height="5" rx="2.5" fill="#ef4444" />
    <rect x="80" y="139" width="15" height="5" rx="2.5" fill="#ef4444" />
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
  const [showRestartConfirm, setShowRestartConfirm] = useState(false);
  const [showExitConfirm, setShowExitConfirm] = useState(false);
  const [soundEnabled, setSoundEnabled] = useState(() => getSettings().sound);
  const [localSelectedLane, setLocalSelectedLane] = useState<number | null>(null);
  const [playerLane, setPlayerLane] = useState<number | null>(null);
  const [streak, setStreak] = useState(0);
  const [scorePopId, setScorePopId] = useState(0);
  const [waveKey, setWaveKey] = useState(0);
  const [storedBest, setStoredBest] = useState(() => loadCarGameBestScore());

  const phaseRef = useRef<CarGamePhase>("READY");
  const pausedFromPhaseRef = useRef<CarGamePhase>("RUNNING");
  const submittedRef = useRef(false);
  const finalSubmitInvokedRef = useRef(false);
  const activeQuestionKeyRef = useRef(String(questionKey));
  const activeSessionKeyRef = useRef(String(sessionKey ?? "default"));
  const hasStartedGameRef = useRef(false);
  const previousFeedbackRef = useRef<"correct" | "wrong" | null>(feedback);
  const transitionTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const racingAudioRef = useRef<RacingAudioController | null>(null);
  const optionButtonRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const exitOpenedFromPausedRef = useRef(false);

  const disabledRef = useRef(disabled || finalSubmitReady);
  const feedbackRef = useRef(feedback);
  const onSelectOptionRef = useRef(onSelectOption);
  const onFinalSubmitRef = useRef(onFinalSubmit);
  const onPauseChangeRef = useRef(onPauseChange);
  const onChangeGameRef = useRef(onChangeGame);
  const onRestartGameRef = useRef(onRestartGame);

  disabledRef.current = disabled || finalSubmitReady;
  feedbackRef.current = feedback;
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
  const hasValidOptions = safeOptions.length > 0 && gateMappings.length > 0;
  const level = getCarGameLevel(correctScore);
  const displayedBestScore = Math.max(storedBest, bestScoreProp ?? 0, correctScore);
  const effectiveSelectedLane = selectedOption !== null ? selectedOption : localSelectedLane;
  const computedProgress = useMemo(() => {
    if (typeof progressPercent === "number" && Number.isFinite(progressPercent)) {
      return Math.min(100, Math.max(0, progressPercent));
    }
    if (typeof totalQuestions === "number" && totalQuestions > 0 && typeof questionNumber === "number") {
      return Math.min(100, Math.max(0, Math.round(((questionNumber - (feedback ? 0 : 1)) / totalQuestions) * 100)));
    }
    return undefined;
  }, [progressPercent, totalQuestions, questionNumber, feedback]);

  const clearTransitionTimer = useCallback(() => {
    if (transitionTimerRef.current !== null) {
      clearTimeout(transitionTimerRef.current);
      transitionTimerRef.current = null;
    }
  }, []);

  const setGamePhase = useCallback((next: CarGamePhase) => {
    phaseRef.current = next;
    setPhase(next);
  }, []);

  // Pause the Quiz Engine timer while the player is on the Start/Intro screen.
  useEffect(() => {
    onPauseChangeRef.current?.(true);
    setStoredBest(loadCarGameBestScore());
    return () => {
      clearTransitionTimer();
      if (phaseRef.current === "READY" || phaseRef.current === "PAUSED") {
        onPauseChangeRef.current?.(false);
      }
    };
  }, [clearTransitionTimer]);

  // Set up racing audio controller once and clean up on unmount.
  useEffect(() => {
    const controller = createRacingAudioController(BASE_AUDIO_SPEED, MAX_AUDIO_SPEED);
    racingAudioRef.current = controller;
    return () => {
      controller.dispose();
      if (racingAudioRef.current === controller) racingAudioRef.current = null;
    };
  }, []);

  // Keep mute toggle synchronized with the persisted global Sound setting.
  useEffect(() => {
    const syncSound = () => setSoundEnabled(getSettings().sound);
    window.addEventListener("settings-updated", syncSound);
    return () => window.removeEventListener("settings-updated", syncSound);
  }, []);

  const setPausedState = useCallback((nextPaused: boolean, force = false) => {
    if (phaseRef.current === "READY" || phaseRef.current === "COMPLETED") return;
    if (nextPaused && !force && (
      disabledRef.current ||
      feedbackRef.current ||
      submittedRef.current ||
      phaseRef.current === "ANSWER_SELECTED"
    )) return;

    const currentlyPaused = phaseRef.current === "PAUSED";
    if (currentlyPaused === nextPaused) return;

    if (nextPaused) {
      clearTransitionTimer();
      pausedFromPhaseRef.current = phaseRef.current === "TRANSITIONING" ? "RUNNING" : phaseRef.current;
      setGamePhase("PAUSED");
      racingAudioRef.current?.pause();
      onPauseChangeRef.current?.(true);
      return;
    }

    if (document.hidden) return;
    const resumePhase: CarGamePhase = feedbackRef.current
      ? (feedbackRef.current === "correct" ? "CORRECT" : "INCORRECT")
      : submittedRef.current
        ? "ANSWER_SELECTED"
        : pausedFromPhaseRef.current === "PAUSED"
          ? "RUNNING"
          : pausedFromPhaseRef.current;
    setGamePhase(resumePhase);
    racingAudioRef.current?.resume();
    void setGameImmersiveMode(true);
    onPauseChangeRef.current?.(false);
  }, [clearTransitionTimer, setGamePhase]);

  // Immersive full-screen lock + safe background auto-pause.
  useEffect(() => {
    const previousHtmlOverflow = document.documentElement.style.overflow;
    const previousBodyOverflow = document.body.style.overflow;
    const previousOverscroll = document.body.style.overscrollBehavior;
    document.documentElement.style.overflow = "hidden";
    document.body.style.overflow = "hidden";
    document.body.style.overscrollBehavior = "none";

    const handleBlur = () => {
      if (hasStartedGameRef.current && phaseRef.current !== "COMPLETED") {
        setPausedState(true, true);
      }
    };
    const handleFocus = () => {
      if (!document.hidden && phaseRef.current === "RUNNING") {
        racingAudioRef.current?.resume();
      }
    };
    const handleVisibility = () => {
      if (document.hidden) {
        if (hasStartedGameRef.current && phaseRef.current !== "COMPLETED") {
          setPausedState(true, true);
        } else {
          racingAudioRef.current?.pause();
        }
        return;
      }
      if (hasStartedGameRef.current && phaseRef.current !== "PAUSED" && phaseRef.current !== "READY") {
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
  }, [setPausedState]);

  // Update engine hum cadence softly when level/phase/feedback changes.
  useEffect(() => {
    const audio = racingAudioRef.current;
    if (!audio) return;
    if (phase === "RUNNING") {
      audio.update(Math.min(MAX_AUDIO_SPEED, BASE_AUDIO_SPEED + (level - 1) * 0.14), false);
    } else if (phase === "CORRECT") {
      audio.update(MAX_AUDIO_SPEED, true);
    } else if (phase === "INCORRECT") {
      audio.update(BASE_AUDIO_SPEED, false);
    } else if (phase === "READY" || phase === "PAUSED" || phase === "COMPLETED") {
      audio.pause();
    }
  }, [phase, level]);

  // Handle question & session transitions with strict stale-touch protection.
  useLayoutEffect(() => {
    const nextQuestionKey = String(questionKey);
    const nextSessionKey = String(sessionKey ?? "default");
    const questionChanged = activeQuestionKeyRef.current !== nextQuestionKey;
    const sessionChanged = activeSessionKeyRef.current !== nextSessionKey;
    if (!questionChanged && !sessionChanged) return;

    clearTransitionTimer();
    activeQuestionKeyRef.current = nextQuestionKey;
    submittedRef.current = false;
    finalSubmitInvokedRef.current = false;
    setLocalSelectedLane(null);
    setPlayerLane(null);
    setWaveKey((previous) => previous + 1);

    if (sessionChanged) {
      activeSessionKeyRef.current = nextSessionKey;
      setShowExitConfirm(false);
      setShowRestartConfirm(false);
      exitOpenedFromPausedRef.current = false;
      setStreak(0);
      setScorePopId(0);
      setStoredBest(loadCarGameBestScore());
      if (hasStartedGameRef.current && !document.hidden) {
        setGamePhase("RUNNING");
        onPauseChangeRef.current?.(false);
      } else {
        setGamePhase("READY");
        onPauseChangeRef.current?.(true);
      }
      return;
    }

    if (!hasStartedGameRef.current || phaseRef.current === "READY") {
      return;
    }
    if (document.hidden || phaseRef.current === "PAUSED") {
      pausedFromPhaseRef.current = "RUNNING";
      setGamePhase("PAUSED");
      return;
    }
    if (finalSubmitReady) {
      setGamePhase("COMPLETED");
      return;
    }

    // Brief input guard across question boundaries stops rapid double-taps from
    // accidentally submitting an answer on the newly rendered question.
    setGamePhase("TRANSITIONING");
    transitionTimerRef.current = setTimeout(() => {
      transitionTimerRef.current = null;
      if (phaseRef.current === "TRANSITIONING" && !feedbackRef.current && !finalSubmitReady) {
        setGamePhase("RUNNING");
      }
    }, TRANSITION_GUARD_MS);
  }, [questionKey, sessionKey, finalSubmitReady, clearTransitionTimer, setGamePhase]);

  // Synchronize visual phase, streak, and boost effects with authoritative Quiz Engine feedback.
  useEffect(() => {
    const previous = previousFeedbackRef.current;
    previousFeedbackRef.current = feedback;

    if (finalSubmitReady && !feedback) {
      clearTransitionTimer();
      setGamePhase("COMPLETED");
      racingAudioRef.current?.pause();
      return;
    }

    if (!feedback) return;
    clearTransitionTimer();
    submittedRef.current = true;
    const nextPhase: CarGamePhase = feedback === "correct" ? "CORRECT" : "INCORRECT";
    if (phaseRef.current !== "PAUSED") {
      setGamePhase(nextPhase);
    } else {
      pausedFromPhaseRef.current = nextPhase;
    }

    if (previous !== feedback) {
      if (feedback === "correct") {
        setStreak((current) => current + 1);
        setScorePopId((current) => current + 1);
        playCarBoost();
      } else {
        setStreak(0);
      }
    }
  }, [feedback, finalSubmitReady, clearTransitionTimer, setGamePhase]);

  const startRace = useCallback(() => {
    if (phaseRef.current !== "READY" && phaseRef.current !== "RESTARTING") return;
    clearTransitionTimer();
    hasStartedGameRef.current = true;
    submittedRef.current = false;
    finalSubmitInvokedRef.current = false;
    setLocalSelectedLane(null);
    setPlayerLane(null);
    setShowExitConfirm(false);
    setShowRestartConfirm(false);
    racingAudioRef.current?.unlock();
    playCarStart();
    if (finalSubmitReady) {
      setGamePhase("COMPLETED");
      return;
    }
    setGamePhase(feedbackRef.current ? (feedbackRef.current === "correct" ? "CORRECT" : "INCORRECT") : "RUNNING");
    onPauseChangeRef.current?.(false);
    void setGameImmersiveMode(true);
  }, [clearTransitionTimer, finalSubmitReady, setGamePhase]);

  const submitCarAnswer = useCallback((mappingIndex: number) => {
    const mapping = gateMappingsRef.current[mappingIndex];
    if (
      !mapping ||
      mapping.questionId !== activeQuestionKeyRef.current ||
      phaseRef.current !== "RUNNING" ||
      disabledRef.current ||
      submittedRef.current ||
      feedbackRef.current !== null
    ) return;

    const questionKeyAtSelection = activeQuestionKeyRef.current;
    submittedRef.current = true;
    setLocalSelectedLane(mapping.laneIndex);
    setPlayerLane(mapping.laneIndex);
    setGamePhase("ANSWER_SELECTED");
    racingAudioRef.current?.unlock();

    const releaseRejectedSelection = () => {
      if (activeQuestionKeyRef.current !== questionKeyAtSelection || feedbackRef.current !== null) return;
      submittedRef.current = false;
      setLocalSelectedLane(null);
      setPlayerLane(null);
      setGamePhase("RUNNING");
    };

    try {
      const accepted = onSelectOptionRef.current(
        mapping.laneIndex,
        mapping.optionValue,
        mapping.gateId,
      );
      if (accepted === false) releaseRejectedSelection();
    } catch (error) {
      releaseRejectedSelection();
      throw error;
    }
  }, [setGamePhase]);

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
    setShowRestartConfirm(false);
    setShowExitConfirm(false);
    setStreak(0);
    setLocalSelectedLane(null);
    setPlayerLane(null);
    submittedRef.current = false;
    finalSubmitInvokedRef.current = false;
    hasStartedGameRef.current = true;
    setGamePhase("RESTARTING");
    onPauseChangeRef.current?.(false);
    if (onRestartGameRef.current) {
      onRestartGameRef.current();
      // Keep running immediately if parent keeps the same sessionKey.
      setGamePhase("RUNNING");
    } else {
      setGamePhase("RUNNING");
    }
  }, [clearTransitionTimer, setGamePhase]);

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
    if (phaseRef.current !== "RUNNING") return;

    if (["1", "2", "3", "4"].includes(event.key)) {
      const idx = Number(event.key) - 1;
      if (gateMappingsRef.current[idx]) {
        event.preventDefault();
        submitCarAnswer(idx);
      }
      return;
    }
    if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
      const activeIdx = optionButtonRefs.current.findIndex((el) => el === document.activeElement);
      const delta = event.key === "ArrowRight" ? 1 : -1;
      const count = gateMappingsRef.current.length;
      if (count > 0) {
        event.preventDefault();
        const nextIdx = activeIdx < 0 ? 0 : (activeIdx + delta + count) % count;
        optionButtonRefs.current[nextIdx]?.focus();
      }
    }
  };

  const trackStateClass = [
    phase === "RUNNING" || phase === "TRANSITIONING" ? "is-racing" : "",
    phase === "CORRECT" ? "is-correct-boost" : "",
    phase === "INCORRECT" ? "is-wrong-hit" : "",
    phase === "PAUSED" || phase === "COMPLETED" ? "is-paused" : "",
  ].filter(Boolean).join(" ");

  const resolvedCorrectDisplay = useMemo(() => {
    if (correctLane >= 0 && safeOptions[correctLane]?.label !== undefined) {
      return safeOptions[correctLane]!.label;
    }
    return String(correctAnswer ?? "");
  }, [correctLane, safeOptions, correctAnswer]);

  const isLowTime = Boolean(timerLabel && /^00:0[0-5]$|^[0-3]s$/.test(timerLabel.trim()));

  const statusAnnouncement =
    phase === "READY"
      ? "Car Game ready. Tap Play Game to start racing."
      : phase === "PAUSED"
        ? "Race paused."
        : phase === "COMPLETED"
          ? "Race complete."
          : phase === "CORRECT"
            ? "Correct answer! Speed boost active."
            : phase === "INCORRECT"
              ? selectedOption === null
                ? "Time's up."
                : `Incorrect answer. Correct answer is ${String(correctAnswer)}.`
              : phase === "ANSWER_SELECTED"
                ? "Answer submitted."
                : "Racing. Touch any answer car to submit.";

  const activePlayerLane = playerLane ?? effectiveSelectedLane;
  const playerLaneAttr = activePlayerLane !== null && activePlayerLane >= 0 && activePlayerLane <= 3
    ? String(activePlayerLane)
    : "center";

  const canTapCar = phase === "RUNNING" && !disabled && !feedback && !finalSubmitReady;

  return (
    <section
      className="mcq-game-shell car-game-shell"
      aria-label="Math Racer Car Game"
      data-testid="mcq-game-fullscreen"
      data-phase={phase}
    >
      <div
        className={`car-game-stage ${trackStateClass}`}
        tabIndex={0}
        role="region"
        aria-label="Math racing track with four touch-to-answer option cars"
        data-swipe-ignore-app-section="true"
        data-swipe-ignore-back="true"
        onKeyDown={handleStageKeyDown}
        onContextMenu={(event) => event.preventDefault()}
      >
        {/* Background highway scene (always crisp, pure CSS/SVG, no WebGL required) */}
        <div className="car-game-sky" aria-hidden="true">
          <div className="car-game-horizon-glow" />
          <div className="car-game-skyline" />
        </div>

        <div className="car-game-track-wrap" aria-hidden="true">
          <div className="car-game-curb car-game-curb--left" />
          <div className="car-game-road">
            <div className="car-game-lane-dashes" />
            <div className="car-game-speed-streaks" />
          </div>
          <div className="car-game-curb car-game-curb--right" />
        </div>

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
                  disabled={phase !== "PAUSED" && (disabled || !!feedback || phase === "ANSWER_SELECTED" || submittedRef.current)}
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

        {/* Active Gameplay Layer */}
        {phase !== "READY" && (
          <div className="car-game-arena">
            {/* Prominent Question Board */}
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
              ) : (
                <p className="car-question-hint">Touch the right car to race ahead</p>
              )}
            </div>

            {/* Four Touch-to-Answer Option Cars */}
            {hasValidOptions ? (
              <div
                key={waveKey}
                className="car-options-grid"
                role="group"
                aria-label="Answer option cars"
                data-testid="car-options-grid"
              >
                {gateMappings.map((mapping, index) => {
                  const option = safeOptions[index];
                  const accentIndex = getCarGameLaneAccentIndex(index);
                  const isSelected = effectiveSelectedLane === index;
                  const isCorrectTarget = feedback !== null && correctLane === index;
                  const isWrongPick = feedback === "wrong" && isSelected;
                  const isCorrectPick = feedback === "correct" && isSelected;
                  const isDimmed = feedback !== null && !isCorrectTarget && !isSelected;

                  const classes = [
                    "car-option-car",
                    `car-option-car--lane-${accentIndex}`,
                    isSelected && feedback === null ? "is-selected" : "",
                    isCorrectPick ? "is-correct" : "",
                    isWrongPick ? "is-wrong" : "",
                    feedback === "wrong" && isCorrectTarget ? "is-revealed-answer" : "",
                    isDimmed ? "is-dimmed" : "",
                  ].filter(Boolean).join(" ");

                  const stateLabel = isCorrectPick
                    ? "Correct"
                    : isWrongPick
                      ? "Incorrect"
                      : feedback === "wrong" && isCorrectTarget
                        ? "Correct answer"
                        : undefined;

                  return (
                    <button
                      key={mapping.gateId}
                      ref={(el) => { optionButtonRefs.current[index] = el; }}
                      type="button"
                      className={classes}
                      data-testid={`car-option-${index}`}
                      data-gate-id={mapping.gateId}
                      data-option-id={mapping.optionId}
                      data-lane-id={mapping.laneId}
                      aria-label={`Car ${index + 1}: ${String(option?.value ?? mapping.optionValue)}${stateLabel ? `, ${stateLabel}` : ""}`}
                      aria-disabled={!canTapCar}
                      disabled={!canTapCar}
                      onClick={() => submitCarAnswer(index)}
                    >
                      <span className="car-option-key" aria-hidden="true">{index + 1}</span>
                      <span className="car-option-body">
                        <OptionCarGraphic accentIndex={accentIndex} />
                        <span className="car-option-plate">
                          <span className="car-option-value">{option?.label ?? String(mapping.optionValue)}</span>
                        </span>
                      </span>
                      {(isCorrectPick || isWrongPick || (feedback === "wrong" && isCorrectTarget)) && (
                        <span
                          className={`car-option-status car-option-status--${isWrongPick ? "wrong" : "correct"}`}
                          aria-hidden="true"
                        >
                          {isWrongPick ? <X size={13} strokeWidth={3} /> : <Check size={13} strokeWidth={3} />}
                          <span>{isWrongPick ? "Wrong" : isCorrectPick ? "Correct" : "Answer"}</span>
                        </span>
                      )}
                    </button>
                  );
                })}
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

            {/* Player Hero Race Car */}
            <div className="car-player-zone" aria-hidden="true">
              <div
                className={[
                  "car-player-anchor",
                  phase === "CORRECT" ? "is-boost" : "",
                  phase === "INCORRECT" ? "is-shake" : "",
                ].filter(Boolean).join(" ")}
                data-player-lane={playerLaneAttr}
              >
                {scorePopId > 0 && phase === "CORRECT" && (
                  <span key={scorePopId} className="car-score-pop">+1</span>
                )}
                <PlayerCarGraphic boosting={phase === "CORRECT" || phase === "ANSWER_SELECTED"} />
                <span className="car-player-badge">YOU</span>
              </div>
            </div>
          </div>
        )}

        {/* Start / Intro Screen */}
        {phase === "READY" && (
          <div className="car-overlay-scrim" role="dialog" aria-modal="true" aria-labelledby="car-game-intro-title">
            <div className="car-intro-card">
              <div className="car-intro-flag" aria-hidden="true">
                <Flag size={16} />
                <span>ARCADE MATH RACING</span>
              </div>
              <h1 id="car-game-intro-title" className="car-intro-title">Math Racer</h1>
              <p className="car-intro-subtitle">
                Read the question and tap the car carrying the right answer to surge ahead!
              </p>

              {/* Animated Racing Track Preview */}
              <div className="car-intro-preview" aria-hidden="true">
                <div className="car-intro-preview-road">
                  <div className="car-intro-preview-dashes" />
                </div>
                <div className="car-intro-preview-rivals">
                  <div className="car-preview-mini"><OptionCarGraphic accentIndex={0} /></div>
                  <div className="car-preview-mini"><OptionCarGraphic accentIndex={1} /></div>
                  <div className="car-preview-mini"><OptionCarGraphic accentIndex={2} /></div>
                  <div className="car-preview-mini"><OptionCarGraphic accentIndex={3} /></div>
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
                <li>Tap anywhere on an answer car to submit immediately.</li>
                <li>No steering or separate Submit button needed.</li>
                <li>Build streaks for nitro boosts and higher levels.</li>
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
                <button
                  type="button"
                  className="car-secondary-btn"
                  onClick={toggleGameSound}
                >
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

        {/* Race Completed Fallback (e.g. final timeout before auto-submit) */}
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
                  <p>Return to MCQ Games selection? Your current run will remain paused until you exit.</p>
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
                  <p>The track, cars, and countdown timer are safely paused.</p>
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
