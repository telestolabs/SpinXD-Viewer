/// <reference types="node" />

import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import { decodeSrtbContainer } from "../../src/srtb/container";
import { convertSrtbNotes } from "../../src/srtb/notes";
import type { TimelineNote } from "../../src/index";

const fixturesDir = join(dirname(fileURLToPath(import.meta.url)), "../fixtures");

const loadSrtb = (name: string) =>
  decodeSrtbContainer(
    JSON.parse(readFileSync(join(fixturesDir, "srtb", `${name}.srtb`), "utf8")) as Record<
      string,
      unknown
    >,
  );

const expectedTimeline = (name: string): Record<string, unknown> =>
  JSON.parse(
    readFileSync(join(fixturesDir, "timeline", `${name}.timeline.json`), "utf8"),
  ) as Record<string, unknown>;

const expectedNotes = (name: string, difficultyIndex: number): TimelineNote[] => {
  const timeline = expectedTimeline(name);
  const difficulties = timeline.difficulties as Array<{ notes: TimelineNote[] }>;
  const difficulty = difficulties[difficultyIndex];
  if (!difficulty) throw new Error("expected difficulty missing");
  return difficulty.notes;
};

const offsetOf = (clipInfo: Record<string, unknown>): number => {
  const markers = clipInfo.bpmMarkers as Array<{ clipTime: number }>;
  const first = markers[0];
  if (!first) throw new Error("expected marker missing");
  return first.clipTime;
};

describe("convertSrtbNotes", () => {
  it("matches the expected Timeline notes for format 2, format 0 and legacy fixtures", () => {
    const format2 = loadSrtb("format2-all-notes");
    const format2Notes = convertSrtbNotes(
      2,
      format2.trackDatas.get(4)?.binaryNotes,
      offsetOf(format2.clipInfo),
    );
    expect(format2Notes).toEqual(expectedNotes("format2-all-notes", 4));

    const format0 = loadSrtb("format0-all-notes");
    const format0Notes = convertSrtbNotes(
      0,
      format0.trackDatas.get(2)?.notes,
      offsetOf(format0.clipInfo),
    );
    expect(format0Notes).toEqual(expectedNotes("format0-all-notes", 2));

    const legacy = loadSrtb("legacy-no-format");
    const legacyNotes = convertSrtbNotes(
      0,
      legacy.trackDatas.get(1)?.notes,
      offsetOf(legacy.clipInfo),
    );
    expect(legacyNotes).toEqual(expectedNotes("legacy-no-format", 1));

    const six = loadSrtb("six-difficulties-remixd");
    const sixNotes = convertSrtbNotes(
      2,
      six.trackDatas.get(5)?.binaryNotes,
      offsetOf(six.clipInfo),
    );
    expect(sixNotes).toEqual(expectedNotes("six-difficulties-remixd", 5));
  });

  it("pairs explicit, implicit and default spins and keeps orphan points", () => {
    const notes = convertSrtbNotes(
      0,
      [
        { time: 0.5, type: 5, colorIndex: 0, column: 0, m_size: 0 },
        { time: 1, type: 2, colorIndex: 0, column: 0, m_size: 0 },
        { time: 2, type: 5, colorIndex: 0, column: 2, m_size: 0 },
        { time: 3, type: 12, colorIndex: 1, column: 0, m_size: 0 },
        { time: 3.5, type: 8, colorIndex: 0, column: 1, m_size: 0 },
        { time: 4, type: 3, colorIndex: 0, column: 0, m_size: 0 },
      ],
      0,
    );

    expect(notes[0]).toMatchObject({ kind: "spinEnd", time: 0.5 });
    expect("pairId" in notes[0]!).toBe(false);
    expect(notes[1]).toMatchObject({
      kind: "spinRight",
      duration: 1,
      end: "explicit",
      pairId: "spin-1",
    });
    expect(notes[2]).toMatchObject({ kind: "spinEnd", pairId: "spin-1", time: 2 });
    expect(notes[3]).toMatchObject({
      kind: "scratch",
      duration: 0.5,
      end: "implicit",
    });
    expect("pairId" in notes[3]!).toBe(false);
    expect(notes[5]).toMatchObject({ kind: "spinLeft", duration: 1, end: "default" });
    expect("pairId" in notes[5]!).toBe(false);
  });

  it("pairs holds, beat holds and releases", () => {
    const notes = convertSrtbNotes(
      2,
      [
        { tk: 0, tp: 4, c: 0, p: -2, s: 3 },
        { tk: 100000, tp: 5, c: 0, p: 0, s: 5 },
        { tk: 200000, tp: 5, c: 1, p: 2, s: 2 },
        { tk: 300000, tp: 4, c: 0, p: -1, s: 0 },
        { tk: 400000, tp: 1, c: 0, p: 0, s: 0 },
        { tk: 400000, tp: 8, c: 0, p: 1, s: 0 },
        { tk: 600000, tp: 11, c: 0, p: 0, s: 1 },
        { tk: 800000, tp: 1, c: 0, p: 0, s: 0 },
        { tk: 900000, tp: 11, c: 0, p: 0, s: 2 },
      ],
      0,
    );

    expect(notes[0]).toMatchObject({
      kind: "holdStart",
      curve: "curve-in",
      duration: 2,
      pairId: "hold-1",
    });
    expect(notes[1]).toMatchObject({ kind: "holdPoint", curve: "angular", pairId: "hold-1" });
    expect(notes[2]).toMatchObject({ kind: "holdEnd", release: true, pairId: "hold-1" });
    expect(notes[4]).toMatchObject({ kind: "beat", pairId: "beat-1", duration: 2 });
    expect(notes[5]).toMatchObject({ kind: "tap", time: 4 });
    expect(notes[6]).toMatchObject({ kind: "beatRelease", release: true, pairId: "beat-1" });
    expect(notes[7]).toMatchObject({ kind: "beat", pairId: "beat-2", duration: 1 });
    expect(notes[8]).toMatchObject({ kind: "beatRelease", release: false, pairId: "beat-2" });
  });

  it("keeps same-time order, sorts by time and skips unknown or malformed rows", () => {
    const notes = convertSrtbNotes(
      0,
      [
        { time: 3, type: 0, colorIndex: 0, column: 2, m_size: 0 },
        null,
        { time: 1, type: 0, colorIndex: 2, column: -4, m_size: 0 },
        { time: 0.5, type: 99, colorIndex: 0, column: 0, m_size: 0 },
        { time: 0.5, type: 8, colorIndex: 1, column: 3 },
        { type: 0, colorIndex: 0, column: 0, m_size: 0 },
        { time: 1, type: 0, colorIndex: 3, column: 4, m_size: 0 },
      ],
      0.25,
    );

    expect(notes.map((note) => [note.kind, note.time])).toEqual([
      ["tap", 0.75],
      ["match", 1.25],
      ["match", 1.25],
      ["match", 3.25],
    ]);
    expect(notes[0]).toMatchObject({
      color: "red",
      visible: true,
      column: 3,
    });
    expect(notes[1]).toMatchObject({
      color: "blue",
      visible: false,
      column: -4,
    });
    expect(notes[2]).toMatchObject({
      color: "red",
      visible: false,
      column: 4,
    });
  });

  it("returns an empty list for missing or non-array note data", () => {
    expect(convertSrtbNotes(0, undefined, 0)).toEqual([]);
    expect(convertSrtbNotes(2, {}, 0)).toEqual([]);
  });
});
