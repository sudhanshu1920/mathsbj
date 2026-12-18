import { computeRoadCurveOffsetX } from "@/lib/mcqCarDynamics";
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
  /** World-space Z of the coin for accurate occlusion layering against the player car. */
  depthZ?: number;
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
  /** Gentle horizon curvature coefficient mirrored in both WebGL and coin projection. */
  curveAmount?: number;
  /** Camera micro-shake offsets in world units for impact & overdrive feedback. */
  shakeX?: number;
  shakeY?: number;
  /** Body roll angle in radians derived from lateral acceleration. */
  bodyRoll?: number;
  /** Active environment theme index (0..4). */
  themeIndex?: number;
  /** Next environment theme index during smooth cross-fade. */
  targetThemeIndex?: number;
  /** Cross-fade progress between themeIndex and targetThemeIndex (0..1). */
  themeMix?: number;
}

export interface MCQCarAnchor {
  x: number;
  y: number;
  width: number;
  height: number;
  visible: boolean;
  /** Screen-space horizon Y derived from the same camera matrix so the backdrop aligns cleanly. */
  horizonY?: number;
  /** Screen-space vanishing-point X derived from the same camera matrix. */
  vanishingX?: number;
}

export interface MCQ3DSceneCallbacks {
  onContextLost?: () => void;
  onContextRestored?: () => void;
}

export interface MCQ3DScene {
  render(frame: MCQ3DRenderFrame): MCQGateProjection[];
  dispose(): void;
  isContextLost?: () => boolean;
}

interface Mesh {
  buffer: WebGLBuffer;
  vertexCount: number;
}

const NORMAL_TINT: Color = [1, 1, 1];
const CAR_UNDERGLOW_TINT: Color = [0.22, 0.86, 1.0];
const CAR_CORRECT_UNDERGLOW_TINT: Color = [0.24, 1.0, 0.58];
const CAR_WRONG_UNDERGLOW_TINT: Color = [1.0, 0.24, 0.34];
const COIN_IDLE_TINT: Color = [1.0, 0.92, 0.45];
const FLOATS_PER_VERTEX = 9;
const BYTES_PER_VERTEX = FLOATS_PER_VERTEX * Float32Array.BYTES_PER_ELEMENT;
const MAX_RENDER_PIXEL_RATIO = 1.5;
const MIN_ADAPTIVE_RENDER_SCALE = 0.72;
const CAMERA_BASE_EYE: Point3 = [0, 3.45, 7.2];
const CAMERA_BASE_TARGET: Point3 = [0, 0.92, -4.85];
const COIN_CENTER_Y = 0.92;
const COIN_RADIUS = 0.62;
const LANE_CENTER_SPACING = Math.abs(MCQ_GAME_LANE_X[1] - MCQ_GAME_LANE_X[0]);
const CAR_ANCHOR_SPRITE_ASPECT = 220 / 360;
const ROAD_CENTER_Z = -24;
const ROAD_DEPTH = 96;
const TUNNEL_PORTAL_Z = -22;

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
    "uniform float uCurveAmount;",
    "uniform float uModelZ;",
    "varying vec3 vNormal;",
    "varying vec3 vColor;",
    "varying float vDepth;",
    "varying float vWorldZ;",
    "void main() {",
    "  float worldZ = aPosition.z + uModelZ;",
    "  float distanceAhead = max(0.0, 2.0 - worldZ);",
    "  float curveOffset = uCurveAmount * distanceAhead * distanceAhead * 0.0042;",
    "  vec3 curvedPos = vec3(aPosition.x + curveOffset, aPosition.y, aPosition.z);",
    "  vec4 clipPosition = uMvp * vec4(curvedPos, 1.0);",
    "  gl_Position = clipPosition;",
    "  vNormal = aNormal;",
    "  vColor = aColor;",
    "  vDepth = clipPosition.w;",
    "  vWorldZ = worldZ;",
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
    "uniform float uSpeedEnergy;",
    "uniform float uPulsePhase;",
    "varying vec3 vNormal;",
    "varying vec3 vColor;",
    "varying float vDepth;",
    "varying float vWorldZ;",
    "void main() {",
    "  float diffuse = max(dot(normalize(vNormal), normalize(uLightDirection)), 0.0);",
    "  float lighting = mix(0.46 + diffuse * 0.54, 1.0, uEmissive);",
    "  vec3 litColor = vColor * uTint * lighting;",
    "  float roadSheen = (1.0 - uEmissive) * max(0.0, vNormal.y) * max(0.0, vNormal.y);",
    "  float sweep = 0.55 + 0.45 * sin(vWorldZ * 0.48 + uPulsePhase);",
    "  litColor += uFogColor * roadSheen * (0.06 + uSpeedEnergy * 0.14) * sweep;",
    "  float fogRange = max(0.001, uFogFar - uFogNear);",
    "  float fogFactor = clamp((vDepth - uFogNear) / fogRange, 0.0, 1.0);",
    "  litColor = mix(litColor, uFogColor, fogFactor * (1.0 - uEmissive * 0.45));",
    "  float fadeStart = uFogNear + fogRange * 0.58;",
    "  float alphaFade = 1.0 - clamp((vDepth - fadeStart) / max(0.001, uFogFar - fadeStart), 0.0, 1.0);",
    "  gl_FragColor = vec4(litColor, uOpacity * alphaFade);",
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

const projectionScratchX = new Float32Array(6);
const projectionScratchY = new Float32Array(6);
const projectionScratchW = new Float32Array(6);
const projectionScratchVisible = new Uint8Array(6);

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

function addArchRing(
  builder: MeshBuilder,
  z: number,
  radiusX: number,
  radiusY: number,
  thickness: number,
  depth: number,
  color: Color,
  segments = 14,
): void {
  for (let index = 0; index < segments; index += 1) {
    const thetaA = (index / segments) * Math.PI;
    const thetaB = ((index + 1) / segments) * Math.PI;
    const midTheta = (thetaA + thetaB) * 0.5;
    const ax = Math.cos(thetaA) * radiusX;
    const ay = Math.sin(thetaA) * radiusY;
    const bx = Math.cos(thetaB) * radiusX;
    const by = Math.sin(thetaB) * radiusY;
    const segLen = Math.hypot(bx - ax, by - ay);
    const centerX = Math.cos(midTheta) * radiusX;
    const centerY = Math.sin(midTheta) * radiusY;
    const w = Math.max(thickness, segLen * 0.92);
    const h = Math.max(thickness, Math.abs(by - ay) + thickness * 0.72);
    builder.addBox(centerX, centerY + 0.08, z, w, h, depth, color);
  }
}

function addSegmentedBoxZ(
  builder: MeshBuilder,
  centerX: number,
  centerY: number,
  zStart: number,
  zEnd: number,
  width: number,
  height: number,
  color: Color,
  segmentLength = 6,
): void {
  const minZ = Math.min(zStart, zEnd);
  const maxZ = Math.max(zStart, zEnd);
  const span = maxZ - minZ;
  const count = Math.max(1, Math.ceil(span / segmentLength));
  const step = span / count;
  for (let i = 0; i < count; i += 1) {
    const cz = minZ + (i + 0.5) * step;
    builder.addBox(centerX, centerY, cz, width, height, step + 0.04, color);
  }
}

function buildWorldMesh(theme: MCQ3DEnvironmentTheme): MeshBuilder {
  const builder = new MeshBuilder();
  const zMin = ROAD_CENTER_Z - ROAD_DEPTH / 2;
  const zMax = ROAD_CENTER_Z + ROAD_DEPTH / 2;
  // Subdivided road geometry curves smoothly with the vertex shader horizon bend.
  addSegmentedBoxZ(builder, 0, -0.18, zMin, zMax, 9.8, 0.2, theme.road, 6);
  addSegmentedBoxZ(builder, 0, -0.184, zMin, zMax, 8.5, 0.204, [0.068, 0.095, 0.155], 6);

  // Subtle wet-highway reflection sheen strips along the four racing lanes.
  addSegmentedBoxZ(builder, -3.45, -0.072, zMin + 1, zMax - 1, 1.35, 0.012, [0.11, 0.24, 0.44], 6);
  addSegmentedBoxZ(builder, -1.15, -0.072, zMin + 1, zMax - 1, 1.35, 0.012, [0.09, 0.18, 0.34], 6);
  addSegmentedBoxZ(builder, 1.15, -0.072, zMin + 1, zMax - 1, 1.35, 0.012, [0.09, 0.18, 0.34], 6);
  addSegmentedBoxZ(builder, 3.45, -0.072, zMin + 1, zMax - 1, 1.35, 0.012, [0.11, 0.24, 0.44], 6);

  // Outer road decks and glowing neon blue highway edge strips.
  addSegmentedBoxZ(builder, -4.82, -0.065, zMin, zMax, 0.24, 0.06, theme.rail, 6);
  addSegmentedBoxZ(builder, 4.82, -0.065, zMin, zMax, 0.24, 0.06, theme.rail, 6);
  addSegmentedBoxZ(builder, -4.66, -0.052, zMin, zMax, 0.09, 0.026, theme.roadGlow, 6);
  addSegmentedBoxZ(builder, 4.66, -0.052, zMin, zMax, 0.09, 0.026, theme.roadGlow, 6);

  for (const side of [-1, 1]) {
    addSegmentedBoxZ(builder, side * 5.14, 0.04, zMin + 1, zMax - 1, 0.14, 0.48, theme.rail, 6);
    addSegmentedBoxZ(builder, side * 5.14, 0.30, zMin + 1, zMax - 1, 0.12, 0.065, theme.railGlow, 6);
    addSegmentedBoxZ(builder, side * 5.24, 0.13, zMin + 1, zMax - 1, 0.045, 0.055, theme.railGlow, 6);
  }

  // Real 3D Neon Tunnel housing anchored to the WebGL highway (matches every aspect ratio & curve).
  const tunnelShell: Color = [0.09, 0.14, 0.32];
  addArchRing(builder, TUNNEL_PORTAL_Z, 5.75, 4.15, 0.56, 1.35, tunnelShell, 16);
  addArchRing(builder, TUNNEL_PORTAL_Z - 3.6, 5.52, 3.92, 0.44, 0.9, tunnelShell, 14);
  for (const side of [-1, 1]) {
    addSegmentedBoxZ(builder, side * 5.58, 1.05, TUNNEL_PORTAL_Z - 36, TUNNEL_PORTAL_Z, 0.62, 2.2, [0.06, 0.10, 0.24], 6);
  }
  return builder;
}

function buildTunnelGlowMesh(): MeshBuilder {
  const builder = new MeshBuilder();
  const pureWhite: Color = [1, 1, 1];
  const innerRibs = [
    { z: TUNNEL_PORTAL_Z + 0.62, rx: 5.72, ry: 4.12, t: 0.22 },
    { z: TUNNEL_PORTAL_Z + 0.15, rx: 5.42, ry: 3.82, t: 0.18 },
    { z: TUNNEL_PORTAL_Z - 4.0, rx: 5.38, ry: 3.74, t: 0.16 },
    { z: TUNNEL_PORTAL_Z - 8.5, rx: 5.34, ry: 3.68, t: 0.15 },
    { z: TUNNEL_PORTAL_Z - 13.5, rx: 5.30, ry: 3.62, t: 0.14 },
    { z: TUNNEL_PORTAL_Z - 19.0, rx: 5.28, ry: 3.56, t: 0.14 },
    { z: TUNNEL_PORTAL_Z - 25.0, rx: 5.26, ry: 3.52, t: 0.14 },
    { z: TUNNEL_PORTAL_Z - 32.0, rx: 5.24, ry: 3.48, t: 0.14 },
    { z: TUNNEL_PORTAL_Z - 40.0, rx: 5.24, ry: 3.45, t: 0.16 },
  ];
  for (const rib of innerRibs) {
    addArchRing(builder, rib.z, rib.rx, rib.ry, rib.t, 0.26, pureWhite, 14);
  }
  // Glowing apex beacon diamond crowning the tunnel entrance.
  builder.addBox(0, 4.15, TUNNEL_PORTAL_Z + 0.72, 0.62, 0.62, 0.28, pureWhite);
  return builder;
}

function buildScrollingMesh(theme: MCQ3DEnvironmentTheme): MeshBuilder {
  const builder = new MeshBuilder();
  const laneSeparators = [-2.30, 0, 2.30];
  // Every pattern repeats cleanly modulo 8 world units so scrolling wraps seamlessly.
  for (let z = -60; z <= 20; z += 2.0) {
    const segmentIndex = Math.trunc((z + 60) / 2);
    // Crisp yellow-and-black alternating rumble curbs along both highway edges.
    const curbColor = segmentIndex % 2 === 0 ? theme.curbPrimary : theme.curbSecondary;
    for (const side of [-1, 1]) {
      builder.addBox(side * 4.44, -0.056, z, 0.34, 0.06, 1.88, curbColor);
    }
  }

  for (let z = -56; z <= 20; z += 4.0) {
    for (const x of laneSeparators) {
      builder.addBox(x, -0.060, z, 0.08, 0.024, 2.0, theme.laneDash);
      builder.addBox(x, -0.048, z, 0.14, 0.018, 0.42, theme.roadGlow);
    }

    // Blue neon chevron barrier panels scrolling along both guardrails.
    for (const side of [-1, 1]) {
      const panelX = side * 5.02;
      builder.addBox(panelX, 0.46, z + 0.6, 0.09, 0.62, 1.24, theme.rail);
      builder.addBox(panelX - side * 0.055, 0.56, z + 0.62, 0.04, 0.14, 0.72, theme.railGlow);
      builder.addBox(panelX - side * 0.055, 0.36, z + 0.62, 0.04, 0.14, 0.72, theme.railGlow);
      builder.addBox(side * 4.62, -0.048, z + 1.0, 0.12, 0.032, 1.25, theme.curbPrimary);
    }
  }

  for (let z = -22; z <= 18; z += 8) {
    for (const side of [-1, 1]) {
      const x = side * 5.48;
      builder.addBox(x, 0.68, z, 0.10, 1.38, 0.10, theme.rail);
      builder.addBox(x - side * 0.08, 1.18, z + 0.04, 0.12, 0.22, 0.12, theme.curbPrimary);
    }
  }
  // Overhead neon speed gantries rushing past for visceral KM/H arcade sensation.
  for (let z = -54; z <= 14; z += 16) {
    for (const side of [-1, 1]) {
      builder.addBox(side * 5.56, 2.25, z, 0.18, 4.4, 0.22, theme.rail);
    }
    builder.addBox(0, 4.42, z, 11.3, 0.18, 0.26, theme.railGlow);
    builder.addBox(0, 4.30, z + 0.08, 8.8, 0.08, 0.16, theme.tunnelGlow);
  }
  return builder;
}

function buildCarUnderglowMesh(): MeshBuilder {
  const builder = new MeshBuilder();
  const glow: Color = [0.28, 0.88, 1.0];
  builder.addBox(0, -0.058, 0.10, 1.08, 0.014, 2.24, glow);
  builder.addBox(0, -0.052, 1.08, 0.88, 0.014, 0.36, glow);
  return builder;
}

function buildGlowMesh(): MeshBuilder {
  const builder = new MeshBuilder();
  const pureWhite: Color = [1, 1, 1];
  const zMin = ROAD_CENTER_Z - ROAD_DEPTH / 2;
  const zMax = ROAD_CENTER_Z + ROAD_DEPTH / 2;
  // Subdivided additive neon strips tinted smoothly by the live rotating theme.
  addSegmentedBoxZ(builder, 0, -0.03, zMin, zMax, 0.075, 0.014, pureWhite, 6);
  addSegmentedBoxZ(builder, -4.66, -0.03, zMin, zMax, 0.10, 0.014, pureWhite, 6);
  addSegmentedBoxZ(builder, 4.66, -0.03, zMin, zMax, 0.10, 0.014, pureWhite, 6);
  addSegmentedBoxZ(builder, -5.14, 0.33, zMin + 1, zMax - 1, 0.08, 0.025, pureWhite, 6);
  addSegmentedBoxZ(builder, 5.14, 0.33, zMin + 1, zMax - 1, 0.08, 0.025, pureWhite, 6);
  return builder;
}

function buildCoinHaloMesh(): MeshBuilder {
  const builder = new MeshBuilder();
  const glowOuter: Color = [1.0, 0.76, 0.12];
  const glowInner: Color = [1.0, 0.92, 0.45];
  builder.addFlatDiscY(0, -0.042, 0, 0.74, glowOuter, 20);
  builder.addFlatDiscY(0, -0.036, 0, 0.46, glowInner, 16);
  return builder;
}

const carAnchorProjScratch = new Float32Array(16);
const carAnchorViewScratch = new Float32Array(16);
const carAnchorVpScratch = new Float32Array(16);

interface CameraRig {
  eyeX: number;
  eyeY: number;
  eyeZ: number;
  targetX: number;
  targetY: number;
  targetZ: number;
  verticalFovRadians: number;
}

/** Single shared camera rig used by WebGL rendering, car anchor, and backdrop horizon alignment. */
function computeMCQCameraRig(
  carX: number,
  aspect: number,
  speedMultiplier: number,
  boosting: boolean,
  reducedMotion: boolean,
  steerAngle: number,
  activeElapsedMs: number,
): CameraRig {
  const safeCarX = Number.isFinite(carX) ? carX : 0;
  const safeSteerAngle = Number.isFinite(steerAngle)
    ? Math.max(-0.28, Math.min(0.28, steerAngle))
    : 0;
  const safeSpeed = Number.isFinite(speedMultiplier)
    ? Math.min(MCQ_GAME_MAX_SPEED_MULTIPLIER, Math.max(1, speedMultiplier))
    : 1;
  const safeElapsed = Number.isFinite(activeElapsedMs) ? Math.max(0, activeElapsedMs) : 0;
  const speedFovKick = getMCQ3DSpeedFovKickDegrees(safeSpeed, boosting, reducedMotion);
  const verticalFovRadians = (getMCQ3DVerticalFovDegrees(aspect, speedFovKick) * Math.PI) / 180;
  const cameraFollowX = safeCarX * 0.22;
  const cameraSwayX = reducedMotion ? 0 : Math.sin(safeElapsed * 0.0017) * 0.03;
  const cameraBobY = reducedMotion
    ? 0
    : Math.sin(safeElapsed * 0.0042) * (0.010 + (boosting ? 0.016 : 0));
  const cameraBoostZ = reducedMotion ? 0 : (safeSpeed - 1) * 0.035;
  return {
    eyeX: cameraFollowX + cameraSwayX + (reducedMotion ? 0 : safeSteerAngle * 0.22),
    eyeY: CAMERA_BASE_EYE[1] + cameraBobY,
    eyeZ: CAMERA_BASE_EYE[2] - cameraBoostZ,
    targetX: cameraFollowX + (reducedMotion ? 0 : safeSteerAngle * 0.34),
    targetY: CAMERA_BASE_TARGET[1] - cameraBobY * 0.45,
    targetZ: CAMERA_BASE_TARGET[2],
    verticalFovRadians,
  };
}

/** Pure helper mirroring the live WebGL camera so car sprite, underglow & horizon lock exactly. */
export function projectMCQCarAnchor(
  carX: number,
  viewWidth: number,
  viewHeight: number,
  speedMultiplier = 1,
  boosting = false,
  reducedMotion = false,
  steerAngle = 0,
  activeElapsedMs = 0,
): MCQCarAnchor {
  const safeWidth = Number.isFinite(viewWidth) && viewWidth > 0 ? viewWidth : 320;
  const safeHeight = Number.isFinite(viewHeight) && viewHeight > 0 ? viewHeight : 360;
  const safeCarX = Number.isFinite(carX) ? carX : 0;
  const aspect = safeWidth / safeHeight;
  const rig = computeMCQCameraRig(
    safeCarX,
    aspect,
    speedMultiplier,
    boosting,
    reducedMotion,
    steerAngle,
    activeElapsedMs,
  );
  const safeElapsed = Number.isFinite(activeElapsedMs) ? Math.max(0, activeElapsedMs) : 0;
  const carBounce = reducedMotion ? 0 : Math.sin(safeElapsed * 0.0105) * 0.006;

  setPerspectiveMatrix(carAnchorProjScratch, rig.verticalFovRadians, aspect, 0.1, 120);
  setLookAtMatrix(
    carAnchorViewScratch,
    rig.eyeX, rig.eyeY, rig.eyeZ,
    rig.targetX, rig.targetY, rig.targetZ,
    0, 1, 0,
  );
  multiplyMatrices(carAnchorProjScratch, carAnchorViewScratch, carAnchorVpScratch);

  projectPointToScratch(carAnchorVpScratch, safeCarX, -0.02 + carBounce, MCQ_GAME_CAR_CENTER_Z + 0.85, safeWidth, safeHeight, 0);
  projectPointToScratch(carAnchorVpScratch, safeCarX - 0.72, 0.2 + carBounce, MCQ_GAME_CAR_CENTER_Z + 0.85, safeWidth, safeHeight, 1);
  projectPointToScratch(carAnchorVpScratch, safeCarX + 0.72, 0.2 + carBounce, MCQ_GAME_CAR_CENTER_Z + 0.85, safeWidth, safeHeight, 2);
  projectPointToScratch(carAnchorVpScratch, rig.targetX, 0, -90, safeWidth, safeHeight, 3);

  const projectedWidth = Math.abs(projectionScratchX[2] - projectionScratchX[1]);
  const width = Math.min(265, Math.max(108, projectedWidth * 1.18));
  const rawHorizonY = projectionScratchVisible[3] === 1 || projectionScratchW[3] > 0.01
    ? projectionScratchY[3]
    : safeHeight * 0.44;
  return {
    x: projectionScratchX[0],
    y: projectionScratchY[0],
    width,
    height: width * CAR_ANCHOR_SPRITE_ASPECT,
    visible: projectionScratchVisible[0] === 1,
    horizonY: Math.max(0, Math.min(safeHeight * 0.62, rawHorizonY)),
    vanishingX: projectionScratchX[3],
  };
}

export function createMCQ3DScene(canvas: HTMLCanvasElement, callbacks?: MCQ3DSceneCallbacks): MCQ3DScene {
  const gl = canvas.getContext("webgl", {
    alpha: true,
    antialias: true,
    depth: true,
    powerPreference: "high-performance",
    preserveDrawingBuffer: false,
  });
  if (!gl) throw new Error("WebGL 1.0 is unavailable");

  const initialEnvironment = MCQ_3D_ENVIRONMENT_THEMES[0];

  interface GLResources {
    program: WebGLProgram;
    positionLocation: number;
    normalLocation: number;
    colorLocation: number;
    mvpLocation: WebGLUniformLocation;
    tintLocation: WebGLUniformLocation;
    opacityLocation: WebGLUniformLocation;
    emissiveLocation: WebGLUniformLocation;
    fogColorLocation: WebGLUniformLocation;
    curveAmountLocation: WebGLUniformLocation;
    modelZLocation: WebGLUniformLocation;
    speedEnergyLocation: WebGLUniformLocation;
    pulsePhaseLocation: WebGLUniformLocation;
    worldMesh: Mesh;
    tunnelGlowMesh: Mesh;
    glowMesh: Mesh;
    scrollingMesh: Mesh;
    carUnderglowMesh: Mesh;
    coinHaloMesh: Mesh;
    allMeshes: Mesh[];
  }

  let viewportWidth = 0;
  let viewportHeight = 0;
  let cssWidth = 0;
  let cssHeight = 0;
  let disposed = false;
  let contextLost = false;
  let blendAdditive = false;
  let depthWriteEnabled = true;

  const initResources = (): GLResources => {
    const nextProgram = createProgram(gl);
    const posLoc = gl.getAttribLocation(nextProgram, "aPosition");
    const normLoc = gl.getAttribLocation(nextProgram, "aNormal");
    const colLoc = gl.getAttribLocation(nextProgram, "aColor");
    const mvpLoc = gl.getUniformLocation(nextProgram, "uMvp");
    const tintLoc = gl.getUniformLocation(nextProgram, "uTint");
    const lightLoc = gl.getUniformLocation(nextProgram, "uLightDirection");
    const opacityLoc = gl.getUniformLocation(nextProgram, "uOpacity");
    const emissiveLoc = gl.getUniformLocation(nextProgram, "uEmissive");
    const fogColLoc = gl.getUniformLocation(nextProgram, "uFogColor");
    const fogNearLoc = gl.getUniformLocation(nextProgram, "uFogNear");
    const fogFarLoc = gl.getUniformLocation(nextProgram, "uFogFar");
    const curveLoc = gl.getUniformLocation(nextProgram, "uCurveAmount");
    const modelZLoc = gl.getUniformLocation(nextProgram, "uModelZ");
    const speedEnergyLoc = gl.getUniformLocation(nextProgram, "uSpeedEnergy");
    const pulsePhaseLoc = gl.getUniformLocation(nextProgram, "uPulsePhase");

    if (
      posLoc < 0 || normLoc < 0 || colLoc < 0 ||
      !mvpLoc || !tintLoc || !lightLoc || !opacityLoc ||
      !emissiveLoc || !fogColLoc || !fogNearLoc || !fogFarLoc ||
      !curveLoc || !modelZLoc || !speedEnergyLoc || !pulsePhaseLoc
    ) {
      gl.deleteProgram(nextProgram);
      throw new Error("Required WebGL shader bindings are unavailable");
    }

    const nextWorldMesh = uploadMesh(gl, buildWorldMesh(initialEnvironment));
    const nextTunnelGlowMesh = uploadMesh(gl, buildTunnelGlowMesh());
    const nextGlowMesh = uploadMesh(gl, buildGlowMesh());
    const nextScrollingMesh = uploadMesh(gl, buildScrollingMesh(initialEnvironment));
    const nextCarUnderglowMesh = uploadMesh(gl, buildCarUnderglowMesh());
    const nextCoinHaloMesh = uploadMesh(gl, buildCoinHaloMesh());
    const nextAllMeshes = [
      nextWorldMesh, nextTunnelGlowMesh, nextGlowMesh, nextScrollingMesh, nextCarUnderglowMesh, nextCoinHaloMesh,
    ];

    gl.useProgram(nextProgram);
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.disable(gl.CULL_FACE);
    gl.clearColor(0, 0, 0, 0);
    gl.uniform3f(lightLoc, -0.38, 0.88, 0.42);
    gl.uniform1f(fogNearLoc, 22);
    gl.uniform1f(fogFarLoc, 76);
    gl.uniform3f(fogColLoc, ...initialEnvironment.fog);
    gl.uniform1f(curveLoc, 0);
    gl.uniform1f(modelZLoc, 0);
    gl.uniform1f(speedEnergyLoc, 0);
    gl.uniform1f(pulsePhaseLoc, 0);
    blendAdditive = false;
    depthWriteEnabled = true;

    return {
      program: nextProgram,
      positionLocation: posLoc,
      normalLocation: normLoc,
      colorLocation: colLoc,
      mvpLocation: mvpLoc,
      tintLocation: tintLoc,
      opacityLocation: opacityLoc,
      emissiveLocation: emissiveLoc,
      fogColorLocation: fogColLoc,
      curveAmountLocation: curveLoc,
      modelZLocation: modelZLoc,
      speedEnergyLocation: speedEnergyLoc,
      pulsePhaseLocation: pulsePhaseLoc,
      worldMesh: nextWorldMesh,
      tunnelGlowMesh: nextTunnelGlowMesh,
      glowMesh: nextGlowMesh,
      scrollingMesh: nextScrollingMesh,
      carUnderglowMesh: nextCarUnderglowMesh,
      coinHaloMesh: nextCoinHaloMesh,
      allMeshes: nextAllMeshes,
    };
  };

  let resources = initResources();
  // Cap initial resolution slightly on high-DPR tablets so WebGL stays locked at 60fps.
  let adaptiveRenderScale = typeof window !== "undefined" && (window.devicePixelRatio || 1) >= 2 ? 0.85 : 1;
  let lastRenderTimestamp = 0;
  let smoothedFrameMs = 16.7;
  let lastQualityAdjustmentAt = 0;

  const applyCanvasResolution = () => {
    if (contextLost) return;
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

  const handleContextLost = (event: Event) => {
    event.preventDefault();
    contextLost = true;
    callbacks?.onContextLost?.();
  };

  const handleContextRestored = () => {
    if (disposed) return;
    try {
      resources = initResources();
      contextLost = false;
      viewportWidth = 0;
      viewportHeight = 0;
      applyCanvasResolution();
      callbacks?.onContextRestored?.();
    } catch {
      contextLost = true;
      callbacks?.onContextLost?.();
    }
  };

  canvas.addEventListener("webglcontextlost", handleContextLost);
  canvas.addEventListener("webglcontextrestored", handleContextRestored);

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
  const projections = MCQ_GAME_LANE_X.map(() => ({
    x: 0,
    y: 0,
    width: 0,
    height: 0,
    fontSize: 0,
    visible: false,
    depthZ: MCQ_GAME_GATE_START_Z,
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
    modelZ = 0,
    curve = 0,
  ) => {
    setRenderState(additive, writeDepth);
    gl.bindBuffer(gl.ARRAY_BUFFER, mesh.buffer);
    gl.enableVertexAttribArray(resources.positionLocation);
    gl.enableVertexAttribArray(resources.normalLocation);
    gl.enableVertexAttribArray(resources.colorLocation);
    gl.vertexAttribPointer(resources.positionLocation, 3, gl.FLOAT, false, BYTES_PER_VERTEX, 0);
    gl.vertexAttribPointer(resources.normalLocation, 3, gl.FLOAT, false, BYTES_PER_VERTEX, 3 * Float32Array.BYTES_PER_ELEMENT);
    gl.vertexAttribPointer(resources.colorLocation, 3, gl.FLOAT, false, BYTES_PER_VERTEX, 6 * Float32Array.BYTES_PER_ELEMENT);
    gl.uniformMatrix4fv(resources.mvpLocation, false, mvp);
    gl.uniform3f(resources.tintLocation, tint[0], tint[1], tint[2]);
    gl.uniform1f(resources.opacityLocation, opacity);
    gl.uniform1f(resources.emissiveLocation, emissive);
    gl.uniform1f(resources.modelZLocation, modelZ);
    gl.uniform1f(resources.curveAmountLocation, curve);
    gl.drawArrays(gl.TRIANGLES, 0, mesh.vertexCount);
  };

  const blendedFog: [number, number, number] = [0, 0, 0];
  const blendedRoadGlow: [number, number, number] = [0, 0, 0];
  const blendedTunnelGlow: [number, number, number] = [0, 0, 0];
  const mixColorInto = (out: [number, number, number], a: Color, b: Color, t: number) => {
    out[0] = a[0] + (b[0] - a[0]) * t;
    out[1] = a[1] + (b[1] - a[1]) * t;
    out[2] = a[2] + (b[2] - a[2]) * t;
  };

  return {
    isContextLost(): boolean {
      return contextLost;
    },

    render(frame: MCQ3DRenderFrame): MCQGateProjection[] {
      if (disposed) return [];
      const activeElapsedMs = Number.isFinite(frame.activeElapsedMs) ? Math.max(0, frame.activeElapsedMs) : 0;
      const renderTimestamp = typeof performance !== "undefined" && typeof performance.now === "function"
        ? performance.now()
        : activeElapsedMs;
      if (!contextLost) updateAdaptiveQuality(renderTimestamp);

      if (cssWidth <= 0 || cssHeight <= 0) measureCanvasCssSize();
      const viewWidth = cssWidth || 320;
      const viewHeight = cssHeight || 360;

      const safeCarX = Number.isFinite(frame.carX) ? frame.carX : 0;
      const safeSteerAngle = Number.isFinite(frame.steerAngle)
        ? Math.max(-0.28, Math.min(0.28, frame.steerAngle))
        : 0;
      const safeSpeedMultiplier = typeof frame.speedMultiplier === "number" && Number.isFinite(frame.speedMultiplier)
        ? Math.min(MCQ_GAME_MAX_SPEED_MULTIPLIER, Math.max(1, frame.speedMultiplier))
        : 1;
      const boosting = frame.boosting === true;
      const reducedMotion = frame.reducedMotion === true;
      const aspect = viewWidth / viewHeight;
      const rig = computeMCQCameraRig(
        safeCarX,
        aspect,
        safeSpeedMultiplier,
        boosting,
        reducedMotion,
        safeSteerAngle,
        activeElapsedMs,
      );
      const shakeWorldX = reducedMotion || !Number.isFinite(frame.shakeX) ? 0 : (frame.shakeX ?? 0) * 0.014;
      const shakeWorldY = reducedMotion || !Number.isFinite(frame.shakeY) ? 0 : (frame.shakeY ?? 0) * 0.014;
      const curveAmount = reducedMotion || !Number.isFinite(frame.curveAmount) ? 0 : Math.max(-0.4, Math.min(0.4, frame.curveAmount ?? 0));
      const speedEnergy = Math.min(1, Math.max(0, (safeSpeedMultiplier - 1) / (MCQ_GAME_MAX_SPEED_MULTIPLIER - 1)) + (boosting ? 0.25 : 0));

      setPerspectiveMatrix(projectionMatrix, rig.verticalFovRadians, aspect, 0.1, 120);
      setLookAtMatrix(
        viewMatrix,
        rig.eyeX + shakeWorldX, rig.eyeY + shakeWorldY, rig.eyeZ,
        rig.targetX + shakeWorldX * 0.65, rig.targetY + shakeWorldY * 0.65, rig.targetZ,
        0, 1, 0,
      );
      multiplyMatrices(projectionMatrix, viewMatrix, viewProjectionMatrix);

      const themeCount = MCQ_3D_ENVIRONMENT_THEMES.length;
      const fromIndex = Number.isInteger(frame.themeIndex) ? (((frame.themeIndex ?? 0) % themeCount) + themeCount) % themeCount : 0;
      const toIndex = Number.isInteger(frame.targetThemeIndex) ? (((frame.targetThemeIndex ?? fromIndex) % themeCount) + themeCount) % themeCount : fromIndex;
      const themeMix = typeof frame.themeMix === "number" && Number.isFinite(frame.themeMix)
        ? Math.min(1, Math.max(0, frame.themeMix))
        : 0;
      const themeA = MCQ_3D_ENVIRONMENT_THEMES[fromIndex]!;
      const themeB = MCQ_3D_ENVIRONMENT_THEMES[toIndex]!;
      mixColorInto(blendedFog, themeA.fog, themeB.fog, themeMix);
      mixColorInto(blendedRoadGlow, themeA.roadGlow, themeB.roadGlow, themeMix);
      mixColorInto(blendedTunnelGlow, themeA.tunnelGlow, themeB.tunnelGlow, themeMix);

      const fallbackGateZ = Number.isFinite(frame.gateZ) ? frame.gateZ : MCQ_GAME_GATE_START_Z;
      const selectedLane = typeof frame.selectedLane === "number" && Number.isInteger(frame.selectedLane)
        ? frame.selectedLane
        : null;
      const feedback = frame.feedback === "correct" || frame.feedback === "wrong" ? frame.feedback : null;
      const selectedPulse = reducedMotion ? 1.045 : 1.045 + Math.sin(activeElapsedMs * 0.012) * 0.018;
      const gateZs = frame.gateZs;
      const gateActive = frame.gateActive;

      if (!contextLost) {
        gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
        gl.useProgram(resources.program);
        gl.uniform1f(resources.opacityLocation, 1);
        gl.uniform1f(resources.emissiveLocation, 0);
        gl.uniform3f(resources.fogColorLocation, blendedFog[0], blendedFog[1], blendedFog[2]);
        gl.uniform1f(resources.speedEnergyLocation, speedEnergy);
        gl.uniform1f(resources.pulsePhaseLocation, (frame.scrollOffset || 0) * 1.15);

        drawMesh(resources.worldMesh, viewProjectionMatrix, NORMAL_TINT, 1, 0, false, true, 0, curveAmount);
        drawMesh(resources.glowMesh, viewProjectionMatrix, blendedRoadGlow, 0.48, 1, true, false, 0, curveAmount);
        drawMesh(resources.tunnelGlowMesh, viewProjectionMatrix, blendedTunnelGlow, boosting ? 0.94 : 0.80, 1, true, false, 0, curveAmount);

        const safeScrollOffset = Number.isFinite(frame.scrollOffset)
          ? ((frame.scrollOffset % 8) + 8) % 8
          : 0;
        setTranslationMatrix(modelMatrix, 0, 0, safeScrollOffset);
        multiplyMatrices(viewProjectionMatrix, modelMatrix, mvpMatrix);
        drawMesh(resources.scrollingMesh, mvpMatrix, NORMAL_TINT, 1, 0, false, true, safeScrollOffset, curveAmount);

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
          let haloTint: Color = COIN_IDLE_TINT;
          if (isSelected && feedback === "correct") {
            haloTint = CAR_CORRECT_UNDERGLOW_TINT;
          } else if (isSelected && feedback === "wrong") {
            haloTint = CAR_WRONG_UNDERGLOW_TINT;
          }
          const curvedCoinX = MCQ_GAME_LANE_X[index] + computeRoadCurveOffsetX(curveAmount, resolvedGateZ);
          setScaledTranslationMatrix(
            scaledModelMatrix,
            curvedCoinX,
            coinBob,
            resolvedGateZ,
            coinScale,
            coinScale,
            coinScale,
          );
          multiplyMatrices(viewProjectionMatrix, scaledModelMatrix, mvpMatrix);
          drawMesh(resources.coinHaloMesh, mvpMatrix, haloTint, isSelected ? 0.85 : 0.56, 1, true, false, 0, 0);
        }

        const carBounce = reducedMotion ? 0 : Math.sin(activeElapsedMs * 0.0105) * 0.006;
        const carRoll = reducedMotion
          ? 0
          : Math.max(-0.11, Math.min(0.11, typeof frame.bodyRoll === "number" && Number.isFinite(frame.bodyRoll) ? frame.bodyRoll : -safeSteerAngle * 0.22));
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
          resources.carUnderglowMesh,
          mvpMatrix,
          activeUnderglowTint,
          Math.max(0.42, underglowPulse + (feedback ? 0.2 : 0) + (boosting ? 0.14 : 0)),
          1,
          true,
          false,
          0,
          0,
        );
      }

      // Labels mirror each circular golden coin's exact curved 3D center and non-overlapping diameter.
      for (let index = 0; index < MCQ_GAME_LANE_X.length; index += 1) {
        const rawGateZ = gateZs?.[index];
        const gateZ = typeof rawGateZ === "number" && Number.isFinite(rawGateZ) ? rawGateZ : fallbackGateZ;
        const curveOffset = computeRoadCurveOffsetX(curveAmount, gateZ);
        const laneX = MCQ_GAME_LANE_X[index] + curveOffset;
        const isGateActive = gateActive?.[index] !== false;
        const coinBob = reducedMotion ? 0 : Math.sin(activeElapsedMs * 0.0052 + index * 1.1) * 0.045;
        const centerY = COIN_CENTER_Y + coinBob;
        const adjacentLaneX = index < MCQ_GAME_LANE_X.length - 1
          ? laneX + LANE_CENTER_SPACING
          : laneX - LANE_CENTER_SPACING;

        projectPointToScratch(viewProjectionMatrix, laneX, centerY, gateZ, viewWidth, viewHeight, 0);
        projectPointToScratch(viewProjectionMatrix, laneX - COIN_RADIUS, centerY, gateZ, viewWidth, viewHeight, 1);
        projectPointToScratch(viewProjectionMatrix, laneX + COIN_RADIUS, centerY, gateZ, viewWidth, viewHeight, 2);
        projectPointToScratch(viewProjectionMatrix, laneX, centerY + COIN_RADIUS, gateZ, viewWidth, viewHeight, 3);
        projectPointToScratch(viewProjectionMatrix, laneX, centerY - COIN_RADIUS, gateZ, viewWidth, viewHeight, 4);
        projectPointToScratch(viewProjectionMatrix, adjacentLaneX, centerY, gateZ, viewWidth, viewHeight, 5);

        const projectedWidth = Math.abs(projectionScratchX[2] - projectionScratchX[1]);
        const projectedHeight = Math.abs(projectionScratchY[4] - projectionScratchY[3]);
        const adjacentSpacingPx = projectionScratchVisible[5] === 1 || projectionScratchW[5] > 0.01
          ? Math.abs(projectionScratchX[5] - projectionScratchX[0])
          : Number.POSITIVE_INFINITY;
        const maxLaneFitDiameter = adjacentSpacingPx * 0.90;
        const rawDiameter = Math.min(projectedWidth, projectedHeight) * 1.06;
        const diameter = Math.min(116, maxLaneFitDiameter, Math.max(24, rawDiameter));
        const projection = projections[index];
        projection.x = projectionScratchX[0];
        projection.y = projectionScratchY[0];
        projection.width = diameter;
        projection.height = diameter;
        projection.fontSize = Math.min(34, Math.max(11, diameter * 0.36));
        projection.depthZ = gateZ;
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
      canvas.removeEventListener("webglcontextlost", handleContextLost);
      canvas.removeEventListener("webglcontextrestored", handleContextRestored);
      if (typeof window !== "undefined") {
        window.removeEventListener("resize", handleResize);
        window.removeEventListener("orientationchange", handleResize);
      }
      resizeObserver?.disconnect();
      if (!contextLost) {
        for (let index = 0; index < resources.allMeshes.length; index += 1) {
          gl.deleteBuffer(resources.allMeshes[index]!.buffer);
        }
        gl.deleteProgram(resources.program);
      }
    },
  };
}
