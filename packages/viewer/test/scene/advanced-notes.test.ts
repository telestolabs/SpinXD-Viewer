/// <reference types="node" />

import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";
import type { Timeline, TimelineNote } from "@telestolabs/spinxd-chart";

import {
  advancedNotesAt,
  easeHoldCurve,
  sampleHoldSegment,
  type BeatHoldPlacement,
  type HoldPlacement,
  type HoldSegmentPlacement,
  type ZonePlacement,
} from "../../src/scene/advanced-notes";
import { SCENE_LAYOUT, noteBehindTravelTime } from "../../src/scene/layout";

const fixturesDir = join(
  dirname(fileURLToPath(import.meta.url)),
  "../../../chart/test/fixtures/timeline",
);

const loadNotes = (fixtureName: string): TimelineNote[] => {
  const raw = JSON.parse(
    readFileSync(join(fixturesDir, `${fixtureName}.timeline.json`), "utf8"),
  ) as Timeline;
  const difficulty = raw.difficulties.find((entry) => entry.active);
  if (!difficulty) throw new Error("missing active difficulty");
  return difficulty.notes;
};

const note = (value: TimelineNote): TimelineNote => value;

const segment = (overrides: Partial<HoldSegmentPlacement> = {}): HoldSegmentPlacement => {
  const start = {
    time: 0,
    column: 0,
    color: "blue" as const,
    laneX: 1,
    localZ: 0,
  };
  const end = { ...start, time: 1, laneX: -1, localZ: -10 };
  return {
    curve: "linear",
    color: "blue",
    start,
    end,
    visibleStart: 0,
    visibleEnd: 1,
    ...overrides,
  };
};

describe("hold curves", () => {
  it("eases every curve between 0 and 1 with expected midpoints", () => {
    const curves = ["default", "cosine", "curve-out", "curve-in", "linear", "angular"] as const;
    for (const curve of curves) {
      expect(easeHoldCurve(curve, 0)).toBeCloseTo(0, 9);
      expect(easeHoldCurve(curve, 0.5)).toBeGreaterThan(0);
      expect(easeHoldCurve(curve, 1)).toBeCloseTo(1, 9);
      expect(easeHoldCurve(curve, -1)).toBeCloseTo(0, 9);
      expect(easeHoldCurve(curve, 2)).toBeCloseTo(1, 9);
    }
    expect(easeHoldCurve("default", 0.25)).toBeCloseTo(1 - Math.cos(Math.PI / 8), 9);
    expect(easeHoldCurve("cosine", 0.25)).toBeCloseTo(1 - Math.cos(Math.PI / 8), 9);
    expect(easeHoldCurve("curve-out", 0.25)).toBeCloseTo(Math.pow(0.25, 2.4), 9);
    expect(easeHoldCurve("curve-in", 0.25)).toBeCloseTo(Math.pow(0.25, 1 / 2.4), 9);
    expect(easeHoldCurve("linear", 0.25)).toBeCloseTo(0.25, 9);
    expect(easeHoldCurve("angular", 0.25)).toBeCloseTo(Math.pow(0.25, 8), 9);

    expect(() => easeHoldCurve("curve-in", Number.NaN)).toThrow(RangeError);
    expect(() => easeHoldCurve("bogus" as "linear", 0.5)).toThrow(RangeError);
  });

  it("samples curves across the lane and local z linearly", () => {
    expect(sampleHoldSegment(segment(), 0)).toEqual({ x: 1, localZ: 0 });
    expect(sampleHoldSegment(segment(), 1)).toEqual({ x: -1, localZ: -10 });
    expect(sampleHoldSegment(segment(), 0.5)).toEqual({ x: 0, localZ: -5 });
    expect(sampleHoldSegment(segment({ curve: "curve-in" }), 0.5)).toEqual({
      x: 1 - 2 * Math.pow(0.5, 1 / 2.4),
      localZ: -5,
    });
    expect(sampleHoldSegment(segment(), -1)).toEqual({ x: 1, localZ: 0 });
    expect(sampleHoldSegment(segment(), 2)).toEqual({ x: -1, localZ: -10 });
    expect(() => sampleHoldSegment(segment(), Number.NaN)).toThrow(RangeError);
  });
});

describe("advancedNotesAt", () => {
  it("returns no placements for empty notes", () => {
    expect(advancedNotesAt([], 0)).toEqual([]);
    expect(() => advancedNotesAt([], Number.NaN)).toThrow(RangeError);
  });

  it("clips hold trails at the hit line and pairs waypoints, curves and releases", () => {
    const notes = loadNotes("format0-all-notes");
    const placements = advancedNotesAt(notes, 4);
    const hold = placements.find(
      (placement): placement is HoldPlacement =>
        placement.kind === "hold" && placement.pairId === "hold-1",
    );
    expect(hold).toBeDefined();
    if (!hold) return;

    expect(hold).toMatchObject({
      kind: "hold",
      pairId: "hold-1",
      release: true,
      visibleStartTime: 4,
      visibleEndTime: 4.75,
      startVisible: true,
      endVisible: true,
    });
    expect(hold.start).toMatchObject({
      time: 4,
      column: -2,
      color: "red",
    });
    expect(hold.start.localZ).toBeCloseTo(SCENE_LAYOUT.noteHitZ, 9);
    expect(hold.start.laneX).toBeCloseTo(0.95, 9);
    expect(hold.end).toMatchObject({
      time: 4.75,
      column: 2,
      color: "red",
    });
    expect(hold.end.localZ).toBeCloseTo(
      SCENE_LAYOUT.noteHitZ -
        (0.75 / SCENE_LAYOUT.noteApproachTime) * SCENE_LAYOUT.noteApproachDistance,
      9,
    );
    expect(hold.end.laneX).toBeCloseTo(-0.95, 9);
    expect(hold.segments).toHaveLength(2);
    expect(hold.segments[0]).toMatchObject({
      curve: "curve-in",
      color: "red",
    });
    expect(hold.segments[0]?.visibleStart).toBeCloseTo(0, 9);
    expect(hold.segments[0]?.visibleEnd).toBeCloseTo(1, 9);
    expect(hold.segments[0]?.end.laneX).toBeCloseTo(-0.475, 9);
    expect(hold.segments[1]).toMatchObject({
      curve: "angular",
      color: "red",
    });
    expect(hold.segments[1]?.visibleStart).toBeCloseTo(0, 9);
    expect(hold.segments[1]?.visibleEnd).toBeCloseTo(1, 9);
    expect(hold.segments[1]?.end.laneX).toBeCloseTo(-0.95, 9);
  });

  it("keeps the hold start colour across raw blue hold points and endpoints", () => {
    const notes: TimelineNote[] = [
      note({
        kind: "holdStart",
        time: 1,
        column: 2,
        color: "red",
        visible: true,
        curve: "linear",
        duration: 1,
        pairId: "custom-hold",
      }),
      note({
        kind: "holdPoint",
        time: 1.5,
        column: 0,
        color: "blue",
        visible: true,
        curve: "linear",
        pairId: "custom-hold",
      }),
      note({
        kind: "holdEnd",
        time: 2,
        column: -2,
        color: "blue",
        visible: true,
        release: true,
        pairId: "custom-hold",
      }),
    ];
    const placement = advancedNotesAt(notes, 1).find(
      (entry): entry is HoldPlacement => entry.kind === "hold" && entry.pairId === "custom-hold",
    );
    expect(placement).toBeDefined();
    if (!placement) return;
    expect(placement.start.column).toBe(2);
    expect(placement.start.laneX).toBeCloseTo(-0.95, 9);
    expect(placement.end.column).toBe(-2);
    expect(placement.end.laneX).toBeCloseTo(0.95, 9);
    expect(placement.segments).toHaveLength(2);
    expect(placement.segments[0]?.color).toBe("red");
    expect(placement.segments[0]?.end.laneX).toBeCloseTo(0, 9);
    expect(placement.segments[1]?.color).toBe("red");
    expect(placement.segments[1]?.end.laneX).toBeCloseTo(0.95, 9);
  });

  it("pairs beat holds and preserves plain versus release endings", () => {
    const notes = loadNotes("format0-all-notes");
    const atRelease = advancedNotesAt(notes, 4).find(
      (placement): placement is BeatHoldPlacement =>
        placement.kind === "beatHold" && placement.pairId === "beat-1",
    );
    expect(atRelease).toMatchObject({
      kind: "beatHold",
      pairId: "beat-1",
      color: "blue",
      column: 0,
      startTime: 4,
      endTime: 4.75,
      duration: 0.75,
      release: true,
      visibleStartTime: 4,
      visibleEndTime: 4.75,
      startVisible: true,
      endVisible: true,
    });

    const plainEnd = advancedNotesAt(notes, 9).find(
      (placement): placement is BeatHoldPlacement =>
        placement.kind === "beatHold" && placement.pairId === "beat-2",
    );
    expect(plainEnd).toMatchObject({
      startTime: 9,
      endTime: 9.5,
      release: false,
      visibleStartTime: 9,
      visibleEndTime: 9.5,
    });
    expect(
      advancedNotesAt(notes, 0.5).some(
        (placement) => placement.kind === "beatHold" && placement.pairId === "beat-2",
      ),
    ).toBe(false);
    const atStart = advancedNotesAt(notes, 7.7).find(
      (placement): placement is BeatHoldPlacement =>
        placement.kind === "beatHold" && placement.pairId === "beat-2",
    );
    expect(atStart).toMatchObject({
      visibleStartTime: 9,
      visibleEndTime: 9.2,
      startVisible: true,
      endVisible: false,
    });
  });

  it("returns directional spin and scratch zones with explicit or implicit durations", () => {
    const format0 = advancedNotesAt(loadNotes("format0-all-notes"), 1.6);
    const spin = format0.find(
      (placement): placement is ZonePlacement =>
        placement.kind === "zone" && placement.zoneKind === "spinRight",
    );
    expect(spin).toMatchObject({
      kind: "zone",
      zoneKind: "spinRight",
      color: "blue",
      column: 0,
      startTime: 1.75,
      endTime: 2.25,
      duration: 0.5,
      visibleStartTime: 1.75,
      visibleEndTime: 2.25,
      startVisible: true,
      endVisible: true,
    });
    expect(spin?.laneX).toBeCloseTo(0, 9);

    const scratch = advancedNotesAt(loadNotes("format0-all-notes"), 3.25).find(
      (placement): placement is ZonePlacement =>
        placement.kind === "zone" && placement.zoneKind === "scratch",
    );
    expect(scratch).toMatchObject({
      startTime: 3.25,
      endTime: 3.75,
      duration: 0.5,
      visibleStartTime: 3.25,
      visibleEndTime: 3.75,
      startVisible: true,
      endVisible: true,
    });

    const implicitScratch = advancedNotesAt(loadNotes("format2-all-notes"), 3.25).find(
      (placement): placement is ZonePlacement =>
        placement.kind === "zone" && placement.zoneKind === "scratch",
    );
    expect(implicitScratch).toMatchObject({
      startTime: 3.25,
      endTime: 3.75,
      duration: 0.5,
      visibleStartTime: 3.25,
      visibleEndTime: 3.75,
    });
  });

  it("keeps elements until they pass behind the wheel", () => {
    const notes = loadNotes("format0-all-notes");
    const travel = noteBehindTravelTime();
    const atWindowEnd = advancedNotesAt(notes, 4.75 + travel - 0.005).find(
      (placement) => placement.kind === "hold" && placement.pairId === "hold-1",
    );
    expect(atWindowEnd).toMatchObject({
      kind: "hold",
      endVisible: true,
      visibleEndTime: 4.75,
    });
    const afterWindow = advancedNotesAt(notes, 4.75 + travel + 0.01);
    expect(
      afterWindow.some(
        (placement) =>
          (placement.kind === "hold" && placement.pairId === "hold-1") ||
          (placement.kind === "beatHold" && placement.pairId === "beat-1"),
      ),
    ).toBe(false);
  });

  it("skips invisible notes and points and ignores standalone markers", () => {
    const notes: TimelineNote[] = [
      note({
        kind: "spinLeft",
        time: 1,
        column: 0,
        color: "blue",
        visible: false,
        duration: 0.5,
        end: "default",
      }),
      note({
        kind: "holdStart",
        time: 2,
        column: 0,
        color: "blue",
        visible: false,
        curve: "linear",
        duration: 0.5,
        pairId: "hidden-hold",
      }),
      note({
        kind: "holdEnd",
        time: 2.5,
        column: 1,
        color: "blue",
        visible: true,
        release: false,
        pairId: "hidden-hold",
      }),
      note({
        kind: "beat",
        time: 3,
        column: 0,
        color: "blue",
        visible: true,
        pairId: "hidden-release",
        duration: 0.5,
      }),
      note({
        kind: "beatRelease",
        time: 3.5,
        column: 0,
        color: "blue",
        visible: false,
        release: true,
        pairId: "hidden-release",
      }),
      note({
        kind: "holdStart",
        time: 4,
        column: 0,
        color: "blue",
        visible: true,
        curve: "linear",
        duration: 0.5,
        pairId: "visible-hold",
      }),
      note({
        kind: "holdPoint",
        time: 4.2,
        column: 1,
        color: "blue",
        visible: false,
        curve: "angular",
        pairId: "visible-hold",
      }),
      note({
        kind: "holdEnd",
        time: 4.5,
        column: 2,
        color: "blue",
        visible: true,
        release: false,
        pairId: "visible-hold",
      }),
      note({
        kind: "spinEnd",
        time: 4.6,
        column: 2,
        color: "blue",
        visible: true,
        pairId: "orphan",
      }),
    ];

    const placements = advancedNotesAt(notes, 4);
    expect(placements).toHaveLength(1);
    const hold = placements[0];
    expect(hold?.kind).toBe("hold");
    if (!hold || hold.kind !== "hold") return;
    expect(hold.pairId).toBe("visible-hold");
    expect(hold.segments).toHaveLength(1);
    expect(hold.segments[0]).toMatchObject({ curve: "linear", visibleStart: 0, visibleEnd: 1 });
    expect(hold.segments[0]?.start.laneX).toBeCloseTo(0, 9);
    expect(hold.segments[0]?.end.laneX).toBeCloseTo(-0.95, 9);
  });

  it("keeps unseen future holds out of the window", () => {
    const notes = loadNotes("format0-all-notes");
    const hidden = advancedNotesAt(notes, -10);
    expect(hidden).toEqual([]);
    const visible = advancedNotesAt(notes, 4 - SCENE_LAYOUT.noteApproachTime + 0.25);
    expect(visible.some((placement) => placement.kind === "hold")).toBe(true);
    expect(visible.some((placement) => placement.kind === "beatHold")).toBe(true);
    expect(SCENE_LAYOUT.noteApproachTime).toBeCloseTo(1.5, 9);
  });
});
