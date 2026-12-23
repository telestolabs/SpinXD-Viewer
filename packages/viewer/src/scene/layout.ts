export const SCENE_LAYOUT = {
  highwayFarZ: -18,
  highwayNearZ: 2.4,
  highwayWidth: 4.8,
  highwayLaneCount: 8,
  flowRowCount: 16,
  wheelCenterZ: 1.1,
  wheelOuterRadius: 1.32,
  wheelInnerRadius: 0.82,
  wheelHubRadius: 0.62,
  cameraFov: 52,
  cameraPosition: [0, 3.5, 6.8],
  cameraLookAt: [0, 0, -4],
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

export const flowRowZ = (
  beat: number,
  rowIndex: number,
  rowCount: number = SCENE_LAYOUT.flowRowCount,
  farZ: number = SCENE_LAYOUT.highwayFarZ,
  nearZ: number = SCENE_LAYOUT.highwayNearZ,
): number => {
  assertFinite(beat, "beat");
  assertPositiveInteger(rowCount, "rowCount");
  if (!Number.isInteger(rowIndex) || rowIndex < 0 || rowIndex >= rowCount) {
    throw new RangeError(`rowIndex must be an integer from 0 to ${rowCount - 1}`);
  }
  assertFinite(farZ, "farZ");
  assertFinite(nearZ, "nearZ");
  if (nearZ <= farZ) {
    throw new RangeError("nearZ must be greater than farZ");
  }

  const span = nearZ - farZ;
  const wrapped = (((rowIndex + beat) % rowCount) + rowCount) % rowCount;
  return farZ + (wrapped / rowCount) * span;
};
