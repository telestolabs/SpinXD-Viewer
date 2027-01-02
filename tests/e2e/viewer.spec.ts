/// <reference lib="dom" />

import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { expect, test, type Page } from "@playwright/test";

import {
  chooseViewerOption,
  installHangingWorker,
  latestViewerGain,
  supportsAudioPlayback,
  trackViewerGainNodes,
  viewerOptionLabels,
} from "./support";

interface DifficultyInfo {
  slot: number;
  type: number;
  label: string;
  rating: number;
}

interface ViewerBridge {
  readonly state: "paused" | "playing" | "ended";
  readonly duration: number;
  readonly currentTime: number;
  readonly playbackRate: number;
  readonly volume: number;
  readonly muted: boolean;
  readonly difficulty: DifficultyInfo | null;
  getDifficulties(): DifficultyInfo[];
  setDifficulty(selection: number | string): void;
  play(): Promise<void>;
  pause(): void;
  restart(): Promise<void>;
  seek(time: number): void;
  setTime(time: number): void;
  setPlaybackRate(rate: number): void;
  setVolume(volume: number): void;
  setMuted(muted: boolean): void;
  on(type: string, listener: (event: unknown) => void): () => void;
  off(type: string, listener: (event: unknown) => void): void;
  destroy(): void;
}

interface HardeningState {
  audioCreated: number;
  audioClosed: number;
  rafCalls: number;
  rafActive: number;
}

declare global {
  interface Window {
    spinxdViewer?: ViewerBridge;
    spinxdViewerReady?: boolean;
    spinxdViewerError?: string;
    viewerTestEvents?: string[];
    __hardening?: HardeningState;
  }
}

const rootDir = resolve(dirname(fileURLToPath(import.meta.url)), "../..");

const waitForViewerReady = async (page: Page, query = ""): Promise<void> => {
  await page.goto(`/viewer.html${query}`);
  await page.waitForFunction(() => document.body.dataset.ready === "true");
};

const stateOf = (page: Page) =>
  page.evaluate(() => {
    const viewer = window.spinxdViewer;
    if (!viewer) throw new Error("viewer missing");
    return {
      state: viewer.state,
      time: viewer.currentTime,
      duration: viewer.duration,
      rate: viewer.playbackRate,
      volume: viewer.volume,
      muted: viewer.muted,
      difficulty: viewer.difficulty,
    };
  });

const setRangeValue = async (page: Page, testId: string, value: string): Promise<void> => {
  await page.locator(`[data-testid="${testId}"]`).evaluate((element, nextValue) => {
    const input = element as HTMLInputElement;
    input.value = nextValue;
    input.dispatchEvent(new Event("input", { bubbles: true }));
    input.dispatchEvent(new Event("change", { bubbles: true }));
  }, value);
};

test("viewer API page loads active difficulties and built-in controls", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));

  await waitForViewerReady(page);
  await expect(page.getByTestId("viewer-page-status")).toContainText("Ready · Sixfold · Hard");
  await expect(page.getByTestId("viewer-error")).toBeHidden();
  await expect(page.getByTestId("viewer-controls")).toBeVisible();

  const canvas = page.getByTestId("viewer-canvas");
  await expect(canvas).toBeVisible();
  const box = await canvas.boundingBox();
  expect(box?.width ?? 0).toBeGreaterThan(100);
  expect(box?.height ?? 0).toBeGreaterThan(100);

  const difficulties = await page.evaluate(() => window.spinxdViewer?.getDifficulties() ?? []);
  expect(difficulties.map((entry) => entry.label)).toEqual(["Hard", "Expert", "XD", "RemiXD"]);
  expect(difficulties.map((entry) => entry.slot)).toEqual([2, 3, 4, 5]);

  const options = await viewerOptionLabels(page, "viewer-difficulty");
  expect(options).toEqual(["Hard", "Expert", "XD", "RemiXD"]);
  await expect(page.getByTestId("viewer-play")).toHaveText("Play");
  await expect(page.getByTestId("viewer-current-time")).toHaveText("0:00");
  await expect(page.getByTestId("viewer-total-time")).toHaveText("0:21");
  expect((await stateOf(page)).volume).toBeCloseTo(0.5, 2);
  await expect(page.getByTestId("viewer-volume")).toHaveValue("0.5");
  await expect(page.getByTestId("viewer-volume-value")).toHaveText("50%");
  expect(errors).toEqual([]);
});

test("explicit volume option overrides the default", async ({ page }) => {
  await waitForViewerReady(page, "?volume=0.8");
  expect((await stateOf(page)).volume).toBeCloseTo(0.8, 2);
  await expect(page.getByTestId("viewer-volume")).toHaveValue("0.8");
  await expect(page.getByTestId("viewer-volume-value")).toHaveText("80%");
});

test("local picker loads a song and remounts when normalisation changes", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await waitForViewerReady(page);
  await expect(page.getByTestId("local-picker-status")).toContainText("Using fixture");

  const chartPath = resolve(rootDir, "examples/demo/nebula-runner.srtb");
  const audioPath = resolve(rootDir, "examples/demo/nebula-runner.wav");
  await page.getByTestId("local-chart-input").setInputFiles(chartPath);
  await expect(page.getByTestId("local-picker-status")).toContainText("choose audio");
  await expect(page.getByTestId("viewer-track-title")).toHaveText("Sixfold");

  await page.getByTestId("local-audio-input").setInputFiles(audioPath);
  await page.waitForFunction(() => document.body.dataset.ready === "true");
  await expect(page.getByTestId("viewer-track-title")).toHaveText("Nebula Runner");
  await expect(page.getByTestId("local-picker-status")).toContainText("nebula-runner.srtb");

  await page.getByTestId("local-normalize-toggle").uncheck();
  await page.waitForFunction(() => document.body.dataset.ready === "true");
  await expect(page.getByTestId("viewer-track-title")).toHaveText("Nebula Runner");
  await expect(page.getByTestId("local-normalize-toggle")).not.toBeChecked();

  await page.getByTestId("local-fixture-button").click();
  await page.waitForFunction(() => document.body.dataset.ready === "true");
  await expect(page.getByTestId("viewer-track-title")).toHaveText("Sixfold");
  await expect(page.getByTestId("local-picker-status")).toContainText("Using fixture");
  expect(errors).toEqual([]);
});

test("loudness normalisation scales output gain and can be disabled", async ({ page }) => {
  if (!(await supportsAudioPlayback(page))) {
    test.skip(true, "Web Audio playback is unavailable in this browser");
    return;
  }
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await trackViewerGainNodes(page);

  await waitForViewerReady(page, "?audio=tone&volume=0.5");
  await page.getByTestId("viewer-play").click();
  await expect(page.getByTestId("viewer-play")).toHaveText("Pause");
  const expectedGain = 10 ** (7 / 20);
  await expect.poll(async () => await latestViewerGain(page)).toBeCloseTo(0.5 * expectedGain, 1);
  expect((await stateOf(page)).volume).toBeCloseTo(0.5, 2);

  await page.evaluate(() => window.spinxdViewer?.setVolume(0.35));
  expect((await stateOf(page)).volume).toBeCloseTo(0.35, 2);
  expect(await latestViewerGain(page)).toBeCloseTo(0.35 * expectedGain, 1);

  await page.evaluate(() => window.spinxdViewer?.setMuted(true));
  expect(await latestViewerGain(page)).toBe(0);
  expect((await stateOf(page)).volume).toBeCloseTo(0.35, 2);
  await page.evaluate(() => window.spinxdViewer?.setMuted(false));
  expect(await latestViewerGain(page)).toBeCloseTo(0.35 * expectedGain, 1);

  await waitForViewerReady(page, "?audio=tone&volume=0.5&normalize=0");
  await page.getByTestId("viewer-play").click();
  await expect(page.getByTestId("viewer-play")).toHaveText("Pause");
  await expect.poll(async () => await latestViewerGain(page)).toBeCloseTo(0.5, 2);
  expect((await stateOf(page)).volume).toBeCloseTo(0.5, 2);
  expect(errors).toEqual([]);
});

test("loudness analysis falls back when workers are blocked", async ({ page }) => {
  if (!(await supportsAudioPlayback(page))) {
    test.skip(true, "Web Audio playback is unavailable in this browser");
    return;
  }
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.addInitScript(() => {
    class BlockedWorker {
      constructor() {
        throw new Error("workers blocked");
      }
    }
    Object.defineProperty(window, "Worker", {
      configurable: true,
      writable: true,
      value: BlockedWorker,
    });
  });
  await trackViewerGainNodes(page);
  await waitForViewerReady(page, "?audio=tone&volume=0.5");
  await page.getByTestId("viewer-play").click();
  await expect(page.getByTestId("viewer-play")).toHaveText("Pause");
  await expect.poll(async () => await latestViewerGain(page)).toBeCloseTo(0.5 * 10 ** (7 / 20), 1);
  expect(errors).toEqual([]);
});

test("destroy cancels pending loudness analysis", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await installHangingWorker(page);
  await page.goto("/viewer.html?audio=tone");
  await page.waitForFunction(() => (window.__workerProbe?.created ?? 0) > 0);
  await page.evaluate(() => window.spinxdViewer?.destroy());
  await expect
    .poll(async () => (await page.evaluate(() => window.__workerProbe?.terminated)) ?? 0)
    .toBeGreaterThanOrEqual(1);
  await expect(page.getByTestId("viewer-canvas")).toHaveCount(0);
  expect(errors).toEqual([]);
});

test("built-in controls sit below the scene without covering the canvas", async ({ page }) => {
  await waitForViewerReady(page);
  const canvasBox = await page.getByTestId("viewer-canvas").boundingBox();
  const controlsBox = await page.getByTestId("viewer-controls").boundingBox();
  const rootBox = await page.getByTestId("viewer-root").boundingBox();
  expect(canvasBox?.height ?? 0).toBeGreaterThan(150);
  expect(controlsBox?.height ?? 0).toBeGreaterThan(40);
  expect(controlsBox?.y ?? 0).toBeGreaterThanOrEqual(
    (canvasBox?.y ?? 0) + (canvasBox?.height ?? 0) - 1,
  );
  expect((controlsBox?.y ?? 0) + (controlsBox?.height ?? 0)).toBeLessThanOrEqual(
    (rootBox?.y ?? 0) + (rootBox?.height ?? 0) + 1,
  );
});

test("hiding controls leaves the full viewer height for the canvas", async ({ page }) => {
  await waitForViewerReady(page, "?controls=0");
  const canvasBox = await page.getByTestId("viewer-canvas").boundingBox();
  const mountBox = await page.getByTestId("viewer-mount").boundingBox();
  expect(canvasBox?.height ?? 0).toBeGreaterThan(300);
  expect(Math.abs((mountBox?.height ?? 0) - (canvasBox?.height ?? 0))).toBeLessThanOrEqual(4);
});

test("beat hold frame draws both green rails", async ({ page }) => {
  await waitForViewerReady(page, "?fixture=all-notes&difficulty=2");
  await setRangeValue(page, "viewer-scrub", "4.4");
  await expect.poll(async () => (await stateOf(page)).time).toBeCloseTo(4.4, 1);
  const png = await page.getByTestId("viewer-canvas").screenshot();
  const counts = await page.evaluate(async (base64) => {
    const image = new Image();
    image.src = `data:image/png;base64,${base64}`;
    await image.decode();
    const canvas = document.createElement("canvas");
    canvas.width = image.width;
    canvas.height = image.height;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("2d context unavailable");
    context.drawImage(image, 0, 0);
    const pixels = context.getImageData(0, 0, canvas.width, canvas.height).data;
    let left = 0;
    let right = 0;
    for (let y = Math.floor(canvas.height * 0.5); y < canvas.height; y += 1) {
      for (let x = 0; x < canvas.width; x += 1) {
        const offset = (y * canvas.width + x) * 4;
        const red = pixels[offset] ?? 0;
        const green = pixels[offset + 1] ?? 0;
        const blue = pixels[offset + 2] ?? 0;
        if (green > 170 && green > red + 40 && green > blue + 60 && blue < 160) {
          if (x < canvas.width * 0.45) left += 1;
          else if (x > canvas.width * 0.55) right += 1;
        }
      }
    }
    return { left, right };
  }, png.toString("base64"));
  expect(counts.left).toBeGreaterThan(100);
  expect(counts.right).toBeGreaterThan(100);
});

test("built-in controls drive playback, seek, speed, volume and mute", async ({ page }) => {
  if (!(await supportsAudioPlayback(page))) {
    test.skip(true, "Web Audio playback is unavailable in this browser");
    return;
  }
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await waitForViewerReady(page);

  await page.getByTestId("viewer-play").click();
  await expect(page.getByTestId("viewer-play")).toHaveText("Pause");
  await page.waitForFunction(() => {
    const viewer = window.spinxdViewer;
    return viewer?.state === "playing" && viewer.currentTime > 0.15;
  });

  await page.getByTestId("viewer-play").click();
  await expect(page.getByTestId("viewer-play")).toHaveText("Play");
  const paused = await stateOf(page);
  expect(paused.state).toBe("paused");
  await page.waitForTimeout(150);
  expect((await stateOf(page)).time).toBeCloseTo(paused.time, 2);

  await setRangeValue(page, "viewer-scrub", "12.5");
  expect((await stateOf(page)).time).toBeCloseTo(12.5, 1);
  await expect(page.getByTestId("viewer-current-time")).toHaveText("0:12");

  await chooseViewerOption(page, "viewer-speed", "1.5");
  expect((await stateOf(page)).rate).toBe(1.5);

  await setRangeValue(page, "viewer-volume", "0.35");
  expect((await stateOf(page)).volume).toBeCloseTo(0.35, 2);

  await page.getByTestId("viewer-mute").click();
  expect(await page.evaluate(() => window.spinxdViewer?.muted)).toBe(true);
  await expect(page.getByTestId("viewer-mute")).toHaveAttribute("aria-label", "Unmute");
  await expect(page.getByTestId("viewer-mute")).toHaveAttribute("aria-pressed", "true");
  await page.getByTestId("viewer-mute").click();
  expect(await page.evaluate(() => window.spinxdViewer?.muted)).toBe(false);
  await expect(page.getByTestId("viewer-mute")).toHaveAttribute("aria-label", "Mute");

  await page.getByTestId("viewer-restart").click();
  await expect(page.getByTestId("viewer-play")).toHaveText("Pause");
  await page.waitForFunction(() => {
    const viewer = window.spinxdViewer;
    return viewer?.state === "playing" && viewer.currentTime > 0 && viewer.currentTime < 2;
  });
  await page.getByTestId("viewer-play").click();
  expect(errors).toEqual([]);
});

test("API drives playback, events and host-controlled time", async ({ page }) => {
  if (!(await supportsAudioPlayback(page))) {
    test.skip(true, "Web Audio playback is unavailable in this browser");
    return;
  }
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await waitForViewerReady(page, "?controls=0");
  await expect(page.getByTestId("viewer-controls")).toHaveCount(0);

  const canvas = page.getByTestId("viewer-canvas");
  await canvas.click();

  await page.evaluate(() => {
    const viewer = window.spinxdViewer;
    if (!viewer) throw new Error("viewer missing");
    window.viewerTestEvents = [];
    for (const type of [
      "play",
      "pause",
      "ended",
      "seek",
      "timeupdate",
      "ratechange",
      "volumechange",
      "difficultychange",
    ]) {
      viewer.on(type, (event) => {
        window.viewerTestEvents?.push(`${(event as { type: string }).type}`);
      });
    }
  });

  await page.evaluate(async () => {
    await window.spinxdViewer?.play();
  });
  expect((await stateOf(page)).state).toBe("playing");
  await page.waitForFunction(() => (window.spinxdViewer?.currentTime ?? 0) > 0.15);

  await page.evaluate(() => window.spinxdViewer?.seek(4));
  await page.waitForFunction(() => {
    const viewer = window.spinxdViewer;
    return viewer?.state === "playing" && viewer.currentTime >= 4;
  });
  await page.evaluate(() => window.spinxdViewer?.pause());
  const paused = await stateOf(page);
  expect(paused.state).toBe("paused");
  await page.waitForTimeout(120);
  expect((await stateOf(page)).time).toBeCloseTo(paused.time, 2);

  await page.evaluate(() => window.spinxdViewer?.setTime(7.5));
  const hostTime = await stateOf(page);
  expect(hostTime.state).toBe("paused");
  expect(hostTime.time).toBeCloseTo(7.5, 2);
  const first = await canvas.screenshot();

  await page.evaluate(() => window.spinxdViewer?.setTime(2));
  const second = await canvas.screenshot();
  expect(second.equals(first)).toBe(false);
  await page.evaluate(() => window.spinxdViewer?.setTime(7.5));
  expect((await canvas.screenshot()).equals(first)).toBe(true);

  await page.evaluate(() => {
    const viewer = window.spinxdViewer;
    viewer?.setPlaybackRate(1.25);
    viewer?.setVolume(0.4);
    viewer?.setMuted(true);
  });
  const changed = await stateOf(page);
  expect(changed.rate).toBe(1.25);
  expect(changed.volume).toBeCloseTo(0.4, 2);
  expect(changed.muted).toBe(true);

  await page.evaluate(() => window.spinxdViewer?.setTime(20.8));
  await page.evaluate(async () => {
    await window.spinxdViewer?.play();
  });
  await page.waitForFunction(() => window.spinxdViewer?.state === "ended", null, {
    timeout: 5000,
  });
  const ended = await stateOf(page);
  expect(ended.time).toBeCloseTo(ended.duration, 1);

  const events = await page.evaluate(() => window.viewerTestEvents ?? []);
  expect(events).toContain("play");
  expect(events).toContain("pause");
  expect(events).toContain("seek");
  expect(events).toContain("timeupdate");
  expect(events).toContain("ratechange");
  expect(events).toContain("volumechange");
  expect(events).toContain("ended");

  await page.evaluate(() => window.spinxdViewer?.setTime(3));
  expect((await stateOf(page)).state).toBe("paused");
  expect(errors).toEqual([]);
});

test("difficulty switching keeps time and playback while hiding inactive slots", async ({
  page,
}) => {
  if (!(await supportsAudioPlayback(page))) {
    test.skip(true, "Web Audio playback is unavailable in this browser");
    return;
  }
  await waitForViewerReady(page);
  await page.evaluate(() => {
    const viewer = window.spinxdViewer;
    if (!viewer) throw new Error("viewer missing");
    window.viewerTestEvents = [];
    viewer.on("difficultychange", () => window.viewerTestEvents?.push("difficultychange"));
  });

  await page.getByTestId("viewer-play").click();
  await expect(page.getByTestId("viewer-play")).toHaveText("Pause");
  await page.waitForFunction(() => (window.spinxdViewer?.currentTime ?? 0) > 0.2);

  const before = await stateOf(page);
  await page.evaluate(() => window.spinxdViewer?.setDifficulty("expert"));
  const afterApi = await stateOf(page);
  expect(afterApi.state).toBe("playing");
  expect(afterApi.difficulty?.label).toBe("Expert");
  expect(afterApi.time).toBeGreaterThanOrEqual(before.time - 0.01);
  expect(afterApi.time).toBeLessThan(before.time + 0.8);
  await expect(page.getByTestId("viewer-difficulty")).toHaveAttribute("data-value", "3");

  const selected = await page.evaluate(() => {
    const root = document.querySelector(".spinxd-viewer")?.shadowRoot;
    const trigger = root?.querySelector<HTMLButtonElement>('[data-testid="viewer-difficulty"]');
    const option = root?.querySelector<HTMLButtonElement>(
      '[data-testid="viewer-difficulty-menu"] [data-value="5"]',
    );
    if (!trigger || !option) throw new Error("difficulty control missing");
    const before = window.spinxdViewer?.currentTime ?? 0;
    trigger.click();
    option.click();
    return {
      before,
      after: window.spinxdViewer?.currentTime ?? 0,
      state: window.spinxdViewer?.state,
      difficulty: window.spinxdViewer?.difficulty,
    };
  });
  expect(selected.state).toBe("playing");
  expect(selected.difficulty?.label).toBe("RemiXD");
  expect(selected.before).toBeGreaterThanOrEqual(afterApi.time - 0.01);
  expect(selected.after).toBeLessThan(selected.before + 0.5);
  await expect(page.getByTestId("viewer-difficulty")).toHaveAttribute("data-value", "5");

  const inactiveError = await page.evaluate(() => {
    try {
      window.spinxdViewer?.setDifficulty(0);
      return null;
    } catch (error) {
      return error instanceof Error ? error.message : String(error);
    }
  });
  expect(inactiveError).toContain("not active");
  expect(await page.evaluate(() => window.spinxdViewer?.getDifficulties().length)).toBe(4);
  expect(await page.evaluate(() => window.viewerTestEvents ?? [])).toContain("difficultychange");

  await page.getByTestId("viewer-play").click();
  expect((await stateOf(page)).state).toBe("paused");
});

test("keyboard shortcuts toggle playback and seek", async ({ page }) => {
  if (!(await supportsAudioPlayback(page))) {
    test.skip(true, "Web Audio playback is unavailable in this browser");
    return;
  }
  await waitForViewerReady(page);
  await page.getByTestId("viewer-canvas").focus();
  await page.keyboard.press("Space");
  await expect(page.getByTestId("viewer-play")).toHaveText("Pause");
  await page.waitForFunction(() => (window.spinxdViewer?.currentTime ?? 0) > 0.1);
  await page.keyboard.press("Space");
  await expect(page.getByTestId("viewer-play")).toHaveText("Play");

  const start = await stateOf(page);
  expect(start.state).toBe("paused");
  await page.keyboard.press("ArrowRight");
  expect((await stateOf(page)).time).toBeCloseTo(Math.min(start.duration, start.time + 5), 2);
  await page.keyboard.press("ArrowLeft");
  expect((await stateOf(page)).time).toBeCloseTo(start.time, 1);
});

test("invalid chart and audio inputs show clear error states", async ({ page }) => {
  const pageErrors: string[] = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));

  await page.goto("/viewer.html?error=chart");
  await page.waitForFunction(() => typeof document.body.dataset.error === "string");
  await expect(page.getByTestId("viewer-error")).toBeVisible();
  await expect(page.getByTestId("viewer-error")).toContainText("Invalid chart data");
  await expect(page.getByTestId("viewer-controls")).toHaveCount(0);
  expect(await page.evaluate(() => window.spinxdViewerError)).toContain("Invalid chart data");
  expect(pageErrors).toEqual([]);

  await page.goto("/viewer.html?error=audio");
  await page.waitForFunction(() => typeof document.body.dataset.error === "string");
  await expect(page.getByTestId("viewer-error")).toBeVisible();
  await expect(page.getByTestId("viewer-error")).toContainText("Could not decode audio data");
});

test("destroy removes the viewer and cleanly rejects further calls", async ({ page }) => {
  await waitForViewerReady(page, "?controls=0");
  await expect(page.getByTestId("viewer-canvas")).toBeVisible();
  await page.evaluate(() => window.spinxdViewer?.destroy());
  await expect(page.getByTestId("viewer-canvas")).toHaveCount(0);
  await expect(page.getByTestId("viewer-controls")).toHaveCount(0);
  const error = await page.evaluate(() => {
    try {
      window.spinxdViewer?.setTime(1);
      return null;
    } catch (caught) {
      return caught instanceof Error ? caught.message : String(caught);
    }
  });
  expect(error).toContain("destroyed");
});

test("destroy while playing closes audio, stops loops and releases resources", async ({ page }) => {
  if (!(await supportsAudioPlayback(page))) {
    test.skip(true, "Web Audio playback is unavailable in this browser");
    return;
  }
  await page.addInitScript(() => {
    const state: HardeningState = {
      audioCreated: 0,
      audioClosed: 0,
      rafCalls: 0,
      rafActive: 0,
    };
    window.__hardening = state;

    const OriginalAudioContext = window.AudioContext;
    class TrackedAudioContext extends OriginalAudioContext {
      constructor(options?: AudioContextOptions) {
        super(options);
        state.audioCreated += 1;
      }

      override close(): Promise<void> {
        state.audioClosed += 1;
        return super.close();
      }
    }
    window.AudioContext = TrackedAudioContext;

    const originalRaf = window.requestAnimationFrame.bind(window);
    const originalCancel = window.cancelAnimationFrame.bind(window);
    const active = new Set<number>();
    window.requestAnimationFrame = (callback: FrameRequestCallback): number => {
      state.rafCalls += 1;
      let id = 0;
      id = originalRaf((time) => {
        active.delete(id);
        state.rafActive = active.size;
        callback(time);
      });
      active.add(id);
      state.rafActive = active.size;
      return id;
    };
    window.cancelAnimationFrame = (id: number): void => {
      active.delete(id);
      state.rafActive = active.size;
      originalCancel(id);
    };
  });

  await waitForViewerReady(page, "?controls=0");
  await page.evaluate(async () => window.spinxdViewer?.play());
  await page.waitForFunction(() => (window.spinxdViewer?.currentTime ?? 0) > 0.15);
  const activeBefore = await page.evaluate(() => window.__hardening);
  expect(activeBefore?.audioCreated).toBe(1);
  expect(activeBefore?.rafActive ?? 0).toBeGreaterThan(0);

  await page.evaluate(() => window.spinxdViewer?.destroy());
  await expect(page.getByTestId("viewer-canvas")).toHaveCount(0);
  await expect
    .poll(async () => (await page.evaluate(() => window.__hardening?.audioClosed)) ?? 0)
    .toBeGreaterThanOrEqual(1);
  const callsAfterDestroy = await page.evaluate(() => window.__hardening?.rafCalls ?? 0);
  await page.waitForTimeout(200);
  const afterWait = await page.evaluate(() => window.__hardening);
  expect(afterWait?.rafCalls).toBe(callsAfterDestroy);
  expect(afterWait?.rafActive).toBe(0);
  expect(afterWait?.audioCreated).toBe(1);
});

test("playback pauses when the page is hidden or the viewer is offscreen", async ({ page }) => {
  if (!(await supportsAudioPlayback(page))) {
    test.skip(true, "Web Audio playback is unavailable in this browser");
    return;
  }
  await waitForViewerReady(page, "?controls=0");
  await page.evaluate(async () => window.spinxdViewer?.play());
  await expect.poll(async () => (await stateOf(page)).state).toBe("playing");

  await page.evaluate(() => {
    Object.defineProperty(document, "visibilityState", {
      configurable: true,
      get: () => "hidden",
    });
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await expect.poll(async () => (await stateOf(page)).state).toBe("paused");

  await page.evaluate(() => {
    Object.defineProperty(document, "visibilityState", {
      configurable: true,
      get: () => "visible",
    });
    document.dispatchEvent(new Event("visibilitychange"));
    const spacer = document.createElement("div");
    spacer.style.height = "2000px";
    document.body.append(spacer);
    window.scrollTo(0, 0);
  });
  await page.waitForTimeout(100);
  await page.evaluate(async () => window.spinxdViewer?.play());
  await expect.poll(async () => (await stateOf(page)).state).toBe("playing");

  await page.evaluate(() => window.scrollTo(0, 1800));
  await expect.poll(async () => (await stateOf(page)).state, { timeout: 5000 }).toBe("paused");
});

test("shows a clear error when WebGL is unavailable", async ({ page }) => {
  const pageErrors: string[] = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));
  await page.addInitScript(() => {
    // eslint-disable-next-line @typescript-eslint/unbound-method
    const originalGetContext = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (
      this: HTMLCanvasElement,
      type: string,
      options?: unknown,
    ) {
      if (type === "webgl" || type === "webgl2" || type === "experimental-webgl") {
        return null;
      }
      return originalGetContext.call(
        this,
        type as "2d",
        options as CanvasRenderingContext2DSettings,
      );
    } as typeof HTMLCanvasElement.prototype.getContext;
  });

  await page.goto("/viewer.html");
  await page.waitForFunction(() => typeof document.body.dataset.error === "string", null, {
    timeout: 15_000,
  });
  await expect(page.getByTestId("viewer-error")).toBeVisible();
  await expect(page.getByTestId("viewer-error")).toContainText("WebGL is not available");
  await expect(page.getByTestId("viewer-controls")).toHaveCount(0);
  expect(pageErrors).toEqual([]);
});

test("controls stay touch-friendly on a narrow viewport", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 700 });
  await waitForViewerReady(page);
  await expect(page.getByTestId("viewer-controls")).toBeVisible();
  const playBox = await page.getByTestId("viewer-play").boundingBox();
  expect(playBox?.height ?? 0).toBeGreaterThanOrEqual(36);
  expect(playBox?.width ?? 0).toBeGreaterThanOrEqual(36);
  const controlsBox = await page.getByTestId("viewer-controls").boundingBox();
  expect(controlsBox?.width ?? 0).toBeLessThanOrEqual(390);
  const canvasBox = await page.getByTestId("viewer-canvas").boundingBox();
  expect(canvasBox?.height ?? 0).toBeGreaterThan(100);
  expect(controlsBox?.y ?? 0).toBeGreaterThanOrEqual(
    (canvasBox?.y ?? 0) + (canvasBox?.height ?? 0) - 1,
  );
});

test("narrow mobile viewport resizes cleanly while playback continues", async ({ page }) => {
  if (!(await supportsAudioPlayback(page))) {
    test.skip(true, "Web Audio playback is unavailable in this browser");
    return;
  }
  await page.setViewportSize({ width: 320, height: 640 });
  await waitForViewerReady(page);
  const layout = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
  }));
  expect(layout.scrollWidth).toBeLessThanOrEqual(layout.innerWidth + 1);
  const playBox = await page.getByTestId("viewer-play").boundingBox();
  expect(playBox?.height ?? 0).toBeGreaterThanOrEqual(36);
  expect(playBox?.width ?? 0).toBeGreaterThanOrEqual(36);
  const controlsBox = await page.getByTestId("viewer-controls").boundingBox();
  expect(controlsBox?.width ?? 0).toBeLessThanOrEqual(320);
  const canvas = page.getByTestId("viewer-canvas");
  expect((await canvas.boundingBox())?.height ?? 0).toBeGreaterThan(100);

  await page.getByTestId("viewer-play").click();
  await page.waitForFunction(() => (window.spinxdViewer?.currentTime ?? 0) > 0.1);
  const before = await canvas.evaluate((element) => {
    const node = element as HTMLCanvasElement;
    return { width: node.width, clientWidth: node.clientWidth };
  });
  await page.setViewportSize({ width: 640, height: 420 });
  await expect
    .poll(async () =>
      canvas.evaluate((element) => {
        const node = element as HTMLCanvasElement;
        return node.width === Math.max(1, Math.round(node.clientWidth * window.devicePixelRatio));
      }),
    )
    .toBe(true);
  const after = await canvas.evaluate((element) => {
    const node = element as HTMLCanvasElement;
    return { width: node.width, clientWidth: node.clientWidth };
  });
  expect(after.width).not.toBe(before.width);
  expect((await stateOf(page)).state).toBe("playing");
  await page.evaluate(() => window.spinxdViewer?.pause());
});
