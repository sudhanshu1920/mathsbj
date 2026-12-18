export const MATH_CHALLENGE_QUESTION_COUNT = 3;
export const MATH_CHALLENGE_DURATION_SECONDS = 90;

export interface MathChallengeQuestion {
  id: string;
  prompt: string;
  answer: number;
}

function randomInt(rng: () => number, min: number, max: number): number {
  const safe = Math.min(0.999999, Math.max(0, rng()));
  return Math.floor(safe * (max - min + 1)) + min;
}

/**
 * Generates a short 3-question arithmetic challenge used as anti-impulse friction
 * (and as the non-NFC fallback) when unlocking a Daily Limit lock.
 */
export function generateMathChallenge(rng: () => number = Math.random): MathChallengeQuestion[] {
  const a1 = randomInt(rng, 14, 49);
  const b1 = randomInt(rng, 17, 48);

  const b2 = randomInt(rng, 13, 39);
  const diff2 = randomInt(rng, 14, 45);
  const a2 = b2 + diff2;

  const a3 = randomInt(rng, 6, 12);
  const b3 = randomInt(rng, 7, 13);

  return [
    { id: "q1", prompt: `${a1} + ${b1}`, answer: a1 + b1 },
    { id: "q2", prompt: `${a2} − ${b2}`, answer: diff2 },
    { id: "q3", prompt: `${a3} × ${b3}`, answer: a3 * b3 },
  ];
}

export interface MathChallengeCheckResult {
  passed: boolean;
  correctCount: number;
  incorrectIds: string[];
}

export function checkMathChallengeAnswers(
  questions: readonly MathChallengeQuestion[],
  rawAnswers: Readonly<Record<string, string>>,
): MathChallengeCheckResult {
  const incorrectIds: string[] = [];
  let correctCount = 0;

  for (const question of questions) {
    const raw = (rawAnswers[question.id] ?? "").trim();
    const parsed = /^-?\d+$/.test(raw) ? Number(raw) : Number.NaN;
    if (Number.isSafeInteger(parsed) && parsed === question.answer) {
      correctCount += 1;
    } else {
      incorrectIds.push(question.id);
    }
  }

  return {
    passed: questions.length > 0 && incorrectIds.length === 0,
    correctCount,
    incorrectIds,
  };
}
