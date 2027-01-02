import { UNITY_GAIN, analyseLoudness, type LoudnessAnalysis } from "./loudness.js";

interface LoudnessWorkerRequest {
  channels: Float32Array[];
  sampleRate: number;
}

interface LoudnessWorkerResponse {
  analysis: LoudnessAnalysis;
}

interface LoudnessWorkerScope {
  onmessage: ((event: MessageEvent<LoudnessWorkerRequest>) => void) | null;
  postMessage(message: LoudnessWorkerResponse): void;
}

const scope = self as unknown as LoudnessWorkerScope;

scope.onmessage = (event) => {
  let analysis: LoudnessAnalysis;
  try {
    analysis = analyseLoudness(event.data.channels, event.data.sampleRate);
  } catch {
    analysis = { integratedLufs: null, truePeakDbtp: null, gain: UNITY_GAIN };
  }
  scope.postMessage({ analysis });
};
