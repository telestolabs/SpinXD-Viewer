export type TransportState = "paused" | "playing" | "ended";

export type TransportEvent =
  | { type: "statechange"; state: TransportState; previousState: TransportState }
  | { type: "seek"; time: number; state: TransportState }
  | { type: "ratechange"; playbackRate: number }
  | { type: "volumechange"; volume: number; muted: boolean }
  | { type: "ended"; time: number };

export type TransportListener = (event: TransportEvent) => void;

export interface Transport {
  readonly duration: number;
  readonly state: TransportState;
  readonly playbackRate: number;
  readonly volume: number;
  readonly muted: boolean;
  getTime(): number;
  play(): Promise<void>;
  pause(): void;
  seek(time: number): void;
  restart(): Promise<void>;
  setPlaybackRate(rate: number): void;
  setVolume(volume: number): void;
  setMuted(muted: boolean): void;
  subscribe(listener: TransportListener): () => void;
  destroy(): void;
}

export interface HostDrivenTransport extends Transport {
  setTime(time: number): void;
  setDuration(durationSeconds: number): void;
}
