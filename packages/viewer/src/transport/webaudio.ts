import { PlaybackClock } from "./clock.js";
import type { Transport, TransportEvent, TransportListener, TransportState } from "./types.js";
import { DEFAULT_VOLUME, assertFiniteNumber, assertPositiveRate, clampVolume } from "./utils.js";

export interface WebAudioTransportOptions {
  playbackRate?: number;
  volume?: number;
  muted?: boolean;
  normalizationGain?: number;
}

export class WebAudioTransport implements Transport {
  private readonly context: AudioContext;
  private readonly buffer: AudioBuffer;
  private readonly clock: PlaybackClock;
  private readonly gainNode: GainNode;
  private readonly normalizationGain: number;
  private volumeValue: number;
  private mutedValue: boolean;
  private source: AudioBufferSourceNode | null = null;
  private destroyed = false;
  private readonly listeners = new Set<TransportListener>();

  constructor(context: AudioContext, buffer: AudioBuffer, options: WebAudioTransportOptions = {}) {
    this.context = context;
    this.buffer = buffer;
    this.clock = new PlaybackClock({
      duration: buffer.duration,
      playbackRate: options.playbackRate ?? 1,
    });
    this.volumeValue = clampVolume(options.volume ?? DEFAULT_VOLUME);
    this.mutedValue = options.muted ?? false;
    const normalizationGain = options.normalizationGain ?? 1;
    assertFiniteNumber(normalizationGain, "normalizationGain");
    if (normalizationGain < 0) {
      throw new RangeError("normalizationGain must be at least 0");
    }
    this.normalizationGain = normalizationGain;
    this.gainNode = context.createGain();
    this.gainNode.connect(context.destination);
    this.applyGain();
  }

  get duration(): number {
    return this.clock.duration;
  }

  get state(): TransportState {
    this.syncEnded();
    return this.clock.state;
  }

  get playbackRate(): number {
    return this.clock.playbackRate;
  }

  get volume(): number {
    return this.volumeValue;
  }

  get muted(): boolean {
    return this.mutedValue;
  }

  getTime(): number {
    return this.syncEnded();
  }

  private currentClockState(): TransportState {
    return this.clock.state;
  }

  async play(): Promise<void> {
    if (this.destroyed) {
      throw new Error("Transport has been destroyed");
    }
    if (this.currentClockState() === "playing") {
      return;
    }
    if (this.context.state === "suspended") {
      await this.context.resume();
    }
    if (this.destroyed) {
      throw new Error("Transport has been destroyed");
    }
    if (this.currentClockState() === "playing") {
      return;
    }

    const previousState = this.clock.state;
    const now = this.context.currentTime;
    this.clock.play(now);
    const startTime = this.clock.getTime(now);
    if (this.currentClockState() === "playing") {
      this.startSource(startTime, now);
    }
    this.emitStateChange(previousState);
  }

  pause(): void {
    if (this.destroyed) return;
    const previousState = this.clock.state;
    const now = this.context.currentTime;
    this.clock.pause(now);
    this.stopSource();
    this.emitStateChange(previousState);
  }

  seek(time: number): void {
    if (this.destroyed) return;
    const previousState = this.clock.state;
    const now = this.context.currentTime;
    this.clock.seek(time, now);
    this.stopSource();
    const target = this.clock.getTime(now);
    if (this.clock.state === "playing") {
      this.startSource(target, now);
    }
    this.emitStateChange(previousState);
    this.emit({ type: "seek", time: target, state: this.clock.state });
  }

  async restart(): Promise<void> {
    if (this.destroyed) {
      throw new Error("Transport has been destroyed");
    }
    this.seek(0);
    await this.play();
  }

  setPlaybackRate(rate: number): void {
    assertPositiveRate(rate);
    if (this.destroyed) return;
    const previousState = this.clock.state;
    const now = this.context.currentTime;
    this.clock.setPlaybackRate(rate, now);
    if (this.clock.state === "ended" && previousState === "playing") {
      this.stopSource();
    } else if (this.source) {
      this.source.playbackRate.value = rate;
    }
    this.emitStateChange(previousState);
    this.emit({ type: "ratechange", playbackRate: rate });
  }

  setVolume(volume: number): void {
    const nextVolume = clampVolume(volume);
    if (this.destroyed) return;
    this.volumeValue = nextVolume;
    this.applyGain();
    this.emit({
      type: "volumechange",
      volume: this.volumeValue,
      muted: this.mutedValue,
    });
  }

  setMuted(muted: boolean): void {
    if (this.destroyed) return;
    this.mutedValue = muted;
    this.applyGain();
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
    this.stopSource();
    try {
      this.gainNode.disconnect();
    } catch (error) {
      void error;
    }
    this.listeners.clear();
  }

  private syncEnded(): number {
    const now = this.context.currentTime;
    const previousState = this.clock.state;
    const time = this.clock.getTime(now);
    if (previousState === "playing" && this.clock.state === "ended") {
      this.stopSource();
      this.emitStateChange(previousState);
    }
    return time;
  }

  private startSource(startTime: number, when: number): void {
    this.stopSource();
    const source = this.context.createBufferSource();
    source.buffer = this.buffer;
    source.playbackRate.value = this.clock.playbackRate;
    source.connect(this.gainNode);
    source.onended = () => {
      this.handleSourceEnded(source);
    };
    this.source = source;
    if (startTime < this.buffer.duration) {
      source.start(when, startTime);
    }
  }

  private stopSource(): void {
    const source = this.source;
    if (!source) return;
    this.source = null;
    source.onended = null;
    try {
      source.stop();
    } catch (error) {
      void error;
    }
    try {
      source.disconnect();
    } catch (error) {
      void error;
    }
  }

  private handleSourceEnded(source: AudioBufferSourceNode): void {
    if (this.source !== source || this.destroyed) return;
    this.source = null;
    try {
      source.disconnect();
    } catch (error) {
      void error;
    }
    const previousState = this.clock.state;
    this.clock.finish();
    this.emitStateChange(previousState);
  }

  private applyGain(): void {
    this.gainNode.gain.value = this.mutedValue ? 0 : this.volumeValue * this.normalizationGain;
  }

  private emitStateChange(previousState: TransportState): void {
    if (this.clock.state === previousState) return;
    this.emit({
      type: "statechange",
      state: this.clock.state,
      previousState,
    });
    if (this.clock.state === "ended") {
      this.emit({ type: "ended", time: this.clock.duration });
    }
  }

  private emit(event: TransportEvent): void {
    for (const listener of [...this.listeners]) {
      listener(event);
    }
  }
}
