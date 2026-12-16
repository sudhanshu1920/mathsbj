import { beforeEach, describe, expect, it } from "vitest";
import {
  CAR_GAME_BEST_SCORE_KEY,
  getCarGameLaneAccentIndex,
  getCarGameLevel,
  getCarGamePerformanceMessage,
  loadCarGameBestScore,
  normalizeCarGameBestScore,
  saveCarGameBestScore,
} from "@/lib/mcqCarGame";

describe("mcqCarGame helpers", () => {
  beforeEach(() => {
    window.localStorage.removeItem(CAR_GAME_BEST_SCORE_KEY);
  });

  it("normalizes invalid or negative best scores safely", () => {
    expect(normalizeCarGameBestScore(undefined)).toBe(0);
    expect(normalizeCarGameBestScore("abc")).toBe(0);
    expect(normalizeCarGameBestScore(-5)).toBe(0);
    expect(normalizeCarGameBestScore(Number.POSITIVE_INFINITY)).toBe(0);
    expect(normalizeCarGameBestScore("12.9")).toBe(12);
  });

  it("persists only strictly higher best scores", () => {
    expect(loadCarGameBestScore()).toBe(0);
    expect(saveCarGameBestScore(7)).toBe(7);
    expect(loadCarGameBestScore()).toBe(7);
    expect(saveCarGameBestScore(3)).toBe(7);
    expect(loadCarGameBestScore()).toBe(7);
    expect(saveCarGameBestScore(11)).toBe(11);
    expect(loadCarGameBestScore()).toBe(11);
  });

  it("computes progression level from correct answers", () => {
    expect(getCarGameLevel(0)).toBe(1);
    expect(getCarGameLevel(4)).toBe(1);
    expect(getCarGameLevel(5)).toBe(2);
    expect(getCarGameLevel(12)).toBe(3);
  });

  it("returns appropriate performance messages across accuracy ranges", () => {
    expect(getCarGamePerformanceMessage(95)).toMatch(/Champion/i);
    expect(getCarGamePerformanceMessage(80)).toMatch(/Podium/i);
    expect(getCarGamePerformanceMessage(55)).toMatch(/Solid/i);
    expect(getCarGamePerformanceMessage(20)).toMatch(/warm-up/i);
  });

  it("normalizes lane accent indices into 0..3", () => {
    expect(getCarGameLaneAccentIndex(0)).toBe(0);
    expect(getCarGameLaneAccentIndex(3)).toBe(3);
    expect(getCarGameLaneAccentIndex(4)).toBe(0);
    expect(getCarGameLaneAccentIndex(-1)).toBe(3);
    expect(getCarGameLaneAccentIndex(Number.NaN)).toBe(0);
  });
});
