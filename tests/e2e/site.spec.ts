/// <reference lib="dom" />

import { readFileSync } from "node:fs";
import { join } from "node:path";

import { expect, test, type Page } from "@playwright/test";

import { chooseViewerOption, supportsAudioPlayback } from "./support";

declare global {
  interface Window {
    __siteHardening?: { audioCreated: number; audioClosed: number };
  }
}

const demoDir = join(process.cwd(), "apps/site/public/demo");
const demoSrtb = readFileSync(join(demoDir, "nebula-runner.srtb"), "utf8");
const demoWav = readFileSync(join(demoDir, "nebula-runner.wav"));
const demoSrtbPath = join(demoDir, "nebula-runner.srtb");
const demoWavPath = join(demoDir, "nebula-runner.wav");

const waitForReady = async (page: Page, title = "Nebula Runner"): Promise<void> => {
  await expect(page.getByTestId("source-status")).toHaveAttribute("data-state", "ready", {
    timeout: 15_000,
  });
  await expect(page.getByTestId("track-title")).toHaveText(title);
};

const sliderValue = async (page: Page): Promise<number> =>
  Number(await page.getByTestId("viewer-scrub").inputValue());

test("site loads the original demo with metadata, difficulties and controls", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));

  await page.goto("/");
  await waitForReady(page);
  await expect(page.getByTestId("source-badge")).toHaveText("Demo track");
  await expect(page.getByTestId("track-artist")).toHaveText("SpinXD Viewer Contributors");
  await expect(page.getByTestId("track-charter")).toHaveText("Chart by SpinXD Viewer");
  await expect(page.getByTestId("cover-art")).toBeVisible();
  await expect(page.getByTestId("cover-fallback")).toBeHidden();
  await expect(page.getByTestId("viewer-controls")).toBeVisible();
  await expect(page.getByTestId("viewer-canvas")).toBeVisible();

  const pills = page.getByTestId("difficulty-pills").locator(".pill");
  await expect(pills).toHaveText(["Hard · 12", "Expert · 22", "RemiXD · 32"]);
  await expect(pills.nth(0)).toHaveClass(/is-active/);

  await chooseViewerOption(page, "viewer-difficulty", "5");
  await expect(page.getByTestId("source-status")).toHaveText("Ready · RemiXD");
  await expect(pills.nth(2)).toHaveClass(/is-active/);
  await expect(pills.nth(0)).not.toHaveClass(/is-active/);
  expect(errors).toEqual([]);
});

test("play demo button and built-in controls drive playback", async ({ page }) => {
  if (!(await supportsAudioPlayback(page))) {
    test.skip(true, "Web Audio playback is unavailable in this browser");
    return;
  }
  await page.goto("/");
  await waitForReady(page);

  await page.getByTestId("play-demo").click();
  await expect(page.getByTestId("play-demo")).toHaveText("Pause demo");
  await expect(page.getByTestId("viewer-play")).toHaveText("Pause");
  await expect.poll(() => sliderValue(page)).toBeGreaterThan(0.1);

  await page.getByTestId("play-demo").click();
  await expect(page.getByTestId("play-demo")).toHaveText("Play demo");
  await expect(page.getByTestId("viewer-play")).toHaveText("Play");
  const paused = await sliderValue(page);
  await page.waitForTimeout(150);
  expect(await sliderValue(page)).toBeCloseTo(paused, 1);

  await page.getByTestId("viewer-play").click();
  await expect(page.getByTestId("play-demo")).toHaveText("Pause demo");
  await page.getByTestId("viewer-play").click();
  await expect(page.getByTestId("play-demo")).toHaveText("Play demo");
});

test("AudioContext is created only when the user starts playback", async ({ page }) => {
  if (!(await supportsAudioPlayback(page))) {
    test.skip(true, "Web Audio playback is unavailable in this browser");
    return;
  }
  await page.addInitScript(() => {
    const OriginalAudioContext = window.AudioContext;
    const state = { count: 0 };
    class TrackedAudioContext extends OriginalAudioContext {
      constructor(options?: AudioContextOptions) {
        super(options);
        state.count += 1;
      }
    }
    window.AudioContext = TrackedAudioContext;
    Object.assign(window, { __audioContextCount: state });
  });
  await page.goto("/");
  await waitForReady(page);
  expect(
    await page.evaluate(
      () =>
        (window as unknown as { __audioContextCount: { count: number } }).__audioContextCount.count,
    ),
  ).toBe(0);

  await page.getByTestId("play-demo").click();
  await expect.poll(() => sliderValue(page)).toBeGreaterThan(0.1);
  expect(
    await page.evaluate(
      () =>
        (window as unknown as { __audioContextCount: { count: number } }).__audioContextCount.count,
    ),
  ).toBe(1);
});

test("local file selection loads chart and audio without network access", async ({ page }) => {
  const audioAvailable = await supportsAudioPlayback(page);
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("/");
  await waitForReady(page);

  const requests: string[] = [];
  page.on("request", (request) => requests.push(`${request.method()} ${request.url()}`));
  await page.route("**/*", (route) => route.abort());

  await page.getByTestId("chart-file").setInputFiles(demoSrtbPath);
  await page.getByTestId("audio-file").setInputFiles(demoWavPath);
  await waitForReady(page);

  await expect(page.getByTestId("source-badge")).toHaveText("Local files");
  await expect(page.getByTestId("cover-art")).toBeHidden();
  await expect(page.getByTestId("cover-fallback")).toBeVisible();
  await expect(page.getByTestId("file-selection")).toContainText(
    "Chart: nebula-runner.srtb · Audio: nebula-runner.wav",
  );
  expect(requests).toEqual([]);

  if (audioAvailable) {
    await page.getByTestId("viewer-play").click();
    await expect.poll(() => sliderValue(page)).toBeGreaterThan(0.1);
    await page.getByTestId("viewer-play").click();
  }
  expect(errors).toEqual([]);
});

test("drag and drop loads a local chart and audio pair", async ({ page }) => {
  await page.goto("/");
  await waitForReady(page);

  const audioBase64 = demoWav.toString("base64");
  await page.evaluate(
    ({ chartText, audioData }) => {
      const binary = atob(audioData);
      const bytes = new Uint8Array(binary.length);
      for (let index = 0; index < binary.length; index += 1) {
        bytes[index] = binary.charCodeAt(index);
      }
      const transfer = new DataTransfer();
      transfer.items.add(new File([chartText], "dropped-chart.srtb", { type: "application/json" }));
      transfer.items.add(new File([bytes], "dropped-audio.wav", { type: "audio/wav" }));
      const zone = document.querySelector('[data-testid="dropzone"]');
      if (!zone) throw new Error("dropzone missing");
      zone.dispatchEvent(
        new DragEvent("dragover", { bubbles: true, cancelable: true, dataTransfer: transfer }),
      );
      zone.dispatchEvent(
        new DragEvent("drop", { bubbles: true, cancelable: true, dataTransfer: transfer }),
      );
    },
    { chartText: demoSrtb, audioData: audioBase64 },
  );

  await waitForReady(page);
  await expect(page.getByTestId("source-badge")).toHaveText("Local files");
  await expect(page.getByTestId("file-selection")).toContainText("dropped-chart.srtb");
  await expect(page.getByTestId("file-selection")).toContainText("dropped-audio.wav");
});

test("URL loading supports form input and query deep links", async ({ page }) => {
  await page.route(
    (url) => url.pathname === "/remote-chart.srtb",
    (route) => route.fulfill({ status: 200, contentType: "application/json", body: demoSrtb }),
  );
  await page.route(
    (url) => url.pathname === "/remote-audio.wav",
    (route) => route.fulfill({ status: 200, contentType: "audio/wav", body: demoWav }),
  );

  await page.goto("/?chart=/remote-chart.srtb&audio=/remote-audio.wav");
  await waitForReady(page);
  await expect(page.getByTestId("source-badge")).toHaveText("From URLs");
  await expect(page.getByTestId("chart-url")).toHaveValue("/remote-chart.srtb");
  await expect(page.getByTestId("audio-url")).toHaveValue("/remote-audio.wav");
  await expect(page.getByTestId("cover-art")).toBeHidden();
  await expect(page.getByTestId("cover-fallback")).toBeVisible();

  await page.getByTestId("play-demo").click();
  await waitForReady(page);
  await expect(page.getByTestId("source-badge")).toHaveText("Demo track");
  await expect(page.getByTestId("cover-art")).toBeVisible();

  await page.getByTestId("chart-url").fill("/remote-chart.srtb");
  await page.getByTestId("audio-url").fill("/remote-audio.wav");
  await page.getByTestId("load-urls").click();
  await waitForReady(page);
  await expect(page.getByTestId("source-badge")).toHaveText("From URLs");
});

test("reloading a source destroys the previous viewer and closes audio", async ({ page }) => {
  if (!(await supportsAudioPlayback(page))) {
    test.skip(true, "Web Audio playback is unavailable in this browser");
    return;
  }
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.addInitScript(() => {
    const state = { audioCreated: 0, audioClosed: 0 };
    window.__siteHardening = state;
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
  });

  await page.goto("/");
  await waitForReady(page);
  await page.getByTestId("play-demo").click();
  await expect.poll(() => sliderValue(page)).toBeGreaterThan(0.1);

  await page.getByTestId("chart-file").setInputFiles(demoSrtbPath);
  await page.getByTestId("audio-file").setInputFiles(demoWavPath);
  await waitForReady(page);
  await expect(page.getByTestId("source-badge")).toHaveText("Local files");
  await expect
    .poll(async () => (await page.evaluate(() => window.__siteHardening?.audioClosed)) ?? 0)
    .toBeGreaterThanOrEqual(1);

  const result = await page.evaluate(() => {
    const host = document.querySelector<HTMLElement>(".spinxd-viewer");
    return {
      audioCreated: window.__siteHardening?.audioCreated ?? 0,
      audioClosed: window.__siteHardening?.audioClosed ?? 0,
      viewerRoots: document.querySelectorAll(".spinxd-viewer").length,
      canvases: host?.shadowRoot?.querySelectorAll("canvas").length ?? 0,
    };
  });
  expect(result.audioCreated).toBe(1);
  expect(result.audioClosed).toBeGreaterThanOrEqual(1);
  expect(result.viewerRoots).toBe(1);
  expect(result.canvases).toBe(1);
  expect(errors).toEqual([]);
});

test("missing URL fields, bad files and load errors show clear messages", async ({ page }) => {
  const pageErrors: string[] = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));
  await page.goto("/?chart=%2Fonly-chart.srtb");
  await waitForReady(page);
  await expect(page.getByTestId("site-alert")).toBeVisible();
  await expect(page.getByTestId("site-alert")).toContainText("Provide both chart and audio");

  await page.getByTestId("audio-url").fill("");
  await page.getByTestId("load-urls").click();
  await expect(page.getByTestId("site-alert")).toContainText("Enter both a chart URL");

  await page
    .getByTestId("chart-file")
    .setInputFiles({ name: "notes.txt", mimeType: "text/plain", buffer: Buffer.from("no") });
  await expect(page.getByTestId("site-alert")).toContainText(".srtb extension");

  await page.route("**/missing.srtb", (route) => route.fulfill({ status: 404, body: "missing" }));
  await page.route("**/missing.wav", (route) => route.fulfill({ status: 404, body: "missing" }));
  await page.getByTestId("chart-url").fill("/missing.srtb");
  await page.getByTestId("audio-url").fill("/missing.wav");
  await page.getByTestId("load-urls").click();
  await expect(page.getByTestId("source-status")).toHaveAttribute("data-state", "error");
  await expect(page.getByTestId("site-alert")).toContainText("Could not load chart");
  await expect(page.getByTestId("viewer-error")).toBeVisible();
  await expect(page.getByTestId("viewer-error")).toContainText("Could not load chart");
  expect(pageErrors).toEqual([]);
});

test("site remains usable on a narrow mobile viewport", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await waitForReady(page);
  await expect(page.getByTestId("viewer-controls")).toBeVisible();
  await expect(page.getByTestId("dropzone")).toBeVisible();
  await expect(page.getByTestId("play-demo")).toBeVisible();

  const layout = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
  }));
  expect(layout.scrollWidth).toBeLessThanOrEqual(layout.innerWidth + 1);

  const canvasBox = await page.getByTestId("viewer-canvas").boundingBox();
  const controlsBox = await page.getByTestId("viewer-controls").boundingBox();
  expect(canvasBox?.height ?? 0).toBeGreaterThan(100);
  expect(controlsBox?.y ?? 0).toBeGreaterThanOrEqual(
    (canvasBox?.y ?? 0) + (canvasBox?.height ?? 0) - 1,
  );
});
