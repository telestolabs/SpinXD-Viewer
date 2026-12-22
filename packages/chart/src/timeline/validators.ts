import type {
  Timeline,
  TimelineClipTransitionMode,
  TimelineHoldCurve,
  TimelineNoteColor,
  TimelineNoteEnd,
  TimelineNoteKind,
} from "./types.js";
import { TIMELINE_SCHEMA_VERSION } from "./types.js";

export interface TimelineValidationIssue {
  path: string;
  message: string;
}

export type TimelineValidationResult =
  { ok: true; timeline: Timeline } | { ok: false; issues: TimelineValidationIssue[] };

export class TimelineValidationError extends Error {
  readonly issues: readonly TimelineValidationIssue[];

  constructor(issues: readonly TimelineValidationIssue[]) {
    super(
      `Invalid timeline:\n${issues.map((issue) => `- ${issue.path}: ${issue.message}`).join("\n")}`,
    );
    this.name = "TimelineValidationError";
    this.issues = issues;
  }
}

const ROOT = "timeline";

const NOTE_COLORS: readonly TimelineNoteColor[] = ["blue", "red"];
const HOLD_CURVES: readonly TimelineHoldCurve[] = [
  "default",
  "cosine",
  "curve-out",
  "curve-in",
  "linear",
  "angular",
];
const NOTE_ENDS: readonly TimelineNoteEnd[] = ["explicit", "implicit", "default"];
const NOTE_KINDS: readonly TimelineNoteKind[] = [
  "match",
  "beat",
  "spinRight",
  "spinLeft",
  "holdStart",
  "holdPoint",
  "holdEnd",
  "spinEnd",
  "tap",
  "beatRelease",
  "scratch",
];
const CLIP_TRANSITION_MODES: readonly TimelineClipTransitionMode[] = [
  "none",
  "fade-outside",
  "fade-inside",
];

const BASE_NOTE_KEYS = ["kind", "time", "column", "color", "visible"] as const;

const NOTE_ALLOWED_KEYS: Record<TimelineNoteKind, readonly string[]> = {
  match: BASE_NOTE_KEYS,
  tap: BASE_NOTE_KEYS,
  beat: [...BASE_NOTE_KEYS, "pairId", "duration"],
  spinRight: [...BASE_NOTE_KEYS, "duration", "end", "pairId"],
  spinLeft: [...BASE_NOTE_KEYS, "duration", "end", "pairId"],
  scratch: [...BASE_NOTE_KEYS, "duration", "end", "pairId"],
  holdStart: [...BASE_NOTE_KEYS, "curve", "duration", "pairId"],
  holdPoint: [...BASE_NOTE_KEYS, "curve", "pairId"],
  holdEnd: [...BASE_NOTE_KEYS, "release", "pairId"],
  spinEnd: [...BASE_NOTE_KEYS, "pairId"],
  beatRelease: [...BASE_NOTE_KEYS, "release", "pairId"],
};

interface NumberOptions {
  integer?: boolean;
  min?: number;
  exclusiveMin?: number;
}

interface NoteRecord {
  index: number;
  path: string;
  kind: TimelineNoteKind;
  time: number | undefined;
  pairId: string | undefined;
  duration: number | undefined;
}

type PairStartKind = "hold" | "spin" | "beat";

interface PairState {
  start?: NoteRecord;
  startKind?: PairStartKind;
  end?: NoteRecord;
}

const isPlainRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" &&
  value !== null &&
  !Array.isArray(value) &&
  Object.prototype.toString.call(value) === "[object Object]";

const hasOwn = (value: Record<string, unknown>, key: string): boolean =>
  Object.prototype.hasOwnProperty.call(value, key);

class Validator {
  readonly issues: TimelineValidationIssue[] = [];

  add(path: string, message: string): void {
    this.issues.push({ path, message });
  }
}

const checkAllowedKeys = (
  value: Record<string, unknown>,
  allowed: readonly string[],
  path: string,
  ctx: Validator,
): void => {
  const allowedSet = new Set(allowed);
  for (const key of Object.keys(value)) {
    if (!allowedSet.has(key)) {
      ctx.add(`${path}.${key}`, "unknown property");
    }
  }
};

const validateJsonValue = (
  value: unknown,
  path: string,
  ctx: Validator,
  ancestors: Set<object>,
): void => {
  if (value === null || typeof value === "string" || typeof value === "boolean") {
    return;
  }
  if (typeof value === "number") {
    if (!Number.isFinite(value)) {
      ctx.add(path, "must be a finite number");
    }
    return;
  }
  if (Array.isArray(value)) {
    if (ancestors.has(value)) {
      ctx.add(path, "must not contain circular references");
      return;
    }
    ancestors.add(value);
    value.forEach((item, index) => {
      validateJsonValue(item, `${path}[${index}]`, ctx, ancestors);
    });
    ancestors.delete(value);
    return;
  }
  if (isPlainRecord(value)) {
    if (ancestors.has(value)) {
      ctx.add(path, "must not contain circular references");
      return;
    }
    ancestors.add(value);
    for (const [key, item] of Object.entries(value)) {
      validateJsonValue(item, `${path}.${key}`, ctx, ancestors);
    }
    ancestors.delete(value);
    return;
  }
  ctx.add(path, "must be a JSON value");
};

const validateExtensions = (value: Record<string, unknown>, path: string, ctx: Validator): void => {
  if (!hasOwn(value, "extensions")) return;
  const extensions = value.extensions;
  if (!isPlainRecord(extensions)) {
    ctx.add(`${path}.extensions`, "must be an object");
    return;
  }
  validateJsonValue(extensions, `${path}.extensions`, ctx, new Set<object>());
};

const checkObject = (
  value: Record<string, unknown>,
  allowed: readonly string[],
  path: string,
  ctx: Validator,
  allowExtensions = true,
): void => {
  checkAllowedKeys(value, allowExtensions ? [...allowed, "extensions"] : allowed, path, ctx);
  if (allowExtensions) {
    validateExtensions(value, path, ctx);
  }
};

const requireObjectField = (
  value: Record<string, unknown>,
  key: string,
  path: string,
  ctx: Validator,
): Record<string, unknown> | undefined => {
  const fieldPath = `${path}.${key}`;
  if (!hasOwn(value, key)) {
    ctx.add(fieldPath, "is required");
    return undefined;
  }
  const field = value[key];
  if (!isPlainRecord(field)) {
    ctx.add(fieldPath, "must be an object");
    return undefined;
  }
  return field;
};

const requireArrayField = (
  value: Record<string, unknown>,
  key: string,
  path: string,
  ctx: Validator,
): unknown[] | undefined => {
  const fieldPath = `${path}.${key}`;
  if (!hasOwn(value, key)) {
    ctx.add(fieldPath, "is required");
    return undefined;
  }
  const field = value[key];
  if (!Array.isArray(field)) {
    ctx.add(fieldPath, "must be an array");
    return undefined;
  }
  return field as unknown[];
};

const requireString = (
  value: Record<string, unknown>,
  key: string,
  path: string,
  ctx: Validator,
  nonEmpty = false,
): string | undefined => {
  const fieldPath = `${path}.${key}`;
  if (!hasOwn(value, key)) {
    ctx.add(fieldPath, "is required");
    return undefined;
  }
  const field = value[key];
  if (typeof field !== "string") {
    ctx.add(fieldPath, "must be a string");
    return undefined;
  }
  if (nonEmpty && field.length === 0) {
    ctx.add(fieldPath, "must not be empty");
    return undefined;
  }
  return field;
};

const requireStringLiteral = <T extends string>(
  value: Record<string, unknown>,
  key: string,
  path: string,
  ctx: Validator,
  expected: T,
): T | undefined => {
  const fieldPath = `${path}.${key}`;
  if (!hasOwn(value, key)) {
    ctx.add(fieldPath, "is required");
    return undefined;
  }
  if (value[key] !== expected) {
    ctx.add(fieldPath, `must be "${expected}"`);
    return undefined;
  }
  return expected;
};

const requireBoolean = (
  value: Record<string, unknown>,
  key: string,
  path: string,
  ctx: Validator,
): boolean | undefined => {
  const fieldPath = `${path}.${key}`;
  if (!hasOwn(value, key)) {
    ctx.add(fieldPath, "is required");
    return undefined;
  }
  const field = value[key];
  if (typeof field !== "boolean") {
    ctx.add(fieldPath, "must be a boolean");
    return undefined;
  }
  return field;
};

const validateNumberValue = (
  field: unknown,
  fieldPath: string,
  ctx: Validator,
  options: NumberOptions,
): number | undefined => {
  if (typeof field !== "number" || !Number.isFinite(field)) {
    ctx.add(fieldPath, options.integer ? "must be a finite integer" : "must be a finite number");
    return undefined;
  }
  if (options.integer && !Number.isInteger(field)) {
    ctx.add(fieldPath, "must be an integer");
    return undefined;
  }
  if (options.exclusiveMin !== undefined && field <= options.exclusiveMin) {
    ctx.add(fieldPath, `must be greater than ${options.exclusiveMin}`);
    return undefined;
  }
  if (options.min !== undefined && field < options.min) {
    ctx.add(fieldPath, `must be at least ${options.min}`);
    return undefined;
  }
  return field;
};

const requireNumber = (
  value: Record<string, unknown>,
  key: string,
  path: string,
  ctx: Validator,
  options: NumberOptions = {},
): number | undefined => {
  const fieldPath = `${path}.${key}`;
  if (!hasOwn(value, key)) {
    ctx.add(fieldPath, "is required");
    return undefined;
  }
  return validateNumberValue(value[key], fieldPath, ctx, options);
};

const optionalNumber = (
  value: Record<string, unknown>,
  key: string,
  path: string,
  ctx: Validator,
  options: NumberOptions = {},
): number | undefined => {
  if (!hasOwn(value, key)) return undefined;
  return validateNumberValue(value[key], `${path}.${key}`, ctx, options);
};

const requireEnum = <T extends string | number>(
  value: Record<string, unknown>,
  key: string,
  path: string,
  ctx: Validator,
  allowed: readonly T[],
): T | undefined => {
  const fieldPath = `${path}.${key}`;
  if (!hasOwn(value, key)) {
    ctx.add(fieldPath, "is required");
    return undefined;
  }
  const field = value[key];
  if (typeof field !== "string" && typeof field !== "number") {
    ctx.add(fieldPath, `must be one of: ${allowed.join(", ")}`);
    return undefined;
  }
  if (!(allowed as readonly (string | number)[]).includes(field)) {
    ctx.add(fieldPath, `must be one of: ${allowed.join(", ")}`);
    return undefined;
  }
  return field as T;
};

const readPairId = (
  value: Record<string, unknown>,
  path: string,
  ctx: Validator,
): string | undefined => {
  if (!hasOwn(value, "pairId")) return undefined;
  const field = value.pairId;
  if (typeof field !== "string" || field.length === 0) {
    ctx.add(`${path}.pairId`, "must be a non-empty string");
    return undefined;
  }
  return field;
};

const validateAssetReference = (
  value: Record<string, unknown>,
  path: string,
  ctx: Validator,
  requireAssetName: boolean,
): void => {
  checkObject(value, ["bundle", "assetName", "guid"], path, ctx);
  requireString(value, "bundle", path, ctx);
  requireString(value, "assetName", path, ctx, requireAssetName);
  requireString(value, "guid", path, ctx);
};

const validateMetadata = (value: Record<string, unknown>, path: string, ctx: Validator): void => {
  checkObject(
    value,
    [
      "title",
      "subtitle",
      "artist",
      "featArtists",
      "charter",
      "description",
      "trackLabel",
      "spotifyLink",
      "appleMusicLink",
      "titleOffsetY",
      "trackOrder",
      "trackId",
      "trackType",
      "editorFunction",
      "allowCustomLeaderboardCreation",
    ],
    path,
    ctx,
  );
  requireString(value, "title", path, ctx);
  requireString(value, "subtitle", path, ctx);
  requireString(value, "artist", path, ctx);
  requireString(value, "featArtists", path, ctx);
  requireString(value, "charter", path, ctx);
  requireString(value, "description", path, ctx);
  requireString(value, "trackLabel", path, ctx);
  requireString(value, "spotifyLink", path, ctx);
  requireString(value, "appleMusicLink", path, ctx);
  requireNumber(value, "titleOffsetY", path, ctx);
  requireNumber(value, "trackOrder", path, ctx, { integer: true });
  requireNumber(value, "trackId", path, ctx, { integer: true });
  requireNumber(value, "trackType", path, ctx, { integer: true });
  requireString(value, "editorFunction", path, ctx);
  requireBoolean(value, "allowCustomLeaderboardCreation", path, ctx);
};

const validateAssets = (value: Record<string, unknown>, path: string, ctx: Validator): void => {
  checkObject(value, ["albumArt", "audio"], path, ctx);
  const albumArt = requireObjectField(value, "albumArt", path, ctx);
  if (albumArt) {
    validateAssetReference(albumArt, `${path}.albumArt`, ctx, false);
  }
  const audio = requireObjectField(value, "audio", path, ctx);
  if (audio) {
    checkObject(audio, ["reference", "decibelOffset"], `${path}.audio`, ctx);
    const reference = requireObjectField(audio, "reference", `${path}.audio`, ctx);
    if (reference) {
      validateAssetReference(reference, `${path}.audio.reference`, ctx, true);
    }
    requireNumber(audio, "decibelOffset", `${path}.audio`, ctx);
  }
};

const validateBpmMarkers = (
  value: unknown[],
  path: string,
  ctx: Validator,
  audioOffset: number | undefined,
): void => {
  if (value.length === 0) {
    ctx.add(path, "must contain at least one marker");
    return;
  }
  let previousTime: number | undefined;
  value.forEach((item, index) => {
    const markerPath = `${path}[${index}]`;
    if (!isPlainRecord(item)) {
      ctx.add(markerPath, "must be an object");
      return;
    }
    checkObject(item, ["time", "beatLength", "type"], markerPath, ctx);
    const time = requireNumber(item, "time", markerPath, ctx);
    requireNumber(item, "beatLength", markerPath, ctx, { exclusiveMin: 0 });
    requireEnum(item, "type", markerPath, ctx, [0, 1] as const);
    if (time !== undefined) {
      if (index === 0 && audioOffset !== undefined && Math.abs(time - audioOffset) > 1e-9) {
        ctx.add(`${markerPath}.time`, "must equal timeBase.audioOffsetSeconds");
      }
      if (previousTime !== undefined && time <= previousTime) {
        ctx.add(`${markerPath}.time`, "must be greater than the previous marker time");
      }
      previousTime = time;
    }
  });
};

const validateTimeSignatureMarkers = (value: unknown[], path: string, ctx: Validator): void => {
  if (value.length === 0) {
    ctx.add(path, "must contain at least one marker");
    return;
  }
  let previousBeat: number | undefined;
  value.forEach((item, index) => {
    const markerPath = `${path}[${index}]`;
    if (!isPlainRecord(item)) {
      ctx.add(markerPath, "must be an object");
      return;
    }
    checkObject(
      item,
      ["startingBeat", "ticksPerBar", "tickDivisor", "beatLengthType", "beatLengthDotted"],
      markerPath,
      ctx,
    );
    const startingBeat = requireNumber(item, "startingBeat", markerPath, ctx, { integer: true });
    requireNumber(item, "ticksPerBar", markerPath, ctx, { integer: true, min: 1 });
    requireNumber(item, "tickDivisor", markerPath, ctx, { integer: true, min: 1 });
    requireEnum(item, "beatLengthType", markerPath, ctx, [0, 1, 2] as const);
    requireEnum(item, "beatLengthDotted", markerPath, ctx, [0, 1] as const);
    if (startingBeat !== undefined) {
      if (previousBeat !== undefined && startingBeat <= previousBeat) {
        ctx.add(`${markerPath}.startingBeat`, "must be greater than the previous marker beat");
      }
      previousBeat = startingBeat;
    }
  });
};

const validateCuePoints = (value: unknown[], path: string, ctx: Validator): void => {
  value.forEach((item, index) => {
    const cuePath = `${path}[${index}]`;
    if (!isPlainRecord(item)) {
      ctx.add(cuePath, "must be an object");
      return;
    }
    checkObject(item, ["name", "time"], cuePath, ctx);
    requireString(item, "name", cuePath, ctx);
    requireNumber(item, "time", cuePath, ctx);
  });
};

const validateLyrics = (value: Record<string, unknown>, path: string, ctx: Validator): void => {
  checkObject(value, ["events", "fullLyricsString"], path, ctx);
  const events = requireArrayField(value, "events", path, ctx);
  if (events) {
    const ancestors = new Set<object>();
    events.forEach((event, index) => {
      validateJsonValue(event, `${path}.events[${index}]`, ctx, ancestors);
    });
  }
  requireString(value, "fullLyricsString", path, ctx);
};

const validateTiming = (
  value: Record<string, unknown>,
  path: string,
  ctx: Validator,
  audioOffset: number | undefined,
): void => {
  checkObject(value, ["bpmMarkers", "timeSignatureMarkers", "cuePoints", "lyrics"], path, ctx);
  const bpmMarkers = requireArrayField(value, "bpmMarkers", path, ctx);
  if (bpmMarkers) {
    validateBpmMarkers(bpmMarkers, `${path}.bpmMarkers`, ctx, audioOffset);
  }
  const timeSignatureMarkers = requireArrayField(value, "timeSignatureMarkers", path, ctx);
  if (timeSignatureMarkers) {
    validateTimeSignatureMarkers(timeSignatureMarkers, `${path}.timeSignatureMarkers`, ctx);
  }
  const cuePoints = requireArrayField(value, "cuePoints", path, ctx);
  if (cuePoints) {
    validateCuePoints(cuePoints, `${path}.cuePoints`, ctx);
  }
  const lyrics = requireObjectField(value, "lyrics", path, ctx);
  if (lyrics) {
    validateLyrics(lyrics, `${path}.lyrics`, ctx);
  }
};

const validateClipTransition = (
  value: Record<string, unknown>,
  path: string,
  ctx: Validator,
): void => {
  checkObject(value, ["mode", "value", "offset"], path, ctx);
  requireEnum(value, "mode", path, ctx, CLIP_TRANSITION_MODES);
  requireNumber(value, "value", path, ctx, { min: 0 });
  requireNumber(value, "offset", path, ctx, { min: 0 });
};

const validateClipData = (value: Record<string, unknown>, path: string, ctx: Validator): void => {
  checkObject(
    value,
    ["clipIndex", "startBar", "endBar", "transitionIn", "transitionOut"],
    path,
    ctx,
  );
  const clipIndex = requireNumber(value, "clipIndex", path, ctx, { integer: true, min: 0 });
  if (clipIndex !== undefined && clipIndex !== 0) {
    ctx.add(`${path}.clipIndex`, "timeline v1 supports clipIndex 0 only");
  }
  const startBar = requireNumber(value, "startBar", path, ctx, { integer: true });
  const endBar = requireNumber(value, "endBar", path, ctx, { integer: true });
  if (startBar !== undefined && endBar !== undefined && endBar < startBar) {
    ctx.add(`${path}.endBar`, "must be greater than or equal to startBar");
  }
  const transitionIn = requireObjectField(value, "transitionIn", path, ctx);
  if (transitionIn) {
    validateClipTransition(transitionIn, `${path}.transitionIn`, ctx);
  }
  const transitionOut = requireObjectField(value, "transitionOut", path, ctx);
  if (transitionOut) {
    validateClipTransition(transitionOut, `${path}.transitionOut`, ctx);
  }
};

const validateNoteFields = (
  value: Record<string, unknown>,
  path: string,
  ctx: Validator,
  index: number,
  kind: TimelineNoteKind,
  previousTime: number | undefined,
): NoteRecord => {
  checkObject(value, NOTE_ALLOWED_KEYS[kind], path, ctx);
  const time = requireNumber(value, "time", path, ctx);
  if (time !== undefined && previousTime !== undefined && time < previousTime) {
    ctx.add(`${path}.time`, "must be greater than or equal to the previous note time");
  }
  requireNumber(value, "column", path, ctx, { integer: true });
  requireEnum(value, "color", path, ctx, NOTE_COLORS);
  requireBoolean(value, "visible", path, ctx);

  const record: NoteRecord = {
    index,
    path,
    kind,
    time,
    pairId: undefined,
    duration: undefined,
  };

  switch (kind) {
    case "match":
    case "tap":
      break;
    case "beat": {
      const pairId = readPairId(value, path, ctx);
      const duration = optionalNumber(value, "duration", path, ctx, { min: 0 });
      const hasDuration = hasOwn(value, "duration");
      if (pairId !== undefined && !hasDuration) {
        ctx.add(`${path}.duration`, "is required when pairId is set");
      }
      if (hasDuration && pairId === undefined) {
        ctx.add(`${path}.pairId`, "is required when duration is set");
      }
      record.pairId = pairId;
      record.duration = duration;
      break;
    }
    case "spinRight":
    case "spinLeft":
    case "scratch": {
      const duration = requireNumber(value, "duration", path, ctx, { min: 0 });
      const end = requireEnum(value, "end", path, ctx, NOTE_ENDS);
      const pairId = readPairId(value, path, ctx);
      if (end === "explicit" && pairId === undefined) {
        ctx.add(`${path}.pairId`, 'is required when end is "explicit"');
      }
      if (end !== undefined && end !== "explicit" && pairId !== undefined) {
        ctx.add(`${path}.pairId`, 'must be omitted unless end is "explicit"');
      }
      record.pairId = pairId;
      record.duration = duration;
      break;
    }
    case "holdStart": {
      requireEnum(value, "curve", path, ctx, HOLD_CURVES);
      const duration = requireNumber(value, "duration", path, ctx, { min: 0 });
      const pairId = readPairId(value, path, ctx);
      if (pairId === undefined && duration !== undefined && duration > 0) {
        ctx.add(`${path}.pairId`, "is required when duration is greater than 0");
      }
      record.pairId = pairId;
      record.duration = duration;
      break;
    }
    case "holdPoint": {
      requireEnum(value, "curve", path, ctx, HOLD_CURVES);
      record.pairId = readPairId(value, path, ctx);
      break;
    }
    case "holdEnd": {
      requireBoolean(value, "release", path, ctx);
      record.pairId = readPairId(value, path, ctx);
      break;
    }
    case "spinEnd": {
      record.pairId = readPairId(value, path, ctx);
      break;
    }
    case "beatRelease": {
      requireBoolean(value, "release", path, ctx);
      record.pairId = readPairId(value, path, ctx);
      break;
    }
  }

  return record;
};

const validateNotePairs = (records: readonly NoteRecord[], ctx: Validator): void => {
  const pairs = new Map<string, PairState>();

  const getPair = (pairId: string): PairState => {
    let state = pairs.get(pairId);
    if (!state) {
      state = {};
      pairs.set(pairId, state);
    }
    return state;
  };

  const registerStart = (record: NoteRecord, startKind: PairStartKind): void => {
    if (record.pairId === undefined) return;
    const state = getPair(record.pairId);
    if (state.start) {
      ctx.add(
        `${record.path}.pairId`,
        `pairId "${record.pairId}" is already used by ${state.start.path}`,
      );
      return;
    }
    state.start = record;
    state.startKind = startKind;
  };

  for (const record of records) {
    if (record.kind === "holdStart") {
      registerStart(record, "hold");
    } else if (record.kind === "beat") {
      registerStart(record, "beat");
    } else if (
      (record.kind === "spinRight" || record.kind === "spinLeft" || record.kind === "scratch") &&
      record.pairId !== undefined
    ) {
      registerStart(record, "spin");
    }
  }

  for (const record of records) {
    switch (record.kind) {
      case "holdPoint":
      case "holdEnd":
      case "spinEnd":
      case "beatRelease": {
        if (record.pairId === undefined) break;
        const state = pairs.get(record.pairId);
        const expectedStart: PairStartKind =
          record.kind === "holdPoint" || record.kind === "holdEnd"
            ? "hold"
            : record.kind === "spinEnd"
              ? "spin"
              : "beat";
        if (!state?.start) {
          ctx.add(
            `${record.path}.pairId`,
            `no start note with pairId "${record.pairId}" precedes it`,
          );
          break;
        }
        if (state.startKind !== expectedStart) {
          ctx.add(
            `${record.path}.pairId`,
            `pairId "${record.pairId}" belongs to a ${state.startKind} start, not ${expectedStart}`,
          );
          break;
        }
        if (
          state.start.time !== undefined &&
          record.time !== undefined &&
          record.time < state.start.time
        ) {
          ctx.add(`${record.path}.time`, "must not be before the paired start note");
        }
        if (record.kind === "holdPoint") {
          if (state.end) {
            ctx.add(`${record.path}.time`, "holdPoint must appear before its holdEnd");
          }
          break;
        }
        if (state.end) {
          ctx.add(
            `${record.path}.pairId`,
            `pairId "${record.pairId}" already has a matching end at ${state.end.path}`,
          );
          break;
        }
        state.end = record;
        break;
      }
      default:
        break;
    }
  }

  for (const [pairId, state] of pairs) {
    const start = state.start;
    if (!start) continue;
    const end = state.end;
    if (!end) {
      const expectedEnd =
        state.startKind === "hold"
          ? "holdEnd"
          : state.startKind === "spin"
            ? "spinEnd"
            : "beatRelease";
      ctx.add(`${start.path}.pairId`, `pairId "${pairId}" has no matching ${expectedEnd}`);
      continue;
    }
    if (start.time !== undefined && end.time !== undefined) {
      const expectedDuration = end.time - start.time;
      if (start.duration === undefined || Math.abs(start.duration - expectedDuration) > 1e-6) {
        ctx.add(`${start.path}.duration`, "must equal the paired end time minus the start time");
      }
    }
  }
};

const validateNotes = (value: unknown[], path: string, ctx: Validator): void => {
  const records: NoteRecord[] = [];
  let previousTime: number | undefined;

  value.forEach((item, index) => {
    const notePath = `${path}[${index}]`;
    if (!isPlainRecord(item)) {
      ctx.add(notePath, "must be an object");
      return;
    }
    if (!hasOwn(item, "kind")) {
      ctx.add(`${notePath}.kind`, "is required");
      return;
    }
    const kindValue = item.kind;
    if (typeof kindValue !== "string" || !(NOTE_KINDS as readonly string[]).includes(kindValue)) {
      ctx.add(`${notePath}.kind`, `must be one of: ${NOTE_KINDS.join(", ")}`);
      return;
    }
    const kind = kindValue as TimelineNoteKind;
    const record = validateNoteFields(item, notePath, ctx, index, kind, previousTime);
    if (record.time !== undefined) {
      previousTime = record.time;
    }
    records.push(record);
  });

  validateNotePairs(records, ctx);
};

const validateDifficulty = (
  value: Record<string, unknown>,
  path: string,
  ctx: Validator,
  expectedSlot: number,
): boolean => {
  checkObject(value, ["slot", "type", "label", "rating", "active", "clipData", "notes"], path, ctx);
  const slot = requireNumber(value, "slot", path, ctx, { integer: true, min: 0 });
  if (slot !== undefined && slot !== expectedSlot) {
    ctx.add(`${path}.slot`, `must be ${expectedSlot} to match its array position`);
  }
  requireNumber(value, "type", path, ctx, { integer: true, min: 0 });
  requireString(value, "label", path, ctx, true);
  requireNumber(value, "rating", path, ctx, { integer: true, min: 0 });
  const active = requireBoolean(value, "active", path, ctx);

  const clipData = requireArrayField(value, "clipData", path, ctx);
  if (clipData) {
    clipData.forEach((item, index) => {
      const clipPath = `${path}.clipData[${index}]`;
      if (!isPlainRecord(item)) {
        ctx.add(clipPath, "must be an object");
        return;
      }
      validateClipData(item, clipPath, ctx);
    });
  }

  const notes = requireArrayField(value, "notes", path, ctx);
  if (notes) {
    validateNotes(notes, `${path}.notes`, ctx);
  }

  return active === true;
};

const validateTimeBase = (
  value: Record<string, unknown>,
  path: string,
  ctx: Validator,
): number | undefined => {
  checkObject(value, ["unit", "origin", "audioOffsetSeconds"], path, ctx, false);
  requireStringLiteral(value, "unit", path, ctx, "seconds");
  requireStringLiteral(value, "origin", path, ctx, "audio-clip");
  return requireNumber(value, "audioOffsetSeconds", path, ctx);
};

export const validateTimeline = (value: unknown): TimelineValidationResult => {
  const ctx = new Validator();

  if (!isPlainRecord(value)) {
    ctx.add(ROOT, "must be an object");
    return { ok: false, issues: ctx.issues };
  }

  checkObject(
    value,
    ["version", "timeBase", "metadata", "assets", "timing", "difficulties"],
    ROOT,
    ctx,
  );

  if (!hasOwn(value, "version")) {
    ctx.add(`${ROOT}.version`, "is required");
  } else if (value.version !== TIMELINE_SCHEMA_VERSION) {
    if (typeof value.version === "number" && Number.isInteger(value.version)) {
      ctx.add(
        `${ROOT}.version`,
        `unsupported timeline version ${value.version}; expected ${TIMELINE_SCHEMA_VERSION}`,
      );
    } else {
      ctx.add(`${ROOT}.version`, `must be ${TIMELINE_SCHEMA_VERSION}`);
    }
  }

  const timeBase = requireObjectField(value, "timeBase", ROOT, ctx);
  const audioOffset = timeBase ? validateTimeBase(timeBase, `${ROOT}.timeBase`, ctx) : undefined;

  const metadata = requireObjectField(value, "metadata", ROOT, ctx);
  if (metadata) {
    validateMetadata(metadata, `${ROOT}.metadata`, ctx);
  }

  const assets = requireObjectField(value, "assets", ROOT, ctx);
  if (assets) {
    validateAssets(assets, `${ROOT}.assets`, ctx);
  }

  const timing = requireObjectField(value, "timing", ROOT, ctx);
  if (timing) {
    validateTiming(timing, `${ROOT}.timing`, ctx, audioOffset);
  }

  const difficulties = requireArrayField(value, "difficulties", ROOT, ctx);
  if (difficulties) {
    if (difficulties.length !== 5 && difficulties.length !== 6) {
      ctx.add(`${ROOT}.difficulties`, "must contain 5 or 6 difficulty slots");
    }
    let hasActive = false;
    difficulties.forEach((item, index) => {
      const difficultyPath = `${ROOT}.difficulties[${index}]`;
      if (!isPlainRecord(item)) {
        ctx.add(difficultyPath, "must be an object");
        return;
      }
      if (validateDifficulty(item, difficultyPath, ctx, index)) {
        hasActive = true;
      }
    });
    if (!hasActive) {
      ctx.add(`${ROOT}.difficulties`, "must include at least one active difficulty");
    }
  }

  if (ctx.issues.length > 0) {
    return { ok: false, issues: ctx.issues };
  }

  return { ok: true, timeline: value as unknown as Timeline };
};

export const isTimeline = (value: unknown): value is Timeline => validateTimeline(value).ok;

export function assertTimeline(value: unknown): asserts value is Timeline {
  const result = validateTimeline(value);
  if (!result.ok) {
    throw new TimelineValidationError(result.issues);
  }
}
