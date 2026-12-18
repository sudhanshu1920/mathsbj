import { useCallback, useEffect, useLayoutEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { ArrowLeft, CarFront, Check, ChevronLeft, ChevronRight, Flame, Gauge, GraduationCap, Pause, Play, RotateCcw, Send, Timer, Trophy, Volume2, VolumeX, X } from "lucide-react";
import type { MCQGameValue } from "@/lib/mcqGame";
import {
  hasActiveMCQDrivingPointer,
  hasActiveMCQSpeedBoost,
  resolveMCQSteeringDirection,
  type MCQSteeringDirection,
  type MCQSteeringPointer,
} from "@/lib/mcqGameControls";
import {
  MCQ_GAME_CAR_CENTER_Z,
  MCQ_GAME_CAR_HALF_WIDTH,
  MCQ_GAME_COLLISION_Z,
  MCQ_GAME_GATE_CLEARANCE_Z,
  MCQ_GAME_GATE_HALF_WIDTH,
  MCQ_GAME_GATE_START_Z,
  MCQ_GAME_TRAVEL_DISTANCE,
  MCQ_GAME_LANE_X,
  MCQ_GAME_ROAD_SCROLL_UNITS_PER_MS,
  MCQ_GAME_BASE_SPEED_MULTIPLIER,
  MCQ_GAME_MAX_SPEED_MULTIPLIER,
  advanceMCQGameSpeed,
  advanceMCQGameSteering,
  clampMCQGameLane,
  resolveMCQGameLaneIndex,
  createMCQGateMappings,
  createMCQCoinRowStartZs,
  detectSweptGateCollision,
  resolveMCQGameGateTravelDurationMs,
} from "@/lib/mcqGamePhysics";
import {
  createCarDynamicsState,
  stepCarDynamics,
  triggerCarImpact,
} from "@/lib/mcqCarDynamics";
import { MCQParticleSystem } from "@/lib/mcqParticleSystem";
import {
  createMCQ3DScene,
  projectMCQCarAnchor,
  type MCQ3DScene,
  type MCQGateProjection,
} from "@/lib/mcq3dRenderer";
import { setGameImmersiveMode } from "@/lib/gameImmersiveMode";
import { getSettings, setSound } from "@/lib/settings";
import {
  createRacingAudioController,
  playCarBoost,
  playClick,
  playCoinCollect,
  playDriftScreech,
  playGearShift,
  playNitroSurge,
  preloadQuizAudioCues,
  type RacingAudioController,
} from "@/lib/sound";
import "./mcq-game.css";

const THEME_COUNT = 5;
const THEME_HOLD_MS = 22_000;
const THEME_FADE_MS = 3_600;
const SPEED_ARC_CIRCUMFERENCE = 40.84;
const CALLOUT_COOLDOWN_MS = 2_400;

const COIN_DOM_BASE_SIZE = 104;
const COIN_SAFE_ANSWER_WIDTH = 74;
const COIN_SAFE_ANSWER_HEIGHT = 64;
const CAR_OCCLUSION_Z = MCQ_GAME_CAR_CENTER_Z - 1.1;
const SWIPE_THRESHOLD_PX = 28;
const CAR_GAME_ASSET_BASE = `${import.meta.env.BASE_URL}assets/car-game/`;
const BACKDROP_ASSET_URL = `${CAR_GAME_ASSET_BASE}neon-nitro-backdrop.svg`;
const CAR_ASSET_URL = `${CAR_GAME_ASSET_BASE}neon-nitro-car.svg`;
const COIN_ASSET_URL = `${CAR_GAME_ASSET_BASE}neon-nitro-coin.svg`;

function isLowTimerLabel(timerLabel: string): boolean {
  if (timerLabel.startsWith("00:") || timerLabel === "0s") return true;
  const secondsMatch = /^(\d+)s$/.exec(timerLabel.trim());
  if (!secondsMatch) return false;
  return Number(secondsMatch[1]) <= 5;
}

function getOptionTextLength(label: ReactNode, fallbackValue: MCQGameValue): number {
  if (typeof label === "string" || typeof label === "number") return String(label).length;
  return String(fallbackValue).length;
}

export interface MCQWithGameOption {
  value: MCQGameValue;
  label: ReactNode;
}

type GamePhase = "INITIALIZING" | "RUNNING" | "ANSWERING" | "FEEDBACK" | "PAUSED" | "ERROR";

interface MCQWithGameProps {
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
  onSelectOption: (laneIndex: number, optionValue: MCQGameValue, gateId: string, contactTimestampMs?: number) => boolean | void;
  onFinalSubmit: () => void;
  onChangeGame?: () => void;
  onRestartGame?: () => void;
  onPauseChange?: (paused: boolean) => void;
}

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
  bestScore,
  disabled = false,
  finalSubmitReady,
  canFinalizeTest,
  onSelectOption,
  onFinalSubmit,
  onChangeGame,
  onRestartGame,
  onPauseChange,
}: MCQWithGameProps) => {
  const [phase, setPhase] = useState<GamePhase>("INITIALIZING");
  const [carSpriteReady, setCarSpriteReady] = useState(false);
  const [showRestartConfirmation, setShowRestartConfirmation] = useState(false);
  const [showExitConfirmation, setShowExitConfirmation] = useState(false);
  const [soundEnabled, setSoundEnabled] = useState(() => getSettings().sound);
  const [boosting, setBoosting] = useState(false);
  const [steeringDirection, setSteeringDirection] = useState<MCQSteeringDirection | null>(null);
  const [rendererError, setRendererError] = useState<string | null>(null);
  const [contextLost, setContextLost] = useState(false);
  const [streak, setStreak] = useState(0);
  const [themeIndex, setThemeIndex] = useState(0);
  const [callout, setCallout] = useState<{ text: string; kind: "drift" | "nitro" | "combo"; id: number } | null>(null);
  const [optimisticSelection, setOptimisticSelection] = useState<number | null>(null);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const fxCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const backdropRef = useRef<HTMLImageElement | null>(null);
  const speedKmhRef = useRef<HTMLSpanElement | null>(null);
  const gearRef = useRef<HTMLSpanElement | null>(null);
  const rpmFillRef = useRef<HTMLSpanElement | null>(null);
  const speedArcRef = useRef<SVGPathElement | null>(null);
  const nitroFillRef = useRef<HTMLSpanElement | null>(null);
  const plumeLeftRef = useRef<HTMLSpanElement | null>(null);
  const plumeRightRef = useRef<HTMLSpanElement | null>(null);
  const carImgRef = useRef<HTMLImageElement | null>(null);
  const laneReadoutRef = useRef<HTMLSpanElement | null>(null);
  const prevSpeedKmhRef = useRef(128);
  const dynamicsRef = useRef(createCarDynamicsState(MCQ_GAME_LANE_X[1]));
  const particleSystemRef = useRef(new MCQParticleSystem());
  const lastProjectionsRef = useRef<MCQGateProjection[]>([]);
  const lastCalloutAtRef = useRef(0);
  const calloutIdRef = useRef(0);
  const calloutTimerRef = useRef<number | null>(null);
  const themeStateRef = useRef({ current: 0, target: 0, elapsedMs: 0, fading: false });
  const nitroSurgePlayedRef = useRef(false);
  const streakRef = useRef(0);
  const lastFrameDeltaRef = useRef(16);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const topbarRef = useRef<HTMLDivElement | null>(null);
  const questionPanelRef = useRef<HTMLDivElement | null>(null);
  const controlsRef = useRef<HTMLDivElement | null>(null);
  const controlButtonBoundsRef = useRef<Array<{ left: number; right: number; top: number; bottom: number }>>([]);
  const canvasSizeRef = useRef<{ width: number; height: number }>({ width: 0, height: 0 });
  const answerScaleCacheRef = useRef<number[]>([1, 1, 1, 1]);
  const lastFeedbackQuestionRef = useRef<string | null>(null);
  const gateLabelRefs = useRef<Array<HTMLDivElement | null>>([]);
  const gateAnswerRefs = useRef<Array<HTMLSpanElement | null>>([]);
  const playerCarRef = useRef<HTMLDivElement | null>(null);
  const sceneRef = useRef<MCQ3DScene | null>(null);
  const racingAudioRef = useRef<RacingAudioController | null>(null);
  const frameRef = useRef<number | null>(null);
  const drawCurrentFrameRef = useRef<((timestamp?: number) => void) | null>(null);
  const scheduleFrameRef = useRef<(() => void) | null>(null);

  const laneRef = useRef(1);
  const targetCarXRef = useRef<number>(MCQ_GAME_LANE_X[1]);
  const carXRef = useRef<number>(MCQ_GAME_LANE_X[1]);
  const updateLaneReadout = useCallback((nextLane: number) => {
    const node = laneReadoutRef.current;
    const label = "Lane " + String(nextLane + 1);
    if (node && node.textContent !== label) node.textContent = label;
  }, []);
  const submittedRef = useRef(false);
  const phaseRef = useRef<GamePhase>("INITIALIZING");
  const disabledRef = useRef(disabled);
  const feedbackRef = useRef(feedback);
  const selectedOptionRef = useRef(selectedOption);
  const onSelectOptionRef = useRef(onSelectOption);
  const onFinalSubmitRef = useRef(onFinalSubmit);
  const finalSubmitInvokedRef = useRef(false);
  const exitRequestedFromPausedRef = useRef(false);
  const activeQuestionKeyRef = useRef(String(questionKey));
  const activeSessionKeyRef = useRef(String(sessionKey ?? "default"));
  const boostingRef = useRef(false);
  const speedMultiplierRef = useRef(MCQ_GAME_BASE_SPEED_MULTIPLIER);
  // Each real touchscreen pointer belongs to one explicit control. Releasing one ID
  // never alters another active speed or steering button.
  const activePointersRef = useRef<Map<number, MCQSteeringPointer>>(new Map());
  const pointerActivationOrderRef = useRef(0);
  const swipePointerRef = useRef<{ pointerId: number; startX: number; startY: number; handled: boolean } | null>(null);
  const speedDisplayRef = useRef<HTMLSpanElement | null>(null);
  const speedLinesRef = useRef<HTMLDivElement | null>(null);

  const collisionPassConsumedRef = useRef(false);
  const questionPanelBottomRef = useRef(0);
  const scrollOffsetRef = useRef(0);
  // Side-by-side golden coin wave: all four coins spawn together at start Z and move as one row.
  const gateZRef = useRef<number>(MCQ_GAME_GATE_START_Z);
  const gateStartZsRef = useRef(createMCQCoinRowStartZs(Math.min(4, options.length)));
  const gateZsRef = useRef<number[]>([...gateStartZsRef.current]);
  const nextGateZsRef = useRef<number[]>([...gateStartZsRef.current]);
  const crossingFractionsRef = useRef<Array<number | null>>([null, null, null, null]);
  const gateActiveRef = useRef<boolean[]>(Array.from({ length: 4 }, (_, index) => index < options.length));
  const gatePassedRef = useRef<boolean[]>([false, false, false, false]);
  const steerAngleRef = useRef(0);
  const gateElapsedMsRef = useRef(0);
  const activeRaceElapsedMsRef = useRef(0);
  const lastTimestampRef = useRef<number | null>(null);

  const latestPropsRef = useRef({
    questionKey: String(questionKey),
    sessionKey: String(sessionKey ?? "default"),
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
    disabled,
    finalSubmitReady,
    canFinalizeTest,
    onSelectOption,
    onFinalSubmit,
    onChangeGame,
    onRestartGame,
    onPauseChange,
  });
  latestPropsRef.current = {
    questionKey: String(questionKey),
    sessionKey: String(sessionKey ?? "default"),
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
    disabled,
    finalSubmitReady,
    canFinalizeTest,
    onSelectOption,
    onFinalSubmit,
    onChangeGame,
    onRestartGame,
    onPauseChange,
  };

  const nextMappings = createMCQGateMappings(questionKey, options.map((option) => option.value));
  const gateMappingsRef = useRef(nextMappings);
  const mappingsHaveChanged =
    gateMappingsRef.current.length !== nextMappings.length ||
    gateMappingsRef.current.some((mapping, index) =>
      mapping.gateId !== nextMappings[index]?.gateId ||
      !Object.is(mapping.optionValue, nextMappings[index]?.optionValue),
    );
  if (mappingsHaveChanged) gateMappingsRef.current = nextMappings;
  const gateMappings = gateMappingsRef.current;

  // Lock driving and answer gates only after a finite test is fully answered.
  // Infinite sessions may offer whole-session Submit while gameplay is still live.
  disabledRef.current = disabled || finalSubmitReady;
  feedbackRef.current = feedback;
  selectedOptionRef.current = selectedOption;
  onSelectOptionRef.current = onSelectOption;
  onFinalSubmitRef.current = onFinalSubmit;

  const syncBoostState = useCallback(() => {
    const nextBoosting = hasActiveMCQSpeedBoost(activePointersRef.current);
    if (boostingRef.current !== nextBoosting) {
      boostingRef.current = nextBoosting;
      setBoosting(nextBoosting);
    }
  }, []);

  const syncSteeringState = useCallback(() => {
    const nextDirection = resolveMCQSteeringDirection(activePointersRef.current);
    setSteeringDirection((previous) => previous === nextDirection ? previous : nextDirection);
  }, []);

  const releaseControlPointer = useCallback((pointerId: number) => {
    if (!activePointersRef.current.delete(pointerId)) return;
    syncBoostState();
    syncSteeringState();
  }, [syncBoostState, syncSteeringState]);

  const clearActiveControls = useCallback(() => {
    activePointersRef.current.clear();
    swipePointerRef.current = null;
    syncBoostState();
    syncSteeringState();
  }, [syncBoostState, syncSteeringState]);

  // Answer transitions clear question-local steering but preserve a physically held throttle.
  const clearSteeringControls = useCallback(() => {
    swipePointerRef.current = null;
    for (const [pointerId, pointer] of activePointersRef.current) {
      if (pointer.control === "steering") activePointersRef.current.delete(pointerId);
    }
    syncBoostState();
    syncSteeringState();
  }, [syncBoostState, syncSteeringState]);

  const startControlPointer = (
    event: ReactPointerEvent<HTMLButtonElement>,
    control: "speed" | "steering",
    direction: -1 | 1,
  ) => {
    event.preventDefault();
    event.stopPropagation();
    if (
      (typeof event.button === "number" && event.button !== 0) ||
      !Number.isFinite(event.pointerId) ||
      disabledRef.current ||
      phaseRef.current !== "RUNNING" ||
      submittedRef.current ||
      feedbackRef.current ||
      activePointersRef.current.has(event.pointerId)
    ) return;

    const pointerId = event.pointerId;
    const press: MCQSteeringPointer = {
      pointerId,
      control,
      direction,
      startedAt: performance.now(),
      activationOrder: ++pointerActivationOrderRef.current,
      startX: Number.isFinite(event.clientX) ? event.clientX : 0,
      startY: Number.isFinite(event.clientY) ? event.clientY : 0,
      movementExceeded: false,
      boostTriggered: control === "speed",
      laneMoveApplied: true,
    };
    activePointersRef.current.set(pointerId, press);
    racingAudioRef.current?.unlock();
    if (control === "speed" && !boostingRef.current) {
      playCarBoost();
    }
    try {
      event.currentTarget.setPointerCapture(pointerId);
    } catch {
      // Embedded WebViews may not implement pointer capture; pointer IDs remain isolated.
    }
    syncBoostState();
    syncSteeringState();
  };

  const endControlPointer = (event: ReactPointerEvent<HTMLButtonElement>) => {
    event.preventDefault();
    event.stopPropagation();
    const pointerId = event.pointerId;
    // Pointer Events always carry a pointer ID. An inactive/stale ID is ignored;
    // never infer a missing mouse ID from a different finger still holding a control.
    if (!Number.isFinite(pointerId) || !activePointersRef.current.has(pointerId)) return;
    releaseControlPointer(pointerId);
  };

  const setPausedState = useCallback((nextPaused: boolean, force = false) => {
    const current = latestPropsRef.current;
    if (nextPaused && !force && (
      current.disabled ||
      current.feedback ||
      current.finalSubmitReady ||
      submittedRef.current ||
      phaseRef.current === "ANSWERING"
    )) return;

    const currentlyPaused = phaseRef.current === "PAUSED";
    if (currentlyPaused === nextPaused) return;

    if (nextPaused) {
      phaseRef.current = "PAUSED";
      setPhase("PAUSED");
      clearActiveControls();
      steerAngleRef.current = 0;
      lastTimestampRef.current = null;
      racingAudioRef.current?.pause();
      if (frameRef.current !== null && typeof window.cancelAnimationFrame === "function") {
        window.cancelAnimationFrame(frameRef.current);
      }
      frameRef.current = null;
      drawCurrentFrameRef.current?.();
      current.onPauseChange?.(true);
      return;
    }

    if (document.hidden) return;
    const resumePhase: GamePhase = current.feedback
      ? "FEEDBACK"
      : submittedRef.current
        ? "ANSWERING"
        : "RUNNING";
    phaseRef.current = resumePhase;
    setPhase(resumePhase);
    lastTimestampRef.current = null;
    racingAudioRef.current?.resume();
    void setGameImmersiveMode(true);
    current.onPauseChange?.(false);
    scheduleFrameRef.current?.();
  }, [clearActiveControls]);

  const changeLane = useCallback((direction: -1 | 1) => {
    if (disabledRef.current || phaseRef.current !== "RUNNING" || submittedRef.current) return;
    const nextLane = clampMCQGameLane(laneRef.current, direction);
    if (nextLane === laneRef.current) return;
    laneRef.current = nextLane;
    targetCarXRef.current = MCQ_GAME_LANE_X[nextLane];
    updateLaneReadout(nextLane);
  }, [updateLaneReadout]);

  const selectLaneAnswer = useCallback((mappingIndex: number, contactTimestampMs?: number) => {
    const mapping = gateMappingsRef.current[mappingIndex];
    const phaseAllowsSelection = phaseRef.current === "RUNNING" || phaseRef.current === "ERROR";
    if (
      !mapping ||
      mapping.questionId !== activeQuestionKeyRef.current ||
      !phaseAllowsSelection ||
      disabledRef.current ||
      submittedRef.current ||
      feedbackRef.current
    ) return;

    if (selectedOptionRef.current === mapping.laneIndex) return;

    // Clear active steering on answer commit so a held steering finger cannot
    // pull the car away from the lane it is gliding toward. A physically held
    // Speed/Nitro throttle is intentionally preserved across the transition.
    clearSteeringControls();

    // A gate selection is the per-question commit event. Lock synchronously
    // before the existing Quiz Engine callback runs so touch/collision races
    // cannot record the same answer twice.
    const questionKeyAtSelection = activeQuestionKeyRef.current;
    const previousPhase = phaseRef.current;
    collisionPassConsumedRef.current = true;
    selectedOptionRef.current = mapping.laneIndex;
    submittedRef.current = true;
    phaseRef.current = "ANSWERING";
    setPhase("ANSWERING");

    const releaseRejectedSelection = () => {
      if (activeQuestionKeyRef.current !== questionKeyAtSelection || feedbackRef.current) return;
      // A rejected engine commit must release both locks. Otherwise one stale
      // tap or collision permanently disables answering for this question.
      collisionPassConsumedRef.current = false;
      submittedRef.current = false;
      selectedOptionRef.current = latestPropsRef.current.selectedOption;
      phaseRef.current = previousPhase;
      setOptimisticSelection(null);
      setPhase(previousPhase);
    };

    racingAudioRef.current?.unlock();
    playCoinCollect(streakRef.current);
    try {
      const accepted = onSelectOptionRef.current(mapping.laneIndex, mapping.optionValue, mapping.gateId, contactTimestampMs);
      if (accepted === false) {
        releaseRejectedSelection();
        return;
      }
    } catch (error) {
      releaseRejectedSelection();
      throw error;
    }

    // Accepted coin collision: commit the answer immediately and glide into that lane.
    setOptimisticSelection(mapping.laneIndex);
    targetCarXRef.current = MCQ_GAME_LANE_X[mapping.laneIndex];
    laneRef.current = mapping.laneIndex;
    updateLaneReadout(mapping.laneIndex);
  }, [clearSteeringControls, updateLaneReadout]);

  const handleStagePointerDown = useCallback((event: ReactPointerEvent<HTMLDivElement>) => {
    if (
      (typeof event.button === "number" && event.button !== 0) ||
      !Number.isFinite(event.pointerId) ||
      activePointersRef.current.has(event.pointerId) ||
      disabledRef.current ||
      phaseRef.current !== "RUNNING" ||
      submittedRef.current ||
      feedbackRef.current
    ) return;
    swipePointerRef.current = {
      pointerId: event.pointerId,
      startX: Number.isFinite(event.clientX) ? event.clientX : 0,
      startY: Number.isFinite(event.clientY) ? event.clientY : 0,
      handled: false,
    };
  }, []);

  const handleStagePointerMove = useCallback((event: ReactPointerEvent<HTMLDivElement>) => {
    const swipe = swipePointerRef.current;
    if (!swipe || swipe.handled || swipe.pointerId !== event.pointerId) return;
    if (disabledRef.current || phaseRef.current !== "RUNNING" || submittedRef.current || feedbackRef.current) {
      swipePointerRef.current = null;
      return;
    }
    const dx = event.clientX - swipe.startX;
    const dy = event.clientY - swipe.startY;
    if (Math.abs(dx) >= SWIPE_THRESHOLD_PX && Math.abs(dx) > Math.abs(dy) * 1.2) {
      swipe.handled = true;
      racingAudioRef.current?.unlock();
      changeLane(dx < 0 ? -1 : 1);
    }
  }, [changeLane]);

  const handleStagePointerEnd = useCallback((event: ReactPointerEvent<HTMLDivElement>) => {
    if (swipePointerRef.current?.pointerId === event.pointerId) {
      swipePointerRef.current = null;
    }
  }, []);

  const submitWholeTest = useCallback(() => {
    const current = latestPropsRef.current;
    if (!current.canFinalizeTest || current.disabled || finalSubmitInvokedRef.current) return;

    // This control finalizes a whole session only; it never submits an answer.
    finalSubmitInvokedRef.current = true;
    racingAudioRef.current?.unlock();
    playClick();
    onFinalSubmitRef.current();
  }, []);

  const toggleGameSound = useCallback(() => {
    const nextEnabled = !getSettings().sound;
    setSound(nextEnabled);
    setSoundEnabled(nextEnabled);
    // Silence or re-arm the engine loop immediately without waiting for the next frame.
    racingAudioRef.current?.setMuted?.(!nextEnabled);
    if (nextEnabled) {
      racingAudioRef.current?.unlock();
      playClick();
    }
  }, []);

  const requestExitConfirmation = useCallback(() => {
    if (!latestPropsRef.current.onChangeGame) return;
    exitRequestedFromPausedRef.current = phaseRef.current === "PAUSED";
    setShowRestartConfirmation(false);
    if (!exitRequestedFromPausedRef.current) setPausedState(true, true);
    setShowExitConfirmation(true);
  }, [setPausedState]);

  const cancelExitConfirmation = useCallback(() => {
    setShowExitConfirmation(false);
    if (!exitRequestedFromPausedRef.current) setPausedState(false);
    exitRequestedFromPausedRef.current = false;
  }, [setPausedState]);

  const confirmExitGame = useCallback(() => {
    setShowExitConfirmation(false);
    exitRequestedFromPausedRef.current = false;
    latestPropsRef.current.onChangeGame?.();
  }, []);

  useEffect(() => {
    if (carImgRef.current?.complete && carImgRef.current.naturalWidth > 0) {
      setCarSpriteReady(true);
    }
  }, []);

  useEffect(() => {
    preloadQuizAudioCues();
    const controller = createRacingAudioController(MCQ_GAME_BASE_SPEED_MULTIPLIER, MCQ_GAME_MAX_SPEED_MULTIPLIER);
    racingAudioRef.current = controller;
    return () => {
      controller.dispose();
      if (racingAudioRef.current === controller) racingAudioRef.current = null;
    };
  }, []);

  useEffect(() => {
    const syncSoundSetting = () => {
      const nextSound = getSettings().sound;
      setSoundEnabled(nextSound);
      racingAudioRef.current?.setMuted?.(!nextSound);
    };
    window.addEventListener("settings-updated", syncSoundSetting);
    return () => window.removeEventListener("settings-updated", syncSoundSetting);
  }, []);

  const triggerCallout = useCallback((text: string, kind: "drift" | "nitro" | "combo", bypassCooldown = false) => {
    const now = typeof performance !== "undefined" ? performance.now() : Date.now();
    if (!bypassCooldown && now - lastCalloutAtRef.current < CALLOUT_COOLDOWN_MS) return;
    lastCalloutAtRef.current = now;
    calloutIdRef.current += 1;
    setCallout({ text, kind, id: calloutIdRef.current });
    if (calloutTimerRef.current !== null) window.clearTimeout(calloutTimerRef.current);
    calloutTimerRef.current = window.setTimeout(() => {
      calloutTimerRef.current = null;
      setCallout(null);
    }, 820);
  }, []);

  useEffect(() => {
    return () => {
      if (calloutTimerRef.current !== null) window.clearTimeout(calloutTimerRef.current);
    };
  }, []);

  useEffect(() => {
    const currentKey = String(questionKey);
    if (!feedback) return;
    const token = currentKey + ":" + feedback;
    if (lastFeedbackQuestionRef.current === token) return;
    lastFeedbackQuestionRef.current = token;
    triggerCarImpact(dynamicsRef.current, feedback);
    const chosenIdx = selectedOptionRef.current ?? optimisticSelection;
    const hitProj = typeof chosenIdx === "number" ? lastProjectionsRef.current[chosenIdx] : undefined;
    if (hitProj) {
      particleSystemRef.current.spawnCoinBurst(
        hitProj.x,
        hitProj.y,
        feedback,
        feedback === "correct" ? streakRef.current + 1 : 0,
      );
      if (frameRef.current === null) drawCurrentFrameRef.current?.();
    }
    if (feedback === "correct") {
      setStreak((previous) => {
        const next = previous + 1;
        streakRef.current = next;
        if (next >= 3) triggerCallout(`COMBO ×${next}!`, "combo", true);
        return next;
      });
    } else {
      streakRef.current = 0;
      setStreak(0);
    }
  }, [feedback, questionKey, optimisticSelection, triggerCallout]);

  useEffect(() => {
    const previousHtmlOverflow = document.documentElement.style.overflow;
    const previousBodyOverflow = document.body.style.overflow;
    const previousOverscroll = document.body.style.overscrollBehavior;
    document.documentElement.style.overflow = "hidden";
    document.body.style.overflow = "hidden";
    document.body.style.overscrollBehavior = "none";
    const handleWindowBlur = () => setPausedState(true, true);
    const handleWindowFocus = () => {
      if (!document.hidden && phaseRef.current !== "PAUSED") racingAudioRef.current?.resume();
    };
    const handleVisibilityChange = () => {
      if (document.hidden) {
        setPausedState(true, true);
        return;
      }

      // Returning to the app never silently resumes the race. The player must
      // press Resume so the racing loop and quiz timer restart together.
      if (phaseRef.current !== "PAUSED") {
        void setGameImmersiveMode(true);
        racingAudioRef.current?.resume();
      }
    };
    const handlePageHide = () => setPausedState(true, true);
    window.addEventListener("blur", handleWindowBlur);
    window.addEventListener("focus", handleWindowFocus);
    window.addEventListener("pagehide", handlePageHide);
    document.addEventListener("visibilitychange", handleVisibilityChange);
    void setGameImmersiveMode(true);

    return () => {
      window.removeEventListener("blur", handleWindowBlur);
      window.removeEventListener("focus", handleWindowFocus);
      window.removeEventListener("pagehide", handlePageHide);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      clearActiveControls();
      boostingRef.current = false;
      void setGameImmersiveMode(false);
      document.documentElement.style.overflow = previousHtmlOverflow;
      document.body.style.overflow = previousBodyOverflow;
      document.body.style.overscrollBehavior = previousOverscroll;
    };
  }, [clearActiveControls, setPausedState]);

  useEffect(() => {
    const panel = questionPanelRef.current;
    const topbar = topbarRef.current;
    const controls = controlsRef.current;
    const stage = stageRef.current;
    if (!panel || !topbar || !controls || !stage) return;

    // Keep the question anchored to the *actual* HUD height. The HUD wraps on
    // small phones, so a fixed top offset can put the question underneath it.
    const measureLayout = () => {
      const topbarBottom = topbar.getBoundingClientRect().bottom;
      const questionGap = window.innerHeight <= 520 ? 8 : 12;
      stage.style.setProperty(
        "--mcq-game-question-top",
        `${Math.ceil(topbarBottom + questionGap)}px`,
      );
      questionPanelBottomRef.current = panel.getBoundingClientRect().bottom + 8;
      stage.style.setProperty(
        "--mcq-game-callout-top",
        `${Math.ceil(panel.getBoundingClientRect().bottom + 8)}px`,
      );
      const canvas = canvasRef.current;
      canvasSizeRef.current = {
        width: (canvas?.clientWidth || stage.clientWidth || window.innerWidth || 320),
        height: (canvas?.clientHeight || stage.clientHeight || window.innerHeight || 360),
      };
      // Cache only three screen-space button bounds on resize/remeasure, not per frame.
      controlButtonBoundsRef.current = Array.from(controls.querySelectorAll("button"), (button) => {
        const rect = button.getBoundingClientRect();
        return { left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom };
      });
    };
    measureLayout();

    let observer: ResizeObserver | undefined;
    if (typeof ResizeObserver !== "undefined") {
      observer = new ResizeObserver(measureLayout);
      observer.observe(stage);
      observer.observe(topbar);
      observer.observe(panel);
      observer.observe(controls);
    }
    window.addEventListener("resize", measureLayout);
    window.addEventListener("orientationchange", measureLayout);
    return () => {
      observer?.disconnect();
      window.removeEventListener("resize", measureLayout);
      window.removeEventListener("orientationchange", measureLayout);
      stage.style.removeProperty("--mcq-game-question-top");
      stage.style.removeProperty("--mcq-game-callout-top");
    };
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const particleSystem = particleSystemRef.current;

    let scene: MCQ3DScene;
    try {
      scene = createMCQ3DScene(canvas, {
        onContextLost: () => setContextLost(true),
        onContextRestored: () => {
          setContextLost(false);
          drawCurrentFrameRef.current?.();
          scheduleFrameRef.current?.();
        },
      });
    } catch {
      phaseRef.current = "ERROR";
      setPhase("ERROR");
      setRendererError("3D graphics are unavailable. Reload the game to drive through the answer coins.");
      return;
    }

    sceneRef.current = scene;
    setRendererError(null);
    setContextLost(false);

    const prefersReducedMotion = typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    let fxCtx: CanvasRenderingContext2D | null = null;
    const initFxContext = () => {
      const fxCanvas = fxCanvasRef.current;
      if (!fxCanvas) return;
      try {
        const candidate = fxCanvas.getContext("2d");
        fxCtx = candidate &&
          typeof candidate.clearRect === "function" &&
          typeof candidate.setTransform === "function"
          ? candidate
          : null;
      } catch {
        fxCtx = null;
      }
    };
    initFxContext();

    const syncFxCanvasSize = (viewWidth: number, viewHeight: number) => {
      const fxCanvas = fxCanvasRef.current;
      if (!fxCanvas || !fxCtx) return;
      const dpr = Math.min(1.5, Math.max(1, window.devicePixelRatio || 1));
      const targetW = Math.max(1, Math.round(viewWidth * dpr));
      const targetH = Math.max(1, Math.round(viewHeight * dpr));
      if (fxCanvas.width !== targetW || fxCanvas.height !== targetH) {
        fxCanvas.width = targetW;
        fxCanvas.height = targetH;
      }
      fxCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    const renderFrame = () => {
      const actualSpeed = speedMultiplierRef.current;
      const dynamics = dynamicsRef.current;
      const speedDisplay = speedDisplayRef.current;
      if (speedDisplay) {
        const speedText = Math.round(actualSpeed * 100) + "%";
        if (speedDisplay.textContent !== speedText) speedDisplay.textContent = speedText;
      }
      const speedKmhEl = speedKmhRef.current;
      if (speedKmhEl) {
        const kmhText = String(dynamics.speedKmh);
        if (speedKmhEl.textContent !== kmhText) speedKmhEl.textContent = kmhText;
      }
      const gearEl = gearRef.current;
      if (gearEl) {
        const gearText = "G" + String(dynamics.gear);
        if (gearEl.textContent !== gearText) gearEl.textContent = gearText;
      }
      const rpmFill = rpmFillRef.current;
      if (rpmFill) {
        const rpmScale = "scaleX(" + Math.min(1, Math.max(0.08, dynamics.rpmProgress)).toFixed(3) + ")";
        if (rpmFill.style.transform !== rpmScale) rpmFill.style.transform = rpmScale;
        rpmFill.classList.toggle("is-redline", dynamics.rpmProgress > 0.86);
      }
      const stageEl = stageRef.current;
      const isBrakingNow = !boostingRef.current &&
        (dynamics.speedKmh < prevSpeedKmhRef.current && actualSpeed > MCQ_GAME_BASE_SPEED_MULTIPLIER + 0.08);
      prevSpeedKmhRef.current = dynamics.speedKmh;
      if (stageEl) {
        stageEl.classList.toggle("mcq-game-stage--braking", isBrakingNow || feedbackRef.current === "wrong");
      }
      const speedArc = speedArcRef.current;
      if (speedArc) {
        const progress = Math.min(1, Math.max(0, (actualSpeed - MCQ_GAME_BASE_SPEED_MULTIPLIER) / (MCQ_GAME_MAX_SPEED_MULTIPLIER - MCQ_GAME_BASE_SPEED_MULTIPLIER)));
        const offset = (SPEED_ARC_CIRCUMFERENCE * (1 - progress)).toFixed(2);
        if (speedArc.style.strokeDashoffset !== offset) speedArc.style.strokeDashoffset = offset;
      }
      const nitroFill = nitroFillRef.current;
      if (nitroFill) {
        const nitroTransform = "scaleX(" + Math.min(1, Math.max(0.06, dynamics.nitroHeat)).toFixed(3) + ")";
        if (nitroFill.style.transform !== nitroTransform) nitroFill.style.transform = nitroTransform;
      }
      const speedLines = speedLinesRef.current;
      if (speedLines) {
        const intensity = Math.max(0, Math.min(0.45,
          ((actualSpeed - MCQ_GAME_BASE_SPEED_MULTIPLIER) /
            (MCQ_GAME_MAX_SPEED_MULTIPLIER - MCQ_GAME_BASE_SPEED_MULTIPLIER)) * 0.45,
        ));
        const opacity = String(intensity);
        if (speedLines.style.opacity !== opacity) speedLines.style.opacity = opacity;
        const duration = Math.max(0.22, 1.25 / actualSpeed);
        const animationDuration = String(duration) + "s";
        if (speedLines.style.getPropertyValue("--mcq-game-speed-streak-duration") !== animationDuration) {
          speedLines.style.setProperty("--mcq-game-speed-streak-duration", animationDuration);
        }
      }

      const tState = themeStateRef.current;
      const themeMix = tState.fading ? Math.min(1, tState.elapsedMs / THEME_FADE_MS) : 0;

      const projections = scene.render({
        carX: carXRef.current,
        steerAngle: steerAngleRef.current,
        scrollOffset: scrollOffsetRef.current,
        gateZ: gateZRef.current,
        gateZs: gateZsRef.current,
        gateActive: gateActiveRef.current,
        activeElapsedMs: activeRaceElapsedMsRef.current,
        speedMultiplier: actualSpeed,
        boosting: boostingRef.current,
        selectedLane: selectedOptionRef.current,
        feedback: feedbackRef.current,
        reducedMotion: prefersReducedMotion,
        curveAmount: dynamics.roadCurve,
        shakeX: dynamics.shakeX,
        shakeY: dynamics.shakeY,
        bodyRoll: dynamics.roll,
        themeIndex: tState.current,
        targetThemeIndex: tState.target,
        themeMix,
      });
      lastProjectionsRef.current = projections;

      const measured = canvasSizeRef.current;
      const viewWidth = measured.width || canvas.clientWidth || window.innerWidth || 320;
      const viewHeight = measured.height || canvas.clientHeight || window.innerHeight || 360;
      const anchor = projectMCQCarAnchor(
        carXRef.current,
        viewWidth,
        viewHeight,
        actualSpeed,
        boostingRef.current,
        prefersReducedMotion,
        steerAngleRef.current,
        activeRaceElapsedMsRef.current,
      );

      const vanishingX = typeof anchor.vanishingX === "number" ? anchor.vanishingX : viewWidth * 0.5;
      const horizonY = typeof anchor.horizonY === "number" ? anchor.horizonY : viewHeight * 0.42;

      const backdrop = backdropRef.current;
      if (backdrop && typeof anchor.horizonY === "number") {
        // Keep the full sky, mountain, hot-air balloon, skyline & waterfall visible on tablets and phones.
        const horizonOffsetPx = Math.max(-24, Math.min(36, anchor.horizonY - viewHeight * 0.34));
        const curveParallax = prefersReducedMotion ? 0 : dynamics.roadCurve * -18;
        const parallaxX = prefersReducedMotion
          ? 0
          : Math.max(-22, Math.min(22, (vanishingX - viewWidth * 0.5) * 0.12 + curveParallax));
        const backdropTransform =
          "translate3d(" + parallaxX.toFixed(1) + "px," + horizonOffsetPx.toFixed(1) + "px,0)";
        if (backdrop.style.transform !== backdropTransform) backdrop.style.transform = backdropTransform;
      }

      const playerCar = playerCarRef.current;
      if (playerCar) {
        const tiltDeg = prefersReducedMotion
          ? 0
          : Math.max(-8.5, Math.min(8.5, (steerAngleRef.current * -26) + (dynamics.roll * 24)));
        const carScale = anchor.width / 220;
        const squatScaleY = prefersReducedMotion ? 1 : Math.max(0.92, Math.min(1.06, 1 + dynamics.pitch * 0.9));
        const bouncePx = prefersReducedMotion ? 0 : dynamics.suspensionBounce * 115;
        const carTransform =
          "translate3d(" + (anchor.x + dynamics.shakeX * 0.35).toFixed(2) + "px," + (anchor.y + bouncePx + dynamics.shakeY * 0.25).toFixed(2) + "px,0) " +
          "translate(-50%,-88%) " +
          "scale(" + carScale.toFixed(4) + "," + (carScale * squatScaleY).toFixed(4) + ") " +
          "rotate(" + tiltDeg.toFixed(2) + "deg)";
        if (playerCar.style.transform !== carTransform) playerCar.style.transform = carTransform;
        const carOpacity = anchor.visible ? "1" : "0";
        if (playerCar.style.opacity !== carOpacity) playerCar.style.opacity = carOpacity;
      }

      // Direct GPU-ref exhaust flicker eliminates infinite CSS keyframe compositor churn.
      const plumeLeft = plumeLeftRef.current;
      const plumeRight = plumeRightRef.current;
      if (plumeLeft && plumeRight) {
        const boostNorm = Math.max(0, Math.min(1, (actualSpeed - MCQ_GAME_BASE_SPEED_MULTIPLIER) / (MCQ_GAME_MAX_SPEED_MULTIPLIER - MCQ_GAME_BASE_SPEED_MULTIPLIER)));
        const tSec = activeRaceElapsedMsRef.current * 0.001;
        const baseScaleY = feedbackRef.current === "wrong"
          ? 0.65
          : feedbackRef.current === "correct"
            ? 1.56
            : 0.92 + boostNorm * 0.56 + (boostingRef.current ? 0.22 : 0);
        const flickerL = prefersReducedMotion ? 1 : 0.92 + Math.sin(tSec * 44) * 0.09;
        const flickerR = prefersReducedMotion ? 1 : 0.92 + Math.cos(tSec * 47 + 0.8) * 0.09;
        const scaleX = (boostingRef.current ? 1.18 : 0.98 + boostNorm * 0.14).toFixed(3);
        const leftTf = "scale(" + scaleX + "," + (baseScaleY * flickerL).toFixed(3) + ")";
        const rightTf = "scale(" + scaleX + "," + (baseScaleY * flickerR).toFixed(3) + ")";
        if (plumeLeft.style.transform !== leftTf) plumeLeft.style.transform = leftTf;
        if (plumeRight.style.transform !== rightTf) plumeRight.style.transform = rightTf;
        const pOp = feedbackRef.current === "wrong" ? "0.52" : boostingRef.current ? "0.98" : (0.68 + boostNorm * 0.22).toFixed(2);
        if (plumeLeft.style.opacity !== pOp) plumeLeft.style.opacity = pOp;
        if (plumeRight.style.opacity !== pOp) plumeRight.style.opacity = pOp;
      }

      if (fxCtx) {
        syncFxCanvasSize(viewWidth, viewHeight);
        const fx = particleSystemRef.current;
        const frameDt = lastFrameDeltaRef.current;
        if (!prefersReducedMotion && phaseRef.current !== "PAUSED" && frameDt > 0) {
          fx.spawnNitroEmbers(
            anchor.x,
            anchor.y,
            anchor.width,
            dynamics.nitroHeat,
            frameDt,
            feedbackRef.current,
          );
          fx.spawnDriftFX(
            anchor.x,
            anchor.y,
            anchor.width,
            dynamics.vx,
            dynamics.driftIntensity,
            frameDt,
          );
          fx.spawnSkidMarks(
            anchor.x,
            anchor.y,
            anchor.width,
            actualSpeed,
            dynamics.driftIntensity,
            frameDt,
          );
          fx.spawnSpeedStreaks(
            viewWidth,
            viewHeight,
            vanishingX,
            horizonY,
            actualSpeed,
            boostingRef.current,
            frameDt,
          );
        }
        fx.stepAndDraw(fxCtx, viewWidth, viewHeight, phaseRef.current === "PAUSED" ? 0 : frameDt, prefersReducedMotion);
        if (!feedbackRef.current) {
          fx.drawCoinShadows(fxCtx, projections, selectedOptionRef.current, null);
        } else {
          fx.drawCoinShadows(fxCtx, projections, selectedOptionRef.current, feedbackRef.current);
        }
        fx.drawTargetReticlesAndSheen(
          fxCtx,
          projections,
          laneRef.current,
          activeRaceElapsedMsRef.current * 0.001,
          feedbackRef.current,
          selectedOptionRef.current,
          prefersReducedMotion,
        );
      }

      const panelBottom = questionPanelBottomRef.current;
      const controlBounds = controlButtonBoundsRef.current;
      const cachedScales = answerScaleCacheRef.current;
      const currentOptions = latestPropsRef.current.options;
      for (let index = 0; index < projections.length; index += 1) {
        const projection = projections[index];
        const element = gateLabelRefs.current[index];
        if (!projection || !element) continue;
        let controlFade = 1;
        for (let boundIndex = 0; boundIndex < controlBounds.length; boundIndex += 1) {
          const bounds = controlBounds[boundIndex]!;
          if (
            projection.x >= bounds.left - 8 &&
            projection.x <= bounds.right + 8 &&
            projection.y >= bounds.top - 8 &&
            projection.y <= bounds.bottom + 8
          ) {
            controlFade = 0.22;
            break;
          }
        }
        const coinDiameter = Math.min(projection.width, projection.height);
        const coinRadius = coinDiameter / 2;
        const belowHud = (projection.y - coinRadius) > panelBottom;
        const depthZ = typeof projection.depthZ === "number" ? projection.depthZ : gateZsRef.current[index] ?? MCQ_GAME_GATE_START_Z;
        const spawnFade = prefersReducedMotion
          ? 1
          : Math.min(1, Math.max(0.25, (depthZ - MCQ_GAME_GATE_START_Z - 1.2) / 1.4));
        const shouldShow = projection.visible && belowHud;

        // GPU-composited motion only with uniform scaling so every coin remains a true circle.
        const coinScale = coinDiameter / COIN_DOM_BASE_SIZE;
        const transform =
          "translate3d(" + projection.x.toFixed(2) + "px," + projection.y.toFixed(2) + "px,0) " +
          "translate(-50%,-50%) " +
          "scale(" + coinScale.toFixed(4) + "," + coinScale.toFixed(4) + ")";
        if (element.style.transform !== transform) element.style.transform = transform;
        const nextZIndex = depthZ > CAR_OCCLUSION_Z ? "3" : "5";
        if (element.style.zIndex !== nextZIndex) element.style.zIndex = nextZIndex;
        const opacity = shouldShow ? (spawnFade * controlFade).toFixed(2) : "0";
        if (element.style.opacity !== opacity) element.style.opacity = opacity;
        const visibility = shouldShow ? "visible" : "hidden";
        if (element.style.visibility !== visibility) element.style.visibility = visibility;

        const answer = gateAnswerRefs.current[index];
        if (answer) {
          const cachedScale = cachedScales[index];
          const textLength = getOptionTextLength(currentOptions[index]?.label, gateMappingsRef.current[index]?.optionValue ?? "");
          const fallbackScale = textLength <= 2 ? 1.02 : textLength === 3 ? 0.90 : textLength <= 5 ? 0.74 : textLength <= 8 ? 0.58 : 0.44;
          const answerScale = typeof cachedScale === "number" && cachedScale > 0 && cachedScale < 1.2
            ? cachedScale
            : fallbackScale;
          const answerTransform = "scale(" + answerScale.toFixed(3) + ")";
          if (answer.style.transform !== answerTransform) answer.style.transform = answerTransform;
        }
      }
    };
    drawCurrentFrameRef.current = renderFrame;

    const isRaceLoopPhase = (currentPhase: GamePhase) =>
      currentPhase === "RUNNING" || currentPhase === "ANSWERING" || currentPhase === "FEEDBACK";

    const animate = (timestamp: number) => {
      frameRef.current = null;
      if (
        !isRaceLoopPhase(phaseRef.current) ||
        document.hidden ||
        latestPropsRef.current.finalSubmitReady
      ) {
        lastTimestampRef.current = null;
        return;
      }

      const previousTimestamp = lastTimestampRef.current;
      const frameElapsedMs = previousTimestamp === null
        ? 0
        : Math.max(0, timestamp - previousTimestamp);
      // Keep steering/boost simulation bounded after a slow frame, but let target
      // travel consume real active elapsed time so frame rate cannot change its deadline.
      const deltaMs = Math.min(100, frameElapsedMs);
      activeRaceElapsedMsRef.current += frameElapsedMs;
      lastTimestampRef.current = timestamp;

      const previousSpeedMultiplier = speedMultiplierRef.current;
      const nextSpeedMultiplier = advanceMCQGameSpeed(
        previousSpeedMultiplier,
        deltaMs,
        hasActiveMCQDrivingPointer(activePointersRef.current),
      );
      speedMultiplierRef.current = nextSpeedMultiplier;
      racingAudioRef.current?.update(nextSpeedMultiplier, boostingRef.current);
      // Average speed over the frame keeps motion aligned with the updated curve.
      const speedMultiplier = (previousSpeedMultiplier + nextSpeedMultiplier) / 2;
      const advancedMs = deltaMs * speedMultiplier;

      const previousCarX = carXRef.current;
      const steerDir = resolveMCQSteeringDirection(activePointersRef.current);
      targetCarXRef.current = advanceMCQGameSteering(
        targetCarXRef.current,
        steerDir,
        deltaMs,
      );
      const targetX = targetCarXRef.current;
      const nextLane = resolveMCQGameLaneIndex(targetX);
      if (nextLane !== laneRef.current) {
        laneRef.current = nextLane;
        updateLaneReadout(nextLane);
      }
      lastFrameDeltaRef.current = deltaMs;
      const dynamics = dynamicsRef.current;
      stepCarDynamics(dynamics, {
        targetX,
        deltaMs,
        speedMultiplier: nextSpeedMultiplier,
        boosting: boostingRef.current,
        steeringDirection: steerDir,
        feedback: feedbackRef.current,
        activeElapsedMs: activeRaceElapsedMsRef.current,
        reducedMotion: prefersReducedMotion,
      });
      const nextCarX = dynamics.x;
      carXRef.current = nextCarX;
      steerAngleRef.current = dynamics.yaw;

      // Dynamic racing audio cues + arcade action callouts on genuine physics edges.
      if (dynamics.gearShifted && boostingRef.current) playGearShift();
      if (boostingRef.current && nextSpeedMultiplier > 2.3 && !nitroSurgePlayedRef.current) {
        nitroSurgePlayedRef.current = true;
        playNitroSurge();
        triggerCallout("OVERDRIVE!", "nitro");
      } else if (!boostingRef.current && nextSpeedMultiplier < 1.8) {
        nitroSurgePlayedRef.current = false;
      }
      if (dynamics.driftIntensity > 0.62 && phaseRef.current === "RUNNING") {
        playDriftScreech();
        triggerCallout("DRIFT!", "drift");
      }

      // Live rotating 5-theme cross-fade every 22s of active racing.
      const tState = themeStateRef.current;
      tState.elapsedMs += deltaMs;
      if (!tState.fading && tState.elapsedMs >= THEME_HOLD_MS) {
        tState.fading = true;
        tState.elapsedMs = 0;
        tState.target = (tState.current + 1) % THEME_COUNT;
      } else if (tState.fading && tState.elapsedMs >= THEME_FADE_MS) {
        tState.current = tState.target;
        tState.fading = false;
        tState.elapsedMs = 0;
        setThemeIndex(tState.current);
      }

      const gateTravelDurationMs = resolveMCQGameGateTravelDurationMs(
        latestPropsRef.current.durationMs,
      );
      // A shared time-based clock moves all targets at one world speed, but each
      // gate has its own initial depth and therefore its own physical contact time.
      // This preserves frame-rate-independent travel and current hold-to-accelerate behavior.
      const nextGateElapsedMs = gateElapsedMsRef.current + frameElapsedMs * speedMultiplier;
      const previousGateZs = gateZsRef.current;
      const nextGateZs = nextGateZsRef.current;
      const crossingFractions = crossingFractionsRef.current;
      const gateStartZs = gateStartZsRef.current;
      const gateTravelOffset = MCQ_GAME_TRAVEL_DISTANCE * (nextGateElapsedMs / gateTravelDurationMs);
      for (let index = 0; index < 4; index += 1) {
        const startZ = gateStartZs[index];
        const nextZ = (typeof startZ === "number" ? startZ : MCQ_GAME_GATE_START_Z) + gateTravelOffset;
        const previousZ = previousGateZs[index] ?? MCQ_GAME_GATE_START_Z;
        nextGateZs[index] = nextZ;
        const gateTravel = nextZ - previousZ;
        crossingFractions[index] =
          gateTravel > 0 && previousZ < MCQ_GAME_COLLISION_Z && nextZ >= MCQ_GAME_COLLISION_Z
            ? (MCQ_GAME_COLLISION_Z - previousZ) / gateTravel
            : null;
      }

      let collisionIndex = -1;
      let collisionContactTimestampMs: number | undefined;
      let earliestContactFraction = Number.POSITIVE_INFINITY;
      let closestContactDistance = Number.POSITIVE_INFINITY;
      if (
        phaseRef.current === "RUNNING" &&
        !disabledRef.current &&
        !feedbackRef.current &&
        !submittedRef.current &&
        !collisionPassConsumedRef.current
      ) {
        for (const mapping of gateMappingsRef.current) {
          const laneIndex = mapping.laneIndex;
          const crossingFraction = crossingFractions[laneIndex];
          if (
            mapping.questionId !== activeQuestionKeyRef.current ||
            gatePassedRef.current[laneIndex] ||
            crossingFraction === null ||
            crossingFraction === undefined
          ) continue;
          const hasWorldSpaceContact = detectSweptGateCollision({
            previousGateZ: previousGateZs[laneIndex] ?? MCQ_GAME_GATE_START_Z,
            gateZ: nextGateZs[laneIndex],
            collisionZ: MCQ_GAME_COLLISION_Z,
            previousCarX,
            carX: nextCarX,
            gateX: MCQ_GAME_LANE_X[laneIndex],
            carHalfWidth: MCQ_GAME_CAR_HALF_WIDTH,
            gateHalfWidth: MCQ_GAME_GATE_HALF_WIDTH,
          });
          if (!hasWorldSpaceContact) continue;

          // If a dropped frame spans multiple gates, first actual contact wins;
          // lateral distance only breaks an exact-time tie.
          const carXAtContact = previousCarX + (nextCarX - previousCarX) * crossingFraction;
          const lateralDistance = Math.abs(carXAtContact - MCQ_GAME_LANE_X[laneIndex]);
          if (crossingFraction < earliestContactFraction - 1e-6 ||
              (Math.abs(crossingFraction - earliestContactFraction) <= 1e-6 && lateralDistance < closestContactDistance)) {
            earliestContactFraction = crossingFraction;
            closestContactDistance = lateralDistance;
            collisionIndex = laneIndex;
            collisionContactTimestampMs = (previousTimestamp ?? timestamp) + frameElapsedMs * crossingFraction;
          }
        }
      }

      // Consume each gate independently. During collision feedback keep uncollected
      // coins visible briefly so CSS can smoothly dismiss them instead of snapping off.
      for (let laneIndex = 0; laneIndex < 4; laneIndex += 1) {
        const fraction = crossingFractions[laneIndex];
        if (fraction === null || fraction === undefined) continue;
        gatePassedRef.current[laneIndex] = true;
        if (collisionIndex < 0 && laneIndex !== collisionIndex) gateActiveRef.current[laneIndex] = false;
      }

      gateElapsedMsRef.current = nextGateElapsedMs;
      gateZRef.current = MCQ_GAME_GATE_START_Z + gateTravelOffset;
      gateZsRef.current = nextGateZs;
      nextGateZsRef.current = previousGateZs;
      scrollOffsetRef.current =
        (scrollOffsetRef.current + advancedMs * MCQ_GAME_ROAD_SCROLL_UNITS_PER_MS) % 8;

      if (collisionIndex >= 0 && !submittedRef.current && !collisionPassConsumedRef.current) {
        const mapping = gateMappingsRef.current.find((candidate) => candidate.laneIndex === collisionIndex);
        if (
          mapping &&
          mapping.questionId === activeQuestionKeyRef.current &&
          !disabledRef.current &&
          !feedbackRef.current
        ) {
          // Only the existing Quiz Engine callback commits an answer.
          selectLaneAnswer(mapping.laneIndex, collisionContactTimestampMs);
        }
      }

      // Recycle only after every answer target has crossed and cleared the car plane.
      const activeMappings = gateMappingsRef.current;
      let allTargetsPassed = activeMappings.length > 0;
      for (let index = 0; index < activeMappings.length; index += 1) {
        const laneIndex = activeMappings[index]!.laneIndex;
        if (
          !gatePassedRef.current[laneIndex] ||
          nextGateZs[laneIndex]! < MCQ_GAME_COLLISION_Z + MCQ_GAME_GATE_CLEARANCE_Z
        ) {
          allTargetsPassed = false;
          break;
        }
      }
      if (allTargetsPassed && phaseRef.current === "RUNNING" && !submittedRef.current) {
        gateElapsedMsRef.current = 0;
        gateZRef.current = MCQ_GAME_GATE_START_Z;
        for (let index = 0; index < 4; index += 1) {
          nextGateZs[index] = gateStartZs[index] ?? MCQ_GAME_GATE_START_Z;
          gateActiveRef.current[index] = index < activeMappings.length;
          gatePassedRef.current[index] = false;
        }
      }

      renderFrame();
      if (
        isRaceLoopPhase(phaseRef.current) &&
        !latestPropsRef.current.finalSubmitReady &&
        !document.hidden &&
        typeof window.requestAnimationFrame === "function"
      ) {
        frameRef.current = window.requestAnimationFrame(animate);
      }
    };

    const scheduleFrame = () => {
      if (
        frameRef.current === null &&
        !document.hidden &&
        !latestPropsRef.current.finalSubmitReady &&
        isRaceLoopPhase(phaseRef.current) &&
        typeof window.requestAnimationFrame === "function"
      ) {
        frameRef.current = window.requestAnimationFrame(animate);
      }
    };
    scheduleFrameRef.current = scheduleFrame;

    const initialPhase: GamePhase = document.hidden || phaseRef.current === "PAUSED"
      ? "PAUSED"
      : latestPropsRef.current.disabled
        ? (latestPropsRef.current.feedback ? "FEEDBACK" : "RUNNING")
        : "RUNNING";
    phaseRef.current = initialPhase;
    setPhase(initialPhase);
    if (initialPhase === "PAUSED") latestPropsRef.current.onPauseChange?.(true);
    renderFrame();
    scheduleFrame();

    return () => {
      clearActiveControls();
      if (frameRef.current !== null && typeof window.cancelAnimationFrame === "function") {
        window.cancelAnimationFrame(frameRef.current);
      }
      frameRef.current = null;
      scene.dispose();
      particleSystem.clear();
      if (sceneRef.current === scene) sceneRef.current = null;
      drawCurrentFrameRef.current = null;
      scheduleFrameRef.current = null;
      gateLabelRefs.current = [];
      gateAnswerRefs.current = [];
    };
  }, [clearActiveControls, selectLaneAnswer, setPausedState, triggerCallout, updateLaneReadout]);

  useLayoutEffect(() => {
    const nextKey = String(questionKey);
    const nextSessionKey = String(sessionKey ?? "default");
    const questionChanged = activeQuestionKeyRef.current !== nextKey;
    const sessionChanged = activeSessionKeyRef.current !== nextSessionKey;
    if (!questionChanged && !sessionChanged) return;

    activeQuestionKeyRef.current = nextKey;
    // Each question/session spawns a fresh side-by-side wave of four golden answer coins.
    gateZRef.current = MCQ_GAME_GATE_START_Z;
    gateStartZsRef.current = createMCQCoinRowStartZs(gateMappingsRef.current.length);
    gateZsRef.current = [...gateStartZsRef.current];
    nextGateZsRef.current = [...gateStartZsRef.current];
    crossingFractionsRef.current.fill(null);
    gateActiveRef.current = Array.from({ length: 4 }, (_, index) => index < gateMappingsRef.current.length);
    gatePassedRef.current = [false, false, false, false];
    gateElapsedMsRef.current = 0;
    swipePointerRef.current = null;
    setOptimisticSelection(null);
    if (sessionChanged) {
      activeSessionKeyRef.current = nextSessionKey;
      lastFeedbackQuestionRef.current = null;
      streakRef.current = 0;
      setStreak(0);
      setCallout(null);
      nitroSurgePlayedRef.current = false;
      themeStateRef.current = { current: 0, target: 0, elapsedMs: 0, fading: false };
      setThemeIndex(0);
      particleSystemRef.current.clear();
      dynamicsRef.current = createCarDynamicsState(MCQ_GAME_LANE_X[1]);
      setShowRestartConfirmation(false);
      setShowExitConfirmation(false);
      exitRequestedFromPausedRef.current = false;
      clearActiveControls();
      laneRef.current = 1;
      targetCarXRef.current = MCQ_GAME_LANE_X[1];
      carXRef.current = MCQ_GAME_LANE_X[1];
      updateLaneReadout(1);
      speedMultiplierRef.current = MCQ_GAME_BASE_SPEED_MULTIPLIER;
      steerAngleRef.current = 0;
      boostingRef.current = false;
      setBoosting(false);
      setSteeringDirection(null);
      scrollOffsetRef.current = 0;
      activeRaceElapsedMsRef.current = 0;
      lastTimestampRef.current = null;
    }

    submittedRef.current = false;
    finalSubmitInvokedRef.current = false;
    selectedOptionRef.current = latestPropsRef.current.selectedOption;
    collisionPassConsumedRef.current = false;

    // Question changes preserve the race. A genuinely new quiz session resets
    // the car, boost, speed and road phase without recreating the WebGL scene.
    const nextPhase: GamePhase = document.hidden || phaseRef.current === "PAUSED"
      ? "PAUSED"
      : latestPropsRef.current.feedback
        ? "FEEDBACK"
        : "RUNNING";
    phaseRef.current = nextPhase;
    setPhase(nextPhase);
    drawCurrentFrameRef.current?.();
    scheduleFrameRef.current?.();
  }, [questionKey, sessionKey, clearActiveControls, updateLaneReadout]);

  useLayoutEffect(() => {
    // Measure each option's natural DOM box once per question/options change so stacked
    // fractions, decimals, negatives, and long labels auto-fit inside the coin cleanly.
    const nextScales = [1, 1, 1, 1];
    for (let index = 0; index < options.length && index < 4; index += 1) {
      const answer = gateAnswerRefs.current[index];
      const textLength = getOptionTextLength(options[index]?.label, gateMappingsRef.current[index]?.optionValue ?? "");
      const heuristicScale = textLength <= 2 ? 1.02 : textLength === 3 ? 0.90 : textLength <= 5 ? 0.74 : textLength <= 8 ? 0.58 : 0.44;
      if (!answer) {
        nextScales[index] = heuristicScale;
        continue;
      }
      const prevTransform = answer.style.transform;
      answer.style.transform = "none";
      const scrollW = answer.scrollWidth;
      const scrollH = answer.scrollHeight;
      answer.style.transform = prevTransform;
      if (scrollW > 0 && scrollH > 0) {
        const widthFit = COIN_SAFE_ANSWER_WIDTH / scrollW;
        const heightFit = COIN_SAFE_ANSWER_HEIGHT / scrollH;
        nextScales[index] = Math.max(0.36, Math.min(1.04, Math.min(widthFit, heightFit, heuristicScale)));
      } else {
        nextScales[index] = heuristicScale;
      }
    }
    answerScaleCacheRef.current = nextScales;
    drawCurrentFrameRef.current?.();
  }, [questionKey, options]);

  useEffect(() => {
    if (finalSubmitReady) {
      clearActiveControls();
    } else if (feedback || disabled) {
      clearSteeringControls();
    }

    // "disabled" also represents short engine-controlled input locks. Keep the
    // road/gates/car animated during those locks, answer feedback, and question
    // handoffs; stop the loop only on final submission or while explicitly paused.
    if (finalSubmitReady) {
      if (frameRef.current !== null && typeof window.cancelAnimationFrame === "function") {
        window.cancelAnimationFrame(frameRef.current);
      }
      frameRef.current = null;
    }

    if (feedback) {
      submittedRef.current = true;
      if (phaseRef.current !== "PAUSED") {
        phaseRef.current = "FEEDBACK";
        setPhase("FEEDBACK");
      }
      // Avoid duplicate synchronous WebGL redraws when the RAF loop is already live.
      if (frameRef.current === null) drawCurrentFrameRef.current?.();
      if (!finalSubmitReady) scheduleFrameRef.current?.();
      return;
    }

    // Feedback cleared without a question-key change still hands control back
    // to the live racing loop instead of leaving the phase stuck on FEEDBACK.
    if (phaseRef.current === "FEEDBACK") {
      phaseRef.current = "RUNNING";
      setPhase("RUNNING");
    }
    // A new question returns the phase to RUNNING and seamlessly continues the same loop.
    if (!finalSubmitReady) scheduleFrameRef.current?.();
  }, [feedback, disabled, finalSubmitReady, clearActiveControls, clearSteeringControls]);

  const correctLane = options.findIndex((option) => String(option.value) === String(correctAnswer));
  const correctAnswerDisplay = correctLane >= 0 && options[correctLane]?.label !== undefined
    ? options[correctLane]!.label
    : String(correctAnswer);
  const displaySelectedOption = selectedOption ?? optimisticSelection;
  const computedProgressPercent = typeof progressPercent === "number" && Number.isFinite(progressPercent)
    ? Math.max(0, Math.min(100, progressPercent))
    : typeof questionNumber === "number" && typeof totalQuestions === "number" && totalQuestions > 0
      ? Math.max(0, Math.min(100, Math.round((questionNumber / totalQuestions) * 100)))
      : 0;
  const heldThrottle = hasActiveMCQSpeedBoost(activePointersRef.current);
  const speedControlDisabled =
    finalSubmitReady ||
    !!rendererError ||
    (!heldThrottle && (
      disabled ||
      !!feedback ||
      phase !== "RUNNING" ||
      submittedRef.current
    ));
  const phaseStatus = phase === "PAUSED"
    ? "Paused"
    : phase === "ANSWERING"
      ? "Answer submitted"
      : feedback === "correct"
        ? "Correct"
        : feedback === "wrong"
          ? selectedOption === null ? "Time's up" : "Wrong answer"
          : selectedOption !== null
            ? "Answer selected"
            : boosting
              ? "Speed boost active"
              : "Racing";

  const stageClassName = [
    "mcq-game-stage",
    phase === "PAUSED" ? "mcq-game-stage--paused" : "",
    feedback === "correct" ? "mcq-game-stage--correct" : "",
    feedback === "wrong" ? "mcq-game-stage--wrong" : "",
    boosting ? "mcq-game-stage--boost" : "",
  ].filter(Boolean).join(" ");

  return (
    <section className="mcq-game-shell" aria-label="Full-screen 3D car racing quiz" data-testid="mcq-game-fullscreen">
      <div
        ref={stageRef}
        className={stageClassName}
        role="group"
        aria-label="Four answer coin lanes; steer Left or Right into the matching golden coin and hold Speed to boost"
        tabIndex={0}
        data-swipe-ignore-app-section="true"
        data-swipe-ignore-back="true"
        onContextMenu={(event) => event.preventDefault()}
        onPointerDown={handleStagePointerDown}
        onPointerMove={handleStagePointerMove}
        onPointerUp={handleStagePointerEnd}
        onPointerCancel={handleStagePointerEnd}
        onLostPointerCapture={handleStagePointerEnd}
        onKeyDown={(event) => {
          if (event.key === "ArrowLeft" || event.key === "a" || event.key === "A") {
            event.preventDefault();
            racingAudioRef.current?.unlock();
            changeLane(-1);
          } else if (event.key === "ArrowRight" || event.key === "d" || event.key === "D") {
            event.preventDefault();
            racingAudioRef.current?.unlock();
            changeLane(1);
          } else if (event.key === "Escape" || event.key === "p" || event.key === "P") {
            event.preventDefault();
            setPausedState(phaseRef.current !== "PAUSED");
          }
        }}
      >
        {rendererError ? (
          <div className="mcq-game-renderer-fallback">
            <div className="mcq-game-fallback-message" role="alert">
              <CarFront size={22} aria-hidden="true" />
              <span>{rendererError}</span>
            </div>
            <div className="mcq-game-fallback-options" role="list" aria-label="Unavailable answer targets">
              {gateMappings.map((mapping, index) => {
                const isSelected = selectedOption === index;
                const isCorrect = feedback !== null && correctLane === index;
                return (
                  <div
                    key={mapping.laneId}
                    className={[
                      "mcq-game-fallback-option",
                      isSelected && !feedback ? "is-selected" : "",
                      isSelected && feedback === "correct" ? "is-correct" : "",
                      isSelected && feedback === "wrong" ? "is-wrong" : "",
                      isCorrect ? "is-answer" : "",
                    ].filter(Boolean).join(" ")}
                    role="listitem"
                    aria-label={"Answer target " + String(mapping.optionValue) + " unavailable"}
                    aria-disabled="true"
                    data-option-id={mapping.optionId}
                    data-lane-id={mapping.laneId}
                    onPointerDown={(event) => event.stopPropagation()}
                    onPointerUp={(event) => event.stopPropagation()}
                    onPointerCancel={(event) => event.stopPropagation()}
                  >
                    <span className="mcq-game-gate-answer">{options[index]?.label ?? String(mapping.optionValue)}</span>
                  </div>
                );
              })}
            </div>
          </div>
        ) : (
          <>
            <img
              ref={backdropRef}
              src={BACKDROP_ASSET_URL}
              alt=""
              aria-hidden="true"
              className="mcq-game-backdrop"
              draggable={false}
              decoding="sync"
            />
            <div className={"mcq-game-theme-wash mcq-game-theme-wash--" + String(themeIndex)} aria-hidden="true" />
            <canvas
              ref={canvasRef}
              className="mcq-game-canvas"
              aria-label="Interactive 3D road, electric blue sports car and four answer coins"
            />
            <canvas
              ref={fxCanvasRef}
              className="mcq-game-fx-canvas"
              aria-hidden="true"
            />
            <div className="mcq-game-vignette" aria-hidden="true" />
            <div className="mcq-game-ready-banner" aria-hidden="true">
              <span>NEON NITRO</span>
              <strong>GRID READY</strong>
            </div>
            <div ref={speedLinesRef} className="mcq-game-speed-lines" aria-hidden="true" />
            <div ref={playerCarRef} className={"mcq-game-player-car" + (carSpriteReady ? " is-sprite-ready" : "")} aria-hidden="true">
              <span className="mcq-game-car-underglow" />
              <span className="mcq-game-brake-flare mcq-game-brake-flare--left" />
              <span className="mcq-game-brake-flare mcq-game-brake-flare--right" />
              <span ref={plumeLeftRef} className="mcq-game-nitro-plume mcq-game-nitro-plume--left" />
              <span ref={plumeRightRef} className="mcq-game-nitro-plume mcq-game-nitro-plume--right" />
              <img
                ref={carImgRef}
                src={CAR_ASSET_URL}
                alt=""
                className="mcq-game-car-sprite"
                draggable={false}
                decoding="sync"
                onLoad={() => setCarSpriteReady(true)}
                onError={() => setCarSpriteReady(true)}
              />
            </div>
            <div
              className="mcq-game-gate-overlay"
              role="list"
              aria-label="Four collectible answer coins"
              style={{ ["--mcq-coin-art" as string]: `url("${COIN_ASSET_URL}")` }}
            >
              {gateMappings.map((mapping, index) => {
                const isSelected = displaySelectedOption === index;
                const isCorrect = feedback !== null && correctLane === index;
                const isWrong = isSelected && feedback === "wrong";
                const isDismissed = (feedback !== null || displaySelectedOption !== null) && !isSelected && !isCorrect;
                const className = [
                  "mcq-game-gate-label",
                  "mcq-game-coin",
                  isSelected && !feedback ? "mcq-game-gate--selected" : "",
                  isSelected && feedback === "correct" ? "mcq-game-gate--correct" : "",
                  isCorrect ? "mcq-game-gate--correct" : "",
                  isWrong ? "mcq-game-gate--wrong" : "",
                  isDismissed ? "mcq-game-coin--dismissed" : "",
                ].filter(Boolean).join(" ");
                return (
                  <div
                    key={mapping.laneId}
                    ref={(element) => { gateLabelRefs.current[index] = element; }}
                    className={className}
                    role="listitem"
                    data-coin-token="true"
                    data-answer-target="true"
                    data-gate-id={mapping.gateId}
                    data-option-id={mapping.optionId}
                    data-lane-id={mapping.laneId}
                    aria-label={"Answer coin " + String(mapping.optionValue)}
                  >
                    {isSelected && feedback !== null && (
                      <span
                        className={"mcq-game-coin-burst mcq-game-coin-burst--" + (feedback === "correct" ? "correct" : "wrong")}
                        aria-hidden="true"
                      />
                    )}
                    <span className="mcq-game-coin-shine" aria-hidden="true" />
                    <span ref={(element) => { gateAnswerRefs.current[index] = element; }} className="mcq-game-gate-answer">
                      {options[index]?.label ?? String(mapping.optionValue)}
                    </span>
                    {(isCorrect || isWrong) && (
                      <span className={"mcq-game-coin-badge mcq-game-coin-badge--" + (isWrong ? "wrong" : "correct")} aria-hidden="true">
                        {isWrong ? <X size={10} strokeWidth={3.5} /> : <Check size={10} strokeWidth={3.5} />}
                      </span>
                    )}
                  </div>
                );
              })}
            </div>
            {contextLost && (
              <div className="mcq-game-context-banner" role="status" aria-live="polite">
                Restoring 3D graphics…
              </div>
            )}
            {callout && (
              <div
                key={"callout-" + String(callout.id)}
                className={"mcq-game-callout mcq-game-callout--" + callout.kind}
                data-testid="mcq-game-callout"
                aria-hidden="true"
              >
                {callout.text}
              </div>
            )}
            {feedback === "correct" && (
              <div key={"score-pop-" + String(questionKey)} className="mcq-game-score-pop" data-testid="mcq-game-score-pop" aria-hidden="true">
                {streak >= 2 ? `+1 · ×${streak}` : "+1"}
              </div>
            )}
          </>
        )}

        <div
          ref={topbarRef}
          className="mcq-game-topbar"
          role="group"
          aria-label="Quiz status and submission"
          onPointerDown={(event) => event.stopPropagation()}
          onPointerUp={(event) => event.stopPropagation()}
          onPointerCancel={(event) => event.stopPropagation()}
        >
          {onChangeGame && (
            <button
              type="button"
              className="mcq-game-select-to-picker"
              aria-label="Choose another game"
              disabled={disabled || finalSubmitReady}
              onPointerDown={(event) => event.stopPropagation()}
              onPointerUp={(event) => event.stopPropagation()}
              onPointerCancel={(event) => event.stopPropagation()}
              onClick={requestExitConfirmation}
            >
              <ArrowLeft size={16} aria-hidden="true" />
              <span>Choose game</span>
            </button>
          )}
          <div className="mcq-game-topbar-stat mcq-game-topbar-stat--correct" aria-label={String(correctScore) + " correct answers"}>
            <Check size={21} strokeWidth={3.2} aria-hidden="true" />
            <span>{correctScore}</span>
          </div>
          <span className="mcq-game-topbar-divider" aria-hidden="true" />
          <div className="mcq-game-topbar-stat mcq-game-topbar-stat--wrong" aria-label={String(wrongScore) + " incorrect answers"}>
            <X size={21} strokeWidth={3.2} aria-hidden="true" />
            <span>{wrongScore}</span>
          </div>
          <span className="mcq-game-topbar-divider" aria-hidden="true" />
          <div className="mcq-game-topbar-stat mcq-game-topbar-stat--progress" aria-label={"Question " + (progressLabel || "—")}>
            <span>{progressLabel || "—"}</span>
          </div>
          <div className="mcq-game-topbar-stat mcq-game-topbar-stat--speed" aria-label="Actual driving speed">
            <svg className="mcq-game-speed-arc" viewBox="0 0 32 20" aria-hidden="true">
              <path d="M 3 17 A 13 13 0 0 1 29 17" className="mcq-game-speed-arc-bg" />
              <path ref={speedArcRef} d="M 3 17 A 13 13 0 0 1 29 17" className="mcq-game-speed-arc-fill" style={{ strokeDasharray: String(SPEED_ARC_CIRCUMFERENCE), strokeDashoffset: String(SPEED_ARC_CIRCUMFERENCE) }} />
            </svg>
            <span ref={speedKmhRef} className="mcq-game-speed-kmh">128</span>
            <span className="mcq-game-speed-unit" aria-hidden="true">KM/H</span>
            <span ref={gearRef} className="mcq-game-speed-gear" aria-hidden="true">G2</span>
            <span className="mcq-game-rpm-bar" aria-hidden="true">
              <span ref={rpmFillRef} className="mcq-game-rpm-bar-fill" />
            </span>
            <span ref={speedDisplayRef} className="sr-only">100%</span>
          </div>
          {(difficultyLabel || typeof bestScore === "number") && (
            <div className="mcq-game-topbar-extra" aria-label="Session details">
              {difficultyLabel && (
                <span className="mcq-game-topbar-chip" title={typeof remainingQuestions === "number" ? `${remainingQuestions} left` : undefined}>
                  {difficultyLabel}
                </span>
              )}
              {typeof bestScore === "number" && bestScore > 0 && (
                <span className="mcq-game-topbar-chip mcq-game-topbar-chip--best">
                  <Trophy size={13} strokeWidth={2.6} aria-hidden="true" />
                  <span>{bestScore}</span>
                </span>
              )}
            </div>
          )}
          {timerLabel && (
            <>
              <span className="mcq-game-topbar-divider mcq-game-topbar-divider--timer" aria-hidden="true" />
              <div
                className={["mcq-game-topbar-stat", "mcq-game-topbar-stat--timer", isLowTimerLabel(timerLabel) ? "is-low-time" : ""].filter(Boolean).join(" ")}
                aria-label={"Time remaining " + timerLabel}
              >
                <Timer size={20} strokeWidth={2.6} aria-hidden="true" />
                <span>{timerLabel}</span>
              </div>
            </>
          )}
          <button
            type="button"
            className="mcq-game-pause mcq-game-sound-toggle"
            aria-label={soundEnabled ? "Mute game sound" : "Unmute game sound"}
            aria-pressed={soundEnabled}
            data-testid="mcq-game-sound-toggle"
            onClick={toggleGameSound}
          >
            {soundEnabled ? <Volume2 size={18} aria-hidden="true" /> : <VolumeX size={18} aria-hidden="true" />}
          </button>
          <button
            type="button"
            className="mcq-game-pause"
            aria-label={phase === "PAUSED" ? "Resume game" : "Pause game"}
            disabled={phase !== "PAUSED" && (
              disabled || finalSubmitReady || !!feedback ||
              phase === "ANSWERING" || submittedRef.current
            )}
            onClick={() => setPausedState(phaseRef.current !== "PAUSED")}
          >
            {phase === "PAUSED"
              ? <Play size={18} aria-hidden="true" />
              : <Pause size={18} aria-hidden="true" />}
          </button>
          <button
            type="button"
            className="mcq-game-submit"
            aria-label="Submit complete test"
            data-testid="mcq-game-submit"
            disabled={disabled || !canFinalizeTest || finalSubmitInvokedRef.current}
            onClick={submitWholeTest}
          >
            <Send size={19} fill="currentColor" strokeWidth={1.8} aria-hidden="true" />
            <span>Submit test</span>
          </button>
          <div className="mcq-game-progress-track" aria-hidden="true">
            <div
              className="mcq-game-progress-fill"
              style={{ transform: `scaleX(${(computedProgressPercent / 100).toFixed(4)})` }}
            />
          </div>
        </div>

        {streak >= 2 && (
          <div className="mcq-game-floating-streak" data-testid="mcq-game-streak" aria-label={"Streak " + String(streak)}>
            <Flame size={16} strokeWidth={2.6} aria-hidden="true" />
            <span>×{streak}</span>
          </div>
        )}
        <div
          className={["mcq-game-question-panel", boosting ? "mcq-game-question-panel--boost" : ""].join(" ")}
          ref={questionPanelRef}
          aria-label="Current quiz question"
          onPointerDown={(event) => event.stopPropagation()}
          onPointerUp={(event) => event.stopPropagation()}
          onPointerCancel={(event) => event.stopPropagation()}
        >
          <div className="mcq-game-question-heading" aria-hidden="true">
            <GraduationCap size={15} strokeWidth={2.6} />
            <span>NEON NITRO</span>
            <span className="mcq-game-question-heading-divider">/</span>
            <span className="mcq-game-question-heading-caption">MATH RACING</span>
          </div>
          <div className="mcq-game-question-content">{questionLabel}</div>
          {feedback && (
            <div className={"mcq-game-feedback mcq-game-feedback--" + (feedback === "correct" ? "correct" : selectedOption === null ? "timeout" : "wrong")} role="status">
              {feedback === "correct"
                ? <Check size={15} strokeWidth={3} aria-hidden="true" />
                : selectedOption === null
                  ? <Timer size={15} strokeWidth={2.6} aria-hidden="true" />
                  : <X size={15} strokeWidth={3} aria-hidden="true" />}
              <span>
                {feedback === "correct"
                  ? "CORRECT ANSWER"
                  : selectedOption === null
                    ? <>TIME&apos;S UP · Answer: {correctAnswerDisplay}</>
                    : <>INCORRECT ANSWER · Answer: {correctAnswerDisplay}</>}
              </span>
            </div>
          )}
        </div>
        <div ref={controlsRef} className="mcq-game-controls" role="group" aria-label="Driving controls" data-testid="mcq-game-controls">
          <button
            type="button"
            className={["mcq-game-control", "mcq-game-control--steer", "mcq-game-control--left", steeringDirection === -1 ? "is-active" : ""].filter(Boolean).join(" ")}
            aria-label="Steer left"
            aria-pressed={steeringDirection === -1}
            data-testid="mcq-game-steer-left"
            disabled={disabled || finalSubmitReady || !!feedback || phase !== "RUNNING" || submittedRef.current || !!rendererError}
            onPointerDown={(event) => startControlPointer(event, "steering", -1)}
            onPointerUp={endControlPointer}
            onPointerCancel={endControlPointer}
            onLostPointerCapture={endControlPointer}
            onContextMenu={(event) => event.preventDefault()}
          >
            <ChevronLeft size={34} strokeWidth={3.2} aria-hidden="true" />
            <span>LEFT</span>
          </button>
          <div className="mcq-game-controls-right">
            <button
              type="button"
              className={["mcq-game-control", "mcq-game-control--speed", boosting ? "is-active" : ""].filter(Boolean).join(" ")}
              aria-label="Accelerate (hold)"
              aria-pressed={boosting}
              data-testid="mcq-game-accelerate"
              disabled={speedControlDisabled}
              onPointerDown={(event) => startControlPointer(event, "speed", 1)}
              onPointerUp={endControlPointer}
              onPointerCancel={endControlPointer}
              onLostPointerCapture={endControlPointer}
              onContextMenu={(event) => event.preventDefault()}
            >
              <Gauge size={18} strokeWidth={2.6} aria-hidden="true" />
              <span>SPEED</span>
              <small>HOLD</small>
              <span className="mcq-game-nitro-bar" aria-hidden="true">
                <span ref={nitroFillRef} className="mcq-game-nitro-bar-fill" />
              </span>
            </button>
            <button
              type="button"
              className={["mcq-game-control", "mcq-game-control--steer", "mcq-game-control--right", steeringDirection === 1 ? "is-active" : ""].filter(Boolean).join(" ")}
              aria-label="Steer right"
              aria-pressed={steeringDirection === 1}
              data-testid="mcq-game-steer-right"
              disabled={disabled || finalSubmitReady || !!feedback || phase !== "RUNNING" || submittedRef.current || !!rendererError}
              onPointerDown={(event) => startControlPointer(event, "steering", 1)}
              onPointerUp={endControlPointer}
              onPointerCancel={endControlPointer}
              onLostPointerCapture={endControlPointer}
              onContextMenu={(event) => event.preventDefault()}
            >
              <ChevronRight size={34} strokeWidth={3.2} aria-hidden="true" />
              <span>RIGHT</span>
            </button>
          </div>
        </div>
        {phase === "PAUSED" && (
          <div
            className="mcq-game-paused-overlay"
            role="dialog"
            aria-modal="true"
            aria-label={showExitConfirmation ? "Exit race confirmation" : showRestartConfirmation ? "Restart race confirmation" : "Race paused"}
          >
            <div className="mcq-game-paused-card">
              {showExitConfirmation ? (
                <>
                  <ArrowLeft size={28} aria-hidden="true" />
                  <strong>Leave this race?</strong>
                  <span>Your current quiz session will return to game selection. Leaving will not silently submit or reset the test.</span>
                  <button
                    type="button"
                    className="mcq-game-paused-action mcq-game-paused-action--secondary"
                    onClick={cancelExitConfirmation}
                  >
                    Stay in race
                  </button>
                  <button type="button" className="mcq-game-paused-action" onClick={confirmExitGame}>
                    <ArrowLeft size={17} aria-hidden="true" /> Exit to game selection
                  </button>
                </>
              ) : showRestartConfirmation ? (
                <>
                  <RotateCcw size={28} aria-hidden="true" />
                  <strong>Restart race?</strong>
                  <span>Restarting starts a fresh quiz session and resets progress in this run. Your unrelated saved app progress remains unchanged.</span>
                  <button
                    type="button"
                    className="mcq-game-paused-action mcq-game-paused-action--secondary"
                    onClick={() => setShowRestartConfirmation(false)}
                  >
                    Keep race paused
                  </button>
                  <button
                    type="button"
                    className="mcq-game-paused-action"
                    onClick={() => {
                      setShowRestartConfirmation(false);
                      setPausedState(false);
                      latestPropsRef.current.onRestartGame?.();
                    }}
                  >
                    <RotateCcw size={17} aria-hidden="true" /> Confirm restart
                  </button>
                </>
              ) : (
                <>
                  <Pause size={28} aria-hidden="true" />
                  <strong>Race paused</strong>
                  <span>The car, road animation, and quiz timer are paused.</span>
                  <button
                    type="button"
                    className="mcq-game-paused-action"
                    onClick={() => {
                      setShowRestartConfirmation(false);
                      setPausedState(false);
                    }}
                  >
                    <Play size={17} aria-hidden="true" /> Resume race
                  </button>
                  {onRestartGame && (
                    <button
                      type="button"
                      className="mcq-game-paused-action mcq-game-paused-action--secondary"
                      onClick={() => setShowRestartConfirmation(true)}
                    >
                      <RotateCcw size={17} aria-hidden="true" /> Restart quiz
                    </button>
                  )}
                  {onChangeGame && (
                    <button
                      type="button"
                      className="mcq-game-paused-action mcq-game-paused-action--secondary"
                      onClick={requestExitConfirmation}
                    >
                      <ArrowLeft size={17} aria-hidden="true" /> Return to game selection
                    </button>
                  )}
                </>
              )}
            </div>
          </div>
        )}
        <span ref={laneReadoutRef} className="mcq-game-lane-readout sr-only" data-testid="mcq-game-lane-readout" aria-live="polite">Lane 2</span>
        <p className="mcq-game-status sr-only" role="status" aria-live="polite">{phaseStatus}</p>
      </div>
    </section>
  );
};

export default MCQWithGame;
