import { describe, expect, it } from "vitest";

import {
  LOUDNESS_TARGET_LUFS,
  TRUE_PEAK_CEILING_DBTP,
  UNITY_GAIN,
  analyseLoudness,
  analyseLoudnessAsync,
  calculateNormalisationGain,
  measureIntegratedLoudness,
  measureTruePeak,
} from "../../src/audio/loudness.js";

const createTone = (
  sampleRate: number,
  seconds: number,
  frequency: number,
  peakAmplitude: number,
  channels = 1,
  phase = 0,
): Float32Array[] => {
  const frames = Math.round(sampleRate * seconds);
  const data = Array.from({ length: channels }, () => new Float32Array(frames));
  for (let channel = 0; channel < channels; channel += 1) {
    const samples = data[channel]!;
    for (let frame = 0; frame < frames; frame += 1) {
      samples[frame] =
        peakAmplitude * Math.sin((2 * Math.PI * frequency * frame) / sampleRate + phase);
    }
  }
  return data;
};

const silence = (sampleRate: number, seconds: number, channels = 1): Float32Array[] =>
  Array.from({ length: channels }, () => new Float32Array(Math.round(sampleRate * seconds)));

const amplitudeForDbfs = (dbfs: number): number => 10 ** (dbfs / 20);

describe("BS.1770 integrated loudness", () => {
  it.each([44100, 48000, 96000])(
    "measures a calibrated 997 Hz mono tone at %i Hz as -23 LUFS",
    (sampleRate) => {
      const channels = createTone(sampleRate, 4, 997, amplitudeForDbfs(-20));
      const loudness = measureIntegratedLoudness(channels, sampleRate);
      expect(loudness).not.toBeNull();
      expect(loudness!).toBeCloseTo(-23.01, 1);
    },
  );

  it.each([44100, 48000, 96000])(
    "measures a calibrated 1 kHz stereo tone at %i Hz as -23 LUFS",
    (sampleRate) => {
      const channels = createTone(sampleRate, 4, 1000, amplitudeForDbfs(-23), 2);
      const loudness = measureIntegratedLoudness(channels, sampleRate);
      expect(loudness).not.toBeNull();
      expect(loudness!).toBeCloseTo(-23, 1);
    },
  );

  it("sums channel energy for stereo and applies absolute and relative gates", () => {
    const sampleRate = 48000;
    const mono = createTone(sampleRate, 4, 997, amplitudeForDbfs(-20));
    const stereo = createTone(sampleRate, 4, 997, amplitudeForDbfs(-20), 2);
    const monoLoudness = measureIntegratedLoudness(mono, sampleRate);
    const stereoLoudness = measureIntegratedLoudness(stereo, sampleRate);
    expect(monoLoudness).not.toBeNull();
    expect(stereoLoudness).not.toBeNull();
    expect(stereoLoudness! - monoLoudness!).toBeCloseTo(10 * Math.log10(2), 2);

    const loudFrames = Math.round(sampleRate * 5);
    const totalFrames = Math.round(sampleRate * 10);
    const gated = new Float32Array(totalFrames);
    const loud = createTone(sampleRate, 5, 997, amplitudeForDbfs(-15))[0]!;
    const quiet = createTone(sampleRate, 5, 997, amplitudeForDbfs(-45))[0]!;
    gated.set(loud, 0);
    gated.set(quiet, loudFrames);
    const gatedLoudness = measureIntegratedLoudness([gated], sampleRate);
    const loudOnly = measureIntegratedLoudness([loud], sampleRate);
    expect(gatedLoudness).not.toBeNull();
    expect(loudOnly).not.toBeNull();
    expect(gatedLoudness!).toBeGreaterThan(-19);
    expect(gatedLoudness! - loudOnly!).toBeLessThan(0.6);
  });

  it("returns no measurement for silence, short clips and unsupported layouts", () => {
    const sampleRate = 48000;
    expect(measureIntegratedLoudness(silence(sampleRate, 2), sampleRate)).toBeNull();
    expect(
      measureIntegratedLoudness(createTone(sampleRate, 2, 997, amplitudeForDbfs(-80)), sampleRate),
    ).toBeNull();
    expect(
      measureIntegratedLoudness(
        createTone(sampleRate, 0.2, 997, amplitudeForDbfs(-20)),
        sampleRate,
      ),
    ).toBeNull();
    expect(
      measureIntegratedLoudness(
        createTone(sampleRate, 1, 997, amplitudeForDbfs(-20), 3),
        sampleRate,
      ),
    ).toBeNull();
    expect(measureIntegratedLoudness([], sampleRate)).toBeNull();
    expect(
      measureIntegratedLoudness(createTone(sampleRate, 1, 997, amplitudeForDbfs(-20)), 0),
    ).toBeNull();
    expect(
      measureIntegratedLoudness([new Float32Array(10), new Float32Array(12)], sampleRate),
    ).toBeNull();
  });
});

describe("true peak and peak-safe loudness gain", () => {
  it("oversamples to find inter-sample peaks", () => {
    const sampleRate = 48000;
    const amplitude = 0.8;
    const channels = createTone(sampleRate, 2, 12000, amplitude, 1, Math.PI / 4);
    const samplePeak = Math.max(...Array.from(channels[0]!, Math.abs));
    expect(samplePeak).toBeCloseTo(amplitude / Math.SQRT2, 4);
    const truePeak = measureTruePeak(channels, sampleRate);
    expect(truePeak).not.toBeNull();
    expect(truePeak!).toBeCloseTo(20 * Math.log10(amplitude), 1);
    expect(truePeak!).toBeGreaterThan(20 * Math.log10(samplePeak) + 2);
  });

  it("handles silence, invalid layouts and short clips", () => {
    const sampleRate = 48000;
    expect(measureTruePeak(silence(sampleRate, 1), sampleRate)).toBe(-Infinity);
    expect(measureTruePeak([], sampleRate)).toBeNull();
    expect(measureTruePeak(createTone(sampleRate, 1, 997, 0.5, 3), sampleRate)).toBeNull();
    const short = measureTruePeak(createTone(sampleRate, 0.05, 997, 0.5), sampleRate);
    expect(short).not.toBeNull();
    expect(short!).toBeCloseTo(20 * Math.log10(0.5), 1);
  });

  it("targets -16 LUFS and caps positive gain at -1 dBTP while leaving attenuation uncapped", () => {
    expect(LOUDNESS_TARGET_LUFS).toBe(-16);
    expect(TRUE_PEAK_CEILING_DBTP).toBe(-1);

    const uncappedBoost = calculateNormalisationGain(-23, -20);
    expect(uncappedBoost).toBeCloseTo(10 ** (7 / 20), 6);

    const peakCappedBoost = calculateNormalisationGain(-23, -3);
    expect(peakCappedBoost).toBeCloseTo(10 ** (2 / 20), 6);
    expect(peakCappedBoost).toBeLessThan(uncappedBoost);

    const attenuation = calculateNormalisationGain(-10, -1.5);
    expect(attenuation).toBeCloseTo(10 ** (-6 / 20), 6);
    expect(attenuation).toBeLessThan(1);

    const overCeiling = calculateNormalisationGain(-23, 0);
    expect(overCeiling).toBeCloseTo(10 ** (-1 / 20), 6);

    expect(calculateNormalisationGain(null, -20)).toBe(UNITY_GAIN);
    expect(calculateNormalisationGain(undefined, -20)).toBe(UNITY_GAIN);
    expect(calculateNormalisationGain(-23, null)).toBe(UNITY_GAIN);
    expect(calculateNormalisationGain(Number.NaN, -20)).toBe(UNITY_GAIN);
    expect(calculateNormalisationGain(-23, -Infinity)).toBe(UNITY_GAIN);
  });

  it("analyses audio and gives unity gain for silence, short or invalid input", () => {
    const sampleRate = 48000;
    const tone = createTone(sampleRate, 2, 997, amplitudeForDbfs(-20));
    const analysis = analyseLoudness(tone, sampleRate);
    expect(analysis.integratedLufs).toBeCloseTo(-23.01, 1);
    expect(analysis.truePeakDbtp).toBeCloseTo(-20, 1);
    expect(analysis.gain).toBeCloseTo(10 ** (7 / 20), 1);

    const quiet = analyseLoudness(
      createTone(sampleRate, 2, 997, amplitudeForDbfs(-35)),
      sampleRate,
    );
    expect(quiet.gain).toBeGreaterThan(1);

    expect(analyseLoudness(silence(sampleRate, 2), sampleRate).gain).toBe(UNITY_GAIN);

    const short = analyseLoudness(createTone(sampleRate, 0.1, 997, 0.5), sampleRate);
    expect(short.integratedLufs).toBeNull();
    expect(short.gain).toBe(UNITY_GAIN);

    const invalid = analyseLoudness(createTone(sampleRate, 1, 997, 0.5, 3), sampleRate);
    expect(invalid).toEqual({ integratedLufs: null, truePeakDbtp: null, gain: UNITY_GAIN });
  });

  it("yields during async analysis and supports cancellation", async () => {
    const sampleRate = 48000;
    const channels = createTone(sampleRate, 4, 997, amplitudeForDbfs(-20));
    let yields = 0;
    const asyncAnalysis = await analyseLoudnessAsync(channels, sampleRate, {
      yieldToMainThread: () => {
        yields += 1;
      },
    });
    expect(asyncAnalysis.integratedLufs).toBeCloseTo(-23.01, 1);
    expect(asyncAnalysis.gain).toBeCloseTo(10 ** (7 / 20), 1);
    expect(yields).toBeGreaterThan(0);

    let checks = 0;
    const cancelled = await analyseLoudnessAsync(channels, sampleRate, {
      yieldToMainThread: () => undefined,
      shouldCancel: () => {
        checks += 1;
        return checks > 1;
      },
    });
    expect(cancelled).toEqual({ integratedLufs: null, truePeakDbtp: null, gain: UNITY_GAIN });
  });
});
