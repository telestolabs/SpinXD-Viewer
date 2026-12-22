export const TIMELINE_SCHEMA_VERSION = 1 as const;

export type JsonPrimitive = string | number | boolean | null;
export type JsonValue = JsonPrimitive | JsonValue[] | { [key: string]: JsonValue };
export type TimelineExtensions = { [key: string]: JsonValue };

export interface TimelineExtensible {
  extensions?: TimelineExtensions;
}

export interface TimelineTimeBase {
  unit: "seconds";
  origin: "audio-clip";
  audioOffsetSeconds: number;
}

export interface TimelineMetadata extends TimelineExtensible {
  title: string;
  subtitle: string;
  artist: string;
  featArtists: string;
  charter: string;
  description: string;
  trackLabel: string;
  spotifyLink: string;
  appleMusicLink: string;
  titleOffsetY: number;
  trackOrder: number;
  trackId: number;
  trackType: number;
  editorFunction: string;
  allowCustomLeaderboardCreation: boolean;
}

export interface TimelineAssetReference extends TimelineExtensible {
  bundle: string;
  assetName: string;
  guid: string;
}

export interface TimelineAudioAsset extends TimelineExtensible {
  reference: TimelineAssetReference;
  decibelOffset: number;
}

export interface TimelineAssets extends TimelineExtensible {
  albumArt: TimelineAssetReference;
  audio: TimelineAudioAsset;
}

export interface TimelineBpmMarker extends TimelineExtensible {
  time: number;
  beatLength: number;
  type: 0 | 1;
}

export interface TimelineTimeSignatureMarker extends TimelineExtensible {
  startingBeat: number;
  ticksPerBar: number;
  tickDivisor: number;
  beatLengthType: 0 | 1 | 2;
  beatLengthDotted: 0 | 1;
}

export interface TimelineCuePoint extends TimelineExtensible {
  name: string;
  time: number;
}

export interface TimelineLyrics extends TimelineExtensible {
  events: JsonValue[];
  fullLyricsString: string;
}

export interface TimelineTiming extends TimelineExtensible {
  bpmMarkers: TimelineBpmMarker[];
  timeSignatureMarkers: TimelineTimeSignatureMarker[];
  cuePoints: TimelineCuePoint[];
  lyrics: TimelineLyrics;
}

export type TimelineClipTransitionMode = "none" | "fade-outside" | "fade-inside";

export interface TimelineClipTransition extends TimelineExtensible {
  mode: TimelineClipTransitionMode;
  value: number;
  offset: number;
}

export interface TimelineClipData extends TimelineExtensible {
  clipIndex: number;
  startBar: number;
  endBar: number;
  transitionIn: TimelineClipTransition;
  transitionOut: TimelineClipTransition;
}

export type TimelineNoteKind =
  | "match"
  | "beat"
  | "spinRight"
  | "spinLeft"
  | "holdStart"
  | "holdPoint"
  | "holdEnd"
  | "spinEnd"
  | "tap"
  | "beatRelease"
  | "scratch";

export type TimelineNoteColor = "blue" | "red";

export type TimelineHoldCurve =
  "default" | "cosine" | "curve-out" | "curve-in" | "linear" | "angular";

export type TimelineNoteEnd = "explicit" | "implicit" | "default";

interface TimelineNoteBase extends TimelineExtensible {
  kind: TimelineNoteKind;
  time: number;
  column: number;
  color: TimelineNoteColor;
  visible: boolean;
}

export interface TimelineMatchNote extends TimelineNoteBase {
  kind: "match";
}

export interface TimelineTapNote extends TimelineNoteBase {
  kind: "tap";
}

export interface TimelineBeatNote extends TimelineNoteBase {
  kind: "beat";
  pairId?: string;
  duration?: number;
}

export interface TimelineSpinRightNote extends TimelineNoteBase {
  kind: "spinRight";
  duration: number;
  end: TimelineNoteEnd;
  pairId?: string;
}

export interface TimelineSpinLeftNote extends TimelineNoteBase {
  kind: "spinLeft";
  duration: number;
  end: TimelineNoteEnd;
  pairId?: string;
}

export interface TimelineScratchNote extends TimelineNoteBase {
  kind: "scratch";
  duration: number;
  end: TimelineNoteEnd;
  pairId?: string;
}

export interface TimelineHoldStartNote extends TimelineNoteBase {
  kind: "holdStart";
  curve: TimelineHoldCurve;
  duration: number;
  pairId?: string;
}

export interface TimelineHoldPointNote extends TimelineNoteBase {
  kind: "holdPoint";
  curve: TimelineHoldCurve;
  pairId?: string;
}

export interface TimelineHoldEndNote extends TimelineNoteBase {
  kind: "holdEnd";
  release: boolean;
  pairId?: string;
}

export interface TimelineSpinEndNote extends TimelineNoteBase {
  kind: "spinEnd";
  pairId?: string;
}

export interface TimelineBeatReleaseNote extends TimelineNoteBase {
  kind: "beatRelease";
  release: boolean;
  pairId?: string;
}

export type TimelineNote =
  | TimelineMatchNote
  | TimelineBeatNote
  | TimelineSpinRightNote
  | TimelineSpinLeftNote
  | TimelineHoldStartNote
  | TimelineHoldPointNote
  | TimelineHoldEndNote
  | TimelineSpinEndNote
  | TimelineTapNote
  | TimelineBeatReleaseNote
  | TimelineScratchNote;

export interface TimelineDifficulty extends TimelineExtensible {
  slot: number;
  type: number;
  label: string;
  rating: number;
  active: boolean;
  clipData: TimelineClipData[];
  notes: TimelineNote[];
}

export interface Timeline extends TimelineExtensible {
  version: typeof TIMELINE_SCHEMA_VERSION;
  timeBase: TimelineTimeBase;
  metadata: TimelineMetadata;
  assets: TimelineAssets;
  timing: TimelineTiming;
  difficulties: TimelineDifficulty[];
}
