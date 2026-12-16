export const CAR_GAME_BEST_SCORE_KEY = "math-car-game-best-v1";
export const CAR_GAME_LEVEL_STEP = 5;

export function normalizeCarGameBestScore(value: unknown): number {
  const parsed = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(parsed) || parsed < 0) return 0;
  return Math.floor(parsed);
}

export function loadCarGameBestScore(): number {
  if (typeof window === "undefined") return 0;
  try {
    return normalizeCarGameBestScore(window.localStorage.getItem(CAR_GAME_BEST_SCORE_KEY));
  } catch {
    return 0;
  }
}

export function saveCarGameBestScore(score: number): number {
  const safeScore = normalizeCarGameBestScore(score);
  const currentBest = loadCarGameBestScore();
  const nextBest = Math.max(currentBest, safeScore);
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(CAR_GAME_BEST_SCORE_KEY, String(nextBest));
    } catch {
      // Private browsing or storage restrictions must never block gameplay.
    }
  }
  return nextBest;
}

export function getCarGameLevel(correctScore: number): number {
  const safeCorrect = normalizeCarGameBestScore(correctScore);
  return 1 + Math.floor(safeCorrect / CAR_GAME_LEVEL_STEP);
}

export function getCarGamePerformanceMessage(accuracyPercent: number): string {
  const safe = Number.isFinite(accuracyPercent) ? accuracyPercent : 0;
  if (safe >= 90) return "Champion driver! Blazing math speed.";
  if (safe >= 75) return "Podium finish! Strong accuracy on the track.";
  if (safe >= 50) return "Solid race! Keep building momentum.";
  return "Good warm-up lap! Try again to beat your best.";
}

export function getCarGameLaneAccentIndex(laneIndex: number): 0 | 1 | 2 | 3 {
  if (!Number.isFinite(laneIndex)) return 0;
  const normalized = ((Math.trunc(laneIndex) % 4) + 4) % 4;
  return normalized as 0 | 1 | 2 | 3;
}
