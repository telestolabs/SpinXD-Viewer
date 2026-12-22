import type {
  TimelineBeatNote,
  TimelineBeatReleaseNote,
  TimelineHoldCurve,
  TimelineHoldEndNote,
  TimelineHoldPointNote,
  TimelineHoldStartNote,
  TimelineMatchNote,
  TimelineNote,
  TimelineNoteColor,
  TimelineNoteEnd,
  TimelineNoteKind,
  TimelineScratchNote,
  TimelineSpinEndNote,
  TimelineSpinLeftNote,
  TimelineSpinRightNote,
  TimelineTapNote,
} from "../timeline/types.js";

const CURVES: readonly TimelineHoldCurve[] = [
  "default",
  "cosine",
  "curve-out",
  "curve-in",
  "linear",
  "angular",
];

const KIND_BY_TYPE = new Map<number, TimelineNoteKind>([
  [0, "match"],
  [1, "beat"],
  [2, "spinRight"],
  [3, "spinLeft"],
  [4, "holdStart"],
  [5, "holdPoint"],
  [8, "tap"],
  [11, "beatRelease"],
  [12, "scratch"],
]);

const SPIN_TYPES = new Set([2, 3, 12]);
const SPIN_ENDERS = new Set([0, 2, 3, 4, 5, 8, 12]);
const HOLD_TERMINATORS = new Set([2, 3, 4, 12]);

interface WorkingNote {
  kind: TimelineNoteKind;
  rawType: number;
  rawSize: number;
  time: number;
  column: number;
  color: TimelineNoteColor;
  visible: boolean;
  curve?: TimelineHoldCurve;
  duration?: number;
  pairId?: string;
  end?: TimelineNoteEnd;
  release?: boolean;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const finiteNumber = (value: unknown): number | undefined =>
  typeof value === "number" && Number.isFinite(value) ? value : undefined;

const integerOr = (value: unknown, fallback: number): number => {
  const number = finiteNumber(value);
  return number === undefined ? fallback : Math.trunc(number);
};

const roundSeconds = (value: number): number => {
  const rounded = Math.round(value * 1_000_000_000) / 1_000_000_000;
  return Object.is(rounded, -0) ? 0 : rounded;
};

const durationBetween = (start: number, end: number): number => roundSeconds(end - start);

const curveFromSize = (size: number): TimelineHoldCurve => CURVES[size] ?? "default";

const readRawNote = (
  entry: unknown,
  format: 0 | 2,
  offsetSeconds: number,
): WorkingNote | undefined => {
  if (!isRecord(entry)) return undefined;

  const rawTimeValue = finiteNumber(format === 2 ? entry.tk : entry.time);
  const rawType = finiteNumber(format === 2 ? entry.tp : entry.type);
  if (rawTimeValue === undefined || rawType === undefined) return undefined;
  const rawTime = format === 2 ? rawTimeValue / 100_000 : rawTimeValue;

  const type = Math.trunc(rawType);
  const kind = KIND_BY_TYPE.get(type);
  if (!kind) return undefined;

  const colorIndex = integerOr(format === 2 ? entry.c : entry.colorIndex, 0);
  const column = integerOr(format === 2 ? entry.p : entry.column, 0);
  const rawSize = integerOr(format === 2 ? entry.s : entry.m_size, 0);
  const color: TimelineNoteColor = colorIndex % 2 === 0 ? "blue" : "red";

  return {
    kind,
    rawType: type,
    rawSize,
    time: roundSeconds(rawTime + offsetSeconds),
    column,
    color,
    visible: colorIndex < 2,
  };
};

const readRawNotes = (format: 0 | 2, rawNotes: unknown, offsetSeconds: number): WorkingNote[] => {
  if (!Array.isArray(rawNotes)) return [];
  const notes: WorkingNote[] = [];
  for (const entry of rawNotes) {
    const note = readRawNote(entry, format, offsetSeconds);
    if (note) {
      notes.push(note);
    }
  }
  notes.sort((left, right) => left.time - right.time);
  return notes;
};

const pairHolds = (notes: WorkingNote[]): Set<number> => {
  const consumed = new Set<number>();
  let counter = 0;

  for (let index = 0; index < notes.length; index += 1) {
    const entry = notes[index];
    if (!entry || entry.rawType !== 4) continue;

    const points: number[] = [];
    for (let next = index + 1; next < notes.length; next += 1) {
      const candidate = notes[next];
      if (!candidate) break;
      if (HOLD_TERMINATORS.has(candidate.rawType)) break;
      if (candidate.rawType === 5) {
        points.push(next);
        consumed.add(next);
      }
    }

    entry.curve = curveFromSize(entry.rawSize);

    if (points.length === 0) {
      entry.duration = 0;
      continue;
    }

    counter += 1;
    const pairId = `hold-${counter}`;
    const endIndex = points[points.length - 1];
    if (endIndex === undefined) continue;
    const endNote = notes[endIndex];
    if (!endNote) continue;

    entry.duration = durationBetween(entry.time, endNote.time);
    entry.pairId = pairId;

    for (const pointIndex of points.slice(0, -1)) {
      const point = notes[pointIndex];
      if (!point) continue;
      point.kind = "holdPoint";
      point.curve = curveFromSize(point.rawSize);
      point.pairId = pairId;
    }

    endNote.kind = "holdEnd";
    endNote.release = endNote.rawSize === 2;
    endNote.pairId = pairId;
  }

  return consumed;
};

const pairSpins = (notes: WorkingNote[], consumed: Set<number>): void => {
  let counter = 0;
  for (let index = 0; index < notes.length; index += 1) {
    const entry = notes[index];
    if (!entry || !SPIN_TYPES.has(entry.rawType)) continue;

    let endIndex: number | undefined;
    for (let next = index + 1; next < notes.length; next += 1) {
      const candidate = notes[next];
      if (!candidate) break;
      if (SPIN_ENDERS.has(candidate.rawType)) {
        endIndex = next;
        break;
      }
    }

    if (endIndex === undefined) {
      entry.duration = 1;
      entry.end = "default";
      continue;
    }

    const endNote = notes[endIndex];
    if (!endNote) continue;
    if (endNote.rawType === 5 && !consumed.has(endIndex)) {
      counter += 1;
      entry.duration = durationBetween(entry.time, endNote.time);
      entry.end = "explicit";
      entry.pairId = `spin-${counter}`;
      endNote.kind = "spinEnd";
      endNote.pairId = entry.pairId;
      consumed.add(endIndex);
    } else {
      entry.duration = durationBetween(entry.time, endNote.time);
      entry.end = "implicit";
    }
  }
};

const pairBeatHolds = (notes: WorkingNote[]): void => {
  let counter = 0;
  for (let index = 0; index < notes.length; index += 1) {
    const entry = notes[index];
    if (!entry || entry.rawType !== 11) continue;

    entry.kind = "beatRelease";
    entry.release = entry.rawSize !== 2;

    let startIndex: number | undefined;
    for (let previous = index - 1; previous >= 0; previous -= 1) {
      const candidate = notes[previous];
      if (!candidate) break;
      if (candidate.rawType === 1) {
        startIndex = previous;
        break;
      }
      if (candidate.rawType === 11) break;
    }

    if (startIndex === undefined) continue;
    const startNote = notes[startIndex];
    if (!startNote) continue;

    counter += 1;
    const pairId = `beat-${counter}`;
    startNote.kind = "beat";
    startNote.pairId = pairId;
    startNote.duration = durationBetween(startNote.time, entry.time);
    entry.pairId = pairId;
  }
};

const baseFields = (note: WorkingNote) => ({
  time: note.time,
  column: note.column,
  color: note.color,
  visible: note.visible,
});

const optionalPair = (note: WorkingNote): { pairId?: string } =>
  note.pairId === undefined ? {} : { pairId: note.pairId };

const finalizeNote = (note: WorkingNote): TimelineNote => {
  const base = baseFields(note);

  switch (note.kind) {
    case "match": {
      const result: TimelineMatchNote = { kind: "match", ...base };
      return result;
    }
    case "tap": {
      const result: TimelineTapNote = { kind: "tap", ...base };
      return result;
    }
    case "beat": {
      const result: TimelineBeatNote = {
        kind: "beat",
        ...base,
        ...optionalPair(note),
        ...(note.duration === undefined ? {} : { duration: note.duration }),
      };
      return result;
    }
    case "spinRight": {
      const result: TimelineSpinRightNote = {
        kind: "spinRight",
        ...base,
        duration: note.duration ?? 0,
        end: note.end ?? "default",
        ...optionalPair(note),
      };
      return result;
    }
    case "spinLeft": {
      const result: TimelineSpinLeftNote = {
        kind: "spinLeft",
        ...base,
        duration: note.duration ?? 0,
        end: note.end ?? "default",
        ...optionalPair(note),
      };
      return result;
    }
    case "scratch": {
      const result: TimelineScratchNote = {
        kind: "scratch",
        ...base,
        duration: note.duration ?? 0,
        end: note.end ?? "default",
        ...optionalPair(note),
      };
      return result;
    }
    case "holdStart": {
      const result: TimelineHoldStartNote = {
        kind: "holdStart",
        ...base,
        curve: note.curve ?? "default",
        duration: note.duration ?? 0,
        ...optionalPair(note),
      };
      return result;
    }
    case "holdPoint": {
      const result: TimelineHoldPointNote = {
        kind: "holdPoint",
        ...base,
        curve: note.curve ?? "default",
        ...optionalPair(note),
      };
      return result;
    }
    case "holdEnd": {
      const result: TimelineHoldEndNote = {
        kind: "holdEnd",
        ...base,
        release: note.release ?? false,
        ...optionalPair(note),
      };
      return result;
    }
    case "spinEnd": {
      const result: TimelineSpinEndNote = {
        kind: "spinEnd",
        ...base,
        ...optionalPair(note),
      };
      return result;
    }
    case "beatRelease": {
      const result: TimelineBeatReleaseNote = {
        kind: "beatRelease",
        ...base,
        release: note.release ?? false,
        ...optionalPair(note),
      };
      return result;
    }
  }
};

export const convertSrtbNotes = (
  format: 0 | 2,
  rawNotes: unknown,
  offsetSeconds: number,
): TimelineNote[] => {
  const notes = readRawNotes(format, rawNotes, offsetSeconds);

  const consumed = pairHolds(notes);
  // pair notes in time order
  pairSpins(notes, consumed);
  pairBeatHolds(notes);

  for (let index = 0; index < notes.length; index += 1) {
    const note = notes[index];
    if (note && note.rawType === 5 && note.kind === "holdPoint" && note.pairId === undefined) {
      note.kind = "spinEnd";
    }
  }

  return notes.map((note) => finalizeNote(note));
};
