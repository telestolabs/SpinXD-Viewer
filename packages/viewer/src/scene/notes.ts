import type { TimelineNote, TimelineNoteColor } from "spinxd-chart";

import {
  noteApproachAt,
  noteLaneIndex,
  noteLaneX,
  noteVisibleAt,
  type SceneNoteColor,
} from "./layout.js";

export type BasicNoteKind = "match" | "tap" | "beat";

export interface BasicNotePlacement {
  kind: BasicNoteKind;
  color: TimelineNoteColor;
  laneIndex: number;
  laneX: number;
  localZ: number;
  progress: number;
  time: number;
  column: number;
}

const isBasicNote = (note: TimelineNote): note is Extract<TimelineNote, { kind: BasicNoteKind }> =>
  note.kind === "match" || note.kind === "tap" || note.kind === "beat";

const asSceneColor = (color: TimelineNoteColor): SceneNoteColor => color;

export const basicNotesAt = (
  notes: readonly TimelineNote[],
  currentTime: number,
): BasicNotePlacement[] => {
  const placements: BasicNotePlacement[] = [];
  for (const note of notes) {
    if (!isBasicNote(note) || !note.visible) continue;
    const approach = noteApproachAt(note.time, currentTime);
    if (!noteVisibleAt(note.time, currentTime)) continue;
    const color = asSceneColor(note.color);
    placements.push({
      kind: note.kind,
      color: note.color,
      laneIndex: noteLaneIndex(note.column, color),
      laneX: noteLaneX(note.column, color),
      localZ: approach.localZ,
      progress: approach.progress,
      time: note.time,
      column: note.column,
    });
  }
  return placements;
};
