import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import PracticePage from "@/pages/PracticePage";

const rendererMocks = vi.hoisted(() => ({
  createMCQ3DScene: vi.fn(),
}));

vi.mock("@/lib/mcq3dRenderer", () => ({
  createMCQ3DScene: rendererMocks.createMCQ3DScene,
}));
vi.mock("@/components/MCQSliceNinja", () => ({ default: () => <section data-testid="mcq-slice-fullscreen" aria-label="Math Slice Ninja">Math Slice Ninja</section> }));

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

beforeEach(() => {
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
  const correctLabel = container.querySelector(".car-hud-chip--correct")?.getAttribute("aria-label") ?? "0";
  const wrongLabel = container.querySelector(".car-hud-chip--wrong")?.getAttribute("aria-label") ?? "0";
  return (Number.parseInt(correctLabel, 10) || 0) + (Number.parseInt(wrongLabel, 10) || 0);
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
      fireEvent.click(screen.getByTestId("car-game-play"));
      expect(screen.getByLabelText("Question 1 / 10")).toBeInTheDocument();
      expect(screen.getAllByTestId(/^car-option-\d$/)).toHaveLength(4);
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

  it("does not submit on tapping an oncoming car, and submits one answer on real car collision", async () => {
    const raf = installAnimationFrameQueue();
    vi.spyOn(performance, "now").mockImplementation(() => raf.now());
    const view = render(<PracticePage />);

    try {
      enablePerQuestionTimer(5);
      await startSelectedGame(/Car Racing/i);
      fireEvent.click(screen.getByTestId("car-game-play"));
      expect(screen.getByLabelText("Question 1 / 10")).toBeInTheDocument();

      const cars = screen.getAllByTestId(/^car-option-\d$/);
      expect(cars).toHaveLength(4);
      fireEvent.click(cars[1]);
      fireEvent.click(cars[0]);
      expect(getProcessedAnswers(view.container)).toBe(0);

      raf.advanceBy(4_500, 100);
      await waitFor(() => {
        expect(screen.getByLabelText("Question 2 / 10")).toBeInTheDocument();
      }, { timeout: 3000 });

      expect(getProcessedAnswers(view.container)).toBe(1);
    } finally {
      view.unmount();
      raf.restore();
    }
  });

  it("completes a finite Car Game run via oncoming car collisions and shows all result actions", async () => {
    const raf = installAnimationFrameQueue();
    vi.spyOn(performance, "now").mockImplementation(() => raf.now());
    const onQuizFinish = vi.fn();
    const view = render(<PracticePage onQuizFinish={onQuizFinish} />);

    try {
      enablePerQuestionTimer(5);
      await startSelectedGame(/Car Racing/i);
      fireEvent.click(screen.getByTestId("car-game-play"));

      for (let question = 1; question <= 10; question += 1) {
        await waitFor(() => {
          expect(screen.getByTestId("mcq-game-fullscreen")).toHaveAttribute("data-phase", "RUNNING");
        }, { timeout: 3000 });
        const cars = await screen.findAllByTestId(/^car-option-\d$/);
        expect(cars).toHaveLength(4);
        raf.advanceBy(4_500, 100);

        if (question < 10) {
          await waitFor(() => {
            expect(screen.getByLabelText("Question " + (question + 1) + " / 10")).toBeInTheDocument();
          }, { timeout: 3000 });
        } else {
          await waitFor(() => {
            expect(screen.getByTestId("car-game-results-grid")).toBeInTheDocument();
          }, { timeout: 3000 });
        }
      }

      expect(onQuizFinish).toHaveBeenCalledTimes(1);
      expect(screen.getByRole("button", { name: "Play Again" })).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Back to MCQ Games" })).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Back to Quiz Mode" })).toBeInTheDocument();
    } finally {
      view.unmount();
      raf.restore();
    }
  }, 25_000);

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

  it("automatically submits once after the final car collision is recorded", async () => {
    const raf = installAnimationFrameQueue();
    vi.spyOn(performance, "now").mockImplementation(() => raf.now());
    const onQuizFinish = vi.fn();
    const view = render(<PracticePage onQuizFinish={onQuizFinish} />);

    try {
      disablePerQuestionTimer();
      await startSelectedGame(/Car Racing/i);
      fireEvent.click(screen.getByTestId("car-game-play"));

      for (let question = 1; question <= 10; question += 1) {
        await waitFor(() => {
          expect(screen.getByTestId("mcq-game-fullscreen")).toHaveAttribute("data-phase", "RUNNING");
        }, { timeout: 3000 });
        await screen.findAllByTestId(/^car-option-\d$/);
        const before = getProcessedAnswers(view.container);
        raf.advanceBy(8_500, 100);

        if (question < 10) {
          await waitFor(() => {
            expect(screen.getByLabelText("Question " + (question + 1) + " / 10")).toBeInTheDocument();
          }, { timeout: 3000 });
          expect(getProcessedAnswers(view.container)).toBe(before + 1);
        } else {
          await waitFor(() => {
            expect(screen.getByRole("button", { name: "Play Again" })).toBeInTheDocument();
          }, { timeout: 3000 });
          expect(view.container.querySelector(".quiz-screen--results")).toBeInTheDocument();
          expect(onQuizFinish).toHaveBeenCalledTimes(1);
        }
      }

      expect(onQuizFinish).toHaveBeenCalledTimes(1);
      expect(screen.getByRole("button", { name: "Back to MCQ Games" })).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Back to Quiz Mode" })).toBeInTheDocument();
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

  it("switches games during an active quiz without starting a second quiz session", async () => {
    const raf = installAnimationFrameQueue();
    const contextSpy = vi.spyOn(HTMLCanvasElement.prototype, "getContext")
      .mockReturnValue({ setTransform: vi.fn() } as unknown as CanvasRenderingContext2D);
    const view = render(<PracticePage />);

    try {
      await startSelectedGame(/Car Racing/i);
      fireEvent.click(screen.getByTestId("car-game-play"));
      expect(screen.getByLabelText("Question 1 / 10")).toBeInTheDocument();

      fireEvent.click(screen.getByRole("button", { name: "Back to MCQ Games" }));
      expect(screen.getByRole("dialog", { name: "Leave this race?" })).toBeInTheDocument();
      fireEvent.click(screen.getByRole("button", { name: "Exit to MCQ Games" }));
      expect(screen.getByTestId("mcq-game-selector")).toBeInTheDocument();
      expect(view.container.querySelectorAll(".car-game-shell, .mcq-jump-fullscreen")).toHaveLength(0);

      fireEvent.click(screen.getByRole("button", { name: /Jump Adventure/i }));
      await screen.findByTestId("mcq-jump-fullscreen");
      expect(screen.queryByTestId("mcq-game-selector")).not.toBeInTheDocument();
      expect(screen.getByTestId("mcq-jump-fullscreen")).toBeInTheDocument();
      expect(screen.getByLabelText("Question 1 / 10")).toBeInTheDocument();
      expect(view.container.querySelector(".mcq-jump-score--correct span")).toHaveTextContent("0");

      fireEvent.click(screen.getByRole("button", { name: "Choose another game" }));
      fireEvent.click(screen.getByRole("button", { name: /Car Racing/i }));
      await screen.findByTestId("mcq-game-fullscreen");
      expect(screen.queryByTestId("mcq-game-selector")).not.toBeInTheDocument();
      expect(screen.getByTestId("mcq-game-fullscreen")).toBeInTheDocument();
      expect(screen.getByLabelText("Question 1 / 10")).toBeInTheDocument();
    } finally {
      view.unmount();
      contextSpy.mockRestore();
      raf.restore();
    }
  });
});
