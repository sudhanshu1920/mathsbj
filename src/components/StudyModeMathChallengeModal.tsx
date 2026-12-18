import { useEffect, useMemo, useState } from "react";
import { Clock3, LockOpen, RotateCcw, X } from "lucide-react";
import {
  MATH_CHALLENGE_DURATION_SECONDS,
  checkMathChallengeAnswers,
  generateMathChallenge,
} from "@/lib/studyModeMathChallenge";

interface StudyModeMathChallengeModalProps {
  open: boolean;
  onClose: () => void;
  onSolved: () => Promise<void>;
}

const StudyModeMathChallengeModal = ({
  open,
  onClose,
  onSolved,
}: StudyModeMathChallengeModalProps) => {
  const [attempt, setAttempt] = useState(0);
  const questions = useMemo(() => generateMathChallenge(), [attempt, open]);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [secondsLeft, setSecondsLeft] = useState(MATH_CHALLENGE_DURATION_SECONDS);
  const [incorrectIds, setIncorrectIds] = useState<string[]>([]);
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open) return;
    setAnswers({});
    setSecondsLeft(MATH_CHALLENGE_DURATION_SECONDS);
    setIncorrectIds([]);
    setError("");
    setSubmitting(false);
  }, [open, attempt]);

  useEffect(() => {
    if (!open || secondsLeft <= 0) return;
    const timer = window.setInterval(() => {
      setSecondsLeft((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [open, secondsLeft]);

  if (!open) return null;

  const timedOut = secondsLeft <= 0;

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (timedOut || submitting) return;
    const check = checkMathChallengeAnswers(questions, answers);
    if (!check.passed) {
      setIncorrectIds(check.incorrectIds);
      setError(`${check.correctCount} of ${questions.length} correct. Fix the highlighted answers.`);
      return;
    }
    setSubmitting(true);
    setError("");
    setIncorrectIds([]);
    try {
      await onSolved();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not unlock Daily Limit.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="study-mode-math-challenge-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-background/80 p-4 backdrop-blur-sm"
    >
      <div className="w-full max-w-md rounded-[1.4rem] border border-border/75 bg-card p-4 shadow-xl sm:p-5">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[9px] font-semibold uppercase tracking-[0.14em] text-primary">
              Early Unlock Challenge
            </p>
            <h3
              id="study-mode-math-challenge-title"
              className="mt-0.5 font-display text-[18px] font-bold tracking-tight text-foreground"
            >
              Solve 3 quick problems
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Math Challenge"
            className="motion-press inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-border/70 bg-background/50 text-muted-foreground hover:bg-secondary hover:text-foreground"
          >
            <X size={16} />
          </button>
        </div>

        <div className="mt-3 flex items-center justify-between rounded-xl border border-border/60 bg-background/45 px-3 py-2">
          <span className="inline-flex items-center gap-1.5 text-[10px] font-semibold text-muted-foreground">
            <Clock3 size={13} className={secondsLeft <= 15 ? "text-warning" : "text-primary"} />
            Time remaining
          </span>
          <span className={`text-xs font-bold tabular-nums ${secondsLeft <= 15 ? "text-warning" : "text-foreground"}`}>
            {Math.floor(secondsLeft / 60)}:{String(secondsLeft % 60).padStart(2, "0")}
          </span>
        </div>

        {timedOut ? (
          <div className="mt-4 space-y-3 rounded-xl border border-warning/30 bg-warning/5 p-3 text-center">
            <p className="text-xs font-semibold text-warning">Time ran out.</p>
            <p className="text-[10px] text-muted-foreground">
              Take a breath and retry with a fresh set of questions.
            </p>
            <button
              type="button"
              onClick={() => setAttempt((prev) => prev + 1)}
              className="motion-press inline-flex min-h-10 items-center justify-center gap-1.5 rounded-xl border border-primary/35 bg-primary/10 px-4 text-xs font-bold text-primary"
            >
              <RotateCcw size={14} /> Try again
            </button>
          </div>
        ) : (
          <form onSubmit={(event) => { void handleSubmit(event); }} className="mt-4 space-y-2.5">
            {questions.map((question, index) => {
              const wrong = incorrectIds.includes(question.id);
              return (
                <label
                  key={question.id}
                  className={`flex items-center justify-between gap-3 rounded-xl border px-3 py-2.5 ${
                    wrong ? "border-destructive/45 bg-destructive/5" : "border-border/65 bg-background/40"
                  }`}
                >
                  <span className="text-xs font-bold tabular-nums text-foreground">
                    {index + 1}. &nbsp;{question.prompt} =
                  </span>
                  <input
                    type="text"
                    inputMode="numeric"
                    autoComplete="off"
                    value={answers[question.id] ?? ""}
                    onChange={(event) => {
                      const next = event.target.value;
                      setAnswers((prev) => ({ ...prev, [question.id]: next }));
                    }}
                    aria-label={`Answer for ${question.prompt}`}
                    className="h-9 w-24 rounded-lg border border-border/75 bg-card px-2.5 text-right text-sm font-bold tabular-nums text-foreground outline-none focus:border-primary focus:ring-2 focus:ring-primary/15"
                  />
                </label>
              );
            })}

            {error && (
              <p role="alert" className="text-[10px] font-medium text-destructive">
                {error}
              </p>
            )}

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={onClose}
                className="motion-press min-h-10 rounded-xl border border-border/70 px-3.5 text-xs font-semibold text-muted-foreground hover:bg-secondary hover:text-foreground"
              >
                Stay locked
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="motion-press gradient-primary inline-flex min-h-10 items-center gap-1.5 rounded-xl px-4 text-xs font-bold text-primary-foreground shadow-sm disabled:opacity-50"
              >
                <LockOpen size={14} /> {submitting ? "Unlocking…" : "Verify & unlock"}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};

export default StudyModeMathChallengeModal;
