import type {
  JsonValue,
  Timeline,
  TimelineAssetReference,
  TimelineBpmMarker,
  TimelineClipData,
  TimelineClipTransition,
  TimelineCuePoint,
  TimelineDifficulty,
  TimelineLyrics,
  TimelineMetadata,
  TimelineNote,
  TimelineTimeSignatureMarker,
  TimelineTiming,
} from "../timeline/types.js";
import { TIMELINE_SCHEMA_VERSION } from "../timeline/types.js";
import { validateTimeline } from "../timeline/validators.js";
import { decodeSrtbContainer } from "./container.js";
import { SrtbReadError, type SrtbReadIssue } from "./errors.js";
import { parseSrtbInput, type SrtbInput, type SrtbRecord } from "./input.js";
import { convertSrtbNotes } from "./notes.js";

const DIFFICULTY_LABELS: Record<number, string> = {
  2: "Easy",
  3: "Normal",
  4: "Hard",
  5: "Expert",
  6: "XD",
  7: "RemiXD",
};

const isRecord = (value: unknown): value is SrtbRecord =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const stringOr = (value: unknown, fallback = ""): string =>
  typeof value === "string" ? value : fallback;

const finiteNumber = (value: unknown): number | undefined =>
  typeof value === "number" && Number.isFinite(value) ? value : undefined;

const numberOr = (value: unknown, fallback = 0): number => finiteNumber(value) ?? fallback;

const integerOr = (value: unknown, fallback = 0): number => {
  const number = finiteNumber(value);
  return number === undefined ? fallback : Math.trunc(number);
};

const booleanOr = (value: unknown, fallback = false): boolean =>
  typeof value === "boolean" ? value : fallback;

const readMetadata = (trackInfo: SrtbRecord): TimelineMetadata => ({
  title: stringOr(trackInfo.title),
  subtitle: stringOr(trackInfo.subtitle),
  artist: stringOr(trackInfo.artistName),
  featArtists: stringOr(trackInfo.featArtists),
  charter: stringOr(trackInfo.charter),
  description: stringOr(trackInfo.description),
  trackLabel: stringOr(trackInfo.trackLabel),
  spotifyLink: stringOr(trackInfo.spotifyLink),
  appleMusicLink: stringOr(trackInfo.appleMusicLink),
  titleOffsetY: numberOr(trackInfo.titleOffsetY),
  trackOrder: integerOr(trackInfo.trackOrder),
  trackId: integerOr(trackInfo.trackId),
  trackType: integerOr(trackInfo.trackType, 1),
  editorFunction: stringOr(trackInfo.editorFunction),
  allowCustomLeaderboardCreation: booleanOr(trackInfo.allowCustomLeaderboardCreation),
});

const readAssetReference = (
  value: unknown,
  path: string,
  issues: SrtbReadIssue[],
  requireName: boolean,
): TimelineAssetReference => {
  if (!isRecord(value)) {
    if (requireName) {
      issues.push({ path: `${path}.assetName`, message: "must be a non-empty string" });
    }
    return { bundle: "", assetName: "", guid: "" };
  }
  const reference: TimelineAssetReference = {
    bundle: stringOr(value.bundle),
    assetName: stringOr(value.assetName),
    guid: stringOr(value.m_guid),
  };
  if (requireName && reference.assetName.length === 0) {
    issues.push({ path: `${path}.assetName`, message: "must be a non-empty string" });
  }
  return reference;
};

const readTransition = (
  entry: SrtbRecord,
  modeKey: string,
  valueKey: string,
  offsetKey: string,
): TimelineClipTransition => {
  const rawMode = integerOr(entry[modeKey], 0);
  const mode = rawMode === 1 ? "fade-outside" : rawMode === 2 ? "fade-inside" : "none";
  return {
    mode,
    value: Math.max(0, numberOr(entry[valueKey])),
    offset: Math.max(0, numberOr(entry[offsetKey])),
  };
};

const readClipData = (
  value: unknown,
  path: string,
  issues: SrtbReadIssue[],
): TimelineClipData[] => {
  if (!Array.isArray(value)) return [];
  const entries: TimelineClipData[] = [];
  value.forEach((rawEntry, index) => {
    if (!isRecord(rawEntry)) return;
    const entryPath = `${path}[${index}]`;
    const rawClipIndex = integerOr(rawEntry.clipIndex, 0);
    if (rawClipIndex !== 0) {
      issues.push({
        path: `${entryPath}.clipIndex`,
        message: "timeline v1 supports clipIndex 0 only",
      });
    }
    const startBar = integerOr(rawEntry.startBar, 0);
    const parsedEndBar = integerOr(rawEntry.endBar, 0);
    const endBar = parsedEndBar < startBar ? startBar : parsedEndBar;
    entries.push({
      clipIndex: 0,
      startBar,
      endBar,
      transitionIn: readTransition(
        rawEntry,
        "transitionIn",
        "transitionInValue",
        "transitionInOffset",
      ),
      transitionOut: readTransition(
        rawEntry,
        "transitionOut",
        "transitionOutValue",
        "transitionOutOffset",
      ),
    });
  });
  return entries;
};

const readBpmMarkers = (clipInfo: SrtbRecord, issues: SrtbReadIssue[]): TimelineBpmMarker[] => {
  const rawMarkers = clipInfo.bpmMarkers;
  const path = "srtb.ClipInfo_0.bpmMarkers";
  if (!Array.isArray(rawMarkers) || rawMarkers.length === 0) {
    issues.push({ path, message: "must contain at least one marker" });
    return [];
  }

  const markers: TimelineBpmMarker[] = [];
  rawMarkers.forEach((rawMarker, index) => {
    if (!isRecord(rawMarker)) return;
    const markerPath = `${path}[${index}]`;
    const time = finiteNumber(rawMarker.clipTime);
    const beatLength = finiteNumber(rawMarker.beatLength);
    if (time === undefined) {
      issues.push({ path: `${markerPath}.clipTime`, message: "must be a finite number" });
      return;
    }
    if (beatLength === undefined || beatLength <= 0) {
      issues.push({
        path: `${markerPath}.beatLength`,
        message: "must be a positive finite number",
      });
      return;
    }
    const type = rawMarker.type === 1 ? 1 : 0;
    markers.push({ time, beatLength, type });
  });

  markers.sort((left, right) => left.time - right.time);
  const unique: TimelineBpmMarker[] = [];
  for (const marker of markers) {
    const previous = unique[unique.length - 1];
    if (previous && marker.time <= previous.time) continue;
    unique.push(marker);
  }
  if (unique.length === 0) {
    issues.push({ path, message: "must contain at least one valid marker" });
  }
  return unique;
};

const readTimeSignatureMarkers = (
  clipInfo: SrtbRecord,
  issues: SrtbReadIssue[],
): TimelineTimeSignatureMarker[] => {
  const rawMarkers = clipInfo.timeSignatureMarkers;
  const path = "srtb.ClipInfo_0.timeSignatureMarkers";
  if (!Array.isArray(rawMarkers) || rawMarkers.length === 0) {
    issues.push({ path, message: "must contain at least one marker" });
    return [];
  }

  const markers: TimelineTimeSignatureMarker[] = [];
  for (const rawMarker of rawMarkers) {
    if (!isRecord(rawMarker)) continue;
    const rawTicks = integerOr(rawMarker.ticksPerBar, 4);
    const rawDivisor = integerOr(rawMarker.tickDivisor, 4);
    const rawType = integerOr(rawMarker.beatLengthType, 0);
    const rawDotted = integerOr(rawMarker.beatLengthDotted, 0);
    markers.push({
      startingBeat: integerOr(rawMarker.startingBeat, 0),
      ticksPerBar: rawTicks >= 1 ? rawTicks : 4,
      tickDivisor: rawDivisor >= 1 ? rawDivisor : 4,
      beatLengthType: rawType === 1 || rawType === 2 ? rawType : 0,
      beatLengthDotted: rawDotted === 1 ? 1 : 0,
    });
  }

  markers.sort((left, right) => left.startingBeat - right.startingBeat);
  const unique: TimelineTimeSignatureMarker[] = [];
  for (const marker of markers) {
    const previous = unique[unique.length - 1];
    if (previous && marker.startingBeat <= previous.startingBeat) continue;
    unique.push(marker);
  }
  if (unique.length === 0) {
    issues.push({ path, message: "must contain at least one valid marker" });
  }
  return unique;
};

const readCuePoints = (clipInfo: SrtbRecord): TimelineCuePoint[] => {
  const rawCues = clipInfo.cuePoints;
  if (!Array.isArray(rawCues)) return [];
  const cues: TimelineCuePoint[] = [];
  for (const rawCue of rawCues) {
    if (!isRecord(rawCue)) continue;
    cues.push({
      name: stringOr(rawCue.name),
      time: numberOr(rawCue.time),
    });
  }
  return cues;
};

const readLyrics = (clipInfo: SrtbRecord): TimelineLyrics => {
  const rawLyrics = isRecord(clipInfo.lyrics) ? clipInfo.lyrics : {};
  const rawEvents = rawLyrics.events;
  return {
    events: Array.isArray(rawEvents) ? rawEvents.map((event: unknown) => event as JsonValue) : [],
    fullLyricsString: stringOr(rawLyrics.fullLyricsString),
  };
};

const readTiming = (
  clipInfo: SrtbRecord,
  issues: SrtbReadIssue[],
): { timing: TimelineTiming; audioOffset: number } => {
  const bpmMarkers = readBpmMarkers(clipInfo, issues);
  const firstMarker = bpmMarkers[0];
  const timeSignatureMarkers = readTimeSignatureMarkers(clipInfo, issues);
  const cuePoints = readCuePoints(clipInfo);
  const lyrics = readLyrics(clipInfo);

  return {
    audioOffset: firstMarker?.time ?? 0,
    timing: {
      bpmMarkers,
      timeSignatureMarkers,
      cuePoints,
      lyrics,
    },
  };
};

const readDifficulty = (
  slot: number,
  reference: unknown,
  trackData: SrtbRecord,
  offsetSeconds: number,
  issues: SrtbReadIssue[],
): TimelineDifficulty => {
  const rawType = integerOr(trackData.difficultyType, slot + 2);
  const type = rawType >= 0 ? rawType : slot + 2;
  const rawFormat = trackData.noteSerializationFormat;

  let format: 0 | 2;
  let rawNotes: unknown;
  if (rawFormat === undefined || rawFormat === 0) {
    format = 0;
    rawNotes = trackData.notes;
  } else if (rawFormat === 2) {
    format = 2;
    rawNotes = trackData.binaryNotes;
  } else {
    issues.push({
      path: `srtb.TrackData_${slot}.noteSerializationFormat`,
      message: "unsupported noteSerializationFormat",
    });
    format = 0;
    rawNotes = [];
  }

  const notes: TimelineNote[] = convertSrtbNotes(format, rawNotes, offsetSeconds);
  const active = isRecord(reference) && reference._active === true;
  const rating = Math.max(0, integerOr(trackData.difficultyRating, 0));

  return {
    slot,
    type,
    label: DIFFICULTY_LABELS[type] ?? `Difficulty ${type}`,
    rating,
    active,
    clipData: readClipData(trackData.clipData, `srtb.TrackData_${slot}.clipData`, issues),
    notes,
  };
};

const readDifficulties = (
  trackInfo: SrtbRecord,
  trackDatas: ReadonlyMap<number, SrtbRecord>,
  offsetSeconds: number,
  issues: SrtbReadIssue[],
): TimelineDifficulty[] => {
  const references = trackInfo.difficulties;
  if (!Array.isArray(references)) {
    issues.push({
      path: "srtb.TrackInfo.difficulties",
      message: "must be an array",
    });
    return [];
  }
  if (references.length !== 5 && references.length !== 6) {
    issues.push({
      path: "srtb.TrackInfo.difficulties",
      message: "must contain 5 or 6 difficulty slots",
    });
  }

  const difficulties: TimelineDifficulty[] = [];
  const limit = Math.min(references.length, 6);
  for (let slot = 0; slot < limit; slot += 1) {
    const trackData = trackDatas.get(slot);
    if (!trackData) {
      issues.push({
        path: `srtb.TrackData_${slot}`,
        message: `missing TrackData for difficulty slot ${slot}`,
      });
      continue;
    }
    difficulties.push(readDifficulty(slot, references[slot], trackData, offsetSeconds, issues));
  }

  if (difficulties.length > 0 && !difficulties.some((difficulty) => difficulty.active)) {
    issues.push({
      path: "srtb.TrackInfo.difficulties",
      message: "must include at least one active difficulty",
    });
  }

  return difficulties;
};

export const readSrtb = (input: SrtbInput): Timeline => {
  const container = decodeSrtbContainer(parseSrtbInput(input));
  const issues: SrtbReadIssue[] = [];

  const metadata = readMetadata(container.trackInfo);
  const albumArt = readAssetReference(
    container.trackInfo.albumArtReference,
    "srtb.TrackInfo.albumArtReference",
    issues,
    false,
  );
  const audioReference = readAssetReference(
    container.clipInfo.clipAssetReference,
    "srtb.ClipInfo_0.clipAssetReference",
    issues,
    true,
  );
  const { timing, audioOffset } = readTiming(container.clipInfo, issues);
  const difficulties = readDifficulties(
    container.trackInfo,
    container.trackDatas,
    audioOffset,
    issues,
  );

  if (issues.length > 0) {
    throw new SrtbReadError(issues);
  }

  const timeline: Timeline = {
    version: TIMELINE_SCHEMA_VERSION,
    timeBase: {
      unit: "seconds",
      origin: "audio-clip",
      audioOffsetSeconds: audioOffset,
    },
    metadata,
    assets: {
      albumArt,
      audio: {
        reference: audioReference,
        decibelOffset: numberOr(container.clipInfo.decibelOffset),
      },
    },
    timing,
    difficulties,
  };

  const result = validateTimeline(timeline);
  if (!result.ok) {
    throw new SrtbReadError(
      result.issues.map((issue) => ({ path: issue.path, message: issue.message })),
    );
  }
  return result.timeline;
};
