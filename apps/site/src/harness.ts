import "./harness.css";

import { beatToTime, validateTimeline, type Timeline } from "@telestolabs/spinxd-chart";
import {
  TIMELINE_SCHEMA_VERSION,
  VIEWER_PACKAGE_NAME,
  WebAudioTransport,
  createSceneRenderer,
  type SceneRenderer,
} from "@telestolabs/spinxd-viewer";

import allNotesData from "../../../packages/chart/test/fixtures/timeline/format0-all-notes.timeline.json";
import denseNotesData from "../../../packages/chart/test/fixtures/timeline/dense-notes.timeline.json";
import timingChangesData from "../../../packages/chart/test/fixtures/timeline/timing-changes.timeline.json";

const canvas = document.querySelector<HTMLCanvasElement>("[data-testid='scene-canvas']");
const fixtureSelect = document.querySelector<HTMLSelectElement>("[data-testid='fixture']");
const scrub = document.querySelector<HTMLInputElement>("[data-testid='scrub']");
const playButton = document.querySelector<HTMLButtonElement>("[data-testid='play']");
const currentTimeOutput = document.querySelector<HTMLOutputElement>("[data-testid='current-time']");
const totalTime = document.querySelector<HTMLElement>("[data-testid='total-time']");
const status = document.querySelector<HTMLElement>("[data-testid='status']");
const errorPanel = document.querySelector<HTMLElement>("[data-testid='error']");

if (
  !canvas ||
  !fixtureSelect ||
  !scrub ||
  !playButton ||
  !currentTimeOutput ||
  !totalTime ||
  !status ||
  !errorPanel
) {
  throw new Error("Harness markup is missing required elements");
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

const FIXTURES = [
  {
    id: "timing-changes",
    label: "Tempo Garden - basic notes",
    timeline: requireTimeline(timingChangesData),
  },
  {
    id: "all-notes",
    label: "Synthetic Circuit - all note types",
    timeline: requireTimeline(allNotesData),
  },
  {
    id: "dense-notes",
    label: "Stress Bloom - dense readability",
    timeline: requireTimeline(denseNotesData),
  },
] as const;

type FixtureId = (typeof FIXTURES)[number]["id"];

const DEFAULT_FIXTURE: FixtureId = "timing-changes";

const isFixtureId = (value: string | null): value is FixtureId =>
  FIXTURES.some((fixture) => fixture.id === value);

const getFixture = (id: FixtureId): (typeof FIXTURES)[number] => {
  const fixture = FIXTURES.find((entry) => entry.id === id);
  if (!fixture) throw new Error(`Unknown fixture: ${id}`);
  return fixture;
};

const computeFixtureDuration = (value: Timeline): number => {
  let latest = 0;
  for (const difficulty of value.difficulties) {
    if (!difficulty.active) continue;
    for (const note of difficulty.notes) {
      const noteEnd =
        note.time + ("duration" in note && typeof note.duration === "number" ? note.duration : 0);
      if (noteEnd > latest) latest = noteEnd;
    }
  }
  for (const cue of value.timing.cuePoints) {
    if (cue.time > latest) latest = cue.time;
  }
  return Math.max(1, Math.ceil(latest + 1));
};

for (const fixture of FIXTURES) {
  const option = document.createElement("option");
  option.value = fixture.id;
  option.textContent = fixture.label;
  fixtureSelect.append(option);
}

const requestedFixture = new URLSearchParams(window.location.search).get("fixture");
let fixtureId: FixtureId = isFixtureId(requestedFixture) ? requestedFixture : DEFAULT_FIXTURE;
let timeline = getFixture(fixtureId).timeline;
let duration = computeFixtureDuration(timeline);

let renderer: SceneRenderer | null = null;
let audioContext: AudioContext | null = null;
let transport: WebAudioTransport | null = null;
let animationFrame = 0;

const renderCurrentTime = (): void => {
  if (!renderer) return;
  const time = Number(scrub.value);
  renderer.renderAtTime(time);
  currentTimeOutput.textContent = time.toFixed(2);
};

const updatePlayButton = (): void => {
  const state = transport?.state ?? "paused";
  playButton.dataset.state = state;
  playButton.textContent = state === "playing" ? "Pause" : state === "ended" ? "Replay" : "Play";
};

const stopLoop = (): void => {
  if (animationFrame !== 0) {
    cancelAnimationFrame(animationFrame);
    animationFrame = 0;
  }
};

const runPlaybackLoop = (): void => {
  if (!transport || transport.state !== "playing") {
    animationFrame = 0;
    updatePlayButton();
    return;
  }
  const time = Math.min(duration, Math.max(0, transport.getTime()));
  scrub.value = String(time);
  renderCurrentTime();
  animationFrame = requestAnimationFrame(runPlaybackLoop);
};

const startLoop = (): void => {
  if (animationFrame === 0) {
    animationFrame = requestAnimationFrame(runPlaybackLoop);
  }
};

const createClickTrack = (
  context: AudioContext,
  value: Timeline,
  lengthSeconds: number,
): AudioBuffer => {
  const sampleRate = context.sampleRate;
  const frames = Math.ceil(lengthSeconds * sampleRate);
  const buffer = context.createBuffer(1, frames, sampleRate);
  const samples = buffer.getChannelData(0);
  const clickFrames = Math.floor(sampleRate * 0.055);
  const maxBeats = Math.ceil(lengthSeconds * 8) + 8;

  for (let beat = 0; beat < maxBeats; beat += 1) {
    const time = beatToTime(value, beat);
    if (time > lengthSeconds + 0.1) break;
    if (time < 0) continue;
    const accent = beat % 4 === 0;
    const frequency = accent ? 1320 : 880;
    const amplitude = accent ? 0.32 : 0.2;
    const start = Math.floor(time * sampleRate);
    for (let offset = 0; offset < clickFrames; offset += 1) {
      const index = start + offset;
      if (index >= samples.length) break;
      const envelope = Math.exp(-offset / (sampleRate * 0.018));
      const sample =
        Math.sin((2 * Math.PI * frequency * offset) / sampleRate) * envelope * amplitude;
      samples[index] = (samples[index] ?? 0) + sample;
    }
  }
  return buffer;
};

const ensureTransport = (): WebAudioTransport => {
  if (transport) return transport;
  audioContext = new AudioContext();
  const buffer = createClickTrack(audioContext, timeline, duration);
  transport = new WebAudioTransport(audioContext, buffer);
  transport.subscribe((event) => {
    if (event.type === "statechange") {
      updatePlayButton();
      if (event.state === "ended") stopLoop();
    }
  });
  transport.seek(Number(scrub.value));
  return transport;
};

const handleScrub = (): void => {
  const time = Number(scrub.value);
  if (transport) {
    transport.seek(time);
  }
  renderCurrentTime();
};

const handlePlayClick = async (): Promise<void> => {
  try {
    const currentTransport = ensureTransport();
    if (currentTransport.state === "playing") {
      currentTransport.pause();
      stopLoop();
      updatePlayButton();
      return;
    }
    if (currentTransport.state === "ended") {
      scrub.value = "0";
      renderCurrentTime();
    }
    await currentTransport.play();
    updatePlayButton();
    startLoop();
  } catch (error) {
    errorPanel.hidden = false;
    errorPanel.textContent =
      error instanceof Error ? error.message : "Could not start audio playback.";
  }
};

const resetTransport = (): void => {
  stopLoop();
  transport?.destroy();
  transport = null;
  if (audioContext && audioContext.state !== "closed") {
    void audioContext.close();
  }
  audioContext = null;
};

const updateFixtureUrl = (id: FixtureId): void => {
  const url = new URL(window.location.href);
  if (id === DEFAULT_FIXTURE) {
    url.searchParams.delete("fixture");
  } else {
    url.searchParams.set("fixture", id);
  }
  window.history.replaceState(null, "", url);
};

const applyFixture = (id: FixtureId, updateUrl: boolean): void => {
  fixtureId = id;
  resetTransport();
  const fixture = getFixture(id);
  timeline = fixture.timeline;
  duration = computeFixtureDuration(timeline);
  scrub.min = "0";
  scrub.max = duration.toFixed(2);
  scrub.step = "0.01";
  scrub.value = "0";
  totalTime.textContent = `${duration.toFixed(2)} s`;
  status.textContent = `${VIEWER_PACKAGE_NAME} linked · shared Timeline v${TIMELINE_SCHEMA_VERSION} · ${timeline.metadata.title}`;
  fixtureSelect.value = id;
  if (renderer) {
    renderer.setTimeline(timeline);
  }
  if (updateUrl) updateFixtureUrl(id);
  updatePlayButton();
  renderCurrentTime();
};

try {
  renderer = createSceneRenderer({ canvas });
  applyFixture(fixtureId, false);
  fixtureSelect.addEventListener("change", () => {
    const next = fixtureSelect.value;
    if (isFixtureId(next) && next !== fixtureId) {
      applyFixture(next, true);
    }
  });
  scrub.addEventListener("input", handleScrub);
  playButton.addEventListener("click", () => {
    void handlePlayClick();
  });
} catch (error) {
  errorPanel.hidden = false;
  errorPanel.textContent =
    error instanceof Error ? error.message : "Could not create the 3D preview.";
  status.textContent = "Scene unavailable";
  console.error(error);
}

window.addEventListener(
  "pagehide",
  () => {
    resetTransport();
    renderer?.destroy();
    renderer = null;
  },
  { once: true },
);
