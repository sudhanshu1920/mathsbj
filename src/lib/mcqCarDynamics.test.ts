import { describe, expect, it } from "vitest";
import {
  computeRoadCurveOffsetX,
  createCarDynamicsState,
  speedKmhToGear,
  speedMultiplierToKmh,
  stepCarDynamics,
  triggerCarImpact,
} from "@/lib/mcqCarDynamics";
import { MCQ_GAME_LANE_X } from "@/lib/mcqGamePhysics";

describe("mcqCarDynamics", () => {
  it("maps speed multipliers monotonically to arcade KM/H and gear numbers", () => {
    const cruise = speedMultiplierToKmh(1);
    const mid = speedMultiplierToKmh(2);
    const max = speedMultiplierToKmh(3.25);
    expect(cruise).toBeGreaterThanOrEqual(120);
    expect(mid).toBeGreaterThan(cruise);
    expect(max).toBeGreaterThan(mid);
    expect(speedKmhToGear(cruise)).toBeLessThan(speedKmhToGear(max));
    expect(speedMultiplierToKmh(Number.NaN)).toBe(cruise);

    const state = createCarDynamicsState(0);
    expect(state.rpmProgress).toBeGreaterThanOrEqual(0.3);
    expect(state.rpmProgress).toBeLessThanOrEqual(1);
    stepCarDynamics(state, {
      targetX: 0,
      deltaMs: 16,
      speedMultiplier: 3.25,
      boosting: true,
      steeringDirection: null,
      feedback: null,
      activeElapsedMs: 16,
      reducedMotion: false,
    });
    expect(state.gear).toBe(6);
    expect(state.rpmProgress).toBeGreaterThan(0.8);
  });

  it("moves toward target lane using damped suspension without breaching road edges", () => {
    const state = createCarDynamicsState(MCQ_GAME_LANE_X[1]);
    for (let i = 0; i < 30; i += 1) {
      stepCarDynamics(state, {
        targetX: MCQ_GAME_LANE_X[3],
        deltaMs: 16,
        speedMultiplier: 1.5,
        boosting: true,
        steeringDirection: 1,
        feedback: null,
        activeElapsedMs: i * 16,
        reducedMotion: false,
      });
    }
    expect(state.x).toBeGreaterThan(MCQ_GAME_LANE_X[2]);
    expect(state.x).toBeLessThanOrEqual(MCQ_GAME_LANE_X[3]);
    expect(state.nitroHeat).toBeGreaterThan(0.2);

    const earlyState = createCarDynamicsState(MCQ_GAME_LANE_X[1]);
    stepCarDynamics(earlyState, {
      targetX: MCQ_GAME_LANE_X[3],
      deltaMs: 80,
      speedMultiplier: 2.2,
      boosting: true,
      steeringDirection: 1,
      feedback: null,
      activeElapsedMs: 80,
      reducedMotion: false,
    });
    expect(Math.abs(earlyState.yaw)).toBeGreaterThan(0.01);
    expect(Math.abs(earlyState.roll)).toBeGreaterThan(0.001);
  });

  it("triggers tactile impact shake and respects reduced-motion mode", () => {
    const state = createCarDynamicsState(0);
    triggerCarImpact(state, "wrong");
    expect(state.shakeIntensity).toBeGreaterThan(0.8);
    expect(state.hitstopMs).toBeGreaterThan(0);

    stepCarDynamics(state, {
      targetX: 1.15,
      deltaMs: 16,
      speedMultiplier: 1.5,
      boosting: true,
      steeringDirection: 1,
      feedback: "wrong",
      activeElapsedMs: 16,
      reducedMotion: true,
    });
    expect(state.x).toBe(1.15);
    expect(state.shakeIntensity).toBe(0);
    expect(state.roll).toBe(0);
    expect(state.yaw).toBe(0);
    expect(state.roadCurve).toBe(0);
  });

  it("keeps curve offsets zero at the player plane and smooth further ahead", () => {
    expect(computeRoadCurveOffsetX(0.2, 2.0)).toBe(0);
    expect(computeRoadCurveOffsetX(0.2, -10)).toBeGreaterThan(0);
    expect(computeRoadCurveOffsetX(-0.2, -10)).toBeLessThan(0);
    expect(computeRoadCurveOffsetX(Number.NaN, -10)).toBe(0);
  });
});
