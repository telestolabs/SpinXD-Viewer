import { describe, expect, it } from "vitest";

import { DynamicGeometryBuffer } from "../../src/scene/dynamic-buffer";

describe("DynamicGeometryBuffer", () => {
  it("reuses fixed buffers and commits the active draw range", () => {
    const buffer = new DynamicGeometryBuffer({ maxVertices: 4, maxIndices: 6 });
    expect(buffer.geometry.drawRange.count).toBe(0);

    const a = buffer.addVertex(1, 2, 3, 0, 1, 0, 1, 0, 0);
    const b = buffer.addVertex(4, 5, 6, 0, 1, 0, 0, 1, 0);
    const c = buffer.addVertex(7, 8, 9, 0, 1, 0, 0, 0, 1);
    const d = buffer.addVertex(10, 11, 12, 0, 1, 0, 1, 1, 1);
    expect([a, b, c, d]).toEqual([0, 1, 2, 3]);
    buffer.addQuad(a, b, c, d);
    buffer.commit();

    expect(buffer.geometry.drawRange.count).toBe(6);
    const positions = buffer.geometry.getAttribute("position");
    expect(positions.getX(1)).toBe(4);
    expect(positions.getY(2)).toBe(8);
    expect(positions.getZ(3)).toBe(12);
    expect(buffer.geometry.getIndex()?.count).toBe(6);
    expect(buffer.geometry.getAttribute("color").itemSize).toBe(4);
    expect(buffer.geometry.getAttribute("color").getW(0)).toBe(1);

    buffer.reset();
    buffer.commit();
    expect(buffer.geometry.drawRange.count).toBe(0);
    expect(buffer.addVertex(0, 0, 0, 0, 1, 0, 1, 1, 1)).toBe(0);
  });

  it("rejects invalid limits and overflows", () => {
    expect(() => new DynamicGeometryBuffer({ maxVertices: 0, maxIndices: 3 })).toThrow(RangeError);
    expect(() => new DynamicGeometryBuffer({ maxVertices: 3, maxIndices: 2 })).toThrow(RangeError);

    const vertices = new DynamicGeometryBuffer({ maxVertices: 1, maxIndices: 3 });
    vertices.addVertex(0, 0, 0, 0, 1, 0, 1, 1, 1);
    expect(() => vertices.addVertex(0, 0, 0, 0, 1, 0, 1, 1, 1)).toThrow(RangeError);

    const indices = new DynamicGeometryBuffer({ maxVertices: 4, maxIndices: 3 });
    indices.addTriangle(0, 1, 2);
    expect(() => indices.addTriangle(0, 1, 2)).toThrow(RangeError);
  });
});
