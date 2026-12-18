import { describe, expect, it } from "vitest";
import {
  generateMathChallenge,
  checkMathChallengeAnswers,
  MATH_CHALLENGE_DURATION_SECONDS,
  MATH_CHALLENGE_QUESTION_COUNT,
} from "./studyModeMathChallenge";

describe("Study Mode Math Challenge", () => {
  it("generates three deterministic arithmetic questions with a 90s timer", () => {
    expect(MATH_CHALLENGE_QUESTION_COUNT).toBe(3);
    expect(MATH_CHALLENGE_DURATION_SECONDS).toBe(90);

    const values = [0.1, 0.2, 0.3, 0.4, 0.5, 0.6];
    let index = 0;
    const questions = generateMathChallenge(() => values[index++ % values.length]);
    expect(questions).toHaveLength(3);

    const allCorrect = Object.fromEntries(questions.map((q) => [q.id, String(q.answer)]));
    expect(checkMathChallengeAnswers(questions, allCorrect)).toEqual({
      passed: true,
      correctCount: 3,
      incorrectIds: [],
    });
  });

  it("rejects wrong, blank, or non-integer answers", () => {
    const questions = generateMathChallenge(() => 0.25);
    const result = checkMathChallengeAnswers(questions, {
      q1: String(questions[0].answer),
      q2: String(questions[1].answer + 1),
      q3: "12.5",
    });
    expect(result.passed).toBe(false);
    expect(result.correctCount).toBe(1);
    expect(result.incorrectIds).toEqual(["q2", "q3"]);
  });
});
