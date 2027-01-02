import type { Viewer } from "./viewer-types.js";
import type {
  ViewerAudioInput,
  ViewerChartInput,
  ViewerErrorEvent,
  ViewerEventType,
  ViewerOptions,
} from "./viewer-types.js";
import { createViewer } from "./viewer.js";

export const VIEWER_ELEMENT_TAG = "spinxd-viewer";

const OBSERVED_ATTRIBUTES = ["chart-src", "audio-src", "difficulty", "normalize-loudness"] as const;
const VIEWER_EVENT_TYPES: readonly ViewerEventType[] = [
  "ready",
  "timeupdate",
  "play",
  "pause",
  "ended",
  "seek",
  "ratechange",
  "volumechange",
  "difficultychange",
  "error",
];

const ELEMENT_STYLES = `
:host {
  display: block;
  width: 100%;
  height: 100%;
  min-height: 240px;
}
.spinxd-element-mount {
  width: 100%;
  height: 100%;
}
`;

const ElementBase = (
  typeof HTMLElement === "undefined" ? class {} : HTMLElement
) as typeof HTMLElement;

const toError = (value: unknown): Error =>
  value instanceof Error ? value : new Error(typeof value === "string" ? value : "Viewer error");

export const parseViewerDifficultyAttribute = (value: string | null): number | string | null => {
  if (value === null) return null;
  const trimmed = value.trim();
  if (trimmed.length === 0) return null;
  if (/^\d+$/.test(trimmed)) return Number(trimmed);
  return trimmed;
};

export const parseViewerNormalizeLoudnessAttribute = (value: string | null): boolean => {
  if (value === null) return true;
  const normalized = value.trim().toLowerCase();
  return !["false", "0", "off", "no"].includes(normalized);
};

const normalizeDifficultyProperty = (
  value: number | string | null | undefined,
): number | string | null => {
  if (value === null || value === undefined) return null;
  if (typeof value === "number") return value;
  if (typeof value === "string") {
    const trimmed = value.trim();
    return trimmed.length > 0 ? trimmed : null;
  }
  throw new TypeError("difficulty must be an active slot number or label string");
};

export class SpinXDViewerElement extends ElementBase {
  static get observedAttributes(): readonly string[] {
    return OBSERVED_ATTRIBUTES;
  }

  private readonly mount: HTMLDivElement;
  private chartInput: ViewerChartInput | null = null;
  private audioInput: ViewerAudioInput | null = null;
  private requestedDifficulty: number | string | null = null;
  private normalizeLoudnessValue = true;
  private viewerController: Viewer | null = null;
  private unsubscribers: Array<() => void> = [];
  private viewerReady = false;
  private connected = false;

  constructor() {
    super();
    const shadow = this.attachShadow({ mode: "open" });
    shadow.innerHTML = `<style>${ELEMENT_STYLES}</style><div class="spinxd-element-mount" data-testid="spinxd-element-mount"></div>`;
    const mount = shadow.querySelector<HTMLDivElement>(".spinxd-element-mount");
    if (!mount) {
      throw new Error("Could not create viewer element mount");
    }
    this.mount = mount;
  }

  get chart(): ViewerChartInput | null {
    return this.chartInput;
  }

  set chart(value: ViewerChartInput | null | undefined) {
    const next = value ?? null;
    if (next === this.chartInput) return;
    this.chartInput = next;
    this.reloadViewer();
  }

  get audio(): ViewerAudioInput | null {
    return this.audioInput;
  }

  set audio(value: ViewerAudioInput | null | undefined) {
    const next = value ?? null;
    if (next === this.audioInput) return;
    this.audioInput = next;
    this.reloadViewer();
  }

  get difficulty(): number | string | null {
    return this.requestedDifficulty;
  }

  set difficulty(value: number | string | null | undefined) {
    this.updateRequestedDifficulty(normalizeDifficultyProperty(value));
  }

  get normalizeLoudness(): boolean {
    return this.normalizeLoudnessValue;
  }

  set normalizeLoudness(value: boolean) {
    if (typeof value !== "boolean") {
      throw new TypeError("normalizeLoudness must be a boolean");
    }
    if (value === this.normalizeLoudnessValue) return;
    this.normalizeLoudnessValue = value;
    this.reloadViewer();
  }

  connectedCallback(): void {
    this.connected = true;
    this.reloadViewer();
  }

  disconnectedCallback(): void {
    this.connected = false;
    this.teardownViewer();
  }

  attributeChangedCallback(name: string, _oldValue: string | null, newValue: string | null): void {
    if (name === "chart-src") {
      const next = newValue === null || newValue.trim().length === 0 ? null : newValue.trim();
      if (next === this.chartInput) return;
      this.chartInput = next;
      this.reloadViewer();
      return;
    }
    if (name === "audio-src") {
      const next = newValue === null || newValue.trim().length === 0 ? null : newValue.trim();
      if (next === this.audioInput) return;
      this.audioInput = next;
      this.reloadViewer();
      return;
    }
    if (name === "difficulty") {
      this.updateRequestedDifficulty(parseViewerDifficultyAttribute(newValue));
      return;
    }
    if (name === "normalize-loudness") {
      const next = parseViewerNormalizeLoudnessAttribute(newValue);
      if (next === this.normalizeLoudnessValue) return;
      this.normalizeLoudnessValue = next;
      this.reloadViewer();
    }
  }

  private updateRequestedDifficulty(next: number | string | null): void {
    if (next === this.requestedDifficulty) return;
    this.requestedDifficulty = next;
    this.applyDifficultyChange();
  }

  private applyDifficultyChange(): void {
    if (!this.connected) return;
    const viewer = this.viewerController;
    if (!viewer) return;
    if (!this.viewerReady) {
      this.reloadViewer();
      return;
    }
    if (this.requestedDifficulty === null) return;
    try {
      viewer.setDifficulty(this.requestedDifficulty);
    } catch (error) {
      this.dispatchError(toError(error));
    }
  }

  private reloadViewer(): void {
    this.teardownViewer();
    if (!this.connected) return;
    const chart = this.chartInput;
    const audio = this.audioInput;
    if (chart === null || audio === null) return;

    const options: ViewerOptions = {
      chart,
      audio,
      normalizeLoudness: this.normalizeLoudnessValue,
    };
    if (this.requestedDifficulty !== null) {
      options.difficulty = this.requestedDifficulty;
    }

    let viewer: Viewer;
    try {
      viewer = createViewer(this.mount, options);
    } catch (error) {
      this.dispatchError(toError(error));
      return;
    }
    this.viewerController = viewer;
    this.attachViewerEvents(viewer);
    void viewer.ready.catch(() => undefined);
  }

  private attachViewerEvents(viewer: Viewer): void {
    for (const type of VIEWER_EVENT_TYPES) {
      const unsubscribe = viewer.on(type, (event) => {
        if (this.viewerController !== viewer) return;
        if (type === "ready") {
          this.viewerReady = true;
        }
        this.dispatchEvent(new CustomEvent(type, { detail: event }));
      });
      this.unsubscribers.push(unsubscribe);
    }
  }

  private teardownViewer(): void {
    const viewer = this.viewerController;
    this.viewerController = null;
    this.viewerReady = false;
    for (const unsubscribe of this.unsubscribers.splice(0)) {
      unsubscribe();
    }
    viewer?.destroy();
    this.mount.replaceChildren();
  }

  private dispatchError(error: Error): void {
    const event: ViewerErrorEvent = { type: "error", error };
    this.dispatchEvent(new CustomEvent("error", { detail: event }));
  }
}

export const registerViewerElement = (
  tagName: string = VIEWER_ELEMENT_TAG,
): typeof SpinXDViewerElement => {
  if (typeof customElements === "undefined") {
    throw new Error("Custom elements are not available in this environment");
  }
  const existing = customElements.get(tagName);
  if (existing) {
    return existing as typeof SpinXDViewerElement;
  }
  const constructor =
    tagName === VIEWER_ELEMENT_TAG ? SpinXDViewerElement : class extends SpinXDViewerElement {};
  customElements.define(tagName, constructor);
  return constructor;
};

if (typeof customElements !== "undefined") {
  registerViewerElement();
}

declare global {
  interface HTMLElementTagNameMap {
    "spinxd-viewer": SpinXDViewerElement;
  }
}
