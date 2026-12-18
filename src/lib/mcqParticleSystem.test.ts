import { describe, expect, it, vi } from "vitest";
import { MCQParticleSystem } from "@/lib/mcqParticleSystem";

function createMockCtx() {
  return {
    clearRect: vi.fn(),
    beginPath: vi.fn(),
    arc: vi.fn(),
    ellipse: vi.fn(),
    stroke: vi.fn(),
    fill: vi.fn(),
    moveTo: vi.fn(),
    lineTo: vi.fn(),
    save: vi.fn(),
    restore: vi.fn(),
    translate: vi.fn(),
    rotate: vi.fn(),
    fillRect: vi.fn(),
    globalAlpha: 1,
    strokeStyle: "",
    fillStyle: "",
    lineWidth: 1,
  } as unknown as CanvasRenderingContext2D;
}

describe("MCQParticleSystem", () => {
  it("spawns pooled burst particles and never exceeds the fixed pool capacity", () => {
    const fx = new MCQParticleSystem(24);
    fx.spawnCoinBurst(200, 300, "correct", 4);
    fx.spawnCoinBurst(100, 200, "wrong", 0);
    expect(fx.activeCount()).toBe(24);

    const ctx = createMockCtx();
    fx.stepAndDraw(ctx, 400, 800, 16, false);
    expect(ctx.clearRect).toHaveBeenCalledWith(0, 0, 400, 800);
    expect(ctx.stroke).toHaveBeenCalled();

    // Advance past max particle lifetime so every slot clears back to idle.
    for (let i = 0; i < 20; i += 1) fx.stepAndDraw(ctx, 400, 800, 60, false);
    expect(fx.activeCount()).toBe(0);
  });

  it("clears all particles immediately when reduced motion is enabled", () => {
    const fx = new MCQParticleSystem(32);
    fx.spawnNitroEmbers(200, 600, 160, 0.9, 100, null);
    fx.spawnDriftFX(200, 600, 160, 4.2, 0.8, 100);
    expect(fx.activeCount()).toBeGreaterThan(0);

    const ctx = createMockCtx();
    fx.stepAndDraw(ctx, 400, 800, 16, true);
    expect(fx.activeCount()).toBe(0);
  });

  it("draws soft grounded contact shadows beneath visible coins", () => {
    const fx = new MCQParticleSystem(16);
    const ctx = createMockCtx();
    fx.drawCoinShadows(
      ctx,
      [
        { x: 100, y: 300, width: 64, height: 64, visible: true },
        { x: 200, y: 300, width: 64, height: 64, visible: false },
      ],
      0,
      "correct",
    );
    expect(ctx.ellipse).toHaveBeenCalledTimes(1);
    expect(ctx.fill).toHaveBeenCalledTimes(1);
  });

  it("draws pooled rear-tire skid marks during hard drifts and clears them on reduced motion", () => {
    const fx = new MCQParticleSystem(16);
    const ctx = createMockCtx();
    fx.spawnSkidMarks(200, 600, 160, 2.2, 0.1, 100);
    fx.stepAndDraw(ctx, 400, 800, 16, false);
    expect(ctx.fillRect).not.toHaveBeenCalled();

    fx.spawnSkidMarks(200, 600, 160, 2.2, 0.85, 100);
    fx.stepAndDraw(ctx, 400, 800, 16, false);
    expect(ctx.fillRect).toHaveBeenCalled();

    const reducedCtx = createMockCtx();
    fx.stepAndDraw(reducedCtx, 400, 800, 16, true);
    expect(reducedCtx.fillRect).not.toHaveBeenCalled();
  });

  it("draws coin lock-on reticles and metallic sheen in a single Canvas2D pass", () => {
    const fx = new MCQParticleSystem(16);
    const ctx = createMockCtx();
    fx.drawTargetReticlesAndSheen(
      ctx,
      [
        { x: 100, y: 300, width: 64, height: 64, visible: true },
        { x: 200, y: 300, width: 64, height: 64, visible: true },
      ],
      1,
      0.8,
      null,
      null,
      false,
    );
    expect(ctx.arc).toHaveBeenCalled();
    expect(ctx.stroke).toHaveBeenCalled();
  });
});
