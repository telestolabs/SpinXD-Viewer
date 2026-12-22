/// <reference types="node" />

import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import {
  TimelineValidationError,
  assertTimeline,
  isTimeline,
  validateTimeline,
} from "../../src/index";

const fixturesDir = join(dirname(fileURLToPath(import.meta.url)), "../fixtures/timeline");
const fixtureNames = readdirSync(fixturesDir)
  .filter((name) => name.endsWith(".timeline.json"))
  .sort();

const loadFixture = (name: string): Record<string, unknown> =>
  JSON.parse(readFileSync(join(fixturesDir, name), "utf8")) as Record<string, unknown>;

const cloneFixture = (name: string): Record<string, unknown> =>
  JSON.parse(JSON.stringify(loadFixture(name))) as Record<string, unknown>;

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

const locateDifficulty = (
  timeline: Record<string, unknown>,
  label: string,
): { difficulty: Record<string, unknown>; index: number } => {
  const difficulties = asArray(timeline.difficulties);
  for (let index = 0; index < difficulties.length; index += 1) {
    const difficulty = asRecord(difficulties[index]);
    if (difficulty.label === label) {
      return { difficulty, index };
    }
  }
  throw new Error(`difficulty ${label} not found`);
};

const locateNote = (
  timeline: Record<string, unknown>,
  label: string,
  kind: string,
  pairId?: string,
): { note: Record<string, unknown>; path: string } => {
  const { difficulty, index: difficultyIndex } = locateDifficulty(timeline, label);
  const notes = asArray(difficulty.notes);
  for (let index = 0; index < notes.length; index += 1) {
    const note = asRecord(notes[index]);
    if (note.kind === kind && (pairId === undefined || note.pairId === pairId)) {
      return {
        note,
        path: `timeline.difficulties[${difficultyIndex}].notes[${index}]`,
      };
    }
  }
  throw new Error(`note ${kind} not found`);
};

type Mutator = (timeline: Record<string, unknown>) => void;

const expectInvalid = (name: string, mutate: Mutator, path: string, message?: string): void => {
  const timeline = cloneFixture(name);
  mutate(timeline);
  const result = validateTimeline(timeline);
  expect(result.ok).toBe(false);
  if (result.ok) return;
  const matching = result.issues.find(
    (issue) => issue.path === path && (message === undefined || issue.message.includes(message)),
  );
  expect(matching, JSON.stringify(result.issues)).toBeDefined();
};

describe("Timeline validation", () => {
  it("accepts every valid timeline fixture", () => {
    expect(fixtureNames.length).toBeGreaterThanOrEqual(5);

    for (const name of fixtureNames) {
      const raw = loadFixture(name);
      const result = validateTimeline(raw);
      if (!result.ok) {
        throw new Error(`${name} failed validation: ${JSON.stringify(result.issues)}`);
      }
      expect(result.timeline).toBe(raw);
      expect(isTimeline(raw)).toBe(true);
      expect(() => assertTimeline(raw)).not.toThrow();
    }
  });

  it("covers the contract through fixtures", () => {
    const kinds = new Set<string>();
    const paired = new Set<string>();
    let activeRemixed = false;
    let inactiveWithStaleNotes = false;

    for (const name of fixtureNames) {
      const timeline = loadFixture(name);
      const difficulties = asArray(timeline.difficulties);
      for (const value of difficulties) {
        const difficulty = asRecord(value);
        if (difficulty.active === true && difficulty.type === 7) {
          activeRemixed = true;
        }
        const notes = asArray(difficulty.notes);
        if (difficulty.active === false && notes.length > 0) {
          inactiveWithStaleNotes = true;
        }
        for (const noteValue of notes) {
          const note = asRecord(noteValue);
          expect(typeof note.kind).toBe("string");
          kinds.add(String(note.kind));
          for (const field of ["curve", "end", "release", "pairId", "duration"]) {
            if (field in note) {
              paired.add(`${String(note.kind)}:${field}`);
            }
          }
        }
      }
    }

    expect([...kinds].sort()).toEqual([
      "beat",
      "beatRelease",
      "holdEnd",
      "holdPoint",
      "holdStart",
      "match",
      "scratch",
      "spinEnd",
      "spinLeft",
      "spinRight",
      "tap",
    ]);
    expect(paired.has("holdStart:curve")).toBe(true);
    expect(paired.has("holdPoint:curve")).toBe(true);
    expect(paired.has("holdEnd:release")).toBe(true);
    expect(paired.has("spinRight:end")).toBe(true);
    expect(paired.has("beatRelease:release")).toBe(true);
    expect(activeRemixed).toBe(true);
    expect(inactiveWithStaleNotes).toBe(true);
  });

  it("rejects non-objects, wrong versions and unknown root fields", () => {
    const badInput = validateTimeline(null);
    expect(badInput.ok).toBe(false);
    if (!badInput.ok) {
      expect(badInput.issues).toContainEqual({
        path: "timeline",
        message: "must be an object",
      });
    }

    expectInvalid(
      "format2-all-notes.timeline.json",
      (timeline) => {
        timeline.version = 2;
      },
      "timeline.version",
      "unsupported timeline version 2",
    );
    expectInvalid(
      "format2-all-notes.timeline.json",
      (timeline) => {
        timeline.version = "1";
      },
      "timeline.version",
      "must be 1",
    );
    expectInvalid(
      "format2-all-notes.timeline.json",
      (timeline) => {
        delete timeline.version;
      },
      "timeline.version",
      "is required",
    );
    expectInvalid(
      "format2-all-notes.timeline.json",
      (timeline) => {
        timeline.unknown = true;
      },
      "timeline.unknown",
      "unknown property",
    );
    expectInvalid(
      "format2-all-notes.timeline.json",
      (timeline) => {
        timeline.extensions = { note: Number.NaN };
      },
      "timeline.extensions.note",
      "finite number",
    );
    expectInvalid(
      "format2-all-notes.timeline.json",
      (timeline) => {
        timeline.extensions = { note: () => undefined };
      },
      "timeline.extensions.note",
      "JSON value",
    );
  });

  it("accepts JSON extensions including nested values", () => {
    const timeline = cloneFixture("format2-all-notes.timeline.json");
    timeline.extensions = {
      custom: { flag: true, count: 2, list: [1, "two", null] },
    };
    const result = validateTimeline(timeline);
    expect(result.ok).toBe(true);
  });

  it("rejects invalid time base, metadata, assets and timing", () => {
    expectInvalid(
      "format2-all-notes.timeline.json",
      (timeline) => {
        asRecord(timeline.timeBase).unit = "milliseconds";
      },
      "timeline.timeBase.unit",
      'must be "seconds"',
    );
    expectInvalid(
      "format2-all-notes.timeline.json",
      (timeline) => {
        asRecord(timeline.timeBase).origin = "chart";
      },
      "timeline.timeBase.origin",
      'must be "audio-clip"',
    );
    expectInvalid(
      "format2-all-notes.timeline.json",
      (timeline) => {
        asRecord(timeline.timeBase).audioOffsetSeconds = Number.NaN;
      },
      "timeline.timeBase.audioOffsetSeconds",
      "finite number",
    );
    expectInvalid(
      "format2-all-notes.timeline.json",
      (timeline) => {
        asRecord(timeline.metadata).title = 5;
      },
      "timeline.metadata.title",
      "string",
    );
    expectInvalid(
      "format2-all-notes.timeline.json",
      (timeline) => {
        delete asRecord(timeline.metadata).charter;
      },
      "timeline.metadata.charter",
      "is required",
    );
    expectInvalid(
      "format2-all-notes.timeline.json",
      (timeline) => {
        asRecord(timeline.metadata).extra = true;
      },
      "timeline.metadata.extra",
      "unknown property",
    );
    expectInvalid(
      "format2-all-notes.timeline.json",
      (timeline) => {
        asRecord(asRecord(asRecord(timeline.assets).audio).reference).assetName = "";
      },
      "timeline.assets.audio.reference.assetName",
      "must not be empty",
    );
    expectInvalid(
      "format2-all-notes.timeline.json",
      (timeline) => {
        asRecord(asRecord(timeline.assets).albumArt).guid = 5;
      },
      "timeline.assets.albumArt.guid",
      "string",
    );

    expectInvalid(
      "format2-all-notes.timeline.json",
      (timeline) => {
        asRecord(timeline.timing).bpmMarkers = [];
      },
      "timeline.timing.bpmMarkers",
      "at least one marker",
    );
    expectInvalid(
      "format2-all-notes.timeline.json",
      (timeline) => {
        asRecord(asArray(asRecord(timeline.timing).bpmMarkers)[0]).time = 0;
      },
      "timeline.timing.bpmMarkers[0].time",
      "must equal timeBase.audioOffsetSeconds",
    );
    expectInvalid(
      "format2-all-notes.timeline.json",
      (timeline) => {
        const markers = asArray(asRecord(timeline.timing).bpmMarkers);
        markers.push({ ...asRecord(markers[0]) });
      },
      "timeline.timing.bpmMarkers[1].time",
      "must be greater than",
    );
    expectInvalid(
      "format2-all-notes.timeline.json",
      (timeline) => {
        asRecord(asArray(asRecord(timeline.timing).bpmMarkers)[0]).beatLength = 0;
      },
      "timeline.timing.bpmMarkers[0].beatLength",
      "greater than 0",
    );
    expectInvalid(
      "format2-all-notes.timeline.json",
      (timeline) => {
        asRecord(asArray(asRecord(timeline.timing).bpmMarkers)[0]).type = 2;
      },
      "timeline.timing.bpmMarkers[0].type",
      "one of",
    );
    expectInvalid(
      "format2-all-notes.timeline.json",
      (timeline) => {
        asRecord(timeline.timing).timeSignatureMarkers = [];
      },
      "timeline.timing.timeSignatureMarkers",
      "at least one marker",
    );
    expectInvalid(
      "format2-all-notes.timeline.json",
      (timeline) => {
        asRecord(asArray(asRecord(timeline.timing).timeSignatureMarkers)[0]).ticksPerBar = 0;
      },
      "timeline.timing.timeSignatureMarkers[0].ticksPerBar",
      "at least 1",
    );
    expectInvalid(
      "format2-all-notes.timeline.json",
      (timeline) => {
        asRecord(asArray(asRecord(timeline.timing).timeSignatureMarkers)[0]).beatLengthType = 3;
      },
      "timeline.timing.timeSignatureMarkers[0].beatLengthType",
      "one of",
    );
    expectInvalid(
      "format2-all-notes.timeline.json",
      (timeline) => {
        asArray(asRecord(timeline.timing).cuePoints).push({ name: 1, time: 0 });
      },
      "timeline.timing.cuePoints[2].name",
      "string",
    );
    expectInvalid(
      "format2-all-notes.timeline.json",
      (timeline) => {
        asArray(asRecord(asRecord(timeline.timing).lyrics).events).push(Number.NaN);
      },
      "timeline.timing.lyrics.events[0]",
      "finite number",
    );
  });

  it("rejects invalid difficulty slots and clip data", () => {
    expectInvalid(
      "format2-all-notes.timeline.json",
      (timeline) => {
        timeline.difficulties = asArray(timeline.difficulties).slice(0, 4);
      },
      "timeline.difficulties",
      "5 or 6",
    );
    expectInvalid(
      "format2-all-notes.timeline.json",
      (timeline) => {
        asArray(timeline.difficulties).forEach((item) => {
          asRecord(item).active = false;
        });
      },
      "timeline.difficulties",
      "active",
    );
    expectInvalid(
      "format2-all-notes.timeline.json",
      (timeline) => {
        asRecord(asArray(timeline.difficulties)[0]).slot = 2;
      },
      "timeline.difficulties[0].slot",
      "must be 0",
    );
    expectInvalid(
      "format2-all-notes.timeline.json",
      (timeline) => {
        asRecord(asArray(timeline.difficulties)[4]).label = "";
      },
      "timeline.difficulties[4].label",
      "must not be empty",
    );
    expectInvalid(
      "format2-all-notes.timeline.json",
      (timeline) => {
        asRecord(asArray(timeline.difficulties)[4]).rating = -1;
      },
      "timeline.difficulties[4].rating",
      "at least 0",
    );
    expectInvalid(
      "format2-all-notes.timeline.json",
      (timeline) => {
        asRecord(asArray(timeline.difficulties)[4]).type = 2.5;
      },
      "timeline.difficulties[4].type",
      "integer",
    );
    expectInvalid(
      "format2-all-notes.timeline.json",
      (timeline) => {
        asRecord(asArray(timeline.difficulties)[4]).extra = true;
      },
      "timeline.difficulties[4].extra",
      "unknown property",
    );

    const clipBase = "format0-all-notes.timeline.json";
    expectInvalid(
      clipBase,
      (timeline) => {
        const clips = asArray(locateDifficulty(timeline, "Hard").difficulty.clipData);
        asRecord(clips[0]).clipIndex = 1;
      },
      "timeline.difficulties[2].clipData[0].clipIndex",
      "clipIndex 0",
    );
    expectInvalid(
      clipBase,
      (timeline) => {
        const clips = asArray(locateDifficulty(timeline, "Hard").difficulty.clipData);
        asRecord(clips[0]).endBar = -5;
      },
      "timeline.difficulties[2].clipData[0].endBar",
      "startBar",
    );
    expectInvalid(
      clipBase,
      (timeline) => {
        const clips = asArray(locateDifficulty(timeline, "Hard").difficulty.clipData);
        asRecord(asRecord(clips[0]).transitionIn).mode = "fade";
      },
      "timeline.difficulties[2].clipData[0].transitionIn.mode",
      "one of",
    );
    expectInvalid(
      clipBase,
      (timeline) => {
        const clips = asArray(locateDifficulty(timeline, "Hard").difficulty.clipData);
        asRecord(asRecord(clips[0]).transitionOut).value = -1;
      },
      "timeline.difficulties[2].clipData[0].transitionOut.value",
      "at least 0",
    );
  });

  it("rejects invalid note fields, kinds and ordering", () => {
    const base = "format2-all-notes.timeline.json";

    expectInvalid(
      base,
      (timeline) => {
        locateNote(timeline, "XD", "match").note.kind = "jump";
      },
      "timeline.difficulties[4].notes[0].kind",
      "one of",
    );
    expectInvalid(
      base,
      (timeline) => {
        delete locateNote(timeline, "XD", "match").note.time;
      },
      "timeline.difficulties[4].notes[0].time",
      "is required",
    );
    expectInvalid(
      base,
      (timeline) => {
        locateNote(timeline, "XD", "tap").note.time = 0.1;
      },
      "timeline.difficulties[4].notes[2].time",
      "greater than or equal",
    );
    expectInvalid(
      base,
      (timeline) => {
        locateNote(timeline, "XD", "match").note.color = "green";
      },
      "timeline.difficulties[4].notes[0].color",
      "one of",
    );
    expectInvalid(
      base,
      (timeline) => {
        locateNote(timeline, "XD", "match").note.visible = "yes";
      },
      "timeline.difficulties[4].notes[0].visible",
      "boolean",
    );
    expectInvalid(
      base,
      (timeline) => {
        locateNote(timeline, "XD", "match").note.column = 1.5;
      },
      "timeline.difficulties[4].notes[0].column",
      "integer",
    );
    expectInvalid(
      base,
      (timeline) => {
        locateNote(timeline, "XD", "match").note.extra = true;
      },
      "timeline.difficulties[4].notes[0].extra",
      "unknown property",
    );
    expectInvalid(
      base,
      (timeline) => {
        locateNote(timeline, "XD", "match").note.curve = "linear";
      },
      "timeline.difficulties[4].notes[0].curve",
      "unknown property",
    );
    expectInvalid(
      base,
      (timeline) => {
        locateNote(timeline, "XD", "holdStart").note.curve = "smooth";
      },
      "timeline.difficulties[4].notes[14].curve",
      "one of",
    );
    expectInvalid(
      base,
      (timeline) => {
        locateNote(timeline, "XD", "holdPoint").note.curve = "smooth";
      },
      "timeline.difficulties[4].notes[15].curve",
      "one of",
    );
    expectInvalid(
      base,
      (timeline) => {
        delete locateNote(timeline, "XD", "holdEnd").note.release;
      },
      "timeline.difficulties[4].notes[16].release",
      "is required",
    );
    expectInvalid(
      base,
      (timeline) => {
        const { note } = locateNote(timeline, "XD", "spinRight");
        note.end = "explicit";
        delete note.pairId;
      },
      "timeline.difficulties[4].notes[7].pairId",
      "explicit",
    );
    expectInvalid(
      base,
      (timeline) => {
        locateNote(timeline, "XD", "scratch").note.pairId = "spin-x";
      },
      "timeline.difficulties[4].notes[11].pairId",
      "omitted",
    );
    expectInvalid(
      base,
      (timeline) => {
        const { note } = locateNote(timeline, "XD", "beat", "beat-1");
        note.pairId = "";
      },
      "timeline.difficulties[4].notes[13].pairId",
      "non-empty",
    );
  });

  it("rejects broken note pairings and duration mismatches", () => {
    const base = "format2-all-notes.timeline.json";

    expectInvalid(
      base,
      (timeline) => {
        locateNote(timeline, "XD", "holdPoint", "hold-1").note.pairId = "hold-999";
      },
      "timeline.difficulties[4].notes[15].pairId",
      "no start note",
    );
    expectInvalid(
      base,
      (timeline) => {
        const { note } = locateNote(timeline, "XD", "holdStart", "hold-1");
        note.duration = 10;
      },
      "timeline.difficulties[4].notes[14].duration",
      "equal",
    );
    expectInvalid(
      base,
      (timeline) => {
        const { note } = locateNote(timeline, "XD", "holdStart", "hold-2");
        note.pairId = "hold-1";
      },
      "timeline.difficulties[4].notes[18].pairId",
      "already used",
    );
    expectInvalid(
      base,
      (timeline) => {
        locateNote(timeline, "XD", "spinEnd", "spin-1").note.pairId = "hold-1";
      },
      "timeline.difficulties[4].notes[8].pairId",
      "belongs to a hold start",
    );
    expectInvalid(
      base,
      (timeline) => {
        const { note } = locateNote(timeline, "XD", "beat", "beat-1");
        note.duration = 10;
      },
      "timeline.difficulties[4].notes[13].duration",
      "equal",
    );
    expectInvalid(
      base,
      (timeline) => {
        const { note } = locateNote(timeline, "XD", "holdStart", "hold-1");
        note.duration = 1;
        delete note.pairId;
      },
      "timeline.difficulties[4].notes[14].pairId",
      "duration",
    );
  });

  it("reports all issues through assertTimeline", () => {
    const timeline = cloneFixture("format2-all-notes.timeline.json");
    asRecord(timeline.metadata).title = 42;
    expect(() => assertTimeline(timeline)).toThrow(TimelineValidationError);
    try {
      assertTimeline(timeline);
    } catch (error) {
      expect(error).toBeInstanceOf(TimelineValidationError);
      const validationError = error as TimelineValidationError;
      expect(validationError.issues.some((issue) => issue.path === "timeline.metadata.title")).toBe(
        true,
      );
      expect(validationError.message).toContain("timeline.metadata.title");
    }
  });
});
