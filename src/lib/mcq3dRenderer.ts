import {
  MCQ_GAME_CAR_CENTER_Z,
  MCQ_GAME_COIN_ROW_START_Z,
  MCQ_GAME_GATE_START_Z,
  MCQ_GAME_LANE_X,
  MCQ_GAME_MAX_SPEED_MULTIPLIER,
} from "@/lib/mcqGamePhysics";

type Point3 = readonly [number, number, number];
type Color = readonly [number, number, number];

export interface MCQGateProjection {
  x: number;
  y: number;
  width: number;
  height: number;
  fontSize: number;
  visible: boolean;
}

export interface MCQ3DRenderFrame {
  carX: number;
  /** Visual steering yaw applied to the car mesh while it changes lanes. */
  steerAngle: number;
  scrollOffset: number;
  /** Legacy row clock retained for diagnostics and compatibility with test renderers. */
  gateZ: number;
  /** Per-lane world-space depth. Missing entries fall back to gateZ. */
  gateZs?: readonly number[];
  /** False once a gate has passed the contact plane without a collision. */
  gateActive?: readonly boolean[];
  /** Active gameplay time; this clock stops while the race is paused. */
  activeElapsedMs: number;
  /** Current speed multiplier (1 = cruising, 3.25 = maximum boost). */
  speedMultiplier?: number;
  /** True while the player is holding the Speed/Nitro control. */
  boosting?: boolean;
  /** Currently selected/committed lane, used for gate feedback emphasis. */
  selectedLane?: number | null;
  /** Latest Quiz Engine feedback for the selected gate. */
  feedback?: "correct" | "wrong" | null;
  /** Suppresses camera bob, speed FOV kick and body roll for reduced-motion users. */
  reducedMotion?: boolean;
}

export interface MCQ3DScene {
  render(frame: MCQ3DRenderFrame): MCQGateProjection[];
  dispose(): void;
}

interface Mesh {
  buffer: WebGLBuffer;
  vertexCount: number;
}

const NORMAL_TINT: Color = [1, 1, 1];
const CAR_UNDERGLOW_TINT: Color = [0.22, 0.86, 1.0];
const CAR_CORRECT_UNDERGLOW_TINT: Color = [0.24, 1.0, 0.58];
const CAR_WRONG_UNDERGLOW_TINT: Color = [1.0, 0.24, 0.34];
const NITRO_FLAME_TINT: Color = [0.46, 0.92, 1.0];
const COIN_IDLE_TINT: Color = [1.0, 0.98, 0.90];
const SELECTED_TINT: Color = [1.18, 1.16, 0.92];
const SELECTED_CORRECT_TINT: Color = [0.68, 1.38, 0.88];
const SELECTED_WRONG_TINT: Color = [1.38, 0.58, 0.68];
const FLOATS_PER_VERTEX = 9;
const BYTES_PER_VERTEX = FLOATS_PER_VERTEX * Float32Array.BYTES_PER_ELEMENT;
const MAX_RENDER_PIXEL_RATIO = 1.5;
const MIN_ADAPTIVE_RENDER_SCALE = 0.72;
const CAMERA_BASE_EYE: Point3 = [0, 3.45, 7.2];
const CAMERA_BASE_TARGET: Point3 = [0, 0.92, -4.85];
const COIN_CENTER_Y = 0.92;
const COIN_RADIUS = 0.62;

/**
 * Keep a stable 90-degree horizontal field of view across portrait, tablet,
 * and landscape layouts. The car extends toward the camera, so sizing from a
 * fixed vertical FOV can clip its rear corners in wide-but-not-ultrawide views.
 */
const MIN_VERTICAL_FOV_DEGREES = 60;

interface MCQ3DEnvironmentTheme {
  sky: Color; skyMid: Color; skyHorizon: Color;
  ground: Color; road: Color; rail: Color; railGlow: Color; roadGlow: Color;
  tunnelGlow: Color; curbPrimary: Color; curbSecondary: Color;
  mountainFar: Color; mountainNear: Color; celestial: Color; stars: Color; laneDash: Color;
  treeTrunk: Color; treeLow: Color; treeMid: Color; treeTop: Color;
  fog: Color; city: Color; cityGlow: Color;
}

const MCQ_3D_ENVIRONMENT_THEMES: readonly MCQ3DEnvironmentTheme[] = [
  {
    // Neon Nitro Highway — vibrant cobalt sky, electric blue rails, purple tunnel & yellow-black curbs.
    sky: [0.055, 0.165, 0.420], skyMid: [0.110, 0.340, 0.690], skyHorizon: [0.340, 0.640, 0.940],
    ground: [0.045, 0.195, 0.125], road: [0.095, 0.120, 0.175],
    rail: [0.13, 0.22, 0.38], railGlow: [0.18, 0.78, 1.0], roadGlow: [0.20, 0.74, 1.0],
    tunnelGlow: [0.62, 0.36, 1.0], curbPrimary: [1.0, 0.80, 0.08], curbSecondary: [0.07, 0.09, 0.14],
    mountainFar: [0.140, 0.270, 0.520], mountainNear: [0.105, 0.215, 0.415],
    celestial: [0.95, 0.97, 1.0], stars: [0.80, 0.92, 1.0], laneDash: [0.93, 0.96, 1.0],
    treeTrunk: [0.26, 0.17, 0.11], treeLow: [0.050, 0.34, 0.17],
    treeMid: [0.070, 0.46, 0.21], treeTop: [0.120, 0.58, 0.27],
    fog: [0.165, 0.335, 0.600], city: [0.105, 0.185, 0.355], cityGlow: [0.36, 0.82, 1.0],
  },
  {
    // Neon sunset drive.
    sky: [0.155, 0.038, 0.085], skyMid: [0.360, 0.110, 0.165], skyHorizon: [0.760, 0.320, 0.220],
    ground: [0.20, 0.070, 0.070], road: [0.105, 0.068, 0.105],
    rail: [0.38, 0.15, 0.16], railGlow: [1.0, 0.50, 0.20], roadGlow: [1.0, 0.40, 0.22],
    tunnelGlow: [1.0, 0.34, 0.58], curbPrimary: [1.0, 0.72, 0.16], curbSecondary: [0.14, 0.07, 0.11],
    mountainFar: [0.28, 0.070, 0.13], mountainNear: [0.44, 0.115, 0.15],
    celestial: [1.0, 0.76, 0.36], stars: [1.0, 0.72, 0.48], laneDash: [0.96, 0.84, 0.72],
    treeTrunk: [0.34, 0.16, 0.09], treeLow: [0.36, 0.17, 0.10],
    treeMid: [0.52, 0.23, 0.10], treeTop: [0.68, 0.32, 0.12],
    fog: [0.32, 0.090, 0.150], city: [0.20, 0.060, 0.125], cityGlow: [1.0, 0.48, 0.26],
  },
  {
    // Arctic ice circuit.
    sky: [0.030, 0.115, 0.265], skyMid: [0.080, 0.280, 0.520], skyHorizon: [0.380, 0.740, 0.960],
    ground: [0.030, 0.175, 0.255], road: [0.055, 0.115, 0.195],
    rail: [0.14, 0.30, 0.43], railGlow: [0.34, 0.88, 1.0], roadGlow: [0.30, 0.94, 1.0],
    tunnelGlow: [0.42, 0.82, 1.0], curbPrimary: [0.85, 0.96, 1.0], curbSecondary: [0.07, 0.18, 0.30],
    mountainFar: [0.072, 0.205, 0.365], mountainNear: [0.115, 0.33, 0.49],
    celestial: [0.86, 0.96, 1.0], stars: [0.65, 0.89, 1.0], laneDash: [0.88, 0.95, 1.0],
    treeTrunk: [0.18, 0.27, 0.34], treeLow: [0.10, 0.35, 0.47],
    treeMid: [0.17, 0.52, 0.64], treeTop: [0.28, 0.69, 0.80],
    fog: [0.075, 0.220, 0.380], city: [0.040, 0.130, 0.245], cityGlow: [0.38, 0.90, 1.0],
  },
  {
    // Emerald forest circuit.
    sky: [0.015, 0.085, 0.090], skyMid: [0.045, 0.220, 0.190], skyHorizon: [0.220, 0.620, 0.460],
    ground: [0.020, 0.145, 0.085], road: [0.045, 0.088, 0.070],
    rail: [0.10, 0.24, 0.16], railGlow: [0.20, 0.82, 0.42], roadGlow: [0.20, 0.98, 0.52],
    tunnelGlow: [0.20, 0.88, 0.72], curbPrimary: [0.98, 0.84, 0.20], curbSecondary: [0.04, 0.13, 0.09],
    mountainFar: [0.018, 0.115, 0.078], mountainNear: [0.028, 0.205, 0.120],
    celestial: [0.64, 1.0, 0.74], stars: [0.36, 0.92, 0.62], laneDash: [0.76, 0.94, 0.82],
    treeTrunk: [0.22, 0.16, 0.09], treeLow: [0.020, 0.27, 0.13],
    treeMid: [0.025, 0.41, 0.17], treeTop: [0.045, 0.57, 0.24],
    fog: [0.042, 0.165, 0.135], city: [0.020, 0.105, 0.090], cityGlow: [0.24, 0.95, 0.55],
  },
  {
    // Violet cosmic highway.
    sky: [0.050, 0.016, 0.125], skyMid: [0.170, 0.055, 0.340], skyHorizon: [0.440, 0.200, 0.700],
    ground: [0.13, 0.032, 0.17], road: [0.070, 0.055, 0.125],
    rail: [0.21, 0.11, 0.33], railGlow: [0.72, 0.39, 0.98], roadGlow: [0.84, 0.38, 1.0],
    tunnelGlow: [0.42, 0.78, 1.0], curbPrimary: [1.0, 0.78, 0.20], curbSecondary: [0.12, 0.06, 0.20],
    mountainFar: [0.115, 0.032, 0.24], mountainNear: [0.21, 0.055, 0.37],
    celestial: [0.95, 0.80, 1.0], stars: [0.77, 0.57, 1.0], laneDash: [0.88, 0.82, 0.99],
    treeTrunk: [0.20, 0.12, 0.27], treeLow: [0.18, 0.075, 0.31],
    treeMid: [0.30, 0.11, 0.46], treeTop: [0.47, 0.19, 0.64],
    fog: [0.145, 0.065, 0.295], city: [0.080, 0.030, 0.175], cityGlow: [0.78, 0.42, 1.0],
  },
] as const satisfies readonly MCQ3DEnvironmentTheme[];

export const MCQ_3D_ENVIRONMENT_CHANGE_MIN_MS = 18_000;
export const MCQ_3D_ENVIRONMENT_CHANGE_MAX_MS = 32_000;
export const MCQ_3D_ENVIRONMENT_THEME_COUNT = MCQ_3D_ENVIRONMENT_THEMES.length;

function normalizeRandomValue(value: number): number {
  return Number.isFinite(value) ? Math.min(0.999999, Math.max(0, value)) : 0.5;
}

/** Random environment changes are scheduled every 18–32 seconds of active play. */
export function getMCQ3DEnvironmentChangeDelay(randomValue = Math.random()): number {
  const range = MCQ_3D_ENVIRONMENT_CHANGE_MAX_MS - MCQ_3D_ENVIRONMENT_CHANGE_MIN_MS + 1;
  return MCQ_3D_ENVIRONMENT_CHANGE_MIN_MS + Math.floor(normalizeRandomValue(randomValue) * range);
}

/** Selects a valid theme other than the current one. */
export function getNextMCQ3DEnvironmentThemeIndex(currentThemeIndex: number, randomValue = Math.random()): number {
  const count = MCQ_3D_ENVIRONMENT_THEMES.length;
  const current = Number.isInteger(currentThemeIndex) ? ((currentThemeIndex % count) + count) % count : 0;
  return (current + 1 + Math.floor(normalizeRandomValue(randomValue) * (count - 1))) % count;
}

/** Adaptive internal-resolution factor kept bounded so motion stays responsive on weak GPUs. */
export function getMCQ3DRenderPixelRatio(
  devicePixelRatio: number,
  adaptiveRenderScale = 1,
): number {
  const safeDpr = Number.isFinite(devicePixelRatio) && devicePixelRatio > 0 ? devicePixelRatio : 1;
  const safeScale = Number.isFinite(adaptiveRenderScale)
    ? Math.min(1, Math.max(0.5, adaptiveRenderScale))
    : 1;
  return Math.min(MAX_RENDER_PIXEL_RATIO, Math.max(0.5, safeDpr * safeScale));
}

/** Small speed/boost FOV widening; zero for reduced-motion users. */
export function getMCQ3DSpeedFovKickDegrees(
  speedMultiplier: number,
  boosting: boolean,
  reducedMotion = false,
): number {
  if (reducedMotion) return 0;
  const safeSpeed = Number.isFinite(speedMultiplier)
    ? Math.min(MCQ_GAME_MAX_SPEED_MULTIPLIER, Math.max(1, speedMultiplier))
    : 1;
  const speedProgress = (safeSpeed - 1) / (MCQ_GAME_MAX_SPEED_MULTIPLIER - 1);
  return Math.min(7.5, speedProgress * 3.2 + (boosting ? 4.3 : 0));
}

export function getMCQ3DVerticalFovDegrees(aspectRatio: number, speedFovKickDegrees = 0): number {
  const safeAspectRatio = Number.isFinite(aspectRatio) && aspectRatio > 0
    ? aspectRatio
    : 1;
  const horizontalFovPreservingVertical = (2 * Math.atan(1 / safeAspectRatio) * 180) / Math.PI;
  const kick = Number.isFinite(speedFovKickDegrees)
    ? Math.min(8, Math.max(0, speedFovKickDegrees))
    : 0;

  // Preserve enough vertical field of view for the near-camera car geometry.
  // The horizontal-only formula narrows below 60° on ultra-wide viewports and
  // clips the tyres at the bottom even though horizontal framing still passes.
  return Math.max(MIN_VERTICAL_FOV_DEGREES, horizontalFovPreservingVertical) + kick;
}

function normalizeVector(x: number, y: number, z: number): Point3 {
  const length = Math.hypot(x, y, z) || 1;
  return [x / length, y / length, z / length];
}

class MeshBuilder {
  private readonly vertices: number[] = [];

  private pushVertex(point: Point3, normal: Point3, color: Color): void {
    this.vertices.push(
      point[0], point[1], point[2],
      normal[0], normal[1], normal[2],
      color[0], color[1], color[2],
    );
  }

  private triangle(a: Point3, b: Point3, c: Point3, normal: Point3, color: Color): void {
    this.pushVertex(a, normal, color);
    this.pushVertex(b, normal, color);
    this.pushVertex(c, normal, color);
  }

  private quad(a: Point3, b: Point3, c: Point3, d: Point3, normal: Point3, color: Color): void {
    this.triangle(a, b, c, normal, color);
    this.triangle(a, c, d, normal, color);
  }

  addBox(
    centerX: number,
    centerY: number,
    centerZ: number,
    width: number,
    height: number,
    depth: number,
    color: Color,
  ): void {
    const x0 = centerX - width / 2;
    const x1 = centerX + width / 2;
    const y0 = centerY - height / 2;
    const y1 = centerY + height / 2;
    const z0 = centerZ - depth / 2;
    const z1 = centerZ + depth / 2;

    this.quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], [0, 0, 1], color);
    this.quad([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], [0, 0, -1], color);
    this.quad([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [1, 0, 0], color);
    this.quad([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], [-1, 0, 0], color);
    this.quad([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], [0, 1, 0], color);
    this.quad([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], [0, -1, 0], color);
  }

  /** Low-poly tapered prism used for the coupe cabin and sculpted hood. */
  addTaperedBox(
    centerX: number,
    baseY: number,
    centerZ: number,
    bottomWidth: number,
    topWidth: number,
    height: number,
    depth: number,
    color: Color,
  ): void {
    const bw = bottomWidth / 2;
    const tw = topWidth / 2;
    const y0 = baseY;
    const y1 = baseY + height;
    const z0 = centerZ - depth / 2;
    const z1 = centerZ + depth / 2;
    const xL0 = centerX - bw;
    const xR0 = centerX + bw;
    const xL1 = centerX - tw;
    const xR1 = centerX + tw;

    const front = normalizeVector(0, (bw - tw) / Math.max(height, 0.01), 1);
    const back = normalizeVector(0, (bw - tw) / Math.max(height, 0.01), -1);
    const sideNormal = normalizeVector(height, bw - tw, 0);
    this.quad([xL0, y0, z1], [xR0, y0, z1], [xR1, y1, z1], [xL1, y1, z1], front, color);
    this.quad([xR0, y0, z0], [xL0, y0, z0], [xL1, y1, z0], [xR1, y1, z0], back, color);
    this.quad([xR0, y0, z1], [xR0, y0, z0], [xR1, y1, z0], [xR1, y1, z1], sideNormal, color);
    this.quad([xL0, y0, z0], [xL0, y0, z1], [xL1, y1, z1], [xL1, y1, z0], [-sideNormal[0], sideNormal[1], sideNormal[2]], color);
    this.quad([xL1, y1, z1], [xR1, y1, z1], [xR1, y1, z0], [xL1, y1, z0], [0, 1, 0], color);
    this.quad([xL0, y0, z0], [xR0, y0, z0], [xR0, y0, z1], [xL0, y0, z1], [0, -1, 0], color);
  }

  addCone(
    centerX: number,
    baseY: number,
    centerZ: number,
    radius: number,
    height: number,
    color: Color,
    segments = 9,
  ): void {
    const top: Point3 = [centerX, baseY + height, centerZ];
    const bottomCenter: Point3 = [centerX, baseY, centerZ];
    for (let index = 0; index < segments; index += 1) {
      const angleA = (index / segments) * Math.PI * 2;
      const angleB = ((index + 1) / segments) * Math.PI * 2;
      const a: Point3 = [
        centerX + Math.cos(angleA) * radius,
        baseY,
        centerZ + Math.sin(angleA) * radius,
      ];
      const b: Point3 = [
        centerX + Math.cos(angleB) * radius,
        baseY,
        centerZ + Math.sin(angleB) * radius,
      ];
      const mid = (angleA + angleB) / 2;
      const normal = normalizeVector(Math.cos(mid), radius / Math.max(height, 0.1), Math.sin(mid));
      this.triangle(a, b, top, normal, color);
      this.triangle(bottomCenter, b, a, [0, -1, 0], color);
    }
  }

  addCylinderX(
    centerX: number,
    centerY: number,
    centerZ: number,
    radius: number,
    width: number,
    color: Color,
    segments = 12,
  ): void {
    const x0 = centerX - width / 2;
    const x1 = centerX + width / 2;
    const center: Point3 = [centerX, centerY, centerZ];

    for (let index = 0; index < segments; index += 1) {
      const angleA = (index / segments) * Math.PI * 2;
      const angleB = ((index + 1) / segments) * Math.PI * 2;
      const aY = centerY + Math.cos(angleA) * radius;
      const aZ = centerZ + Math.sin(angleA) * radius;
      const bY = centerY + Math.cos(angleB) * radius;
      const bZ = centerZ + Math.sin(angleB) * radius;
      const a0: Point3 = [x0, aY, aZ];
      const a1: Point3 = [x1, aY, aZ];
      const b1: Point3 = [x1, bY, bZ];
      const b0: Point3 = [x0, bY, bZ];
      const middleAngle = (angleA + angleB) / 2;
      const normal = normalizeVector(0, Math.cos(middleAngle), Math.sin(middleAngle));
      this.triangle(a0, a1, b1, normal, color);
      this.triangle(a0, b1, b0, normal, color);
      this.triangle([x0, centerY, centerZ], b0, a0, [-1, 0, 0], color);
      this.triangle([x1, centerY, centerZ], a1, b1, [1, 0, 0], color);
    }
  }

  /** Disc/cylinder aligned facing the camera along the Z axis (for coins & halos). */
  addCylinderZ(
    centerX: number,
    centerY: number,
    centerZ: number,
    radius: number,
    depth: number,
    rimColor: Color,
    faceColor: Color,
    segments = 24,
  ): void {
    const z0 = centerZ - depth / 2;
    const z1 = centerZ + depth / 2;
    const backCenter: Point3 = [centerX, centerY, z0];
    const frontCenter: Point3 = [centerX, centerY, z1];
    for (let index = 0; index < segments; index += 1) {
      const angleA = (index / segments) * Math.PI * 2;
      const angleB = ((index + 1) / segments) * Math.PI * 2;
      const aX = centerX + Math.cos(angleA) * radius;
      const aY = centerY + Math.sin(angleA) * radius;
      const bX = centerX + Math.cos(angleB) * radius;
      const bY = centerY + Math.sin(angleB) * radius;
      const middleAngle = (angleA + angleB) / 2;
      const rimNormal = normalizeVector(Math.cos(middleAngle), Math.sin(middleAngle), 0);
      this.triangle([aX, aY, z0], [aX, aY, z1], [bX, bY, z1], rimNormal, rimColor);
      this.triangle([aX, aY, z0], [bX, bY, z1], [bX, bY, z0], rimNormal, rimColor);
      this.triangle(frontCenter, [aX, aY, z1], [bX, bY, z1], [0, 0, 1], faceColor);
      this.triangle(backCenter, [bX, bY, z0], [aX, aY, z0], [0, 0, -1], faceColor);
    }
  }

  /** Flat horizontal glowing pad/disc placed directly on the road plane (Y up). */
  addFlatDiscY(
    centerX: number,
    y: number,
    centerZ: number,
    radius: number,
    color: Color,
    segments = 20,
  ): void {
    const center: Point3 = [centerX, y, centerZ];
    for (let index = 0; index < segments; index += 1) {
      const angleA = (index / segments) * Math.PI * 2;
      const angleB = ((index + 1) / segments) * Math.PI * 2;
      const a: Point3 = [centerX + Math.cos(angleA) * radius, y, centerZ + Math.sin(angleA) * radius];
      const b: Point3 = [centerX + Math.cos(angleB) * radius, y, centerZ + Math.sin(angleB) * radius];
      this.triangle(center, b, a, [0, 1, 0], color);
    }
  }

  toFloat32Array(): Float32Array {
    return new Float32Array(this.vertices);
  }
}

function createShader(gl: WebGLRenderingContext, type: number, source: string): WebGLShader {
  const shader = gl.createShader(type);
  if (!shader) throw new Error("WebGL shader allocation failed");
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    const reason = gl.getShaderInfoLog(shader) || "shader compilation failed";
    gl.deleteShader(shader);
    throw new Error(reason);
  }
  return shader;
}

function createProgram(gl: WebGLRenderingContext): WebGLProgram {
  const vertexSource = [
    "attribute vec3 aPosition;",
    "attribute vec3 aNormal;",
    "attribute vec3 aColor;",
    "uniform mat4 uMvp;",
    "varying vec3 vNormal;",
    "varying vec3 vColor;",
    "varying float vDepth;",
    "void main() {",
    "  vec4 clipPosition = uMvp * vec4(aPosition, 1.0);",
    "  gl_Position = clipPosition;",
    "  vNormal = aNormal;",
    "  vColor = aColor;",
    "  vDepth = clipPosition.w;",
    "}",
  ].join("\n");

  const fragmentSource = [
    "precision mediump float;",
    "uniform vec3 uTint;",
    "uniform vec3 uLightDirection;",
    "uniform vec3 uFogColor;",
    "uniform float uOpacity;",
    "uniform float uEmissive;",
    "uniform float uFogNear;",
    "uniform float uFogFar;",
    "varying vec3 vNormal;",
    "varying vec3 vColor;",
    "varying float vDepth;",
    "void main() {",
    "  float diffuse = max(dot(normalize(vNormal), normalize(uLightDirection)), 0.0);",
    "  float lighting = mix(0.42 + diffuse * 0.58, 1.0, uEmissive);",
    "  vec3 litColor = vColor * uTint * lighting;",
    "  float fogRange = max(0.001, uFogFar - uFogNear);",
    "  float fogFactor = clamp((vDepth - uFogNear) / fogRange, 0.0, 1.0);",
    "  litColor = mix(litColor, uFogColor, fogFactor * (1.0 - uEmissive * 0.45));",
    "  gl_FragColor = vec4(litColor, uOpacity);",
    "}",
  ].join("\n");

  const vertexShader = createShader(gl, gl.VERTEX_SHADER, vertexSource);
  const fragmentShader = createShader(gl, gl.FRAGMENT_SHADER, fragmentSource);
  const program = gl.createProgram();
  if (!program) {
    gl.deleteShader(vertexShader);
    gl.deleteShader(fragmentShader);
    throw new Error("WebGL program allocation failed");
  }

  gl.attachShader(program, vertexShader);
  gl.attachShader(program, fragmentShader);
  gl.linkProgram(program);
  gl.deleteShader(vertexShader);
  gl.deleteShader(fragmentShader);

  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    const reason = gl.getProgramInfoLog(program) || "shader program linking failed";
    gl.deleteProgram(program);
    throw new Error(reason);
  }
  return program;
}

function uploadMesh(gl: WebGLRenderingContext, builder: MeshBuilder): Mesh {
  const values = builder.toFloat32Array();
  const buffer = gl.createBuffer();
  if (!buffer) throw new Error("WebGL geometry buffer allocation failed");
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(gl.ARRAY_BUFFER, values, gl.STATIC_DRAW);
  return { buffer, vertexCount: values.length / FLOATS_PER_VERTEX };
}

function replaceMeshContent(gl: WebGLRenderingContext, mesh: Mesh, builder: MeshBuilder): void {
  const values = builder.toFloat32Array();
  gl.bindBuffer(gl.ARRAY_BUFFER, mesh.buffer);
  gl.bufferData(gl.ARRAY_BUFFER, values, gl.STATIC_DRAW);
  mesh.vertexCount = values.length / FLOATS_PER_VERTEX;
}

function multiplyMatrices(a: Float32Array, b: Float32Array, output: Float32Array): void {
  for (let column = 0; column < 4; column += 1) {
    const b0 = b[column * 4];
    const b1 = b[column * 4 + 1];
    const b2 = b[column * 4 + 2];
    const b3 = b[column * 4 + 3];
    for (let row = 0; row < 4; row += 1) {
      output[column * 4 + row] =
        a[row] * b0 +
        a[4 + row] * b1 +
        a[8 + row] * b2 +
        a[12 + row] * b3;
    }
  }
}

function setPerspectiveMatrix(
  output: Float32Array,
  fieldOfViewRadians: number,
  aspect: number,
  near: number,
  far: number,
): void {
  const factor = 1 / Math.tan(fieldOfViewRadians / 2);
  output.fill(0);
  output[0] = factor / aspect;
  output[5] = factor;
  output[10] = (far + near) / (near - far);
  output[11] = -1;
  output[14] = (2 * far * near) / (near - far);
}

function setLookAtMatrix(
  output: Float32Array,
  eyeX: number,
  eyeY: number,
  eyeZ: number,
  targetX: number,
  targetY: number,
  targetZ: number,
  upX: number,
  upY: number,
  upZ: number,
): void {
  let forwardX = targetX - eyeX;
  let forwardY = targetY - eyeY;
  let forwardZ = targetZ - eyeZ;
  let length = Math.hypot(forwardX, forwardY, forwardZ) || 1;
  forwardX /= length;
  forwardY /= length;
  forwardZ /= length;

  let sideX = forwardY * upZ - forwardZ * upY;
  let sideY = forwardZ * upX - forwardX * upZ;
  let sideZ = forwardX * upY - forwardY * upX;
  length = Math.hypot(sideX, sideY, sideZ) || 1;
  sideX /= length;
  sideY /= length;
  sideZ /= length;

  const correctedUpX = sideY * forwardZ - sideZ * forwardY;
  const correctedUpY = sideZ * forwardX - sideX * forwardZ;
  const correctedUpZ = sideX * forwardY - sideY * forwardX;

  output[0] = sideX;
  output[1] = correctedUpX;
  output[2] = -forwardX;
  output[3] = 0;
  output[4] = sideY;
  output[5] = correctedUpY;
  output[6] = -forwardY;
  output[7] = 0;
  output[8] = sideZ;
  output[9] = correctedUpZ;
  output[10] = -forwardZ;
  output[11] = 0;
  output[12] = -(sideX * eyeX + sideY * eyeY + sideZ * eyeZ);
  output[13] = -(correctedUpX * eyeX + correctedUpY * eyeY + correctedUpZ * eyeZ);
  output[14] = forwardX * eyeX + forwardY * eyeY + forwardZ * eyeZ;
  output[15] = 1;
}

function setTranslationMatrix(output: Float32Array, x: number, y: number, z: number): void {
  output[0] = 1; output[1] = 0; output[2] = 0; output[3] = 0;
  output[4] = 0; output[5] = 1; output[6] = 0; output[7] = 0;
  output[8] = 0; output[9] = 0; output[10] = 1; output[11] = 0;
  output[12] = x; output[13] = y; output[14] = z; output[15] = 1;
}

function setScaledTranslationMatrix(
  output: Float32Array,
  x: number,
  y: number,
  z: number,
  scaleX: number,
  scaleY: number,
  scaleZ: number,
): void {
  output[0] = scaleX; output[1] = 0; output[2] = 0; output[3] = 0;
  output[4] = 0; output[5] = scaleY; output[6] = 0; output[7] = 0;
  output[8] = 0; output[9] = 0; output[10] = scaleZ; output[11] = 0;
  output[12] = x; output[13] = y; output[14] = z; output[15] = 1;
}

function setRotationYMatrix(output: Float32Array, radians: number): void {
  const angle = Number.isFinite(radians) ? Math.max(-0.28, Math.min(0.28, radians)) : 0;
  const cosine = Math.cos(angle);
  const sine = Math.sin(angle);
  output[0] = cosine; output[1] = 0; output[2] = -sine; output[3] = 0;
  output[4] = 0; output[5] = 1; output[6] = 0; output[7] = 0;
  output[8] = sine; output[9] = 0; output[10] = cosine; output[11] = 0;
  output[12] = 0; output[13] = 0; output[14] = 0; output[15] = 1;
}

function setRotationZMatrix(output: Float32Array, radians: number): void {
  const angle = Number.isFinite(radians) ? Math.max(-0.12, Math.min(0.12, radians)) : 0;
  const cosine = Math.cos(angle);
  const sine = Math.sin(angle);
  output[0] = cosine; output[1] = sine; output[2] = 0; output[3] = 0;
  output[4] = -sine; output[5] = cosine; output[6] = 0; output[7] = 0;
  output[8] = 0; output[9] = 0; output[10] = 1; output[11] = 0;
  output[12] = 0; output[13] = 0; output[14] = 0; output[15] = 1;
}

const projectionScratchX = new Float32Array(5);
const projectionScratchY = new Float32Array(5);
const projectionScratchW = new Float32Array(5);
const projectionScratchVisible = new Uint8Array(5);

function projectPointToScratch(
  matrix: Float32Array,
  x: number,
  y: number,
  z: number,
  width: number,
  height: number,
  slot: number,
): void {
  const clipX = matrix[0] * x + matrix[4] * y + matrix[8] * z + matrix[12];
  const clipY = matrix[1] * x + matrix[5] * y + matrix[9] * z + matrix[13];
  const clipZ = matrix[2] * x + matrix[6] * y + matrix[10] * z + matrix[14];
  const clipW = matrix[3] * x + matrix[7] * y + matrix[11] * z + matrix[15];
  if (!Number.isFinite(clipW) || clipW <= 0.01) {
    projectionScratchX[slot] = 0;
    projectionScratchY[slot] = 0;
    projectionScratchW[slot] = clipW;
    projectionScratchVisible[slot] = 0;
    return;
  }

  const normalizedX = clipX / clipW;
  const normalizedY = clipY / clipW;
  const normalizedZ = clipZ / clipW;
  projectionScratchX[slot] = (normalizedX * 0.5 + 0.5) * width;
  projectionScratchY[slot] = (1 - (normalizedY * 0.5 + 0.5)) * height;
  projectionScratchW[slot] = clipW;
  projectionScratchVisible[slot] =
    normalizedX >= -1.15 && normalizedX <= 1.15 &&
    normalizedY >= -1.15 && normalizedY <= 1.15 &&
    normalizedZ >= -1.1 && normalizedZ <= 1.1 ? 1 : 0;
}

function buildWorldMesh(theme: MCQ3DEnvironmentTheme): MeshBuilder {
  const builder = new MeshBuilder();
  // Atmospheric sky gradient backdrop behind mountains and skyline.
  builder.addBox(0, 18.0, -58, 160, 16.0, 0.2, theme.sky);
  builder.addBox(0, 8.2, -57.5, 160, 8.0, 0.2, theme.skyMid);
  builder.addBox(0, 2.8, -56.8, 160, 4.6, 0.2, theme.skyHorizon);

  // Wide ground/road planes reach well past the horizon so fog blends them into the sky.
  builder.addBox(0, -0.42, -16, 180, 0.18, 104, theme.ground);
  builder.addBox(0, -0.18, -14, 9.8, 0.2, 78, theme.road);
  builder.addBox(0, -0.184, -14, 8.5, 0.204, 78, [0.072, 0.095, 0.145]);

  builder.addBox(-4.82, -0.065, -14, 0.24, 0.06, 78, theme.rail);
  builder.addBox(4.82, -0.065, -14, 0.24, 0.06, 78, theme.rail);
  builder.addBox(-4.66, -0.052, -14, 0.08, 0.025, 78, theme.roadGlow);
  builder.addBox(4.66, -0.052, -14, 0.08, 0.025, 78, theme.roadGlow);

  for (const side of [-1, 1]) {
    builder.addBox(side * 5.14, 0.04, -14, 0.14, 0.48, 76, theme.rail);
    builder.addBox(side * 5.14, 0.30, -14, 0.11, 0.06, 76, theme.railGlow);
    builder.addBox(side * 5.14, -0.13, -14, 0.22, 0.09, 76, theme.ground);
    // Continuous glowing neon guard rail strip.
    builder.addBox(side * 5.24, 0.13, -14, 0.04, 0.055, 76, theme.railGlow);
  }

  // Futuristic illuminated neon arched tunnel portal framing the highway horizon.
  const tunnelZPositions = [-17.5, -21.5, -25.5, -29.5] as const;
  const archSegments = 14;
  const archRadiusX = 5.45;
  const archRadiusY = 4.65;
  for (let ringIndex = 0; ringIndex < tunnelZPositions.length; ringIndex += 1) {
    const z = tunnelZPositions[ringIndex]!;
    const ringAccent = ringIndex % 2 === 0 ? theme.railGlow : theme.tunnelGlow;
    for (let seg = 0; seg < archSegments; seg += 1) {
      const a0 = (seg / archSegments) * Math.PI;
      const a1 = ((seg + 1) / archSegments) * Math.PI;
      const mid = (a0 + a1) / 2;
      const px = -Math.cos(mid) * archRadiusX;
      const py = 0.05 + Math.sin(mid) * archRadiusY;
      const segW = Math.hypot(
        (-Math.cos(a1) + Math.cos(a0)) * archRadiusX,
        (Math.sin(a1) - Math.sin(a0)) * archRadiusY,
      ) * 0.92;
      builder.addBox(px, py, z, Math.max(0.45, segW * 0.65), 0.38, 1.35, theme.rail);
      builder.addBox(px * 0.94, py * 0.96, z + 0.62, Math.max(0.32, segW * 0.55), 0.16, 0.16, ringAccent);
    }
  }
  // Tunnel connecting roof spine glow.
  builder.addBox(0, archRadiusY + 0.15, -23.5, 0.42, 0.16, 13.5, theme.tunnelGlow);
  builder.addBox(-archRadiusX * 0.98, 1.6, -23.5, 0.24, 3.2, 13.5, theme.rail);
  builder.addBox(archRadiusX * 0.98, 1.6, -23.5, 0.24, 3.2, 13.5, theme.rail);

  // Layered low-poly mountain ranges frame the horizon.
  builder.addCone(-22.5, -0.18, -44, 10.6, 10.2, theme.mountainFar, 7);
  builder.addCone(-13.8, -0.18, -46, 11.4, 11.8, theme.mountainFar, 7);
  builder.addCone(-5.2, -0.18, -50, 8.6, 9.2, theme.mountainNear, 7);
  builder.addCone(8.4, -0.18, -48, 9.8, 10.2, theme.mountainFar, 7);
  builder.addCone(16.8, -0.18, -42, 11.0, 12.6, theme.mountainNear, 7);
  builder.addCone(26.2, -0.18, -45, 11.8, 11.2, theme.mountainFar, 7);

  // Futuristic skyline blocks add depth and neon accents beyond both barriers.
  const skyline: ReadonlyArray<readonly [number, number, number, number]> = [
    [-8.9, -18, 1.85, 3.8], [-11.0, -23, 2.35, 6.2], [-9.2, -29, 2.05, 4.4],
    [-12.2, -35, 2.9, 8.0], [-9.4, -41, 2.25, 5.2], [-15.2, -31, 2.2, 6.4],
    [9.0, -17, 1.95, 4.4], [10.8, -22, 2.65, 7.0], [8.8, -28, 2.25, 4.8],
    [12.0, -34, 3.05, 8.4], [9.4, -40, 2.35, 5.6], [15.4, -30, 2.2, 6.0],
  ];
  for (const [x, z, width, height] of skyline) {
    const baseY = -0.18;
    builder.addBox(x, baseY + height / 2, z, width, height, 1.5, theme.city);
    builder.addBox(x, baseY + height + 0.05, z, width * 0.94, 0.09, 1.58, theme.cityGlow);
    const bandCount = Math.min(5, Math.max(2, Math.floor(height / 1.25)));
    for (let band = 0; band < bandCount; band += 1) {
      const bandY = baseY + 0.60 + (height - 1.0) * (band / Math.max(1, bandCount - 1));
      builder.addBox(x, bandY, z + 0.77, width * 0.68, 0.08, 0.03, band % 2 === 0 ? theme.cityGlow : theme.tunnelGlow);
    }
  }

  // Soft horizon haze strip sits between skyline and sky.
  builder.addBox(0, 1.4, -53, 110, 2.2, 0.2, theme.fog);
  builder.addBox(0, 0.15, -47.5, 68, 0.10, 0.12, theme.railGlow);

  // Subtle wet-highway reflection sheen strips under the lanes (zero extra draw calls).
  builder.addBox(-3.45, -0.072, -14, 1.35, 0.012, 76, [0.11, 0.20, 0.34]);
  builder.addBox(-1.15, -0.072, -14, 1.35, 0.012, 76, [0.10, 0.16, 0.28]);
  builder.addBox(1.15, -0.072, -14, 1.35, 0.012, 76, [0.10, 0.16, 0.28]);
  builder.addBox(3.45, -0.072, -14, 1.35, 0.012, 76, [0.11, 0.20, 0.34]);

  // Decorative hot-air balloon with striped body and basket cords (far left horizon).
  builder.addCylinderZ(-13.8, 7.55, -34.5, 0.80, 0.58, [0.96, 0.22, 0.28], [0.99, 0.96, 0.94], 12);
  builder.addCylinderZ(-13.8, 7.55, -34.2, 0.44, 0.10, [0.95, 0.18, 0.24], [0.96, 0.24, 0.30], 10);
  builder.addBox(-13.94, 6.68, -34.5, 0.04, 0.36, 0.04, [0.68, 0.54, 0.36]);
  builder.addBox(-13.66, 6.68, -34.5, 0.04, 0.36, 0.04, [0.68, 0.54, 0.36]);
  builder.addBox(-13.8, 6.38, -34.5, 0.28, 0.24, 0.24, [0.46, 0.28, 0.16]);

  // Stylized rocky cliff waterfall on the right horizon matching the Neon Nitro backdrop.
  builder.addBox(18.6, 2.35, -32.0, 4.6, 5.1, 4.0, [0.13, 0.22, 0.36]);
  builder.addBox(16.9, 2.15, -29.8, 1.35, 4.4, 0.28, [0.34, 0.78, 1.0]);
  builder.addBox(16.9, 2.0, -29.66, 0.55, 4.2, 0.12, [0.82, 0.96, 1.0]);
  builder.addBox(16.9, 0.02, -29.0, 2.6, 0.32, 1.6, [0.74, 0.93, 1.0]);

  // Moon/sun glow disc on upper right.
  builder.addCone(13.2, 9.5, -40.5, 1.65, 0.04, theme.skyHorizon, 18);
  builder.addCone(13.2, 9.6, -40.0, 0.86, 0.12, theme.celestial, 16);
  for (const star of [
    [-17, 10.6, -34], [-11, 12.6, -41], [-4, 9.8, -37], [2, 13.0, -43],
    [7, 11.4, -34], [18, 12.8, -42], [22, 9.8, -36], [-22, 12.0, -45],
  ] as const) {
    builder.addBox(star[0], star[1], star[2], 0.07, 0.07, 0.045, theme.stars);
  }
  return builder;
}

function buildScrollingMesh(theme: MCQ3DEnvironmentTheme): MeshBuilder {
  const builder = new MeshBuilder();
  const laneSeparators = [-2.30, 0, 2.30];
  // Every pattern below repeats cleanly modulo 8 world units so scroll wrap is seamless.
  for (let z = -36; z <= 20; z += 2.0) {
    const segmentIndex = Math.trunc((z + 36) / 2);
    // Yellow-and-black alternating rumble curbs along both asphalt edges.
    const curbColor = segmentIndex % 2 === 0 ? theme.curbPrimary : theme.curbSecondary;
    for (const side of [-1, 1]) {
      builder.addBox(side * 4.44, -0.056, z, 0.30, 0.055, 1.88, curbColor);
    }
  }

  for (let z = -32; z <= 20; z += 4.0) {
    for (const x of laneSeparators) {
      builder.addBox(x, -0.060, z, 0.075, 0.024, 1.95, theme.laneDash);
      builder.addBox(x, -0.048, z, 0.13, 0.018, 0.44, theme.roadGlow);
    }

    // Blue neon chevron barrier panels pointing forward along both sides.
    for (const side of [-1, 1]) {
      const panelX = side * 5.02;
      builder.addBox(panelX, 0.44, z + 0.6, 0.08, 0.56, 1.15, theme.rail);
      builder.addBox(panelX - side * 0.05, 0.52, z + 0.62, 0.04, 0.14, 0.64, theme.railGlow);
      builder.addBox(panelX - side * 0.05, 0.34, z + 0.62, 0.04, 0.14, 0.64, theme.railGlow);
      builder.addBox(side * 4.62, -0.048, z + 1.0, 0.12, 0.032, 1.25, theme.curbPrimary);
    }
  }

  for (let z = -30; z <= 18; z += 8) {
    for (const side of [-1, 1]) {
      const x = side * 5.48;
      builder.addBox(x, 1.48, z, 0.09, 2.95, 0.09, theme.rail);
      builder.addBox(x, -0.08, z, 0.32, 0.10, 0.32, theme.ground);
      builder.addBox(x - side * 0.30, 2.98, z, 0.80, 0.075, 0.075, theme.railGlow);
      builder.addBox(x - side * 0.58, 2.91, z, 0.28, 0.13, 0.20, theme.railGlow);
      builder.addBox(x - side * 0.58, 2.84, z, 0.32, 0.035, 0.22, theme.celestial);
      builder.addBox(x - side * 0.16, 1.35, z + 0.05, 0.09, 0.72, 0.09, theme.railGlow);

      // Stylized roadside pine trees frame the track beyond the barriers.
      const treeX = side * 7.25;
      builder.addBox(treeX, 0.06, z + 1.0, 0.22, 0.48, 0.22, theme.treeTrunk);
      builder.addCone(treeX, 0.22, z + 1.0, 0.72, 1.12, theme.treeLow);
      builder.addCone(treeX, 0.76, z + 1.0, 0.54, 0.96, theme.treeMid);
      builder.addCone(treeX, 1.24, z + 1.0, 0.34, 0.80, theme.treeTop);
    }
  }
  return builder;
}

function buildCarMesh(): MeshBuilder {
  const builder = new MeshBuilder();
  const body: Color = [0.035, 0.44, 0.96];
  const deepBody: Color = [0.015, 0.19, 0.54];
  const brightBody: Color = [0.14, 0.72, 1.0];
  const glass: Color = [0.025, 0.09, 0.19];
  const glassShine: Color = [0.12, 0.34, 0.56];
  const rubber: Color = [0.020, 0.026, 0.042];
  const rim: Color = [0.58, 0.76, 0.92];
  const tailLight: Color = [1.0, 0.08, 0.18];
  const headLight: Color = [0.98, 0.94, 0.72];
  const chrome: Color = [0.76, 0.88, 0.98];

  // Low, wide rear coupe body (exact outer bounds preserved for viewport framing tests).
  builder.addBox(0, 0.27, 0.02, 1.06, 0.30, 2.44, body);
  builder.addBox(0, 0.39, -0.55, 0.94, 0.11, 1.02, brightBody);
  builder.addBox(0, 0.44, -0.72, 0.88, 0.075, 0.66, brightBody);
  builder.addTaperedBox(0, 0.42, -0.12, 0.82, 0.68, 0.31, 0.96, body);
  builder.addTaperedBox(0, 0.48, -0.20, 0.66, 0.55, 0.22, 0.66, glass);
  builder.addBox(0, 0.722, -0.21, 0.58, 0.038, 0.64, brightBody);
  builder.addBox(0, 0.746, -0.22, 0.11, 0.018, 0.58, [0.92, 0.98, 1.0]);
  builder.addBox(0, 0.615, 0.285, 0.57, 0.12, 0.035, glassShine);
  builder.addBox(-0.405, 0.595, -0.18, 0.025, 0.15, 0.54, glass);
  builder.addBox(0.405, 0.595, -0.18, 0.025, 0.15, 0.54, glass);
  builder.addBox(0, 0.39, -1.18, 0.76, 0.09, 0.14, deepBody);

  // Sharp front lamps and signature crimson rear LED taillight blades.
  builder.addBox(-0.34, 0.43, -1.205, 0.24, 0.065, 0.035, headLight);
  builder.addBox(0.34, 0.43, -1.205, 0.24, 0.065, 0.035, headLight);
  builder.addBox(-0.35, 0.40, 1.218, 0.33, 0.08, 0.045, tailLight);
  builder.addBox(0.35, 0.40, 1.218, 0.33, 0.08, 0.045, tailLight);
  builder.addBox(-0.35, 0.40, 1.225, 0.22, 0.028, 0.04, [1.0, 0.70, 0.52]);
  builder.addBox(0.35, 0.40, 1.225, 0.22, 0.028, 0.04, [1.0, 0.70, 0.52]);
  builder.addBox(0, 0.39, 1.22, 0.16, 0.042, 0.042, [1.0, 0.32, 0.40]);

  // Diffuser, skirts, mirrors, quad-look exhaust outlets and vents.
  builder.addBox(0, 0.155, 1.12, 0.94, 0.065, 0.19, rubber);
  builder.addBox(-0.52, 0.16, 0.05, 0.055, 0.085, 1.72, deepBody);
  builder.addBox(0.52, 0.16, 0.05, 0.055, 0.085, 1.72, deepBody);
  builder.addBox(-0.56, 0.53, -0.36, 0.13, 0.065, 0.12, body);
  builder.addBox(0.56, 0.53, -0.36, 0.13, 0.065, 0.12, body);
  builder.addBox(-0.33, 0.19, 1.215, 0.11, 0.075, 0.05, chrome);
  builder.addBox(0.33, 0.19, 1.215, 0.11, 0.075, 0.05, chrome);
  builder.addBox(-0.505, 0.29, 0.25, 0.035, 0.12, 0.60, [0.025, 0.16, 0.32]);
  builder.addBox(0.505, 0.29, 0.25, 0.035, 0.12, 0.60, [0.025, 0.16, 0.32]);
  builder.addBox(-0.505, 0.52, -0.62, 0.035, 0.065, 0.38, brightBody);
  builder.addBox(0.505, 0.52, -0.62, 0.035, 0.065, 0.38, brightBody);

  // Raised GT rear wing, struts and end plates within the locked bounding box.
  builder.addBox(-0.40, 0.66, 1.03, 0.055, 0.18, 0.10, deepBody);
  builder.addBox(0.40, 0.66, 1.03, 0.055, 0.18, 0.10, deepBody);
  builder.addBox(0, 0.79, 1.11, 1.22, 0.065, 0.14, brightBody);
  builder.addBox(-0.60, 0.78, 1.11, 0.035, 0.13, 0.16, deepBody);
  builder.addBox(0.60, 0.78, 1.11, 0.035, 0.13, 0.16, deepBody);

  for (const x of [-0.55, 0.55]) {
    for (const z of [-0.82, 0.84]) {
      builder.addCylinderX(x, 0.13, z, 0.235, 0.16, rubber, 12);
      builder.addCylinderX(x + (x > 0 ? 0.085 : -0.085), 0.13, z, 0.105, 0.025, rim, 10);
      builder.addCylinderX(x + (x > 0 ? 0.098 : -0.098), 0.13, z, 0.042, 0.02, chrome, 8);
    }
  }
  return builder;
}

function buildCarUnderglowMesh(): MeshBuilder {
  const builder = new MeshBuilder();
  const glow: Color = [0.28, 0.88, 1.0];
  builder.addBox(0, -0.058, 0.10, 0.98, 0.014, 2.12, glow);
  builder.addBox(0, -0.052, -0.92, 0.76, 0.014, 0.34, glow);
  builder.addBox(0, -0.052, 1.08, 0.78, 0.014, 0.28, glow);
  return builder;
}

function buildNitroFlameMesh(): MeshBuilder {
  const builder = new MeshBuilder();
  const outer: Color = [0.16, 0.68, 1.0];
  const inner: Color = [0.74, 0.97, 1.0];
  for (const side of [-1, 1]) {
    const x = side * 0.33;
    builder.addBox(x, 0.14, 1.56, 0.16, 0.09, 0.76, outer);
    builder.addBox(x, 0.15, 1.48, 0.09, 0.06, 0.56, inner);
    builder.addBox(x, 0.02, 1.72, 0.24, 0.018, 0.96, outer);
  }
  return builder;
}

function buildGlowMesh(theme: MCQ3DEnvironmentTheme): MeshBuilder {
  const builder = new MeshBuilder();
  // Additive bloom strips along road shoulders, tunnel and horizon.
  builder.addBox(0, -0.03, -14, 0.08, 0.014, 78, theme.roadGlow);
  builder.addBox(-4.66, -0.03, -14, 0.09, 0.014, 78, theme.roadGlow);
  builder.addBox(4.66, -0.03, -14, 0.09, 0.014, 78, theme.roadGlow);
  builder.addBox(-5.14, 0.33, -14, 0.07, 0.025, 76, theme.railGlow);
  builder.addBox(5.14, 0.33, -14, 0.07, 0.025, 76, theme.railGlow);
  builder.addBox(0, 0.12, -47.4, 68, 0.18, 0.06, theme.railGlow);
  builder.addBox(0, 2.2, -55.8, 120, 1.4, 0.08, theme.skyHorizon);
  builder.addBox(-6.4, 2.5, -45, 0.20, 4.4, 0.12, theme.cityGlow);
  builder.addBox(6.4, 2.5, -45, 0.20, 4.4, 0.12, theme.cityGlow);
  builder.addBox(-9.4, 2.9, -46, 0.18, 5.2, 0.12, theme.tunnelGlow);
  builder.addBox(9.4, 2.9, -46, 0.18, 5.2, 0.12, theme.tunnelGlow);
  return builder;
}

function buildCoinMesh(): MeshBuilder {
  const builder = new MeshBuilder();
  const outerRimGold: Color = [1.0, 0.72, 0.08];
  const deepGoldRim: Color = [0.78, 0.48, 0.04];
  const coinFaceGold: Color = [1.0, 0.87, 0.28];
  // Outer thick beveled metallic gold coin body.
  builder.addCylinderZ(0, COIN_CENTER_Y, 0, COIN_RADIUS, 0.12, outerRimGold, deepGoldRim, 26);
  // Inner raised radiant gold face.
  builder.addCylinderZ(0, COIN_CENTER_Y, 0.02, COIN_RADIUS * 0.86, 0.10, deepGoldRim, coinFaceGold, 24);
  // Subtle pedestal gleam under the floating coin.
  builder.addBox(0, 0.16, 0, 0.20, 0.06, 0.20, outerRimGold);
  return builder;
}

function buildCoinHaloMesh(): MeshBuilder {
  const builder = new MeshBuilder();
  const glowOuter: Color = [1.0, 0.76, 0.12];
  const glowInner: Color = [1.0, 0.92, 0.45];
  builder.addFlatDiscY(0, -0.042, 0, 0.72, glowOuter, 22);
  builder.addFlatDiscY(0, -0.036, 0, 0.44, glowInner, 18);
  return builder;
}

export function createMCQ3DScene(canvas: HTMLCanvasElement): MCQ3DScene {
  const gl = canvas.getContext("webgl", {
    alpha: false,
    antialias: true,
    depth: true,
    powerPreference: "high-performance",
    preserveDrawingBuffer: false,
  });
  if (!gl) throw new Error("WebGL 1.0 is unavailable");

  const program = createProgram(gl);
  const positionLocation = gl.getAttribLocation(program, "aPosition");
  const normalLocation = gl.getAttribLocation(program, "aNormal");
  const colorLocation = gl.getAttribLocation(program, "aColor");
  const mvpLocation = gl.getUniformLocation(program, "uMvp");
  const tintLocation = gl.getUniformLocation(program, "uTint");
  const lightLocation = gl.getUniformLocation(program, "uLightDirection");
  const opacityLocation = gl.getUniformLocation(program, "uOpacity");
  const emissiveLocation = gl.getUniformLocation(program, "uEmissive");
  const fogColorLocation = gl.getUniformLocation(program, "uFogColor");
  const fogNearLocation = gl.getUniformLocation(program, "uFogNear");
  const fogFarLocation = gl.getUniformLocation(program, "uFogFar");

  if (
    positionLocation < 0 || normalLocation < 0 || colorLocation < 0 ||
    !mvpLocation || !tintLocation || !lightLocation || !opacityLocation ||
    !emissiveLocation || !fogColorLocation || !fogNearLocation || !fogFarLocation
  ) {
    gl.deleteProgram(program);
    throw new Error("Required WebGL shader bindings are unavailable");
  }

  let environmentThemeIndex = 0;
  let nextEnvironmentChangeAtMs = getMCQ3DEnvironmentChangeDelay();
  const initialEnvironment = MCQ_3D_ENVIRONMENT_THEMES[environmentThemeIndex];
  const worldMesh = uploadMesh(gl, buildWorldMesh(initialEnvironment));
  const glowMesh = uploadMesh(gl, buildGlowMesh(initialEnvironment));
  const scrollingMesh = uploadMesh(gl, buildScrollingMesh(initialEnvironment));
  const carMesh = uploadMesh(gl, buildCarMesh());
  const carUnderglowMesh = uploadMesh(gl, buildCarUnderglowMesh());
  const nitroFlameMesh = uploadMesh(gl, buildNitroFlameMesh());
  const coinMesh = uploadMesh(gl, buildCoinMesh());
  const coinHaloMesh = uploadMesh(gl, buildCoinHaloMesh());
  const allMeshes = [
    worldMesh, glowMesh, scrollingMesh, carMesh, carUnderglowMesh, nitroFlameMesh, coinMesh, coinHaloMesh,
  ];

  gl.useProgram(program);
  gl.enable(gl.DEPTH_TEST);
  gl.depthFunc(gl.LEQUAL);
  gl.disable(gl.CULL_FACE);
  gl.clearColor(...initialEnvironment.sky, 1);
  gl.uniform3f(lightLocation, -0.38, 0.88, 0.42);
  gl.uniform1f(fogNearLocation, 18);
  gl.uniform1f(fogFarLocation, 64);
  gl.uniform3f(fogColorLocation, ...initialEnvironment.fog);

  let viewportWidth = 0;
  let viewportHeight = 0;
  let cssWidth = 0;
  let cssHeight = 0;
  let disposed = false;
  // Cap initial resolution slightly on high-DPR tablets so WebGL stays locked at 60fps.
  let adaptiveRenderScale = typeof window !== "undefined" && (window.devicePixelRatio || 1) >= 2 ? 0.85 : 1;
  let lastRenderTimestamp = 0;
  let smoothedFrameMs = 16.7;
  let lastQualityAdjustmentAt = 0;
  let blendAdditive = false;
  let depthWriteEnabled = true;

  const applyCanvasResolution = () => {
    const safeCssWidth = Math.max(1, cssWidth || canvas.width || 320);
    const safeCssHeight = Math.max(1, cssHeight || canvas.height || 360);
    const pixelRatio = getMCQ3DRenderPixelRatio(window.devicePixelRatio || 1, adaptiveRenderScale);
    const width = Math.max(1, Math.round(safeCssWidth * pixelRatio));
    const height = Math.max(1, Math.round(safeCssHeight * pixelRatio));
    if (canvas.width !== width) canvas.width = width;
    if (canvas.height !== height) canvas.height = height;
    if (viewportWidth !== width || viewportHeight !== height) {
      viewportWidth = width;
      viewportHeight = height;
      gl.viewport(0, 0, width, height);
    }
  };

  const measureCanvasCssSize = () => {
    const nextWidth = Math.max(1, canvas.clientWidth || canvas.width || 320);
    const nextHeight = Math.max(1, canvas.clientHeight || canvas.height || 360);
    if (nextWidth === cssWidth && nextHeight === cssHeight) return;
    cssWidth = nextWidth;
    cssHeight = nextHeight;
    applyCanvasResolution();
  };

  measureCanvasCssSize();

  const handleResize = () => {
    if (disposed) return;
    measureCanvasCssSize();
  };
  if (typeof window !== "undefined") {
    window.addEventListener("resize", handleResize);
    window.addEventListener("orientationchange", handleResize);
  }
  let resizeObserver: ResizeObserver | undefined;
  if (typeof ResizeObserver !== "undefined") {
    resizeObserver = new ResizeObserver(measureCanvasCssSize);
    resizeObserver.observe(canvas);
  }

  const updateAdaptiveQuality = (timestamp: number) => {
    if (lastRenderTimestamp > 0) {
      const elapsed = timestamp - lastRenderTimestamp;
      if (elapsed > 0 && elapsed < 200) {
        smoothedFrameMs += (elapsed - smoothedFrameMs) * 0.08;
      }
    }
    lastRenderTimestamp = timestamp;
    if (timestamp - lastQualityAdjustmentAt < 1_500) return;
    lastQualityAdjustmentAt = timestamp;
    if (smoothedFrameMs > 21.5 && adaptiveRenderScale > MIN_ADAPTIVE_RENDER_SCALE) {
      adaptiveRenderScale = Math.max(MIN_ADAPTIVE_RENDER_SCALE, adaptiveRenderScale - 0.12);
      applyCanvasResolution();
      return;
    }
    if (smoothedFrameMs < 14.5 && adaptiveRenderScale < 1) {
      adaptiveRenderScale = Math.min(1, adaptiveRenderScale + 0.05);
      applyCanvasResolution();
    }
  };

  const projectionMatrix = new Float32Array(16);
  const viewMatrix = new Float32Array(16);
  const viewProjectionMatrix = new Float32Array(16);
  const modelMatrix = new Float32Array(16);
  const rotationYMatrix = new Float32Array(16);
  const rotationZMatrix = new Float32Array(16);
  const carRotationMatrix = new Float32Array(16);
  const carTranslationMatrix = new Float32Array(16);
  const scaledModelMatrix = new Float32Array(16);
  const mvpMatrix = new Float32Array(16);
  const secondMvpMatrix = new Float32Array(16);
  const projections = MCQ_GAME_LANE_X.map(() => ({
    x: 0,
    y: 0,
    width: 0,
    height: 0,
    fontSize: 0,
    visible: false,
  }));

  const setRenderState = (additive: boolean, writeDepth: boolean) => {
    if (additive !== blendAdditive) {
      blendAdditive = additive;
      if (additive) {
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
      } else {
        gl.disable(gl.BLEND);
      }
    }
    if (writeDepth !== depthWriteEnabled) {
      depthWriteEnabled = writeDepth;
      gl.depthMask(writeDepth);
    }
  };

  const drawMesh = (
    mesh: Mesh,
    mvp: Float32Array,
    tint: Color,
    opacity = 1,
    emissive = 0,
    additive = false,
    writeDepth = true,
  ) => {
    setRenderState(additive, writeDepth);
    gl.bindBuffer(gl.ARRAY_BUFFER, mesh.buffer);
    gl.enableVertexAttribArray(positionLocation);
    gl.enableVertexAttribArray(normalLocation);
    gl.enableVertexAttribArray(colorLocation);
    gl.vertexAttribPointer(positionLocation, 3, gl.FLOAT, false, BYTES_PER_VERTEX, 0);
    gl.vertexAttribPointer(normalLocation, 3, gl.FLOAT, false, BYTES_PER_VERTEX, 3 * Float32Array.BYTES_PER_ELEMENT);
    gl.vertexAttribPointer(colorLocation, 3, gl.FLOAT, false, BYTES_PER_VERTEX, 6 * Float32Array.BYTES_PER_ELEMENT);
    gl.uniformMatrix4fv(mvpLocation, false, mvp);
    gl.uniform3f(tintLocation, tint[0], tint[1], tint[2]);
    gl.uniform1f(opacityLocation, opacity);
    gl.uniform1f(emissiveLocation, emissive);
    gl.drawArrays(gl.TRIANGLES, 0, mesh.vertexCount);
  };

  return {
    render(frame: MCQ3DRenderFrame): MCQGateProjection[] {
      if (disposed) return [];
      const activeElapsedMs = Number.isFinite(frame.activeElapsedMs) ? Math.max(0, frame.activeElapsedMs) : 0;
      const renderTimestamp = typeof performance !== "undefined" && typeof performance.now === "function"
        ? performance.now()
        : activeElapsedMs;
      updateAdaptiveQuality(renderTimestamp);

      if (cssWidth <= 0 || cssHeight <= 0) measureCanvasCssSize();
      const viewWidth = cssWidth || 320;
      const viewHeight = cssHeight || 360;

      if (activeElapsedMs >= nextEnvironmentChangeAtMs) {
        environmentThemeIndex = getNextMCQ3DEnvironmentThemeIndex(environmentThemeIndex);
        const nextEnvironment = MCQ_3D_ENVIRONMENT_THEMES[environmentThemeIndex];
        // Reuse environment GPU buffers to avoid allocating meshes during play.
        replaceMeshContent(gl, worldMesh, buildWorldMesh(nextEnvironment));
        replaceMeshContent(gl, glowMesh, buildGlowMesh(nextEnvironment));
        replaceMeshContent(gl, scrollingMesh, buildScrollingMesh(nextEnvironment));
        gl.clearColor(...nextEnvironment.sky, 1);
        gl.uniform3f(fogColorLocation, ...nextEnvironment.fog);
        nextEnvironmentChangeAtMs = activeElapsedMs + getMCQ3DEnvironmentChangeDelay();
      }

      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.useProgram(program);

      const safeCarX = Number.isFinite(frame.carX) ? frame.carX : 0;
      const safeSteerAngle = Number.isFinite(frame.steerAngle)
        ? Math.max(-0.28, Math.min(0.28, frame.steerAngle))
        : 0;
      const safeSpeedMultiplier = typeof frame.speedMultiplier === "number" && Number.isFinite(frame.speedMultiplier)
        ? Math.min(MCQ_GAME_MAX_SPEED_MULTIPLIER, Math.max(1, frame.speedMultiplier))
        : 1;
      const boosting = frame.boosting === true;
      const reducedMotion = frame.reducedMotion === true;
      const speedFovKick = getMCQ3DSpeedFovKickDegrees(safeSpeedMultiplier, boosting, reducedMotion);
      const aspect = viewWidth / viewHeight;
      const verticalFovRadians = (getMCQ3DVerticalFovDegrees(aspect, speedFovKick) * Math.PI) / 180;

      // Smooth tracking camera: follows the car's lane with subtle sun/steer motion.
      const cameraFollowX = safeCarX * 0.22;
      const cameraSwayX = reducedMotion ? 0 : Math.sin(activeElapsedMs * 0.0017) * 0.03;
      const cameraBobY = reducedMotion
        ? 0
        : Math.sin(activeElapsedMs * 0.0042) * (0.010 + (boosting ? 0.016 : 0));
      const cameraBoostZ = reducedMotion ? 0 : (safeSpeedMultiplier - 1) * 0.035;
      const eyeX = cameraFollowX + cameraSwayX + (reducedMotion ? 0 : safeSteerAngle * 0.22);
      const eyeY = CAMERA_BASE_EYE[1] + cameraBobY;
      const eyeZ = CAMERA_BASE_EYE[2] - cameraBoostZ;
      const targetX = cameraFollowX + (reducedMotion ? 0 : safeSteerAngle * 0.34);
      const targetY = CAMERA_BASE_TARGET[1] - cameraBobY * 0.45;
      const targetZ = CAMERA_BASE_TARGET[2];

      setPerspectiveMatrix(projectionMatrix, verticalFovRadians, aspect, 0.1, 100);
      setLookAtMatrix(
        viewMatrix,
        eyeX, eyeY, eyeZ,
        targetX, targetY, targetZ,
        0, 1, 0,
      );
      multiplyMatrices(projectionMatrix, viewMatrix, viewProjectionMatrix);

      gl.uniform1f(opacityLocation, 1);
      gl.uniform1f(emissiveLocation, 0);

      drawMesh(worldMesh, viewProjectionMatrix, NORMAL_TINT);
      drawMesh(glowMesh, viewProjectionMatrix, NORMAL_TINT, 0.38, 1, true, false);

      const safeScrollOffset = Number.isFinite(frame.scrollOffset)
        ? ((frame.scrollOffset % 8) + 8) % 8
        : 0;
      setTranslationMatrix(modelMatrix, 0, 0, safeScrollOffset);
      multiplyMatrices(viewProjectionMatrix, modelMatrix, mvpMatrix);
      drawMesh(scrollingMesh, mvpMatrix, NORMAL_TINT);

      const fallbackGateZ = Number.isFinite(frame.gateZ) ? frame.gateZ : MCQ_GAME_GATE_START_Z;
      const selectedLane = typeof frame.selectedLane === "number" && Number.isInteger(frame.selectedLane)
        ? frame.selectedLane
        : null;
      const feedback = frame.feedback === "correct" || frame.feedback === "wrong" ? frame.feedback : null;
      const selectedPulse = reducedMotion ? 1.045 : 1.045 + Math.sin(activeElapsedMs * 0.012) * 0.018;
      const gateZs = frame.gateZs;
      const gateActive = frame.gateActive;

      for (let index = 0; index < MCQ_GAME_LANE_X.length; index += 1) {
        const gateZ = gateZs?.[index];
        const resolvedGateZ = typeof gateZ === "number" && Number.isFinite(gateZ) ? gateZ : fallbackGateZ;
        const isActive = gateActive?.[index] !== false;
        if (!isActive) continue;
        const isSelected = selectedLane === index;
        const emergeProgress = reducedMotion
          ? 1
          : Math.min(1, Math.max(0, (resolvedGateZ - MCQ_GAME_COIN_ROW_START_Z) / 1.4));
        const spawnScale = 0.72 + emergeProgress * 0.28;
        const coinScale = (isSelected ? selectedPulse : 1) * spawnScale;
        const coinBob = reducedMotion ? 0 : Math.sin(activeElapsedMs * 0.0052 + index * 1.1) * 0.045;
        let tint: Color = COIN_IDLE_TINT;
        let haloTint: Color = COIN_IDLE_TINT;
        let emissive = 0.24;
        if (isSelected && feedback === "correct") {
          tint = SELECTED_CORRECT_TINT;
          haloTint = CAR_CORRECT_UNDERGLOW_TINT;
          emissive = 0.52;
        } else if (isSelected && feedback === "wrong") {
          tint = SELECTED_WRONG_TINT;
          haloTint = CAR_WRONG_UNDERGLOW_TINT;
          emissive = 0.48;
        } else if (isSelected) {
          tint = SELECTED_TINT;
          emissive = 0.36;
        }
        setScaledTranslationMatrix(
          scaledModelMatrix,
          MCQ_GAME_LANE_X[index],
          coinBob,
          resolvedGateZ,
          coinScale,
          coinScale,
          coinScale,
        );
        multiplyMatrices(viewProjectionMatrix, scaledModelMatrix, mvpMatrix);
        drawMesh(coinHaloMesh, mvpMatrix, haloTint, isSelected ? 0.8 : 0.48, 1, true, false);
        drawMesh(coinMesh, mvpMatrix, tint, 1, emissive);
      }

      const carBounce = reducedMotion ? 0 : Math.sin(activeElapsedMs * 0.0105) * 0.006;
      const carRoll = reducedMotion ? 0 : Math.max(-0.055, Math.min(0.055, -safeSteerAngle * 0.22));
      setRotationYMatrix(rotationYMatrix, safeSteerAngle);
      setRotationZMatrix(rotationZMatrix, carRoll);
      multiplyMatrices(rotationYMatrix, rotationZMatrix, carRotationMatrix);
      setTranslationMatrix(carTranslationMatrix, safeCarX, carBounce, MCQ_GAME_CAR_CENTER_Z);
      multiplyMatrices(carTranslationMatrix, carRotationMatrix, modelMatrix);
      multiplyMatrices(viewProjectionMatrix, modelMatrix, mvpMatrix);

      const activeUnderglowTint = feedback === "correct"
        ? CAR_CORRECT_UNDERGLOW_TINT
        : feedback === "wrong"
          ? CAR_WRONG_UNDERGLOW_TINT
          : CAR_UNDERGLOW_TINT;
      const underglowPulse = reducedMotion ? 0.68 : 0.62 + Math.sin(activeElapsedMs * 0.009) * 0.10;
      drawMesh(
        carUnderglowMesh,
        mvpMatrix,
        activeUnderglowTint,
        Math.max(0.4, underglowPulse + (feedback ? 0.18 : 0)),
        1,
        true,
        false,
      );
      drawMesh(carMesh, mvpMatrix, NORMAL_TINT);

      // Always emit twin cyan nitro streaks behind the sports car; flare much longer on boost/correct!
      const boostActive = boosting || feedback === "correct";
      const flamePulse = reducedMotion
        ? (boostActive ? 0.92 : 0.52)
        : (boostActive ? 0.88 : 0.48) + Math.sin(activeElapsedMs * 0.036) * 0.12;
      const flameStretch = reducedMotion
        ? (boostActive ? 1.25 : 0.72)
        : (boostActive ? 1.18 : 0.68) + Math.sin(activeElapsedMs * 0.036) * 0.14;
      setScaledTranslationMatrix(
        scaledModelMatrix,
        safeCarX,
        carBounce,
        MCQ_GAME_CAR_CENTER_Z,
        boostActive ? 1.14 : 0.88,
        1,
        flameStretch,
      );
      multiplyMatrices(viewProjectionMatrix, scaledModelMatrix, secondMvpMatrix);
      drawMesh(
        nitroFlameMesh,
        secondMvpMatrix,
        feedback === "correct" ? CAR_CORRECT_UNDERGLOW_TINT : NITRO_FLAME_TINT,
        Math.max(0.32, Math.min(1, flamePulse)),
        1,
        true,
        false,
      );

      // Labels mirror each circular golden coin's exact 3D center and uniform diameter.
      for (let index = 0; index < MCQ_GAME_LANE_X.length; index += 1) {
        const laneX = MCQ_GAME_LANE_X[index];
        const rawGateZ = gateZs?.[index];
        const gateZ = typeof rawGateZ === "number" && Number.isFinite(rawGateZ) ? rawGateZ : fallbackGateZ;
        const isGateActive = gateActive?.[index] !== false;
        const coinBob = reducedMotion ? 0 : Math.sin(activeElapsedMs * 0.0052 + index * 1.1) * 0.045;
        const centerY = COIN_CENTER_Y + coinBob;

        projectPointToScratch(viewProjectionMatrix, laneX, centerY, gateZ, viewWidth, viewHeight, 0);
        projectPointToScratch(viewProjectionMatrix, laneX - COIN_RADIUS, centerY, gateZ, viewWidth, viewHeight, 1);
        projectPointToScratch(viewProjectionMatrix, laneX + COIN_RADIUS, centerY, gateZ, viewWidth, viewHeight, 2);
        projectPointToScratch(viewProjectionMatrix, laneX, centerY + COIN_RADIUS, gateZ, viewWidth, viewHeight, 3);
        projectPointToScratch(viewProjectionMatrix, laneX, centerY - COIN_RADIUS, gateZ, viewWidth, viewHeight, 4);

        const projectedWidth = Math.abs(projectionScratchX[2] - projectionScratchX[1]);
        const projectedHeight = Math.abs(projectionScratchY[4] - projectionScratchY[3]);
        const diameter = Math.min(116, Math.max(42, Math.min(projectedWidth, projectedHeight) * 1.06));
        const projection = projections[index];
        projection.x = projectionScratchX[0];
        projection.y = projectionScratchY[0];
        projection.width = diameter;
        projection.height = diameter;
        projection.fontSize = Math.min(34, Math.max(13, diameter * 0.36));
        projection.visible = isGateActive &&
          projectionScratchVisible[0] === 1 &&
          projectionScratchW[1] > 0 &&
          projectionScratchW[2] > 0 &&
          projectionScratchW[3] > 0 &&
          projectionScratchW[4] > 0;
      }
      return projections;
    },

    dispose(): void {
      if (disposed) return;
      disposed = true;
      if (typeof window !== "undefined") {
        window.removeEventListener("resize", handleResize);
        window.removeEventListener("orientationchange", handleResize);
      }
      resizeObserver?.disconnect();
      for (let index = 0; index < allMeshes.length; index += 1) {
        gl.deleteBuffer(allMeshes[index]!.buffer);
      }
      gl.deleteProgram(program);
    },
  };
}
