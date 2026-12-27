import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { readSrtb, validateTimeline, writeSrtb } from "../packages/chart/dist/index.js";

const rootDir = join(dirname(fileURLToPath(import.meta.url)), "..");
const outputDir = join(rootDir, "apps/site/public/demo");
mkdirSync(outputDir, { recursive: true });

const DURATION = 20;
const BPM_BEAT = 0.5;

const createSeededRandom = (seed) => {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let value = Math.imul(state ^ (state >>> 15), 1 | state);
    value ^= value + Math.imul(value ^ (value >>> 7), 61 | value);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
};

const renderAudio = () => {
  const sampleRate = 22050;
  const frames = Math.floor(DURATION * sampleRate);
  const mix = new Float32Array(frames);
  const random = createSeededRandom(0x6e62756c);

  const add = (start, length, fn) => {
    const startFrame = Math.floor(start * sampleRate);
    const lengthFrames = Math.floor(length * sampleRate);
    for (let offset = 0; offset < lengthFrames; offset += 1) {
      const index = startFrame + offset;
      if (index < 0 || index >= frames) continue;
      mix[index] += fn(offset / sampleRate, offset);
    }
  };

  const chords = [
    { bass: 110, tones: [110, 130.81, 164.81, 261.63] },
    { bass: 87.31, tones: [87.31, 110, 130.81, 220] },
    { bass: 65.41, tones: [130.81, 164.81, 196, 261.63] },
    { bass: 98, tones: [98, 123.47, 146.83, 246.94] },
  ];
  const progression = [0, 1, 2, 3, 0, 1, 2, 3, 0, 1];

  for (let bar = 0; bar < 10; bar += 1) {
    const barStart = bar * 2;
    const chord = chords[progression[bar] ?? 0];
    if (!chord) continue;

    // soft pad
    add(barStart, 2, (t) => {
      const envelope = Math.min(1, t / 0.25) * Math.min(1, (2 - t) / 0.35);
      let value = 0;
      for (const tone of chord.tones) {
        value +=
          Math.sin(2 * Math.PI * tone * t) * 0.5 + Math.sin(2 * Math.PI * tone * 1.004 * t) * 0.5;
      }
      return (value / chord.tones.length) * envelope * 0.11;
    });

    // eighth-note bass pulse
    for (let step = 0; step < 8; step += 1) {
      const time = barStart + step * 0.25;
      const frequency = chord.bass * (step % 2 === 0 ? 1 : 1.5);
      add(time, 0.22, (t) => {
        const envelope = Math.exp(-t * 14);
        const phase = 2 * Math.PI * frequency * t;
        return (Math.sin(phase) + Math.sin(phase * 2) * 0.22) * envelope * 0.2;
      });
    }

    // arpeggio lead
    for (let step = 0; step < 8; step += 1) {
      const time = barStart + step * 0.25;
      const tone = chord.tones[(step + (bar % 2)) % chord.tones.length] * 2;
      add(time, 0.2, (t) => {
        const envelope = Math.exp(-t * 16);
        const phase = 2 * Math.PI * tone * t;
        return (Math.sin(phase) * 0.75 + Math.sin(phase * 3) * 0.16) * envelope * 0.12;
      });
    }
  }

  // drums
  for (let beat = 0; beat < 40; beat += 1) {
    const time = beat * BPM_BEAT;
    if (beat % 4 === 0 || beat % 4 === 2) {
      add(time, 0.2, (t) => {
        const frequency = 125 * Math.exp(-t * 20) + 42;
        return Math.sin(2 * Math.PI * frequency * t) * Math.exp(-t * 22) * 0.45;
      });
    }
    if (beat % 4 === 1 || beat % 4 === 3) {
      add(time, 0.16, (t, sample) => {
        const noise = random() * 2 - 1;
        const body = Math.sin(2 * Math.PI * 190 * t) * 0.18;
        const bright = sample % 3 === 0 ? noise : -noise * 0.8;
        return (body + bright * 0.3) * Math.exp(-t * 32);
      });
    }
    for (const offset of [0.25, 0.375]) {
      const hatTime = time + offset;
      if (hatTime < DURATION) {
        add(hatTime, 0.06, (t) => {
          const noise = random() * 2 - 1;
          return noise * Math.exp(-t * 95) * 0.075;
        });
      }
    }
  }

  let peak = 0;
  for (let index = 0; index < frames; index += 1) {
    const time = index / sampleRate;
    const fade = Math.min(1, time / 0.04) * Math.min(1, (DURATION - time) / 0.5);
    mix[index] *= Math.max(0, fade);
    peak = Math.max(peak, Math.abs(mix[index]));
  }
  const gain = peak > 0.86 ? 0.86 / peak : 1;

  const dataSize = frames * 2;
  const buffer = Buffer.alloc(44 + dataSize);
  buffer.write("RIFF", 0);
  buffer.writeUInt32LE(36 + dataSize, 4);
  buffer.write("WAVE", 8);
  buffer.write("fmt ", 12);
  buffer.writeUInt32LE(16, 16);
  buffer.writeUInt16LE(1, 20);
  buffer.writeUInt16LE(1, 22);
  buffer.writeUInt32LE(sampleRate, 24);
  buffer.writeUInt32LE(sampleRate * 2, 28);
  buffer.writeUInt16LE(2, 32);
  buffer.writeUInt16LE(16, 34);
  buffer.write("data", 36);
  buffer.writeUInt32LE(dataSize, 40);
  for (let index = 0; index < frames; index += 1) {
    const sample = Math.max(-1, Math.min(1, (mix[index] ?? 0) * gain));
    buffer.writeInt16LE(Math.round(sample * 32767), 44 + index * 2);
  }
  return buffer;
};

const makeNotes = () => {
  const notes = [];
  const order = (kind) => {
    if (kind === "beat") return 0;
    if (["spinRight", "spinLeft", "scratch", "holdStart"].includes(kind)) return 1;
    if (["match", "tap", "holdPoint"].includes(kind)) return 2;
    if (["holdEnd", "spinEnd"].includes(kind)) return 3;
    if (kind === "beatRelease") return 4;
    return 5;
  };
  const push = (note) => {
    notes.push({ ...note, visible: true });
  };
  const match = (time, column, color) => push({ kind: "match", time, column, color });
  const tap = (time, column, color) => push({ kind: "tap", time, column, color });
  const beat = (time, pairId, duration) => {
    const note = { kind: "beat", time, column: 0, color: "blue" };
    if (pairId !== undefined) note.pairId = pairId;
    if (duration !== undefined) note.duration = duration;
    push(note);
  };
  const beatRelease = (time, pairId, release) =>
    push({ kind: "beatRelease", time, column: 0, color: "blue", pairId, release });
  const holdStart = (time, column, color, curve, duration, pairId) =>
    push({ kind: "holdStart", time, column, color, curve, duration, pairId });
  const holdPoint = (time, column, color, curve, pairId) =>
    push({ kind: "holdPoint", time, column, color, curve, pairId });
  const holdEnd = (time, column, color, release, pairId) =>
    push({ kind: "holdEnd", time, column, color, release, pairId });
  const spin = (kind, time, column, color, duration, end, pairId) => {
    const note = { kind, time, column, color, duration, end };
    if (pairId !== undefined) note.pairId = pairId;
    push(note);
  };
  const spinEnd = (time, column, color, pairId) =>
    push({ kind: "spinEnd", time, column, color, pairId });

  const sorted = () => [...notes].sort((a, b) => a.time - b.time || order(a.kind) - order(b.kind));

  return {
    notes,
    sorted,
    match,
    tap,
    beat,
    beatRelease,
    holdStart,
    holdPoint,
    holdEnd,
    spin,
    spinEnd,
  };
};

const createHard = () => {
  const n = makeNotes();
  n.beat(1.0);
  n.match(1.0, -2, "blue");
  n.tap(1.5, 2, "red");
  n.beat(2.0);
  n.match(2.0, 0, "blue");
  n.tap(2.5, -2, "red");
  n.holdStart(3.0, -2, "blue", "default", 0.75, "hold-1");
  n.beat(3.25);
  n.holdEnd(3.75, 1, "blue", false, "hold-1");
  n.tap(4.0, 2, "red");
  n.beat(4.5);
  n.spin("spinRight", 4.5, 2, "blue", 0.5, "explicit", "spin-1");
  n.beat(4.75);
  n.spinEnd(5.0, 2, "blue", "spin-1");
  n.match(5.25, 0, "red");
  n.beat(5.5);
  n.tap(5.5, 2, "blue");
  n.tap(6.0, -1, "red");
  n.spin("scratch", 6.25, 0, "blue", 0.5, "implicit");
  n.beat(6.5);
  n.match(7.0, 0, "blue");
  n.beat(7.0);
  n.holdStart(7.25, 0, "red", "curve-out", 0.75, "hold-2");
  n.holdPoint(7.5, 1, "red", "cosine", "hold-2");
  n.beat(7.75);
  n.holdEnd(8.0, 2, "red", true, "hold-2");
  n.beat(8.5, "beat-hold-1", 1.0);
  n.tap(8.75, -1, "blue");
  n.match(9.0, 1, "red");
  n.tap(9.25, 2, "blue");
  n.beatRelease(9.5, "beat-hold-1", true);
  n.tap(9.5, -2, "red");
  n.match(9.75, 0, "blue");
  n.holdStart(10.0, -2, "red", "curve-in", 1.0, "hold-3");
  n.holdPoint(10.5, 0, "red", "angular", "hold-3");
  n.beat(10.5);
  n.holdEnd(11.0, 2, "red", false, "hold-3");
  n.tap(11.25, 2, "blue");
  n.beat(11.5);
  n.spin("spinLeft", 11.5, -2, "blue", 0.5, "explicit", "spin-2");
  n.spinEnd(12.0, -2, "blue", "spin-2");
  n.beat(12.5);
  n.tap(12.5, 0, "blue");
  n.match(13.0, 2, "red");
  n.tap(13.5, -2, "blue");
  n.holdStart(14.0, 2, "blue", "linear", 0.75, "hold-4");
  n.beat(14.5);
  n.holdEnd(14.75, 0, "blue", true, "hold-4");
  n.tap(15.0, -2, "red");
  n.tap(15.5, 2, "blue");
  n.beat(16.0);
  n.match(16.0, 0, "blue");
  n.tap(16.5, -2, "red");
  n.spin("scratch", 17.0, 0, "blue", 0.5, "implicit");
  n.beat(17.25);
  n.match(17.75, 2, "red");
  n.beat(18.0);
  n.tap(18.0, 0, "blue");
  n.match(18.5, -2, "blue");
  n.tap(19.0, 2, "red");
  n.beat(19.5);
  n.match(19.5, 0, "blue");
  return n.sorted();
};

const createExpert = () => {
  const n = makeNotes();
  n.beat(1.0);
  n.match(1.0, -2, "blue");
  n.tap(1.25, -1, "red");
  n.beat(1.5);
  n.tap(1.5, 2, "red");
  n.tap(1.75, 1, "blue");
  n.beat(2.0);
  n.match(2.0, 0, "red");
  n.tap(2.25, 2, "blue");
  n.holdStart(2.5, -2, "blue", "default", 0.5, "hold-1");
  n.beat(2.75);
  n.holdEnd(3.0, 1, "blue", false, "hold-1");
  n.tap(3.25, 2, "red");
  n.beat(3.5);
  n.match(3.5, 0, "blue");
  n.tap(3.75, -2, "red");
  n.beat(4.0);
  n.spin("spinRight", 4.0, 2, "blue", 0.5, "explicit", "spin-1");
  n.beat(4.25);
  n.spinEnd(4.5, 2, "blue", "spin-1");
  n.match(4.75, 0, "red");
  n.beat(5.0);
  n.tap(5.0, 2, "blue");
  n.tap(5.25, -1, "red");
  n.beat(5.5);
  n.tap(5.5, 0, "blue");
  n.tap(5.75, 2, "red");
  n.spin("scratch", 6.0, 0, "red", 0.5, "implicit");
  n.beat(6.25);
  n.tap(6.75, -2, "blue");
  n.beat(7.0);
  n.match(7.0, 0, "red");
  n.holdStart(7.25, -2, "red", "curve-out", 0.75, "hold-2");
  n.holdPoint(7.5, 0, "red", "cosine", "hold-2");
  n.beat(7.5);
  n.holdEnd(8.0, 2, "red", true, "hold-2");
  n.beat(8.0);
  n.tap(8.25, 2, "blue");
  n.beat(8.5, "beat-hold-1", 1.0);
  n.tap(8.75, -1, "red");
  n.match(9.0, 1, "blue");
  n.tap(9.25, 2, "red");
  n.beatRelease(9.5, "beat-hold-1", true);
  n.tap(9.5, -2, "blue");
  n.match(9.75, 0, "red");
  n.holdStart(10.0, 2, "red", "curve-in", 1.0, "hold-3");
  n.holdPoint(10.5, -1, "red", "angular", "hold-3");
  n.beat(10.5);
  n.holdEnd(11.0, -2, "red", false, "hold-3");
  n.tap(11.25, 0, "blue");
  n.beat(11.5);
  n.spin("spinLeft", 11.5, -2, "blue", 0.5, "explicit", "spin-2");
  n.beat(11.75);
  n.spinEnd(12.0, -2, "blue", "spin-2");
  n.tap(12.25, 2, "red");
  n.beat(12.5);
  n.tap(12.5, 0, "blue");
  n.tap(12.625, -1, "red");
  n.tap(12.75, 2, "blue");
  n.tap(12.875, -2, "red");
  n.beat(13.0);
  n.tap(13.0, 0, "blue");
  n.tap(13.125, 1, "red");
  n.tap(13.25, -1, "blue");
  n.match(13.375, 2, "red");
  n.beat(13.5);
  n.tap(13.5, 0, "blue");
  n.match(13.75, -2, "red");
  n.holdStart(14.0, 2, "blue", "linear", 0.75, "hold-4");
  n.beat(14.5);
  n.holdEnd(14.75, 0, "blue", true, "hold-4");
  n.tap(15.0, -2, "red");
  n.tap(15.25, 2, "blue");
  n.beat(15.5);
  n.match(15.5, 0, "red");
  n.tap(15.75, -1, "blue");
  n.beat(16.0);
  n.tap(16.0, 2, "red");
  n.tap(16.25, 0, "blue");
  n.match(16.5, -2, "red");
  n.tap(16.75, 1, "blue");
  n.beat(17.0);
  n.spin("scratch", 17.0, 0, "blue", 0.5, "implicit");
  n.beat(17.25);
  n.match(17.75, 2, "red");
  n.beat(18.0);
  n.tap(18.0, -2, "blue");
  n.tap(18.125, 1, "red");
  n.tap(18.25, -1, "blue");
  n.match(18.375, 2, "red");
  n.beat(18.5);
  n.tap(18.5, 0, "blue");
  n.tap(18.75, 2, "red");
  n.beat(19.0);
  n.match(19.0, -2, "blue");
  n.tap(19.25, 1, "red");
  n.beat(19.5);
  n.tap(19.5, 0, "blue");
  return n.sorted();
};

const createRemixd = () => {
  const n = makeNotes();
  n.beat(1.0);
  n.match(1.0, -2, "blue");
  n.tap(1.125, -1, "red");
  n.tap(1.25, 1, "blue");
  n.beat(1.5);
  n.tap(1.5, 2, "red");
  n.tap(1.625, 1, "blue");
  n.match(1.75, -1, "red");
  n.tap(1.875, 0, "blue");
  n.beat(2.0);
  n.match(2.0, 0, "red");
  n.tap(2.125, 2, "blue");
  n.tap(2.25, -2, "red");
  n.tap(2.375, -1, "blue");
  n.holdStart(2.5, -2, "blue", "curve-in", 0.75, "hold-1");
  n.holdPoint(2.75, 0, "blue", "cosine", "hold-1");
  n.beat(2.75);
  n.holdEnd(3.25, 1, "blue", true, "hold-1");
  n.tap(3.5, 2, "red");
  n.beat(3.5);
  n.match(3.75, 0, "blue");
  n.beat(4.0);
  n.spin("spinRight", 4.0, 2, "blue", 0.5, "explicit", "spin-1");
  n.beat(4.25);
  n.spinEnd(4.5, 2, "blue", "spin-1");
  n.tap(4.625, 1, "blue");
  n.match(4.75, 0, "red");
  n.beat(5.0);
  n.tap(5.0, 2, "blue");
  n.tap(5.125, 1, "red");
  n.tap(5.25, -1, "blue");
  n.tap(5.375, -2, "red");
  n.beat(5.5);
  n.tap(5.5, 0, "blue");
  n.tap(5.625, 1, "red");
  n.tap(5.75, 2, "blue");
  n.tap(5.875, 1, "red");
  n.spin("scratch", 6.0, 0, "red", 0.5, "implicit");
  n.beat(6.125);
  n.beat(6.375);
  n.tap(6.625, -2, "blue");
  n.beat(6.75);
  n.tap(6.75, 2, "red");
  n.match(7.0, 0, "blue");
  n.beat(7.0);
  n.holdStart(7.25, -2, "red", "curve-out", 1.0, "hold-2");
  n.holdPoint(7.65, 0, "red", "angular", "hold-2");
  n.beat(7.5);
  n.holdPoint(8.0, 1, "red", "cosine", "hold-2");
  n.beat(8.0);
  n.holdEnd(8.25, 2, "red", true, "hold-2");
  n.beat(8.5, "beat-hold-1", 1.0);
  n.tap(8.625, -1, "red");
  n.match(8.75, 1, "blue");
  n.tap(8.875, 2, "red");
  n.beat(9.0);
  n.tap(9.0, -2, "blue");
  n.tap(9.125, 0, "red");
  n.tap(9.25, 2, "blue");
  n.tap(9.375, 1, "red");
  n.beatRelease(9.5, "beat-hold-1", true);
  n.tap(9.5, -2, "blue");
  n.tap(9.625, -1, "red");
  n.match(9.75, 0, "blue");
  n.beat(10.0);
  n.holdStart(10.0, 2, "red", "curve-in", 1.25, "hold-3");
  n.holdPoint(10.4, 0, "red", "angular", "hold-3");
  n.holdPoint(10.8, -2, "red", "linear", "hold-3");
  n.beat(10.5);
  n.holdEnd(11.25, 1, "red", false, "hold-3");
  n.tap(11.5, 2, "blue");
  n.beat(11.5);
  n.spin("spinLeft", 11.75, -2, "blue", 0.5, "explicit", "spin-2");
  n.beat(12.0);
  n.spinEnd(12.25, -2, "blue", "spin-2");
  n.tap(12.375, 0, "blue");
  n.beat(12.5);
  n.tap(12.5, 2, "red");
  n.tap(12.5625, 1, "blue");
  n.tap(12.625, -1, "red");
  n.tap(12.6875, -2, "blue");
  n.tap(12.75, 0, "red");
  n.tap(12.8125, 1, "blue");
  n.tap(12.875, 2, "red");
  n.tap(12.9375, 1, "blue");
  n.beat(13.0);
  n.tap(13.0, 0, "red");
  n.tap(13.0625, -1, "blue");
  n.tap(13.125, -2, "red");
  n.tap(13.1875, -1, "blue");
  n.match(13.25, 0, "red");
  n.tap(13.375, 1, "blue");
  n.beat(13.5);
  n.tap(13.5, 2, "red");
  n.tap(13.625, 0, "blue");
  n.tap(13.75, -2, "red");
  n.beat(14.0);
  n.holdStart(14.0, 2, "blue", "linear", 0.5, "hold-4");
  n.holdEnd(14.5, 0, "blue", true, "hold-4");
  n.beat(14.5);
  n.tap(14.625, -1, "red");
  n.tap(14.75, 2, "blue");
  n.beat(15.0);
  n.tap(15.0, 0, "red");
  n.tap(15.125, 1, "blue");
  n.tap(15.25, -1, "red");
  n.tap(15.375, -2, "blue");
  n.beat(15.5);
  n.tap(15.5, 2, "red");
  n.tap(15.625, 1, "blue");
  n.match(15.75, 0, "red");
  n.tap(15.875, -2, "blue");
  n.beat(16.0);
  n.tap(16.0, 2, "red");
  n.tap(16.125, 1, "blue");
  n.tap(16.25, 0, "red");
  n.tap(16.375, -1, "blue");
  n.tap(16.5, -2, "red");
  n.beat(16.5);
  n.tap(16.625, 0, "blue");
  n.tap(16.75, 1, "red");
  n.tap(16.875, 2, "blue");
  n.beat(17.0);
  n.spin("scratch", 17.0, 0, "blue", 0.5, "implicit");
  n.beat(17.25);
  n.tap(17.625, 1, "red");
  n.match(17.75, -2, "blue");
  n.beat(18.0);
  n.tap(18.0, 2, "red");
  n.tap(18.0625, 1, "blue");
  n.tap(18.125, 0, "red");
  n.tap(18.1875, -1, "blue");
  n.tap(18.25, -2, "red");
  n.tap(18.3125, -1, "blue");
  n.tap(18.375, 0, "red");
  n.tap(18.4375, 1, "blue");
  n.beat(18.5);
  n.tap(18.5, 2, "red");
  n.tap(18.625, 1, "blue");
  n.tap(18.75, 0, "red");
  n.tap(18.875, -1, "blue");
  n.beat(19.0);
  n.match(19.0, -2, "blue");
  n.tap(19.125, 0, "red");
  n.tap(19.25, 1, "blue");
  n.tap(19.375, 2, "red");
  n.beat(19.5);
  n.tap(19.5, 0, "blue");
  return n.sorted();
};

const makeTimeline = () => ({
  version: 1,
  timeBase: { unit: "seconds", origin: "audio-clip", audioOffsetSeconds: 0 },
  metadata: {
    title: "Nebula Runner",
    subtitle: "Original demo track",
    artist: "SpinXD Viewer Contributors",
    featArtists: "",
    charter: "SpinXD Viewer",
    description: "Original synthetic demo chart for the SpinXD Viewer standalone site.",
    trackLabel: "Demo",
    spotifyLink: "",
    appleMusicLink: "",
    titleOffsetY: 0,
    trackOrder: 0,
    trackId: 0,
    trackType: 1,
    editorFunction: "",
    allowCustomLeaderboardCreation: false,
  },
  assets: {
    albumArt: { bundle: "", assetName: "nebula-runner-cover", guid: "" },
    audio: {
      reference: { bundle: "", assetName: "nebula-runner_0", guid: "" },
      decibelOffset: 0,
    },
  },
  timing: {
    bpmMarkers: [{ time: 0, beatLength: BPM_BEAT, type: 0 }],
    timeSignatureMarkers: [
      {
        startingBeat: 0,
        ticksPerBar: 4,
        tickDivisor: 4,
        beatLengthType: 0,
        beatLengthDotted: 0,
      },
    ],
    cuePoints: [
      { name: "Intro", time: 0 },
      { name: "Drop", time: 8 },
      { name: "Outro", time: 16 },
    ],
    lyrics: { events: [], fullLyricsString: "" },
  },
  difficulties: [
    { slot: 0, type: 2, label: "Easy", rating: 0, active: false, clipData: [], notes: [] },
    { slot: 1, type: 3, label: "Normal", rating: 0, active: false, clipData: [], notes: [] },
    {
      slot: 2,
      type: 4,
      label: "Hard",
      rating: 12,
      active: true,
      clipData: [],
      notes: createHard(),
    },
    {
      slot: 3,
      type: 5,
      label: "Expert",
      rating: 22,
      active: true,
      clipData: [],
      notes: createExpert(),
    },
    { slot: 4, type: 6, label: "XD", rating: 0, active: false, clipData: [], notes: [] },
    {
      slot: 5,
      type: 7,
      label: "RemiXD",
      rating: 32,
      active: true,
      clipData: [],
      notes: createRemixd(),
    },
  ],
});

const assertRealisticLayout = (difficulty) => {
  const notes = difficulty.notes;
  const holdStarts = new Map();
  const zoneStarts = new Map();
  for (const note of notes) {
    if (note.kind === "holdStart") {
      const end = notes.find((entry) => entry.kind === "holdEnd" && entry.pairId === note.pairId);
      holdStarts.set(note.pairId, { start: note.time, end: end?.time ?? note.time });
    }
    if (["spinRight", "spinLeft", "scratch"].includes(note.kind)) {
      const end =
        note.end === "explicit"
          ? notes.find((entry) => entry.kind === "spinEnd" && entry.pairId === note.pairId)?.time
          : note.time + note.duration;
      zoneStarts.set(`${note.kind}-${note.time}`, { start: note.time, end: end ?? note.time });
    }
  }
  const intervals = [...holdStarts.values(), ...zoneStarts.values()];
  const core = notes.filter((note) =>
    ["match", "tap", "holdStart", "spinRight", "spinLeft", "scratch"].includes(note.kind),
  );
  for (const note of core) {
    const inside = intervals.some(
      (interval) => note.time > interval.start + 1e-6 && note.time < interval.end - 1e-6,
    );
    if (inside) {
      throw new Error(
        `${difficulty.label}: playable note ${note.kind}@${note.time} overlaps a hold or zone`,
      );
    }
  }
  const coreTimes = new Set(core.map((note) => note.time.toFixed(6)));
  if (coreTimes.size !== core.length) {
    throw new Error(`${difficulty.label}: duplicate playable onset`);
  }
};

const timeline = makeTimeline();
for (const difficulty of timeline.difficulties) {
  if (difficulty.active) assertRealisticLayout(difficulty);
}

const validation = validateTimeline(timeline);
if (!validation.ok) {
  throw new Error(
    `Generated demo Timeline is invalid:\n${validation.issues
      .slice(0, 10)
      .map((issue) => `- ${issue.path}: ${issue.message}`)
      .join("\n")}`,
  );
}
const normalized = validation.timeline;
const srtb = writeSrtb(normalized);
const roundTrip = readSrtb(srtb);
if (roundTrip.metadata.title !== normalized.metadata.title) {
  throw new Error("Generated SRTB round trip failed");
}
writeFileSync(join(outputDir, "nebula-runner.srtb"), `${srtb}\n`);
writeFileSync(join(outputDir, "nebula-runner.wav"), renderAudio());

const coverSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 630" role="img" aria-label="Nebula Runner original demo artwork">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#050813"/>
      <stop offset="0.55" stop-color="#0b1738"/>
      <stop offset="1" stop-color="#1b0f3a"/>
    </linearGradient>
    <radialGradient id="glow" cx="50%" cy="58%" r="55%">
      <stop offset="0" stop-color="#69f7cf" stop-opacity="0.55"/>
      <stop offset="0.45" stop-color="#4d6bff" stop-opacity="0.22"/>
      <stop offset="1" stop-color="#050813" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="road" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#1a2a58"/>
      <stop offset="1" stop-color="#070d20"/>
    </linearGradient>
  </defs>
  <rect width="1200" height="630" fill="url(#bg)"/>
  <rect width="1200" height="630" fill="url(#glow)"/>
  ${Array.from({ length: 52 }, (_, index) => {
    const x = (index * 197 + 53) % 1200;
    const y = (index * 89 + 31) % 390;
    const radius = index % 7 === 0 ? 2.6 : 1.4;
    const fill = index % 9 === 0 ? "#69f7cf" : index % 5 === 0 ? "#9fb6ff" : "#dbe8ff";
    return `<circle cx="${x}" cy="${y}" r="${radius}" fill="${fill}" opacity="${0.35 + (index % 4) * 0.14}"/>`;
  }).join("\n  ")}
  <path d="M330 630 L545 165 L655 165 L870 630 Z" fill="url(#road)" stroke="#7ea6ff" stroke-opacity="0.55" stroke-width="4"/>
  <path d="M472 630 L578 165 M728 630 L622 165" stroke="#69f7cf" stroke-width="5" opacity="0.7"/>
  <path d="M600 410 L600 630" stroke="#dbe8ff" stroke-width="4" stroke-dasharray="22 26" opacity="0.65"/>
  <ellipse cx="600" cy="590" rx="430" ry="120" fill="none" stroke="#e6fff8" stroke-width="22" opacity="0.9"/>
  <ellipse cx="600" cy="594" rx="420" ry="112" fill="none" stroke="#69f7cf" stroke-width="8" opacity="0.9"/>
  ${Array.from({ length: 7 }, (_, index) => {
    const x = 210 + index * 130;
    return `<rect x="${x}" y="470" width="96" height="54" rx="12" fill="${index % 2 === 0 ? "#2f9dff" : "#ff4d82"}" transform="rotate(${(index - 3) * 4} ${x + 48} 497)" opacity="0.9"/>`;
  }).join("\n  ")}
  <text x="64" y="112" fill="#eaf4ff" font-family="Inter, ui-sans-serif, system-ui, sans-serif" font-size="28" letter-spacing="8" opacity="0.75">SPINXD VIEWER DEMO</text>
  <text x="60" y="200" fill="#ffffff" font-family="Inter, ui-sans-serif, system-ui, sans-serif" font-size="82" font-weight="800" letter-spacing="-2">NEBULA RUNNER</text>
  <text x="64" y="250" fill="#9fb6ff" font-family="Inter, ui-sans-serif, system-ui, sans-serif" font-size="26" letter-spacing="3">ORIGINAL SYNTHETIC CHART + AUDIO</text>
</svg>
`;
writeFileSync(join(outputDir, "nebula-runner-cover.svg"), coverSvg);

const credits = `# Demo asset provenance

All assets in this directory are original works created for SpinXD Viewer.

- Title: **Nebula Runner**
- Author: SpinXD Viewer contributors
- Licence: [CC0 1.0 Universal](https://creativecommons.org/publicdomain/zero/1.0/)
- Generated by: \`scripts/generate-demo-assets.mjs\` (deterministic seed, no external samples or fonts)
- Fonts in the SVG are referenced by family only; no font files are incorporated.

Files:

- \`nebula-runner.srtb\` - original synthetic chart (Hard, Expert and RemiXD active difficulties)
- \`nebula-runner.wav\` - original 20 second procedural synthesizer track
- \`nebula-runner-cover.svg\` - original geometric cover artwork

No game soundtrack, official chart data, game art, fonts, logos or third-party SpinXD content is included. Regenerate after building the chart package:

\`\`\`bash
npm run build -w @telestolabs/spinxd-chart
node scripts/generate-demo-assets.mjs
\`\`\`
`;
writeFileSync(join(outputDir, "README.md"), credits);

console.log(
  `Generated demo assets in ${outputDir}: chart ${normalized.difficulties
    .filter((difficulty) => difficulty.active)
    .map((difficulty) => `${difficulty.label}(${difficulty.notes.length})`)
    .join(", ")}`,
);
