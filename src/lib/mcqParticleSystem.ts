export type MCQParticleKind = "ember" | "spark" | "smoke" | "confetti" | "ring" | "streak";

interface Particle {
  active: boolean;
  kind: MCQParticleKind;
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  grow: number;
  life: number;
  maxLife: number;
  color: string;
  alpha: number;
  rotation: number;
  spin: number;
}

const MAX_PARTICLES = 128;
const MAX_SKID_MARKS = 36;

interface SkidMark {
  active: boolean;
  x: number;
  y: number;
  width: number;
  vy: number;
  life: number;
  maxLife: number;
  alpha: number;
}

/**
 * Fixed-pool zero-allocation Canvas2D particle FX system for Android WebView.
 * Renders nitro exhaust embers, drift tire smoke/sparks/skid marks, coin shatter
 * bursts, dual expanding shockwave rings, and radial speed streaks.
 */
export class MCQParticleSystem {
  private readonly pool: Particle[];
  private readonly skids: SkidMark[];
  private cursor = 0;
  private skidCursor = 0;
  private emberAccum = 0;
  private driftAccum = 0;
  private skidAccum = 0;
  private streakAccum = 0;

  constructor(maxParticles = MAX_PARTICLES) {
    this.pool = Array.from({ length: maxParticles }, () => ({
      active: false,
      kind: "spark",
      x: 0,
      y: 0,
      vx: 0,
      vy: 0,
      size: 2,
      grow: 0,
      life: 0,
      maxLife: 1,
      color: "#38dbff",
      alpha: 1,
      rotation: 0,
      spin: 0,
    }));
    this.skids = Array.from({ length: MAX_SKID_MARKS }, () => ({
      active: false,
      x: 0,
      y: 0,
      width: 6,
      vy: 240,
      life: 0,
      maxLife: 0.45,
      alpha: 0.4,
    }));
  }

  private allocate(): Particle {
    for (let i = 0; i < this.pool.length; i += 1) {
      const idx = (this.cursor + i) % this.pool.length;
      const p = this.pool[idx]!;
      if (!p.active) {
        this.cursor = (idx + 1) % this.pool.length;
        p.active = true;
        return p;
      }
    }
    const recycled = this.pool[this.cursor]!;
    this.cursor = (this.cursor + 1) % this.pool.length;
    recycled.active = true;
    return recycled;
  }

  activeCount(): number {
    let count = 0;
    for (let i = 0; i < this.pool.length; i += 1) {
      if (this.pool[i]!.active) count += 1;
    }
    return count;
  }

  clear(): void {
    for (let i = 0; i < this.pool.length; i += 1) {
      this.pool[i]!.active = false;
    }
    for (let i = 0; i < this.skids.length; i += 1) {
      this.skids[i]!.active = false;
    }
    this.emberAccum = 0;
    this.driftAccum = 0;
    this.skidAccum = 0;
    this.streakAccum = 0;
  }

  /** Leaves twin fading dark rubber tire tracks behind the rear tires during hard drifts. */
  spawnSkidMarks(
    carX: number,
    carY: number,
    carWidth: number,
    speedMultiplier: number,
    driftIntensity: number,
    deltaMs: number,
  ): void {
    if (driftIntensity < 0.28) {
      this.skidAccum = 0;
      return;
    }
    const rate = 22 + driftIntensity * 32;
    this.skidAccum += (deltaMs / 1000) * rate;
    const tireOffset = carWidth * 0.34;
    const tireY = carY - carWidth * 0.02;
    const scrollVy = 180 + Math.max(1, speedMultiplier) * 145;
    while (this.skidAccum >= 1) {
      this.skidAccum -= 1;
      for (const side of [-1, 1]) {
        const s = this.skids[this.skidCursor]!;
        this.skidCursor = (this.skidCursor + 1) % this.skids.length;
        s.active = true;
        s.x = carX + side * tireOffset;
        s.y = tireY;
        s.width = Math.max(4, carWidth * 0.055);
        s.vy = scrollVy;
        s.life = 0;
        s.maxLife = 0.42 + driftIntensity * 0.22;
        s.alpha = Math.min(0.46, 0.22 + driftIntensity * 0.26);
      }
    }
  }

  spawnNitroEmbers(
    carX: number,
    carY: number,
    carWidth: number,
    intensity: number,
    deltaMs: number,
    feedback: "correct" | "wrong" | null,
  ): void {
    const rate = 24 + intensity * 48;
    this.emberAccum += (deltaMs / 1000) * rate;
    const exhaustOffset = carWidth * 0.21;
    const exhaustY = carY - carWidth * 0.08;
    while (this.emberAccum >= 1) {
      this.emberAccum -= 1;
      for (const side of [-1, 1]) {
        const p = this.allocate();
        p.kind = "ember";
        p.x = carX + side * exhaustOffset + (Math.random() - 0.5) * 6;
        p.y = exhaustY;
        p.vx = side * (8 + Math.random() * 14) + (Math.random() - 0.5) * 20;
        p.vy = 140 + intensity * 210 + Math.random() * 80;
        p.size = 3.4 + intensity * 3.8 + Math.random() * 1.8;
        p.grow = -3.6;
        p.life = 0;
        p.maxLife = 0.20 + Math.random() * 0.14;
        p.alpha = 0.85 + intensity * 0.15;
        p.rotation = 0;
        p.spin = 0;
        if (feedback === "correct") {
          p.color = Math.random() > 0.35 ? "#6ee7b7" : "#ffe566";
        } else if (feedback === "wrong") {
          p.color = Math.random() > 0.4 ? "#fb7185" : "#fca5a5";
        } else {
          p.color = intensity > 0.55
            ? (Math.random() > 0.45 ? "#e0faff" : "#38dbff")
            : "#60c5ff";
        }
      }
    }
  }

  spawnDriftFX(
    carX: number,
    carY: number,
    carWidth: number,
    lateralVel: number,
    driftIntensity: number,
    deltaMs: number,
  ): void {
    if (driftIntensity < 0.18) {
      this.driftAccum = 0;
      return;
    }
    this.driftAccum += (deltaMs / 1000) * (16 + driftIntensity * 34);
    const tireOffset = carWidth * 0.34;
    const tireY = carY - carWidth * 0.03;
    const pushDir = lateralVel >= 0 ? -1 : 1;
    while (this.driftAccum >= 1) {
      this.driftAccum -= 1;
      for (const side of [-1, 1]) {
        const smoke = this.allocate();
        smoke.kind = "smoke";
        smoke.x = carX + side * tireOffset + (Math.random() - 0.5) * 8;
        smoke.y = tireY;
        smoke.vx = pushDir * (28 + Math.random() * 44);
        smoke.vy = 45 + Math.random() * 45;
        smoke.size = 6 + driftIntensity * 6;
        smoke.grow = 24 + driftIntensity * 18;
        smoke.life = 0;
        smoke.maxLife = 0.28 + Math.random() * 0.16;
        smoke.color = "#cbd5e1";
        smoke.alpha = 0.22 + driftIntensity * 0.22;
        smoke.rotation = 0;
        smoke.spin = 0;

        if (driftIntensity > 0.45 && Math.random() > 0.35) {
          const spark = this.allocate();
          spark.kind = "spark";
          spark.x = carX + side * tireOffset;
          spark.y = tireY;
          spark.vx = pushDir * (65 + Math.random() * 120);
          spark.vy = -18 + Math.random() * 90;
          spark.size = 2.1 + Math.random() * 1.4;
          spark.grow = -2.2;
          spark.life = 0;
          spark.maxLife = 0.18 + Math.random() * 0.12;
          spark.color = Math.random() > 0.4 ? "#fde047" : "#fb923c";
          spark.alpha = 0.92;
          spark.rotation = 0;
          spark.spin = 0;
        }
      }
    }
  }

  spawnCoinBurst(x: number, y: number, kind: "correct" | "wrong", streak = 0): void {
    // Primary fast shockwave ring + delayed inner echo ring for unmistakable arcade smash juice.
    const ring = this.allocate();
    ring.kind = "ring";
    ring.x = x;
    ring.y = y;
    ring.vx = 0;
    ring.vy = 0;
    ring.size = 34;
    ring.grow = kind === "correct" ? 310 : 215;
    ring.life = 0;
    ring.maxLife = 0.50;
    ring.color = kind === "correct" ? "#6ee7b7" : "#fb7185";
    ring.alpha = 1;
    ring.rotation = 0;
    ring.spin = 0;

    const echoRing = this.allocate();
    echoRing.kind = "ring";
    echoRing.x = x;
    echoRing.y = y;
    echoRing.vx = 0;
    echoRing.vy = 0;
    echoRing.size = 18;
    echoRing.grow = kind === "correct" ? 210 : 155;
    echoRing.life = 0;
    echoRing.maxLife = 0.36;
    echoRing.color = kind === "correct" ? "#ffe566" : "#fda4af";
    echoRing.alpha = 0.9;
    echoRing.rotation = 0;
    echoRing.spin = 0;

    const count = kind === "correct" ? (streak >= 3 ? 34 : 26) : 18;
    for (let i = 0; i < count; i += 1) {
      const angle = (i / count) * Math.PI * 2 + (Math.random() - 0.5) * 0.3;
      const speed = kind === "correct" ? (145 + Math.random() * 270) : (105 + Math.random() * 200);
      const p = this.allocate();
      p.kind = kind === "correct" && (streak >= 2 || i % 4 === 0) && i % 2 === 0 ? "confetti" : "spark";
      p.x = x;
      p.y = y;
      p.vx = Math.cos(angle) * speed;
      p.vy = Math.sin(angle) * speed - 62;
      p.size = p.kind === "confetti" ? 10.5 : 5.2 + Math.random() * 3.2;
      p.grow = p.kind === "confetti" ? -2.2 : -3.8;
      p.life = 0;
      p.maxLife = p.kind === "confetti" ? 0.68 + Math.random() * 0.20 : 0.46 + Math.random() * 0.22;
      p.alpha = 1;
      p.rotation = Math.random() * Math.PI * 2;
      p.spin = (Math.random() - 0.5) * 16;
      if (kind === "correct") {
        p.color = i % 3 === 0 ? "#ffe566" : i % 3 === 1 ? "#34d399" : "#e0faff";
      } else {
        p.color = i % 2 === 0 ? "#fb7185" : "#fca5a5";
      }
    }
  }

  spawnSpeedStreaks(
    viewW: number,
    viewH: number,
    vanishingX: number,
    horizonY: number,
    speedMultiplier: number,
    boosting: boolean,
    deltaMs: number,
  ): void {
    const intensity = Math.max(0, (speedMultiplier - 1.08) / 2.17);
    if (intensity <= 0.02 && !boosting) {
      this.streakAccum = 0;
      return;
    }
    const rate = 12 + intensity * 38 + (boosting ? 16 : 0);
    this.streakAccum += (deltaMs / 1000) * rate;
    while (this.streakAccum >= 1) {
      this.streakAccum -= 1;
      const side = Math.random() > 0.5 ? 1 : -1;
      const angle = side > 0
        ? (Math.random() * 0.72 - 0.25)
        : (Math.PI - (Math.random() * 0.72 - 0.25));
      const startRadius = 60 + Math.random() * (Math.min(viewW, viewH) * 0.28);
      const speed = 420 + intensity * 720;
      const p = this.allocate();
      p.kind = "streak";
      p.x = vanishingX + Math.cos(angle) * startRadius;
      p.y = horizonY + Math.sin(angle) * startRadius * 0.75 + 24;
      p.vx = Math.cos(angle) * speed;
      p.vy = Math.sin(angle) * speed;
      p.size = 18 + intensity * 34;
      p.grow = 64;
      p.life = 0;
      p.maxLife = 0.24 + Math.random() * 0.14;
      p.color = boosting ? "#bae6fd" : "#7dd3fc";
      p.alpha = 0.18 + intensity * 0.34;
      p.rotation = angle;
      p.spin = 0;
    }
  }

  /** Draws crisp soft contact shadows right under each visible coin (replaces flat WebGL yellow plates). */
  drawCoinShadows(
    ctx: CanvasRenderingContext2D,
    projections: ReadonlyArray<{ x: number; y: number; width: number; height: number; visible: boolean }>,
    selectedIndex: number | null,
    feedback: "correct" | "wrong" | null,
  ): void {
    for (let i = 0; i < projections.length; i += 1) {
      const proj = projections[i];
      if (!proj || !proj.visible) continue;
      const rx = Math.max(8, Math.min(proj.width, proj.height) * 0.36);
      const ry = Math.max(3, rx * 0.28);
      const shadowY = proj.y + Math.min(proj.width, proj.height) * 0.52;
      ctx.globalAlpha = selectedIndex === i && feedback ? 0.58 : 0.36;
      ctx.fillStyle = selectedIndex === i && feedback === "correct"
        ? "#10b981"
        : selectedIndex === i && feedback === "wrong"
          ? "#e11d48"
          : "#020617";
      ctx.beginPath();
      ctx.ellipse(proj.x, shadowY, rx, ry, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  /**
   * Renders active-lane lock-on reticle & metallic coin glint in one Canvas2D pass,
   * avoiding per-frame DOM mask & box-shadow compositor stalls on Android WebView.
   */
  drawTargetReticlesAndSheen(
    ctx: CanvasRenderingContext2D,
    projections: ReadonlyArray<{ x: number; y: number; width: number; height: number; visible: boolean }>,
    targetLane: number,
    phaseSec: number,
    feedback: "correct" | "wrong" | null,
    selectedIndex: number | null,
    reducedMotion: boolean,
  ): void {
    for (let i = 0; i < projections.length; i += 1) {
      const proj = projections[i];
      if (!proj || !proj.visible) continue;
      const radius = Math.min(proj.width, proj.height) * 0.5;
      if (radius < 10) continue;

      if (!reducedMotion && selectedIndex === null && feedback === null) {
        const sweep = ((phaseSec * 0.85 + i * 0.23) % 2.2) - 0.6;
        if (sweep > 0 && sweep < 1) {
          const offset = (sweep - 0.5) * radius * 1.15;
          ctx.save();
          ctx.globalAlpha = Math.sin(sweep * Math.PI) * 0.34;
          ctx.strokeStyle = "#fffde7";
          ctx.lineWidth = Math.max(1.5, radius * 0.12);
          ctx.beginPath();
          ctx.arc(proj.x, proj.y, radius * 0.72, -1.1 + offset * 0.02, -0.25 + offset * 0.02);
          ctx.stroke();
          ctx.restore();
        }
      }

      if (i === targetLane && selectedIndex === null && feedback === null) {
        const pulse = reducedMotion ? 1 : 1 + Math.sin(phaseSec * 7.5) * 0.055;
        const lockR = radius * 1.14 * pulse;
        const spin = reducedMotion ? 0 : phaseSec * 1.9;
        ctx.save();
        ctx.translate(proj.x, proj.y);
        ctx.rotate(spin);
        ctx.globalAlpha = 0.88;
        ctx.strokeStyle = "#38dbff";
        ctx.lineWidth = Math.max(2, radius * 0.09);
        for (let q = 0; q < 4; q += 1) {
          const a0 = q * (Math.PI * 0.5) + 0.18;
          ctx.beginPath();
          ctx.arc(0, 0, lockR, a0, a0 + 0.42);
          ctx.stroke();
        }
        ctx.restore();
      }
    }
  }

  stepAndDraw(
    ctx: CanvasRenderingContext2D,
    width: number,
    height: number,
    deltaMs: number,
    reducedMotion: boolean,
  ): void {
    ctx.clearRect(0, 0, width, height);
    if (reducedMotion) {
      this.clear();
      return;
    }
    const dt = Math.min(0.08, Math.max(0, deltaMs / 1000));
    // Draw fading tire skid marks underneath bursts/smoke for realistic drift traction feedback.
    ctx.fillStyle = "#020617";
    for (let i = 0; i < this.skids.length; i += 1) {
      const s = this.skids[i]!;
      if (!s.active) continue;
      s.life += dt;
      if (s.life >= s.maxLife) {
        s.active = false;
        continue;
      }
      s.y += s.vy * dt;
      ctx.globalAlpha = Math.max(0, (1 - s.life / s.maxLife) * s.alpha);
      ctx.fillRect(s.x - s.width * 0.5, s.y, s.width, Math.max(12, s.vy * 0.065));
    }
    for (let i = 0; i < this.pool.length; i += 1) {
      const p = this.pool[i]!;
      if (!p.active) continue;
      p.life += dt;
      if (p.life >= p.maxLife) {
        p.active = false;
        continue;
      }
      const progress = p.life / p.maxLife;
      const fade = (1 - progress) * p.alpha;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.size = Math.max(0.5, p.size + p.grow * dt);
      if (p.kind === "spark" || p.kind === "confetti") {
        p.vy += 260 * dt;
        p.rotation += p.spin * dt;
      }

      ctx.globalAlpha = Math.max(0, Math.min(1, fade));
      if (p.kind === "ring") {
        ctx.strokeStyle = p.color;
        ctx.lineWidth = Math.max(1.5, 6 * (1 - progress));
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
        ctx.stroke();
      } else if (p.kind === "streak") {
        ctx.strokeStyle = p.color;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(p.x + Math.cos(p.rotation) * p.size, p.y + Math.sin(p.rotation) * p.size);
        ctx.stroke();
      } else if (p.kind === "confetti") {
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rotation);
        ctx.fillStyle = p.color;
        ctx.fillRect(-p.size * 0.65, -p.size * 0.35, p.size * 1.3, p.size * 0.7);
        ctx.restore();
      } else if (p.kind === "ember") {
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.ellipse(p.x, p.y, p.size * 0.62, p.size * 1.85, 0, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.globalAlpha = 1;
  }
}
