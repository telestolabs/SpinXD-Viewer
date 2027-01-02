export const LOUDNESS_TARGET_LUFS = -16;
export const TRUE_PEAK_CEILING_DBTP = -1;
export const UNITY_GAIN = 1;
export const LOUDNESS_ABSOLUTE_GATE_LUFS = -70;
export const LOUDNESS_RELATIVE_GATE_LU = 10;

const LOUDNESS_OFFSET = -0.691;
const HOP_SECONDS = 0.1;
const BLOCK_HOPS = 4;
const TRUE_PEAK_HALF_TAPS = 12;
const TRUE_PEAK_KAISER_BETA = 7;

export interface LoudnessAnalysis {
  integratedLufs: number | null;
  truePeakDbtp: number | null;
  gain: number;
}

export interface LoudnessAnalysisOptions {
  yieldToMainThread?: () => void | Promise<void>;
  shouldCancel?: () => boolean;
}

interface BiquadCoefficients {
  b0: number;
  b1: number;
  b2: number;
  a1: number;
  a2: number;
}

const buildTruePeakWeights = (): readonly Float64Array[] => {
  const taps = TRUE_PEAK_HALF_TAPS;
  const length = 4 * taps + 1;
  const center = 2 * taps;
  const i0 = (value: number): number => {
    let sum = 1;
    let term = 1;
    for (let k = 1; k < 32; k += 1) {
      term *= (value / (2 * k)) ** 2;
      sum += term;
    }
    return sum;
  };
  const denominator = i0(TRUE_PEAK_KAISER_BETA);
  const prototype = new Float64Array(length);
  for (let index = 0; index < length; index += 1) {
    const x = (index - center) / 4;
    const sinc = x === 0 ? 1 : Math.sin(Math.PI * x) / (Math.PI * x);
    const position = (2 * index) / (length - 1) - 1;
    const window =
      i0(TRUE_PEAK_KAISER_BETA * Math.sqrt(Math.max(0, 1 - position * position))) / denominator;
    prototype[index] = sinc * window;
  }
  const phases: Float64Array[] = [];
  for (let phase = 1; phase <= 3; phase += 1) {
    const weights = new Float64Array(taps);
    for (let tap = 0; tap < taps; tap += 1) {
      const d = -taps / 2 + tap;
      weights[tap] = prototype[center + 4 * d + phase]!;
    }
    phases.push(weights);
  }
  return phases;
};

const TRUE_PEAK_WEIGHTS = buildTruePeakWeights();
const TRUE_PEAK_FUTURE = 6;
const TRUE_PEAK_PAST = 5;

const kWeightingCoefficients = (
  sampleRate: number,
): readonly [BiquadCoefficients, BiquadCoefficients] => {
  const shelfFrequency = 1681.974450955533;
  const shelfGain = 3.999843853973347;
  const shelfQ = 0.7071752369554196;
  const shelfK = Math.tan((Math.PI * shelfFrequency) / sampleRate);
  const vh = 10 ** (shelfGain / 20);
  const vb = vh ** 0.4996667741545416;
  const shelfA0 = 1 + shelfK / shelfQ + shelfK * shelfK;
  const shelf: BiquadCoefficients = {
    b0: (vh + (vb * shelfK) / shelfQ + shelfK * shelfK) / shelfA0,
    b1: (2 * (shelfK * shelfK - vh)) / shelfA0,
    b2: (vh - (vb * shelfK) / shelfQ + shelfK * shelfK) / shelfA0,
    a1: (2 * (shelfK * shelfK - 1)) / shelfA0,
    a2: (1 - shelfK / shelfQ + shelfK * shelfK) / shelfA0,
  };

  const highPassFrequency = 38.13547087602444;
  const highPassQ = 0.5003270373238773;
  const highPassK = Math.tan((Math.PI * highPassFrequency) / sampleRate);
  const highPassA0 = 1 + highPassK / highPassQ + highPassK * highPassK;
  const highPass: BiquadCoefficients = {
    b0: 1,
    b1: -2,
    b2: 1,
    a1: (2 * (highPassK * highPassK - 1)) / highPassA0,
    a2: (1 - highPassK / highPassQ + highPassK * highPassK) / highPassA0,
  };
  return [shelf, highPass];
};

const isValidLayout = (channels: readonly Float32Array[], sampleRate: number): boolean => {
  if (!Number.isFinite(sampleRate) || sampleRate <= 0) return false;
  if (!Array.isArray(channels)) return false;
  const list = channels as readonly Float32Array[];
  if (list.length < 1 || list.length > 2) return false;
  const first = list[0];
  if (!(first instanceof Float32Array)) return false;
  const length = first.length;
  if (length <= 0) return false;
  return list.every((channel) => channel instanceof Float32Array && channel.length === length);
};

const finishIntegratedLoudness = (
  segmentSums: Float64Array,
  blockSamples: number,
): number | null => {
  const blockCount = segmentSums.length - BLOCK_HOPS + 1;
  if (blockCount < 1) return null;
  const blockEnergy = new Float64Array(blockCount);
  const blockLoudness = new Float64Array(blockCount);
  for (let block = 0; block < blockCount; block += 1) {
    let energy = 0;
    for (let hop = 0; hop < BLOCK_HOPS; hop += 1) {
      energy += segmentSums[block + hop]!;
    }
    blockEnergy[block] = energy;
    const meanSquare = energy / blockSamples;
    blockLoudness[block] =
      meanSquare > 0 ? LOUDNESS_OFFSET + 10 * Math.log10(meanSquare) : Number.NEGATIVE_INFINITY;
  }

  let absoluteEnergy = 0;
  let absoluteCount = 0;
  for (let block = 0; block < blockCount; block += 1) {
    const loudness = blockLoudness[block]!;
    if (loudness > LOUDNESS_ABSOLUTE_GATE_LUFS) {
      absoluteEnergy += blockEnergy[block]!;
      absoluteCount += 1;
    }
  }
  if (absoluteCount === 0) return null;
  const absoluteMeanSquare = absoluteEnergy / absoluteCount / blockSamples;
  const relativeThreshold =
    LOUDNESS_OFFSET + 10 * Math.log10(absoluteMeanSquare) - LOUDNESS_RELATIVE_GATE_LU;

  let relativeEnergy = 0;
  let relativeCount = 0;
  for (let block = 0; block < blockCount; block += 1) {
    const loudness = blockLoudness[block]!;
    if (loudness > LOUDNESS_ABSOLUTE_GATE_LUFS && loudness > relativeThreshold) {
      relativeEnergy += blockEnergy[block]!;
      relativeCount += 1;
    }
  }
  if (relativeCount === 0) return null;
  const integrated =
    LOUDNESS_OFFSET + 10 * Math.log10(relativeEnergy / relativeCount / blockSamples);
  return Number.isFinite(integrated) ? integrated : null;
};

class LoudnessAnalysisJob {
  private readonly channels: readonly Float32Array[];
  private readonly layoutValid: boolean;
  private readonly length: number;
  private readonly hop: number;
  private readonly usableSamples: number;
  private readonly segmentCount: number;
  private readonly blockSamples: number;
  private readonly segmentSums: Float64Array;
  private readonly includeIntegrated: boolean;
  private readonly includeTruePeak: boolean;
  private readonly interiorStart: number;
  private readonly interiorEnd: number;
  private readonly shelf: BiquadCoefficients | null;
  private readonly highPass: BiquadCoefficients | null;
  private phase: "weighting" | "peak" | "done";
  private integratedLufs: number | null = null;
  private truePeakDbtp: number | null = null;
  private truePeakLinear = 0;
  private weightChannel = 0;
  private weightSample = 0;
  private weightSegment = 0;
  private weightAccum = 0;
  private shelfZ1 = 0;
  private shelfZ2 = 0;
  private highPassZ1 = 0;
  private highPassZ2 = 0;
  private peakChannel = 0;
  private peakSample = 0;
  private peakChannelStarted = false;

  constructor(
    channels: readonly Float32Array[],
    sampleRate: number,
    includeIntegrated: boolean,
    includeTruePeak: boolean,
  ) {
    this.channels = channels;
    this.includeIntegrated = includeIntegrated;
    this.includeTruePeak = includeTruePeak;
    this.layoutValid = isValidLayout(channels, sampleRate);
    this.length = this.layoutValid ? (channels[0]?.length ?? 0) : 0;
    this.hop = Math.max(1, Math.round(sampleRate * HOP_SECONDS));
    this.blockSamples = this.hop * BLOCK_HOPS;
    this.segmentCount = this.layoutValid ? Math.floor(this.length / this.hop) : 0;
    this.usableSamples = this.segmentCount * this.hop;
    this.segmentSums = new Float64Array(Math.max(0, this.segmentCount));
    const coefficients = this.layoutValid
      ? kWeightingCoefficients(sampleRate)
      : ([null, null] as const);
    [this.shelf, this.highPass] = coefficients;
    this.interiorStart =
      this.length > TRUE_PEAK_PAST + TRUE_PEAK_FUTURE ? TRUE_PEAK_PAST : this.length;
    this.interiorEnd =
      this.length > TRUE_PEAK_PAST + TRUE_PEAK_FUTURE
        ? this.length - TRUE_PEAK_FUTURE
        : this.length;

    if (
      this.layoutValid &&
      includeIntegrated &&
      this.segmentCount >= BLOCK_HOPS &&
      this.usableSamples >= this.blockSamples
    ) {
      this.phase = "weighting";
    } else if (this.layoutValid && includeTruePeak && this.length > 0) {
      this.phase = "peak";
    } else {
      this.phase = "done";
    }
  }

  advance(sampleBudget = Number.POSITIVE_INFINITY): boolean {
    let remaining = sampleBudget;
    if (remaining <= 0) return this.phase === "done";
    while (remaining > 0 && this.phase !== "done") {
      if (this.phase === "weighting") {
        const used = this.advanceWeighting(remaining);
        remaining -= used;
        if (this.weightChannel >= this.channels.length) {
          this.finishWeighting();
        } else if (used === 0) {
          break;
        }
      } else {
        const used = this.advancePeak(remaining);
        remaining -= used;
        if (this.peakChannel >= this.channels.length) {
          this.finishPeak();
        } else if (used === 0) {
          break;
        }
      }
    }
    return this.phase === "done";
  }

  result(): LoudnessAnalysis {
    const integratedLufs = this.includeIntegrated ? this.integratedLufs : null;
    const truePeakDbtp = this.includeTruePeak ? this.truePeakDbtp : null;
    return {
      integratedLufs,
      truePeakDbtp,
      gain: calculateNormalisationGain(integratedLufs, truePeakDbtp),
    };
  }

  private advanceWeighting(budget: number): number {
    if (!this.shelf || !this.highPass) return budget;
    const shelf = this.shelf;
    const highPass = this.highPass;
    let remaining = budget;
    let used = 0;
    while (remaining > 0 && this.weightChannel < this.channels.length) {
      const channel = this.channels[this.weightChannel]!;
      const target = Math.min(this.usableSamples, this.weightSample + remaining);
      let sample = this.weightSample;
      let z1 = this.shelfZ1;
      let z2 = this.shelfZ2;
      let h1 = this.highPassZ1;
      let h2 = this.highPassZ2;
      let segment = this.weightSegment;
      let accum = this.weightAccum;
      while (sample < target) {
        const segmentEnd = Math.min(target, (segment + 1) * this.hop);
        for (; sample < segmentEnd; sample += 1) {
          const input = channel[sample]!;
          const shelfOut = shelf.b0 * input + z1;
          z1 = shelf.b1 * input - shelf.a1 * shelfOut + z2;
          z2 = shelf.b2 * input - shelf.a2 * shelfOut;
          const highPassOut = highPass.b0 * shelfOut + h1;
          h1 = highPass.b1 * shelfOut - highPass.a1 * highPassOut + h2;
          h2 = highPass.b2 * shelfOut - highPass.a2 * highPassOut;
          accum += highPassOut * highPassOut;
        }
        if (sample === (segment + 1) * this.hop) {
          this.segmentSums[segment] = (this.segmentSums[segment] ?? 0) + accum;
          accum = 0;
          segment += 1;
        }
      }
      used += target - this.weightSample;
      remaining -= target - this.weightSample;
      this.weightSample = sample;
      this.weightSegment = segment;
      this.weightAccum = accum;
      this.shelfZ1 = z1;
      this.shelfZ2 = z2;
      this.highPassZ1 = h1;
      this.highPassZ2 = h2;
      if (this.weightSample >= this.usableSamples) {
        this.weightChannel += 1;
        this.weightSample = 0;
        this.weightSegment = 0;
        this.weightAccum = 0;
        this.shelfZ1 = 0;
        this.shelfZ2 = 0;
        this.highPassZ1 = 0;
        this.highPassZ2 = 0;
      }
    }
    return used;
  }

  private finishWeighting(): void {
    this.integratedLufs = finishIntegratedLoudness(this.segmentSums, this.blockSamples);
    if (this.includeTruePeak && this.layoutValid && this.length > 0) {
      this.phase = "peak";
    } else {
      this.phase = "done";
    }
  }

  private advancePeak(budget: number): number {
    let remaining = budget;
    let used = 0;
    while (remaining > 0 && this.peakChannel < this.channels.length) {
      const channel = this.channels[this.peakChannel]!;
      if (!this.peakChannelStarted) {
        let edgePeak = this.truePeakLinear;
        for (let index = 0; index < this.interiorStart; index += 1) {
          const value = Math.abs(channel[index]!);
          if (value > edgePeak) edgePeak = value;
        }
        for (let index = this.interiorEnd; index < this.length; index += 1) {
          const value = Math.abs(channel[index]!);
          if (value > edgePeak) edgePeak = value;
        }
        this.truePeakLinear = edgePeak;
        this.peakChannelStarted = true;
      }
      const target = Math.min(this.interiorEnd, this.peakSample + remaining);
      let max = this.truePeakLinear;
      const weights1 = TRUE_PEAK_WEIGHTS[0]!;
      const weights2 = TRUE_PEAK_WEIGHTS[1]!;
      const weights3 = TRUE_PEAK_WEIGHTS[2]!;
      for (let index = this.peakSample; index < target; index += 1) {
        const samplePeak = Math.abs(channel[index]!);
        if (samplePeak > max) max = samplePeak;
        let phase1 = 0;
        let phase2 = 0;
        let phase3 = 0;
        for (let tap = 0; tap < TRUE_PEAK_HALF_TAPS; tap += 1) {
          const input = channel[index + TRUE_PEAK_FUTURE - tap]!;
          phase1 += input * weights1[tap]!;
          phase2 += input * weights2[tap]!;
          phase3 += input * weights3[tap]!;
        }
        const value1 = Math.abs(phase1);
        if (value1 > max) max = value1;
        const value2 = Math.abs(phase2);
        if (value2 > max) max = value2;
        const value3 = Math.abs(phase3);
        if (value3 > max) max = value3;
      }
      used += target - this.peakSample;
      remaining -= target - this.peakSample;
      this.peakSample = target;
      this.truePeakLinear = max;
      if (this.peakSample >= this.interiorEnd) {
        this.peakChannel += 1;
        this.peakSample = 0;
        this.peakChannelStarted = false;
      }
    }
    return used;
  }

  private finishPeak(): void {
    this.truePeakDbtp = this.truePeakLinear > 0 ? 20 * Math.log10(this.truePeakLinear) : -Infinity;
    this.phase = "done";
  }
}

export const calculateNormalisationGain = (
  integratedLufs: number | null | undefined,
  truePeakDbtp: number | null | undefined,
): number => {
  if (typeof integratedLufs !== "number" || !Number.isFinite(integratedLufs)) {
    return UNITY_GAIN;
  }
  if (typeof truePeakDbtp !== "number" || !Number.isFinite(truePeakDbtp)) {
    return UNITY_GAIN;
  }
  const targetGain = 10 ** ((LOUDNESS_TARGET_LUFS - integratedLufs) / 20);
  if (!Number.isFinite(targetGain) || targetGain <= 0) return UNITY_GAIN;
  if (targetGain <= 1) return targetGain;
  const peakCap = 10 ** ((TRUE_PEAK_CEILING_DBTP - truePeakDbtp) / 20);
  const gain = Math.min(targetGain, peakCap);
  return Number.isFinite(gain) && gain > 0 ? gain : UNITY_GAIN;
};

export const measureIntegratedLoudness = (
  channels: readonly Float32Array[],
  sampleRate: number,
): number | null => {
  const job = new LoudnessAnalysisJob(channels, sampleRate, true, false);
  while (!job.advance()) {
    // run to completion
  }
  return job.result().integratedLufs;
};

export const measureTruePeak = (
  channels: readonly Float32Array[],
  sampleRate: number,
): number | null => {
  const job = new LoudnessAnalysisJob(channels, sampleRate, false, true);
  while (!job.advance()) {
    // run to completion
  }
  return job.result().truePeakDbtp;
};

export const analyseLoudness = (
  channels: readonly Float32Array[],
  sampleRate: number,
): LoudnessAnalysis => {
  const job = new LoudnessAnalysisJob(channels, sampleRate, true, true);
  while (!job.advance()) {
    // run to completion
  }
  return job.result();
};

const YIELD_CHUNK_SAMPLES = 131072;

export const analyseLoudnessAsync = async (
  channels: readonly Float32Array[],
  sampleRate: number,
  options: LoudnessAnalysisOptions = {},
): Promise<LoudnessAnalysis> => {
  const job = new LoudnessAnalysisJob(channels, sampleRate, true, true);
  while (!job.advance(YIELD_CHUNK_SAMPLES)) {
    if (options.shouldCancel?.()) {
      return { integratedLufs: null, truePeakDbtp: null, gain: UNITY_GAIN };
    }
    if (options.yieldToMainThread) {
      await options.yieldToMainThread();
      if (options.shouldCancel?.()) {
        return { integratedLufs: null, truePeakDbtp: null, gain: UNITY_GAIN };
      }
    }
  }
  if (options.shouldCancel?.()) {
    return { integratedLufs: null, truePeakDbtp: null, gain: UNITY_GAIN };
  }
  return job.result();
};
