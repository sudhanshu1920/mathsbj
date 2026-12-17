import {
  MCQ_GAME_CAR_CENTER_Z,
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

const LANE_ACCENTS: readonly Color[] = [
  [0.18, 0.78, 1.0],
  [0.68, 0.52, 1.0],
  [1.0, 0.66, 0.28],
  [0.20, 0.95, 0.74],
];

const NORMAL_TINT: Color = [1, 1, 1];
const CAR_UNDERGLOW_TINT: Color = [0.32, 0.92, 1.0];
const NITRO_FLAME_TINT: Color = [0.55, 0.95, 1.0];
const SELECTED_TINT: Color = [1.18, 1.24, 1.32];
const SELECTED_CORRECT_TINT: Color = [0.72, 1.32, 0.92];
const SELECTED_WRONG_TINT: Color = [1.34, 0.64, 0.78];
const FLOATS_PER_VERTEX = 9;
const BYTES_PER_VERTEX = FLOATS_PER_VERTEX * Float32Array.BYTES_PER_ELEMENT;
const MAX_RENDER_PIXEL_RATIO = 1.5;
const MIN_ADAPTIVE_RENDER_SCALE = 0.72;
const CAMERA_BASE_EYE: Point3 = [0, 3.45, 7.2];
const CAMERA_BASE_TARGET: Point3 = [0, 0.92, -4.85];

/**
 * Keep a stable 90-degree horizontal field of view across portrait, tablet,
 * and landscape layouts. The car extends toward the camera, so sizing from a
 * fixed vertical FOV can clip its rear corners in wide-but-not-ultrawide views.
 */
const MIN_VERTICAL_FOV_DEGREES = 60;

interface MCQ3DEnvironmentTheme {
  sky: Color; ground: Color; road: Color; rail: Color; railGlow: Color; roadGlow: Color;
  mountainFar: Color; mountainNear: Color; celestial: Color; stars: Color; laneDash: Color;
  treeTrunk: Color; treeLow: Color; treeMid: Color; treeTop: Color;
  fog: Color; city: Color; cityGlow: Color;
}

const MCQ_3D_ENVIRONMENT_THEMES: readonly MCQ3DEnvironmentTheme[] = [
  {
    // Midnight neon circuit remains the initial environment.
    sky: [0.012, 0.022, 0.052], ground: [0.018, 0.075, 0.085], road: [0.055, 0.075, 0.112],
    rail: [0.10, 0.16, 0.25], railGlow: [0.16, 0.85, 1.0], roadGlow: [0.22, 0.90, 1.0],
    mountainFar: [0.030, 0.055, 0.130], mountainNear: [0.040, 0.085, 0.175],
    celestial: [0.75, 0.90, 1.0], stars: [0.55, 0.80, 1.0], laneDash: [0.78, 0.88, 0.96],
    treeTrunk: [0.24, 0.16, 0.12], treeLow: [0.035, 0.28, 0.26],
    treeMid: [0.045, 0.40, 0.34], treeTop: [0.075, 0.54, 0.42],
    fog: [0.025, 0.060, 0.130], city: [0.035, 0.070, 0.145], cityGlow: [0.18, 0.76, 1.0],
  },
  {
    // Neon sunset drive.
    sky: [0.155, 0.038, 0.085], ground: [0.20, 0.070, 0.070], road: [0.105, 0.068, 0.105],
    rail: [0.38, 0.15, 0.16], railGlow: [1.0, 0.50, 0.20], roadGlow: [1.0, 0.40, 0.22],
    mountainFar: [0.28, 0.070, 0.13], mountainNear: [0.44, 0.115, 0.15],
    celestial: [1.0, 0.76, 0.36], stars: [1.0, 0.72, 0.48], laneDash: [0.96, 0.78, 0.64],
    treeTrunk: [0.34, 0.16, 0.09], treeLow: [0.36, 0.17, 0.10],
    treeMid: [0.52, 0.23, 0.10], treeTop: [0.68, 0.32, 0.12],
    fog: [0.32, 0.090, 0.150], city: [0.20, 0.060, 0.125], cityGlow: [1.0, 0.48, 0.26],
  },
  {
    // Arctic ice circuit.
    sky: [0.020, 0.095, 0.205], ground: [0.030, 0.175, 0.255], road: [0.055, 0.115, 0.195],
    rail: [0.14, 0.30, 0.43], railGlow: [0.34, 0.88, 1.0], roadGlow: [0.30, 0.94, 1.0],
    mountainFar: [0.072, 0.205, 0.365], mountainNear: [0.115, 0.33, 0.49],
    celestial: [0.80, 0.95, 1.0], stars: [0.65, 0.89, 1.0], laneDash: [0.76, 0.92, 1.0],
    treeTrunk: [0.18, 0.27, 0.34], treeLow: [0.10, 0.35, 0.47],
    treeMid: [0.17, 0.52, 0.64], treeTop: [0.28, 0.69, 0.80],
    fog: [0.045, 0.170, 0.300], city: [0.040, 0.130, 0.245], cityGlow: [0.38, 0.90, 1.0],
  },
  {
    // Emerald forest circuit.
    sky: [0.010, 0.070, 0.055], ground: [0.020, 0.145, 0.085], road: [0.045, 0.088, 0.070],
    rail: [0.10, 0.24, 0.16], railGlow: [0.20, 0.82, 0.42], roadGlow: [0.20, 0.98, 0.52],
    mountainFar: [0.018, 0.115, 0.078], mountainNear: [0.028, 0.205, 0.120],
    celestial: [0.64, 1.0, 0.74], stars: [0.36, 0.92, 0.62], laneDash: [0.66, 0.90, 0.72],
    treeTrunk: [0.22, 0.16, 0.09], treeLow: [0.020, 0.27, 0.13],
    treeMid: [0.025, 0.41, 0.17], treeTop: [0.045, 0.57, 0.24],
    fog: [0.022, 0.115, 0.085], city: [0.020, 0.105, 0.090], cityGlow: [0.24, 0.95, 0.55],
  },
  {
    // Violet cosmic highway.
    sky: [0.050, 0.016, 0.115], ground: [0.13, 0.032, 0.17], road: [0.070, 0.055, 0.125],
    rail: [0.21, 0.11, 0.33], railGlow: [0.72, 0.39, 0.98], roadGlow: [0.84, 0.38, 1.0],
    mountainFar: [0.115, 0.032, 0.24], mountainNear: [0.21, 0.055, 0.37],
    celestial: [0.95, 0.80, 1.0], stars: [0.77, 0.57, 1.0], laneDash: [0.84, 0.77, 0.98],
    treeTrunk: [0.20, 0.12, 0.27], treeLow: [0.18, 0.075, 0.31],
    treeMid: [0.30, 0.11, 0.46], treeTop: [0.47, 0.19, 0.64],
    fog: [0.105, 0.038, 0.215], city: [0.080, 0.030, 0.175], cityGlow: [0.78, 0.42, 1.0],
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
  // Wide ground/road planes reach well past the horizon so fog blends them into the sky.
  builder.addBox(0, -0.42, -16, 180, 0.18, 104, theme.ground);
  builder.addBox(0, -0.18, -14, 9.6, 0.2, 76, theme.road);
  builder.addBox(0, -0.184, -14, 8.5, 0.204, 76, [0.045, 0.062, 0.095]);

  builder.addBox(-4.76, -0.065, -14, 0.20, 0.06, 76, theme.rail);
  builder.addBox(4.76, -0.065, -14, 0.20, 0.06, 76, theme.rail);
  builder.addBox(-4.61, -0.055, -14, 0.065, 0.022, 76, theme.roadGlow);
  builder.addBox(4.61, -0.055, -14, 0.065, 0.022, 76, theme.roadGlow);

  for (const side of [-1, 1]) {
    builder.addBox(side * 5.08, 0.02, -14, 0.13, 0.42, 73, theme.rail);
    builder.addBox(side * 5.08, 0.25, -14, 0.10, 0.055, 73, theme.railGlow);
    builder.addBox(side * 5.08, -0.13, -14, 0.20, 0.09, 73, theme.ground);
    // Continuous lower glow strip along the barrier reads as a neon guard rail.
    builder.addBox(side * 5.18, 0.11, -14, 0.035, 0.045, 73, theme.railGlow);
  }

  // Layered low-poly mountain ranges frame the far end of the circuit.
  builder.addCone(-21.0, -0.18, -43, 9.4, 9.4, theme.mountainFar, 7);
  builder.addCone(-12.8, -0.18, -45, 10.6, 11.2, theme.mountainFar, 7);
  builder.addCone(-5.0, -0.18, -49, 8.0, 8.8, theme.mountainNear, 7);
  builder.addCone(8.2, -0.18, -47, 9.2, 9.8, theme.mountainFar, 7);
  builder.addCone(16.4, -0.18, -42, 10.2, 12.0, theme.mountainNear, 7);
  builder.addCone(25.5, -0.18, -45, 11.0, 10.6, theme.mountainFar, 7);

  // Futuristic skyline blocks add depth and neon accents beyond both barriers.
  const skyline: ReadonlyArray<readonly [number, number, number, number]> = [
    [-8.4, -18, 1.8, 3.2], [-10.5, -23, 2.3, 5.4], [-8.8, -29, 2.0, 3.8],
    [-11.6, -35, 2.8, 7.0], [-8.9, -40, 2.2, 4.6],
    [8.5, -17, 1.9, 3.8], [10.2, -22, 2.6, 6.2], [8.2, -28, 2.2, 4.2],
    [11.4, -34, 3.0, 7.6], [8.8, -39, 2.3, 5.0],
  ];
  for (const [x, z, width, height] of skyline) {
    const baseY = -0.18;
    builder.addBox(x, baseY + height / 2, z, width, height, 1.5, theme.city);
    builder.addBox(x, baseY + height + 0.05, z, width * 0.94, 0.08, 1.58, theme.cityGlow);
    // Lit window bands make each tower legible without textures.
    const bandCount = Math.min(4, Math.max(2, Math.floor(height / 1.3)));
    for (let band = 0; band < bandCount; band += 1) {
      const bandY = baseY + 0.55 + (height - 0.9) * (band / Math.max(1, bandCount - 1));
      builder.addBox(x, bandY, z + 0.77, width * 0.66, 0.075, 0.03, band % 2 === 0 ? theme.cityGlow : theme.railGlow);
    }
  }

  // A soft horizon haze strip sits between skyline and sky.
  builder.addBox(0, 1.8, -54, 96, 2.2, 0.2, theme.fog);
  builder.addBox(0, 0.15, -47.5, 62, 0.08, 0.12, theme.railGlow);

  // Moon/celestial disc with a larger faint halo.
  builder.addCone(13.2, 9.3, -40.5, 1.55, 0.04, theme.fog, 18);
  builder.addCone(13.2, 9.4, -40.0, 0.86, 0.12, theme.celestial, 16);
  for (const star of [
    [-17, 10.4, -34], [-11, 12.4, -41], [-4, 9.5, -37], [2, 13.0, -43],
    [7, 11.2, -34], [18, 12.8, -42], [22, 9.6, -36], [-22, 12.0, -45],
    [15, 8.4, -33], [-8, 8.2, -31],
  ] as const) {
    builder.addBox(star[0], star[1], star[2], 0.075, 0.075, 0.045, theme.stars);
  }
  return builder;
}

function buildScrollingMesh(theme: MCQ3DEnvironmentTheme): MeshBuilder {
  const builder = new MeshBuilder();
  const laneSeparators = [-2.30, 0, 2.30];
  // Every pattern below repeats exactly every 8 world units so the scroll wrap is seamless.
  for (let z = -36; z <= 20; z += 2.0) {
    const segmentIndex = Math.trunc((z + 36) / 2);
    // Alternating curb blocks sharpen speed perception along the road edges.
    const curbColor = segmentIndex % 2 === 0 ? theme.roadGlow : theme.celestial;
    for (const side of [-1, 1]) {
      builder.addBox(side * 4.32, -0.056, z, 0.22, 0.036, 1.72, curbColor);
    }
  }

  for (let z = -32; z <= 20; z += 4.0) {
    for (const x of laneSeparators) {
      builder.addBox(x, -0.062, z, 0.055, 0.024, 1.62, theme.laneDash);
      builder.addBox(x, -0.05, z, 0.13, 0.018, 0.42, theme.roadGlow);
    }

    // High-contrast shoulder reflectors improve road depth and edge awareness.
    const reflectorColor = Math.trunc((z + 32) / 4) % 2 === 0 ? theme.roadGlow : theme.laneDash;
    for (const side of [-1, 1]) {
      builder.addBox(side * 4.52, -0.052, z + 1.0, 0.11, 0.028, 1.10, reflectorColor);
    }
  }

  for (let z = -30; z <= 18; z += 8) {
    for (const side of [-1, 1]) {
      const x = side * 5.42;
      builder.addBox(x, 1.48, z, 0.085, 2.95, 0.085, theme.rail);
      builder.addBox(x, -0.08, z, 0.30, 0.10, 0.30, theme.ground);
      builder.addBox(x - side * 0.30, 2.98, z, 0.78, 0.075, 0.075, theme.railGlow);
      builder.addBox(x - side * 0.58, 2.91, z, 0.28, 0.13, 0.20, theme.railGlow);
      builder.addBox(x - side * 0.58, 2.84, z, 0.32, 0.035, 0.22, theme.celestial);
      builder.addBox(x - side * 0.16, 1.35, z + 0.05, 0.08, 0.72, 0.08, theme.railGlow);

      // Stylized neon roadside trees keep the landscape alive between pylons.
      const treeX = side * 7.15;
      builder.addBox(treeX, 0.05, z + 1.0, 0.22, 0.44, 0.22, theme.treeTrunk);
      builder.addCone(treeX, 0.20, z + 1.0, 0.66, 1.05, theme.treeLow);
      builder.addCone(treeX, 0.72, z + 1.0, 0.49, 0.92, theme.treeMid);
      builder.addCone(treeX, 1.18, z + 1.0, 0.31, 0.76, theme.treeTop);
    }
  }

  // Roadside holographic billboard frames add parallax landmarks every 24 units (3 x 8).
  for (let z = -26; z <= 18; z += 24) {
    for (const side of [-1, 1]) {
      const x = side * 9.2;
      builder.addBox(x, 1.5, z, 0.14, 1.65, 0.14, theme.rail);
      builder.addBox(x, 2.55, z, 1.9, 1.1, 0.12, theme.city);
      builder.addBox(x, 3.12, z + 0.07, 1.96, 0.075, 0.08, theme.cityGlow);
      builder.addBox(x, 2.02, z + 0.07, 1.96, 0.055, 0.08, theme.railGlow);
      builder.addBox(x, 2.58, z + 0.08, 1.55, 0.54, 0.04, theme.mountainNear);
    }
  }
  return builder;
}

function buildCarMesh(): MeshBuilder {
  const builder = new MeshBuilder();
  const body: Color = [0.025, 0.39, 0.72];
  const deepBody: Color = [0.018, 0.20, 0.38];
  const brightBody: Color = [0.07, 0.78, 0.97];
  const glass: Color = [0.020, 0.095, 0.17];
  const glassShine: Color = [0.065, 0.23, 0.34];
  const rubber: Color = [0.015, 0.022, 0.034];
  const rim: Color = [0.42, 0.61, 0.72];
  const tailLight: Color = [1.0, 0.055, 0.19];
  const headLight: Color = [0.98, 0.90, 0.64];
  const chrome: Color = [0.62, 0.76, 0.84];

  // Low, wide rear body with sculpted shoulders and a tapered coupe cabin.
  builder.addBox(0, 0.27, 0.02, 1.06, 0.30, 2.44, body);
  builder.addBox(0, 0.39, -0.55, 0.94, 0.11, 1.02, brightBody);
  builder.addBox(0, 0.44, -0.72, 0.88, 0.075, 0.66, brightBody);
  builder.addTaperedBox(0, 0.42, -0.12, 0.82, 0.68, 0.31, 0.96, body);
  builder.addTaperedBox(0, 0.48, -0.20, 0.66, 0.55, 0.22, 0.66, glass);
  builder.addBox(0, 0.722, -0.21, 0.58, 0.038, 0.64, brightBody);
  builder.addBox(0, 0.746, -0.22, 0.10, 0.018, 0.58, [0.92, 0.98, 1.0]);
  builder.addBox(0, 0.615, 0.285, 0.57, 0.12, 0.035, glassShine);
  builder.addBox(-0.405, 0.595, -0.18, 0.025, 0.15, 0.54, glass);
  builder.addBox(0.405, 0.595, -0.18, 0.025, 0.15, 0.54, glass);
  builder.addBox(0, 0.39, -1.18, 0.76, 0.09, 0.14, deepBody);

  // Front lamps and rear light bar.
  builder.addBox(-0.34, 0.43, -1.205, 0.24, 0.065, 0.035, headLight);
  builder.addBox(0.34, 0.43, -1.205, 0.24, 0.065, 0.035, headLight);
  builder.addBox(-0.35, 0.40, 1.218, 0.32, 0.075, 0.045, tailLight);
  builder.addBox(0.35, 0.40, 1.218, 0.32, 0.075, 0.045, tailLight);
  builder.addBox(0, 0.39, 1.22, 0.15, 0.04, 0.042, [1.0, 0.32, 0.40]);

  // Side skirts, mirrors, diffuser, exhausts and fender vents.
  builder.addBox(0, 0.155, 1.12, 0.94, 0.065, 0.19, rubber);
  builder.addBox(-0.52, 0.16, 0.05, 0.055, 0.085, 1.72, deepBody);
  builder.addBox(0.52, 0.16, 0.05, 0.055, 0.085, 1.72, deepBody);
  builder.addBox(-0.56, 0.53, -0.36, 0.13, 0.065, 0.12, body);
  builder.addBox(0.56, 0.53, -0.36, 0.13, 0.065, 0.12, body);
  builder.addBox(-0.33, 0.19, 1.215, 0.10, 0.07, 0.05, chrome);
  builder.addBox(0.33, 0.19, 1.215, 0.10, 0.07, 0.05, chrome);
  builder.addBox(-0.505, 0.29, 0.25, 0.035, 0.12, 0.60, [0.025, 0.16, 0.25]);
  builder.addBox(0.505, 0.29, 0.25, 0.035, 0.12, 0.60, [0.025, 0.16, 0.25]);
  builder.addBox(-0.505, 0.52, -0.62, 0.035, 0.065, 0.38, brightBody);
  builder.addBox(0.505, 0.52, -0.62, 0.035, 0.065, 0.38, brightBody);

  // Raised rear wing, struts and end plates stay within the original car bounds.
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
  const glow: Color = [0.35, 0.92, 1.0];
  builder.addBox(0, -0.058, 0.10, 0.92, 0.014, 2.05, glow);
  builder.addBox(0, -0.052, -0.92, 0.72, 0.014, 0.32, glow);
  builder.addBox(0, -0.052, 1.08, 0.72, 0.014, 0.26, glow);
  return builder;
}

function buildNitroFlameMesh(): MeshBuilder {
  const builder = new MeshBuilder();
  const outer: Color = [1.0, 0.46, 0.12];
  const inner: Color = [0.42, 0.93, 1.0];
  for (const side of [-1, 1]) {
    const x = side * 0.33;
    builder.addBox(x, 0.19, 1.34, 0.10, 0.10, 0.28, outer);
    builder.addBox(x, 0.19, 1.42, 0.06, 0.06, 0.30, inner);
    builder.addBox(x, 0.19, 1.55, 0.035, 0.035, 0.22, outer);
  }
  return builder;
}

function buildGlowMesh(theme: MCQ3DEnvironmentTheme): MeshBuilder {
  const builder = new MeshBuilder();
  // Thin additive bloom strips sell speed and neon depth without expensive post-processing.
  builder.addBox(0, -0.03, -14, 0.07, 0.014, 76, theme.roadGlow);
  builder.addBox(0, -0.035, -14, 0.07, 0.014, 76, theme.roadGlow);
  builder.addBox(-4.66, -0.03, -14, 0.06, 0.012, 76, theme.roadGlow);
  builder.addBox(4.66, -0.03, -14, 0.06, 0.012, 76, theme.roadGlow);
  builder.addBox(-5.08, 0.29, -14, 0.05, 0.02, 73, theme.railGlow);
  builder.addBox(5.08, 0.29, -14, 0.05, 0.02, 73, theme.railGlow);
  builder.addBox(0, 0.12, -47.4, 62, 0.15, 0.06, theme.railGlow);
  builder.addBox(0, 1.9, -53.8, 96, 0.6, 0.08, theme.cityGlow);
  // Horizon light pillars near the vanishing point.
  builder.addBox(-6.4, 2.5, -45, 0.18, 4.2, 0.12, theme.cityGlow);
  builder.addBox(6.4, 2.5, -45, 0.18, 4.2, 0.12, theme.cityGlow);
  builder.addBox(-9.4, 2.9, -46, 0.16, 5.0, 0.12, theme.railGlow);
  builder.addBox(9.4, 2.9, -46, 0.16, 5.0, 0.12, theme.railGlow);
  return builder;
}

function buildGateMesh(accent: Color): MeshBuilder {
  const builder = new MeshBuilder();
  const panel: Color = [0.030, 0.058, 0.105];
  const panelInner: Color = [0.055, 0.10, 0.17];
  const darkEdge: Color = [0.07, 0.14, 0.22];
  const whiteGlow: Color = [0.72, 0.95, 1.0];

  // Sleek neon arch: slim glowing pillars, dark recessed answer board and base pad.
  builder.addBox(0, 1.20, -0.075, 1.34, 0.80, 0.10, panel);
  builder.addBox(0, 1.20, 0.01, 1.18, 0.66, 0.035, darkEdge);
  builder.addBox(0, 1.20, 0.045, 1.08, 0.56, 0.03, panelInner);
  builder.addBox(-0.685, 1.02, 0, 0.085, 1.76, 0.16, accent);
  builder.addBox(0.685, 1.02, 0, 0.085, 1.76, 0.16, accent);
  builder.addBox(-0.685, 1.02, 0.085, 0.035, 1.62, 0.035, whiteGlow);
  builder.addBox(0.685, 1.02, 0.085, 0.035, 1.62, 0.035, whiteGlow);
  builder.addBox(0, 1.89, 0, 1.50, 0.115, 0.17, accent);
  builder.addBox(0, 1.965, 0.082, 1.26, 0.03, 0.035, whiteGlow);
  builder.addBox(0, 0.13, 0.035, 1.56, 0.16, 0.34, [0.11, 0.17, 0.25]);
  builder.addBox(0, 0.215, 0.035, 1.37, 0.045, 0.36, accent);
  builder.addBox(0, 0.055, 0.16, 1.42, 0.022, 0.16, whiteGlow);
  builder.addBox(-0.48, 1.98, 0.01, 0.11, 0.06, 0.20, whiteGlow);
  builder.addBox(0.48, 1.98, 0.01, 0.11, 0.06, 0.20, whiteGlow);
  builder.addBox(-0.73, 0.18, 0.02, 0.16, 0.22, 0.28, accent);
  builder.addBox(0.73, 0.18, 0.02, 0.16, 0.22, 0.28, accent);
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
  const gateMeshes = LANE_ACCENTS.map((accent) => uploadMesh(gl, buildGateMesh(accent)));
  const allMeshes = [
    worldMesh, glowMesh, scrollingMesh, carMesh, carUnderglowMesh, nitroFlameMesh, ...gateMeshes,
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
  let adaptiveRenderScale = 1;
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
        const gateScale = isSelected ? selectedPulse : 1;
        let tint: Color = NORMAL_TINT;
        let emissive = 0;
        if (isSelected && feedback === "correct") {
          tint = SELECTED_CORRECT_TINT;
          emissive = 0.38;
        } else if (isSelected && feedback === "wrong") {
          tint = SELECTED_WRONG_TINT;
          emissive = 0.38;
        } else if (isSelected) {
          tint = SELECTED_TINT;
          emissive = 0.22;
        }
        setScaledTranslationMatrix(
          scaledModelMatrix,
          MCQ_GAME_LANE_X[index],
          0,
          resolvedGateZ,
          gateScale,
          gateScale,
          gateScale,
        );
        multiplyMatrices(viewProjectionMatrix, scaledModelMatrix, mvpMatrix);
        drawMesh(gateMeshes[index], mvpMatrix, tint, 1, emissive);
      }

      const carBounce = reducedMotion ? 0 : Math.sin(activeElapsedMs * 0.0105) * 0.006;
      const carRoll = reducedMotion ? 0 : Math.max(-0.055, Math.min(0.055, -safeSteerAngle * 0.22));
      setRotationYMatrix(rotationYMatrix, safeSteerAngle);
      setRotationZMatrix(rotationZMatrix, carRoll);
      multiplyMatrices(rotationYMatrix, rotationZMatrix, carRotationMatrix);
      setTranslationMatrix(carTranslationMatrix, safeCarX, carBounce, MCQ_GAME_CAR_CENTER_Z);
      multiplyMatrices(carTranslationMatrix, carRotationMatrix, modelMatrix);
      multiplyMatrices(viewProjectionMatrix, modelMatrix, mvpMatrix);

      const underglowPulse = reducedMotion ? 0.62 : 0.56 + Math.sin(activeElapsedMs * 0.009) * 0.08;
      drawMesh(
        carUnderglowMesh,
        mvpMatrix,
        CAR_UNDERGLOW_TINT,
        Math.max(0.35, underglowPulse),
        1,
        true,
        false,
      );
      drawMesh(carMesh, mvpMatrix, NORMAL_TINT);

      if (boosting) {
        const flamePulse = reducedMotion ? 1 : 0.88 + Math.sin(activeElapsedMs * 0.035) * 0.13;
        const flameStretch = reducedMotion ? 1 : 0.92 + Math.sin(activeElapsedMs * 0.035) * 0.10;
        setScaledTranslationMatrix(
          scaledModelMatrix,
          safeCarX,
          carBounce,
          MCQ_GAME_CAR_CENTER_Z,
          1,
          1,
          flameStretch,
        );
        multiplyMatrices(viewProjectionMatrix, scaledModelMatrix, secondMvpMatrix);
        drawMesh(
          nitroFlameMesh,
          secondMvpMatrix,
          NITRO_FLAME_TINT,
          Math.max(0.55, flamePulse),
          1,
          true,
          false,
        );
      }

      // Labels use each gate's exact mesh depth and the same tracking camera,
      // keeping what the player sees consistent with the collision world.
      for (let index = 0; index < MCQ_GAME_LANE_X.length; index += 1) {
        const laneX = MCQ_GAME_LANE_X[index];
        const rawGateZ = gateZs?.[index];
        const gateZ = typeof rawGateZ === "number" && Number.isFinite(rawGateZ) ? rawGateZ : fallbackGateZ;
        const isGateActive = gateActive?.[index] !== false;

        projectPointToScratch(viewProjectionMatrix, laneX, 1.20, gateZ, viewWidth, viewHeight, 0);
        projectPointToScratch(viewProjectionMatrix, laneX - 0.65, 1.20, gateZ, viewWidth, viewHeight, 1);
        projectPointToScratch(viewProjectionMatrix, laneX + 0.65, 1.20, gateZ, viewWidth, viewHeight, 2);
        projectPointToScratch(viewProjectionMatrix, laneX, 1.58, gateZ, viewWidth, viewHeight, 3);
        projectPointToScratch(viewProjectionMatrix, laneX, 0.82, gateZ, viewWidth, viewHeight, 4);

        const projectedWidth = Math.abs(projectionScratchX[2] - projectionScratchX[1]) * 0.91;
        const projectedHeight = Math.abs(projectionScratchY[4] - projectionScratchY[3]) * 0.75;
        const projection = projections[index];
        projection.x = projectionScratchX[0];
        projection.y = projectionScratchY[0];
        projection.width = Math.min(150, Math.max(40, projectedWidth));
        projection.height = Math.min(76, Math.max(28, projectedHeight));
        projection.fontSize = Math.min(17, Math.max(10, projectedWidth * 0.20));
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
