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
  playSwipe: vi.fn(),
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
  playSwipe: audioMocks.playSwipe,
}));

const DEFAULT_OPTIONS = [
  { value: 80, label: "80" },
  { value: 100, label: "100" },
  { value: 120, label: "120" },
  { value: 90, label: "90" },
];

function installRafQueue() {
  const callbacks = new Map<number, FrameRequestCallback>();
  let nextId = 1;
  let now = 0;
  const origReq = Object.getOwnPropertyDescriptor(window, "requestAnimationFrame");
  const origCancel = Object.getOwnPropertyDescriptor(window, "cancelAnimationFrame");

  Object.defineProperty(window, "requestAnimationFrame", {
    configurable: true,
    writable: true,
    value: (cb: FrameRequestCallback) => {
      const id = nextId++;
      callbacks.set(id, cb);
      return id;
    },
  });
  Object.defineProperty(window, "cancelAnimationFrame", {
    configurable: true,
    writable: true,
    value: (id: number) => {
      callbacks.delete(id);
    },
  });

  return {
    advanceBy(totalMs: number, stepMs = 50) {
      const steps = Math.ceil(totalMs / stepMs);
      for (let i = 0; i < steps; i += 1) {
        const entry = callbacks.entries().next().value as [number, FrameRequestCallback] | undefined;
        if (!entry) break;
        callbacks.delete(entry[0]);
        act(() => entry[1](now));
        now += stepMs;
      }
    },
    pendingCount: () => callbacks.size,
    restore() {
      if (origReq) Object.defineProperty(window, "requestAnimationFrame", origReq);
      else Reflect.deleteProperty(window, "requestAnimationFrame");
      if (origCancel) Object.defineProperty(window, "cancelAnimationFrame", origCancel);
      else Reflect.deleteProperty(window, "cancelAnimationFrame");
    },
  };
}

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

let raf: ReturnType<typeof installRafQueue>;

beforeEach(() => {
  vi.useFakeTimers();
  vi.clearAllMocks();
  setSound(true);
  window.localStorage.removeItem(CAR_GAME_BEST_SCORE_KEY);
  raf = installRafQueue();
});

afterEach(() => {
  cleanup();
  raf.restore();
  vi.useRealTimers();
  Object.defineProperty(document, "hidden", { configurable: true, value: false });
});

describe("Math Racer real lane-based collision Car Game", () => {
  it("shows start screen with best score, pauses timer, and spawns 1 player car + 4 oncoming cars", () => {
    window.localStorage.setItem(CAR_GAME_BEST_SCORE_KEY, "6");
    const props = createProps();
    render(<MCQWithGame {...props} />);

    expect(screen.getByRole("heading", { name: "Math Racer" })).toBeInTheDocument();
    expect(screen.getByText("6")).toBeInTheDocument();
    expect(props.onPauseChange).toHaveBeenCalledWith(true);

    fireEvent.click(screen.getByTestId("car-game-play"));

    expect(audioMocks.playCarStart).toHaveBeenCalledTimes(1);
    expect(props.onPauseChange).toHaveBeenLastCalledWith(false);
    expect(screen.getByTestId("car-player")).toBeInTheDocument();
    expect(screen.getAllByTestId(/^car-option-\d$/)).toHaveLength(4);
    expect(screen.getByTestId("car-control-left")).toBeInTheDocument();
    expect(screen.getByTestId("car-control-right")).toBeInTheDocument();
    expect(screen.getByTestId("car-control-boost")).toBeInTheDocument();
  });

  it("does NOT submit answers when an oncoming option car is tapped directly", () => {
    const props = createProps();
    render(<MCQWithGame {...props} />);
    fireEvent.click(screen.getByTestId("car-game-play"));

    const car1 = screen.getByTestId("car-option-1");
    fireEvent.pointerDown(car1, { pointerId: 1, button: 0, clientX: 100, clientY: 120 });
    fireEvent.pointerUp(car1, { pointerId: 1, button: 0, clientX: 100, clientY: 120 });
    fireEvent.click(car1);

    expect(props.onSelectOption).not.toHaveBeenCalled();
  });

  it("moves player LEFT and RIGHT via buttons, swipe, and keyboard while clamping to lanes 0..3", () => {
    const props = createProps();
    render(<MCQWithGame {...props} />);
    fireEvent.click(screen.getByTestId("car-game-play"));

    const player = screen.getByTestId("car-player");
    const leftBtn = screen.getByTestId("car-control-left");
    const rightBtn = screen.getByTestId("car-control-right");
    expect(player).toHaveAttribute("data-lane", "1");

    fireEvent.pointerDown(leftBtn, { pointerId: 1, button: 0 });
    fireEvent.pointerUp(leftBtn, { pointerId: 1, button: 0 });
    expect(player).toHaveAttribute("data-lane", "0");
    expect(leftBtn).toBeDisabled();

    fireEvent.pointerDown(leftBtn, { pointerId: 2, button: 0 });
    fireEvent.pointerUp(leftBtn, { pointerId: 2, button: 0 });
    expect(player).toHaveAttribute("data-lane", "0");

    const stage = screen.getByRole("region", { name: /Four-lane racing track/i });
    fireEvent.keyDown(stage, { key: "ArrowRight" });
    fireEvent.keyDown(stage, { key: "ArrowRight" });
    fireEvent.keyDown(stage, { key: "d" });
    expect(player).toHaveAttribute("data-lane", "3");
    expect(rightBtn).toBeDisabled();

    const createPointer = (type: string, init: { pointerId: number; clientX: number; clientY: number }) => {
      const event = new MouseEvent(type, {
        bubbles: true,
        cancelable: true,
        clientX: init.clientX,
        clientY: init.clientY,
      });
      Object.defineProperty(event, "pointerId", { value: init.pointerId });
      return event;
    };
    const track = screen.getByTestId("car-track-viewport");
    fireEvent(track, createPointer("pointerdown", { pointerId: 9, clientX: 240, clientY: 200 }));
    fireEvent(track, createPointer("pointerup", { pointerId: 9, clientX: 140, clientY: 205 }));
    expect(player).toHaveAttribute("data-lane", "2");
  });

  it("submits exact option only when player collides with the oncoming car in lane 0", () => {
    const props = createProps();
    render(<MCQWithGame {...props} />);
    fireEvent.click(screen.getByTestId("car-game-play"));

    const mappings = createMCQGateMappings("q-1", DEFAULT_OPTIONS.map((o) => o.value));
    const stage = screen.getByRole("region", { name: /Four-lane racing track/i });
    fireEvent.keyDown(stage, { key: "ArrowLeft" });
    expect(screen.getByTestId("car-player")).toHaveAttribute("data-lane", "0");

    // Advance early frames — cars are approaching but have not reached bumper contact yet.
    raf.advanceBy(2_000, 50);
    expect(props.onSelectOption).not.toHaveBeenCalled();

    // Advance through the 8.2s contact window.
    raf.advanceBy(7_000, 50);
    expect(props.onSelectOption).toHaveBeenCalledTimes(1);
    expect(props.onSelectOption).toHaveBeenCalledWith(0, 80, mappings[0].gateId, expect.any(Number));
    expect(screen.getByTestId("mcq-game-fullscreen")).toHaveAttribute("data-phase", "ANSWER_COLLISION");

    // Extra frames cannot double-submit.
    raf.advanceBy(2_000, 50);
    expect(props.onSelectOption).toHaveBeenCalledTimes(1);
  });

  it("accelerates oncoming answer cars when BOOST is held", () => {
    const props = createProps();
    render(<MCQWithGame {...props} />);
    fireEvent.click(screen.getByTestId("car-game-play"));

    const boost = screen.getByTestId("car-control-boost");
    fireEvent.pointerDown(boost, { pointerId: 4, button: 0 });
    raf.advanceBy(4_200, 50);
    fireEvent.pointerUp(boost, { pointerId: 4, button: 0 });

    expect(props.onSelectOption).toHaveBeenCalledTimes(1);
    expect(props.onSelectOption).toHaveBeenCalledWith(1, 100, expect.any(String), expect.any(Number));
  });

  it("releases collision lock if the quiz engine rejects a collision", () => {
    const onSelectOption = vi.fn(() => false);
    const props = createProps({ onSelectOption });
    render(<MCQWithGame {...props} />);
    fireEvent.click(screen.getByTestId("car-game-play"));

    raf.advanceBy(8_500, 50);
    expect(onSelectOption).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId("mcq-game-fullscreen")).toHaveAttribute("data-phase", "RUNNING");
  });

  it("shows correct boost feedback, streak badge, and reveals correct car on wrong collision", () => {
    const props = createProps();
    const { rerender } = render(<MCQWithGame {...props} />);
    fireEvent.click(screen.getByTestId("car-game-play"));

    rerender(<MCQWithGame {...props} feedback="correct" selectedOption={1} correctScore={1} />);
    expect(screen.getByTestId("car-game-feedback")).toHaveTextContent(/Correct! \+1/i);
    expect(screen.getByTestId("car-option-1")).toHaveClass("is-correct");
    expect(audioMocks.playCarBoost).toHaveBeenCalledTimes(1);

    rerender(<MCQWithGame {...props} questionKey="q-2" feedback={null} selectedOption={null} correctScore={1} />);
    rerender(<MCQWithGame {...props} questionKey="q-2" feedback="correct" selectedOption={1} correctScore={2} />);
    expect(screen.getByTestId("car-game-streak")).toHaveTextContent("2× Streak");

    rerender(<MCQWithGame {...props} questionKey="q-3" feedback="wrong" selectedOption={0} correctScore={2} wrongScore={1} />);
    expect(screen.getByTestId("car-game-feedback")).toHaveTextContent(/Incorrect · Answer: 100/i);
    expect(screen.getByTestId("car-option-0")).toHaveClass("is-wrong");
    expect(screen.getByTestId("car-option-1")).toHaveClass("is-revealed-answer");
  });

  it("spawns four fresh oncoming cars on next question and pauses/resumes cleanly", () => {
    const props = createProps();
    const { rerender } = render(<MCQWithGame {...props} />);
    fireEvent.click(screen.getByTestId("car-game-play"));

    rerender(
      <MCQWithGame
        {...props}
        questionKey="q-2"
        questionNumber={2}
        progressLabel="2 / 10"
        options={[
          { value: 11, label: "11" },
          { value: 12, label: "12" },
          { value: 13, label: "13" },
          { value: 14, label: "14" },
        ]}
        correctAnswer={13}
      />,
    );
    expect(screen.getByTestId("mcq-game-fullscreen")).toHaveAttribute("data-phase", "TRANSITIONING");
    expect(screen.getAllByTestId(/^car-option-\d$/)).toHaveLength(4);

    act(() => {
      vi.advanceTimersByTime(160);
    });
    expect(screen.getByTestId("mcq-game-fullscreen")).toHaveAttribute("data-phase", "RUNNING");

    fireEvent.click(screen.getByTestId("car-game-pause"));
    expect(screen.getByRole("dialog", { name: "Race Paused" })).toBeInTheDocument();
    expect(props.onPauseChange).toHaveBeenLastCalledWith(true);

    fireEvent.click(screen.getByRole("button", { name: "Resume Race" }));
    expect(screen.queryByRole("dialog", { name: "Race Paused" })).not.toBeInTheDocument();
    expect(props.onPauseChange).toHaveBeenLastCalledWith(false);
  });

  it("toggles sound, confirms restart/exit, handles empty options, and cleans up on unmount", () => {
    const props = createProps({ options: [] });
    const { unmount } = render(<MCQWithGame {...props} />);
    fireEvent.click(screen.getByTestId("car-game-play"));
    expect(screen.getByRole("alert")).toHaveTextContent(/No valid answer options/i);

    fireEvent.click(screen.getByTestId("mcq-game-sound-toggle"));
    expect(getSettings().sound).toBe(false);

    fireEvent.click(screen.getByTestId("car-game-pause"));
    fireEvent.click(screen.getByRole("button", { name: "Restart Race" }));
    fireEvent.click(screen.getByRole("button", { name: "Confirm Restart" }));
    expect(props.onRestartGame).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole("button", { name: "Back to MCQ Games" }));
    fireEvent.click(screen.getByRole("button", { name: "Exit to MCQ Games" }));
    expect(props.onChangeGame).toHaveBeenCalledTimes(1);

    unmount();
    expect(audioMocks.dispose).toHaveBeenCalledTimes(1);
    expect(raf.pendingCount()).toBe(0);
  });
});
