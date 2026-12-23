import "./style.css";

import { validateTimeline, type Timeline } from "spinxd-chart";
import {
  TIMELINE_SCHEMA_VERSION,
  VIEWER_PACKAGE_NAME,
  createSceneRenderer,
  type SceneRenderer,
} from "spinxd-viewer";

import fixtureData from "../../../packages/chart/test/fixtures/timeline/timing-changes.timeline.json";

const canvas = document.querySelector<HTMLCanvasElement>("[data-testid='scene-canvas']");
const scrub = document.querySelector<HTMLInputElement>("[data-testid='scrub']");
const currentTimeOutput = document.querySelector<HTMLOutputElement>("[data-testid='current-time']");
const totalTime = document.querySelector<HTMLElement>("[data-testid='total-time']");
const status = document.querySelector<HTMLElement>("[data-testid='status']");
const errorPanel = document.querySelector<HTMLElement>("[data-testid='error']");

if (!canvas || !scrub || !currentTimeOutput || !totalTime || !status || !errorPanel) {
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

const timeline = requireTimeline(fixtureData);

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

const duration = computeFixtureDuration(timeline);
scrub.min = "0";
scrub.max = duration.toFixed(2);
scrub.step = "0.01";
scrub.value = "0";
totalTime.textContent = `${duration.toFixed(2)} s`;
status.textContent = `${VIEWER_PACKAGE_NAME} linked · shared Timeline v${TIMELINE_SCHEMA_VERSION} · ${timeline.metadata.title}`;

let renderer: SceneRenderer | null = null;

const renderCurrentTime = (): void => {
  if (!renderer) return;
  const time = Number(scrub.value);
  renderer.renderAtTime(time);
  currentTimeOutput.textContent = time.toFixed(2);
};

try {
  renderer = createSceneRenderer({ canvas });
  renderer.setTimeline(timeline);
  scrub.addEventListener("input", renderCurrentTime);
  renderCurrentTime();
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
    renderer?.destroy();
    renderer = null;
  },
  { once: true },
);
