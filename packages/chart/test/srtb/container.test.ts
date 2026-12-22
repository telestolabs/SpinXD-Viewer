/// <reference types="node" />

import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import { decodeSrtbContainer } from "../../src/srtb/container";
import { SrtbReadError } from "../../src/srtb/errors";
import { parseSrtbInput } from "../../src/srtb/input";

const fixturesDir = join(dirname(fileURLToPath(import.meta.url)), "../fixtures/srtb");

const loadWrapper = (name = "format2-all-notes.srtb"): Record<string, unknown> =>
  JSON.parse(readFileSync(join(fixturesDir, name), "utf8")) as Record<string, unknown>;

const cloneWrapper = (name?: string): Record<string, unknown> =>
  JSON.parse(JSON.stringify(loadWrapper(name))) as Record<string, unknown>;

const asRecord = (value: unknown): Record<string, unknown> => value as Record<string, unknown>;

const expectReadError = (mutate: (root: Record<string, unknown>) => void, path: string): void => {
  const root = cloneWrapper();
  mutate(root);
  try {
    decodeSrtbContainer(root);
    throw new Error("expected decodeSrtbContainer to throw");
  } catch (error) {
    expect(error).toBeInstanceOf(SrtbReadError);
    const readError = error as SrtbReadError;
    expect(
      readError.issues.some((issue) => issue.path === path),
      JSON.stringify(readError.issues),
    ).toBe(true);
  }
};

describe("decodeSrtbContainer", () => {
  it("decodes the synthetic fixtures and maps object keys to values", () => {
    const decoded = decodeSrtbContainer(parseSrtbInput(loadWrapper()));
    expect(decoded.clipInfoCount).toBe(1);
    expect(decoded.trackInfo.title).toBe("Binary Night");
    expect(decoded.clipInfo.bpmMarkers).toBeDefined();
    expect(decoded.trackDatas.size).toBe(5);
    expect(decoded.trackDatas.get(4)?.difficultyType).toBe(6);
    expect(decoded.ignoredValueKeys).toEqual([]);

    for (const file of [
      "format0-all-notes.srtb",
      "legacy-no-format.srtb",
      "timing-changes.srtb",
      "six-difficulties-remixd.srtb",
    ]) {
      expect(decodeSrtbContainer(loadWrapper(file)).trackInfo.title).toBeTruthy();
    }
  });

  it("ignores extra mod LSV entries even when their JSON is unrelated", () => {
    const root = cloneWrapper();
    const lsv = asRecord(root.largeStringValuesContainer);
    const values = lsv.values as Array<Record<string, unknown>>;
    values.push({ key: "SpeenChroma_ChromaTriggers_XD", val: "not json at all" });
    values.push({ key: "SpeedHelper_SpeedTriggers_XD", val: "[]" });

    const decoded = decodeSrtbContainer(root);
    expect(decoded.ignoredValueKeys).toEqual([
      "SpeenChroma_ChromaTriggers_XD",
      "SpeedHelper_SpeedTriggers_XD",
    ]);
  });

  it("rejects malformed containers and missing required objects", () => {
    expect(() => decodeSrtbContainer(null)).toThrow(SrtbReadError);
    expect(() => decodeSrtbContainer([])).toThrow(SrtbReadError);

    expectReadError((root) => {
      delete root.unityObjectValuesContainer;
    }, "srtb.unityObjectValuesContainer");
    expectReadError((root) => {
      root.largeStringValuesContainer = [];
    }, "srtb.largeStringValuesContainer");
    expectReadError((root) => {
      delete root.clipInfoCount;
    }, "srtb.clipInfoCount");
    expectReadError((root) => {
      root.clipInfoCount = 0;
    }, "srtb.clipInfoCount");
    expectReadError((root) => {
      asRecord(root.unityObjectValuesContainer).values = {};
    }, "srtb.unityObjectValuesContainer.values");
    expectReadError((root) => {
      asRecord(root.largeStringValuesContainer).values = "oops";
    }, "srtb.largeStringValuesContainer.values");
  });

  it("rejects malformed object entries and string values", () => {
    expectReadError((root) => {
      const entries = asRecord(root.unityObjectValuesContainer).values as unknown[];
      entries[0] = "TrackInfo";
    }, "srtb.unityObjectValuesContainer.values[0]");
    expectReadError((root) => {
      const entries = asRecord(root.unityObjectValuesContainer).values as Array<
        Record<string, unknown>
      >;
      delete entries[0]?.key;
    }, "srtb.unityObjectValuesContainer.values[0].key");
    expectReadError((root) => {
      const entries = asRecord(root.unityObjectValuesContainer).values as Array<
        Record<string, unknown>
      >;
      entries[0]!.fullType = "TrackData";
    }, "srtb.unityObjectValuesContainer.values[0].fullType");
    expectReadError((root) => {
      const entries = asRecord(root.unityObjectValuesContainer).values as Array<
        Record<string, unknown>
      >;
      entries[0]!.jsonKey = "SO_Missing";
    }, "srtb.unityObjectValuesContainer.values[0].jsonKey");
    expectReadError((root) => {
      const values = asRecord(root.largeStringValuesContainer).values as Array<
        Record<string, unknown>
      >;
      values.push("broken");
    }, "srtb.largeStringValuesContainer.values[7]");
    expectReadError((root) => {
      const values = asRecord(root.largeStringValuesContainer).values as Array<
        Record<string, unknown>
      >;
      values[0]!.val = 123;
    }, "srtb.largeStringValuesContainer.values[0].val");
    expectReadError((root) => {
      const values = asRecord(root.largeStringValuesContainer).values as Array<
        Record<string, unknown>
      >;
      values[0]!.val = "{broken";
    }, "srtb.largeStringValuesContainer.values[0].val");
    expectReadError((root) => {
      const values = asRecord(root.largeStringValuesContainer).values as Array<
        Record<string, unknown>
      >;
      values[0]!.val = "[]";
    }, "srtb.TrackInfo");
    expectReadError((root) => {
      const entries = asRecord(root.unityObjectValuesContainer).values as Array<
        Record<string, unknown>
      >;
      entries.push({ ...entries[1] });
    }, "srtb.unityObjectValuesContainer.values[7].key");
  });

  it("requires TrackInfo and ClipInfo_0", () => {
    expectReadError((root) => {
      const entries = asRecord(root.unityObjectValuesContainer).values as Array<
        Record<string, unknown>
      >;
      entries.splice(0, 1);
    }, "srtb.TrackInfo");
    expectReadError((root) => {
      const entries = asRecord(root.unityObjectValuesContainer).values as Array<
        Record<string, unknown>
      >;
      entries.pop();
    }, "srtb.ClipInfo_0");
  });
});
