/// <reference types="node" />

import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

const fixturesDir = join(dirname(fileURLToPath(import.meta.url)), "fixtures/srtb");

interface ObjectEntry {
  key: string;
  jsonKey: string;
  fullType: string;
}

interface StringEntry {
  key: string;
  val: string;
  loadedGenerationId?: number;
}

interface Wrapper {
  unityObjectValuesContainer: { values: ObjectEntry[] };
  largeStringValuesContainer: { values: StringEntry[] };
  clipInfoCount: number;
}

interface AssetReference {
  bundle: string;
  assetName: string;
  m_guid?: string;
}

interface DifficultyReference extends AssetReference {
  _active: boolean;
  _difficulty?: number;
  _compatibilityVersion?: number;
}

interface TrackInfo {
  title: string;
  artistName: string;
  charter: string;
  albumArtReference: AssetReference;
  difficulties: DifficultyReference[];
  platformFilter?: number;
  titleTextColor?: Record<string, number>;
  difficultyRatings?: unknown[];
}

interface BpmMarker {
  beatLength: number;
  clipTime: number;
  type: number;
}

interface TimeSignatureMarker {
  startingBeat: number;
  ticksPerBar: number;
  tickDivisor: number;
  beatLengthType: number;
  beatLengthDotted: number;
}

interface CuePoint {
  name: string;
  time: number;
}

interface ClipDataEntry {
  clipIndex: number;
  startBar: number;
  endBar: number;
  transitionIn: number;
  transitionInValue: number;
  transitionInOffset: number;
  transitionOut: number;
  transitionOutValue: number;
  transitionOutOffset: number;
}

interface Note0 {
  time: number;
  type: number;
  colorIndex: number;
  column: number;
  m_size: number;
}

interface Note2 {
  tk: number;
  tp: number;
  c: number;
  p: number;
  s: number;
}

interface TrackData {
  noteSerializationFormat?: number;
  difficultyType: number;
  difficultyRating: number;
  clipData?: ClipDataEntry[];
  notes?: Note0[];
  binaryNotes?: Note2[];
  notesCompressed?: string;
  goBeatOffsetFromFirstNote?: number;
  lastEditedOnDate?: string;
}

interface ClipInfo {
  decibelOffset?: number;
  timeSignatureMarkers: TimeSignatureMarker[];
  bpmMarkers: BpmMarker[];
  cuePoints: CuePoint[];
  clipAssetReference: AssetReference;
  lyrics?: { events: unknown[]; fullLyricsString: string };
}

interface DecodedFixture {
  file: string;
  text: string;
  bytes: Buffer;
  wrapper: Wrapper;
  values: Map<string, unknown>;
  trackInfo: TrackInfo;
  trackDatas: TrackData[];
  clipInfo: ClipInfo;
}

const fixtureFiles = readdirSync(fixturesDir)
  .filter((file) => file.endsWith(".srtb"))
  .sort();

const readFixture = (file: string): DecodedFixture => {
  const bytes = readFileSync(join(fixturesDir, file));
  const text = bytes.toString("utf8");
  const wrapper = JSON.parse(text) as Wrapper;
  const values = new Map<string, unknown>(
    wrapper.largeStringValuesContainer.values.map((entry) => [
      entry.key,
      JSON.parse(entry.val) as unknown,
    ]),
  );
  const trackInfo = values.get("SO_TrackInfo_TrackInfo") as TrackInfo;
  const trackDatas = trackInfo.difficulties.map(
    (_, index) => values.get(`SO_TrackData_TrackData_${index}`) as TrackData,
  );
  const clipInfo = values.get("SO_ClipInfo_ClipInfo_0") as ClipInfo;

  return { file, text, bytes, wrapper, values, trackInfo, trackDatas, clipInfo };
};

const fixtureNames = fixtureFiles.map((file) => file.replace(/\.srtb$/, ""));

describe("SRTB fixtures", () => {
  it("keeps every fixture as a valid single-line SRTB wrapper", () => {
    expect(fixtureFiles.length).toBeGreaterThanOrEqual(5);

    for (const file of fixtureFiles) {
      const fixture = readFixture(file);
      const { wrapper, values } = fixture;

      expect(fixture.text).not.toContain("\n");
      expect(fixture.text).not.toContain("\r");
      expect([...fixture.bytes.subarray(0, 3)]).not.toEqual([0xef, 0xbb, 0xbf]);
      expect(Object.keys(wrapper)).toEqual([
        "unityObjectValuesContainer",
        "largeStringValuesContainer",
        "clipInfoCount",
      ]);
      expect(wrapper.clipInfoCount).toBe(1);

      for (const entry of wrapper.unityObjectValuesContainer.values) {
        expect(Object.keys(entry).sort()).toEqual(["fullType", "jsonKey", "key"]);
        expect(values.has(entry.jsonKey)).toBe(true);
      }

      const valueEntries = wrapper.largeStringValuesContainer.values;
      for (const entry of valueEntries) {
        expect(typeof entry.val).toBe("string");
        expect(() => JSON.parse(entry.val) as unknown).not.toThrow();
      }

      const objectKeys = wrapper.unityObjectValuesContainer.values.map((entry) => entry.key);
      expect(objectKeys[0]).toBe("TrackInfo");
      expect(objectKeys.at(-1)).toBe("ClipInfo_0");
      expect(objectKeys.filter((key) => key.startsWith("TrackData_"))).toHaveLength(
        fixture.trackInfo.difficulties.length,
      );
      expect(wrapper.unityObjectValuesContainer.values[0]?.jsonKey).toBe("SO_TrackInfo_TrackInfo");
      expect(wrapper.unityObjectValuesContainer.values.at(-1)?.jsonKey).toBe(
        "SO_ClipInfo_ClipInfo_0",
      );

      for (const entry of wrapper.unityObjectValuesContainer.values) {
        if (entry.fullType === "TrackInfo") {
          expect(entry.jsonKey).toBe("SO_TrackInfo_TrackInfo");
        } else if (entry.fullType === "TrackData") {
          expect(entry.jsonKey).toMatch(/^SO_TrackData_TrackData_\d+$/);
        } else if (entry.fullType === "ClipInfo") {
          expect(entry.jsonKey).toMatch(/^SO_ClipInfo_ClipInfo_\d+$/);
        } else {
          throw new Error(`unexpected fullType ${entry.fullType}`);
        }
      }

      expect(fixture.trackInfo.title).toBeTruthy();
      expect(fixture.trackInfo.artistName).toBeTruthy();
      expect(fixture.trackInfo.charter).toBeTruthy();
      expect(fixture.clipInfo.clipAssetReference.assetName).toBeTruthy();
      expect(fixture.clipInfo.bpmMarkers.length).toBeGreaterThan(0);
      expect(fixture.clipInfo.timeSignatureMarkers.length).toBeGreaterThan(0);
    }
  });

  it("keeps difficulty slot mapping and active flags consistent", () => {
    for (const file of fixtureFiles) {
      const fixture = readFixture(file);
      const { trackInfo, trackDatas } = fixture;

      expect(trackDatas).toHaveLength(trackInfo.difficulties.length);
      trackInfo.difficulties.forEach((reference, index) => {
        expect(reference.assetName).toBe(`TrackData_${index}`);
        expect(typeof reference._active).toBe("boolean");
        if (reference._difficulty !== undefined) {
          expect(reference._difficulty).toBe(index + 2);
          expect(reference._compatibilityVersion).toBe(0);
        }

        const data = trackDatas[index];
        expect(data).toBeDefined();
        if (!data) return;
        expect(data.difficultyType).toBe(index + 2);
        expect(typeof data.difficultyRating).toBe("number");
        expect(Array.isArray(data.clipData)).toBe(true);

        for (const clip of data.clipData ?? []) {
          expect(Object.keys(clip).sort()).toEqual([
            "clipIndex",
            "endBar",
            "startBar",
            "transitionIn",
            "transitionInOffset",
            "transitionInValue",
            "transitionOut",
            "transitionOutOffset",
            "transitionOutValue",
          ]);
        }
      });
    }
  });

  it("implements the documented note encodings consistently", () => {
    for (const file of fixtureFiles) {
      const fixture = readFixture(file);

      for (const data of fixture.trackDatas) {
        const format = data.noteSerializationFormat;

        if (format === undefined) {
          expect(Object.keys(data)).not.toContain("noteSerializationFormat");
          expect(Array.isArray(data.notes)).toBe(true);
          expect(Object.keys(data)).not.toContain("binaryNotes");
          expect(Object.keys(data)).not.toContain("notesCompressed");
        } else if (format === 0) {
          expect(data.notesCompressed).toBe("");
          expect(Array.isArray(data.notes)).toBe(true);
          expect(data.binaryNotes).toEqual([]);
          for (const note of data.notes ?? []) {
            expect(Object.keys(note).sort()).toEqual([
              "colorIndex",
              "column",
              "m_size",
              "time",
              "type",
            ]);
          }
        } else if (format === 2) {
          expect(data.notesCompressed).toBe("");
          expect(data.notes).toEqual([]);
          expect(Array.isArray(data.binaryNotes)).toBe(true);
          for (const note of data.binaryNotes ?? []) {
            expect(Object.keys(note).sort()).toEqual(["c", "p", "s", "tk", "tp"]);
            expect(Number.isInteger(note.tk)).toBe(true);
          }
        } else {
          throw new Error(`unexpected noteSerializationFormat ${format}`);
        }

        const notes: Array<{
          time: number;
          type: number;
          color: number;
          column: number;
          s: number;
        }> =
          format === 2
            ? (data.binaryNotes ?? []).map((note) => ({
                time: note.tk / 100000,
                type: note.tp,
                color: note.c,
                column: note.p,
                s: note.s,
              }))
            : (data.notes ?? []).map((note) => ({
                time: note.time,
                type: note.type,
                color: note.colorIndex,
                column: note.column,
                s: note.m_size,
              }));

        for (let index = 1; index < notes.length; index += 1) {
          const previous = notes[index - 1];
          const current = notes[index];
          expect(previous).toBeDefined();
          expect(current).toBeDefined();
          if (!previous || !current) continue;
          expect(current.time).toBeGreaterThanOrEqual(previous.time);
        }
      }
    }
  });

  it("covers the documented note, timing and difficulty matrix", () => {
    const fixtures = fixtureFiles.map(readFixture);
    const noteTypes = new Set<number>();
    const formats = new Set<string>();
    const colors = new Set<number>();
    const columns = new Set<number>();
    const sliderCurves = new Set<number>();
    const releaseSValues = new Set<number>();
    const signatures = new Set<string>();
    let bpmChangeFixture = false;
    let timeSignatureChangeFixture = false;
    let negativeStartingBeat = false;
    let negativeAudioOffset = false;
    let activeSlots = 0;
    let inactiveSlots = 0;
    let staleInactiveSlots = 0;
    let sixSlotFixture = false;
    let activeRemixd = false;
    let sameTimeStack = false;
    let legacyFixture = false;
    const transitionValues = new Set<number>();

    for (const fixture of fixtures) {
      const { trackInfo, trackDatas, clipInfo } = fixture;

      if (clipInfo.bpmMarkers.length > 1) bpmChangeFixture = true;
      if (clipInfo.timeSignatureMarkers.length > 1) timeSignatureChangeFixture = true;
      if (clipInfo.bpmMarkers[0] && clipInfo.bpmMarkers[0].clipTime < 0) negativeAudioOffset = true;

      for (const marker of clipInfo.timeSignatureMarkers) {
        signatures.add(`${marker.ticksPerBar}/${marker.tickDivisor}`);
        if (marker.startingBeat < 0) negativeStartingBeat = true;
      }

      if (trackDatas.length === 6) sixSlotFixture = true;

      trackInfo.difficulties.forEach((reference, index) => {
        const data = trackDatas[index];
        if (!data) return;
        const format = data.noteSerializationFormat;
        formats.add(format === undefined ? "absent" : String(format));

        if (format === undefined) legacyFixture = true;
        if (reference._active) activeSlots += 1;
        else {
          inactiveSlots += 1;
          const notes = format === 2 ? data.binaryNotes : data.notes;
          if (notes && notes.length > 0) staleInactiveSlots += 1;
        }
        if (reference._active && data.difficultyType === 7) activeRemixd = true;

        for (const clip of data.clipData ?? []) {
          transitionValues.add(clip.transitionIn);
          transitionValues.add(clip.transitionOut);
        }

        const notes: Array<{
          time: number;
          type: number;
          color: number;
          column: number;
          s: number;
        }> =
          format === 2
            ? (data.binaryNotes ?? []).map((note) => ({
                time: note.tk / 100000,
                type: note.tp,
                color: note.c,
                column: note.p,
                s: note.s,
              }))
            : (data.notes ?? []).map((note) => ({
                time: note.time,
                type: note.type,
                color: note.colorIndex,
                column: note.column,
                s: note.m_size,
              }));

        for (let noteIndex = 0; noteIndex < notes.length; noteIndex += 1) {
          const note = notes[noteIndex];
          const next = notes[noteIndex + 1];
          if (!note) continue;
          noteTypes.add(note.type);
          colors.add(note.color);
          columns.add(note.column);
          if (note.type === 4) sliderCurves.add(note.s);
          if (note.type === 11) releaseSValues.add(note.s);
          if (next && next.time === note.time) sameTimeStack = true;
        }
      });
    }

    expect(fixtureNames).toEqual(
      expect.arrayContaining([
        "format0-all-notes",
        "format2-all-notes",
        "timing-changes",
        "legacy-no-format",
        "six-difficulties-remixd",
      ]),
    );
    expect([...noteTypes].sort((a, b) => a - b)).toEqual([0, 1, 2, 3, 4, 5, 8, 11, 12]);
    expect(formats).toEqual(new Set(["0", "2", "absent"]));
    expect([...sliderCurves].sort((a, b) => a - b)).toEqual([0, 1, 2, 3, 4, 5]);
    expect(releaseSValues.has(1)).toBe(true);
    expect(releaseSValues.has(2)).toBe(true);
    expect(colors.has(2) || colors.has(3)).toBe(true);
    expect([...columns].some((column) => Math.abs(column) > 4)).toBe(true);
    expect(sameTimeStack).toBe(true);
    expect(bpmChangeFixture).toBe(true);
    expect(timeSignatureChangeFixture).toBe(true);
    expect(signatures.has("3/4")).toBe(true);
    expect(signatures.has("7/4")).toBe(true);
    expect(signatures.has("8/8")).toBe(true);
    expect(signatures.has("4/4")).toBe(true);
    expect(negativeStartingBeat).toBe(true);
    expect(negativeAudioOffset).toBe(true);
    expect(activeSlots).toBeGreaterThan(0);
    expect(inactiveSlots).toBeGreaterThan(0);
    expect(staleInactiveSlots).toBeGreaterThan(0);
    expect(sixSlotFixture).toBe(true);
    expect(activeRemixd).toBe(true);
    expect(transitionValues.has(0)).toBe(true);
    expect(transitionValues.has(1)).toBe(true);
    expect(transitionValues.has(2)).toBe(true);
    expect(legacyFixture).toBe(true);
    expect(fixtures.some((fixture) => fixture.clipInfo.cuePoints.length > 0)).toBe(true);
    expect(fixtures.some((fixture) => fixture.clipInfo.timeSignatureMarkers.length >= 4)).toBe(
      true,
    );
    expect(fixtures.some((fixture) => fixture.clipInfo.bpmMarkers.length >= 3)).toBe(true);
    expect(fixtures.some((fixture) => fixture.trackInfo.platformFilter === -1)).toBe(true);
  });

  it("lists every fixture in the fixture README", () => {
    const readme = readFileSync(join(fixturesDir, "README.md"), "utf8");
    for (const file of fixtureFiles) {
      expect(readme).toContain(file);
    }
  });
});
