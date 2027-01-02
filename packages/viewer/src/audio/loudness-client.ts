import LoudnessWorker from "./loudness.worker?worker&inline";

import { UNITY_GAIN, analyseLoudnessAsync, type LoudnessAnalysis } from "./loudness.js";

export interface LoudnessAnalysisBuffer {
  readonly numberOfChannels: number;
  readonly sampleRate: number;
  getChannelData(channel: number): Float32Array;
}

export interface LoudnessAnalysisTask {
  promise: Promise<LoudnessAnalysis>;
  cancel(): void;
}

export interface StartLoudnessAnalysisOptions {
  signal?: AbortSignal;
  createWorker?: () => Worker;
  yieldToMainThread?: () => void | Promise<void>;
}

const unityAnalysis = (): LoudnessAnalysis => ({
  integratedLufs: null,
  truePeakDbtp: null,
  gain: UNITY_GAIN,
});

const copyChannels = (buffer: LoudnessAnalysisBuffer): Float32Array[] => {
  const channels: Float32Array[] = [];
  for (let channel = 0; channel < buffer.numberOfChannels; channel += 1) {
    channels.push(buffer.getChannelData(channel).slice());
  }
  return channels;
};

const yieldToMainThread = (): Promise<void> =>
  new Promise((resolve) => {
    if (typeof setTimeout === "function") {
      setTimeout(resolve, 0);
    } else {
      resolve();
    }
  });

const isLoudnessAnalysis = (value: unknown): value is LoudnessAnalysis => {
  if (typeof value !== "object" || value === null) return false;
  const record = value as Record<string, unknown>;
  const validLoudness =
    record.integratedLufs === null ||
    (typeof record.integratedLufs === "number" && Number.isFinite(record.integratedLufs));
  const validPeak =
    record.truePeakDbtp === null ||
    record.truePeakDbtp === -Infinity ||
    (typeof record.truePeakDbtp === "number" && Number.isFinite(record.truePeakDbtp));
  const validGain = typeof record.gain === "number" && Number.isFinite(record.gain);
  return validLoudness && validPeak && validGain;
};

export const startLoudnessAnalysis = (
  buffer: LoudnessAnalysisBuffer,
  options: StartLoudnessAnalysisOptions = {},
): LoudnessAnalysisTask => {
  let settled = false;
  let cancelled = false;
  let fallbackStarted = false;
  let worker: Worker | null = null;
  let abortListener: (() => void) | null = null;
  let resolvePromise: (analysis: LoudnessAnalysis) => void = () => undefined;
  const promise = new Promise<LoudnessAnalysis>((resolve) => {
    resolvePromise = resolve;
  });

  const releaseWorker = (): void => {
    const current = worker;
    worker = null;
    if (!current) return;
    current.onmessage = null;
    current.onerror = null;
    current.onmessageerror = null;
    try {
      current.terminate();
    } catch (error) {
      void error;
    }
  };

  const removeAbortListener = (): void => {
    if (abortListener && options.signal) {
      options.signal.removeEventListener("abort", abortListener);
    }
    abortListener = null;
  };

  const finish = (analysis: LoudnessAnalysis): void => {
    if (settled) return;
    settled = true;
    releaseWorker();
    removeAbortListener();
    resolvePromise(analysis);
  };

  const cancel = (): void => {
    cancelled = true;
    if (settled) return;
    finish(unityAnalysis());
  };

  if (options.signal?.aborted) {
    cancel();
    return { promise, cancel };
  }
  if (options.signal) {
    abortListener = () => cancel();
    options.signal.addEventListener("abort", abortListener, { once: true });
  }

  const channelsCount = buffer.numberOfChannels;
  if (
    !Number.isFinite(buffer.sampleRate) ||
    buffer.sampleRate <= 0 ||
    (channelsCount !== 1 && channelsCount !== 2)
  ) {
    finish(unityAnalysis());
    return { promise, cancel };
  }

  const runFallback = (): void => {
    if (cancelled || settled || fallbackStarted) return;
    fallbackStarted = true;
    let channels: Float32Array[];
    try {
      channels = copyChannels(buffer);
    } catch {
      finish(unityAnalysis());
      return;
    }
    void analyseLoudnessAsync(channels, buffer.sampleRate, {
      yieldToMainThread: options.yieldToMainThread ?? yieldToMainThread,
      shouldCancel: () => cancelled,
    })
      .then((analysis) => {
        if (!cancelled) finish(analysis);
      })
      .catch(() => {
        if (!cancelled) finish(unityAnalysis());
      });
  };

  const startWorker = (): boolean => {
    let created: Worker | null = null;
    try {
      const factory = options.createWorker ?? (() => new LoudnessWorker());
      created = factory();
      worker = created;
      const channels = copyChannels(buffer);
      const transfer = channels.map((channel) => channel.buffer);
      created.onmessage = (event: MessageEvent<{ analysis?: unknown }>) => {
        if (worker !== created || settled) return;
        const analysis = event.data?.analysis;
        if (isLoudnessAnalysis(analysis)) {
          finish(analysis);
          return;
        }
        releaseWorker();
        runFallback();
      };
      created.onerror = (event: ErrorEvent) => {
        event.preventDefault?.();
        if (worker !== created || settled) return;
        releaseWorker();
        runFallback();
      };
      created.onmessageerror = () => {
        if (worker !== created || settled) return;
        releaseWorker();
        runFallback();
      };
      created.postMessage({ channels, sampleRate: buffer.sampleRate }, transfer);
      return true;
    } catch {
      if (created && worker === created) {
        releaseWorker();
      }
      return false;
    }
  };

  if (!startWorker()) {
    runFallback();
  }

  return { promise, cancel };
};
