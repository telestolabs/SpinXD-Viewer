import {
  ACESFilmicToneMapping,
  AdditiveBlending,
  BoxGeometry,
  BufferGeometry,
  Color,
  DirectionalLight,
  DoubleSide,
  Euler,
  ExtrudeGeometry,
  Float32BufferAttribute,
  FogExp2,
  Group,
  HemisphereLight,
  InstancedMesh,
  LatheGeometry,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PerspectiveCamera,
  Points,
  PointsMaterial,
  Quaternion,
  Scene,
  Shape,
  SRGBColorSpace,
  Vector2,
  Vector3,
  WebGLRenderer,
} from "three";
import type {
  Material,
  MeshBasicMaterialParameters,
  MeshStandardMaterialParameters,
  Object3D,
} from "three";

import {
  beatToTime,
  timeToBeat,
  type Timeline,
  type TimelineNote,
  type TimelineNoteColor,
} from "@telestolabs/spinxd-chart";

import {
  SCENE_LAYOUT,
  approachLocalZAt,
  calculateViewport,
  cameraFovForAspect,
  highwayCurveY,
  noteBehindTravelTime,
  type SceneViewport,
} from "./layout.js";
import {
  advancedNotesAt,
  sampleHoldSegment,
  type AdvancedPlacement,
  type BeatHoldPlacement,
  type HoldSegmentPlacement,
  type ZonePlacement,
} from "./advanced-notes.js";
import { DynamicGeometryBuffer } from "./dynamic-buffer.js";
import { basicNotesAt } from "./notes.js";
import { SCENE_PALETTE } from "./palette.js";

export class SceneRendererError extends Error {
  constructor(message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = "SceneRendererError";
  }
}

export interface SceneRendererOptions {
  canvas: HTMLCanvasElement;
  timeline?: Timeline;
  maxPixelRatio?: number;
  autoResize?: boolean;
}

export interface SceneRenderer {
  readonly canvas: HTMLCanvasElement;
  setTimeline(timeline: Timeline, difficultySlot?: number): void;
  setDifficulty(slot: number): void;
  renderAtTime(timeSeconds: number): void;
  getTime(): number;
  getViewport(): SceneViewport;
  resize(cssWidth: number, cssHeight: number, devicePixelRatio?: number): void;
  destroy(): void;
}

const isFiniteNumber = (value: number): boolean =>
  typeof value === "number" && Number.isFinite(value);

const NOTE_INSTANCE_CAPACITY = 512;
const HOLD_TRAIL_BAR_WIDTH = 0.9;
const HOLD_TRAIL_BOTTOM_LIFT = 0.02;
const HOLD_TRAIL_TOP_LIFT = 0.095;
const HOLD_TRAIL_FADE_MAX_TIME = 0.35;
const HOLD_TRAIL_FADE_FRACTION = 0.45;
const HOLD_RELEASE_HEIGHT = 0.07;
const HOLD_RELEASE_BOTTOM_LIFT = HOLD_TRAIL_TOP_LIFT + 0.004;
const HOLD_RELEASE_CENTER_LIFT = HOLD_RELEASE_BOTTOM_LIFT + HOLD_RELEASE_HEIGHT / 2;
const ZONE_BAND_TOP_LIFT = 0.048;
const ZONE_ARROW_LIFT = 0.014;
const ZONE_BAND_WIDTH_FACTOR = 0.94;
const ZONE_CELL_COUNT = 5;
const BEAT_HOLD_BAR_WIDTH = SCENE_LAYOUT.highwayWidth * ZONE_BAND_WIDTH_FACTOR;
const BEAT_HOLD_RAIL_WIDTH = SCENE_LAYOUT.highwayWidth * 0.09;
const BEAT_HOLD_BEAM_BOTTOM_LIFT = 0.014;
const BEAT_HOLD_BEAM_TOP_LIFT = 0.072;
const BEAT_HOLD_RELEASE_ARROW_OFFSET = 0.02;
const BEAT_HOLD_END_DEPTH = 0.22;
const BEAT_HOLD_END_HEIGHT = 0.145;
const NOTE_COLOR_RGB: Record<TimelineNoteColor, readonly [number, number, number]> = (() => {
  const blue = new Color(SCENE_PALETTE.notes.blue);
  const red = new Color(SCENE_PALETTE.notes.red);
  return {
    blue: [blue.r, blue.g, blue.b],
    red: [red.r, red.g, red.b],
  };
})();
const ZONE_COLOR_RGB: Record<keyof typeof SCENE_PALETTE.zones, readonly [number, number, number]> =
  (() => {
    const spinLeft = new Color(SCENE_PALETTE.zones.spinLeft);
    const spinRight = new Color(SCENE_PALETTE.zones.spinRight);
    const scratch = new Color(SCENE_PALETTE.zones.scratch);
    return {
      spinLeft: [spinLeft.r, spinLeft.g, spinLeft.b],
      spinRight: [spinRight.r, spinRight.g, spinRight.b],
      scratch: [scratch.r, scratch.g, scratch.b],
    };
  })();
const toLinearRgb = (hex: string): readonly [number, number, number] => {
  const color = new Color(hex);
  return [color.r, color.g, color.b];
};
const BEAT_HOLD_COLOR_RGB = toLinearRgb(SCENE_PALETTE.beat);
const BEAT_HOLD_RELEASE_RGB = toLinearRgb(SCENE_PALETTE.beatHoldRelease);

const createSurfaceMaterial = (
  options: MeshStandardMaterialParameters = {},
): MeshStandardMaterial =>
  new MeshStandardMaterial({
    color: SCENE_PALETTE.neutral,
    roughness: SCENE_PALETTE.materials.surfaceRoughness,
    metalness: SCENE_PALETTE.materials.surfaceMetalness,
    ...options,
  });

const createAccentMaterial = (options: MeshBasicMaterialParameters = {}): MeshBasicMaterial =>
  new MeshBasicMaterial({
    color: SCENE_PALETTE.neutral,
    toneMapped: false,
    ...options,
  });

const createSeededRandom = (seed: number): (() => number) => {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let value = Math.imul(state ^ (state >>> 15), 1 | state);
    value ^= value + Math.imul(value ^ (value >>> 7), 61 | value);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
};

const createBackdropGlowGeometry = (): BufferGeometry => {
  const positions: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];
  const segments = 40;
  const rings = [
    { radius: 0.38, alpha: 0.3 },
    { radius: 0.72, alpha: 0.08 },
    { radius: 1, alpha: 0 },
  ];
  positions.push(0, 0, 0);
  colors.push(1, 1, 1, 0.55);
  for (const ring of rings) {
    for (let segment = 0; segment < segments; segment += 1) {
      const angle = (segment / segments) * Math.PI * 2;
      positions.push(Math.cos(angle) * ring.radius, Math.sin(angle) * ring.radius, 0);
      colors.push(1, 1, 1, ring.alpha);
    }
  }
  const vertexAt = (ring: number, segment: number): number =>
    1 + ring * segments + (segment % segments);
  for (let segment = 0; segment < segments; segment += 1) {
    const next = segment + 1;
    indices.push(0, vertexAt(0, segment), vertexAt(0, next));
    for (let ring = 0; ring < rings.length - 1; ring += 1) {
      const inner = vertexAt(ring, segment);
      const innerNext = vertexAt(ring, next);
      const outer = vertexAt(ring + 1, segment);
      const outerNext = vertexAt(ring + 1, next);
      indices.push(inner, outer, outerNext, inner, outerNext, innerNext);
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
  geometry.setAttribute("color", new Float32BufferAttribute(colors, 4));
  geometry.setIndex(indices);
  return geometry;
};

const createArcBandShape = (
  innerRadius: number,
  outerRadius: number,
  startAngle: number,
  endAngle: number,
  steps = 24,
): Shape => {
  const shape = new Shape();
  for (let step = 0; step <= steps; step += 1) {
    const angle = startAngle + ((endAngle - startAngle) * step) / steps;
    const x = Math.sin(angle) * outerRadius;
    const y = Math.cos(angle) * outerRadius;
    if (step === 0) {
      shape.moveTo(x, y);
    } else {
      shape.lineTo(x, y);
    }
  }
  for (let step = steps; step >= 0; step -= 1) {
    const angle = startAngle + ((endAngle - startAngle) * step) / steps;
    shape.lineTo(Math.sin(angle) * innerRadius, Math.cos(angle) * innerRadius);
  }
  shape.closePath();
  return shape;
};

const createArcBandSolidGeometry = (
  innerRadius: number,
  outerRadius: number,
  startAngle: number,
  endAngle: number,
  depth: number,
  bevel = 0.02,
  steps = 24,
): BufferGeometry => {
  const bevelDepth = Math.min(bevel, depth / 2);
  const geometry = new ExtrudeGeometry(
    createArcBandShape(innerRadius, outerRadius, startAngle, endAngle, steps),
    {
      depth: Math.max(0.001, depth - bevelDepth * 2),
      bevelEnabled: bevelDepth > 0,
      bevelSegments: 2,
      steps: 1,
      bevelSize: bevelDepth,
      bevelThickness: bevelDepth,
      curveSegments: 2,
    },
  );
  geometry.translate(0, 0, -depth / 2);
  return geometry;
};

const createCurvedStripGeometry = (
  width: number,
  depth: number,
  radius: number,
  lift: number,
  across = 24,
): BufferGeometry => {
  const positions: number[] = [];
  const indices: number[] = [];
  for (let index = 0; index <= across; index += 1) {
    const x = -width / 2 + (index * width) / across;
    const y = highwayCurveY(x, radius) + lift;
    positions.push(x, y, depth / 2);
    positions.push(x, y, -depth / 2);
  }
  for (let index = 0; index < across; index += 1) {
    const near = index * 2;
    const far = near + 1;
    const nextNear = near + 2;
    const nextFar = near + 3;
    indices.push(near, nextNear, far, far, nextNear, nextFar);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
};

const createBeatBarStations = (
  width: number,
  depth: number,
  cornerRadius: number,
  inset: number,
  across: number,
  cornerSteps: number,
): Array<{ x: number; halfDepth: number }> => {
  const coreHalf = width / 2 - cornerRadius;
  const cornerCenterDepth = depth / 2 - cornerRadius;
  const corner = cornerRadius + inset;
  const fullHalfDepth = depth / 2 + inset;
  const stations: Array<{ x: number; halfDepth: number }> = [];
  for (let step = cornerSteps; step >= 1; step -= 1) {
    const angle = (Math.PI / 2) * (step / cornerSteps);
    stations.push({
      x: -coreHalf - corner * Math.sin(angle),
      halfDepth: cornerCenterDepth + corner * Math.cos(angle),
    });
  }
  for (let step = 0; step <= across; step += 1) {
    stations.push({
      x: -coreHalf + (2 * coreHalf * step) / across,
      halfDepth: fullHalfDepth,
    });
  }
  for (let step = 1; step <= cornerSteps; step += 1) {
    const angle = (Math.PI / 2) * (step / cornerSteps);
    stations.push({
      x: coreHalf + corner * Math.sin(angle),
      halfDepth: cornerCenterDepth + corner * Math.cos(angle),
    });
  }
  return stations;
};

const createBeatBarGeometry = (
  width: number,
  depth: number,
  radius: number,
  lift: number,
  height: number,
  across = 24,
): BufferGeometry => {
  const cornerRadius = 0.09;
  const cornerSteps = 5;
  const bevelSize = 0.022;
  const bevelThickness = 0.022;
  const bevelOffset = bevelThickness * (1 - Math.cos(Math.PI / 4));
  const bevelInset = bevelSize * Math.sin(Math.PI / 4);
  const layers = [
    { offset: 0, inset: 0 },
    { offset: bevelOffset, inset: bevelInset },
    { offset: bevelThickness, inset: bevelSize },
    { offset: height - bevelThickness, inset: bevelSize },
    { offset: height - bevelOffset, inset: bevelInset },
    { offset: height, inset: 0 },
  ];
  const stationsByLayer = layers.map((layer) =>
    createBeatBarStations(width, depth, cornerRadius, layer.inset, across, cornerSteps),
  );
  const positions: number[] = [];
  const indices: number[] = [];
  const pushVertex = (x: number, y: number, z: number): number => {
    positions.push(x, y, z);
    return positions.length / 3 - 1;
  };
  const surfaceY = (x: number, offset: number): number => lift + offset + highwayCurveY(x, radius);

  const ringStarts: number[] = [];
  for (let layerIndex = 0; layerIndex < layers.length; layerIndex += 1) {
    const stations = stationsByLayer[layerIndex]!;
    const offset = layers[layerIndex]!.offset;
    ringStarts.push(positions.length / 3);
    for (const station of stations) {
      pushVertex(station.x, surfaceY(station.x, offset), station.halfDepth);
    }
    for (let index = stations.length - 1; index >= 0; index -= 1) {
      const station = stations[index]!;
      pushVertex(station.x, surfaceY(station.x, offset), -station.halfDepth);
    }
  }
  const ringCount = stationsByLayer[0]!.length * 2;
  for (let layerIndex = 0; layerIndex < layers.length - 1; layerIndex += 1) {
    const lower = ringStarts[layerIndex]!;
    const upper = ringStarts[layerIndex + 1]!;
    for (let index = 0; index < ringCount; index += 1) {
      const next = (index + 1) % ringCount;
      indices.push(
        lower + index,
        lower + next,
        upper + index,
        lower + next,
        upper + next,
        upper + index,
      );
    }
  }

  const addCap = (layerIndex: number, faceUp: boolean): void => {
    const stations = stationsByLayer[layerIndex]!;
    const offset = layers[layerIndex]!.offset;
    const vertices: number[] = [];
    for (const station of stations) {
      const y = surfaceY(station.x, offset);
      vertices.push(
        pushVertex(station.x, y, station.halfDepth),
        pushVertex(station.x, y, -station.halfDepth),
      );
    }
    for (let index = 0; index < stations.length - 1; index += 1) {
      const front = vertices[index * 2]!;
      const back = vertices[index * 2 + 1]!;
      const nextFront = vertices[(index + 1) * 2]!;
      const nextBack = vertices[(index + 1) * 2 + 1]!;
      if (faceUp) {
        indices.push(front, nextFront, back, back, nextFront, nextBack);
      } else {
        indices.push(front, back, nextFront, back, nextBack, nextFront);
      }
    }
  };
  addCap(0, false);
  addCap(layers.length - 1, true);

  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
};

const createRoundedRectShape = (width: number, depth: number, radius: number): Shape => {
  const shape = new Shape();
  const x = -width / 2;
  const y = -depth / 2;
  shape.moveTo(x + radius, y);
  shape.lineTo(x + width - radius, y);
  shape.quadraticCurveTo(x + width, y, x + width, y + radius);
  shape.lineTo(x + width, y + depth - radius);
  shape.quadraticCurveTo(x + width, y + depth, x + width - radius, y + depth);
  shape.lineTo(x + radius, y + depth);
  shape.quadraticCurveTo(x, y + depth, x, y + depth - radius);
  shape.lineTo(x, y + radius);
  shape.quadraticCurveTo(x, y, x + radius, y);
  return shape;
};

const createTapGeometry = (): BufferGeometry => {
  const shape = createRoundedRectShape(0.9, 0.42, 0.1);
  const geometry = new ExtrudeGeometry(shape, {
    depth: 0.146,
    bevelEnabled: true,
    bevelSegments: 2,
    steps: 1,
    bevelSize: 0.026,
    bevelThickness: 0.022,
    curveSegments: 8,
  });
  geometry.rotateX(-Math.PI / 2);
  geometry.center();
  return geometry;
};

const MATCH_NOTE_DIAMETER_LANES = 0.85;
const MATCH_NOTE_RADIUS =
  (SCENE_LAYOUT.highwayWidth / SCENE_LAYOUT.highwayLaneCount) * (MATCH_NOTE_DIAMETER_LANES / 2);

const createMatchGeometry = (): BufferGeometry => {
  const profile = [
    new Vector2(0, 0),
    new Vector2(MATCH_NOTE_RADIUS * 0.815, 0),
    new Vector2(MATCH_NOTE_RADIUS, 0.045),
    new Vector2(MATCH_NOTE_RADIUS, 0.135),
    new Vector2(MATCH_NOTE_RADIUS * 0.833, 0.18),
    new Vector2(MATCH_NOTE_RADIUS * 0.519, 0.18),
    new Vector2(0, 0.18),
  ];
  const geometry = new LatheGeometry(profile, 36);
  geometry.center();
  return geometry;
};

const createNoteBodyMaterial = (): MeshStandardMaterial =>
  createSurfaceMaterial({ side: DoubleSide });

const createZoneMaterial = (): MeshBasicMaterial =>
  createAccentMaterial({
    vertexColors: true,
    transparent: true,
    opacity: SCENE_PALETTE.opacities.zoneBand,
    side: DoubleSide,
  });

const createBeatHoldEndGeometry = (): BufferGeometry =>
  createBeatBarGeometry(
    BEAT_HOLD_BAR_WIDTH,
    BEAT_HOLD_END_DEPTH,
    SCENE_LAYOUT.highwayCurveRadius,
    BEAT_HOLD_BEAM_BOTTOM_LIFT,
    BEAT_HOLD_END_HEIGHT,
  );

const createTrailMaterial = (opacity = 1): MeshStandardMaterial => {
  const transparent = opacity < 1;
  return createSurfaceMaterial({
    vertexColors: true,
    roughness: SCENE_PALETTE.materials.trailRoughness,
    metalness: SCENE_PALETTE.materials.trailMetalness,
    side: DoubleSide,
    transparent,
    opacity,
    depthWrite: !transparent,
  });
};

const createBeatHoldMaterial = (): MeshStandardMaterial =>
  createSurfaceMaterial({
    vertexColors: true,
    roughness: SCENE_PALETTE.materials.trailRoughness,
    metalness: SCENE_PALETTE.materials.trailMetalness,
    side: DoubleSide,
    transparent: true,
    opacity: 1,
    depthWrite: false,
  });

const createHoldReleaseChevronShape = (
  width: number,
  bandDepth: number,
  thickness: number,
  centerY: number,
): Shape => {
  const half = width / 2;
  const front = centerY + bandDepth / 2;
  const back = centerY - bandDepth / 2;
  const shape = new Shape();
  shape.moveTo(-half, back);
  shape.lineTo(0, front);
  shape.lineTo(half, back);
  shape.lineTo(half, back - thickness);
  shape.lineTo(0, front - thickness);
  shape.lineTo(-half, back - thickness);
  shape.closePath();
  return shape;
};

const createHoldReleaseGeometry = (): BufferGeometry => {
  const width = HOLD_TRAIL_BAR_WIDTH * 0.86;
  const bandDepth = 0.32;
  const thickness = 0.095;
  const spacing = 0.36;
  const shapes = [
    createHoldReleaseChevronShape(width, bandDepth, thickness, -spacing / 2),
    createHoldReleaseChevronShape(width, bandDepth, thickness, spacing / 2),
  ];
  const geometry = new ExtrudeGeometry(shapes, {
    depth: HOLD_RELEASE_HEIGHT - 0.028,
    bevelEnabled: true,
    bevelSegments: 2,
    steps: 1,
    bevelSize: 0.012,
    bevelThickness: 0.014,
    curveSegments: 4,
  });
  geometry.rotateX(-Math.PI / 2);
  geometry.computeBoundingBox();
  const bounds = geometry.boundingBox;
  if (bounds) {
    geometry.translate(
      -(bounds.min.x + bounds.max.x) / 2,
      -(bounds.min.y + bounds.max.y) / 2,
      -bounds.min.z,
    );
  }
  return geometry;
};

const createHighwayNormal = (x: number, radius: number): readonly [number, number, number] => {
  const under = Math.max(0.0001, radius * radius - x * x);
  const slope = x / Math.sqrt(under);
  const length = Math.hypot(slope, 1);
  return [slope / length, 1 / length, 0];
};

interface PlanarPoint {
  x: number;
  z: number;
}

const clipPolygonZ = (
  points: readonly PlanarPoint[],
  minZ: number,
  maxZ: number,
): PlanarPoint[] => {
  const clipBoundary = (
    input: readonly PlanarPoint[],
    boundary: number,
    keepAbove: boolean,
  ): PlanarPoint[] => {
    const output: PlanarPoint[] = [];
    for (let index = 0; index < input.length; index += 1) {
      const current = input[index];
      const previous = input[(index + input.length - 1) % input.length];
      if (!current || !previous) continue;
      const currentInside = keepAbove ? current.z >= boundary : current.z <= boundary;
      const previousInside = keepAbove ? previous.z >= boundary : previous.z <= boundary;
      if (currentInside !== previousInside) {
        const delta = current.z - previous.z;
        const t = delta === 0 ? 0 : (boundary - previous.z) / delta;
        output.push({
          x: previous.x + (current.x - previous.x) * t,
          z: boundary,
        });
      }
      if (currentInside) output.push(current);
    }
    return output;
  };
  const belowMax = clipBoundary(points, maxZ, false);
  return belowMax.length >= 3 ? clipBoundary(belowMax, minZ, true) : [];
};

const getDevicePixelRatio = (): number =>
  typeof window !== "undefined" && typeof window.devicePixelRatio === "number"
    ? window.devicePixelRatio
    : 1;

class ThreeSceneRenderer implements SceneRenderer {
  readonly canvas: HTMLCanvasElement;
  private readonly webgl: WebGLRenderer;
  private readonly scene: Scene;
  private readonly camera: PerspectiveCamera;
  private readonly maxPixelRatio: number;
  private readonly geometries: BufferGeometry[] = [];
  private readonly materials: Material[] = [];
  private readonly flowRows: Mesh[] = [];
  private flowBaseMaterial: MeshBasicMaterial | null = null;
  private flowAccentMaterial: MeshBasicMaterial | null = null;
  private readonly highwayGroup: Group;
  private readonly matchNotes: InstancedMesh;
  private readonly tapNotes: InstancedMesh;
  private readonly beatBars: InstancedMesh;
  private readonly holdTrailBuffer: DynamicGeometryBuffer;
  private readonly holdTrailMesh: Mesh;
  private readonly holdStarts: InstancedMesh;
  private readonly holdReleases: InstancedMesh;
  private readonly zoneBuffer: DynamicGeometryBuffer;
  private readonly zoneMesh: Mesh;
  private readonly beatHoldBuffer: DynamicGeometryBuffer;
  private readonly beatHoldMesh: Mesh;
  private readonly beatHoldEnds: InstancedMesh;
  private readonly tempMatrix = new Matrix4();
  private readonly tempPosition = new Vector3();
  private readonly tempQuaternion = new Quaternion();
  private readonly tempEuler = new Euler();
  private readonly tempScale = new Vector3(1, 1, 1);
  private readonly tempColor = new Color();
  private backdropStarLayers: Array<{
    geometry: BufferGeometry;
    basePositions: Float32Array;
    baseColors: Float32Array;
    phases: Float32Array;
    speeds: Float32Array;
    drift: number;
  }> = [];
  private readonly backdropGlowMaterials: Array<{
    mesh: Mesh;
    material: MeshBasicMaterial;
    basePosition: Vector3;
    phase: number;
    drift: number;
    opacity: number;
    pulse: number;
  }> = [];
  private readonly resizeObserver: ResizeObserver | null = null;
  private readonly windowResizeListener: (() => void) | null = null;
  private timeline: Timeline | null = null;
  private notes: readonly TimelineNote[] = [];
  private currentTime = 0;
  private viewport: SceneViewport;
  private destroyed = false;

  constructor(options: SceneRendererOptions) {
    this.canvas = options.canvas;
    this.timeline = options.timeline ?? null;
    this.maxPixelRatio = options.maxPixelRatio ?? SCENE_LAYOUT.maxPixelRatio;

    try {
      this.webgl = new WebGLRenderer({
        canvas: options.canvas,
        antialias: true,
        alpha: false,
        powerPreference: "high-performance",
      });
    } catch (error) {
      throw new SceneRendererError(
        "WebGL is not available; a WebGL-capable browser is required to preview charts",
        { cause: error },
      );
    }
    this.webgl.outputColorSpace = SRGBColorSpace;
    this.webgl.toneMapping = ACESFilmicToneMapping;
    this.webgl.toneMappingExposure = SCENE_PALETTE.exposure;

    this.scene = new Scene();
    this.scene.background = new Color(SCENE_PALETTE.backdrop);
    this.scene.fog = new FogExp2(SCENE_PALETTE.fog.color, SCENE_PALETTE.fog.density);

    const [cameraX, cameraY, cameraZ] = SCENE_LAYOUT.cameraPosition;
    this.camera = new PerspectiveCamera(SCENE_LAYOUT.cameraFov, 16 / 9, 0.1, 160);
    this.camera.position.set(cameraX, cameraY, cameraZ);
    const [lookX, lookY, lookZ] = SCENE_LAYOUT.cameraLookAt;
    this.camera.lookAt(lookX, lookY, lookZ);

    this.buildLighting();
    this.buildEnvironment();
    this.highwayGroup = this.buildHighway();
    this.buildWheel();

    this.matchNotes = this.createNoteInstances(createMatchGeometry(), createNoteBodyMaterial());
    this.tapNotes = this.createNoteInstances(createTapGeometry(), createNoteBodyMaterial());
    this.beatBars = this.createNoteInstances(
      createBeatBarGeometry(
        SCENE_LAYOUT.highwayWidth * 0.94,
        0.27,
        SCENE_LAYOUT.highwayCurveRadius,
        0.014,
        0.18,
      ),
      createNoteBodyMaterial(),
    );
    this.holdTrailBuffer = new DynamicGeometryBuffer({
      maxVertices: 32768,
      maxIndices: 98304,
    });
    this.holdTrailMesh = this.addMesh(
      this.highwayGroup,
      this.holdTrailBuffer.geometry,
      this.trackMaterial(createTrailMaterial(SCENE_PALETTE.opacities.trail)),
    );
    this.holdTrailMesh.frustumCulled = false;
    this.holdTrailMesh.renderOrder = 1;
    this.holdStarts = this.createNoteInstances(createTapGeometry(), createNoteBodyMaterial());
    this.holdReleases = this.createNoteInstances(
      createHoldReleaseGeometry(),
      createAccentMaterial({ side: DoubleSide }),
    );
    this.zoneBuffer = new DynamicGeometryBuffer({
      maxVertices: 16384,
      maxIndices: 49152,
    });
    this.zoneMesh = this.addMesh(
      this.highwayGroup,
      this.zoneBuffer.geometry,
      this.trackMaterial(createZoneMaterial()),
    );
    this.zoneMesh.frustumCulled = false;
    this.beatHoldBuffer = new DynamicGeometryBuffer({
      maxVertices: 16384,
      maxIndices: 49152,
    });
    this.beatHoldMesh = this.addMesh(
      this.highwayGroup,
      this.beatHoldBuffer.geometry,
      this.trackMaterial(createBeatHoldMaterial()),
    );
    this.beatHoldMesh.frustumCulled = false;
    this.beatHoldMesh.renderOrder = 2;
    this.beatHoldEnds = this.createNoteInstances(
      createBeatHoldEndGeometry(),
      createNoteBodyMaterial(),
    );
    if (this.timeline) {
      this.selectDifficulty(this.timeline);
    }
    this.updateSceneForTime();

    const rect = options.canvas.getBoundingClientRect();
    const initialWidth = rect.width > 0 ? rect.width : 640;
    const initialHeight = rect.height > 0 ? rect.height : 360;
    this.viewport = calculateViewport(
      initialWidth,
      initialHeight,
      getDevicePixelRatio(),
      this.maxPixelRatio,
    );
    this.applyViewport();
    this.render();

    if (options.autoResize !== false) {
      if (typeof ResizeObserver !== "undefined") {
        this.resizeObserver = new ResizeObserver(() => {
          this.resizeToElement();
        });
        this.resizeObserver.observe(options.canvas);
      }
      if (typeof window !== "undefined") {
        this.windowResizeListener = () => {
          this.resizeToElement();
        };
        window.addEventListener("resize", this.windowResizeListener);
      }
    }
  }

  setTimeline(timeline: Timeline, difficultySlot?: number): void {
    this.assertNotDestroyed();
    this.timeline = timeline;
    this.selectDifficulty(timeline, difficultySlot);
    this.updateSceneForTime();
    this.render();
  }

  setDifficulty(slot: number): void {
    this.assertNotDestroyed();
    if (!this.timeline) {
      throw new SceneRendererError("No timeline has been loaded");
    }
    this.selectDifficulty(this.timeline, slot);
    this.updateSceneForTime();
    this.render();
  }

  renderAtTime(timeSeconds: number): void {
    this.assertNotDestroyed();
    if (!isFiniteNumber(timeSeconds)) {
      throw new RangeError("timeSeconds must be a finite number");
    }
    this.currentTime = timeSeconds;
    this.updateSceneForTime();
    this.render();
  }

  getTime(): number {
    return this.currentTime;
  }

  getViewport(): SceneViewport {
    return { ...this.viewport };
  }

  resize(cssWidth: number, cssHeight: number, devicePixelRatio?: number): void {
    this.assertNotDestroyed();
    const ratio = devicePixelRatio ?? getDevicePixelRatio();
    const viewport = calculateViewport(cssWidth, cssHeight, ratio, this.maxPixelRatio);
    this.viewport = viewport;
    if (viewport.cssWidth <= 0 || viewport.cssHeight <= 0) {
      return;
    }
    this.applyViewport();
    this.render();
  }

  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    this.resizeObserver?.disconnect();
    if (this.windowResizeListener && typeof window !== "undefined") {
      window.removeEventListener("resize", this.windowResizeListener);
    }
    for (const geometry of this.geometries) {
      geometry.dispose();
    }
    for (const material of this.materials) {
      material.dispose();
    }
    this.geometries.length = 0;
    this.materials.length = 0;
    this.flowRows.length = 0;
    this.webgl.dispose();
    this.webgl.forceContextLoss();
  }

  private assertNotDestroyed(): void {
    if (this.destroyed) {
      throw new SceneRendererError("Scene renderer has been destroyed");
    }
  }

  private applyViewport(): void {
    this.webgl.setPixelRatio(this.viewport.pixelRatio);
    this.webgl.setSize(this.viewport.cssWidth, this.viewport.cssHeight, false);
    const aspect = this.viewport.cssWidth / this.viewport.cssHeight;
    this.camera.aspect = aspect;
    this.camera.fov = cameraFovForAspect(aspect);
    this.camera.updateProjectionMatrix();
  }

  private resizeToElement(): void {
    if (this.destroyed) return;
    const width = this.canvas.clientWidth;
    const height = this.canvas.clientHeight;
    if (width <= 0 || height <= 0) return;
    const ratio = getDevicePixelRatio();
    const next = calculateViewport(width, height, ratio, this.maxPixelRatio);
    if (
      next.cssWidth === this.viewport.cssWidth &&
      next.cssHeight === this.viewport.cssHeight &&
      next.pixelRatio === this.viewport.pixelRatio
    ) {
      return;
    }
    this.resize(width, height, ratio);
  }

  private selectDifficulty(timeline: Timeline, difficultySlot?: number): void {
    const active = timeline.difficulties.filter((difficulty) => difficulty.active);
    const selected =
      difficultySlot === undefined
        ? active[0]
        : active.find((difficulty) => difficulty.slot === difficultySlot);
    if (!selected) {
      throw new SceneRendererError(
        difficultySlot === undefined
          ? "Timeline has no active difficulty"
          : `Active difficulty slot ${difficultySlot} is not available`,
      );
    }
    this.notes = selected.notes;
  }

  private updateSceneForTime(): void {
    const advanced = this.notes.length > 0 ? advancedNotesAt(this.notes, this.currentTime) : [];
    this.updateBackdrop();
    this.updateFlowRows();
    this.updateNotes();
    this.updateHolds(advanced);
    this.updateZones(advanced);
    this.updateBeatHolds(advanced);
  }

  private updateFlowRows(): void {
    const rowCount = this.flowRows.length;
    if (rowCount === 0) return;
    const laneLength = SCENE_LAYOUT.highwayNearZ - SCENE_LAYOUT.highwayFarZ;
    const startBeat = this.timeline
      ? Math.max(
          0,
          Math.floor(timeToBeat(this.timeline, this.currentTime - noteBehindTravelTime())),
        )
      : Math.max(0, Math.floor((this.currentTime - noteBehindTravelTime()) * 2));
    let rowIndex = 0;

    for (let beat = startBeat; rowIndex < rowCount && beat < startBeat + 256; beat += 1) {
      const beatTime = this.timeline ? beatToTime(this.timeline, beat) : beat * 0.5;
      const localZ = approachLocalZAt(beatTime, this.currentTime);
      if (localZ > SCENE_LAYOUT.noteBehindWheelZ) continue;
      if (localZ < -laneLength) break;
      const row = this.flowRows[rowIndex];
      if (!row) break;
      row.visible = true;
      row.position.z = localZ;
      row.material =
        beat % 4 === 0 && this.flowAccentMaterial
          ? this.flowAccentMaterial
          : (this.flowBaseMaterial ?? row.material);
      rowIndex += 1;
    }

    for (let index = rowIndex; index < rowCount; index += 1) {
      const row = this.flowRows[index];
      if (row) row.visible = false;
    }
  }

  private updateNotes(): void {
    const placements = this.notes.length > 0 ? basicNotesAt(this.notes, this.currentTime) : [];
    let matchCount = 0;
    let tapCount = 0;
    let beatCount = 0;
    const radius = SCENE_LAYOUT.highwayCurveRadius;

    for (const placement of placements) {
      if (placement.kind === "beat") {
        if (beatCount >= NOTE_INSTANCE_CAPACITY) continue;
        this.tempMatrix.makeTranslation(0, 0, placement.localZ);
        this.beatBars.setMatrixAt(beatCount, this.tempMatrix);
        this.tempColor.set(SCENE_PALETTE.beat);
        this.beatBars.setColorAt(beatCount, this.tempColor);
        beatCount += 1;
        continue;
      }

      const mesh = placement.kind === "match" ? this.matchNotes : this.tapNotes;
      const count = placement.kind === "match" ? matchCount : tapCount;
      if (count >= NOTE_INSTANCE_CAPACITY) continue;

      const x = placement.laneX;
      const offset = highwayCurveY(x, radius) + (placement.kind === "tap" ? 0.107 : 0.1);
      const under = Math.max(0.0001, radius * radius - x * x);
      const angle = Math.atan(-x / Math.sqrt(under));
      this.tempPosition.set(x, offset, placement.localZ);
      this.tempEuler.set(0, 0, angle);
      this.tempQuaternion.setFromEuler(this.tempEuler);
      this.tempMatrix.compose(this.tempPosition, this.tempQuaternion, this.tempScale);
      mesh.setMatrixAt(count, this.tempMatrix);
      this.tempColor.set(SCENE_PALETTE.notes[placement.color]);
      mesh.setColorAt(count, this.tempColor);
      if (placement.kind === "match") {
        matchCount += 1;
      } else {
        tapCount += 1;
      }
    }

    this.commitNoteInstances(this.matchNotes, matchCount);
    this.commitNoteInstances(this.tapNotes, tapCount);
    this.commitNoteInstances(this.beatBars, beatCount);
  }

  private updateHolds(placements: readonly AdvancedPlacement[]): void {
    this.holdTrailBuffer.reset();
    let startCount = 0;
    let releaseCount = 0;

    for (const placement of placements) {
      if (placement.kind !== "hold") continue;
      const holdDuration = Math.max(0, placement.end.time - placement.start.time);
      const fadeTime = placement.release
        ? 0
        : Math.min(HOLD_TRAIL_FADE_MAX_TIME, holdDuration * HOLD_TRAIL_FADE_FRACTION);
      for (const segment of placement.segments) {
        this.appendHoldSegment(segment, placement.end.time, fadeTime);
      }
      if (placement.startVisible && startCount < NOTE_INSTANCE_CAPACITY) {
        this.setLaneInstance(
          this.holdStarts,
          startCount,
          placement.start.laneX,
          placement.start.localZ,
          SCENE_PALETTE.notes[placement.start.color],
          0.107,
        );
        startCount += 1;
      }
      if (placement.endVisible && placement.release && releaseCount < NOTE_INSTANCE_CAPACITY) {
        this.setLaneInstance(
          this.holdReleases,
          releaseCount,
          placement.end.laneX,
          placement.end.localZ,
          SCENE_PALETTE.holdRelease[placement.start.color],
          HOLD_RELEASE_CENTER_LIFT,
        );
        releaseCount += 1;
      }
    }

    this.holdTrailBuffer.commit();
    this.commitNoteInstances(this.holdStarts, startCount);
    this.commitNoteInstances(this.holdReleases, releaseCount);
  }

  private setLaneInstance(
    mesh: InstancedMesh,
    index: number,
    x: number,
    localZ: number,
    colorHex: string,
    offsetY: number,
  ): void {
    const radius = SCENE_LAYOUT.highwayCurveRadius;
    const under = Math.max(0.0001, radius * radius - x * x);
    const angle = Math.atan(-x / Math.sqrt(under));
    this.tempPosition.set(x, highwayCurveY(x, radius) + offsetY, localZ);
    this.tempEuler.set(0, 0, angle);
    this.tempQuaternion.setFromEuler(this.tempEuler);
    this.tempMatrix.compose(this.tempPosition, this.tempQuaternion, this.tempScale);
    mesh.setMatrixAt(index, this.tempMatrix);
    this.tempColor.set(colorHex);
    mesh.setColorAt(index, this.tempColor);
  }

  private appendHoldSegment(
    segment: HoldSegmentPlacement,
    fadeEndTime: number,
    fadeTime: number,
  ): void {
    const [r, g, b] = NOTE_COLOR_RGB[segment.color];
    const sideShade = SCENE_PALETTE.shading.trailSide;
    const sr = r * sideShade;
    const sg = g * sideShade;
    const sb = b * sideShade;
    const radius = SCENE_LAYOUT.highwayCurveRadius;
    const halfWidth = HOLD_TRAIL_BAR_WIDTH / 2;
    const span = segment.end.time - segment.start.time;
    const visibleStart = segment.visibleStart;
    const visibleSpan = Math.max(0, segment.visibleEnd - visibleStart);
    if (!(visibleSpan > 0)) return;
    const steps = Math.max(2, Math.ceil(visibleSpan * 18));

    interface RibbonSample {
      topL: number;
      topC: number;
      topR: number;
      sideLT: number;
      sideLB: number;
      sideRT: number;
      sideRB: number;
    }

    const anchorTime = segment.start.time;
    const createSample = (progress: number): RibbonSample => {
      const sample = sampleHoldSegment(segment, progress);
      const eventTime = anchorTime + span * progress;
      let alpha = 1;
      if (fadeTime > 0) {
        const remaining = fadeEndTime - eventTime;
        if (remaining < fadeTime) {
          const fadeProgress = Math.min(1, Math.max(0, 1 - remaining / fadeTime));
          alpha = 1 - fadeProgress * fadeProgress * (3 - 2 * fadeProgress);
        }
      }
      const leftX = sample.x - halfWidth;
      const centerX = sample.x;
      const rightX = sample.x + halfWidth;
      const leftBase = highwayCurveY(leftX, radius);
      const centerBase = highwayCurveY(centerX, radius);
      const rightBase = highwayCurveY(rightX, radius);
      const leftNormal = createHighwayNormal(leftX, radius);
      const centerNormal = createHighwayNormal(centerX, radius);
      const rightNormal = createHighwayNormal(rightX, radius);
      const z = sample.localZ;
      const topL = this.holdTrailBuffer.addVertex(
        leftX,
        leftBase + HOLD_TRAIL_TOP_LIFT,
        z,
        leftNormal[0],
        leftNormal[1],
        leftNormal[2],
        r,
        g,
        b,
        alpha,
      );
      const topC = this.holdTrailBuffer.addVertex(
        centerX,
        centerBase + HOLD_TRAIL_TOP_LIFT,
        z,
        centerNormal[0],
        centerNormal[1],
        centerNormal[2],
        r,
        g,
        b,
        alpha,
      );
      const topR = this.holdTrailBuffer.addVertex(
        rightX,
        rightBase + HOLD_TRAIL_TOP_LIFT,
        z,
        rightNormal[0],
        rightNormal[1],
        rightNormal[2],
        r,
        g,
        b,
        alpha,
      );
      const sideLT = this.holdTrailBuffer.addVertex(
        leftX,
        leftBase + HOLD_TRAIL_TOP_LIFT,
        z,
        -1,
        0,
        0,
        sr,
        sg,
        sb,
        alpha,
      );
      const sideLB = this.holdTrailBuffer.addVertex(
        leftX,
        leftBase + HOLD_TRAIL_BOTTOM_LIFT,
        z,
        -1,
        0,
        0,
        sr,
        sg,
        sb,
        alpha,
      );
      const sideRT = this.holdTrailBuffer.addVertex(
        rightX,
        rightBase + HOLD_TRAIL_TOP_LIFT,
        z,
        1,
        0,
        0,
        sr,
        sg,
        sb,
        alpha,
      );
      const sideRB = this.holdTrailBuffer.addVertex(
        rightX,
        rightBase + HOLD_TRAIL_BOTTOM_LIFT,
        z,
        1,
        0,
        0,
        sr,
        sg,
        sb,
        alpha,
      );
      return { topL, topC, topR, sideLT, sideLB, sideRT, sideRB };
    };

    let previous = createSample(visibleStart);
    for (let step = 1; step <= steps; step += 1) {
      const progress = visibleStart + (visibleSpan * step) / steps;
      const current = createSample(progress);
      this.holdTrailBuffer.addQuad(previous.topL, previous.topC, current.topC, current.topL);
      this.holdTrailBuffer.addQuad(previous.topC, previous.topR, current.topR, current.topC);
      this.holdTrailBuffer.addQuad(
        previous.sideLT,
        current.sideLT,
        current.sideLB,
        previous.sideLB,
      );
      this.holdTrailBuffer.addQuad(
        previous.sideRT,
        previous.sideRB,
        current.sideRB,
        current.sideRT,
      );
      previous = current;
    }
  }

  private updateBeatHolds(placements: readonly AdvancedPlacement[]): void {
    this.beatHoldBuffer.reset();
    let endCount = 0;
    for (const placement of placements) {
      if (placement.kind !== "beatHold") continue;
      this.appendBeatHoldBeam(placement);
      if (placement.endVisible && !placement.release && endCount < NOTE_INSTANCE_CAPACITY) {
        const localZ = approachLocalZAt(placement.endTime, this.currentTime);
        this.tempMatrix.makeTranslation(0, 0, localZ);
        this.beatHoldEnds.setMatrixAt(endCount, this.tempMatrix);
        this.tempColor.set(SCENE_PALETTE.beat);
        this.beatHoldEnds.setColorAt(endCount, this.tempColor);
        endCount += 1;
      }
    }
    this.beatHoldBuffer.commit();
    this.commitNoteInstances(this.beatHoldEnds, endCount);
  }

  private appendBeatHoldBeam(placement: BeatHoldPlacement): void {
    const zNear = approachLocalZAt(placement.visibleStartTime, this.currentTime);
    const zFar = approachLocalZAt(placement.visibleEndTime, this.currentTime);
    const depth = zNear - zFar;
    if (!(depth > 0)) return;
    const radius = SCENE_LAYOUT.highwayCurveRadius;
    const halfWidth = BEAT_HOLD_BAR_WIDTH / 2;
    const [r, g, b] = BEAT_HOLD_COLOR_RGB;
    const sideShade = SCENE_PALETTE.shading.trailSide * SCENE_PALETTE.shading.beatHoldBeam;
    const sr = r * sideShade;
    const sg = g * sideShade;
    const sb = b * sideShade;
    const top = (x: number, z: number, cr: number, cg: number, cb: number): number => {
      const normal = createHighwayNormal(x, radius);
      return this.beatHoldBuffer.addVertex(
        x,
        highwayCurveY(x, radius) + BEAT_HOLD_BEAM_TOP_LIFT,
        z,
        normal[0],
        normal[1],
        normal[2],
        cr,
        cg,
        cb,
      );
    };
    const side = (
      x: number,
      z: number,
      lift: number,
      nx: number,
      cr: number,
      cg: number,
      cb: number,
    ): number =>
      this.beatHoldBuffer.addVertex(x, highwayCurveY(x, radius) + lift, z, nx, 0, 0, cr, cg, cb);

    for (const direction of [-1, 1] as const) {
      const outerX = direction * halfWidth;
      const innerX = direction * (halfWidth - BEAT_HOLD_RAIL_WIDTH);
      const railNearOuter = top(outerX, zNear, r, g, b);
      const railNearInner = top(innerX, zNear, r, g, b);
      const railFarOuter = top(outerX, zFar, r, g, b);
      const railFarInner = top(innerX, zFar, r, g, b);
      if (direction === -1) {
        this.beatHoldBuffer.addQuad(railNearOuter, railNearInner, railFarInner, railFarOuter);
      } else {
        this.beatHoldBuffer.addQuad(railNearOuter, railFarOuter, railFarInner, railNearInner);
      }

      for (const face of [
        { x: outerX, normal: direction },
        { x: innerX, normal: -direction },
      ] as const) {
        const nearTop = side(face.x, zNear, BEAT_HOLD_BEAM_TOP_LIFT, face.normal, sr, sg, sb);
        const farTop = side(face.x, zFar, BEAT_HOLD_BEAM_TOP_LIFT, face.normal, sr, sg, sb);
        const nearBottom = side(face.x, zNear, BEAT_HOLD_BEAM_BOTTOM_LIFT, face.normal, sr, sg, sb);
        const farBottom = side(face.x, zFar, BEAT_HOLD_BEAM_BOTTOM_LIFT, face.normal, sr, sg, sb);
        if (face.normal > 0) {
          this.beatHoldBuffer.addQuad(nearTop, nearBottom, farBottom, farTop);
        } else {
          this.beatHoldBuffer.addQuad(nearTop, farTop, farBottom, nearBottom);
        }
      }
    }

    if (placement.release && placement.endVisible) {
      const fullNearZ = approachLocalZAt(placement.startTime, this.currentTime);
      const fullDepth = Math.max(0.001, fullNearZ - zFar);
      this.appendBeatHoldReleaseChevrons(zFar, fullDepth, zNear);
    }
  }

  private appendBeatHoldReleaseChevrons(
    zFar: number,
    fullDepth: number,
    visibleNearZ: number,
  ): void {
    const radius = SCENE_LAYOUT.highwayCurveRadius;
    const halfWidth = BEAT_HOLD_BAR_WIDTH / 2;
    const [r, g, b] = BEAT_HOLD_RELEASE_RGB;
    const maxExtent = Math.max(0.4, fullDepth - 0.25);
    const unit = Math.min(1, maxExtent / 3);
    const chevronDepth = 1.15 * unit;
    const spacing = 0.85 * unit;
    const thickness = chevronDepth * 0.5;
    const across = 16;
    const arrowLift = BEAT_HOLD_BEAM_TOP_LIFT + BEAT_HOLD_RELEASE_ARROW_OFFSET;

    for (let band = 0; band < 2; band += 1) {
      const apexZ = zFar + (0.2 + band * spacing) * unit;
      const outerPoints: PlanarPoint[] = [];
      const innerPoints: PlanarPoint[] = [];
      for (let index = 0; index <= across; index += 1) {
        const x = -halfWidth + (2 * halfWidth * index) / across;
        const ratio = Math.abs(x) / halfWidth;
        const farZ = apexZ + ratio * chevronDepth;
        const nearZ = farZ + thickness;
        outerPoints.push({ x, z: farZ });
        innerPoints.push({ x, z: nearZ });
      }
      for (let index = 0; index < across; index += 1) {
        const outerLeft = outerPoints[index];
        const outerRight = outerPoints[index + 1];
        const innerLeft = innerPoints[index];
        const innerRight = innerPoints[index + 1];
        if (
          outerLeft === undefined ||
          outerRight === undefined ||
          innerLeft === undefined ||
          innerRight === undefined
        ) {
          continue;
        }
        const clipped = clipPolygonZ(
          [outerLeft, innerLeft, innerRight, outerRight],
          zFar,
          visibleNearZ,
        );
        if (clipped.length < 3) continue;
        const vertices = clipped.map((point) => {
          const normal = createHighwayNormal(point.x, radius);
          return this.beatHoldBuffer.addVertex(
            point.x,
            highwayCurveY(point.x, radius) + arrowLift,
            point.z,
            normal[0],
            normal[1],
            normal[2],
            r,
            g,
            b,
          );
        });
        const first = vertices[0];
        if (first === undefined) continue;
        for (let vertex = 1; vertex < vertices.length - 1; vertex += 1) {
          const second = vertices[vertex];
          const third = vertices[vertex + 1];
          if (second !== undefined && third !== undefined) {
            this.beatHoldBuffer.addTriangle(first, second, third);
          }
        }
      }
    }
  }

  private updateZones(placements: readonly AdvancedPlacement[]): void {
    this.zoneBuffer.reset();
    for (const placement of placements) {
      if (placement.kind === "zone") {
        this.appendZoneBand(placement);
      }
    }
    this.zoneBuffer.commit();
  }

  private appendZoneBand(placement: ZonePlacement): void {
    const zNear = approachLocalZAt(placement.visibleStartTime, this.currentTime);
    const zFar = approachLocalZAt(placement.visibleEndTime, this.currentTime);
    const depth = zNear - zFar;
    if (!(depth > 0)) return;
    const radius = SCENE_LAYOUT.highwayCurveRadius;
    const halfWidth = (SCENE_LAYOUT.highwayWidth * ZONE_BAND_WIDTH_FACTOR) / 2;
    const [accentR, accentG, accentB] = ZONE_COLOR_RGB[placement.zoneKind];
    const zoneBaseShade = SCENE_PALETTE.shading.zoneBase;
    const baseR = accentR * zoneBaseShade;
    const baseG = accentG * zoneBaseShade;
    const baseB = accentB * zoneBaseShade;
    const addBaseVertex = (x: number, z: number): number =>
      this.zoneBuffer.addVertex(
        x,
        highwayCurveY(x, radius) + ZONE_BAND_TOP_LIFT,
        z,
        0,
        1,
        0,
        baseR,
        baseG,
        baseB,
      );
    const addArrowVertex = (x: number, z: number): number =>
      this.zoneBuffer.addVertex(
        x,
        highwayCurveY(x, radius) + ZONE_BAND_TOP_LIFT + ZONE_ARROW_LIFT,
        z,
        0,
        1,
        0,
        accentR,
        accentG,
        accentB,
      );

    const across = 16;
    const nearRow: number[] = [];
    const farRow: number[] = [];
    for (let index = 0; index <= across; index += 1) {
      const x = -halfWidth + (2 * halfWidth * index) / across;
      nearRow.push(addBaseVertex(x, zNear));
      farRow.push(addBaseVertex(x, zFar));
    }
    for (let index = 0; index < across; index += 1) {
      const nearLeft = nearRow[index];
      const nearRight = nearRow[index + 1];
      const farLeft = farRow[index];
      const farRight = farRow[index + 1];
      if (
        nearLeft !== undefined &&
        nearRight !== undefined &&
        farLeft !== undefined &&
        farRight !== undefined
      ) {
        this.zoneBuffer.addQuad(nearLeft, nearRight, farRight, farLeft);
      }
    }

    const cellWidth = (2 * halfWidth) / ZONE_CELL_COUNT;
    const arrowWidth = cellWidth * 0.74;
    const fullNear = approachLocalZAt(placement.startTime, this.currentTime);
    const fullFar = approachLocalZAt(placement.endTime, this.currentTime);
    const fullDepth = fullNear - fullFar;
    if (!(fullDepth > 0)) return;
    const rowCount = Math.min(6, Math.max(1, Math.floor(fullDepth / 1.9)));
    const rowSpacing = fullDepth / rowCount;
    const arrowHeight = Math.min(1.45, rowSpacing * 0.74);

    for (let row = 0; row < rowCount; row += 1) {
      const centerZ = fullNear - rowSpacing * (row + 0.5);
      for (let cell = 0; cell < ZONE_CELL_COUNT; cell += 1) {
        const centerX = -halfWidth + cellWidth * (cell + 0.5);
        const direction =
          placement.zoneKind === "spinLeft"
            ? -1
            : placement.zoneKind === "spinRight"
              ? 1
              : (cell + row) % 2 === 0
                ? 1
                : -1;
        const backX = centerX - direction * (arrowWidth / 2);
        const tipX = centerX + direction * (arrowWidth / 2);
        const notchX = backX + direction * (arrowWidth * 0.38);
        const farZ = centerZ - arrowHeight / 2;
        const nearZ = centerZ + arrowHeight / 2;
        const backFar: PlanarPoint = { x: backX, z: farZ };
        const tip: PlanarPoint = { x: tipX, z: centerZ };
        const backNear: PlanarPoint = { x: backX, z: nearZ };
        const notch: PlanarPoint = { x: notchX, z: centerZ };
        const triangles: Array<[PlanarPoint, PlanarPoint, PlanarPoint]> = [
          [backFar, tip, notch],
          [tip, backNear, notch],
        ];
        for (const triangle of triangles) {
          const clipped = clipPolygonZ(triangle, zFar, zNear);
          if (clipped.length < 3) continue;
          const vertices = clipped.map((point) => addArrowVertex(point.x, point.z));
          const first = vertices[0];
          if (first === undefined) continue;
          for (let index = 1; index < vertices.length - 1; index += 1) {
            const second = vertices[index];
            const third = vertices[index + 1];
            if (second !== undefined && third !== undefined) {
              this.zoneBuffer.addTriangle(first, second, third);
            }
          }
        }
      }
    }
  }

  private commitNoteInstances(mesh: InstancedMesh, count: number): void {
    mesh.count = count;
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) {
      mesh.instanceColor.needsUpdate = true;
    }
  }

  private createNoteInstances(geometry: BufferGeometry, material: Material): InstancedMesh {
    this.trackGeometry(geometry);
    this.trackMaterial(material);
    const mesh = new InstancedMesh(geometry, material, NOTE_INSTANCE_CAPACITY);
    mesh.count = 0;
    mesh.frustumCulled = false;
    this.tempColor.set(SCENE_PALETTE.neutral);
    mesh.setColorAt(0, this.tempColor);
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) {
      mesh.instanceColor.needsUpdate = true;
    }
    this.highwayGroup.add(mesh);
    return mesh;
  }

  private render(): void {
    this.webgl.render(this.scene, this.camera);
  }

  private trackGeometry<T extends BufferGeometry>(geometry: T): T {
    this.geometries.push(geometry);
    return geometry;
  }

  private trackMaterial<T extends Material>(material: T): T {
    this.materials.push(material);
    return material;
  }

  private createMesh(geometry: BufferGeometry, material: Material): Mesh {
    this.trackGeometry(geometry);
    return new Mesh(geometry, material);
  }

  private addMesh(parent: Object3D, geometry: BufferGeometry, material: Material): Mesh {
    const mesh = this.createMesh(geometry, material);
    parent.add(mesh);
    return mesh;
  }

  private buildLighting(): void {
    const lighting = SCENE_PALETTE.lighting;
    const hemisphere = new HemisphereLight(
      lighting.hemisphereSky,
      lighting.hemisphereGround,
      lighting.hemisphereIntensity,
    );
    this.scene.add(hemisphere);
    const key = new DirectionalLight(lighting.key, lighting.keyIntensity);
    key.position.set(lighting.keyPosition[0], lighting.keyPosition[1], lighting.keyPosition[2]);
    this.scene.add(key);
  }

  private buildEnvironment(): void {
    this.buildBackdrop();
  }

  private buildBackdrop(): void {
    const sky = SCENE_PALETTE.sky;
    const camera = this.camera;
    camera.updateMatrixWorld();
    const forward = new Vector3(0, 0, -1).applyQuaternion(camera.quaternion);
    const right = new Vector3(1, 0, 0).applyQuaternion(camera.quaternion);
    const up = new Vector3(0, 1, 0).applyQuaternion(camera.quaternion);
    const tanHalfFov = Math.tan((SCENE_LAYOUT.cameraFov * Math.PI) / 360);
    const aspect = 16 / 9;
    const pointAt = (ndcX: number, ndcY: number, depth: number): Vector3 =>
      new Vector3()
        .copy(camera.position)
        .addScaledVector(forward, depth)
        .addScaledVector(right, ndcX * depth * tanHalfFov * aspect)
        .addScaledVector(up, ndcY * depth * tanHalfFov);
    const random = createSeededRandom(0x51a7c0de);

    const glowGeometry = this.trackGeometry(createBackdropGlowGeometry());
    const addGlow = (
      ndcX: number,
      ndcY: number,
      depth: number,
      fractionX: number,
      fractionY: number,
      color: string,
      opacity: number,
      pulse: number,
      drift: number,
    ): void => {
      const material = this.trackMaterial(
        createAccentMaterial({
          color,
          vertexColors: true,
          transparent: true,
          opacity,
          blending: AdditiveBlending,
          depthWrite: false,
          fog: false,
          side: DoubleSide,
        }),
      );
      const mesh = new Mesh(glowGeometry, material);
      const position = pointAt(ndcX, ndcY, depth);
      mesh.position.copy(position);
      mesh.quaternion.copy(camera.quaternion);
      mesh.scale.set(fractionX * depth * tanHalfFov * aspect, fractionY * depth * tanHalfFov, 1);
      this.scene.add(mesh);
      this.backdropGlowMaterials.push({
        mesh,
        material,
        basePosition: position.clone(),
        phase: random() * Math.PI * 2,
        drift,
        opacity,
        pulse,
      });
    };

    // horizon bands and soft nebula glows spread across the whole frame
    addGlow(
      0,
      0.24,
      138,
      1.25,
      0.44,
      sky.horizonGlowSecondary,
      sky.horizonSecondaryOpacity,
      sky.horizonSecondaryPulse,
      0.5,
    );
    addGlow(
      0,
      0.34,
      132,
      0.85,
      0.27,
      sky.horizonGlow,
      sky.horizonGlowOpacity,
      sky.horizonGlowPulse,
      0.4,
    );
    addGlow(-0.64, 0.56, 140, 0.74, 0.56, sky.horizonGlowSecondary, 0.12, 0.02, 1.8);
    addGlow(0.68, 0.14, 145, 0.64, 0.52, sky.nebulaViolet, 0.12, 0.02, 2);
    addGlow(-0.6, -0.58, 136, 0.8, 0.54, sky.horizonGlowSecondary, 0.11, 0.02, 1.7);
    addGlow(0.62, -0.62, 142, 0.72, 0.5, sky.nebulaViolet, 0.1, 0.015, 1.9);
    addGlow(0.06, -0.16, 148, 0.56, 0.7, sky.horizonGlow, 0.06, 0.01, 2.2);

    const starRgb = toLinearRgb(sky.star);
    const coolRgb = toLinearRgb(sky.starCool);
    const accentRgb = toLinearRgb(sky.starAccent);
    const addStarLayer = (
      count: number,
      depthMin: number,
      depthMax: number,
      size: number,
      opacity: number,
      drift: number,
    ): void => {
      const basePositions = new Float32Array(count * 3);
      const baseColors = new Float32Array(count * 3);
      const positions = new Float32Array(count * 3);
      const colors = new Float32Array(count * 3);
      const phases = new Float32Array(count);
      const speeds = new Float32Array(count);
      for (let index = 0; index < count; index += 1) {
        const offset = index * 3;
        const ndcX = (random() * 2 - 1) * 1.2;
        const ndcY = (random() * 2 - 1) * 1.2;
        const depth = depthMin + random() * (depthMax - depthMin);
        const position = pointAt(ndcX, ndcY, depth);
        basePositions[offset] = position.x;
        basePositions[offset + 1] = position.y;
        basePositions[offset + 2] = position.z;
        const pick = random();
        const color = pick < 0.14 ? accentRgb : pick < 0.38 ? coolRgb : starRgb;
        const brightness = 0.45 + random() * 0.55;
        baseColors[offset] = color[0] * brightness;
        baseColors[offset + 1] = color[1] * brightness;
        baseColors[offset + 2] = color[2] * brightness;
        phases[index] = random() * Math.PI * 2;
        speeds[index] = 0.5 + random() * 1.8;
      }
      const geometry = new BufferGeometry();
      geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
      geometry.setAttribute("color", new Float32BufferAttribute(colors, 3));
      this.trackGeometry(geometry);
      const material = this.trackMaterial(
        new PointsMaterial({
          size,
          sizeAttenuation: true,
          vertexColors: true,
          transparent: true,
          opacity,
          depthWrite: false,
          blending: AdditiveBlending,
          toneMapped: false,
          fog: false,
        }),
      );
      const points = new Points(geometry, material);
      points.frustumCulled = false;
      this.scene.add(points);
      this.backdropStarLayers.push({
        geometry,
        basePositions,
        baseColors,
        phases,
        speeds,
        drift,
      });
    };
    addStarLayer(300, 108, 150, 0.58, 0.62, 1);
    addStarLayer(90, 92, 125, 0.95, 0.82, 1.6);
  }

  private updateBackdrop(): void {
    const time = this.currentTime;
    const beat = this.timeline ? timeToBeat(this.timeline, time) : time * 2;
    const beatPhase = beat - Math.floor(beat);
    const pulse = Math.pow(1 - beatPhase, 3);
    for (const glow of this.backdropGlowMaterials) {
      glow.material.opacity = glow.opacity + glow.pulse * pulse;
      glow.mesh.position.set(
        glow.basePosition.x + Math.sin(time * 0.045 + glow.phase) * glow.drift * 1.6,
        glow.basePosition.y + Math.cos(time * 0.038 + glow.phase * 1.3) * glow.drift,
        glow.basePosition.z,
      );
    }
    for (const layer of this.backdropStarLayers) {
      const positionAttribute = layer.geometry.getAttribute("position");
      const colorAttribute = layer.geometry.getAttribute("color");
      if (!positionAttribute || !colorAttribute) continue;
      const positions = positionAttribute.array as Float32Array;
      const colors = colorAttribute.array as Float32Array;
      const count = layer.phases.length;
      for (let index = 0; index < count; index += 1) {
        const offset = index * 3;
        const phase = layer.phases[index] ?? 0;
        const speed = layer.speeds[index] ?? 1;
        positions[offset] =
          (layer.basePositions[offset] ?? 0) + Math.sin(time * 0.09 + phase) * layer.drift;
        positions[offset + 1] =
          (layer.basePositions[offset + 1] ?? 0) +
          Math.cos(time * 0.07 + phase * 1.3) * layer.drift * 0.7;
        positions[offset + 2] =
          (layer.basePositions[offset + 2] ?? 0) +
          Math.sin(time * 0.05 + phase * 0.6) * layer.drift * 0.5;
        const twinkle = 0.35 + 0.65 * (0.5 + 0.5 * Math.sin(time * speed + phase));
        colors[offset] = (layer.baseColors[offset] ?? 0) * twinkle;
        colors[offset + 1] = (layer.baseColors[offset + 1] ?? 0) * twinkle;
        colors[offset + 2] = (layer.baseColors[offset + 2] ?? 0) * twinkle;
      }
      positionAttribute.needsUpdate = true;
      colorAttribute.needsUpdate = true;
    }
  }

  private buildHighway(): Group {
    const group = new Group();
    group.position.set(0, 0, SCENE_LAYOUT.highwayNearZ);
    group.rotation.x = SCENE_LAYOUT.highwayPitch;
    this.scene.add(group);

    const { highwayFarZ, highwayNearZ, highwayWidth, highwayDeckWidth, highwayLaneCount } =
      SCENE_LAYOUT;
    const length = highwayNearZ - highwayFarZ;
    const midZ = -length / 2;
    const curveRadius = SCENE_LAYOUT.highwayCurveRadius;

    const materials = SCENE_PALETTE.materials;
    const palette = SCENE_PALETTE.track;
    const opacities = SCENE_PALETTE.opacities;
    const slabMaterial = this.trackMaterial(
      createSurfaceMaterial({
        color: palette.deck,
        roughness: materials.deckRoughness,
        metalness: materials.deckMetalness,
        side: DoubleSide,
      }),
    );
    const slab = this.addMesh(
      group,
      createCurvedStripGeometry(highwayDeckWidth, length, curveRadius, 0, 28),
      slabMaterial,
    );
    slab.position.set(0, 0, midZ);

    const railMaterial = this.trackMaterial(
      createSurfaceMaterial({
        color: palette.rail,
        emissive: palette.railEmissive,
        emissiveIntensity: materials.railEmissiveIntensity,
        roughness: materials.railRoughness,
        metalness: materials.railMetalness,
      }),
    );
    const neonRailMaterial = this.trackMaterial(
      createAccentMaterial({
        color: palette.neonRail,
        transparent: true,
        opacity: opacities.neonRail,
      }),
    );
    for (const side of [-1, 1]) {
      const railX = side * (highwayDeckWidth / 2 + 0.07);
      const rail = this.addMesh(group, new BoxGeometry(0.09, 0.11, length), railMaterial);
      rail.position.set(railX, highwayCurveY(railX, curveRadius) + 0.05, midZ);

      const neonX = side * (highwayDeckWidth / 2 + 0.16);
      const neon = this.addMesh(
        group,
        new BoxGeometry(0.035, 0.035, length - 1.2),
        neonRailMaterial,
      );
      neon.position.set(neonX, highwayCurveY(neonX, curveRadius) + 0.09, midZ);
    }

    const dividerMaterial = this.trackMaterial(
      createAccentMaterial({
        color: palette.divider,
        transparent: true,
        opacity: opacities.divider,
      }),
    );
    for (let lane = 1; lane < highwayLaneCount; lane += 1) {
      const x = -highwayWidth / 2 + (lane * highwayWidth) / highwayLaneCount;
      const divider = this.addMesh(
        group,
        new BoxGeometry(0.022, 0.014, length - 0.4),
        dividerMaterial,
      );
      divider.position.set(x, highwayCurveY(x, curveRadius) + 0.012, midZ);
    }

    const laneEdgeMaterial = this.trackMaterial(
      createAccentMaterial({
        color: palette.laneEdge,
        transparent: true,
        opacity: opacities.laneEdge,
      }),
    );
    for (const side of [-1, 1]) {
      const x = side * (highwayWidth / 2 + 0.025);
      const edge = this.addMesh(
        group,
        new BoxGeometry(0.03, 0.014, length - 0.4),
        laneEdgeMaterial,
      );
      edge.position.set(x, highwayCurveY(x, curveRadius) + 0.013, midZ);
    }

    const flowMaterial = this.trackMaterial(
      createAccentMaterial({
        color: palette.flow,
        transparent: true,
        opacity: opacities.flow,
        side: DoubleSide,
      }),
    );
    const accentFlowMaterial = this.trackMaterial(
      createAccentMaterial({
        color: palette.flowAccent,
        transparent: true,
        opacity: opacities.flowAccent,
        side: DoubleSide,
      }),
    );
    this.flowBaseMaterial = flowMaterial;
    this.flowAccentMaterial = accentFlowMaterial;
    for (let index = 0; index < SCENE_LAYOUT.flowRowCount; index += 1) {
      const row = this.addMesh(
        group,
        createCurvedStripGeometry(
          highwayWidth * 0.94,
          index % 4 === 0 ? 0.08 : 0.045,
          curveRadius,
          0.028,
          28,
        ),
        flowMaterial,
      );
      row.visible = false;
      this.flowRows.push(row);
    }
    return group;
  }

  private buildWheel(): void {
    const group = new Group();
    group.position.set(0, SCENE_LAYOUT.wheelCenterY, SCENE_LAYOUT.wheelCenterZ);
    this.scene.add(group);

    const halfAngle = SCENE_LAYOUT.wheelArcHalfAngle;
    const segmentInner = SCENE_LAYOUT.wheelSegmentInnerRadius;
    const segmentOuter = SCENE_LAYOUT.wheelSegmentOuterRadius;
    const casingOuter = SCENE_LAYOUT.wheelCasingOuterRadius;
    const casingInner = SCENE_LAYOUT.wheelCasingInnerRadius;
    const wheel = SCENE_PALETTE.wheel;
    const materials = SCENE_PALETTE.materials;
    const opacities = SCENE_PALETTE.opacities;

    const addArc = (
      inner: number,
      outer: number,
      start: number,
      end: number,
      depth: number,
      bevel: number,
      z: number,
      material: Material,
      steps = 24,
    ): Mesh => {
      const mesh = this.addMesh(
        group,
        createArcBandSolidGeometry(inner, outer, start, end, depth, bevel, steps),
        material,
      );
      mesh.position.z = z;
      return mesh;
    };

    const casingMaterial = this.trackMaterial(
      createSurfaceMaterial({
        color: wheel.casing,
        roughness: materials.wheelRoughness,
        metalness: materials.wheelMetalness,
      }),
    );
    const rimMaterial = this.trackMaterial(
      createSurfaceMaterial({
        color: wheel.rim,
        roughness: materials.wheelRoughness,
        metalness: materials.wheelMetalness,
      }),
    );
    const grooveMaterial = this.trackMaterial(
      createSurfaceMaterial({
        color: wheel.groove,
        roughness: materials.wheelRoughness,
        metalness: materials.wheelMetalness,
      }),
    );
    const hubMaterial = this.trackMaterial(
      createSurfaceMaterial({
        color: wheel.hub,
        roughness: materials.wheelRoughness,
        metalness: materials.wheelMetalness,
      }),
    );
    const trimMaterial = this.trackMaterial(
      createAccentMaterial({
        color: wheel.trim,
        transparent: true,
        opacity: opacities.wheelTrim,
      }),
    );
    const glowMaterial = this.trackMaterial(
      createSurfaceMaterial({
        color: wheel.outerGlow,
        emissive: wheel.outerGlow,
        emissiveIntensity: materials.wheelGlowEmissiveIntensity,
        roughness: 0.3,
        metalness: 0.08,
      }),
    );
    const glowCoreMaterial = this.trackMaterial(
      createAccentMaterial({
        color: wheel.glowCore,
      }),
    );
    const segmentBorderMaterial = this.trackMaterial(
      createAccentMaterial({
        color: wheel.segmentBorder,
        transparent: true,
        opacity: opacities.wheelSegmentBorder,
      }),
    );
    const tickMinorMaterial = this.trackMaterial(
      createAccentMaterial({
        color: wheel.tick,
        transparent: true,
        opacity: opacities.wheelTickMinor,
      }),
    );
    const tickMajorMaterial = this.trackMaterial(
      createAccentMaterial({
        color: wheel.tickMajor,
      }),
    );
    const segmentMaterials = {
      blue: this.trackMaterial(
        createSurfaceMaterial({
          color: SCENE_PALETTE.notes.blue,
          roughness: materials.wheelRoughness,
          metalness: materials.wheelMetalness,
        }),
      ),
      red: this.trackMaterial(
        createSurfaceMaterial({
          color: SCENE_PALETTE.notes.red,
          roughness: materials.wheelRoughness,
          metalness: materials.wheelMetalness,
        }),
      ),
    };

    // layered body and hub behind the rim
    addArc(2.18, casingInner, -halfAngle, halfAngle, 0.22, 0.028, -0.06, hubMaterial, 32);
    addArc(casingInner, casingOuter, -halfAngle, halfAngle, 0.26, 0.032, -0.05, casingMaterial, 32);
    addArc(
      casingInner + 0.075,
      casingOuter - 0.075,
      -halfAngle + 0.008,
      halfAngle - 0.008,
      0.1,
      0.02,
      0.03,
      rimMaterial,
      32,
    );
    addArc(
      casingInner - 0.08,
      casingInner - 0.035,
      -halfAngle + 0.02,
      halfAngle - 0.02,
      0.05,
      0.012,
      0.045,
      trimMaterial,
      28,
    );
    addArc(
      casingInner + 0.005,
      casingInner + 0.065,
      -halfAngle,
      halfAngle,
      0.055,
      0.012,
      0.075,
      trimMaterial,
      32,
    );

    // recessed tick channel and segment bed
    addArc(
      2.705,
      segmentInner - 0.025,
      -halfAngle + 0.012,
      halfAngle - 0.012,
      0.065,
      0.014,
      0.055,
      grooveMaterial,
      32,
    );
    addArc(
      segmentInner - 0.055,
      segmentOuter + 0.055,
      -halfAngle,
      halfAngle,
      0.065,
      0.014,
      0.045,
      grooveMaterial,
      32,
    );
    addArc(
      segmentInner - 0.045,
      segmentInner - 0.005,
      -halfAngle,
      halfAngle,
      0.04,
      0.008,
      0.075,
      segmentBorderMaterial,
      32,
    );
    addArc(
      segmentOuter + 0.005,
      segmentOuter + 0.045,
      -halfAngle,
      halfAngle,
      0.04,
      0.008,
      0.075,
      segmentBorderMaterial,
      32,
    );

    // beveled colour wedges seated on the recessed bed
    const segmentCount = wheel.segments.length;
    const gap = 0.036;
    const totalAngle = halfAngle * 2 - 0.05;
    const segmentAngle = (totalAngle - gap * (segmentCount - 1)) / segmentCount;
    for (let index = 0; index < segmentCount; index += 1) {
      const start = -halfAngle + 0.025 + index * (segmentAngle + gap);
      const segmentColor = wheel.segments[index] ?? "blue";
      addArc(
        segmentInner,
        segmentOuter,
        start + 0.006,
        start + segmentAngle - 0.006,
        0.115,
        0.022,
        0.1,
        segmentMaterials[segmentColor],
        18,
      );
    }

    // emissive mint rim with a bright core strip
    addArc(
      casingOuter - 0.03,
      casingOuter + 0.035,
      -halfAngle,
      halfAngle,
      0.105,
      0.02,
      0.04,
      glowMaterial,
      32,
    );
    addArc(
      casingOuter - 0.005,
      casingOuter + 0.012,
      -halfAngle + 0.004,
      halfAngle - 0.004,
      0.045,
      0.008,
      0.07,
      glowCoreMaterial,
      32,
    );

    // radial tick marks in the recessed channel
    const tickCount = 21;
    const tickHalfAngle = halfAngle - 0.08;
    const tickRadius = 2.83;
    const minorTickGeometry = this.trackGeometry(new BoxGeometry(0.024, 0.095, 0.032));
    const majorTickGeometry = this.trackGeometry(new BoxGeometry(0.046, 0.155, 0.042));
    for (let index = 0; index < tickCount; index += 1) {
      const angle = -tickHalfAngle + (index * tickHalfAngle * 2) / (tickCount - 1);
      const major = index % 5 === 0;
      const tick = new Mesh(
        major ? majorTickGeometry : minorTickGeometry,
        major ? tickMajorMaterial : tickMinorMaterial,
      );
      tick.position.set(Math.sin(angle) * tickRadius, Math.cos(angle) * tickRadius, 0.105);
      tick.rotation.z = -angle;
      group.add(tick);
    }
  }
}

export const createSceneRenderer = (options: SceneRendererOptions): SceneRenderer =>
  new ThreeSceneRenderer(options);
