import type {
  TimelineBeatNote,
  TimelineBeatReleaseNote,
  TimelineHoldCurve,
  TimelineHoldEndNote,
  TimelineHoldPointNote,
  TimelineHoldStartNote,
  TimelineNote,
  TimelineNoteColor,
  TimelineScratchNote,
  TimelineSpinLeftNote,
  TimelineSpinRightNote,
} from "spinxd-chart";

import {
  SCENE_LAYOUT,
  approachLocalZAt,
  noteBehindTravelTime,
  noteLaneIndex,
  noteLaneX,
  noteVisibleAt,
  tapNoteLaneX,
} from "./layout.js";

export type ZoneNoteKind = "spinRight" | "spinLeft" | "scratch";

export interface AdvancedNotePoint {
  time: number;
  column: number;
  color: TimelineNoteColor;
  laneIndex: number;
  laneX: number;
  localZ: number;
}

export interface HoldSegmentPlacement {
  curve: TimelineHoldCurve;
  color: TimelineNoteColor;
  start: AdvancedNotePoint;
  end: AdvancedNotePoint;
  visibleStart: number;
  visibleEnd: number;
}

export interface HoldPlacement {
  kind: "hold";
  pairId?: string;
  start: AdvancedNotePoint;
  end: AdvancedNotePoint;
  release: boolean;
  visibleStartTime: number;
  visibleEndTime: number;
  startVisible: boolean;
  endVisible: boolean;
  segments: HoldSegmentPlacement[];
}

export interface ZonePlacement {
  kind: "zone";
  zoneKind: ZoneNoteKind;
  color: TimelineNoteColor;
  column: number;
  laneIndex: number;
  laneX: number;
  startTime: number;
  endTime: number;
  duration: number;
  visibleStartTime: number;
  visibleEndTime: number;
  startVisible: boolean;
  endVisible: boolean;
}

export interface BeatHoldPlacement {
  kind: "beatHold";
  pairId?: string;
  color: TimelineNoteColor;
  column: number;
  startTime: number;
  endTime: number;
  duration: number;
  release: boolean;
  visibleStartTime: number;
  visibleEndTime: number;
  startVisible: boolean;
  endVisible: boolean;
}

export type AdvancedPlacement = HoldPlacement | ZonePlacement | BeatHoldPlacement;

export interface HoldSample {
  x: number;
  localZ: number;
}

const HOLD_CURVES: ReadonlySet<string> = new Set<TimelineHoldCurve>([
  "default",
  "cosine",
  "curve-out",
  "curve-in",
  "linear",
  "angular",
]);

const assertFinite = (value: number, name: string): void => {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    throw new RangeError(`${name} must be a finite number`);
  }
};

const assertHoldCurve = (curve: TimelineHoldCurve): void => {
  if (typeof curve !== "string" || !HOLD_CURVES.has(curve)) {
    throw new RangeError(`unknown hold curve: ${String(curve)}`);
  }
};

export const easeHoldCurve = (curve: TimelineHoldCurve, progress: number): number => {
  assertHoldCurve(curve);
  assertFinite(progress, "progress");
  const t = Math.min(1, Math.max(0, progress));
  switch (curve) {
    case "linear":
      return t;
    case "curve-out":
      return Math.pow(t, 2.4);
    case "curve-in":
      return Math.pow(t, 1 / 2.4);
    case "angular":
      return Math.pow(t, 8);
    case "default":
    case "cosine":
      return 1 - Math.cos((Math.PI / 2) * t);
  }
};

export const sampleHoldSegment = (segment: HoldSegmentPlacement, progress: number): HoldSample => {
  assertFinite(progress, "progress");
  const t = Math.min(1, Math.max(0, progress));
  const eased = easeHoldCurve(segment.curve, t);
  return {
    x: segment.start.laneX + (segment.end.laneX - segment.start.laneX) * eased,
    localZ: segment.start.localZ + (segment.end.localZ - segment.start.localZ) * t,
  };
};

const createPoint = (
  note: { time: number; column: number; color: TimelineNoteColor },
  currentTime: number,
): AdvancedNotePoint => ({
  time: note.time,
  column: note.column,
  color: note.color,
  laneIndex: noteLaneIndex(note.column, note.color),
  laneX: tapNoteLaneX(note.column, note.color),
  localZ: approachLocalZAt(note.time, currentTime),
});

const visibleStartTimeAt = (startTime: number, currentTime: number): number =>
  Math.max(startTime, currentTime - noteBehindTravelTime());

const visibleEndTimeAt = (endTime: number, currentTime: number): number =>
  Math.min(endTime, currentTime + SCENE_LAYOUT.noteApproachTime);

const isNoteVisibleAt = (time: number, currentTime: number): boolean =>
  noteVisibleAt(time, currentTime);

interface HoldGroup {
  start: TimelineHoldStartNote;
  points: TimelineHoldPointNote[];
  end?: TimelineHoldEndNote;
}

interface BeatHoldGroup {
  start: TimelineBeatNote;
  releaseNote?: TimelineBeatReleaseNote;
}

const isHoldStart = (note: TimelineNote): note is TimelineHoldStartNote =>
  note.kind === "holdStart";
const isHoldPoint = (note: TimelineNote): note is TimelineHoldPointNote =>
  note.kind === "holdPoint";
const isHoldEnd = (note: TimelineNote): note is TimelineHoldEndNote => note.kind === "holdEnd";
const isBeatHoldStart = (note: TimelineNote): note is TimelineBeatNote =>
  note.kind === "beat" && (note.pairId !== undefined || note.duration !== undefined);
const isBeatRelease = (note: TimelineNote): note is TimelineBeatReleaseNote =>
  note.kind === "beatRelease";
const isZoneStart = (
  note: TimelineNote,
): note is TimelineSpinRightNote | TimelineSpinLeftNote | TimelineScratchNote =>
  note.kind === "spinRight" || note.kind === "spinLeft" || note.kind === "scratch";

const createHoldPlacement = (
  group: HoldGroup,
  pairId: string | undefined,
  currentTime: number,
): HoldPlacement | null => {
  if (!group.start.visible) return null;
  const points: Array<TimelineHoldStartNote | TimelineHoldPointNote | TimelineHoldEndNote> = [
    group.start,
  ];
  for (const point of group.points) {
    if (point.visible) points.push(point);
  }
  if (group.end && group.end.visible) points.push(group.end);
  const endNote = group.end && group.end.visible ? group.end : undefined;
  const startTime = group.start.time;
  const endTime = endNote ? endNote.time : startTime;
  if (endTime < startTime) return null;

  const nodes = points.map((note) => createPoint(note, currentTime));
  const first = nodes[0];
  if (!first) return null;
  const last = nodes[nodes.length - 1] ?? first;
  if (
    endTime < currentTime - noteBehindTravelTime() ||
    startTime > currentTime + SCENE_LAYOUT.noteApproachTime
  ) {
    return null;
  }
  const visibleStartTime = visibleStartTimeAt(startTime, currentTime);
  const visibleEndTime = visibleEndTimeAt(endTime, currentTime);
  const startVisible = isNoteVisibleAt(startTime, currentTime);
  const endVisible = isNoteVisibleAt(endTime, currentTime);

  const segments: HoldSegmentPlacement[] = [];
  for (let index = 0; index < nodes.length - 1; index += 1) {
    const start = nodes[index];
    const end = nodes[index + 1];
    const source = points[index];
    if (!start || !end || !source) continue;
    const span = end.time - start.time;
    if (!(span > 0)) continue;
    const segmentStart = Math.max(start.time, currentTime - noteBehindTravelTime());
    const segmentEnd = Math.min(end.time, currentTime + SCENE_LAYOUT.noteApproachTime);
    if (segmentEnd <= segmentStart) continue;
    const curve = source.kind === "holdEnd" ? "default" : source.curve;
    segments.push({
      curve,
      color: start.color,
      start,
      end,
      visibleStart: Math.min(1, Math.max(0, (segmentStart - start.time) / span)),
      visibleEnd: Math.min(1, Math.max(0, (segmentEnd - start.time) / span)),
    });
  }

  if (!startVisible && !endVisible && segments.length === 0) return null;

  const placement: HoldPlacement = {
    kind: "hold",
    start: first,
    end: last,
    release: endNote?.release ?? false,
    visibleStartTime,
    visibleEndTime,
    startVisible,
    endVisible,
    segments,
  };
  if (pairId !== undefined) placement.pairId = pairId;
  return placement;
};

const createZonePlacement = (
  note: TimelineSpinRightNote | TimelineSpinLeftNote | TimelineScratchNote,
  currentTime: number,
): ZonePlacement | null => {
  if (!note.visible) return null;
  const startTime = note.time;
  const endTime = startTime + Math.max(0, note.duration);
  if (
    endTime < currentTime - noteBehindTravelTime() ||
    startTime > currentTime + SCENE_LAYOUT.noteApproachTime
  ) {
    return null;
  }
  const visibleStartTime = visibleStartTimeAt(startTime, currentTime);
  const visibleEndTime = visibleEndTimeAt(endTime, currentTime);
  const startVisible = isNoteVisibleAt(startTime, currentTime);
  const endVisible = isNoteVisibleAt(endTime, currentTime);
  if (!startVisible && !endVisible && visibleEndTime <= visibleStartTime) return null;
  return {
    kind: "zone",
    zoneKind: note.kind,
    color: note.color,
    column: note.column,
    laneIndex: noteLaneIndex(note.column, note.color),
    laneX: noteLaneX(note.column, note.color),
    startTime,
    endTime,
    duration: endTime - startTime,
    visibleStartTime,
    visibleEndTime,
    startVisible,
    endVisible,
  };
};

const createBeatHoldPlacement = (
  group: BeatHoldGroup,
  pairId: string | undefined,
  currentTime: number,
): BeatHoldPlacement | null => {
  const { start, releaseNote } = group;
  if (!start.visible) return null;
  if (releaseNote && !releaseNote.visible) return null;
  const startTime = start.time;
  const endTime = releaseNote ? releaseNote.time : startTime + Math.max(0, start.duration ?? 0);
  if (
    endTime < startTime ||
    endTime < currentTime - noteBehindTravelTime() ||
    startTime > currentTime + SCENE_LAYOUT.noteApproachTime
  ) {
    return null;
  }
  const visibleStartTime = visibleStartTimeAt(startTime, currentTime);
  const visibleEndTime = visibleEndTimeAt(endTime, currentTime);
  const startVisible = isNoteVisibleAt(startTime, currentTime);
  const endVisible = isNoteVisibleAt(endTime, currentTime);
  if (!startVisible && !endVisible && visibleEndTime <= visibleStartTime) return null;
  const placement: BeatHoldPlacement = {
    kind: "beatHold",
    color: start.color,
    column: start.column,
    startTime,
    endTime,
    duration: endTime - startTime,
    release: releaseNote?.release ?? false,
    visibleStartTime,
    visibleEndTime,
    startVisible,
    endVisible,
  };
  if (pairId !== undefined) placement.pairId = pairId;
  return placement;
};

export const advancedNotesAt = (
  notes: readonly TimelineNote[],
  currentTime: number,
): AdvancedPlacement[] => {
  assertFinite(currentTime, "currentTime");
  const holdGroups = new Map<string, HoldGroup>();
  const holdGroupByStart = new Map<TimelineNote, HoldGroup>();
  const beatGroups = new Map<string, BeatHoldGroup>();
  const beatGroupByStart = new Map<TimelineNote, BeatHoldGroup>();

  for (let index = 0; index < notes.length; index += 1) {
    const note = notes[index];
    if (!note) continue;
    if (isHoldStart(note)) {
      const key = note.pairId ?? `hold:${index}`;
      const group: HoldGroup = { start: note, points: [] };
      holdGroups.set(key, group);
      holdGroupByStart.set(note, group);
    } else if (isHoldPoint(note) && note.pairId !== undefined) {
      const group = holdGroups.get(note.pairId);
      if (group) group.points.push(note);
    } else if (isHoldEnd(note) && note.pairId !== undefined) {
      const group = holdGroups.get(note.pairId);
      if (group) group.end = note;
    } else if (isBeatHoldStart(note)) {
      const key = note.pairId ?? `beat:${index}`;
      const group: BeatHoldGroup = { start: note };
      beatGroups.set(key, group);
      beatGroupByStart.set(note, group);
    } else if (isBeatRelease(note) && note.pairId !== undefined) {
      const group = beatGroups.get(note.pairId);
      if (group) group.releaseNote = note;
    }
  }

  const placements: AdvancedPlacement[] = [];
  for (const note of notes) {
    if (isHoldStart(note)) {
      const group = holdGroupByStart.get(note);
      if (!group) continue;
      const placement = createHoldPlacement(group, note.pairId, currentTime);
      if (placement) placements.push(placement);
    } else if (isZoneStart(note)) {
      const placement = createZonePlacement(note, currentTime);
      if (placement) placements.push(placement);
    } else if (isBeatHoldStart(note)) {
      const group = beatGroupByStart.get(note);
      if (!group) continue;
      const placement = createBeatHoldPlacement(group, note.pairId, currentTime);
      if (placement) placements.push(placement);
    }
  }
  return placements;
};
