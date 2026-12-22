/// <reference types="node" />

import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import type { Timeline } from "../../src/index";
import {
  barDurationAtBeat,
  beatLengthAtBeat,
  beatLengthAtTime,
  beatToTime,
  getAudioOffset,
  timeSignatureAtBeat,
  timeToBeat,
  validateTimeline,
} from "../../src/index";

const fixturesDir = join(dirname(fileURLToPath(import.meta.url)), "../fixtures/timeline");

const loadTimeline = (name: string): Timeline => {
  const raw: unknown = JSON.parse(readFileSync(join(fixturesDir, name), "utf8")) as unknown;
  const result = validateTimeline(raw);
  if (!result.ok) {
    throw new Error(`${name} is not a valid Timeline: ${JSON.stringify(result.issues)}`);
  }
  return result.timeline;
};

describe("Timeline timing helpers", () => {
  const staticTimeline = loadTimeline("format2-all-notes.timeline.json");
  const timingChanges = loadTimeline("timing-changes.timeline.json");

  it("converts time and beats with a static tempo and offset", () => {
    expect(getAudioOffset(staticTimeline)).toBe(-0.75);
    expect(beatToTime(staticTimeline, 0)).toBeCloseTo(-0.75, 9);
    expect(beatToTime(staticTimeline, 4)).toBeCloseTo(0.85, 9);
    expect(beatToTime(staticTimeline, -1)).toBeCloseTo(-1.15, 9);

    expect(timeToBeat(staticTimeline, -0.75)).toBeCloseTo(0, 9);
    expect(timeToBeat(staticTimeline, 0.85)).toBeCloseTo(4, 9);
    expect(timeToBeat(staticTimeline, -1.15)).toBeCloseTo(-1, 9);

    expect(beatLengthAtTime(staticTimeline, -10)).toBe(0.4);
    expect(beatLengthAtTime(staticTimeline, 100)).toBe(0.4);
    expect(beatLengthAtBeat(staticTimeline, 0)).toBe(0.4);

    const signature = timeSignatureAtBeat(staticTimeline, 0);
    expect(signature.ticksPerBar).toBe(4);
    expect(signature.tickDivisor).toBe(4);
    expect(barDurationAtBeat(staticTimeline, 0)).toBeCloseTo(1.6, 9);
  });

  it("round-trips static and changing tempo times", () => {
    const samples: Array<[Timeline, number[]]> = [
      [staticTimeline, [-1.5, -0.75, 0, 0.85, 5, 100]],
      [timingChanges, [0.1, 0.25, 2, 4.25, 4.65, 7.45, 8, 12]],
    ];

    for (const [timeline, times] of samples) {
      for (const time of times) {
        const beat = timeToBeat(timeline, time);
        expect(beatToTime(timeline, beat)).toBeCloseTo(time, 7);
      }
    }

    for (const beat of [-4, 0, 4, 8, 9, 16, 17, 30]) {
      const time = beatToTime(timingChanges, beat);
      expect(timeToBeat(timingChanges, time)).toBeCloseTo(beat, 7);
    }
  });

  it("handles changing BPM markers and offsets", () => {
    expect(getAudioOffset(timingChanges)).toBe(0.25);
    expect(beatToTime(timingChanges, 0)).toBeCloseTo(0.25, 9);
    expect(beatToTime(timingChanges, 8)).toBeCloseTo(4.25, 9);
    expect(beatToTime(timingChanges, 16)).toBeCloseTo(7.45, 9);
    expect(beatToTime(timingChanges, 17)).toBeCloseTo(7.878571428571, 9);

    expect(timeToBeat(timingChanges, 0.25)).toBeCloseTo(0, 9);
    expect(timeToBeat(timingChanges, 4.25)).toBeCloseTo(8, 9);
    expect(timeToBeat(timingChanges, 4.65)).toBeCloseTo(9, 9);
    expect(timeToBeat(timingChanges, 7.45)).toBeCloseTo(16, 9);
    expect(timeToBeat(timingChanges, 7.878571428571)).toBeCloseTo(17, 7);
    expect(timeToBeat(timingChanges, 0)).toBeCloseTo(-0.5, 9);
    expect(beatToTime(timingChanges, -0.5)).toBeCloseTo(0, 9);
    expect(timeToBeat(timingChanges, 10)).toBeCloseTo(21.95, 7);

    expect(beatLengthAtTime(timingChanges, -1)).toBeCloseTo(0.5, 9);
    expect(beatLengthAtTime(timingChanges, 4.2)).toBeCloseTo(0.5, 9);
    expect(beatLengthAtTime(timingChanges, 4.25)).toBeCloseTo(0.4, 9);
    expect(beatLengthAtTime(timingChanges, 7.45)).toBeCloseTo(0.428571428571, 9);
    expect(beatLengthAtTime(timingChanges, 100)).toBeCloseTo(0.428571428571, 9);

    expect(beatLengthAtBeat(timingChanges, -5)).toBeCloseTo(0.5, 9);
    expect(beatLengthAtBeat(timingChanges, 7.999)).toBeCloseTo(0.5, 9);
    expect(beatLengthAtBeat(timingChanges, 8)).toBeCloseTo(0.4, 9);
    expect(beatLengthAtBeat(timingChanges, 15.999)).toBeCloseTo(0.4, 9);
    expect(beatLengthAtBeat(timingChanges, 16)).toBeCloseTo(0.428571428571, 9);
    expect(beatLengthAtBeat(timingChanges, 100)).toBeCloseTo(0.428571428571, 9);
  });

  it("selects time signatures and computes bar durations", () => {
    const signature = (beat: number): string => {
      const marker = timeSignatureAtBeat(timingChanges, beat);
      return `${marker.ticksPerBar}/${marker.tickDivisor}@${marker.startingBeat}`;
    };

    expect(signature(-10)).toBe("4/4@-4");
    expect(signature(-4)).toBe("4/4@-4");
    expect(signature(0)).toBe("3/4@0");
    expect(signature(7.999)).toBe("3/4@0");
    expect(signature(8)).toBe("7/4@8");
    expect(signature(15.999)).toBe("7/4@8");
    expect(signature(16)).toBe("8/8@16");
    expect(signature(50)).toBe("8/8@16");

    expect(barDurationAtBeat(timingChanges, -2)).toBeCloseTo(2, 9);
    expect(barDurationAtBeat(timingChanges, 0)).toBeCloseTo(1.5, 9);
    expect(barDurationAtBeat(timingChanges, 7.999)).toBeCloseTo(1.5, 9);
    expect(barDurationAtBeat(timingChanges, 8)).toBeCloseTo(2.8, 9);
    expect(barDurationAtBeat(timingChanges, 16)).toBeCloseTo(1.714285714285, 9);
  });

  it("rejects non-finite timing inputs", () => {
    expect(() => timeToBeat(timingChanges, Number.NaN)).toThrow(RangeError);
    expect(() => beatToTime(timingChanges, Number.POSITIVE_INFINITY)).toThrow(RangeError);
    expect(() => beatLengthAtTime(timingChanges, Number.NaN)).toThrow(RangeError);
    expect(() => beatLengthAtBeat(timingChanges, Number.NaN)).toThrow(RangeError);
    expect(() => timeSignatureAtBeat(timingChanges, Number.NaN)).toThrow(RangeError);
  });
});
