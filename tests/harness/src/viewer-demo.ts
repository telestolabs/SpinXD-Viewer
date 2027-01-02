import { beatToTime, validateTimeline, type Timeline } from "@telestolabs/spinxd-chart";
import { createViewer, type Viewer, type ViewerOptions } from "@telestolabs/spinxd-viewer";

import sixDifficultiesData from "../../../packages/chart/test/fixtures/timeline/six-difficulties-remixd.timeline.json";
import allNotesData from "../../../packages/chart/test/fixtures/timeline/format0-all-notes.timeline.json";

declare global {
  interface Window {
    spinxdViewer?: Viewer;
    spinxdViewerReady?: boolean;
    spinxdViewerError?: string;
  }
}

const requireTimeline = (value: unknown): Timeline => {
  const result = validateTimeline(value);
  if (!result.ok) {
    throw new Error(
      `Fixture Timeline is invalid: ${result.issues
        .slice(0, 3)
        .map((issue) => `${issue.path}: ${issue.message}`)
        .join("; ")}`,
    );
  }
  return result.timeline;
};

const FIXTURES: Record<string, Timeline> = {
  remixd: requireTimeline(sixDifficultiesData),
  "all-notes": requireTimeline(allNotesData),
};

const computeDuration = (timeline: Timeline): number => {
  let latest = 0;
  for (const difficulty of timeline.difficulties) {
    if (!difficulty.active) continue;
    for (const note of difficulty.notes) {
      const noteEnd =
        note.time + ("duration" in note && typeof note.duration === "number" ? note.duration : 0);
      if (noteEnd > latest) latest = noteEnd;
    }
  }
  for (const cue of timeline.timing.cuePoints) {
    if (cue.time > latest) latest = cue.time;
  }
  return Math.max(1, Math.ceil(latest + 1));
};

const writeAscii = (view: DataView, offset: number, text: string): void => {
  for (let index = 0; index < text.length; index += 1) {
    view.setUint8(offset + index, text.charCodeAt(index));
  }
};

const createClickTrackWav = (timeline: Timeline, duration: number): ArrayBuffer => {
  const sampleRate = 22050;
  const frames = Math.ceil(duration * sampleRate);
  const dataSize = frames * 2;
  const buffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buffer);
  writeAscii(view, 0, "RIFF");
  view.setUint32(4, 36 + dataSize, true);
  writeAscii(view, 8, "WAVE");
  writeAscii(view, 12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeAscii(view, 36, "data");
  view.setUint32(40, dataSize, true);

  const clickFrames = Math.floor(sampleRate * 0.055);
  for (let beat = 0; beat < 512; beat += 1) {
    const time = beatToTime(timeline, beat);
    if (time > duration) break;
    if (time < 0) continue;
    const accent = beat % 4 === 0;
    const frequency = accent ? 1320 : 880;
    const amplitude = accent ? 0.55 : 0.35;
    const start = Math.floor(time * sampleRate);
    for (let offset = 0; offset < clickFrames; offset += 1) {
      const index = start + offset;
      if (index >= frames) break;
      const envelope = Math.exp(-offset / (sampleRate * 0.018));
      const sample =
        Math.sin((2 * Math.PI * frequency * offset) / sampleRate) * envelope * amplitude;
      const existing = view.getInt16(44 + index * 2, true) / 32768;
      const mixed = Math.max(-1, Math.min(1, existing + sample));
      view.setInt16(44 + index * 2, Math.round(mixed * 32767), true);
    }
  }
  return buffer;
};

const createToneWav = (sampleRate: number, seconds: number): ArrayBuffer => {
  const frames = Math.round(sampleRate * seconds);
  const dataSize = frames * 2;
  const buffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buffer);
  writeAscii(view, 0, "RIFF");
  view.setUint32(4, 36 + dataSize, true);
  writeAscii(view, 8, "WAVE");
  writeAscii(view, 12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeAscii(view, 36, "data");
  view.setUint32(40, dataSize, true);
  for (let frame = 0; frame < frames; frame += 1) {
    const sample = 0.1 * Math.sin((2 * Math.PI * 997 * frame) / sampleRate);
    view.setInt16(44 + frame * 2, Math.round(sample * 32767), true);
  }
  return buffer;
};

const params = new URLSearchParams(window.location.search);
const fixtureId = params.get("fixture") ?? "remixd";
const baseTimeline = FIXTURES[fixtureId] ?? FIXTURES.remixd!;
const singleDifficulty = params.get("single") === "1";
const firstActiveSlot = baseTimeline.difficulties.find((difficulty) => difficulty.active)?.slot;
const timeline: Timeline = singleDifficulty
  ? {
      ...baseTimeline,
      difficulties: baseTimeline.difficulties.map((difficulty) => ({
        ...difficulty,
        active: difficulty.slot === firstActiveSlot,
      })),
    }
  : baseTimeline;
const duration = computeDuration(timeline);
const wav = createClickTrackWav(timeline, duration);
const toneWav = params.get("audio") === "tone" ? createToneWav(48000, 4) : null;
const errorMode = params.get("error");
const controls = params.get("controls") !== "0";
const difficultyParam = params.get("difficulty");
const volumeParam = params.get("volume");

const page = document.querySelector<HTMLElement>(".viewer-page");
const mount = document.querySelector<HTMLElement>("#viewer-mount");
const pageStatus = document.querySelector<HTMLElement>("#viewer-page-status");
const picker = document.querySelector<HTMLElement>("#local-picker");
const chartInput = document.querySelector<HTMLInputElement>("#local-chart");
const audioInput = document.querySelector<HTMLInputElement>("#local-audio");
const normalizeToggle = document.querySelector<HTMLInputElement>("#local-normalize");
const fixtureButton = document.querySelector<HTMLButtonElement>("#local-fixture");
const pickerStatus = document.querySelector<HTMLElement>("#local-picker-status");
if (
  !page ||
  !mount ||
  !pageStatus ||
  !picker ||
  !chartInput ||
  !audioInput ||
  !normalizeToggle ||
  !fixtureButton ||
  !pickerStatus
) {
  throw new Error("Viewer page markup is missing required elements");
}

let normalizeLoudness = params.get("normalize") !== "0";
normalizeToggle.checked = normalizeLoudness;
let localChartFile: File | null = null;
let localAudioFile: File | null = null;

const updatePickerStatus = (): void => {
  if (localChartFile && localAudioFile) {
    pickerStatus.textContent = `Local: ${localChartFile.name} + ${localAudioFile.name}`;
  } else if (localChartFile) {
    pickerStatus.textContent = `Chart selected: ${localChartFile.name} - choose audio too`;
  } else if (localAudioFile) {
    pickerStatus.textContent = `Audio selected: ${localAudioFile.name} - choose chart too`;
  } else {
    pickerStatus.textContent = "Using fixture - choose or drop local files";
  }
};

const createOptions = (): ViewerOptions => {
  const options: ViewerOptions =
    localChartFile && localAudioFile
      ? { chart: localChartFile, audio: localAudioFile, controls, normalizeLoudness }
      : {
          chart: errorMode === "chart" ? "{not valid json" : timeline,
          audio:
            errorMode === "audio"
              ? new Blob([new Uint8Array([1, 2, 3, 4])], { type: "application/octet-stream" })
              : new Blob([toneWav ?? wav], { type: "audio/wav" }),
          controls,
          normalizeLoudness,
        };
  if (difficultyParam !== null) {
    options.difficulty = /^\d+$/.test(difficultyParam) ? Number(difficultyParam) : difficultyParam;
  }
  if (volumeParam !== null) {
    const volume = Number(volumeParam);
    if (Number.isFinite(volume)) {
      options.volume = volume;
    }
  }
  return options;
};

const mountViewer = (): void => {
  window.spinxdViewer?.destroy();
  delete window.spinxdViewer;
  window.spinxdViewerReady = false;
  delete window.spinxdViewerError;
  delete document.body.dataset.ready;
  delete document.body.dataset.error;
  mount.replaceChildren();
  pageStatus.textContent = "Loading viewer...";
  try {
    const viewer = createViewer(mount, createOptions());
    window.spinxdViewer = viewer;
    viewer.on("ready", (event) => {
      if (window.spinxdViewer !== viewer) return;
      window.spinxdViewerReady = true;
      document.body.dataset.ready = "true";
      pageStatus.textContent = `Ready · ${event.timeline.metadata.title} · ${event.difficulty.label}`;
    });
    viewer.on("error", (event) => {
      if (window.spinxdViewer !== viewer) return;
      window.spinxdViewerError = event.error.message;
      document.body.dataset.error = event.error.message;
      pageStatus.textContent = `Error: ${event.error.message}`;
    });
    viewer.ready.catch((error: unknown) => {
      if (window.spinxdViewer !== viewer) return;
      const message = error instanceof Error ? error.message : String(error);
      window.spinxdViewerError = message;
      document.body.dataset.error = message;
      pageStatus.textContent = `Error: ${message}`;
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    window.spinxdViewerError = message;
    document.body.dataset.error = message;
    pageStatus.textContent = `Error: ${message}`;
    throw error;
  }
};

const applyLocalSelection = (): void => {
  updatePickerStatus();
  if (localChartFile && localAudioFile) {
    mountViewer();
  }
};

const isChartFile = (file: File): boolean =>
  /\.(srtb|json)$/i.test(file.name) || file.type === "application/json";

const isAudioFile = (file: File): boolean =>
  file.type.startsWith("audio/") || /\.(wav|ogg|mp3|flac|m4a|opus|aac)$/i.test(file.name);

chartInput.addEventListener("change", () => {
  localChartFile = chartInput.files?.[0] ?? null;
  applyLocalSelection();
});

audioInput.addEventListener("change", () => {
  localAudioFile = audioInput.files?.[0] ?? null;
  applyLocalSelection();
});

normalizeToggle.addEventListener("change", () => {
  normalizeLoudness = normalizeToggle.checked;
  mountViewer();
});

fixtureButton.addEventListener("click", () => {
  localChartFile = null;
  localAudioFile = null;
  chartInput.value = "";
  audioInput.value = "";
  updatePickerStatus();
  mountViewer();
});

page.addEventListener("dragover", (event) => {
  event.preventDefault();
  picker.classList.add("is-dragging");
});
page.addEventListener("dragleave", () => {
  picker.classList.remove("is-dragging");
});
page.addEventListener("drop", (event) => {
  event.preventDefault();
  picker.classList.remove("is-dragging");
  const files = Array.from(event.dataTransfer?.files ?? []);
  if (files.length === 0) return;
  const chartFile = files.find(isChartFile);
  const audioFile =
    files.find((file) => !isChartFile(file) && isAudioFile(file)) ??
    files.find((file) => !isChartFile(file));
  if (chartFile) localChartFile = chartFile;
  if (audioFile) localAudioFile = audioFile;
  applyLocalSelection();
});

updatePickerStatus();
mountViewer();
