/// <reference types="node" />

import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import type { Timeline } from "@telestolabs/spinxd-chart";

import { listActiveDifficulties, resolveDifficulty } from "../../src/viewer.js";

const fixturesDir = join(
  dirname(fileURLToPath(import.meta.url)),
  "../../../chart/test/fixtures/timeline",
);
const loadTimeline = (name: string): Timeline =>
  JSON.parse(readFileSync(join(fixturesDir, name), "utf8")) as Timeline;

describe("viewer difficulties", () => {
  it("lists only active difficulties including RemiXD", () => {
    const difficulties = listActiveDifficulties(
      loadTimeline("six-difficulties-remixd.timeline.json"),
    );
    expect(difficulties).toEqual([
      { slot: 2, type: 4, label: "Hard", rating: 14 },
      { slot: 3, type: 5, label: "Expert", rating: 27 },
      { slot: 4, type: 6, label: "XD", rating: 45 },
      { slot: 5, type: 7, label: "RemiXD", rating: 58 },
    ]);
  });

  it("resolves defaults, slots and case-insensitive labels", () => {
    const difficulties = listActiveDifficulties(
      loadTimeline("six-difficulties-remixd.timeline.json"),
    );
    expect(resolveDifficulty(difficulties)).toMatchObject({ slot: 2, label: "Hard" });
    expect(resolveDifficulty(difficulties, 3)).toMatchObject({ slot: 3, label: "Expert" });
    expect(resolveDifficulty(difficulties, "remixd")).toMatchObject({ slot: 5, label: "RemiXD" });
    expect(resolveDifficulty(difficulties, "  EXPERT ")).toMatchObject({ slot: 3 });
  });

  it("rejects inactive, unknown and malformed selections", () => {
    const difficulties = listActiveDifficulties(
      loadTimeline("six-difficulties-remixd.timeline.json"),
    );
    expect(() => resolveDifficulty(difficulties, 0)).toThrow("not active");
    expect(() => resolveDifficulty(difficulties, "Easy")).toThrow("not active");
    expect(() => resolveDifficulty(difficulties, 2.5)).toThrow(RangeError);
    expect(() => resolveDifficulty(difficulties, "   ")).toThrow("empty");
    expect(() => resolveDifficulty(difficulties, true as unknown as string)).toThrow(TypeError);
    expect(() => resolveDifficulty([])).toThrow("no active difficulties");
  });
});
