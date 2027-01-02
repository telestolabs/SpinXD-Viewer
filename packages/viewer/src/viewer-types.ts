import type { SrtbInput, Timeline, TimelineDifficulty } from "@telestolabs/spinxd-chart";

import type { AudioInput } from "./transport/audio.js";
import type { TransportState } from "./transport/types.js";

export type ViewerChartInput = Timeline | SrtbInput | Blob | URL;
export type ViewerAudioInput = AudioInput;

export interface ViewerDifficulty {
  slot: number;
  type: number;
  label: string;
  rating: number;
}

export interface ViewerOptions {
  chart: ViewerChartInput;
  audio: ViewerAudioInput;
  difficulty?: number | string;
  controls?: boolean;
  playbackRate?: number;
  volume?: number;
  muted?: boolean;
  normalizeLoudness?: boolean;
}

export interface ViewerReadyEvent {
  type: "ready";
  timeline: Timeline;
  duration: number;
  difficulties: ViewerDifficulty[];
  difficulty: ViewerDifficulty;
}

export interface ViewerTimeUpdateEvent {
  type: "timeupdate";
  time: number;
  duration: number;
}

export interface ViewerPlayEvent {
  type: "play";
  time: number;
}

export interface ViewerPauseEvent {
  type: "pause";
  time: number;
}

export interface ViewerEndedEvent {
  type: "ended";
  time: number;
  duration: number;
}

export interface ViewerSeekEvent {
  type: "seek";
  time: number;
  state: TransportState;
}

export interface ViewerRateChangeEvent {
  type: "ratechange";
  playbackRate: number;
}

export interface ViewerVolumeChangeEvent {
  type: "volumechange";
  volume: number;
  muted: boolean;
}

export interface ViewerDifficultyChangeEvent {
  type: "difficultychange";
  difficulty: ViewerDifficulty;
  previous: ViewerDifficulty;
}

export interface ViewerErrorEvent {
  type: "error";
  error: Error;
}

export interface ViewerEventMap {
  ready: ViewerReadyEvent;
  timeupdate: ViewerTimeUpdateEvent;
  play: ViewerPlayEvent;
  pause: ViewerPauseEvent;
  ended: ViewerEndedEvent;
  seek: ViewerSeekEvent;
  ratechange: ViewerRateChangeEvent;
  volumechange: ViewerVolumeChangeEvent;
  difficultychange: ViewerDifficultyChangeEvent;
  error: ViewerErrorEvent;
}

export type ViewerEventType = keyof ViewerEventMap;
export type ViewerEvent = ViewerEventMap[ViewerEventType];
export type ViewerEventListener<T extends ViewerEventType = ViewerEventType> = (
  event: ViewerEventMap[T],
) => void;

export interface Viewer {
  readonly ready: Promise<void>;
  readonly state: TransportState;
  readonly duration: number;
  readonly currentTime: number;
  readonly playbackRate: number;
  readonly volume: number;
  readonly muted: boolean;
  readonly difficulty: ViewerDifficulty | null;
  getDifficulties(): ViewerDifficulty[];
  setDifficulty(selection: number | string): void;
  play(): Promise<void>;
  pause(): void;
  restart(): Promise<void>;
  seek(time: number): void;
  setTime(time: number): void;
  setPlaybackRate(rate: number): void;
  setVolume(volume: number): void;
  setMuted(muted: boolean): void;
  on<T extends ViewerEventType>(type: T, listener: ViewerEventListener<T>): () => void;
  off<T extends ViewerEventType>(type: T, listener: ViewerEventListener<T>): void;
  destroy(): void;
}

export type { Timeline, TimelineDifficulty };
