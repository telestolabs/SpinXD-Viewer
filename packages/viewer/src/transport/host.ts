import type {
  HostDrivenTransport,
  TransportEvent,
  TransportListener,
  TransportState,
} from "./types.js";
import {
  DEFAULT_VOLUME,
  assertFiniteNumber,
  assertPositiveRate,
  clampTime,
  clampVolume,
  validateDuration,
} from "./utils.js";

export interface HostTransportOptions {
  duration: number;
  initialTime?: number;
  playbackRate?: number;
  volume?: number;
  muted?: boolean;
}

export class HostTransport implements HostDrivenTransport {
  private durationValue: number;
  private timeValue: number;
  private stateValue: TransportState = "paused";
  private rateValue: number;
  private volumeValue: number;
  private mutedValue: boolean;
  private destroyed = false;
  private readonly listeners = new Set<TransportListener>();

  constructor(options: HostTransportOptions) {
    validateDuration(options.duration);
    const initialTime = options.initialTime ?? 0;
    assertFiniteNumber(initialTime, "initialTime");
    const playbackRate = options.playbackRate ?? 1;
    assertPositiveRate(playbackRate);
    const volume = clampVolume(options.volume ?? DEFAULT_VOLUME);

    this.durationValue = options.duration;
    this.timeValue = clampTime(initialTime, options.duration);
    this.rateValue = playbackRate;
    this.volumeValue = volume;
    this.mutedValue = options.muted ?? false;
  }

  get duration(): number {
    return this.durationValue;
  }

  get state(): TransportState {
    return this.stateValue;
  }

  get playbackRate(): number {
    return this.rateValue;
  }

  get volume(): number {
    return this.volumeValue;
  }

  get muted(): boolean {
    return this.mutedValue;
  }

  getTime(): number {
    return this.timeValue;
  }

  setTime(time: number): void {
    assertFiniteNumber(time, "time");
    if (this.destroyed) return;

    const previousState = this.stateValue;
    this.timeValue = clampTime(time, this.durationValue);
    if (this.stateValue === "playing" && this.timeValue >= this.durationValue) {
      this.stateValue = "ended";
    } else if (this.stateValue === "ended" && this.timeValue < this.durationValue) {
      this.stateValue = "paused";
    }
    this.emitStateChange(previousState);
  }

  setDuration(durationSeconds: number): void {
    validateDuration(durationSeconds);
    if (this.destroyed) return;

    const previousState = this.stateValue;
    this.durationValue = durationSeconds;
    this.timeValue = clampTime(this.timeValue, durationSeconds);
    if (this.stateValue === "playing" && this.timeValue >= durationSeconds) {
      this.stateValue = "ended";
    } else if (this.stateValue === "ended" && this.timeValue < durationSeconds) {
      this.stateValue = "paused";
    }
    this.emitStateChange(previousState);
  }

  play(): Promise<void> {
    if (this.destroyed) {
      return Promise.reject(new Error("Transport has been destroyed"));
    }
    if (this.stateValue === "playing") {
      return Promise.resolve();
    }

    const previousState = this.stateValue;
    if (this.stateValue === "ended" || this.timeValue >= this.durationValue) {
      this.timeValue = 0;
    }
    this.stateValue = "playing";
    this.emitStateChange(previousState);
    return Promise.resolve();
  }

  pause(): void {
    if (this.destroyed) return;
    if (this.stateValue !== "playing") return;
    const previousState = this.stateValue;
    this.stateValue = "paused";
    this.emitStateChange(previousState);
  }

  seek(time: number): void {
    assertFiniteNumber(time, "time");
    if (this.destroyed) return;

    const target = clampTime(time, this.durationValue);
    const previousState = this.stateValue;
    this.timeValue = target;
    if (this.stateValue === "playing" && target >= this.durationValue) {
      this.stateValue = "ended";
    } else if (this.stateValue === "ended" && target < this.durationValue) {
      this.stateValue = "paused";
    }
    this.emitStateChange(previousState);
    this.emit({ type: "seek", time: target, state: this.stateValue });
  }

  restart(): Promise<void> {
    if (this.destroyed) {
      return Promise.reject(new Error("Transport has been destroyed"));
    }
    this.seek(0);
    return this.play();
  }

  setPlaybackRate(rate: number): void {
    assertPositiveRate(rate);
    if (this.destroyed) return;
    this.rateValue = rate;
    this.emit({ type: "ratechange", playbackRate: rate });
  }

  setVolume(volume: number): void {
    const nextVolume = clampVolume(volume);
    if (this.destroyed) return;
    this.volumeValue = nextVolume;
    this.emit({
      type: "volumechange",
      volume: this.volumeValue,
      muted: this.mutedValue,
    });
  }

  setMuted(muted: boolean): void {
    if (this.destroyed) return;
    this.mutedValue = muted;
    this.emit({
      type: "volumechange",
      volume: this.volumeValue,
      muted: this.mutedValue,
    });
  }

  subscribe(listener: TransportListener): () => void {
    if (this.destroyed) {
      return () => undefined;
    }
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    this.listeners.clear();
  }

  private emitStateChange(previousState: TransportState): void {
    if (this.stateValue === previousState) return;
    this.emit({
      type: "statechange",
      state: this.stateValue,
      previousState,
    });
    if (this.stateValue === "ended") {
      this.emit({ type: "ended", time: this.timeValue });
    }
  }

  private emit(event: TransportEvent): void {
    for (const listener of [...this.listeners]) {
      listener(event);
    }
  }
}
