/// <reference types="node" />

import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import type { Timeline, TimelineNote } from "../../src/index";
import { TimelineValidationError, readSrtb, writeSrtb } from "../../src/index";

const fixturesDir = join(dirname(fileURLToPath(import.meta.url)), "../fixtures");
const srtbDir = join(fixturesDir, "srtb");
const timelineDir = join(fixturesDir, "timeline");

const fixtureNames = [
  "format0-all-notes",
  "format2-all-notes",
  "legacy-no-format",
  "six-difficulties-remixd",
  "timing-changes",
];

const loadSrtbText = (name: string): string => readFileSync(join(srtbDir, `${name}.srtb`), "utf8");

const loadExpected = (name: string): Timeline =>
  JSON.parse(readFileSync(join(timelineDir, `${name}.timeline.json`), "utf8")) as Timeline;

const cloneTimeline = (name: string): Timeline =>
  JSON.parse(JSON.stringify(loadExpected(name))) as Timeline;

const asRecord = (value: unknown): Record<string, unknown> => {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new Error("expected an object");
  }
  return value as Record<string, unknown>;
};

const asArray = (value: unknown): unknown[] => {
  if (!Array.isArray(value)) {
    throw new Error("expected an array");
  }
  return value as unknown[];
};

const decodeWritten = (output: string) => {
  const wrapper = asRecord(JSON.parse(output));
  const values = asArray(asRecord(wrapper.largeStringValuesContainer).values).map(asRecord);
  const byKey = new Map(values.map((entry) => [String(entry.key), String(entry.val)]));
  const decode = (key: string): Record<string, unknown> =>
    asRecord(JSON.parse(byKey.get(key) ?? "null"));
  return {
    wrapper,
    trackInfo: decode("SO_TrackInfo_TrackInfo"),
    clipInfo: decode("SO_ClipInfo_ClipInfo_0"),
    trackData: (index: number): Record<string, unknown> =>
      decode(`SO_TrackData_TrackData_${index}`),
  };
};

describe("writeSrtb", () => {
  it("round-trips every synthetic fixture and writes modern format 2", () => {
    for (const name of fixtureNames) {
      const timeline = loadExpected(name);
      expect(readSrtb(loadSrtbText(name)), name).toEqual(timeline);

      const output = writeSrtb(timeline);
      expect(output).not.toContain("\n");
      expect(output).not.toContain("\r");
      expect(output.charCodeAt(0)).not.toBe(0xfeff);

      const wrapper = asRecord(JSON.parse(output));
      expect(Object.keys(wrapper)).toEqual([
        "unityObjectValuesContainer",
        "largeStringValuesContainer",
        "clipInfoCount",
      ]);
      expect(wrapper.clipInfoCount).toBe(1);

      const decoded = decodeWritten(output);
      expect(decoded.trackInfo.title).toBe(timeline.metadata.title);
      expect(decoded.trackData(0).noteSerializationFormat).toBe(2);
      expect(decoded.trackData(0).notes).toEqual([]);
      expect(decoded.trackData(0).notesCompressed).toBe("");
      const binaryNotes = asArray(decoded.trackData(0).binaryNotes);
      for (const note of binaryNotes) {
        expect(Number.isInteger(asRecord(note).tk)).toBe(true);
      }

      const roundTripped = readSrtb(output);
      expect(roundTripped, name).toEqual(timeline);
      expect(writeSrtb(roundTripped), name).toBe(output);
    }
  });

  it("does not depend on host pairId strings", () => {
    const original = cloneTimeline("format2-all-notes");
    const renamed = cloneTimeline("format2-all-notes");
    const renamePairs = (notes: TimelineNote[]): void => {
      for (const note of notes) {
        if ("pairId" in note && typeof note.pairId === "string") {
          note.pairId = `host-${note.pairId}`;
        }
      }
    };
    for (const difficulty of renamed.difficulties) {
      renamePairs(difficulty.notes);
    }

    expect(writeSrtb(renamed)).toBe(writeSrtb(original));
  });

  it("rounds note times to the nearest 100,000 tick boundary", () => {
    const timeline = cloneTimeline("format2-all-notes");
    const difficulty = timeline.difficulties[4];
    if (!difficulty) throw new Error("missing difficulty");
    const offset = timeline.timeBase.audioOffsetSeconds;
    difficulty.notes = [
      {
        kind: "match",
        time: offset + 0.123456,
        column: -2,
        color: "blue",
        visible: true,
      },
    ];

    const output = writeSrtb(timeline);
    const decoded = decodeWritten(output);
    const notes = asArray(decoded.trackData(4).binaryNotes);
    expect(notes[0]).toMatchObject({ tk: 12346, tp: 0, c: 0, p: -2, s: 0 });

    const back = readSrtb(output);
    expect(back.difficulties[4]?.notes[0]?.time).toBeCloseTo(offset + 0.12346, 9);
  });

  it("validates the Timeline before writing", () => {
    const timeline = cloneTimeline("format2-all-notes");
    (timeline as unknown as Record<string, unknown>).version = 2;
    expect(() => writeSrtb(timeline)).toThrow(TimelineValidationError);
    try {
      writeSrtb(timeline);
    } catch (error) {
      const validationError = error as TimelineValidationError;
      expect(validationError.issues.some((issue) => issue.path === "timeline.version")).toBe(true);
    }
  });

  it("merges write-only extensions without overriding known fields", () => {
    const timeline = cloneTimeline("format2-all-notes");
    timeline.metadata.extensions = {
      title: "should not override",
      legacyTrackField: "kept",
    };
    timeline.timing.extensions = { legacyTimingField: 1 };
    const difficulty = timeline.difficulties[4];
    if (!difficulty) throw new Error("missing difficulty");
    difficulty.extensions = { legacyDifficultyField: true };
    const firstNote = difficulty.notes[0];
    if (!firstNote) throw new Error("missing note");
    firstNote.extensions = { legacyNoteField: "kept" };

    const decoded = decodeWritten(writeSrtb(timeline));
    expect(decoded.trackInfo.title).toBe(timeline.metadata.title);
    expect(decoded.trackInfo.legacyTrackField).toBe("kept");
    expect(decoded.clipInfo.legacyTimingField).toBe(1);
    expect(decoded.trackData(4).legacyDifficultyField).toBe(true);
    const notes = asArray(decoded.trackData(4).binaryNotes);
    expect(asRecord(notes[0]).legacyNoteField).toBe("kept");
  });
});
