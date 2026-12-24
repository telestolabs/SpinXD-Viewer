import { BufferAttribute, BufferGeometry, DynamicDrawUsage } from "three";

export interface DynamicBufferLimits {
  maxVertices: number;
  maxIndices: number;
}

export class DynamicGeometryBuffer {
  readonly geometry: BufferGeometry;
  private readonly positions: Float32Array;
  private readonly normals: Float32Array;
  private readonly colors: Float32Array;
  private readonly indices: Uint16Array | Uint32Array;
  private readonly positionAttribute: BufferAttribute;
  private readonly normalAttribute: BufferAttribute;
  private readonly colorAttribute: BufferAttribute;
  private readonly indexAttribute: BufferAttribute;
  private readonly maxVertices: number;
  private readonly maxIndices: number;
  private vertexCount = 0;
  private indexCount = 0;

  constructor(limits: DynamicBufferLimits) {
    if (!Number.isInteger(limits.maxVertices) || limits.maxVertices < 1) {
      throw new RangeError("maxVertices must be a positive integer");
    }
    if (!Number.isInteger(limits.maxIndices) || limits.maxIndices < 3) {
      throw new RangeError("maxIndices must be an integer of at least 3");
    }
    this.maxVertices = limits.maxVertices;
    this.maxIndices = limits.maxIndices;
    this.positions = new Float32Array(limits.maxVertices * 3);
    this.normals = new Float32Array(limits.maxVertices * 3);
    this.colors = new Float32Array(limits.maxVertices * 4);
    this.indices =
      limits.maxVertices > 65535
        ? new Uint32Array(limits.maxIndices)
        : new Uint16Array(limits.maxIndices);
    const geometry = new BufferGeometry();
    this.positionAttribute = new BufferAttribute(this.positions, 3);
    this.positionAttribute.setUsage(DynamicDrawUsage);
    this.normalAttribute = new BufferAttribute(this.normals, 3);
    this.normalAttribute.setUsage(DynamicDrawUsage);
    this.colorAttribute = new BufferAttribute(this.colors, 4);
    this.colorAttribute.setUsage(DynamicDrawUsage);
    this.indexAttribute = new BufferAttribute(this.indices, 1);
    this.indexAttribute.setUsage(DynamicDrawUsage);
    geometry.setAttribute("position", this.positionAttribute);
    geometry.setAttribute("normal", this.normalAttribute);
    geometry.setAttribute("color", this.colorAttribute);
    geometry.setIndex(this.indexAttribute);
    geometry.setDrawRange(0, 0);
    this.geometry = geometry;
  }

  reset(): void {
    this.vertexCount = 0;
    this.indexCount = 0;
  }

  addVertex(
    x: number,
    y: number,
    z: number,
    nx: number,
    ny: number,
    nz: number,
    r: number,
    g: number,
    b: number,
    a = 1,
  ): number {
    if (this.vertexCount >= this.maxVertices) {
      throw new RangeError("dynamic geometry vertex capacity exceeded");
    }
    const index = this.vertexCount;
    const offset = index * 3;
    this.positions[offset] = x;
    this.positions[offset + 1] = y;
    this.positions[offset + 2] = z;
    this.normals[offset] = nx;
    this.normals[offset + 1] = ny;
    this.normals[offset + 2] = nz;
    const colorOffset = index * 4;
    this.colors[colorOffset] = r;
    this.colors[colorOffset + 1] = g;
    this.colors[colorOffset + 2] = b;
    this.colors[colorOffset + 3] = a;
    this.vertexCount += 1;
    return index;
  }

  addTriangle(a: number, b: number, c: number): void {
    if (this.indexCount + 3 > this.maxIndices) {
      throw new RangeError("dynamic geometry index capacity exceeded");
    }
    this.indices[this.indexCount] = a;
    this.indices[this.indexCount + 1] = b;
    this.indices[this.indexCount + 2] = c;
    this.indexCount += 3;
  }

  addQuad(a: number, b: number, c: number, d: number): void {
    this.addTriangle(a, b, c);
    this.addTriangle(a, c, d);
  }

  commit(): void {
    this.positionAttribute.needsUpdate = true;
    this.normalAttribute.needsUpdate = true;
    this.colorAttribute.needsUpdate = true;
    this.indexAttribute.needsUpdate = true;
    this.geometry.setDrawRange(0, this.indexCount);
  }
}
