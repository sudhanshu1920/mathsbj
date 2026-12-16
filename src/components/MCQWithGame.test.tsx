import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { ComponentProps } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import MCQWithGame from "@/components/MCQWithGame";
import { CAR_GAME_BEST_SCORE_KEY } from "@/lib/mcqCarGame";
import { createMCQGateMappings } from "@/lib/mcqGamePhysics";
import { getSettings, setSound } from "@/lib/settings";

const audioMocks = vi.hoisted(() => ({
  unlock: vi.fn(),
  update: vi.fn(),
  pause: vi.fn(),
  resume: vi.fn(),
  dispose: vi.fn(),
  playCarStart: vi.fn(),
  playCarBoost: vi.fn(),
  playClick: vi.fn(),
}));

vi.mock("@/lib/sound", () => ({
  createRacingAudioController: vi.fn(() => ({
    unlock: audioMocks.unlock,
    update: audioMocks.update,
    pause: audioMocks.pause,
    resume: audioMocks.resume,
    dispose: audioMocks.dispose,
  })),
  playCarStart: audioMocks.playCarStart,
  playCarBoost: audioMocks.playCarBoost,
  playClick: audioMocks.playClick,
}));

const DEFAULT_OPTIONS = [
  { value: 80, label: "80" },
  { value: 100, label: "100" },
  { value: 120, label: "120" },
  { value: 90, label: "90" },
];

function createProps(overrides: Partial<ComponentProps<typeof MCQWithGame>> = {}): ComponentProps<typeof MCQWithGame> {
  return {
    questionKey: "q-1",
    sessionKey: "s-1",
    questionLabel: <p>25 × 4 = ?</p>,
    options: DEFAULT_OPTIONS,
    correctAnswer: 100,
    feedback: null,
    selectedOption: null,
    correctScore: 0,
    wrongScore: 0,
    durationMs: 10_000,
    progressLabel: "1 / 10",
    timerLabel: "10s",
    questionNumber: 1,
    totalQuestions: 10,
    remainingQuestions: 10,
    progressPercent: 0,
    difficultyLabel: "10s / Q",
    finalSubmitReady: false,
    canFinalizeTest: false,
    onSelectOption: vi.fn(() => true),
    onFinalSubmit: vi.fn(),
    onChangeGame: vi.fn(),
    onRestartGame: vi.fn(),
    onPauseChange: vi.fn(),
    ...overrides,
  };
}

function startCarGame() {
  fireEvent.click(screen.getByTestId("car-game-play"));
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.clearAllMocks();
  setSound(true);
  window.localStorage.removeItem(CAR_GAME_BEST_SCORE_KEY);
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  Object.defineProperty(document, "hidden", { configurable: true, value: false });
});

describe("Math Racer touch-to-answer Car Game", () => {
  it("shows an intro screen with best score, mode, instructions, and pauses the quiz timer until Play Game", () => {
    window.localStorage.setItem(CAR_GAME_BEST_SCORE_KEY, "8");
    const props = createProps();
    render(<MCQWithGame {...props} />);

    expect(screen.getByRole("heading", { name: "Math Racer" })).toBeInTheDocument();
    expect(screen.getByText("8")).toBeInTheDocument();
    expect(screen.getByText("10s / Q")).toBeInTheDocument();
    expect(screen.getByText("10")).toBeInTheDocument();
    expect(props.onPauseChange).toHaveBeenCalledWith(true);
    expect(screen.queryByTestId("car-options-grid")).not.toBeInTheDocument();

    startCarGame();

    expect(audioMocks.unlock).toHaveBeenCalled();
    expect(audioMocks.playCarStart).toHaveBeenCalledTimes(1);
    expect(props.onPauseChange).toHaveBeenLastCalledWith(false);
    expect(screen.getByTestId("car-options-grid")).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: /^Car \d:/ })).toHaveLength(4);
    expect(screen.getByText("25 × 4 = ?")).toBeInTheDocument();
  });

  it("submits the exact option immediately when any option car is touched", () => {
    const props = createProps();
    render(<MCQWithGame {...props} />);
    startCarGame();

    const mappings = createMCQGateMappings("q-1", DEFAULT_OPTIONS.map((o) => o.value));
    fireEvent.click(screen.getByTestId("car-option-1"));

    expect(props.onSelectOption).toHaveBeenCalledTimes(1);
    expect(props.onSelectOption).toHaveBeenCalledWith(1, 100, mappings[1].gateId);
    expect(screen.getByTestId("mcq-game-fullscreen")).toHaveAttribute("data-phase", "ANSWER_SELECTED");
  });

  it("prevents duplicate submissions on rapid repeated or multi-car taps", () => {
    const props = createProps();
    render(<MCQWithGame {...props} />);
    startCarGame();

    const car0 = screen.getByTestId("car-option-0");
    const car1 = screen.getByTestId("car-option-1");
    const car2 = screen.getByTestId("car-option-2");

    fireEvent.click(car1);
    fireEvent.click(car1);
    fireEvent.click(car0);
    fireEvent.click(car2);

    expect(props.onSelectOption).toHaveBeenCalledTimes(1);
  });

  it("releases locks cleanly if the quiz engine rejects a selection", () => {
    const onSelectOption = vi.fn(() => false);
    const props = createProps({ onSelectOption });
    render(<MCQWithGame {...props} />);
    startCarGame();

    fireEvent.click(screen.getByTestId("car-option-0"));
    expect(onSelectOption).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId("mcq-game-fullscreen")).toHaveAttribute("data-phase", "RUNNING");

    fireEvent.click(screen.getByTestId("car-option-1"));
    expect(onSelectOption).toHaveBeenCalledTimes(2);
  });

  it("blocks stale touches briefly while transitioning to the next question", () => {
    const props = createProps();
    const { rerender } = render(<MCQWithGame {...props} />);
    startCarGame();

    const nextOptions = [
      { value: 12, label: "12" },
      { value: 15, label: "15" },
      { value: 18, label: "18" },
      { value: 21, label: "21" },
    ];
    rerender(
      <MCQWithGame
        {...props}
        questionKey="q-2"
        questionNumber={2}
        progressLabel="2 / 10"
        options={nextOptions}
        correctAnswer={18}
        feedback={null}
        selectedOption={null}
      />,
    );

    expect(screen.getByTestId("mcq-game-fullscreen")).toHaveAttribute("data-phase", "TRANSITIONING");
    fireEvent.click(screen.getByTestId("car-option-2"));
    expect(props.onSelectOption).not.toHaveBeenCalled();

    act(() => {
      vi.advanceTimersByTime(150);
    });

    expect(screen.getByTestId("mcq-game-fullscreen")).toHaveAttribute("data-phase", "RUNNING");
    fireEvent.click(screen.getByTestId("car-option-2"));
    expect(props.onSelectOption).toHaveBeenCalledTimes(1);
  });

  it("shows green boost feedback, streak badge, and +1 pop on correct answer", () => {
    const props = createProps();
    const { rerender } = render(<MCQWithGame {...props} />);
    startCarGame();

    rerender(<MCQWithGame {...props} feedback="correct" selectedOption={1} correctScore={1} />);
    expect(screen.getByTestId("car-game-feedback")).toHaveTextContent(/Correct! \+1/i);
    expect(screen.getByTestId("car-option-1")).toHaveClass("is-correct");
    expect(audioMocks.playCarBoost).toHaveBeenCalledTimes(1);

    rerender(<MCQWithGame {...props} questionKey="q-2" feedback={null} selectedOption={null} correctScore={1} />);
    rerender(<MCQWithGame {...props} questionKey="q-2" feedback="correct" selectedOption={1} correctScore={2} />);
    expect(screen.getByTestId("car-game-streak")).toHaveTextContent("2× Streak");
  });

  it("highlights the wrong car and reveals the true correct car on incorrect answer", () => {
    const props = createProps();
    const { rerender } = render(<MCQWithGame {...props} />);
    startCarGame();

    rerender(<MCQWithGame {...props} feedback="wrong" selectedOption={0} wrongScore={1} />);
    expect(screen.getByTestId("car-game-feedback")).toHaveTextContent(/Incorrect · Answer: 100/i);
    expect(screen.getByTestId("car-option-0")).toHaveClass("is-wrong");
    expect(screen.getByTestId("car-option-1")).toHaveClass("is-revealed-answer");
  });

  it("shows time-up message with correct answer when selectedOption is null", () => {
    const props = createProps();
    const { rerender } = render(<MCQWithGame {...props} />);
    startCarGame();

    rerender(<MCQWithGame {...props} feedback="wrong" selectedOption={null} wrongScore={1} />);
    expect(screen.getByTestId("car-game-feedback")).toHaveTextContent(/Time's up! Answer: 100/i);
    expect(screen.getByTestId("car-option-1")).toHaveClass("is-revealed-answer");
  });

  it("supports keyboard shortcuts 1-4 for immediate answer submission and toggles mute", () => {
    const props = createProps();
    render(<MCQWithGame {...props} />);
    startCarGame();

    const stage = screen.getByRole("region", { name: /Math racing track/i });
    fireEvent.keyDown(stage, { key: "3" });
    expect(props.onSelectOption).toHaveBeenCalledTimes(1);
    expect(props.onSelectOption).toHaveBeenCalledWith(2, 120, expect.any(String));

    fireEvent.click(screen.getByTestId("mcq-game-sound-toggle"));
    expect(getSettings().sound).toBe(false);
    expect(screen.getByRole("button", { name: "Unmute game sound" })).toBeInTheDocument();
  });

  it("pauses on document hidden and stays paused after returning until Resume is pressed", () => {
    const props = createProps();
    render(<MCQWithGame {...props} />);
    startCarGame();

    Object.defineProperty(document, "hidden", { configurable: true, value: true });
    act(() => {
      document.dispatchEvent(new Event("visibilitychange"));
    });
    expect(screen.getByRole("dialog", { name: "Race Paused" })).toBeInTheDocument();
    expect(props.onPauseChange).toHaveBeenLastCalledWith(true);

    Object.defineProperty(document, "hidden", { configurable: true, value: false });
    act(() => {
      document.dispatchEvent(new Event("visibilitychange"));
    });
    expect(screen.getByRole("dialog", { name: "Race Paused" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Resume Race" }));
    expect(screen.queryByRole("dialog", { name: "Race Paused" })).not.toBeInTheDocument();
    expect(props.onPauseChange).toHaveBeenLastCalledWith(false);
  });

  it("requires confirmation for Restart and Exit during an active race", () => {
    const props = createProps();
    render(<MCQWithGame {...props} />);
    startCarGame();

    fireEvent.click(screen.getByTestId("car-game-pause"));
    fireEvent.click(screen.getByRole("button", { name: "Restart Race" }));
    expect(props.onRestartGame).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Confirm Restart" }));
    expect(props.onRestartGame).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole("button", { name: "Back to MCQ Games" }));
    expect(props.onChangeGame).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Exit to MCQ Games" }));
    expect(props.onChangeGame).toHaveBeenCalledTimes(1);
  });

  it("renders a safe fallback state when options are empty", () => {
    const props = createProps({ options: [] });
    render(<MCQWithGame {...props} />);
    startCarGame();

    expect(screen.getByRole("alert")).toHaveTextContent(/No valid answer options/i);
  });

  it("cleans up audio controller and timers on unmount", () => {
    const props = createProps();
    const { unmount } = render(<MCQWithGame {...props} />);
    startCarGame();
    unmount();
    expect(audioMocks.dispose).toHaveBeenCalledTimes(1);
  });
});
