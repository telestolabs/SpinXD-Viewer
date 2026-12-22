/// <reference types="node" />

import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import type { Timeline } from "../../src/index";
import { SrtbReadError, readSrtb } from "../../src/index";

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

const loadSrtbObject = (name: string): Record<string, unknown> =>
  JSON.parse(loadSrtbText(name)) as Record<string, unknown>;

const loadExpected = (name: string): Timeline =>
  JSON.parse(readFileSync(join(timelineDir, `${name}.timeline.json`), "utf8")) as Timeline;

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

const findValueEntry = (
  root: Record<string, unknown>,
  objectKey: string,
): Record<string, unknown> => {
  const uov = asArray(asRecord(root.unityObjectValuesContainer).values).map(asRecord);
  const lsv = asArray(asRecord(root.largeStringValuesContainer).values).map(asRecord);
  const objectEntry = uov.find((entry) => entry.key === objectKey);
  if (!objectEntry) throw new Error(`missing object entry ${objectKey}`);
  const valueEntry = lsv.find((entry) => entry.key === objectEntry.jsonKey);
  if (!valueEntry) throw new Error(`missing value entry for ${objectKey}`);
  return valueEntry;
};

const mutateDecoded = (
  root: Record<string, unknown>,
  objectKey: string,
  mutate: (value: Record<string, unknown>) => void,
): void => {
  const valueEntry = findValueEntry(root, objectKey);
  const parsed = asRecord(JSON.parse(String(valueEntry.val)));
  mutate(parsed);
  valueEntry.val = JSON.stringify(parsed);
};

const removeObjectEntry = (root: Record<string, unknown>, objectKey: string): void => {
  const entries = asArray(asRecord(root.unityObjectValuesContainer).values);
  const index = entries.findIndex((entry) => asRecord(entry).key === objectKey);
  if (index >= 0) entries.splice(index, 1);
};

const expectReadError = (
  name: string,
  mutate: (root: Record<string, unknown>) => void,
  path: string,
  message?: string,
): void => {
  const root = loadSrtbObject(name);
  mutate(root);
  try {
    readSrtb(root);
    throw new Error("expected readSrtb to throw");
  } catch (error) {
    expect(error).toBeInstanceOf(SrtbReadError);
    const readError = error as SrtbReadError;
    const matching = readError.issues.find(
      (issue) => issue.path === path && (message === undefined || issue.message.includes(message)),
    );
    expect(matching, JSON.stringify(readError.issues)).toBeDefined();
  }
};

describe("readSrtb", () => {
  it("converts every synthetic fixture to its expected Timeline", () => {
    for (const name of fixtureNames) {
      const expected = loadExpected(name);
      expect(readSrtb(loadSrtbText(name)), name).toEqual(expected);
      expect(readSrtb(loadSrtbObject(name)), name).toEqual(expected);

      const bytes = readFileSync(join(srtbDir, `${name}.srtb`));
      expect(readSrtb(new Uint8Array(bytes)), name).toEqual(expected);
      expect(
        readSrtb(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength)),
        name,
      ).toEqual(expected);
    }
  });

  it("applies lenient defaults for missing optional fields", () => {
    const root = loadSrtbObject("format2-all-notes");
    mutateDecoded(root, "TrackInfo", (trackInfo) => {
      delete trackInfo.subtitle;
      delete trackInfo.description;
      delete trackInfo.spotifyLink;
      delete trackInfo.appleMusicLink;
      delete trackInfo.featArtists;
      delete trackInfo.albumArtReference;
      delete trackInfo.allowCustomLeaderboardCreation;
    });
    mutateDecoded(root, "TrackData_4", (trackData) => {
      delete trackData.clipData;
      delete trackData.lastEditedOnDate;
      delete trackData.notesCompressed;
    });
    mutateDecoded(root, "ClipInfo_0", (clipInfo) => {
      delete clipInfo.decibelOffset;
      delete clipInfo.lyrics;
      delete clipInfo.cuePoints;
    });

    const timeline = readSrtb(root);
    expect(timeline.metadata.subtitle).toBe("");
    expect(timeline.metadata.description).toBe("");
    expect(timeline.metadata.spotifyLink).toBe("");
    expect(timeline.metadata.appleMusicLink).toBe("");
    expect(timeline.metadata.featArtists).toBe("");
    expect(timeline.metadata.allowCustomLeaderboardCreation).toBe(false);
    expect(timeline.assets.albumArt).toEqual({ bundle: "", assetName: "", guid: "" });
    expect(timeline.assets.audio.decibelOffset).toBe(0);
    expect(timeline.timing.cuePoints).toEqual([]);
    expect(timeline.timing.lyrics).toEqual({ events: [], fullLyricsString: "" });
    expect(timeline.difficulties[4]?.clipData).toEqual([]);
  });

  it("ignores unknown fields, unknown notes and malformed notes", () => {
    const root = loadSrtbObject("format2-all-notes");
    mutateDecoded(root, "TrackInfo", (trackInfo) => {
      trackInfo.unknownField = { ignored: true };
    });
    mutateDecoded(root, "TrackData_4", (trackData) => {
      const notes = asArray(trackData.binaryNotes);
      notes.push(null);
      notes.push({ tk: 9_999_000, tp: 99, c: 0, p: 0, s: 0 });
      notes.push({ tk: "bad", tp: 0, c: 0, p: 0, s: 0, extra: true });
      trackData.extraField = 1;
    });
    mutateDecoded(root, "ClipInfo_0", (clipInfo) => {
      clipInfo.extraField = "ignored";
    });

    const timeline = readSrtb(root);
    expect(timeline.difficulties[4]?.notes).toEqual(
      loadExpected("format2-all-notes").difficulties[4]?.notes,
    );
  });

  it("uses a fallback label for unknown difficulty types and keeps inactive slots", () => {
    const root = loadSrtbObject("format2-all-notes");
    mutateDecoded(root, "TrackData_4", (trackData) => {
      trackData.difficultyType = 9;
    });

    const timeline = readSrtb(root);
    expect(timeline.difficulties[4]?.type).toBe(9);
    expect(timeline.difficulties[4]?.label).toBe("Difficulty 9");
    expect(timeline.difficulties[3]?.active).toBe(false);
    expect(timeline.difficulties[3]?.notes.length).toBeGreaterThan(0);
  });

  it("reports structural timing, slot and format errors", () => {
    expectReadError(
      "format2-all-notes",
      (root) => {
        mutateDecoded(root, "ClipInfo_0", (clipInfo) => {
          clipInfo.bpmMarkers = [];
        });
      },
      "srtb.ClipInfo_0.bpmMarkers",
      "at least one marker",
    );
    expectReadError(
      "format2-all-notes",
      (root) => {
        mutateDecoded(root, "ClipInfo_0", (clipInfo) => {
          clipInfo.timeSignatureMarkers = [];
        });
      },
      "srtb.ClipInfo_0.timeSignatureMarkers",
      "at least one marker",
    );
    expectReadError(
      "format2-all-notes",
      (root) => {
        mutateDecoded(root, "ClipInfo_0", (clipInfo) => {
          clipInfo.clipAssetReference = { bundle: "", assetName: "", m_guid: "" };
        });
      },
      "srtb.ClipInfo_0.clipAssetReference.assetName",
      "non-empty",
    );
    expectReadError(
      "format2-all-notes",
      (root) => {
        removeObjectEntry(root, "TrackData_2");
      },
      "srtb.TrackData_2",
      "missing TrackData",
    );
    expectReadError(
      "format2-all-notes",
      (root) => {
        mutateDecoded(root, "TrackInfo", (trackInfo) => {
          const refs = asArray(trackInfo.difficulties);
          trackInfo.difficulties = refs.slice(0, 4);
        });
      },
      "srtb.TrackInfo.difficulties",
      "5 or 6",
    );
    expectReadError(
      "format2-all-notes",
      (root) => {
        mutateDecoded(root, "TrackInfo", (trackInfo) => {
          for (const reference of asArray(trackInfo.difficulties)) {
            asRecord(reference)._active = false;
          }
        });
      },
      "srtb.TrackInfo.difficulties",
      "active",
    );
    expectReadError(
      "format2-all-notes",
      (root) => {
        mutateDecoded(root, "TrackData_4", (trackData) => {
          trackData.noteSerializationFormat = 1;
        });
      },
      "srtb.TrackData_4.noteSerializationFormat",
      "unsupported",
    );
    expectReadError(
      "format0-all-notes",
      (root) => {
        mutateDecoded(root, "TrackData_2", (trackData) => {
          const clips = asArray(trackData.clipData);
          asRecord(clips[0]).clipIndex = 1;
        });
      },
      "srtb.TrackData_2.clipData[0].clipIndex",
      "clipIndex 0",
    );
  });

  it("rejects invalid input and unreadable containers", () => {
    expect(() => readSrtb("not json")).toThrow(SrtbReadError);
    expect(() => readSrtb("[]")).toThrow(SrtbReadError);
    expect(() => readSrtb(42 as never)).toThrow(SrtbReadError);
    expect(() => readSrtb({})).toThrow(SrtbReadError);
  });
});
