import { describe, expect, it, vi } from "vitest";

import {
  WebAudioTransport,
  type TransportEvent,
  type WebAudioTransportOptions,
} from "../../src/transport/index";

class FakeParam {
  value = 1;
}

class FakeGainNode {
  readonly gain = new FakeParam();
  connectedTo: unknown;
  disconnectCount = 0;

  connect(node: unknown): void {
    this.connectedTo = node;
  }

  disconnect(): void {
    this.disconnectCount += 1;
  }
}

class FakeBufferSourceNode {
  buffer: AudioBuffer | null = null;
  playbackRate = new FakeParam();
  onended: (() => void) | null = null;
  connectedTo: unknown;
  startCount = 0;
  stopCount = 0;
  disconnectCount = 0;
  startArgs: [number, number] | null = null;

  connect(node: unknown): void {
    this.connectedTo = node;
  }

  disconnect(): void {
    this.disconnectCount += 1;
  }

  start(when: number, offset: number): void {
    this.startCount += 1;
    this.startArgs = [when, offset];
  }

  stop(): void {
    this.stopCount += 1;
  }
}

class FakeAudioContext {
  currentTime = 0;
  state: AudioContextState = "running";
  destination = { name: "destination" };
  gainNodes: FakeGainNode[] = [];
  sources: FakeBufferSourceNode[] = [];
  resume = vi.fn(() => {
    this.state = "running";
    return Promise.resolve();
  });

  createGain(): GainNode {
    const gain = new FakeGainNode();
    this.gainNodes.push(gain);
    return gain as unknown as GainNode;
  }

  createBufferSource(): AudioBufferSourceNode {
    const source = new FakeBufferSourceNode();
    this.sources.push(source);
    return source as unknown as AudioBufferSourceNode;
  }
}

const setup = (duration = 10, options: WebAudioTransportOptions = {}) => {
  const context = new FakeAudioContext();
  const buffer = { duration } as AudioBuffer;
  const transport = new WebAudioTransport(context as unknown as AudioContext, buffer, options);
  return { context, buffer, transport };
};

describe("WebAudioTransport", () => {
  it("initialises gain, state and options", () => {
    const { context, transport, buffer } = setup(12, {
      playbackRate: 1.5,
      volume: 0.4,
      muted: false,
    });

    expect(transport.duration).toBe(12);
    expect(transport.state).toBe("paused");
    expect(transport.getTime()).toBe(0);
    expect(transport.playbackRate).toBe(1.5);
    expect(transport.volume).toBe(0.4);
    expect(transport.muted).toBe(false);

    const gain = context.gainNodes[0]!;
    expect(gain.connectedTo).toBe(context.destination);
    expect(gain.gain.value).toBeCloseTo(0.4, 9);
    expect(transport.duration).toBe(buffer.duration);

    const defaults = setup(10);
    expect(defaults.transport.volume).toBe(0.25);
    expect(defaults.context.gainNodes[0]!.gain.value).toBeCloseTo(0.25, 9);

    const muted = setup(10, { muted: true, volume: 0.8 });
    expect(muted.context.gainNodes[0]!.gain.value).toBe(0);

    expect(() => setup(10, { playbackRate: 0 })).toThrow(RangeError);
    expect(() => setup(10, { volume: Number.NaN })).toThrow(RangeError);
    expect(() => setup(-1)).toThrow(RangeError);
  });

  it("plays, advances with the audio context clock, pauses and resumes", async () => {
    const { context, buffer, transport } = setup(10);
    context.currentTime = 2;
    await transport.play();
    expect(transport.state).toBe("playing");

    const first = context.sources[0]!;
    expect(first.buffer).toBe(buffer);
    expect(first.playbackRate.value).toBe(1);
    expect(first.connectedTo).toBe(context.gainNodes[0]);
    expect(first.startArgs).toEqual([2, 0]);
    expect(first.startCount).toBe(1);

    context.currentTime = 4.5;
    expect(transport.getTime()).toBeCloseTo(2.5, 9);
    await transport.play();
    expect(context.sources).toHaveLength(1);

    transport.pause();
    expect(transport.state).toBe("paused");
    expect(first.stopCount).toBe(1);
    expect(first.disconnectCount).toBe(1);
    expect(first.onended).toBeNull();

    context.currentTime = 10;
    expect(transport.getTime()).toBeCloseTo(2.5, 9);

    await transport.play();
    const second = context.sources[1]!;
    expect(second.startArgs).toEqual([10, 2.5]);
    context.currentTime = 11;
    expect(transport.getTime()).toBeCloseTo(3.5, 9);
  });

  it("handles seeking, rate changes and restarting", async () => {
    const { context, transport } = setup(30);
    context.currentTime = 5;
    await transport.play();
    context.currentTime = 7;
    expect(transport.getTime()).toBeCloseTo(2, 9);

    transport.seek(5);
    const seekSource = context.sources[1]!;
    expect(context.sources[0]!.stopCount).toBe(1);
    expect(seekSource.startArgs).toEqual([7, 5]);
    expect(transport.state).toBe("playing");
    context.currentTime = 8;
    expect(transport.getTime()).toBeCloseTo(6, 9);

    transport.setPlaybackRate(2);
    expect(transport.playbackRate).toBe(2);
    expect(seekSource.playbackRate.value).toBe(2);
    expect(context.sources).toHaveLength(2);
    context.currentTime = 9;
    expect(transport.getTime()).toBeCloseTo(8, 9);

    transport.pause();
    transport.setPlaybackRate(0.5);
    context.currentTime = 20;
    await transport.play();
    const halfSpeed = context.sources[2]!;
    expect(halfSpeed.playbackRate.value).toBe(0.5);
    expect(halfSpeed.startArgs).toEqual([20, 8]);
    context.currentTime = 22;
    expect(transport.getTime()).toBeCloseTo(9, 9);

    transport.pause();
    transport.seek(1);
    expect(transport.state).toBe("paused");
    expect(context.sources).toHaveLength(3);
    expect(transport.getTime()).toBe(1);
    expect(transport.state).toBe("paused");

    await transport.play();
    expect(transport.state).toBe("playing");
    expect(context.sources[3]!.startArgs).toEqual([22, 1]);
    await transport.restart();
    expect(transport.state).toBe("playing");
    expect(transport.getTime()).toBe(0);
    expect(context.sources[3]!.stopCount).toBe(1);
    expect(context.sources[4]!.startArgs).toEqual([22, 0]);
  });

  it("reaches end-of-track by clock sampling and source onended", async () => {
    const { context, transport } = setup(3);
    const events: TransportEvent[] = [];
    transport.subscribe((event) => events.push(event));
    context.currentTime = 0;
    await transport.play();
    const source = context.sources[0]!;

    context.currentTime = 4;
    expect(transport.getTime()).toBe(3);
    expect(transport.state).toBe("ended");
    expect(source.stopCount).toBe(1);
    expect(source.disconnectCount).toBe(1);
    expect(events).toEqual([
      { type: "statechange", state: "playing", previousState: "paused" },
      { type: "statechange", state: "ended", previousState: "playing" },
      { type: "ended", time: 3 },
    ]);

    expect(transport.getTime()).toBe(3);
    expect(transport.state).toBe("ended");
    expect(events.filter((event) => event.type === "ended")).toHaveLength(1);

    transport.seek(1);
    expect(transport.state).toBe("paused");
    expect(transport.getTime()).toBe(1);
    context.currentTime = 5;
    await transport.play();
    expect(context.sources[1]!.startArgs).toEqual([5, 1]);
    context.currentTime = 6;
    expect(transport.getTime()).toBeCloseTo(2, 9);

    transport.seek(3);
    expect(transport.state).toBe("ended");
    await transport.play();
    expect(transport.state).toBe("playing");
    expect(transport.getTime()).toBe(0);
    expect(context.sources[2]!.startArgs).toEqual([6, 0]);

    const natural = setup(3);
    await natural.transport.play();
    const naturalSource = natural.context.sources[0]!;
    natural.context.currentTime = 3;
    naturalSource.onended?.();
    expect(natural.transport.state).toBe("ended");
    expect(natural.transport.getTime()).toBe(3);
    expect(naturalSource.disconnectCount).toBe(1);
    naturalSource.onended?.();
    expect(natural.transport.state).toBe("ended");
  });

  it("applies normalization gain with volume and mute while reporting slider volume", () => {
    const { context, transport } = setup(10, {
      volume: 0.5,
      muted: false,
      normalizationGain: 2.239,
    });
    const gain = context.gainNodes[0]!;
    expect(transport.volume).toBe(0.5);
    expect(gain.gain.value).toBeCloseTo(0.5 * 2.239, 9);

    transport.setVolume(0.35);
    expect(transport.volume).toBe(0.35);
    expect(gain.gain.value).toBeCloseTo(0.35 * 2.239, 9);

    transport.setMuted(true);
    expect(transport.volume).toBe(0.35);
    expect(gain.gain.value).toBe(0);
    transport.setMuted(false);
    expect(gain.gain.value).toBeCloseTo(0.35 * 2.239, 9);

    const unity = setup(10, { volume: 0.4, normalizationGain: 1 });
    expect(unity.context.gainNodes[0]!.gain.value).toBeCloseTo(0.4, 9);
    expect(() => setup(10, { normalizationGain: Number.NaN })).toThrow(RangeError);
    expect(() => setup(10, { normalizationGain: -1 })).toThrow(RangeError);
  });

  it("waits for a suspended audio context before starting", async () => {
    const { context, transport } = setup(10);
    context.state = "suspended";
    let finishResume: (() => void) | undefined;
    context.resume = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          finishResume = () => {
            context.state = "running";
            resolve();
          };
        }),
    );

    const playPromise = transport.play();
    expect(context.resume).toHaveBeenCalledTimes(1);
    expect(context.sources).toHaveLength(0);
    expect(transport.state).toBe("paused");
    finishResume?.();
    await playPromise;
    expect(transport.state).toBe("playing");
    expect(context.sources).toHaveLength(1);

    const rejected = setup(10);
    rejected.context.state = "suspended";
    rejected.context.resume = vi.fn(() => Promise.reject(new Error("autoplay denied")));
    await expect(rejected.transport.play()).rejects.toThrow("autoplay denied");
    expect(rejected.transport.state).toBe("paused");
    expect(rejected.context.sources).toHaveLength(0);
  });

  it("handles volume, mute, events and destroy cleanup", async () => {
    const { context, transport } = setup(10);
    const events: TransportEvent[] = [];
    const unsubscribe = transport.subscribe((event) => events.push(event));
    const gain = context.gainNodes[0]!;

    transport.setVolume(0.25);
    expect(gain.gain.value).toBeCloseTo(0.25, 9);
    transport.setMuted(true);
    expect(gain.gain.value).toBe(0);
    transport.setVolume(2);
    expect(transport.volume).toBe(1);
    expect(gain.gain.value).toBe(0);
    transport.setMuted(false);
    expect(gain.gain.value).toBe(1);
    expect(events).toContainEqual({
      type: "volumechange",
      volume: 0.25,
      muted: false,
    });
    expect(events).toContainEqual({ type: "volumechange", volume: 1, muted: true });

    expect(() => transport.setPlaybackRate(0)).toThrow(RangeError);
    expect(() => transport.setPlaybackRate(Number.NaN)).toThrow(RangeError);
    transport.setPlaybackRate(1.25);
    expect(events).toContainEqual({ type: "ratechange", playbackRate: 1.25 });

    unsubscribe();
    const count = events.length;
    transport.setVolume(0.5);
    expect(events).toHaveLength(count);

    await transport.play();
    const source = context.sources[0]!;
    transport.destroy();
    expect(source.stopCount).toBe(1);
    expect(source.disconnectCount).toBe(1);
    expect(gain.disconnectCount).toBe(1);
    await expect(transport.play()).rejects.toThrow("destroyed");
    transport.pause();
    transport.setVolume(0.1);
    expect(transport.volume).toBe(0.5);
    expect(events).toHaveLength(count);
  });
});
