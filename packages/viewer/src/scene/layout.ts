export const SCENE_LAYOUT = {
  highwayFarZ: -72,
  highwayNearZ: 2.4,
  highwayWidth: 3.8,
  highwaySideMargin: 0.34,
  highwayDeckWidth: 4.48,
  highwayPitch: 0.09,
  highwayCurveRadius: 6.8,
  highwayLaneCount: 8,
  flowRowCount: 48,
  wheelCenterY: -1.51,
  wheelCenterZ: 5.4,
  wheelArcHalfAngle: 0.5,
  wheelSegmentInnerRadius: 2.97,
  wheelSegmentOuterRadius: 3.27,
  wheelCasingInnerRadius: 2.61,
  wheelCasingOuterRadius: 3.39,
  cameraFov: 44,
  cameraMaxFov: 78,
  cameraPortraitWheelWidth: 0.86,
  cameraPosition: [0, 3.4, 9.5],
  cameraLookAt: [0, 0.2, -6],
  noteApproachTime: 1.5,
  noteApproachDistance: 72,
  noteHitZ: -1.8,
  noteBehindWheelZ: 0,
  maxPixelRatio: 2,
} as const;

export interface SceneViewport {
  cssWidth: number;
  cssHeight: number;
  pixelRatio: number;
  drawingWidth: number;
  drawingHeight: number;
}

const assertFinite = (value: number, name: string): void => {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    throw new RangeError(`${name} must be a finite number`);
  }
};

const cameraWheelProjection = (): number => {
  const [px, py, pz] = SCENE_LAYOUT.cameraPosition;
  const [lx, ly, lz] = SCENE_LAYOUT.cameraLookAt;
  const dx = lx - px;
  const dy = ly - py;
  const dz = lz - pz;
  const length = Math.hypot(dx, dy, dz);
  const fx = dx / length;
  const fy = dy / length;
  const fz = dz / length;
  const rightLength = Math.hypot(fz, fx);
  const rx = -fz / rightLength;
  const rz = fx / rightLength;
  const radius = SCENE_LAYOUT.wheelCasingOuterRadius + 0.035;
  const wx = Math.sin(SCENE_LAYOUT.wheelArcHalfAngle) * radius;
  const wy = SCENE_LAYOUT.wheelCenterY + Math.cos(SCENE_LAYOUT.wheelArcHalfAngle) * radius;
  const wz = SCENE_LAYOUT.wheelCenterZ + 0.1;
  const vx = wx - px;
  const vy = wy - py;
  const vz = wz - pz;
  const depth = vx * fx + vy * fy + vz * fz;
  return Math.abs(vx * rx + vz * rz) / depth;
};

const WHEEL_CAMERA_PROJECTION = cameraWheelProjection();

export const cameraFovForAspect = (aspect: number): number => {
  assertFinite(aspect, "aspect");
  if (aspect <= 0) {
    throw new RangeError("aspect must be greater than 0");
  }
  const baseTan = Math.tan((SCENE_LAYOUT.cameraFov * Math.PI) / 360);
  const requiredTan = Math.max(
    baseTan,
    WHEEL_CAMERA_PROJECTION / (SCENE_LAYOUT.cameraPortraitWheelWidth * aspect),
  );
  const fov = (Math.atan(requiredTan) * 360) / Math.PI;
  return Math.min(SCENE_LAYOUT.cameraMaxFov, fov);
};

const assertPositiveInteger = (value: number, name: string): void => {
  if (!Number.isInteger(value) || value < 1) {
    throw new RangeError(`${name} must be a positive integer`);
  }
};

export const calculateViewport = (
  cssWidth: number,
  cssHeight: number,
  devicePixelRatio = 1,
  maxPixelRatio: number = SCENE_LAYOUT.maxPixelRatio,
): SceneViewport => {
  assertFinite(cssWidth, "cssWidth");
  assertFinite(cssHeight, "cssHeight");
  if (cssWidth < 0 || cssHeight < 0) {
    throw new RangeError("viewport dimensions must be at least 0");
  }
  assertFinite(devicePixelRatio, "devicePixelRatio");
  if (devicePixelRatio <= 0) {
    throw new RangeError("devicePixelRatio must be greater than 0");
  }
  assertFinite(maxPixelRatio, "maxPixelRatio");
  if (maxPixelRatio < 1) {
    throw new RangeError("maxPixelRatio must be at least 1");
  }

  const pixelRatio = Math.min(Math.max(1, devicePixelRatio), maxPixelRatio);
  return {
    cssWidth,
    cssHeight,
    pixelRatio,
    drawingWidth: Math.max(1, Math.round(cssWidth * pixelRatio)),
    drawingHeight: Math.max(1, Math.round(cssHeight * pixelRatio)),
  };
};

export const laneCenterX = (
  laneIndex: number,
  laneCount: number = SCENE_LAYOUT.highwayLaneCount,
  width: number = SCENE_LAYOUT.highwayWidth,
): number => {
  assertPositiveInteger(laneCount, "laneCount");
  if (!Number.isInteger(laneIndex) || laneIndex < 0 || laneIndex >= laneCount) {
    throw new RangeError(`laneIndex must be an integer from 0 to ${laneCount - 1}`);
  }
  assertFinite(width, "width");
  if (width <= 0) {
    throw new RangeError("width must be greater than 0");
  }
  const laneWidth = width / laneCount;
  return -width / 2 + (laneIndex + 0.5) * laneWidth;
};

export const highwayCurveY = (
  x: number,
  radius: number = SCENE_LAYOUT.highwayCurveRadius,
): number => {
  assertFinite(x, "x");
  assertFinite(radius, "radius");
  if (radius <= 0) {
    throw new RangeError("radius must be greater than 0");
  }
  if (Math.abs(x) > radius) {
    throw new RangeError("x must be within the curve radius");
  }
  return Math.sqrt(radius * radius - x * x) - radius;
};

export type SceneNoteColor = "blue" | "red";

export const noteColumnX = (
  column: number,
  width: number = SCENE_LAYOUT.highwayWidth,
  divisions: number = SCENE_LAYOUT.highwayLaneCount,
): number => {
  assertFinite(column, "column");
  if (!Number.isInteger(column)) {
    throw new RangeError("column must be an integer");
  }
  assertFinite(width, "width");
  if (width <= 0) {
    throw new RangeError("width must be greater than 0");
  }
  assertPositiveInteger(divisions, "divisions");
  return (-column * width) / divisions;
};

export const noteLaneX = (
  column: number,
  width: number = SCENE_LAYOUT.highwayWidth,
  divisions: number = SCENE_LAYOUT.highwayLaneCount,
): number => noteColumnX(column, width, divisions);

export const noteApproachSpeed = (
  approachTime: number = SCENE_LAYOUT.noteApproachTime,
  approachDistance: number = SCENE_LAYOUT.noteApproachDistance,
): number => {
  assertFinite(approachTime, "approachTime");
  assertFinite(approachDistance, "approachDistance");
  if (approachTime <= 0) {
    throw new RangeError("approachTime must be greater than 0");
  }
  if (approachDistance < 0) {
    throw new RangeError("approachDistance must be at least 0");
  }
  return approachDistance / approachTime;
};

export const approachLocalZAt = (
  eventTime: number,
  currentTime: number,
  approachTime: number = SCENE_LAYOUT.noteApproachTime,
  approachDistance: number = SCENE_LAYOUT.noteApproachDistance,
): number => {
  assertFinite(eventTime, "eventTime");
  assertFinite(currentTime, "currentTime");
  return SCENE_LAYOUT.noteHitZ - ((eventTime - currentTime) / approachTime) * approachDistance;
};

export interface NoteApproachState {
  visible: boolean;
  progress: number;
  localZ: number;
}

export const noteBehindTravelTime = (): number =>
  (SCENE_LAYOUT.noteBehindWheelZ - SCENE_LAYOUT.noteHitZ) / noteApproachSpeed();

export const noteApproachAt = (
  noteTime: number,
  currentTime: number,
  approachTime: number = SCENE_LAYOUT.noteApproachTime,
  approachDistance: number = SCENE_LAYOUT.noteApproachDistance,
): NoteApproachState => {
  assertFinite(noteTime, "noteTime");
  assertFinite(currentTime, "currentTime");
  assertFinite(approachTime, "approachTime");
  assertFinite(approachDistance, "approachDistance");
  if (approachTime <= 0) {
    throw new RangeError("approachTime must be greater than 0");
  }
  if (approachDistance < 0) {
    throw new RangeError("approachDistance must be at least 0");
  }
  const progress = (noteTime - currentTime) / approachTime;
  return {
    visible: progress >= 0 && progress <= 1,
    progress,
    localZ: approachLocalZAt(noteTime, currentTime, approachTime, approachDistance),
  };
};

export const noteVisibleAt = (
  noteTime: number,
  currentTime: number,
  approachTime: number = SCENE_LAYOUT.noteApproachTime,
  approachDistance: number = SCENE_LAYOUT.noteApproachDistance,
): boolean => {
  const state = noteApproachAt(noteTime, currentTime, approachTime, approachDistance);
  return state.progress <= 1 && state.localZ <= SCENE_LAYOUT.noteBehindWheelZ;
};
