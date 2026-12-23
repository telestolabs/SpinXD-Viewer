import { describe, expect, it } from "vitest";

import {
  SCENE_LAYOUT,
  calculateViewport,
  flowRowZ,
  highwayCurveY,
  laneCenterX,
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

  it("maps beat phase to deterministic highway flow rows", () => {
    const far = SCENE_LAYOUT.highwayFarZ;
    const near = SCENE_LAYOUT.highwayNearZ;
    const rowCount = SCENE_LAYOUT.flowRowCount;
    const spacing = (near - far) / rowCount;

    expect(flowRowZ(0, 0)).toBeCloseTo(far, 9);
    expect(flowRowZ(0, 1)).toBeCloseTo(far + spacing, 9);
    expect(flowRowZ(1, 0)).toBeCloseTo(far + spacing, 9);
    expect(flowRowZ(1, rowCount - 1)).toBeCloseTo(far, 9);
    expect(flowRowZ(0.5, 0)).toBeCloseTo(far + 0.5 * spacing, 9);
    expect(flowRowZ(-0.5, 0)).toBeCloseTo(far + (rowCount - 0.5) * spacing, 9);
    expect(flowRowZ(1, 3)).toBeCloseTo(flowRowZ(0, 4), 9);
    expect(flowRowZ(rowCount, 3)).toBeCloseTo(flowRowZ(0, 3), 9);
    expect(flowRowZ(2.25, 5)).toBeCloseTo(far + ((5 + 2.25) / rowCount) * (near - far), 9);

    for (let index = 0; index < rowCount; index += 1) {
      const z = flowRowZ(1.7, index);
      expect(z).toBeGreaterThanOrEqual(far);
      expect(z).toBeLessThan(near);
    }

    expect(() => flowRowZ(Number.NaN, 0)).toThrow(RangeError);
    expect(() => flowRowZ(0, -1)).toThrow(RangeError);
    expect(() => flowRowZ(0, 0, 0)).toThrow(RangeError);
    expect(() => flowRowZ(0, 0, 4, 1, 1)).toThrow(RangeError);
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
