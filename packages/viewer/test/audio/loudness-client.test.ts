import { describe, expect, it } from "vitest";

import { startLoudnessAnalysis } from "../../src/audio/loudness-client.js";
import { UNITY_GAIN, analyseLoudness } from "../../src/audio/loudness.js";

interface FakeBuffer {
  readonly numberOfChannels: number;
  readonly sampleRate: number;
  getChannelData(channel: number): Float32Array;
}

const createToneChannels = (
  sampleRate: number,
  seconds: number,
  peakAmplitude: number,
  channels = 1,
): Float32Array[] => {
  const frames = Math.round(sampleRate * seconds);
  return Array.from({ length: channels }, () => {
    const samples = new Float32Array(frames);
    for (let frame = 0; frame < frames; frame += 1) {
      samples[frame] = peakAmplitude * Math.sin((2 * Math.PI * 997 * frame) / sampleRate);
    }
    return samples;
  });
};

const createFakeBuffer = (channels: Float32Array[], sampleRate: number): FakeBuffer => ({
  numberOfChannels: channels.length,
  sampleRate,
  getChannelData: (channel: number) => channels[channel]!,
});

type FakeWorkerMode = "success" | "error" | "hang" | "invalid";

class FakeWorker {
  onmessage: ((event: MessageEvent) => void) | null = null;
  onerror: ((event: ErrorEvent) => void) | null = null;
  onmessageerror: ((event: MessageEvent) => void) | null = null;
  terminated = false;
  posted: Array<{ message: unknown; transfer: Transferable[] | undefined }> = [];
  mode: FakeWorkerMode = "success";

  postMessage(message: unknown, transfer?: Transferable[]): void {
    this.posted.push({ message, transfer });
    const cloned = structuredClone(message, {
      transfer: transfer ?? [],
    }) as { channels: Float32Array[]; sampleRate: number };
    if (this.mode === "success") {
      const analysis = analyseLoudness(cloned.channels, cloned.sampleRate);
      queueMicrotask(() => {
        this.onmessage?.({ data: { analysis } } as MessageEvent);
      });
    } else if (this.mode === "error") {
      queueMicrotask(() => {
        this.onerror?.({ preventDefault: () => undefined } as ErrorEvent);
      });
    } else if (this.mode === "invalid") {
      queueMicrotask(() => {
        this.onmessage?.({ data: { analysis: { gain: 1 } } } as MessageEvent);
      });
    }
  }

  terminate(): void {
    this.terminated = true;
  }
}

describe("loudness analysis worker client", () => {
  it("copies audio channels before transferring them to the worker", async () => {
    const sampleRate = 48000;
    const original = createToneChannels(sampleRate, 2, 0.1);
    const originalCopy = original[0]!.slice();
    const buffer = createFakeBuffer(original, sampleRate);
    const worker = new FakeWorker();
    const task = startLoudnessAnalysis(buffer, {
      createWorker: () => worker as unknown as Worker,
    });
    const analysis = await task.promise;

    expect(worker.posted).toHaveLength(1);
    const posted = worker.posted[0]!;
    const message = posted.message as { channels: Float32Array[]; sampleRate: number };
    expect(message.sampleRate).toBe(sampleRate);
    expect(message.channels).toHaveLength(1);
    expect(message.channels[0]!.buffer).not.toBe(original[0]!.buffer);
    expect(posted.transfer).toEqual(message.channels.map((channel) => channel.buffer));
    expect(original[0]!.byteLength).toBeGreaterThan(0);
    expect(original[0]!).toEqual(originalCopy);
    expect(worker.terminated).toBe(true);
    expect(analysis.integratedLufs).toBeCloseTo(-23.01, 1);
    expect(analysis.gain).toBeCloseTo(10 ** (7 / 20), 1);
  });

  it("falls back to yielding main-thread analysis when workers cannot start", async () => {
    const sampleRate = 48000;
    const original = createToneChannels(sampleRate, 2, 0.1, 2);
    const buffer = createFakeBuffer(original, sampleRate);
    let attempts = 0;
    let yields = 0;
    const task = startLoudnessAnalysis(buffer, {
      createWorker: () => {
        attempts += 1;
        throw new Error("workers blocked");
      },
      yieldToMainThread: () => {
        yields += 1;
      },
    });
    const analysis = await task.promise;
    expect(attempts).toBe(1);
    expect(yields).toBeGreaterThan(0);
    expect(analysis.integratedLufs).toBeCloseTo(-19.99, 1);
    expect(analysis.gain).toBeCloseTo(10 ** (4 / 20), 1);
  });

  it("falls back after a worker error without losing the decoded buffer", async () => {
    const sampleRate = 48000;
    const original = createToneChannels(sampleRate, 2, 0.1);
    const originalCopy = original[0]!.slice();
    const worker = new FakeWorker();
    worker.mode = "error";
    const buffer = createFakeBuffer(original, sampleRate);
    const task = startLoudnessAnalysis(buffer, {
      createWorker: () => worker as unknown as Worker,
      yieldToMainThread: () => undefined,
    });
    const analysis = await task.promise;
    expect(worker.terminated).toBe(true);
    expect(original[0]!).toEqual(originalCopy);
    expect(analysis.integratedLufs).toBeCloseTo(-23.01, 1);
    expect(analysis.gain).toBeCloseTo(10 ** (7 / 20), 1);
  });

  it("terminates the worker and settles with unity on cancel or abort", async () => {
    const sampleRate = 48000;
    const buffer = createFakeBuffer(createToneChannels(sampleRate, 2, 0.1), sampleRate);

    const worker = new FakeWorker();
    worker.mode = "hang";
    const task = startLoudnessAnalysis(buffer, {
      createWorker: () => worker as unknown as Worker,
    });
    expect(worker.posted).toHaveLength(1);
    task.cancel();
    expect(worker.terminated).toBe(true);
    await expect(task.promise).resolves.toEqual({
      integratedLufs: null,
      truePeakDbtp: null,
      gain: UNITY_GAIN,
    });

    const abortedWorker = new FakeWorker();
    abortedWorker.mode = "hang";
    const controller = new AbortController();
    const abortedTask = startLoudnessAnalysis(buffer, {
      createWorker: () => abortedWorker as unknown as Worker,
      signal: controller.signal,
    });
    controller.abort();
    expect(abortedWorker.terminated).toBe(true);
    await expect(abortedTask.promise).resolves.toMatchObject({ gain: UNITY_GAIN });

    let created = 0;
    const preAborted = startLoudnessAnalysis(buffer, {
      createWorker: () => {
        created += 1;
        return abortedWorker as unknown as Worker;
      },
      signal: AbortSignal.abort(),
    });
    expect(created).toBe(0);
    await expect(preAborted.promise).resolves.toMatchObject({ gain: UNITY_GAIN });
  });

  it("skips workers and analysis for unsupported channel layouts", async () => {
    const sampleRate = 48000;
    const buffer = createFakeBuffer(createToneChannels(sampleRate, 1, 0.1, 3), sampleRate);
    let created = 0;
    const task = startLoudnessAnalysis(buffer, {
      createWorker: () => {
        created += 1;
        return new FakeWorker() as unknown as Worker;
      },
    });
    await expect(task.promise).resolves.toEqual({
      integratedLufs: null,
      truePeakDbtp: null,
      gain: UNITY_GAIN,
    });
    expect(created).toBe(0);
  });

  it("falls back when a worker returns an invalid payload", async () => {
    const sampleRate = 48000;
    const buffer = createFakeBuffer(createToneChannels(sampleRate, 2, 0.1), sampleRate);
    const worker = new FakeWorker();
    worker.mode = "invalid";
    let yields = 0;
    const task = startLoudnessAnalysis(buffer, {
      createWorker: () => worker as unknown as Worker,
      yieldToMainThread: () => {
        yields += 1;
      },
    });
    const analysis = await task.promise;
    expect(worker.terminated).toBe(true);
    expect(analysis.integratedLufs).toBeCloseTo(-23.01, 1);
    expect(yields).toBeGreaterThan(0);
  });
});
