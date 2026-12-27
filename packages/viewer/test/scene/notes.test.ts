/// <reference types="node" />

import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";
import type { Timeline, TimelineNote } from "@telestolabs/spinxd-chart";

import {
  SCENE_LAYOUT,
  noteApproachAt,
  noteBehindTravelTime,
  noteLaneX,
} from "../../src/scene/layout";
import { basicNotesAt } from "../../src/scene/notes";

const fixturesDir = join(
  dirname(fileURLToPath(import.meta.url)),
  "../../../chart/test/fixtures/timeline",
);

const baseNote = {
  time: 2,
  column: 0,
  color: "blue" as const,
  visible: true,
};

const match = (overrides: Partial<TimelineNote> = {}): TimelineNote =>
  ({
    kind: "match",
    ...baseNote,
    ...overrides,
  }) as TimelineNote;

describe("note column mapping", () => {
  it("maps signed columns across the highway without colour shifts", () => {
    expect(noteLaneX(0)).toBeCloseTo(0, 9);
    expect(noteLaneX(1)).toBeCloseTo(-0.475, 9);
    expect(noteLaneX(2)).toBeCloseTo(-0.95, 9);
    expect(noteLaneX(3)).toBeCloseTo(-1.425, 9);
    expect(noteLaneX(4)).toBeCloseTo(-1.9, 9);
    expect(noteLaneX(-1)).toBeCloseTo(0.475, 9);
    expect(noteLaneX(-2)).toBeCloseTo(0.95, 9);
    expect(noteLaneX(-4)).toBeCloseTo(1.9, 9);
    expect(noteLaneX(2, 4, 8)).toBeCloseTo(-1, 9);
    expect(noteLaneX(2, 4, 4)).toBeCloseTo(-2, 9);

    expect(() => noteLaneX(0.5)).toThrow(RangeError);
    expect(() => noteLaneX(Number.NaN)).toThrow(RangeError);
    expect(() => noteLaneX(0, 0)).toThrow(RangeError);
    expect(() => noteLaneX(0, 4, 0)).toThrow(RangeError);
  });
});

describe("note approach positions", () => {
  it("moves linearly from the far approach edge to the hit line", () => {
    const approachTime = SCENE_LAYOUT.noteApproachTime;
    const approachDistance = SCENE_LAYOUT.noteApproachDistance;
    const noteTime = 5;

    const hitZ = SCENE_LAYOUT.noteHitZ;
    expect(noteApproachAt(noteTime, noteTime)).toEqual({
      visible: true,
      progress: 0,
      localZ: hitZ,
    });
    expect(noteApproachAt(noteTime, noteTime - approachTime / 2)).toMatchObject({
      visible: true,
      progress: 0.5,
      localZ: hitZ - approachDistance / 2,
    });
    expect(noteApproachAt(noteTime, noteTime - approachTime)).toEqual({
      visible: true,
      progress: 1,
      localZ: hitZ - approachDistance,
    });
    expect(noteApproachAt(noteTime, noteTime + 0.01).visible).toBe(false);
    expect(noteApproachAt(noteTime, noteTime - approachTime - 0.01).visible).toBe(false);
    expect(noteApproachAt(noteTime, noteTime - 1, 2, 30)).toMatchObject({
      visible: true,
      progress: 0.5,
      localZ: hitZ - 15,
    });

    expect(() => noteApproachAt(Number.NaN, 0)).toThrow(RangeError);
    expect(() => noteApproachAt(1, Number.NaN)).toThrow(RangeError);
    expect(() => noteApproachAt(1, 0, 0)).toThrow(RangeError);
    expect(() => noteApproachAt(1, 0, 1, -1)).toThrow(RangeError);
  });

  it("keeps beat lines and notes at identical local positions for the same time", () => {
    const beatTime = 7.45;
    const currentTime = 5.25;
    const noteState = noteApproachAt(beatTime, currentTime);
    expect(noteApproachAt(beatTime - 0.25, currentTime).localZ - noteState.localZ).toBeCloseTo(
      (0.25 / SCENE_LAYOUT.noteApproachTime) * SCENE_LAYOUT.noteApproachDistance,
      9,
    );
    expect(noteApproachAt(beatTime, currentTime + 0.5).localZ - noteState.localZ).toBeCloseTo(
      (0.5 / SCENE_LAYOUT.noteApproachTime) * SCENE_LAYOUT.noteApproachDistance,
      9,
    );
  });
});

describe("basicNotesAt", () => {
  it("selects only visible basic notes within the approach window", () => {
    const notes: TimelineNote[] = [
      match({ time: 0.5 }),
      match({ time: 1.5, column: 1, color: "red" }),
      { kind: "tap", time: 2, column: -1, color: "blue", visible: true },
      { kind: "beat", time: 2.5, column: 0, color: "blue", visible: true },
      {
        kind: "holdStart",
        time: 2.6,
        column: 2,
        color: "red",
        visible: true,
        curve: "default",
        duration: 0,
      },
      match({ time: 3, visible: false }),
      match({ time: 20 }),
    ];

    const placements = basicNotesAt(notes, 1.5);
    expect(placements).toHaveLength(3);
    expect(placements[0]).toMatchObject({
      kind: "match",
      localZ: SCENE_LAYOUT.noteHitZ,
      progress: 0,
      time: 1.5,
      column: 1,
      color: "red",
    });
    expect(placements[0]?.laneX).toBeCloseTo(-0.475, 9);
    expect(placements[1]).toMatchObject({
      kind: "tap",
      progress: 0.5 / SCENE_LAYOUT.noteApproachTime,
      time: 2,
      column: -1,
      color: "blue",
    });
    expect(placements[1]?.laneX).toBeCloseTo(0.475, 9);
    expect(placements[2]).toMatchObject({
      kind: "beat",
      progress: 1 / SCENE_LAYOUT.noteApproachTime,
      time: 2.5,
      column: 0,
      color: "blue",
    });
    expect(placements[2]?.laneX).toBeCloseTo(0, 9);
    expect(basicNotesAt(notes, 4)).toEqual([]);
  });

  it("keeps red and blue notes on the same column at the same horizontal position", () => {
    const notes: TimelineNote[] = [
      match({ time: 2, column: 2, color: "blue" }),
      match({ time: 2, column: 2, color: "red" }),
    ];
    const placements = basicNotesAt(notes, 2);
    expect(placements).toHaveLength(2);
    expect(placements[0]?.laneX).toBeCloseTo(placements[1]?.laneX ?? Number.NaN, 9);
    expect(placements[0]?.laneX).toBeCloseTo(-0.95, 9);
  });

  it("keeps notes moving past the hit line until they pass behind the wheel", () => {
    const notes: TimelineNote[] = [match({ time: 1.5 })];
    const hitZ = SCENE_LAYOUT.noteHitZ;
    const travel = noteBehindTravelTime();

    const pastHit = basicNotesAt(notes, 1.5 + travel / 2);
    expect(pastHit).toHaveLength(1);
    expect(pastHit[0]).toMatchObject({ kind: "match" });
    expect(pastHit[0]?.progress).toBeCloseTo(-travel / 2 / SCENE_LAYOUT.noteApproachTime, 9);
    expect(pastHit[0]?.localZ).toBeCloseTo(
      hitZ + (travel / 2 / SCENE_LAYOUT.noteApproachTime) * SCENE_LAYOUT.noteApproachDistance,
      9,
    );

    expect(basicNotesAt(notes, 1.5 + travel - 0.005)).toHaveLength(1);
    expect(basicNotesAt(notes, 1.5 + travel + 0.01)).toEqual([]);
  });

  it("finds the expected basic notes in the timing-changes fixture", () => {
    const raw = JSON.parse(
      readFileSync(join(fixturesDir, "timing-changes.timeline.json"), "utf8"),
    ) as Timeline;
    const difficulty = raw.difficulties.find((entry) => entry.active);
    if (!difficulty) throw new Error("missing active difficulty");

    expect(basicNotesAt(difficulty.notes, 2).map((note) => [note.kind, note.time])).toEqual([
      ["beat", 2.25],
    ]);

    expect(basicNotesAt(difficulty.notes, 4.25).map((note) => [note.kind, note.time])).toEqual([
      ["tap", 4.25],
      ["match", 4.65],
    ]);

    expect(basicNotesAt(difficulty.notes, 6.5).map((note) => [note.kind, note.time])).toEqual([
      ["beat", 7.45],
      ["tap", 7.87857],
    ]);

    expect(basicNotesAt(difficulty.notes, 7).map((note) => [note.kind, note.time])).toEqual([
      ["beat", 7.45],
      ["tap", 7.87857],
      ["match", 8.30714],
    ]);
  });
});
