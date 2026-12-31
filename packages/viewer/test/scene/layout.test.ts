import { describe, expect, it } from "vitest";

import {
  SCENE_LAYOUT,
  approachLocalZAt,
  calculateViewport,
  cameraFovForAspect,
  highwayCurveY,
  laneCenterX,
  noteApproachSpeed,
  noteBehindTravelTime,
  noteVisibleAt,
} from "../../src/scene/layout";

describe("scene layout", () => {
  it("calculates viewport sizes with capped DPR", () => {
    expect(calculateViewport(800, 450, 1)).toEqual({
      cssWidth: 800,
      cssHeight: 450,
      pixelRatio: 1,
      drawingWidth: 800,
      drawingHeight: 450,
    });
    expect(calculateViewport(800, 450, 2)).toEqual({
      cssWidth: 800,
      cssHeight: 450,
      pixelRatio: 2,
      drawingWidth: 1600,
      drawingHeight: 900,
    });
    expect(calculateViewport(800, 450, 3)).toMatchObject({
      pixelRatio: 2,
      drawingWidth: 1600,
      drawingHeight: 900,
    });
    expect(calculateViewport(800, 450, 3, 3)).toMatchObject({
      pixelRatio: 3,
      drawingWidth: 2400,
      drawingHeight: 1350,
    });
    expect(calculateViewport(801, 451, 1.5)).toMatchObject({
      pixelRatio: 1.5,
      drawingWidth: 1202,
      drawingHeight: 677,
    });
    expect(calculateViewport(800, 450, 0.5)).toMatchObject({ pixelRatio: 1 });
  });

  it("rejects invalid viewport values", () => {
    expect(() => calculateViewport(-1, 450)).toThrow(RangeError);
    expect(() => calculateViewport(800, Number.NaN)).toThrow(RangeError);
    expect(() => calculateViewport(800, 450, Number.NaN)).toThrow(RangeError);
    expect(() => calculateViewport(800, 450, 0)).toThrow(RangeError);
    expect(() => calculateViewport(800, 450, 1, 0.5)).toThrow(RangeError);
  });

  it("keeps the base camera for wide stages and widens FOV on portrait stages", () => {
    expect(cameraFovForAspect(16 / 9)).toBeCloseTo(SCENE_LAYOUT.cameraFov, 9);
    expect(cameraFovForAspect(16 / 10)).toBeCloseTo(SCENE_LAYOUT.cameraFov, 9);
    expect(cameraFovForAspect(4 / 3)).toBeCloseTo(SCENE_LAYOUT.cameraFov, 9);
    expect(cameraFovForAspect(1)).toBeGreaterThan(SCENE_LAYOUT.cameraFov);
    expect(cameraFovForAspect(4 / 5)).toBeGreaterThan(cameraFovForAspect(1));
    expect(cameraFovForAspect(9 / 16)).toBeGreaterThan(cameraFovForAspect(4 / 5));
    expect(cameraFovForAspect(4 / 5)).toBeLessThan(SCENE_LAYOUT.cameraMaxFov);
    expect(cameraFovForAspect(9 / 16)).toBeLessThanOrEqual(SCENE_LAYOUT.cameraMaxFov);
    expect(cameraFovForAspect(4 / 5)).toBeCloseTo(58, 0);
  });

  it("rejects invalid camera aspects", () => {
    expect(() => cameraFovForAspect(0)).toThrow(RangeError);
    expect(() => cameraFovForAspect(-1)).toThrow(RangeError);
    expect(() => cameraFovForAspect(Number.NaN)).toThrow(RangeError);
  });

  it("places lanes symmetrically across the highway", () => {
    const count = SCENE_LAYOUT.highwayLaneCount;
    const width = SCENE_LAYOUT.highwayWidth;
    expect(laneCenterX(0)).toBeCloseTo(-width / 2 + width / count / 2, 9);
    expect(laneCenterX(0)).toBeCloseTo(-width / 2 + width / count / 2, 9);
    expect(laneCenterX(count - 1)).toBeCloseTo(width / 2 - width / count / 2, 9);
    expect(laneCenterX(3) + laneCenterX(count - 4)).toBeCloseTo(0, 9);
    expect(laneCenterX(0, 4, 4)).toBeCloseTo(-1.5, 9);
    expect(laneCenterX(3, 4, 4)).toBeCloseTo(1.5, 9);

    expect(() => laneCenterX(-1)).toThrow(RangeError);
    expect(() => laneCenterX(8)).toThrow(RangeError);
    expect(() => laneCenterX(0, 0)).toThrow(RangeError);
    expect(() => laneCenterX(0, 4, 0)).toThrow(RangeError);
  });

  it("maps beat times with the game-calibrated approach speed", () => {
    const speed = noteApproachSpeed();
    expect(SCENE_LAYOUT.noteApproachTime).toBeCloseTo(1.5, 9);
    expect(speed).toBeCloseTo(48, 9);
    expect(approachLocalZAt(5, 5)).toBe(SCENE_LAYOUT.noteHitZ);
    expect(approachLocalZAt(5, 4)).toBeCloseTo(SCENE_LAYOUT.noteHitZ - speed, 9);
    expect(approachLocalZAt(3.5, 5)).toBeCloseTo(SCENE_LAYOUT.noteHitZ + 1.5 * speed, 9);
    expect(() => approachLocalZAt(Number.NaN, 0)).toThrow(RangeError);
    expect(() => approachLocalZAt(1, Number.NaN)).toThrow(RangeError);
    expect(() => noteApproachSpeed(0)).toThrow(RangeError);
    expect(() => noteApproachSpeed(1, -1)).toThrow(RangeError);
  });

  it("keeps notes visible until they pass behind the wheel", () => {
    const travel = noteBehindTravelTime();
    expect(travel).toBeCloseTo(0.0375, 9);
    expect(noteVisibleAt(5, 5)).toBe(true);
    expect(noteVisibleAt(5, 5 + travel - 0.01)).toBe(true);
    expect(noteVisibleAt(5, 5 + travel)).toBe(true);
    expect(noteVisibleAt(5, 5 + travel + 0.01)).toBe(false);
    expect(noteVisibleAt(5, 5 - SCENE_LAYOUT.noteApproachTime)).toBe(true);
    expect(noteVisibleAt(5, 5 - SCENE_LAYOUT.noteApproachTime - 0.01)).toBe(false);
  });

  it("keeps the lane field inside a wider deck margin", () => {
    const { highwayWidth, highwaySideMargin, highwayDeckWidth, highwayLaneCount } = SCENE_LAYOUT;
    expect(highwaySideMargin).toBeGreaterThan(0);
    expect(highwayDeckWidth).toBeCloseTo(highwayWidth + highwaySideMargin * 2, 9);
    expect(highwaySideMargin).toBeGreaterThan((highwayWidth / highwayLaneCount) * 0.4);
  });

  it("curves the highway cross-section like the wheel top", () => {
    expect(highwayCurveY(0)).toBe(0);
    expect(highwayCurveY(1.8)).toBeLessThan(0);
    expect(highwayCurveY(1.8)).toBeCloseTo(highwayCurveY(-1.8), 9);
    expect(highwayCurveY(1, 5)).toBeCloseTo(Math.sqrt(24) - 5, 9);
    expect(() => highwayCurveY(Number.NaN)).toThrow(RangeError);
    expect(() => highwayCurveY(0, 0)).toThrow(RangeError);
    expect(() => highwayCurveY(7)).toThrow(RangeError);
  });
});
