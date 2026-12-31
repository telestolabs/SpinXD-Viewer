import type { Timeline } from "@telestolabs/spinxd-chart";

import { BRAND_BASE_STYLES } from "./brand.js";
import {
  createViewerControls,
  type ViewerControls,
  type ViewerControlsCallbacks,
  type ViewerControlsState,
} from "./controls.js";
import { loadAudio, loadChart } from "./loader.js";
import { createSceneRenderer, type SceneRenderer } from "./scene/index.js";
import { HostTransport } from "./transport/host.js";
import type { Transport, TransportEvent, TransportState } from "./transport/types.js";
import { WebAudioTransport, type WebAudioTransportOptions } from "./transport/webaudio.js";
import type {
  Viewer,
  ViewerDifficulty,
  ViewerEvent,
  ViewerEventListener,
  ViewerEventMap,
  ViewerEventType,
  ViewerOptions,
} from "./viewer-types.js";

const VIEWER_BASE_STYLES = `${BRAND_BASE_STYLES}
:host {
  display: block;
  width: 100%;
  height: 100%;
  min-height: 240px;
}
.spinxd-root {
  display: grid;
  grid-template-rows: minmax(0, 1fr) auto;
  width: 100%;
  height: 100%;
  overflow: hidden;
  background: #050813;
  color: #e5ecff;
  font-family: Inter, ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
}
.spinxd-stage {
  position: relative;
  min-width: 0;
  min-height: 0;
  overflow: hidden;
  background: #050813;
}
.spinxd-canvas {
  display: block;
  width: 100%;
  height: 100%;
  outline: none;
}
.spinxd-canvas:focus-visible {
  outline: 2px solid #79f7d2;
  outline-offset: -2px;
}
.spinxd-controls-slot {
  min-width: 0;
}
.spinxd-controls-slot[hidden] {
  display: none;
}
.spinxd-status,
.spinxd-error {
  position: absolute;
  inset: 0;
  display: grid;
  place-items: center;
  padding: 24px;
  text-align: center;
  font-size: 0.95rem;
}
.spinxd-status {
  background: rgba(5, 8, 19, 0.72);
  color: #93a7d8;
  pointer-events: none;
}
.spinxd-error {
  z-index: 2;
  background: rgba(5, 8, 19, 0.92);
  color: #ffb3c1;
}
.spinxd-status[hidden],
.spinxd-error[hidden] {
  display: none;
}
`;

const isFiniteNumber = (value: unknown): value is number =>
  typeof value === "number" && Number.isFinite(value);

const toError = (value: unknown): Error =>
  value instanceof Error ? value : new Error(typeof value === "string" ? value : "Viewer error");

export const listActiveDifficulties = (timeline: Timeline): ViewerDifficulty[] =>
  timeline.difficulties
    .filter((difficulty) => difficulty.active)
    .map((difficulty) => ({
      slot: difficulty.slot,
      type: difficulty.type,
      label: difficulty.label,
      rating: difficulty.rating,
    }));

export const resolveDifficulty = (
  difficulties: readonly ViewerDifficulty[],
  selection?: number | string,
): ViewerDifficulty => {
  const fallback = difficulties[0];
  if (!fallback) {
    throw new Error("Timeline has no active difficulties");
  }
  if (selection === undefined) {
    return fallback;
  }
  if (typeof selection === "number") {
    if (!Number.isInteger(selection)) {
      throw new RangeError("Difficulty slot must be an integer");
    }
    const match = difficulties.find((difficulty) => difficulty.slot === selection);
    if (!match) {
      throw new Error(`Difficulty slot ${selection} is not active in this chart`);
    }
    return match;
  }
  if (typeof selection === "string") {
    const wanted = selection.trim().toLowerCase();
    if (wanted.length === 0) {
      throw new Error("Difficulty label must not be empty");
    }
    const match = difficulties.find(
      (difficulty) => difficulty.label.trim().toLowerCase() === wanted,
    );
    if (!match) {
      throw new Error(`Difficulty "${selection}" is not active in this chart`);
    }
    return match;
  }
  throw new TypeError("Difficulty must be an active slot number or label string");
};

class ViewerEvents {
  private readonly listeners = new Map<ViewerEventType, Set<(event: ViewerEvent) => void>>();

  on<T extends ViewerEventType>(type: T, listener: ViewerEventListener<T>): () => void {
    let bucket = this.listeners.get(type);
    if (!bucket) {
      bucket = new Set();
      this.listeners.set(type, bucket);
    }
    const wrapped = listener as (event: ViewerEvent) => void;
    bucket.add(wrapped);
    return () => {
      this.off(type, listener);
    };
  }

  off<T extends ViewerEventType>(type: T, listener: ViewerEventListener<T>): void {
    const bucket = this.listeners.get(type);
    bucket?.delete(listener as (event: ViewerEvent) => void);
    if (bucket && bucket.size === 0) {
      this.listeners.delete(type);
    }
  }

  emit<T extends ViewerEventType>(event: ViewerEventMap[T]): void {
    const bucket = this.listeners.get(event.type);
    if (!bucket) return;
    for (const listener of [...bucket]) {
      listener(event);
    }
  }

  clear(): void {
    this.listeners.clear();
  }
}

interface ViewerElements {
  host: HTMLDivElement;
  shadow: ShadowRoot;
  canvas: HTMLCanvasElement;
  status: HTMLDivElement;
  error: HTMLDivElement;
  controlsSlot: HTMLDivElement;
}

const createElements = (container: HTMLElement): ViewerElements => {
  const host = document.createElement("div");
  host.className = "spinxd-viewer";
  const shadow = host.attachShadow({ mode: "open" });
  shadow.innerHTML = `<style>${VIEWER_BASE_STYLES}</style>
<div class="spinxd-root" data-testid="viewer-root">
  <div class="spinxd-stage" data-testid="viewer-stage">
    <canvas class="spinxd-canvas" data-testid="viewer-canvas" aria-label="3D chart preview"></canvas>
    <div class="spinxd-status" data-testid="viewer-status" role="status">Loading chart and audio...</div>
    <div class="spinxd-error" data-testid="viewer-error" role="alert" hidden></div>
  </div>
  <div class="spinxd-controls-slot"></div>
</div>`;
  const canvas = shadow.querySelector<HTMLCanvasElement>(".spinxd-canvas");
  const status = shadow.querySelector<HTMLDivElement>(".spinxd-status");
  const error = shadow.querySelector<HTMLDivElement>(".spinxd-error");
  const controlsSlot = shadow.querySelector<HTMLDivElement>(".spinxd-controls-slot");
  if (!canvas || !status || !error || !controlsSlot) {
    throw new Error("Could not create viewer elements");
  }
  canvas.tabIndex = 0;
  container.appendChild(host);
  return { host, shadow, canvas, status, error, controlsSlot };
};

const validateOptions = (options: ViewerOptions): void => {
  if (!options || typeof options !== "object") {
    throw new TypeError("Viewer options are required");
  }
  if (options.chart === undefined || options.chart === null) {
    throw new TypeError("Viewer requires a chart input");
  }
  if (options.audio === undefined || options.audio === null) {
    throw new TypeError("Viewer requires an audio input");
  }
  if (options.controls !== undefined && typeof options.controls !== "boolean") {
    throw new TypeError("controls must be a boolean");
  }
  if (
    options.playbackRate !== undefined &&
    (!isFiniteNumber(options.playbackRate) || options.playbackRate <= 0)
  ) {
    throw new RangeError("playbackRate must be a finite number greater than 0");
  }
  if (options.volume !== undefined && !isFiniteNumber(options.volume)) {
    throw new RangeError("volume must be a finite number");
  }
  if (options.muted !== undefined && typeof options.muted !== "boolean") {
    throw new TypeError("muted must be a boolean");
  }
  if (
    options.difficulty !== undefined &&
    typeof options.difficulty !== "number" &&
    typeof options.difficulty !== "string"
  ) {
    throw new TypeError("difficulty must be an active slot number or label string");
  }
};

class ViewerController implements Viewer {
  readonly ready: Promise<void>;
  private readonly elements: ViewerElements;
  private readonly options: ViewerOptions;
  private readonly events = new ViewerEvents();
  private readonly controlsEnabled: boolean;
  private renderer: SceneRenderer | null = null;
  private controls: ViewerControls | null = null;
  private audioContext: AudioContext | null = null;
  private audioBuffer: AudioBuffer | null = null;
  private audioTransport: WebAudioTransport | null = null;
  private transport: Transport | null = null;
  private unsubscribeTransport: (() => void) | null = null;
  private difficulties: ViewerDifficulty[] = [];
  private selectedDifficulty: ViewerDifficulty | null = null;
  private animationFrame = 0;
  private lastTime = 0;
  private destroyed = false;
  private visibilityListener: (() => void) | null = null;
  private intersectionObserver: IntersectionObserver | null = null;

  constructor(container: HTMLElement, options: ViewerOptions) {
    if (
      !container ||
      typeof container !== "object" ||
      typeof container.appendChild !== "function"
    ) {
      throw new TypeError("Viewer container must be an HTML element");
    }
    validateOptions(options);
    this.options = { ...options };
    this.controlsEnabled = options.controls !== false;
    this.elements = createElements(container);
    this.elements.controlsSlot.hidden = !this.controlsEnabled;
    this.installPlaybackGuards();
    this.ready = this.initialize();
    void this.ready.catch(() => undefined);
  }

  get state(): TransportState {
    return this.transport?.state ?? "paused";
  }

  get duration(): number {
    return this.transport?.duration ?? 0;
  }

  get currentTime(): number {
    if (!this.transport) return this.lastTime;
    const time = this.transport.getTime();
    this.lastTime = time;
    return time;
  }

  get playbackRate(): number {
    return this.transport?.playbackRate ?? this.options.playbackRate ?? 1;
  }

  get volume(): number {
    return this.transport?.volume ?? this.options.volume ?? 1;
  }

  get muted(): boolean {
    return this.transport?.muted ?? this.options.muted ?? false;
  }

  get difficulty(): ViewerDifficulty | null {
    return this.selectedDifficulty ? { ...this.selectedDifficulty } : null;
  }

  getDifficulties(): ViewerDifficulty[] {
    return this.difficulties.map((difficulty) => ({ ...difficulty }));
  }

  setDifficulty(selection: number | string): void {
    this.ensureReady();
    if (selection === undefined) {
      throw new TypeError("Difficulty selection is required");
    }
    const next = resolveDifficulty(this.difficulties, selection);
    const previous = this.selectedDifficulty;
    if (!previous || previous.slot === next.slot) return;
    this.renderer?.setDifficulty(next.slot);
    this.selectedDifficulty = next;
    this.events.emit({
      type: "difficultychange",
      difficulty: { ...next },
      previous: { ...previous },
    });
    this.syncControls();
  }

  async play(): Promise<void> {
    this.ensureReady();
    if (!this.transport) throw new Error("Viewer is not ready");
    this.clearError();
    try {
      this.ensureAudioTransport();
      await this.transport.play();
    } catch (error) {
      const failure = toError(error);
      this.handleRuntimeError(failure);
      throw failure;
    }
  }

  pause(): void {
    this.ensureReady();
    this.transport?.pause();
  }

  async restart(): Promise<void> {
    this.ensureReady();
    if (!this.transport) throw new Error("Viewer is not ready");
    this.clearError();
    try {
      this.ensureAudioTransport();
      await this.transport.restart();
    } catch (error) {
      const failure = toError(error);
      this.handleRuntimeError(failure);
      throw failure;
    }
  }

  seek(time: number): void {
    this.ensureReady();
    if (!isFiniteNumber(time)) {
      throw new RangeError("time must be a finite number");
    }
    this.transport?.seek(time);
  }

  setTime(time: number): void {
    this.ensureReady();
    if (!isFiniteNumber(time)) {
      throw new RangeError("time must be a finite number");
    }
    const transport = this.transport;
    if (!transport) return;
    if (transport.state === "playing") {
      transport.pause();
    }
    transport.seek(time);
  }

  setPlaybackRate(rate: number): void {
    this.ensureReady();
    if (!isFiniteNumber(rate) || rate <= 0) {
      throw new RangeError("playbackRate must be a finite number greater than 0");
    }
    this.transport?.setPlaybackRate(rate);
  }

  setVolume(volume: number): void {
    this.ensureReady();
    if (!isFiniteNumber(volume)) {
      throw new RangeError("volume must be a finite number");
    }
    this.transport?.setVolume(volume);
  }

  setMuted(muted: boolean): void {
    this.ensureReady();
    if (typeof muted !== "boolean") {
      throw new TypeError("muted must be a boolean");
    }
    this.transport?.setMuted(muted);
  }

  on<T extends ViewerEventType>(type: T, listener: ViewerEventListener<T>): () => void {
    return this.events.on(type, listener);
  }

  off<T extends ViewerEventType>(type: T, listener: ViewerEventListener<T>): void {
    this.events.off(type, listener);
  }

  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    this.stopLoop();
    this.uninstallPlaybackGuards();
    this.unsubscribeTransport?.();
    this.unsubscribeTransport = null;
    this.transport?.destroy();
    this.transport = null;
    this.audioTransport = null;
    this.audioBuffer = null;
    this.closeAudioContext();
    this.renderer?.destroy();
    this.renderer = null;
    this.controls?.destroy();
    this.controls = null;
    this.events.clear();
    this.elements.host.remove();
  }

  private installPlaybackGuards(): void {
    if (typeof document !== "undefined") {
      this.visibilityListener = () => {
        if (document.visibilityState === "hidden") {
          this.pauseIfPlaying();
        }
      };
      document.addEventListener("visibilitychange", this.visibilityListener);
    }
    if (typeof IntersectionObserver !== "undefined") {
      this.intersectionObserver = new IntersectionObserver((entries) => {
        for (const entry of entries) {
          if (entry.target === this.elements.host && !entry.isIntersecting) {
            this.pauseIfPlaying();
            break;
          }
        }
      });
      this.intersectionObserver.observe(this.elements.host);
    }
  }

  private uninstallPlaybackGuards(): void {
    if (this.visibilityListener && typeof document !== "undefined") {
      document.removeEventListener("visibilitychange", this.visibilityListener);
    }
    this.visibilityListener = null;
    this.intersectionObserver?.disconnect();
    this.intersectionObserver = null;
  }

  private pauseIfPlaying(): void {
    if (this.destroyed || this.transport?.state !== "playing") return;
    this.pause();
  }

  private async initialize(): Promise<void> {
    try {
      const chartPromise = loadChart(this.options.chart);
      const audioPromise = Promise.resolve().then(() =>
        loadAudio(this.createDecodeContext(), this.options.audio),
      );
      const [timeline, audioBuffer] = await Promise.all([chartPromise, audioPromise]);
      if (this.destroyed) {
        throw new Error("Viewer was destroyed before it became ready");
      }

      const difficulties = listActiveDifficulties(timeline);
      const selected = resolveDifficulty(difficulties, this.options.difficulty);
      this.difficulties = difficulties;
      this.selectedDifficulty = { ...selected };

      const renderer = createSceneRenderer({ canvas: this.elements.canvas });
      this.renderer = renderer;
      renderer.setTimeline(timeline, selected.slot);
      renderer.renderAtTime(0);

      this.audioBuffer = audioBuffer;
      const transport = new HostTransport({
        duration: audioBuffer.duration,
        playbackRate: this.options.playbackRate ?? 1,
        volume: this.options.volume ?? 1,
        muted: this.options.muted ?? false,
      });
      this.transport = transport;
      this.unsubscribeTransport = transport.subscribe((event) => {
        this.handleTransportEvent(event);
      });
      this.lastTime = 0;
      this.elements.status.hidden = true;
      this.elements.error.hidden = true;
      this.elements.host.dataset.state = "ready";
      this.mountControls();
      this.syncControls();

      this.events.emit({
        type: "ready",
        timeline,
        duration: transport.duration,
        difficulties: difficulties.map((difficulty) => ({ ...difficulty })),
        difficulty: { ...selected },
      });
    } catch (error) {
      const failure = toError(error);
      this.cleanupPartialInitialization();
      if (this.destroyed) {
        throw failure;
      }
      this.elements.status.hidden = true;
      this.showError(failure);
      this.elements.host.dataset.state = "error";
      this.events.emit({ type: "error", error: failure });
      throw failure;
    }
  }

  private createDecodeContext(): BaseAudioContext {
    if (typeof OfflineAudioContext !== "undefined") {
      return new OfflineAudioContext(1, 1, 44100);
    }
    const ContextCtor =
      globalThis.AudioContext ??
      (globalThis as typeof globalThis & { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (typeof ContextCtor !== "function") {
      throw new Error("Web Audio is not available in this browser");
    }
    return new ContextCtor();
  }

  private ensureAudioTransport(): void {
    if (this.audioTransport) return;
    const buffer = this.audioBuffer;
    if (!buffer) {
      throw new Error("Viewer audio is not ready");
    }
    const ContextCtor =
      globalThis.AudioContext ??
      (globalThis as typeof globalThis & { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (typeof ContextCtor !== "function") {
      throw new Error("Web Audio is not available in this browser");
    }
    const current = this.transport;
    const targetTime = current?.getTime() ?? 0;
    const playbackRate = current?.playbackRate ?? this.options.playbackRate ?? 1;
    const volume = current?.volume ?? this.options.volume ?? 1;
    const muted = current?.muted ?? this.options.muted ?? false;
    const context = new ContextCtor();
    try {
      const transportOptions: WebAudioTransportOptions = {
        playbackRate,
        volume,
        muted,
      };
      const transport = new WebAudioTransport(context, buffer, transportOptions);
      transport.seek(targetTime);
      this.audioContext = context;
      this.unsubscribeTransport?.();
      this.transport = transport;
      this.audioTransport = transport;
      this.unsubscribeTransport = transport.subscribe((event) => {
        this.handleTransportEvent(event);
      });
      current?.destroy();
    } catch (error) {
      if (context.state !== "closed") {
        void context.close().catch(() => undefined);
      }
      throw error;
    }
  }

  private handleTransportEvent(event: TransportEvent): void {
    if (this.destroyed) return;
    const transport = this.transport;
    if (!transport) return;

    switch (event.type) {
      case "statechange": {
        if (event.state === "playing" && event.previousState !== "playing") {
          this.startLoop();
          this.events.emit({ type: "play", time: transport.getTime() });
        } else if (event.state === "paused" && event.previousState === "playing") {
          this.stopLoop();
          const time = transport.getTime();
          this.renderAt(time);
          this.events.emit({ type: "pause", time });
        } else if (event.state === "ended") {
          this.stopLoop();
          const time = transport.duration;
          this.renderAt(time);
          this.emitTimeUpdate(time);
        }
        this.syncControls();
        break;
      }
      case "ended": {
        const time = transport.duration;
        this.renderAt(time);
        this.events.emit({ type: "ended", time, duration: transport.duration });
        this.emitTimeUpdate(time);
        this.syncControls();
        break;
      }
      case "seek": {
        this.renderAt(event.time);
        this.events.emit({
          type: "seek",
          time: event.time,
          state: event.state,
        });
        this.emitTimeUpdate(event.time);
        this.syncControls();
        break;
      }
      case "ratechange": {
        this.events.emit({ type: "ratechange", playbackRate: event.playbackRate });
        this.syncControls();
        break;
      }
      case "volumechange": {
        this.events.emit({
          type: "volumechange",
          volume: event.volume,
          muted: event.muted,
        });
        this.syncControls();
        break;
      }
    }
  }

  private startLoop(): void {
    if (this.animationFrame !== 0 || this.destroyed) return;
    const tick = (): void => {
      this.animationFrame = 0;
      if (this.destroyed || !this.transport) return;
      const transport = this.transport;
      const time = transport.getTime();
      this.lastTime = time;
      this.renderAt(time);
      this.emitTimeUpdate(time);
      this.syncControls();
      if (!this.destroyed && transport.state === "playing") {
        this.animationFrame = requestAnimationFrame(tick);
      }
    };
    this.animationFrame = requestAnimationFrame(tick);
  }

  private stopLoop(): void {
    if (this.animationFrame !== 0) {
      cancelAnimationFrame(this.animationFrame);
      this.animationFrame = 0;
    }
  }

  private renderAt(time: number): void {
    const duration = this.transport?.duration ?? 0;
    const clamped = Math.min(duration, Math.max(0, time));
    this.lastTime = clamped;
    this.renderer?.renderAtTime(clamped);
  }

  private emitTimeUpdate(time: number): void {
    const duration = this.transport?.duration ?? 0;
    this.events.emit({ type: "timeupdate", time, duration });
  }

  private ensureReady(): void {
    if (this.destroyed) {
      throw new Error("Viewer has been destroyed");
    }
    if (!this.transport || !this.renderer) {
      throw new Error("Viewer is not ready yet");
    }
  }

  private mountControls(): void {
    if (!this.controlsEnabled) return;
    const callbacks: ViewerControlsCallbacks = {
      onPlayPause: () => {
        void this.togglePlay();
      },
      onRestart: () => {
        void this.restart().catch(() => undefined);
      },
      onSeek: (time) => {
        try {
          this.seek(time);
        } catch (error) {
          this.handleRuntimeError(toError(error));
        }
      },
      onPlaybackRateChange: (rate) => {
        try {
          this.setPlaybackRate(rate);
        } catch (error) {
          this.handleRuntimeError(toError(error));
        }
      },
      onVolumeChange: (volume) => {
        try {
          this.setVolume(volume);
        } catch (error) {
          this.handleRuntimeError(toError(error));
        }
      },
      onMuteToggle: () => {
        try {
          this.setMuted(!this.muted);
        } catch (error) {
          this.handleRuntimeError(toError(error));
        }
      },
      onDifficultyChange: (slot) => {
        try {
          this.setDifficulty(slot);
        } catch (error) {
          this.handleRuntimeError(toError(error));
        }
      },
    };
    this.controls = createViewerControls(
      this.elements.shadow,
      this.elements.controlsSlot,
      callbacks,
      this.controlsState(),
    );
  }

  private async togglePlay(): Promise<void> {
    if (!this.transport) return;
    try {
      if (this.transport.state === "playing") {
        this.pause();
      } else {
        await this.play();
      }
    } catch {
      // errors are surfaced through the error event and overlay
    }
  }

  private controlsState(): ViewerControlsState {
    const transport = this.transport;
    return {
      state: transport?.state ?? "paused",
      time: this.lastTime,
      duration: transport?.duration ?? 0,
      playbackRate: transport?.playbackRate ?? this.options.playbackRate ?? 1,
      volume: transport?.volume ?? this.options.volume ?? 1,
      muted: transport?.muted ?? this.options.muted ?? false,
      difficulties: this.difficulties,
      difficulty: this.selectedDifficulty,
    };
  }

  private syncControls(): void {
    this.controls?.update(this.controlsState());
  }

  private handleRuntimeError(error: Error): void {
    if (this.destroyed) return;
    this.showError(error);
    this.events.emit({ type: "error", error });
  }

  private showError(error: Error): void {
    this.elements.error.hidden = false;
    this.elements.error.textContent = error.message;
  }

  private clearError(): void {
    this.elements.error.hidden = true;
    this.elements.error.textContent = "";
  }

  private cleanupPartialInitialization(): void {
    this.stopLoop();
    this.uninstallPlaybackGuards();
    this.unsubscribeTransport?.();
    this.unsubscribeTransport = null;
    this.transport?.destroy();
    this.transport = null;
    this.audioTransport = null;
    this.audioBuffer = null;
    this.closeAudioContext();
    this.renderer?.destroy();
    this.renderer = null;
    this.controls?.destroy();
    this.controls = null;
    this.difficulties = [];
    this.selectedDifficulty = null;
  }

  private closeAudioContext(): void {
    const context = this.audioContext;
    this.audioContext = null;
    if (!context) return;
    if (context.state !== "closed") {
      void context.close().catch(() => undefined);
    }
  }
}

export const createViewer = (container: HTMLElement, options: ViewerOptions): Viewer =>
  new ViewerController(container, options);
