import { describe, expect, it } from "vitest";

import { PlaybackClock, interpolateTransportTime } from "../../src/transport/index";

describe("PlaybackClock", () => {
  it("maps audio clock time to transport time with rate changes", () => {
    const clock = new PlaybackClock({ duration: 10, playbackRate: 1 });
    expect(clock.state).toBe("paused");
    expect(clock.getTime(5)).toBe(0);

    clock.play(5);
    expect(clock.state).toBe("playing");
    expect(clock.getTime(5)).toBeCloseTo(0, 9);
    expect(clock.getTime(6.5)).toBeCloseTo(1.5, 9);

    clock.setPlaybackRate(2, 6.5);
    expect(clock.getTime(6.5)).toBeCloseTo(1.5, 9);
    expect(clock.getTime(7.5)).toBeCloseTo(3.5, 9);
    expect(clock.getTime(7)).toBeCloseTo(2.5, 9);
  });

  it("pauses, resumes and seeks without losing the position", () => {
    const clock = new PlaybackClock({ duration: 10 });
    clock.play(1);
    expect(clock.getTime(3.25)).toBeCloseTo(2.25, 9);

    clock.pause(3.25);
    expect(clock.state).toBe("paused");
    expect(clock.getTime(100)).toBeCloseTo(2.25, 9);

    clock.seek(1.5, 100);
    expect(clock.state).toBe("paused");
    expect(clock.getTime(200)).toBeCloseTo(1.5, 9);

    clock.play(200);
    expect(clock.getTime(201)).toBeCloseTo(2.5, 9);

    clock.seek(-10, 201);
    expect(clock.state).toBe("playing");
    expect(clock.getTime(201)).toBe(0);
    expect(clock.getTime(202)).toBeCloseTo(1, 9);

    clock.seek(0.25, 202);
    expect(clock.state).toBe("playing");
    expect(clock.getTime(203)).toBeCloseTo(1.25, 9);
  });

  it("detects end of track during playback and recovers from ended", () => {
    const clock = new PlaybackClock({ duration: 3 });
    clock.play(0);
    expect(clock.getTime(2.5)).toBeCloseTo(2.5, 9);
    expect(clock.state).toBe("playing");

    expect(clock.getTime(3.5)).toBe(3);
    expect(clock.state).toBe("ended");

    clock.play(5);
    expect(clock.state).toBe("playing");
    expect(clock.getTime(5)).toBe(0);

    clock.seek(3, 6);
    expect(clock.state).toBe("ended");

    clock.seek(1, 7);
    expect(clock.state).toBe("paused");
    expect(clock.getTime(8)).toBe(1);
  });

  it("handles rate changes while paused and ending on pause", () => {
    const clock = new PlaybackClock({ duration: 5, initialTime: 1 });
    clock.setPlaybackRate(0.5, 0);
    clock.play(0);
    expect(clock.getTime(2)).toBeCloseTo(2, 9);

    clock.pause(12);
    expect(clock.state).toBe("ended");
    expect(clock.getTime(20)).toBe(5);

    const finishing = new PlaybackClock({ duration: 4 });
    finishing.play(1);
    finishing.finish();
    expect(finishing.state).toBe("ended");
    expect(finishing.getTime(2)).toBe(4);
  });

  it("validates inputs", () => {
    expect(() => new PlaybackClock({ duration: -1 })).toThrow(RangeError);
    expect(() => new PlaybackClock({ duration: Number.NaN })).toThrow(RangeError);
    expect(() => new PlaybackClock({ duration: 5, playbackRate: 0 })).toThrow(RangeError);
    const clock = new PlaybackClock({ duration: 5 });
    expect(() => clock.getTime(Number.NaN)).toThrow(RangeError);
    expect(() => clock.play(Number.POSITIVE_INFINITY)).toThrow(RangeError);
    expect(() => clock.seek(Number.NaN, 0)).toThrow(RangeError);
    expect(() => clock.setPlaybackRate(-2, 0)).toThrow(RangeError);
  });
});

describe("interpolateTransportTime", () => {
  it("interpolates bounded frame time between authoritative clock anchors", () => {
    expect(interpolateTransportTime(1, 2, 2.5, 1, 10)).toBeCloseTo(1.5, 9);
    expect(interpolateTransportTime(1, 2, 2.5, 2, 10)).toBeCloseTo(2, 9);
    expect(interpolateTransportTime(1, 2, 2.5, 1, 1.25)).toBeCloseTo(1.25, 9);
    expect(interpolateTransportTime(1, 3, 2, 1, 10)).toBe(1);
  });

  it("validates inputs", () => {
    expect(() => interpolateTransportTime(Number.NaN, 0, 1, 1, 10)).toThrow(RangeError);
    expect(() => interpolateTransportTime(0, 0, Number.NaN, 1, 10)).toThrow(RangeError);
    expect(() => interpolateTransportTime(0, 0, 1, 0, 10)).toThrow(RangeError);
    expect(() => interpolateTransportTime(0, 0, 1, 1, -1)).toThrow(RangeError);
  });
});
