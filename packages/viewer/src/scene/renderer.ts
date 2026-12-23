import {
  ACESFilmicToneMapping,
  BoxGeometry,
  CircleGeometry,
  Color,
  DirectionalLight,
  FogExp2,
  Group,
  HemisphereLight,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PerspectiveCamera,
  PlaneGeometry,
  RingGeometry,
  Scene,
  SRGBColorSpace,
  TorusGeometry,
  WebGLRenderer,
} from "three";
import type { BufferGeometry, Material, Object3D } from "three";

import { timeToBeat, type Timeline } from "spinxd-chart";

import { SCENE_LAYOUT, calculateViewport, flowRowZ, type SceneViewport } from "./layout.js";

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
  setTimeline(timeline: Timeline): void;
  renderAtTime(timeSeconds: number): void;
  getTime(): number;
  getViewport(): SceneViewport;
  resize(cssWidth: number, cssHeight: number, devicePixelRatio?: number): void;
  destroy(): void;
}

const isFiniteNumber = (value: number): boolean =>
  typeof value === "number" && Number.isFinite(value);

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
  private readonly resizeObserver: ResizeObserver | null = null;
  private readonly windowResizeListener: (() => void) | null = null;
  private timeline: Timeline | null = null;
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
    this.webgl.toneMappingExposure = 1.1;

    this.scene = new Scene();
    this.scene.background = new Color("#050813");
    this.scene.fog = new FogExp2("#050813", 0.022);

    const [cameraX, cameraY, cameraZ] = SCENE_LAYOUT.cameraPosition;
    this.camera = new PerspectiveCamera(SCENE_LAYOUT.cameraFov, 16 / 9, 0.1, 100);
    this.camera.position.set(cameraX, cameraY, cameraZ);
    const [lookX, lookY, lookZ] = SCENE_LAYOUT.cameraLookAt;
    this.camera.lookAt(lookX, lookY, lookZ);

    this.buildLighting();
    this.buildEnvironment();
    this.buildHighway();
    this.buildWheel();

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

  setTimeline(timeline: Timeline): void {
    this.assertNotDestroyed();
    this.timeline = timeline;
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
  }

  private assertNotDestroyed(): void {
    if (this.destroyed) {
      throw new SceneRendererError("Scene renderer has been destroyed");
    }
  }

  private applyViewport(): void {
    this.webgl.setPixelRatio(this.viewport.pixelRatio);
    this.webgl.setSize(this.viewport.cssWidth, this.viewport.cssHeight, false);
    this.camera.aspect = this.viewport.cssWidth / this.viewport.cssHeight;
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

  private updateSceneForTime(): void {
    const beat = this.timeline ? timeToBeat(this.timeline, this.currentTime) : this.currentTime * 2;
    for (let index = 0; index < this.flowRows.length; index += 1) {
      const row = this.flowRows[index];
      if (row) {
        row.position.z = flowRowZ(beat, index, this.flowRows.length);
      }
    }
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
    const hemisphere = new HemisphereLight("#9db8ff", "#0a0d1c", 1.4);
    this.scene.add(hemisphere);
    const key = new DirectionalLight("#ffffff", 1.8);
    key.position.set(3, 8, 6);
    this.scene.add(key);
  }

  private buildEnvironment(): void {
    const floorMaterial = this.trackMaterial(
      new MeshStandardMaterial({
        color: "#060a17",
        roughness: 1,
        metalness: 0,
      }),
    );
    const floor = this.addMesh(this.scene, new PlaneGeometry(70, 70), floorMaterial);
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(0, -0.24, -6);
  }

  private buildHighway(): void {
    const group = new Group();
    this.scene.add(group);

    const { highwayFarZ, highwayNearZ, highwayWidth, highwayLaneCount } = SCENE_LAYOUT;
    const length = highwayNearZ - highwayFarZ;
    const midZ = (highwayNearZ + highwayFarZ) / 2;

    const slabMaterial = this.trackMaterial(
      new MeshStandardMaterial({
        color: "#151b35",
        roughness: 0.8,
        metalness: 0.2,
      }),
    );
    const slab = this.addMesh(group, new BoxGeometry(highwayWidth, 0.14, length), slabMaterial);
    slab.position.set(0, -0.07, midZ);

    const railMaterial = this.trackMaterial(
      new MeshStandardMaterial({
        color: "#31458f",
        emissive: "#14235c",
        emissiveIntensity: 0.8,
        roughness: 0.45,
        metalness: 0.25,
      }),
    );
    for (const side of [-1, 1]) {
      const rail = this.addMesh(group, new BoxGeometry(0.09, 0.11, length), railMaterial);
      rail.position.set(side * (highwayWidth / 2 + 0.07), 0.05, midZ);
    }

    const dividerMaterial = this.trackMaterial(
      new MeshBasicMaterial({
        color: "#2c3b75",
        transparent: true,
        opacity: 0.7,
      }),
    );
    for (let lane = 1; lane < highwayLaneCount; lane += 1) {
      const x = -highwayWidth / 2 + (lane * highwayWidth) / highwayLaneCount;
      const divider = this.addMesh(
        group,
        new BoxGeometry(0.028, 0.018, length - 0.4),
        dividerMaterial,
      );
      divider.position.set(x, 0.015, midZ);
    }

    const flowMaterial = this.trackMaterial(
      new MeshBasicMaterial({
        color: "#7394ff",
        transparent: true,
        opacity: 0.34,
      }),
    );
    for (let index = 0; index < SCENE_LAYOUT.flowRowCount; index += 1) {
      const row = this.addMesh(
        group,
        new BoxGeometry(highwayWidth * 0.94, 0.02, 0.065),
        flowMaterial,
      );
      row.position.set(0, 0.028, SCENE_LAYOUT.highwayFarZ);
      this.flowRows.push(row);
    }
  }

  private buildWheel(): void {
    const group = new Group();
    group.position.set(0, 0.06, SCENE_LAYOUT.wheelCenterZ);
    group.rotation.x = -Math.PI / 2;
    this.scene.add(group);

    const segmentCount = 8;
    const gap = 0.06;
    const segmentLength = (Math.PI * 2) / segmentCount - gap;

    for (let index = 0; index < segmentCount; index += 1) {
      const color = index % 2 === 0 ? "#2f8cff" : "#ff416c";
      const material = this.trackMaterial(
        new MeshStandardMaterial({
          color,
          emissive: color,
          emissiveIntensity: 0.38,
          roughness: 0.35,
          metalness: 0.15,
        }),
      );
      const segment = this.addMesh(
        group,
        new RingGeometry(
          SCENE_LAYOUT.wheelInnerRadius,
          SCENE_LAYOUT.wheelOuterRadius,
          16,
          1,
          index * ((Math.PI * 2) / segmentCount) + gap / 2,
          segmentLength,
        ),
        material,
      );
      segment.position.z = 0.02;
    }

    const hubMaterial = this.trackMaterial(
      new MeshStandardMaterial({
        color: "#0b1126",
        roughness: 0.7,
        metalness: 0.1,
      }),
    );
    const hub = this.addMesh(
      group,
      new CircleGeometry(SCENE_LAYOUT.wheelInnerRadius, 48),
      hubMaterial,
    );
    hub.position.z = 0.012;

    const ringMaterial = this.trackMaterial(
      new MeshStandardMaterial({
        color: "#c6d6ff",
        emissive: "#4d6dff",
        emissiveIntensity: 0.55,
        roughness: 0.3,
        metalness: 0.3,
      }),
    );
    const outerRing = this.addMesh(
      group,
      new TorusGeometry(SCENE_LAYOUT.wheelOuterRadius + 0.03, 0.05, 8, 64),
      ringMaterial,
    );
    outerRing.position.z = 0.03;
    const innerRing = this.addMesh(
      group,
      new TorusGeometry(SCENE_LAYOUT.wheelInnerRadius - 0.03, 0.03, 8, 48),
      ringMaterial,
    );
    innerRing.position.z = 0.03;
    const hubRing = this.addMesh(
      group,
      new TorusGeometry(SCENE_LAYOUT.wheelHubRadius, 0.025, 8, 32),
      ringMaterial,
    );
    hubRing.position.z = 0.03;
  }
}

export const createSceneRenderer = (options: SceneRendererOptions): SceneRenderer =>
  new ThreeSceneRenderer(options);
