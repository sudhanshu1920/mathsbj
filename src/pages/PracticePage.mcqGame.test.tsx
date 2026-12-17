import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import PracticePage from "@/pages/PracticePage";

const rendererMocks = vi.hoisted(() => ({
  createMCQ3DScene: vi.fn(),
}));

vi.mock("@/lib/mcq3dRenderer", () => ({
  projectMCQCarAnchor: vi.fn(() => ({ x: 200, y: 620, width: 160, height: 98, visible: true, horizonY: 310, vanishingX: 200 })),
  createMCQ3DScene: rendererMocks.createMCQ3DScene,
}));
vi.mock("@/components/MCQSliceNinja", () => ({ default: () => <section data-testid="mcq-slice-fullscreen" aria-label="Math Slice Ninja">Math Slice Ninja</section> }));

const originalPointerEventDescriptor = Object.getOwnPropertyDescriptor(window, "PointerEvent");

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  if (originalPointerEventDescriptor) {
    Object.defineProperty(window, "PointerEvent", originalPointerEventDescriptor);
  } else {
    Reflect.deleteProperty(window, "PointerEvent");
  }
});

beforeEach(() => {
  // jsdom lacks PointerEvent, dropping pointerId needed by isolated multi-touch controls.
  if (!window.PointerEvent) {
    Object.defineProperty(window, "PointerEvent", {
      configurable: true,
      writable: true,
      value: class TestPointerEvent extends MouseEvent {
        pointerId: number;
        pointerType: string;
        constructor(type: string, init: PointerEventInit = {}) {
          super(type, init);
          this.pointerId = init.pointerId ?? 0;
          this.pointerType = init.pointerType ?? "";
        }
      },
    });
  }
  rendererMocks.createMCQ3DScene.mockImplementation(() => ({
    render: vi.fn((frame: { gateZ: number }) => {
      const progress = Math.max(0, Math.min(1, (frame.gateZ + 9) / 9.75));
      const perspective = 0.55 + progress * 0.75;
      return Array.from({ length: 4 }, (_, index) => ({
        x: 200 + (index - 1.5) * 48 * perspective,
        y: 275 + progress * 250,
        width: 24 + progress * 64,
        height: 18 + progress * 38,
        fontSize: 9 + progress * 7,
        visible: true,
      }));
    }),
    dispose: vi.fn(),
  }));
});

function installAnimationFrameQueue() {
  const callbacks = new Map<number, FrameRequestCallback>();
  let nextId = 1;
  let timestamp = 0;
  const originalRequest = Object.getOwnPropertyDescriptor(window, "requestAnimationFrame");
  const originalCancel = Object.getOwnPropertyDescriptor(window, "cancelAnimationFrame");

  Object.defineProperty(window, "requestAnimationFrame", {
    configurable: true,
    writable: true,
    value: (callback: FrameRequestCallback) => {
      const id = nextId++;
      callbacks.set(id, callback);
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
    advanceBy(durationMs: number, stepMs = 50) {
      // Run the pending frame at the current clock before advancing elapsed time.
      // This gives the first target row a true T0 instead of discarding one step.
      const firstAtStart = callbacks.entries().next().value as [number, FrameRequestCallback] | undefined;
      if (firstAtStart) {
        callbacks.delete(firstAtStart[0]);
        act(() => firstAtStart[1](timestamp));
      }
      const steps = Math.ceil(durationMs / stepMs);
      for (let step = 0; step < steps; step += 1) {
        timestamp += stepMs;
        const first = callbacks.entries().next().value as [number, FrameRequestCallback] | undefined;
        if (!first) break;
        callbacks.delete(first[0]);
        act(() => first[1](timestamp));
      }
    },
    now() {
      return timestamp;
    },
    restore() {
      if (originalRequest) Object.defineProperty(window, "requestAnimationFrame", originalRequest);
      else Reflect.deleteProperty(window, "requestAnimationFrame");
      if (originalCancel) Object.defineProperty(window, "cancelAnimationFrame", originalCancel);
      else Reflect.deleteProperty(window, "cancelAnimationFrame");
    },
  };
}

function openGameSelection() {
  fireEvent.click(screen.getByRole("button", { name: "MCQ with Game" }));
  expect(screen.getByTestId("mcq-game-selector")).toBeInTheDocument();
  expect(screen.getByRole("dialog", { name: "Choose Your Game" })).toBeInTheDocument();
}

async function startSelectedGame(label: RegExp) {
  openGameSelection();
  fireEvent.click(screen.getByRole("button", { name: label }));
  expect(screen.getByTestId("mcq-game-selector")).toBeInTheDocument();
  expect(screen.getByTestId("start-selected-game")).toBeEnabled();
  fireEvent.click(screen.getByTestId("start-selected-game"));
  if (/jump/i.test(label.source)) {
    await screen.findByTestId("mcq-jump-fullscreen");
  } else if (/shooter/i.test(label.source)) {
    await waitFor(() => expect(document.querySelector(".mcq-space-shell")).toBeInTheDocument());
  } else if (/slice/i.test(label.source)) {
    await screen.findByTestId("mcq-slice-fullscreen");
  } else {
    await screen.findByTestId("mcq-game-fullscreen");
  }
  expect(screen.queryByTestId("mcq-game-selector")).not.toBeInTheDocument();
}

function enablePerQuestionTimer(seconds = 5) {
  const toggle = screen.getByRole("switch", { name: "Per-question timer" });
  if (toggle.getAttribute("aria-checked") !== "true") fireEvent.click(toggle);
  fireEvent.click(screen.getByRole("button", { name: String(seconds) + "s" }));
}

function disablePerQuestionTimer() {
  const toggle = screen.getByRole("switch", { name: "Per-question timer" });
  if (toggle.getAttribute("aria-checked") === "true") fireEvent.click(toggle);
}

function getProcessedAnswers(container: HTMLElement) {
  const correct = Number(container.querySelector(".mcq-game-topbar-stat--correct span")?.textContent ?? 0);
  const wrong = Number(container.querySelector(".mcq-game-topbar-stat--wrong span")?.textContent ?? 0);
  return correct + wrong;
}

describe("Quiz Arena MCQ with Game mode", () => {
  it("opens a compact chooser and starts only the selected game after Start Quiz", async () => {
    const raf = installAnimationFrameQueue();
    const view = render(<PracticePage />);

    try {
      fireEvent.click(screen.getByRole("button", { name: "MCQ with Game" }));
      expect(screen.getByTestId("mcq-game-selector")).toBeInTheDocument();
      expect(view.container.querySelector(".quiz-screen--setup")).toBeInTheDocument();
      expect(screen.getByRole("button", { name: /Car Racing/i })).toBeInTheDocument();
      expect(screen.getByRole("button", { name: /Jump Adventure/i })).toBeInTheDocument();
      expect(screen.getByRole("button", { name: /Space Shooter/i })).toBeInTheDocument();
      expect(screen.getByRole("button", { name: /Math Slice Ninja/i })).toBeInTheDocument();
      expect(screen.getByTestId("start-selected-game")).toBeDisabled();

      fireEvent.click(screen.getByRole("button", { name: /Jump Adventure/i }));
      expect(screen.getByTestId("mcq-game-selector")).toBeInTheDocument();
      expect(screen.queryByTestId("mcq-jump-fullscreen")).not.toBeInTheDocument();
      expect(screen.getByTestId("start-selected-game")).toBeEnabled();

      fireEvent.click(screen.getByRole("button", { name: /Car Racing/i }));
      expect(screen.getByTestId("select-car-racing")).toHaveAttribute("aria-pressed", "true");
      expect(screen.getByTestId("select-jump-adventure")).toHaveAttribute("aria-pressed", "false");
      expect(screen.queryByTestId("mcq-game-fullscreen")).not.toBeInTheDocument();

      fireEvent.click(screen.getByTestId("start-selected-game"));
      await screen.findByTestId("mcq-game-fullscreen");
      expect(screen.queryByTestId("mcq-game-selector")).not.toBeInTheDocument();
      expect(screen.getByTestId("mcq-game-fullscreen")).toBeInTheDocument();
      expect(screen.queryByTestId("mcq-jump-fullscreen")).not.toBeInTheDocument();
      expect(screen.getByLabelText("Question 1 / 10")).toBeInTheDocument();
      expect(view.container.querySelectorAll(".mcq-game-gate-label")).toHaveLength(4);
      await waitFor(() => expect(rendererMocks.createMCQ3DScene).toHaveBeenCalledTimes(1));
    } finally {
      view.unmount();
      raf.restore();
    }
  });

  it("cancels game selection without starting a quiz", () => {
    const view = render(<PracticePage />);
    fireEvent.click(screen.getByRole("button", { name: "MCQ with Game" }));
    expect(screen.getByTestId("start-selected-game")).toBeDisabled();

    fireEvent.click(screen.getByRole("button", { name: "Cancel game selection" }));

    expect(screen.queryByTestId("mcq-game-selector")).not.toBeInTheDocument();
    expect(screen.queryByTestId("mcq-game-fullscreen")).not.toBeInTheDocument();
    expect(screen.queryByTestId("mcq-jump-fullscreen")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "MCQ with Game" })).toHaveAttribute("aria-pressed", "false");
  });

  it("launches Jump Adventure only after the selected-game Start Quiz action", async () => {
    const raf = installAnimationFrameQueue();
    const contextSpy = vi.spyOn(HTMLCanvasElement.prototype, "getContext")
      .mockReturnValue({ setTransform: vi.fn() } as unknown as CanvasRenderingContext2D);
    const view = render(<PracticePage />);

    try {
      openGameSelection();
      fireEvent.click(screen.getByRole("button", { name: /Jump Adventure/i }));
      expect(screen.getByTestId("mcq-game-selector")).toBeInTheDocument();
      expect(screen.queryByTestId("mcq-jump-fullscreen")).not.toBeInTheDocument();

      fireEvent.click(screen.getByTestId("start-selected-game"));

      await screen.findByTestId("mcq-jump-fullscreen");
      expect(screen.queryByTestId("mcq-game-selector")).not.toBeInTheDocument();
      expect(screen.getByTestId("mcq-jump-fullscreen")).toBeInTheDocument();
      expect(screen.getByRole("group", { name: "Choose your answer" })).toBeInTheDocument();
      expect(view.container.querySelectorAll(".mcq-jump-answer")).toHaveLength(4);
      expect(view.container.querySelectorAll(".mcq-game-fullscreen")).toHaveLength(0);
    } finally {
      view.unmount();
      contextSpy.mockRestore();
      raf.restore();
    }
  });

  it("launches Space Shooter through the same explicit selected-game flow", async () => {
    const raf = installAnimationFrameQueue();
    const contextSpy = vi.spyOn(HTMLCanvasElement.prototype, "getContext")
      .mockReturnValue({ setTransform: vi.fn(), clearRect: vi.fn() } as unknown as CanvasRenderingContext2D);
    const view = render(<PracticePage />);

    try {
      openGameSelection();
      fireEvent.click(screen.getByRole("button", { name: /Space Shooter/i }));
      expect(screen.queryByRole("region", { name: "Math Space Shooter" })).not.toBeInTheDocument();
      expect(screen.getByTestId("start-selected-game")).toBeEnabled();

      fireEvent.click(screen.getByTestId("start-selected-game"));

      await waitFor(() => expect(view.container.querySelector(".mcq-space-shell")).toBeInTheDocument());
      expect(screen.queryByTestId("mcq-game-selector")).not.toBeInTheDocument();
      expect(view.container.querySelector(".mcq-space-shell")).toBeInTheDocument();
      expect(view.container.querySelector(".mcq-game-fullscreen")).not.toBeInTheDocument();
    } finally {
      view.unmount();
      contextSpy.mockRestore();
      raf.restore();
    }
  });

  it("routes external Back from the compact setup picker to the previous answer mode", () => {
    const view = render(<PracticePage externalBackRequest={0} />);
    fireEvent.click(screen.getByRole("button", { name: "MCQ with Game" }));
    expect(screen.getByTestId("mcq-game-selector")).toBeInTheDocument();

    view.rerender(<PracticePage externalBackRequest={1} />);

    expect(screen.queryByTestId("mcq-game-selector")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "MCQ" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.queryByTestId("mcq-game-fullscreen")).not.toBeInTheDocument();
  });

  it("ignores direct coin taps, steers into Lane 4 to collide, and spawns the next wave without a race break", async () => {
    const raf = installAnimationFrameQueue();
    vi.spyOn(performance, "now").mockImplementation(() => raf.now());
    const view = render(<PracticePage />);

    try {
      enablePerQuestionTimer(5);
      await startSelectedGame(/Car Racing/i);
      expect(screen.getByLabelText("Question 1 / 10")).toBeInTheDocument();

      const renderer = rendererMocks.createMCQ3DScene.mock.results.at(-1)?.value.render as ReturnType<typeof vi.fn>;
      const initialTargets = view.container.querySelectorAll<HTMLElement>(".mcq-game-gate-label");
      expect(initialTargets).toHaveLength(4);
      const firstGateIds = Array.from(initialTargets, (target) => target.dataset.gateId);
      const questionPrefix = (gateId?: string) => gateId?.split("-lane-")[0] ?? "__missing__";
      const firstQuestionPrefix = questionPrefix(firstGateIds[0]);
      const laneReadout = view.container.querySelector("[data-testid='mcq-game-lane-readout']");
      expect(laneReadout).toHaveTextContent("Lane 2");

      // Pure coin-collection mode: tapping/clicking a coin never submits directly.
      fireEvent.pointerDown(initialTargets[3], { pointerId: 7, button: 0, clientX: 80, clientY: 280 });
      fireEvent.pointerUp(initialTargets[3], { pointerId: 7, button: 0, clientX: 80, clientY: 280 });
      fireEvent.click(initialTargets[3]);
      fireEvent.click(initialTargets[3]);
      expect(getProcessedAnswers(view.container)).toBe(0);

      // Drive the car right into Lane 4 and let the side-by-side coin row collide.
      const right = screen.getByTestId("mcq-game-steer-right");
      fireEvent.pointerDown(right, { pointerId: 9, pointerType: "touch", button: 0 });
      raf.advanceBy(950, 50);
      fireEvent.pointerUp(right, { pointerId: 9, pointerType: "touch" });
      expect(laneReadout).toHaveTextContent("Lane 4");
      expect(getProcessedAnswers(view.container)).toBe(0);

      raf.advanceBy(3_150, 50);
      expect(getProcessedAnswers(view.container)).toBe(1);
      expect(initialTargets[3]!.className).toMatch(/mcq-game-gate--(selected|correct|wrong)/);
      expect(view.container.querySelector(".mcq-game-feedback")).toBeInTheDocument();
      expect(rendererMocks.createMCQ3DScene).toHaveBeenCalledTimes(1);

      // Feedback is non-blocking: the same RAF loop keeps advancing frames
      // while the quiz engine shows the short answer cue.
      const framesBeforeFeedback = renderer.mock.calls.length;
      raf.advanceBy(120, 40);
      expect(renderer.mock.calls.length).toBeGreaterThan(framesBeforeFeedback);

      const submit = screen.getByTestId("mcq-game-submit");
      expect(submit).toBeDisabled();
      fireEvent.click(submit);
      expect(getProcessedAnswers(view.container)).toBe(1);

      // The next question arrives through the short feedback timer, well before
      // the 5-second per-question timeout, with fresh gate identities.
      await waitFor(() => {
        expect(screen.getByLabelText("Question 2 / 10")).toBeInTheDocument();
      });
      const nextTargets = view.container.querySelectorAll<HTMLElement>(".mcq-game-gate-label");
      expect(nextTargets).toHaveLength(4);
      expect(Array.from(nextTargets, (target) => target.dataset.gateId)).not.toEqual(firstGateIds);
      expect(questionPrefix(nextTargets[0]?.dataset.gateId)).not.toEqual(firstQuestionPrefix);
      expect(getProcessedAnswers(view.container)).toBe(1);
      expect(rendererMocks.createMCQ3DScene).toHaveBeenCalledTimes(1);
    } finally {
      view.unmount();
      raf.restore();
    }
  });

  it("records an unanswered car question as time up when the per-question timer expires", async () => {
    const raf = installAnimationFrameQueue();
    vi.spyOn(performance, "now").mockImplementation(() => raf.now());
    const view = render(<PracticePage />);

    try {
      enablePerQuestionTimer(5);
      await startSelectedGame(/Car Racing/i);
      expect(screen.getByLabelText("Question 1 / 10")).toBeInTheDocument();
      expect(getProcessedAnswers(view.container)).toBe(0);

      raf.advanceBy(5_100, 100);
      await waitFor(() => {
        expect(screen.getByLabelText("Question 2 / 10")).toBeInTheDocument();
      });

      expect(getProcessedAnswers(view.container)).toBe(1);
      expect(screen.getByTestId("mcq-game-submit")).toBeDisabled();
      expect(rendererMocks.createMCQ3DScene).toHaveBeenCalledTimes(1);
    } finally {
      view.unmount();
      raf.restore();
    }
  });

  it("uses staggered answer-gate contact windows when the per-question timer is disabled", async () => {
    const raf = installAnimationFrameQueue();
    vi.spyOn(performance, "now").mockImplementation(() => raf.now());
    const view = render(<PracticePage />);

    try {
      disablePerQuestionTimer();
      expect(screen.getByRole("switch", { name: "Per-question timer" })).not.toBeChecked();
      await startSelectedGame(/Car Racing/i);
      expect(screen.getByLabelText("Question 1 / 10")).toBeInTheDocument();

      // No target should reach the car before the earliest 52% approach window.
      raf.advanceBy(4_000, 100);
      expect(getProcessedAnswers(view.container)).toBe(0);

      // With the timer disabled the game uses its existing ten-second target travel
      // default; a physical gate contact can resolve the question before 10s.
      raf.advanceBy(4_700, 100);
      await waitFor(() => {
        expect(screen.getByLabelText("Question 2 / 10")).toBeInTheDocument();
      });
      expect(getProcessedAnswers(view.container)).toBe(1);
    } finally {
      view.unmount();
      raf.restore();
    }
  });

  it("starts Math Slice Ninja only after selecting its card and pressing Start Quiz", async () => {
    const view = render(<PracticePage />);
    try {
      openGameSelection();
      fireEvent.click(screen.getByRole("button", { name: /Math Slice Ninja/i }));
      expect(screen.getByTestId("mcq-game-selector")).toBeInTheDocument();
      expect(screen.queryByTestId("mcq-slice-fullscreen")).not.toBeInTheDocument();
      fireEvent.click(screen.getByTestId("start-selected-game"));
      await screen.findByTestId("mcq-slice-fullscreen");
      expect(screen.queryByTestId("mcq-game-selector")).not.toBeInTheDocument();
      expect(screen.getByTestId("mcq-slice-fullscreen")).toBeInTheDocument();
      expect(screen.getByRole("region", { name: "Math Slice Ninja" })).toBeInTheDocument();
    } finally { view.unmount(); }
  });

  it("automatically submits once after the final collided car answer is recorded", async () => {
    const raf = installAnimationFrameQueue();
    vi.spyOn(performance, "now").mockImplementation(() => raf.now());
    const onQuizFinish = vi.fn();
    const view = render(<PracticePage onQuizFinish={onQuizFinish} />);

    try {
      enablePerQuestionTimer(5);
      await startSelectedGame(/Car Racing/i);

      for (let question = 1; question <= 10; question += 1) {
        const targets = view.container.querySelectorAll<HTMLElement>(".mcq-game-gate-label");
        expect(targets).toHaveLength(4);
        expect(screen.getByTestId("mcq-game-submit")).toBeDisabled();
        const before = getProcessedAnswers(view.container);

        // Advance until the side-by-side golden coin wave hits the player's lane (~4s on a 5s timer).
        raf.advanceBy(4_150, 50);
        expect(getProcessedAnswers(view.container)).toBe(before + 1);

        if (question < 10) {
          await waitFor(() => {
            expect(screen.getByLabelText("Question " + (question + 1) + " / 10")).toBeInTheDocument();
          });
          expect(getProcessedAnswers(view.container)).toBe(before + 1);
        } else {
          await waitFor(() => {
            expect(screen.getByRole("button", { name: "Play Again" })).toBeInTheDocument();
          });
          expect(view.container.querySelector(".quiz-screen--results")).toBeInTheDocument();
          expect(view.container.querySelector(".quiz-results-card--car")).toBeInTheDocument();
          expect(screen.getByTestId("car-game-results-grid")).toBeInTheDocument();
          expect(view.container.querySelector(".car-results-kicker")).toHaveTextContent("RACE COMPLETE");
          expect(onQuizFinish).toHaveBeenCalledTimes(1);
        }
      }

      expect(onQuizFinish).toHaveBeenCalledTimes(1);
      expect(screen.getByRole("button", { name: "Back to Quiz Mode" })).toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "Back to MCQ Games" })).not.toBeInTheDocument();
      expect(screen.queryByText("Choose your game")).not.toBeInTheDocument();
    } finally {
      view.unmount();
      raf.restore();
    }
  }, 25_000);

  it("automatically completes finite Jump Adventure after the final accepted answer", async () => {
    const raf = installAnimationFrameQueue();
    const contextSpy = vi.spyOn(HTMLCanvasElement.prototype, "getContext")
      .mockReturnValue({ setTransform: vi.fn() } as unknown as CanvasRenderingContext2D);
    const onQuizFinish = vi.fn();
    const view = render(<PracticePage onQuizFinish={onQuizFinish} />);

    try {
      await startSelectedGame(/Jump Adventure/i);

      for (let question = 1; question <= 10; question += 1) {
        const answer = screen.getByRole("group", { name: "Choose your answer" })
          .querySelector("button:not(:disabled)") as HTMLButtonElement | null;
        expect(answer).not.toBeNull();
        fireEvent.click(answer!);

        if (question < 10) {
          await waitFor(() => {
            expect(screen.getByLabelText("Question " + (question + 1) + " / 10")).toBeInTheDocument();
          });
        } else {
          await waitFor(() => {
            expect(screen.getByRole("button", { name: "Play Again" })).toBeInTheDocument();
          });
        }
      }

      expect(onQuizFinish).toHaveBeenCalledTimes(1);
      expect(screen.getByText("Attempted").previousElementSibling).toHaveTextContent("10");
    } finally {
      view.unmount();
      contextSpy.mockRestore();
      raf.restore();
    }
  }, 15_000);

  it("keeps Infinite mode active beyond ten answers and completes only on manual Submit Test", async () => {
    const raf = installAnimationFrameQueue();
    const contextSpy = vi.spyOn(HTMLCanvasElement.prototype, "getContext")
      .mockReturnValue({ setTransform: vi.fn() } as unknown as CanvasRenderingContext2D);
    const onQuizFinish = vi.fn();
    const view = render(<PracticePage onQuizFinish={onQuizFinish} />);

    try {
      fireEvent.click(screen.getByRole("button", { name: "∞" }));
      await startSelectedGame(/Jump Adventure/i);

      const initialProgress = screen.getByLabelText(/^Question 1 \/ \d+$/).getAttribute("aria-label") || "";
      const totalQuestions = Number(initialProgress.split("/")[1]?.trim());
      expect(totalQuestions).toBeGreaterThan(10);
      expect(screen.getByTestId("mcq-jump-submit")).toBeEnabled();

      for (let question = 1; question <= 11; question += 1) {
        const answer = screen.getByRole("group", { name: "Choose your answer" })
          .querySelector("button:not(:disabled)") as HTMLButtonElement | null;
        expect(answer).not.toBeNull();
        fireEvent.click(answer!);
        await waitFor(() => {
          expect(screen.getByLabelText("Question " + (question + 1) + " / " + totalQuestions)).toBeInTheDocument();
        });
        expect(screen.queryByRole("button", { name: "Play Again" })).not.toBeInTheDocument();
      }

      expect(onQuizFinish).not.toHaveBeenCalled();
      fireEvent.click(screen.getByRole("button", { name: "Submit complete test" }));
      await waitFor(() => {
        expect(screen.getByRole("button", { name: "Play Again" })).toBeInTheDocument();
      });
      expect(onQuizFinish).toHaveBeenCalledTimes(1);
      expect(screen.getByText("Attempted").previousElementSibling).toHaveTextContent("11");
    } finally {
      view.unmount();
      contextSpy.mockRestore();
      raf.restore();
    }
  }, 15_000);

  it("allows Infinite Submit Test before the first answer without fabricating an attempt", async () => {
    const raf = installAnimationFrameQueue();
    const contextSpy = vi.spyOn(HTMLCanvasElement.prototype, "getContext")
      .mockReturnValue({ setTransform: vi.fn() } as unknown as CanvasRenderingContext2D);
    const onQuizFinish = vi.fn();
    const view = render(<PracticePage onQuizFinish={onQuizFinish} />);

    try {
      fireEvent.click(screen.getByRole("button", { name: "∞" }));
      await startSelectedGame(/Jump Adventure/i);

      const submit = screen.getByRole("button", { name: "Submit complete test" });
      expect(submit).toBeEnabled();
      fireEvent.click(submit);

      await waitFor(() => {
        expect(screen.getByRole("button", { name: "Play Again" })).toBeInTheDocument();
      });
      expect(onQuizFinish).toHaveBeenCalledTimes(1);
      expect(screen.getByText("Attempted").previousElementSibling).toHaveTextContent("0");
    } finally {
      view.unmount();
      contextSpy.mockRestore();
      raf.restore();
    }
  }, 15_000);

  it("returns directly to Quiz Mode setup when leaving an active game without showing the full-screen selector", async () => {
    const raf = installAnimationFrameQueue();
    const contextSpy = vi.spyOn(HTMLCanvasElement.prototype, "getContext")
      .mockReturnValue({ setTransform: vi.fn() } as unknown as CanvasRenderingContext2D);
    const view = render(<PracticePage />);

    try {
      await startSelectedGame(/Car Racing/i);
      expect(screen.getByLabelText("Question 1 / 10")).toBeInTheDocument();

      fireEvent.click(screen.getByRole("button", { name: "Choose another game" }));
      expect(screen.getByRole("dialog", { name: "Exit race confirmation" })).toBeInTheDocument();
      fireEvent.click(screen.getByRole("button", { name: "Exit to game selection" }));

      expect(screen.queryByTestId("mcq-game-selector")).not.toBeInTheDocument();
      expect(screen.queryByText("Choose your game")).not.toBeInTheDocument();
      expect(view.container.querySelector(".quiz-screen--setup")).toBeInTheDocument();
      expect(view.container.querySelectorAll(".mcq-game-fullscreen, .mcq-jump-fullscreen")).toHaveLength(0);
    } finally {
      view.unmount();
      contextSpy.mockRestore();
      raf.restore();
    }
  });
});
