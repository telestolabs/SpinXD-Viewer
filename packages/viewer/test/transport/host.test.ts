import { describe, expect, it } from "vitest";

import { HostTransport, type TransportEvent } from "../../src/transport/index";

describe("HostTransport", () => {
  it("exposes configuration and validates inputs", () => {
    const transport = new HostTransport({
      duration: 30,
      initialTime: 4,
      playbackRate: 1.5,
      volume: 0.7,
      muted: true,
    });

    expect(transport.duration).toBe(30);
    expect(transport.getTime()).toBe(4);
    expect(transport.state).toBe("paused");
    expect(transport.playbackRate).toBe(1.5);
    expect(transport.volume).toBe(0.7);
    expect(transport.muted).toBe(true);

    const defaults = new HostTransport({ duration: 10 });
    expect(defaults.volume).toBe(0.25);

    expect(() => new HostTransport({ duration: -1 })).toThrow(RangeError);
    expect(() => new HostTransport({ duration: 10, initialTime: Number.NaN })).toThrow(RangeError);
    expect(() => new HostTransport({ duration: 10, playbackRate: 0 })).toThrow(RangeError);
    expect(() => new HostTransport({ duration: 10, volume: Number.NaN })).toThrow(RangeError);
  });

  it("clamps host-pushed time and maps playing time to ended", async () => {
    const transport = new HostTransport({ duration: 10 });
    const events: TransportEvent[] = [];
    transport.subscribe((event) => events.push(event));

    transport.setTime(-5);
    expect(transport.getTime()).toBe(0);
    transport.setTime(25);
    expect(transport.getTime()).toBe(10);
    expect(transport.state).toBe("paused");

    const playing = new HostTransport({ duration: 10 });
    const playingEvents: TransportEvent[] = [];
    playing.subscribe((event) => playingEvents.push(event));
    await playing.play();
    playing.setTime(3);
    expect(playing.state).toBe("playing");
    playing.setTime(10);
    expect(playing.state).toBe("ended");
    expect(playingEvents).toEqual([
      { type: "statechange", state: "playing", previousState: "paused" },
      { type: "statechange", state: "ended", previousState: "playing" },
      { type: "ended", time: 10 },
    ]);

    playing.setTime(4);
    expect(playing.state).toBe("paused");
    expect(events.some((event) => event.type === "seek")).toBe(false);
  });

  it("supports play, pause, seek, restart and event subscription", async () => {
    const transport = new HostTransport({ duration: 20 });
    const events: TransportEvent[] = [];
    const unsubscribe = transport.subscribe((event) => events.push(event));

    await transport.play();
    expect(transport.state).toBe("playing");
    transport.pause();
    expect(transport.state).toBe("paused");
    transport.seek(12);
    expect(transport.getTime()).toBe(12);
    transport.setPlaybackRate(2);
    transport.setVolume(1.5);
    transport.setMuted(true);
    transport.setMuted(false);
    expect(transport.volume).toBe(1);
    expect(transport.playbackRate).toBe(2);

    await transport.restart();
    expect(transport.getTime()).toBe(0);
    expect(transport.state).toBe("playing");
    unsubscribe();
    const previousCount = events.length;
    transport.pause();
    expect(events).toHaveLength(previousCount);
    expect(events).toContainEqual({ type: "seek", time: 12, state: "paused" });
    expect(events).toContainEqual({ type: "ratechange", playbackRate: 2 });
  });

  it("changes duration and cleans up on destroy", async () => {
    const transport = new HostTransport({ duration: 10 });
    const events: TransportEvent[] = [];
    transport.subscribe((event) => events.push(event));

    transport.setDuration(5);
    expect(transport.duration).toBe(5);
    transport.seek(8);
    expect(transport.getTime()).toBe(5);
    transport.setDuration(20);
    expect(transport.state).toBe("paused");

    transport.destroy();
    transport.destroy();
    transport.setTime(3);
    expect(transport.getTime()).toBe(5);
    await expect(transport.play()).rejects.toThrow("destroyed");
    await expect(transport.restart()).rejects.toThrow("destroyed");
  });
});
