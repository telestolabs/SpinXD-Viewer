import type { Timeline } from "@telestolabs/spinxd-chart";

import { startLoudnessAnalysis, type LoudnessAnalysisTask } from "./audio/loudness-client.js";
import { UNITY_GAIN, type LoudnessAnalysis } from "./audio/loudness.js";
import { BRAND_BASE_STYLES, SPIN_FAN_MARKUP } from "./brand.js";
import {
  createViewerControls,
  formatViewerTime,
  type ViewerControls,
  type ViewerControlsCallbacks,
  type ViewerControlsState,
} from "./controls.js";
import { loadAudio, loadChart } from "./loader.js";
import { createSceneRenderer, type SceneRenderer } from "./scene/index.js";
import { HostTransport } from "./transport/host.js";
import type { Transport, TransportEvent, TransportState } from "./transport/types.js";
import { DEFAULT_VOLUME } from "./transport/utils.js";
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
.spinxd-root,
.spinxd-root *,
.spinxd-root *::before,
.spinxd-root *::after {
  box-sizing: border-box;
}
.spinxd-root [hidden] {
  display: none !important;
}
.spinxd-root {
  container-type: inline-size;
  display: grid;
  grid-template-rows: minmax(0, 1fr) auto;
  width: 100%;
  height: 100%;
  overflow: hidden;
  border: 1px solid rgba(247, 245, 252, 0.14);
  border-radius: 28px;
  background: var(--sx-color-ink-900, #090b14);
  color: var(--sx-color-cloud-100, #f7f5fc);
  font-family: var(--sx-font-body, sans-serif);
  color-scheme: dark;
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
  outline: 2px solid var(--sx-color-blue-500, #2f9dff);
  outline-offset: -2px;
}
.spinxd-controls-slot {
  min-width: 0;
}
.spinxd-controls-slot[hidden] {
  display: none;
}
.spinxd-track-card {
  position: absolute;
  top: 14px;
  left: 14px;
  z-index: 2;
  display: flex;
  flex-direction: column;
  gap: 4px;
  max-width: min(260px, calc(100% - 28px));
  padding: 9px 11px 8px;
  border: 1px solid rgba(247, 245, 252, 0.14);
  border-radius: 16px;
  background: rgba(9, 11, 20, 0.84);
  color: var(--sx-color-cloud-100, #f7f5fc);
  pointer-events: none;
}
.spinxd-track-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 10px;
  min-width: 0;
}
.spinxd-track-title {
  min-width: 0;
  overflow: hidden;
  color: var(--sx-color-cloud-100, #f7f5fc);
  font-size: 13px;
  font-weight: 700;
  font-stretch: 106%;
  line-height: 1.15;
  letter-spacing: -0.01em;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.spinxd-track-duration {
  flex: none;
  color: var(--sx-color-slate-300, #a6abc4);
  font: 500 9.5px/1 var(--sx-font-mono, monospace);
  letter-spacing: 0.03em;
}
.spinxd-track-meta {
  display: flex;
  flex-wrap: wrap;
  gap: 2px 7px;
  min-width: 0;
  color: var(--sx-color-slate-300, #a6abc4);
  font-size: 10.5px;
  line-height: 1.3;
}
.spinxd-track-artist,
.spinxd-track-mapper {
  overflow-wrap: anywhere;
}
.spinxd-status,
.spinxd-error {
  position: absolute;
  inset: 0;
  background: var(--sx-color-ink-900, #090b14);
}
.spinxd-status {
  z-index: 4;
  display: grid;
  place-items: center;
  padding: 24px;
  color: var(--sx-color-cloud-100, #f7f5fc);
}
.spinxd-status-stack {
  display: grid;
  justify-items: center;
  gap: 12px;
  text-align: center;
}
.spinxd-loader-fan {
  width: 52px;
  height: 52px;
  animation: spinxd-spin 2.8s linear infinite;
}
.spinxd-status-title {
  margin: 0;
  font-size: 15px;
  font-weight: 600;
  letter-spacing: -0.01em;
}
.spinxd-status-sub {
  margin: 0;
  color: var(--sx-color-slate-300, #a6abc4);
  font: 500 10px/1 var(--sx-font-mono, monospace);
  letter-spacing: 0.08em;
  text-transform: uppercase;
}
.spinxd-status-bar {
  position: relative;
  width: 128px;
  height: 4px;
  margin-top: 2px;
  overflow: hidden;
  border-radius: 999px;
  background: var(--sx-color-ink-700, #1a1f33);
}
.spinxd-status-bar span {
  position: absolute;
  top: 0;
  bottom: 0;
  left: 0;
  width: 46%;
  border-radius: 999px;
  background: var(--sx-color-blue-500, #2f9dff);
  animation: spinxd-slide 1.4s ease-in-out infinite;
}
.spinxd-error {
  z-index: 5;
  display: flex;
  align-items: flex-start;
  justify-content: center;
  padding: 24px;
  overflow-y: auto;
}
.spinxd-error-card {
  display: flex;
  flex-direction: column;
  gap: 8px;
  width: min(100%, 420px);
  margin: auto;
  padding: 22px 24px;
  border: 1px solid rgba(247, 245, 252, 0.15);
  border-radius: 24px;
  background: var(--sx-color-ink-800, #121628);
  color: var(--sx-color-cloud-100, #f7f5fc);
  text-align: left;
}
.spinxd-error-icon {
  display: grid;
  place-items: center;
  width: 36px;
  height: 36px;
  margin-bottom: 2px;
  border-radius: 12px;
  background: var(--sx-color-ink-700, #1a1f33);
  color: var(--sx-color-cloud-100, #f7f5fc);
  font: 600 15px/1 var(--sx-font-mono, monospace);
}
.spinxd-error-kicker {
  margin: 0;
  color: var(--sx-color-slate-300, #a6abc4);
  font: 600 9px/1 var(--sx-font-mono, monospace);
  letter-spacing: 0.09em;
  text-transform: uppercase;
}
.spinxd-error-title {
  margin: 0;
  font-size: 21px;
  font-weight: 800;
  font-stretch: 108%;
  line-height: 1.05;
  letter-spacing: -0.035em;
}
.spinxd-error-message {
  margin: 2px 0 0;
  color: var(--sx-color-cloud-100, #f7f5fc);
  font-size: 13px;
  line-height: 1.5;
  overflow-wrap: anywhere;
}
.spinxd-error-hint {
  margin: 4px 0 0;
  padding-top: 10px;
  border-top: 1px solid rgba(247, 245, 252, 0.15);
  color: var(--sx-color-slate-300, #a6abc4);
  font-size: 12px;
  line-height: 1.45;
}
@keyframes spinxd-spin {
  to {
    transform: rotate(360deg);
  }
}
@keyframes spinxd-slide {
  0% {
    transform: translateX(-110%);
  }
  100% {
    transform: translateX(240%);
  }
}
@container (max-width: 559px) {
  .spinxd-track-card {
    top: 10px;
    right: 10px;
    left: 10px;
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(0, 48%);
    grid-template-areas:
      "title duration"
      "artist mapper";
    gap: 2px 12px;
    max-width: none;
    padding: 8px 10px 7px;
    border-radius: 14px;
  }
  .spinxd-track-head,
  .spinxd-track-meta {
    display: contents;
  }
  .spinxd-track-title {
    grid-area: title;
    font-size: 12px;
  }
  .spinxd-track-duration {
    grid-area: duration;
    justify-self: end;
  }
  .spinxd-track-artist {
    grid-area: artist;
    min-width: 0;
    overflow: hidden;
    font-size: 10px;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .spinxd-track-mapper {
    grid-area: mapper;
    justify-self: end;
    min-width: 0;
    max-width: 100%;
    overflow: hidden;
    font-size: 10px;
    text-align: right;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .spinxd-status,
  .spinxd-error {
    padding: 16px;
  }
  .spinxd-loader-fan {
    width: 46px;
    height: 46px;
  }
  .spinxd-error-card {
    padding: 18px;
    border-radius: 20px;
  }
  .spinxd-error-title {
    font-size: 19px;
  }
}
@media (prefers-reduced-motion: reduce) {
  .spinxd-loader-fan,
  .spinxd-status-bar span {
    animation-duration: 0.001ms !important;
    animation-iteration-count: 1 !important;
  }
  .spinxd-root *,
  .spinxd-root *::before,
  .spinxd-root *::after {
    transition-duration: 0.001ms !important;
  }
}
`;

const isFiniteNumber = (value: unknown): value is number =>
  typeof value === "number" && Number.isFinite(value);

const toError = (value: unknown): Error =>
  value instanceof Error ? value : new Error(typeof value === "string" ? value : "Viewer error");

const unityLoudness = (): LoudnessAnalysis => ({
  integratedLufs: null,
  truePeakDbtp: null,
  gain: UNITY_GAIN,
});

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
  errorMessage: HTMLParagraphElement;
  controlsSlot: HTMLDivElement;
  trackCard: HTMLDivElement;
  trackTitle: HTMLSpanElement;
  trackArtist: HTMLSpanElement;
  trackMapper: HTMLSpanElement;
  trackDuration: HTMLSpanElement;
}

const createElements = (container: HTMLElement): ViewerElements => {
  const host = document.createElement("div");
  host.className = "spinxd-viewer";
  const shadow = host.attachShadow({ mode: "open" });
  shadow.innerHTML = `<style>${VIEWER_BASE_STYLES}</style>
<div class="spinxd-root" data-testid="viewer-root">
  <div class="spinxd-stage" data-testid="viewer-stage">
    <canvas class="spinxd-canvas" data-testid="viewer-canvas" aria-label="3D chart preview"></canvas>
    <div class="spinxd-track-card" data-testid="viewer-track-card" hidden>
      <div class="spinxd-track-head">
        <span class="spinxd-track-title" data-testid="viewer-track-title"></span>
        <span class="spinxd-track-duration" data-testid="viewer-track-duration">0:00</span>
      </div>
      <div class="spinxd-track-meta">
        <span class="spinxd-track-artist" data-testid="viewer-track-artist"></span>
        <span class="spinxd-track-mapper" data-testid="viewer-track-mapper" hidden></span>
      </div>
    </div>
    <div class="spinxd-status" data-testid="viewer-status" role="status">
      <div class="spinxd-status-stack">
        <svg class="spinxd-loader-fan" viewBox="0 0 64 64" aria-hidden="true">${SPIN_FAN_MARKUP}</svg>
        <p class="spinxd-status-title">Loading chart and audio...</p>
        <p class="spinxd-status-sub">Preparing 3D preview</p>
        <div class="spinxd-status-bar" aria-hidden="true"><span></span></div>
      </div>
    </div>
    <div class="spinxd-error" data-testid="viewer-error" role="alert" hidden>
      <div class="spinxd-error-card">
        <div class="spinxd-error-icon" aria-hidden="true">!</div>
        <p class="spinxd-error-kicker">Preview unavailable</p>
        <h2 class="spinxd-error-title">Could not load this preview</h2>
        <p class="spinxd-error-message" data-testid="viewer-error-message"></p>
        <p class="spinxd-error-hint">Check the chart and audio files, then try again.</p>
      </div>
    </div>
  </div>
  <div class="spinxd-controls-slot"></div>
</div>`;
  const canvas = shadow.querySelector<HTMLCanvasElement>(".spinxd-canvas");
  const status = shadow.querySelector<HTMLDivElement>(".spinxd-status");
  const error = shadow.querySelector<HTMLDivElement>(".spinxd-error");
  const errorMessage = shadow.querySelector<HTMLParagraphElement>(".spinxd-error-message");
  const controlsSlot = shadow.querySelector<HTMLDivElement>(".spinxd-controls-slot");
  const trackCard = shadow.querySelector<HTMLDivElement>(".spinxd-track-card");
  const trackTitle = shadow.querySelector<HTMLSpanElement>(".spinxd-track-title");
  const trackArtist = shadow.querySelector<HTMLSpanElement>(".spinxd-track-artist");
  const trackMapper = shadow.querySelector<HTMLSpanElement>(".spinxd-track-mapper");
  const trackDuration = shadow.querySelector<HTMLSpanElement>(".spinxd-track-duration");
  if (
    !canvas ||
    !status ||
    !error ||
    !errorMessage ||
    !controlsSlot ||
    !trackCard ||
    !trackTitle ||
    !trackArtist ||
    !trackMapper ||
    !trackDuration
  ) {
    throw new Error("Could not create viewer elements");
  }
  canvas.tabIndex = 0;
  container.appendChild(host);
  return {
    host,
    shadow,
    canvas,
    status,
    error,
    errorMessage,
    controlsSlot,
    trackCard,
    trackTitle,
    trackArtist,
    trackMapper,
    trackDuration,
  };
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
  if (options.normalizeLoudness !== undefined && typeof options.normalizeLoudness !== "boolean") {
    throw new TypeError("normalizeLoudness must be a boolean");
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
  private loudnessTask: LoudnessAnalysisTask | null = null;
  private normalizationGain = UNITY_GAIN;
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
    return this.transport?.volume ?? this.options.volume ?? DEFAULT_VOLUME;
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
    this.cancelLoudnessAnalysis();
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
      const loudnessPromise = this.analyseLoudness(audioBuffer).catch(() => unityLoudness());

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
        volume: this.options.volume ?? DEFAULT_VOLUME,
        muted: this.options.muted ?? false,
      });
      this.transport = transport;
      this.unsubscribeTransport = transport.subscribe((event) => {
        this.handleTransportEvent(event);
      });
      this.lastTime = 0;

      const loudness = await loudnessPromise;
      if (this.destroyed) {
        throw new Error("Viewer was destroyed before it became ready");
      }
      this.normalizationGain =
        this.options.normalizeLoudness === false ? UNITY_GAIN : loudness.gain;
      this.loudnessTask = null;

      this.elements.status.hidden = true;
      this.elements.error.hidden = true;
      this.populateTrackMetadata(timeline, transport.duration);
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

  private async analyseLoudness(buffer: AudioBuffer): Promise<LoudnessAnalysis> {
    if (this.destroyed || this.options.normalizeLoudness === false) {
      return unityLoudness();
    }
    let task: LoudnessAnalysisTask;
    try {
      task = startLoudnessAnalysis(buffer);
    } catch {
      return unityLoudness();
    }
    this.loudnessTask = task;
    try {
      const analysis = await task.promise;
      if (this.destroyed) return unityLoudness();
      return analysis;
    } catch {
      return unityLoudness();
    } finally {
      if (this.loudnessTask === task) {
        this.loudnessTask = null;
      }
    }
  }

  private cancelLoudnessAnalysis(): void {
    const task = this.loudnessTask;
    this.loudnessTask = null;
    task?.cancel();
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
    const volume = current?.volume ?? this.options.volume ?? DEFAULT_VOLUME;
    const muted = current?.muted ?? this.options.muted ?? false;
    const context = new ContextCtor();
    try {
      const transportOptions: WebAudioTransportOptions = {
        playbackRate,
        volume,
        muted,
        normalizationGain: this.normalizationGain,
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
      volume: transport?.volume ?? this.options.volume ?? DEFAULT_VOLUME,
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

  private populateTrackMetadata(timeline: Timeline, duration: number): void {
    const metadata = timeline.metadata;
    const title = metadata.title.trim() || "Untitled chart";
    const artist = metadata.artist.trim();
    const featArtists = metadata.featArtists.trim();
    const charter = metadata.charter.trim();
    const artistLabel = artist
      ? featArtists
        ? `${artist} feat. ${featArtists}`
        : artist
      : "Unknown artist";
    this.elements.trackTitle.textContent = title;
    this.elements.trackTitle.title = title;
    this.elements.trackArtist.textContent = artistLabel;
    this.elements.trackArtist.title = artistLabel;
    this.elements.trackMapper.textContent = charter ? `Mapped by ${charter}` : "";
    this.elements.trackMapper.hidden = charter.length === 0;
    this.elements.trackDuration.textContent = formatViewerTime(duration);
    this.elements.trackCard.hidden = false;
  }

  private showError(error: Error): void {
    this.elements.errorMessage.textContent = error.message;
    this.elements.error.hidden = false;
  }

  private clearError(): void {
    this.elements.errorMessage.textContent = "";
    this.elements.error.hidden = true;
  }

  private cleanupPartialInitialization(): void {
    this.cancelLoudnessAnalysis();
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
