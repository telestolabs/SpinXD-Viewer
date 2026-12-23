import type { TransportState } from "./types.js";
import { assertFiniteNumber, assertPositiveRate, clampTime, validateDuration } from "./utils.js";

export interface PlaybackClockOptions {
  duration: number;
  initialTime?: number;
  playbackRate?: number;
}

export class PlaybackClock {
  private readonly durationValue: number;
  private timeValue: number;
  private stateValue: TransportState = "paused";
  private rateValue: number;
  private anchorClockTime = 0;

  constructor(options: PlaybackClockOptions) {
    validateDuration(options.duration);
    const initialTime = options.initialTime ?? 0;
    assertFiniteNumber(initialTime, "initialTime");
    const playbackRate = options.playbackRate ?? 1;
    assertPositiveRate(playbackRate);

    this.durationValue = options.duration;
    this.timeValue = clampTime(initialTime, options.duration);
    this.rateValue = playbackRate;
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

  getTime(now: number): number {
    assertFiniteNumber(now, "now");
    if (this.stateValue !== "playing") {
      return this.timeValue;
    }

    const raw = this.timeValue + (now - this.anchorClockTime) * this.rateValue;
    if (raw >= this.durationValue) {
      this.timeValue = this.durationValue;
      this.stateValue = "ended";
      this.anchorClockTime = now;
      return this.durationValue;
    }
    if (raw <= 0) {
      return 0;
    }
    return raw;
  }

  play(now: number): void {
    assertFiniteNumber(now, "now");
    if (this.stateValue === "playing") {
      return;
    }
    if (this.stateValue === "ended" || this.timeValue >= this.durationValue) {
      this.timeValue = 0;
    }
    this.stateValue = "playing";
    this.anchorClockTime = now;
  }

  pause(now: number): void {
    assertFiniteNumber(now, "now");
    if (this.stateValue !== "playing") {
      return;
    }

    const raw = this.timeValue + (now - this.anchorClockTime) * this.rateValue;
    if (raw >= this.durationValue) {
      this.timeValue = this.durationValue;
      this.stateValue = "ended";
    } else {
      this.timeValue = clampTime(raw, this.durationValue);
      this.stateValue = "paused";
    }
    this.anchorClockTime = now;
  }

  seek(time: number, now: number): void {
    assertFiniteNumber(time, "time");
    assertFiniteNumber(now, "now");
    const target = clampTime(time, this.durationValue);
    this.timeValue = target;

    if (this.stateValue === "playing") {
      if (target >= this.durationValue) {
        this.stateValue = "ended";
      }
    } else if (this.stateValue === "ended" && target < this.durationValue) {
      this.stateValue = "paused";
    }
    this.anchorClockTime = now;
  }

  setPlaybackRate(rate: number, now: number): void {
    assertPositiveRate(rate);
    assertFiniteNumber(now, "now");

    if (this.stateValue === "playing") {
      const current = this.getTime(now);
      if (this.stateValue === "playing") {
        this.timeValue = current;
      }
    }
    this.rateValue = rate;
    this.anchorClockTime = now;
  }

  finish(): void {
    this.timeValue = this.durationValue;
    this.stateValue = "ended";
  }
}

export const interpolateTransportTime = (
  anchorTransportTime: number,
  anchorFrameTimeSeconds: number,
  frameTimeSeconds: number,
  playbackRate: number,
  duration: number,
): number => {
  assertFiniteNumber(anchorTransportTime, "anchorTransportTime");
  assertFiniteNumber(anchorFrameTimeSeconds, "anchorFrameTimeSeconds");
  assertFiniteNumber(frameTimeSeconds, "frameTimeSeconds");
  assertPositiveRate(playbackRate);
  validateDuration(duration);

  const elapsed = Math.max(0, frameTimeSeconds - anchorFrameTimeSeconds) * playbackRate;
  return clampTime(anchorTransportTime + elapsed, duration);
};
