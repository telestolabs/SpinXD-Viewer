import type {
  Timeline,
  TimelineAssetReference,
  TimelineClipData,
  TimelineClipTransitionMode,
  TimelineDifficulty,
  TimelineExtensions,
  TimelineHoldCurve,
  TimelineNote,
  TimelineNoteKind,
} from "../timeline/types.js";
import { TimelineValidationError, validateTimeline } from "../timeline/validators.js";

const SRTB_TICKS_PER_SECOND = 100_000;

const NOTE_TYPES: Record<TimelineNoteKind, number> = {
  match: 0,
  beat: 1,
  spinRight: 2,
  spinLeft: 3,
  holdStart: 4,
  holdPoint: 5,
  holdEnd: 5,
  spinEnd: 5,
  tap: 8,
  beatRelease: 11,
  scratch: 12,
};

const CURVE_CODES: Record<TimelineHoldCurve, number> = {
  default: 0,
  cosine: 1,
  "curve-out": 2,
  "curve-in": 3,
  linear: 4,
  angular: 5,
};

const withExtensions = (
  target: Record<string, unknown>,
  extensions: TimelineExtensions | undefined,
): Record<string, unknown> => {
  if (!extensions) return target;
  for (const [key, value] of Object.entries(extensions)) {
    if (!Object.prototype.hasOwnProperty.call(target, key)) {
      target[key] = value;
    }
  }
  return target;
};

const assetReferenceToSrtb = (reference: TimelineAssetReference): Record<string, unknown> =>
  withExtensions(
    {
      bundle: reference.bundle,
      assetName: reference.assetName,
      m_guid: reference.guid,
    },
    reference.extensions,
  );

const colorIndexForNote = (note: TimelineNote): number => {
  if (!note.visible) {
    return note.color === "blue" ? 2 : 3;
  }
  return note.color === "blue" ? 0 : 1;
};

const sizeForNote = (note: TimelineNote): number => {
  switch (note.kind) {
    case "holdStart":
    case "holdPoint":
      return CURVE_CODES[note.curve];
    case "holdEnd":
      return note.release ? 2 : 0;
    case "beatRelease":
      return note.release ? 1 : 2;
    case "spinEnd":
      return 0;
    default:
      return 0;
  }
};

const noteToSrtb = (note: TimelineNote, offsetSeconds: number): Record<string, unknown> =>
  withExtensions(
    {
      tk: Math.round((note.time - offsetSeconds) * SRTB_TICKS_PER_SECOND),
      tp: NOTE_TYPES[note.kind],
      c: colorIndexForNote(note),
      p: note.column,
      s: sizeForNote(note),
    },
    note.extensions,
  );

const transitionCode = (mode: TimelineClipTransitionMode): number => {
  if (mode === "fade-outside") return 1;
  if (mode === "fade-inside") return 2;
  return 0;
};

const clipDataToSrtb = (clipData: TimelineClipData): Record<string, unknown> =>
  withExtensions(
    {
      clipIndex: clipData.clipIndex,
      startBar: clipData.startBar,
      endBar: clipData.endBar,
      transitionIn: transitionCode(clipData.transitionIn.mode),
      transitionInValue: clipData.transitionIn.value,
      transitionInOffset: clipData.transitionIn.offset,
      transitionOut: transitionCode(clipData.transitionOut.mode),
      transitionOutValue: clipData.transitionOut.value,
      transitionOutOffset: clipData.transitionOut.offset,
    },
    clipData.extensions,
  );

const buildTrackInfo = (timeline: Timeline): Record<string, unknown> => {
  const { metadata, assets, difficulties } = timeline;
  const trackInfo: Record<string, unknown> = {
    trackOrder: metadata.trackOrder,
    trackId: metadata.trackId,
    albumArtReference: assetReferenceToSrtb(assets.albumArt),
    backgroundId: { backgroundId: "" },
    backgroundColoring: { id: "" },
    fallbackBackgroundId: { backgroundId: "" },
    fallbackColoringBackgroundId: { id: "" },
    endlessModeClipBarRanges: [],
    objectReplacements: [],
    artistName: metadata.artist,
    featArtists: metadata.featArtists,
    title: metadata.title,
    subtitle: metadata.subtitle,
    trackLabel: metadata.trackLabel,
    charter: metadata.charter,
    description: metadata.description,
    titleOffsetY: metadata.titleOffsetY,
    spotifyLink: metadata.spotifyLink,
    ...(metadata.appleMusicLink.length > 0 ? { appleMusicLink: metadata.appleMusicLink } : {}),
    difficulties: difficulties.map((difficulty, index) => ({
      bundle: "CUSTOM",
      assetName: `TrackData_${index}`,
      m_guid: "",
      _active: difficulty.active,
    })),
    trackType: metadata.trackType,
    editorFunction: metadata.editorFunction,
    allowCustomLeaderboardCreation: metadata.allowCustomLeaderboardCreation,
  };
  return withExtensions(trackInfo, metadata.extensions);
};

const buildTrackData = (
  difficulty: TimelineDifficulty,
  offsetSeconds: number,
): Record<string, unknown> => {
  const trackData: Record<string, unknown> = {
    revisionVersion: 0,
    compatibilityVersion: 0,
    noteSerializationFormat: 2,
    difficultyRating: difficulty.rating,
    previewLoopBars: { min: 4, max: 12 },
    goBeatOffsetFromFirstNote: -4.0,
    difficultyType: difficulty.type,
    isTutorial: false,
    tutorialTitleTranslation: { key: "" },
    clipInfoAssetReferences: [{ bundle: "CUSTOM", assetName: "ClipInfo_0", m_guid: "" }],
    backgroundId: { backgroundId: "" },
    background: { bundle: "", assetName: "", m_guid: "" },
    groundSettingsToUse: { bundle: "", assetName: "", m_guid: "" },
    groundSettingsOverTime: { bundle: "", assetName: "", m_guid: "" },
    splinePath: { rid: -2 },
    splinePathData: { instanceID: 0 },
    clipData: difficulty.clipData.map(clipDataToSrtb),
    notesCompressed: "",
    notes: [],
    binaryNotes: difficulty.notes.map((note) => noteToSrtb(note, offsetSeconds)),
    lastEditedOnDate: "",
    references: {
      version: 2,
      RefIds: [{ rid: -2, type: { class: "", ns: "", asm: "" }, data: {} }],
    },
  };
  return withExtensions(trackData, difficulty.extensions);
};

const buildClipInfo = (timeline: Timeline): Record<string, unknown> => {
  const { assets, timing } = timeline;
  const clipInfo: Record<string, unknown> = {
    decibelOffset: assets.audio.decibelOffset,
    timeSignatureMarkers: timing.timeSignatureMarkers.map((marker) =>
      withExtensions(
        {
          startingBeat: marker.startingBeat,
          ticksPerBar: marker.ticksPerBar,
          tickDivisor: marker.tickDivisor,
          beatLengthType: marker.beatLengthType,
          beatLengthDotted: marker.beatLengthDotted,
        },
        marker.extensions,
      ),
    ),
    bpmMarkers: timing.bpmMarkers.map((marker) =>
      withExtensions(
        {
          beatLength: marker.beatLength,
          clipTime: marker.time,
          type: marker.type,
        },
        marker.extensions,
      ),
    ),
    cuePoints: timing.cuePoints.map((cue) =>
      withExtensions({ name: cue.name, time: cue.time }, cue.extensions),
    ),
    clipAssetReference: assetReferenceToSrtb(assets.audio.reference),
    lyrics: withExtensions(
      {
        events: timing.lyrics.events,
        fullLyricsString: timing.lyrics.fullLyricsString,
      },
      timing.lyrics.extensions,
    ),
  };
  return withExtensions(clipInfo, timing.extensions);
};

export const writeSrtb = (timeline: Timeline): string => {
  const result = validateTimeline(timeline);
  if (!result.ok) {
    throw new TimelineValidationError(result.issues);
  }

  const valid = result.timeline;
  const trackInfo = buildTrackInfo(valid);
  const trackDatas = valid.difficulties.map((difficulty) =>
    buildTrackData(difficulty, valid.timeBase.audioOffsetSeconds),
  );
  const clipInfo = buildClipInfo(valid);

  const unityValues = [
    { key: "TrackInfo", jsonKey: "SO_TrackInfo_TrackInfo", fullType: "TrackInfo" },
    ...trackDatas.map((_, index) => ({
      key: `TrackData_${index}`,
      jsonKey: `SO_TrackData_TrackData_${index}`,
      fullType: "TrackData",
    })),
    { key: "ClipInfo_0", jsonKey: "SO_ClipInfo_ClipInfo_0", fullType: "ClipInfo" },
  ];

  const largeStringValues = [
    { key: "SO_TrackInfo_TrackInfo", val: JSON.stringify(trackInfo) },
    ...trackDatas.map((trackData, index) => ({
      key: `SO_TrackData_TrackData_${index}`,
      val: JSON.stringify(trackData),
    })),
    { key: "SO_ClipInfo_ClipInfo_0", val: JSON.stringify(clipInfo) },
  ];

  return JSON.stringify({
    unityObjectValuesContainer: { values: unityValues },
    largeStringValuesContainer: { values: largeStringValues },
    clipInfoCount: 1,
  });
};
