import type { TimelineNote, TimelineNoteColor } from "@telestolabs/spinxd-chart";

import { noteApproachAt, noteLaneX, noteVisibleAt } from "./layout.js";

export type BasicNoteKind = "match" | "tap" | "beat";

export interface BasicNotePlacement {
  kind: BasicNoteKind;
  color: TimelineNoteColor;
  laneX: number;
  localZ: number;
  progress: number;
  time: number;
  column: number;
}

const isBasicNote = (note: TimelineNote): note is Extract<TimelineNote, { kind: BasicNoteKind }> =>
  note.kind === "match" || note.kind === "tap" || note.kind === "beat";

export const basicNotesAt = (
  notes: readonly TimelineNote[],
  currentTime: number,
): BasicNotePlacement[] => {
  const placements: BasicNotePlacement[] = [];
  for (const note of notes) {
    if (!isBasicNote(note) || !note.visible) continue;
    const approach = noteApproachAt(note.time, currentTime);
    if (!noteVisibleAt(note.time, currentTime)) continue;
    placements.push({
      kind: note.kind,
      color: note.color,
      laneX: noteLaneX(note.column),
      localZ: approach.localZ,
      progress: approach.progress,
      time: note.time,
      column: note.column,
    });
  }
  return placements;
};
