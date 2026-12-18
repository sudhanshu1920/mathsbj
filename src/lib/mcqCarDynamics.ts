import {
  MCQ_GAME_BASE_SPEED_MULTIPLIER,
  MCQ_GAME_MAX_SPEED_MULTIPLIER,
  MCQ_GAME_STEERING_MAX_X,
  MCQ_GAME_STEERING_MIN_X,
} from "@/lib/mcqGamePhysics";

export interface CarDynamicsState {
  x: number;
  vx: number;
  yaw: number;
  roll: number;
  pitch: number;
  suspensionBounce: number;
  suspensionVel: number;
  driftIntensity: number;
  shakeIntensity: number;
  shakeX: number;
  shakeY: number;
  nitroHeat: number;
  lastSpeed: number;
  speedKmh: number;
  gear: number;
  gearShifted: boolean;
  rpmProgress: number;
  roadCurve: number;
  hitstopMs: number;
}

export interface CarDynamicsInput {
  targetX: number;
  deltaMs: number;
  speedMultiplier: number;
  boosting: boolean;
  steeringDirection: -1 | 0 | 1 | null;
  feedback: "correct" | "wrong" | null;
  activeElapsedMs: number;
  reducedMotion: boolean;
}

const SPRING_STIFFNESS = 230;
const SPRING_DAMPING = 26;
const MIN_SPEED_KMH = 128;
const MAX_SPEED_KMH = 368;
const MAX_ROAD_CURVE = 0.11;

export function clampCarWorldX(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(MCQ_GAME_STEERING_MAX_X, Math.max(MCQ_GAME_STEERING_MIN_X, value));
}

export function speedMultiplierToKmh(speedMultiplier: number): number {
  const safeSpeed = Number.isFinite(speedMultiplier)
    ? Math.min(MCQ_GAME_MAX_SPEED_MULTIPLIER, Math.max(MCQ_GAME_BASE_SPEED_MULTIPLIER, speedMultiplier))
    : MCQ_GAME_BASE_SPEED_MULTIPLIER;
  const t = (safeSpeed - MCQ_GAME_BASE_SPEED_MULTIPLIER) /
    (MCQ_GAME_MAX_SPEED_MULTIPLIER - MCQ_GAME_BASE_SPEED_MULTIPLIER);
  return Math.round(MIN_SPEED_KMH + Math.pow(t, 0.88) * (MAX_SPEED_KMH - MIN_SPEED_KMH));
}

export function speedKmhToGear(speedKmh: number): number {
  if (speedKmh < 165) return 2;
  if (speedKmh < 208) return 3;
  if (speedKmh < 252) return 4;
  if (speedKmh < 306) return 5;
  return 6;
}

const SPEED_BANDS: ReadonlyArray<{ min: number; max: number; gear: number }> = [
  { min: 128, max: 165, gear: 2 },
  { min: 165, max: 208, gear: 3 },
  { min: 208, max: 252, gear: 4 },
  { min: 252, max: 306, gear: 5 },
  { min: 306, max: 368, gear: 6 },
];

export function speedKmhToRpmProgress(speedKmh: number): number {
  const clamped = Number.isFinite(speedKmh) ? Math.max(MIN_SPEED_KMH, Math.min(MAX_SPEED_KMH, speedKmh)) : MIN_SPEED_KMH;
  for (let i = 0; i < SPEED_BANDS.length; i += 1) {
    const band = SPEED_BANDS[i]!;
    if (clamped < band.max || i === SPEED_BANDS.length - 1) {
      const span = Math.max(1, band.max - band.min);
      const t = Math.min(1, Math.max(0, (clamped - band.min) / span));
      // Base idle RPM sits cleanly above zero so the bar always feels alive at cruise.
      return Math.min(1, (i === 0 ? 0.34 : 0.42) + t * (i === 0 ? 0.62 : 0.56));
    }
  }
  return 0.95;
}

/** Shared perspective curvature offset matching WebGL vertex shader & coin projection exactly. */
export function computeRoadCurveOffsetX(curveAmount: number, worldZ: number): number {
  if (!Number.isFinite(curveAmount) || Math.abs(curveAmount) < 1e-5) return 0;
  const distanceAhead = Math.max(0, 2.0 - worldZ);
  return curveAmount * distanceAhead * distanceAhead * 0.0042;
}

export function createCarDynamicsState(initialX = 0): CarDynamicsState {
  const clamped = clampCarWorldX(initialX);
  return {
    x: clamped,
    vx: 0,
    yaw: 0,
    roll: 0,
    pitch: 0,
    suspensionBounce: 0,
    suspensionVel: 0,
    driftIntensity: 0,
    shakeIntensity: 0,
    shakeX: 0,
    shakeY: 0,
    nitroHeat: 0,
    lastSpeed: MCQ_GAME_BASE_SPEED_MULTIPLIER,
    speedKmh: MIN_SPEED_KMH,
    gear: 2,
    gearShifted: false,
    rpmProgress: 0.34,
    roadCurve: 0,
    hitstopMs: 0,
  };
}

export function triggerCarImpact(state: CarDynamicsState, kind: "correct" | "wrong"): void {
  if (kind === "wrong") {
    state.shakeIntensity = Math.min(1, Math.max(state.shakeIntensity, 0.92));
    state.suspensionVel -= 1.65;
    state.pitch = 0.06;
    state.hitstopMs = 45;
  } else {
    state.shakeIntensity = Math.min(1, Math.max(state.shakeIntensity, 0.36));
    state.suspensionVel += 0.95;
    state.pitch = -0.055;
    state.nitroHeat = Math.min(1, state.nitroHeat + 0.35);
  }
}

/**
 * Advances real-car lateral spring-damper suspension, yaw slip, body roll,
 * squat/dive pitch, drift intensity, camera micro-shake, gear shifts, and road curve.
 * Deterministic and bounded for smooth 60–120fps WebView performance.
 */
export function stepCarDynamics(state: CarDynamicsState, input: CarDynamicsInput): void {
  const safeDeltaMs = Number.isFinite(input.deltaMs) ? Math.min(100, Math.max(0, input.deltaMs)) : 0;
  const dt = safeDeltaMs / 1000;
  const safeSpeed = Number.isFinite(input.speedMultiplier)
    ? Math.min(MCQ_GAME_MAX_SPEED_MULTIPLIER, Math.max(MCQ_GAME_BASE_SPEED_MULTIPLIER, input.speedMultiplier))
    : MCQ_GAME_BASE_SPEED_MULTIPLIER;
  const safeTargetX = clampCarWorldX(input.targetX);
  const safeElapsed = Number.isFinite(input.activeElapsedMs) ? Math.max(0, input.activeElapsedMs) : 0;

  // Hitstop decay keeps impact tactile without halting the simulation loop.
  if (state.hitstopMs > 0) {
    state.hitstopMs = Math.max(0, state.hitstopMs - safeDeltaMs);
  }

  const speedKmh = speedMultiplierToKmh(safeSpeed);
  const nextGear = speedKmhToGear(speedKmh);
  state.gearShifted = nextGear > state.gear;
  if (state.gearShifted && !input.reducedMotion && input.boosting) {
    // Brief mechanical upshift jolt makes DCT gear changes feel tactile.
    state.pitch = Math.max(-0.08, state.pitch - 0.022);
    state.suspensionVel = Math.min(2.2, state.suspensionVel + 0.32);
  }
  state.gear = nextGear;
  state.speedKmh = speedKmh;
  state.rpmProgress = speedKmhToRpmProgress(speedKmh);

  const speedDelta = safeSpeed - state.lastSpeed;
  state.lastSpeed = safeSpeed;

  if (input.reducedMotion) {
    state.x = safeTargetX;
    state.vx = 0;
    state.yaw = 0;
    state.roll = 0;
    state.pitch = 0;
    state.suspensionBounce = 0;
    state.suspensionVel = 0;
    state.driftIntensity = 0;
    state.shakeIntensity = 0;
    state.shakeX = 0;
    state.shakeY = 0;
    state.roadCurve = 0;
    state.nitroHeat = input.boosting ? Math.min(1, state.nitroHeat + dt * 1.4) : Math.max(0, state.nitroHeat - dt * 1.2);
    return;
  }

  // Two sub-steps preserve crisp spring stability even at 30fps / 100ms frame clamps.
  if (dt > 0) {
    const subSteps = dt > 0.025 ? 2 : 1;
    const subDt = dt / subSteps;
    const prevVx = state.vx;
    for (let step = 0; step < subSteps; step += 1) {
      const displacement = safeTargetX - state.x;
      const accel = displacement * SPRING_STIFFNESS - state.vx * SPRING_DAMPING;
      state.vx += accel * subDt;
      state.x += state.vx * subDt;
      if (state.x < MCQ_GAME_STEERING_MIN_X) {
        state.x = MCQ_GAME_STEERING_MIN_X;
        if (state.vx < 0) state.vx *= -0.15;
      } else if (state.x > MCQ_GAME_STEERING_MAX_X) {
        state.x = MCQ_GAME_STEERING_MAX_X;
        if (state.vx > 0) state.vx *= -0.15;
      }
    }

    const lateralAccel = Math.max(-28, Math.min(28, (state.vx - prevVx) / dt));
    const speedFactor = 0.72 + ((safeSpeed - 1) / (MCQ_GAME_MAX_SPEED_MULTIPLIER - 1)) * 0.52;
    const targetYaw = Math.max(-0.26, Math.min(0.26, -state.vx * 0.036 * speedFactor));
    const yawAlpha = 1 - Math.exp(-safeDeltaMs / 58);
    state.yaw += (targetYaw - state.yaw) * yawAlpha;

    // Weight transfer: lean gently outward from lateral acceleration & yaw.
    const targetRoll = Math.max(-0.11, Math.min(0.11, lateralAccel * 0.0022 - state.vx * 0.011));
    const rollAlpha = 1 - Math.exp(-safeDeltaMs / 75);
    state.roll += (targetRoll - state.roll) * rollAlpha;

    // Squat rear on nitro boost / acceleration; dive forward on coast or wrong hit.
    const accelRatio = Math.max(-1, Math.min(1, speedDelta / Math.max(0.01, dt)));
    const targetPitch = (input.boosting ? -0.042 : 0) - accelRatio * 0.018 + (input.feedback === "wrong" ? 0.035 : 0);
    const pitchAlpha = 1 - Math.exp(-safeDeltaMs / 90);
    state.pitch += (targetPitch - state.pitch) * pitchAlpha;

    // Road-surface micro-suspension ripple.
    const roadRipple = Math.sin(safeElapsed * (0.0105 + (safeSpeed - 1) * 0.006)) * (0.006 + (input.boosting ? 0.005 : 0));
    const bounceForce = (roadRipple - state.suspensionBounce) * 140 - state.suspensionVel * 14;
    state.suspensionVel += bounceForce * dt;
    state.suspensionBounce = Math.max(-0.045, Math.min(0.045, state.suspensionBounce + state.suspensionVel * dt));

    // Drift intensity powers tire smoke, friction sparks, and screech audio.
    const rawDrift = Math.min(1, Math.max(0, (Math.abs(state.vx) - 1.85) / 4.2)) * Math.min(1, 0.45 + (safeSpeed - 1) * 0.5);
    const driftAlpha = 1 - Math.exp(-safeDeltaMs / (rawDrift > state.driftIntensity ? 45 : 140));
    state.driftIntensity += (rawDrift - state.driftIntensity) * driftAlpha;

    // Nitro bar smoothly reflects boost energy / overdrive heat.
    const targetHeat = input.boosting
      ? Math.min(1, 0.32 + (safeSpeed - 1) / (MCQ_GAME_MAX_SPEED_MULTIPLIER - 1))
      : Math.max(0, state.nitroHeat - dt * 0.85);
    state.nitroHeat += (targetHeat - state.nitroHeat) * (1 - Math.exp(-safeDeltaMs / 110));

    // Camera micro-shake decays quickly after impacts and hums subtly at overdrive speed.
    const overdriveHum = input.boosting && safeSpeed > 2.2 ? 0.11 : 0;
    const decayedShake = state.shakeIntensity * Math.exp(-safeDeltaMs / 120);
    state.shakeIntensity = Math.max(overdriveHum, decayedShake);
    if (state.shakeIntensity > 0.005) {
      const mag = state.shakeIntensity * 7.5;
      state.shakeX = Math.sin(safeElapsed * 0.067) * mag;
      state.shakeY = Math.cos(safeElapsed * 0.089) * mag * 0.72;
    } else {
      state.shakeX = 0;
      state.shakeY = 0;
    }

    // Subtle sweeping highway S-curve bends the horizon smoothly like an arcade racer.
    const curveAmp = MAX_ROAD_CURVE * Math.min(1, 0.65 + (safeSpeed - 1) * 0.2);
    const targetCurve = Math.sin(safeElapsed * 0.00042) * curveAmp +
      (input.steeringDirection ? input.steeringDirection * -0.025 : 0);
    state.roadCurve += (targetCurve - state.roadCurve) * (1 - Math.exp(-safeDeltaMs / 280));
  }
}
