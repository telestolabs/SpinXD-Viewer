/// <reference lib="dom" />

import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { readFile } from "node:fs/promises";
import { dirname, extname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { expect, test, type Page } from "@playwright/test";

import {
  installHangingWorker,
  latestViewerGain,
  supportsAudioPlayback,
  trackViewerGainNodes,
  viewerOptionLabels,
} from "./support";

interface ViewerElement extends HTMLElement {
  chart?: unknown;
  audio?: unknown;
  difficulty?: unknown;
  normalizeLoudness?: boolean;
}

interface ViewerReadyDetail {
  timeline: { metadata: { title: string } };
  difficulty: { label: string };
  difficulties: Array<{ label: string }>;
}

interface ViewerErrorDetail {
  error: Error;
}

interface DifficultyChangeDetail {
  difficulty: { label: string };
}

interface ElementModule {
  SpinXDViewerElement: CustomElementConstructor;
  registerViewerElement(tagName?: string): CustomElementConstructor;
}

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const MIME_TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".srtb": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".wav": "audio/wav",
};

let server: Server;
let baseURL = "";

const serveFile = async (request: IncomingMessage, response: ServerResponse): Promise<void> => {
  try {
    const pathname = decodeURIComponent(new URL(request.url ?? "/", "http://localhost").pathname);
    const filePath = resolve(root, `.${pathname}`);
    if (filePath !== root && !filePath.startsWith(`${root}/`)) {
      response.statusCode = 403;
      response.end("Forbidden");
      return;
    }
    const body = await readFile(filePath);
    response.setHeader("content-type", MIME_TYPES[extname(filePath)] ?? "application/octet-stream");
    response.end(body);
  } catch {
    response.statusCode = 404;
    response.end("Not found");
  }
};

test.beforeAll(async () => {
  server = createServer((request, response) => {
    void serveFile(request, response);
  });
  await new Promise<void>((resolveListen) => server.listen(0, "127.0.0.1", resolveListen));
  const address = server.address();
  if (!address || typeof address === "string") {
    throw new Error("Static test server did not start");
  }
  baseURL = `http://127.0.0.1:${address.port}`;
});

test.afterAll(async () => {
  await new Promise<void>((resolveClose) => server.close(() => resolveClose()));
});

const waitForElementReady = async (
  page: Page,
  selector = "spinxd-viewer",
  timeout = 15_000,
): Promise<void> => {
  await page.waitForFunction(
    (target) => {
      const element = document.querySelector(target);
      const mount = element?.shadowRoot?.querySelector<HTMLElement>(
        "[data-testid='spinxd-element-mount']",
      );
      const host = mount?.querySelector<HTMLElement>(".spinxd-viewer");
      return host?.dataset.state === "ready";
    },
    selector,
    { timeout },
  );
};

test("plain HTML example loads URLs and plays with built-in controls", async ({ page }) => {
  const audioAvailable = await supportsAudioPlayback(page);
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });

  await page.goto(`${baseURL}/examples/plain.html`);
  await waitForElementReady(page);

  const element = page.locator("spinxd-viewer");
  await expect(element).toHaveCount(1);
  const box = await element.boundingBox();
  expect(box?.width ?? 0).toBeGreaterThan(200);
  expect(box?.height ?? 0).toBeGreaterThan(150);

  const status = await page.evaluate(() => {
    const element = document.querySelector<ViewerElement>("spinxd-viewer");
    return {
      defined: customElements.get("spinxd-viewer") !== undefined,
      chart: typeof element?.chart,
      audio: typeof element?.audio,
      difficulty: element?.difficulty,
    };
  });
  expect(status).toEqual({
    defined: true,
    chart: "string",
    audio: "string",
    difficulty: "expert",
  });

  const play = page.getByTestId("viewer-play");
  await expect(play).toBeVisible();
  await expect(play).toHaveText("Play");
  const options = await viewerOptionLabels(page, "viewer-difficulty");
  expect(options).toEqual(["Hard", "Expert", "RemiXD"]);
  if (audioAvailable) {
    await play.click();
    await expect(play).toHaveText("Pause");
    await play.click();
    await expect(play).toHaveText("Play");
  }
  expect(errors).toEqual([]);
});

test("JavaScript API example loads with the built browser bundle", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });

  await page.goto(`${baseURL}/examples/javascript.html`);
  await page.waitForFunction(
    () => document.querySelector<HTMLElement>("#preview .spinxd-viewer")?.dataset.state === "ready",
    null,
    { timeout: 15_000 },
  );
  await expect(page.getByTestId("viewer-controls")).toBeVisible();
  await expect(page.getByTestId("viewer-canvas")).toBeVisible();
  const options = await viewerOptionLabels(page, "viewer-difficulty");
  expect(options).toEqual(["Hard", "Expert", "RemiXD"]);
  expect(errors).toEqual([]);
});

test("properties accept File, Blob and Timeline inputs with events", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto(`${baseURL}/examples/plain.html`);

  const fromFile = await page.evaluate(async () => {
    const chartResponse = await fetch("/examples/demo/nebula-runner.srtb");
    const audioResponse = await fetch("/examples/demo/nebula-runner.wav");
    const chartText = await chartResponse.text();
    const audioBlob = await audioResponse.blob();

    const element = document.createElement("spinxd-viewer") as ViewerElement;
    element.style.width = "640px";
    element.style.height = "360px";
    element.difficulty = "expert";
    element.chart = new File([chartText], "nebula-runner.srtb", { type: "application/json" });
    element.audio = audioBlob;

    const events: string[] = [];
    const ready = new Promise<ViewerReadyDetail>((resolveReady, rejectReady) => {
      element.addEventListener("ready", (event) => {
        events.push("ready");
        resolveReady((event as CustomEvent<ViewerReadyDetail>).detail);
      });
      element.addEventListener("error", (event: Event) => {
        events.push("error");
        rejectReady((event as CustomEvent<ViewerErrorDetail>).detail.error);
      });
    });
    document.body.append(element);
    const detail = await Promise.race([
      ready,
      new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error("element ready timeout")), 15_000),
      ),
    ]);
    return {
      title: detail.timeline.metadata.title,
      difficulty: detail.difficulty.label,
      events,
      chartIsFile: element.chart instanceof File,
      audioIsBlob: element.audio instanceof Blob,
      hasControls:
        element.shadowRoot?.querySelector<HTMLElement>(".spinxd-viewer") instanceof HTMLElement,
    };
  });
  expect(fromFile).toMatchObject({
    title: "Nebula Runner",
    difficulty: "Expert",
    events: ["ready"],
    chartIsFile: true,
    audioIsBlob: true,
    hasControls: true,
  });

  const fromTimeline = await page.evaluate(async () => {
    const response = await fetch(
      "/packages/chart/test/fixtures/timeline/six-difficulties-remixd.timeline.json",
    );
    const timeline = (await response.json()) as unknown;
    const audioBlob = await (await fetch("/examples/demo/nebula-runner.wav")).blob();

    const element = document.createElement("spinxd-viewer") as ViewerElement;
    element.style.width = "640px";
    element.style.height = "360px";
    element.chart = timeline;
    element.audio = audioBlob;

    const ready = new Promise<ViewerReadyDetail>((resolveReady, rejectReady) => {
      element.addEventListener("ready", (event) =>
        resolveReady((event as CustomEvent<ViewerReadyDetail>).detail),
      );
      element.addEventListener("error", (event: Event) =>
        rejectReady((event as CustomEvent<ViewerErrorDetail>).detail.error),
      );
    });
    document.body.append(element);
    const detail = await Promise.race([
      ready,
      new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error("element ready timeout")), 15_000),
      ),
    ]);
    return {
      title: detail.timeline.metadata.title,
      difficulty: detail.difficulty.label,
      difficulties: detail.difficulties.map((entry) => entry.label),
    };
  });
  expect(fromTimeline).toEqual({
    title: "Sixfold",
    difficulty: "Hard",
    difficulties: ["Hard", "Expert", "XD", "RemiXD"],
  });
  expect(errors).toEqual([]);
});

test("difficulty changes, event forwarding and registration helper work", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto(`${baseURL}/examples/plain.html`);
  await waitForElementReady(page);

  const result = await page.evaluate(async () => {
    const element = document.querySelector<ViewerElement>("spinxd-viewer");
    if (!element) throw new Error("example element missing");
    const events: string[] = [];
    element.addEventListener("difficultychange", (event) => {
      const detail = (event as CustomEvent<DifficultyChangeDetail>).detail;
      events.push(`difficulty:${detail.difficulty.label}`);
    });
    element.addEventListener("play", () => events.push("play"));
    element.addEventListener("pause", () => events.push("pause"));
    element.addEventListener("error", (event: Event) => {
      const detail = (event as CustomEvent<ViewerErrorDetail>).detail;
      events.push(`error:${detail.error.message}`);
    });

    element.setAttribute("difficulty", "remixd");
    await new Promise((resolveWait) => setTimeout(resolveWait, 50));
    element.difficulty = 2;
    await new Promise((resolveWait) => setTimeout(resolveWait, 50));
    element.setAttribute("difficulty", "missing");
    await new Promise((resolveWait) => setTimeout(resolveWait, 50));

    const elementEntry: string =
      "/node_modules/@telestolabs/spinxd-viewer/dist/browser/spinxd-viewer.js";
    const module = (await import(elementEntry)) as unknown as ElementModule;
    const registered = module.registerViewerElement("custom-preview");
    const custom = document.createElement("custom-preview");
    custom.setAttribute("chart-src", "/examples/demo/nebula-runner.srtb");
    custom.setAttribute("audio-src", "/examples/demo/nebula-runner.wav");
    const customReady = new Promise<void>((resolveReady, rejectReady) => {
      custom.addEventListener("ready", () => resolveReady());
      custom.addEventListener("error", (event: Event) =>
        rejectReady((event as CustomEvent<ViewerErrorDetail>).detail.error),
      );
    });
    document.body.append(custom);
    await Promise.race([
      customReady,
      new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error("custom tag ready timeout")), 15_000),
      ),
    ]);

    const derived = Object.getPrototypeOf(registered) as unknown;
    return {
      derivedConstructor: derived === module.SpinXDViewerElement,
      registeredTag: customElements.get("custom-preview") === registered,
      customTag: custom.tagName,
      events,
      difficulty: element.difficulty,
    };
  });

  expect(result.derivedConstructor).toBe(true);
  expect(result.registeredTag).toBe(true);
  expect(result.customTag).toBe("CUSTOM-PREVIEW");
  expect(result.events).toContain("difficulty:RemiXD");
  expect(result.events).toContain("difficulty:Hard");
  expect(result.events.some((entry) => entry.startsWith("error:"))).toBe(true);
  expect(result.difficulty).toBe("missing");
  expect(errors).toEqual([]);
});

test("malformed element input shows a clear error and recovers on reload", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto(`${baseURL}/examples/plain.html`);
  await waitForElementReady(page);

  const result = await page.evaluate(async () => {
    const element = document.querySelector<ViewerElement>("spinxd-viewer");
    if (!element) throw new Error("example element missing");
    const chartText = await (await fetch("/examples/demo/nebula-runner.srtb")).text();
    const audioBlob = await (await fetch("/examples/demo/nebula-runner.wav")).blob();
    const nextEvent = (type: string) =>
      new Promise<Event>((resolve) => element.addEventListener(type, resolve, { once: true }));

    const errorPromise = nextEvent("error");
    element.chart = new Blob([""], { type: "application/json" });
    const errorEvent = await errorPromise;
    const errorDetail = (errorEvent as CustomEvent<ViewerErrorDetail>).detail;
    const mount = element.shadowRoot?.querySelector<HTMLElement>(
      "[data-testid='spinxd-element-mount']",
    );
    const brokenHost = mount?.querySelector<HTMLElement>(".spinxd-viewer");
    const brokenError = brokenHost?.shadowRoot?.querySelector<HTMLElement>(
      '[data-testid="viewer-error"]',
    );

    const readyPromise = nextEvent("ready");
    element.chart = new File([chartText], "nebula-runner.srtb", { type: "application/json" });
    element.audio = audioBlob;
    const readyEvent = await readyPromise;
    const readyDetail = (readyEvent as CustomEvent<ViewerReadyDetail>).detail;
    const recoveredHost = mount?.querySelector<HTMLElement>(".spinxd-viewer");
    const recoveredError = recoveredHost?.shadowRoot?.querySelector<HTMLElement>(
      '[data-testid="viewer-error"]',
    );
    const viewerCount = mount?.querySelectorAll(".spinxd-viewer").length ?? 0;
    element.remove();
    const remainingAfterRemove = mount?.querySelectorAll(".spinxd-viewer").length ?? 0;

    return {
      errorMessage: errorDetail.error.message,
      brokenErrorVisible: brokenError ? !brokenError.hidden : false,
      brokenErrorText: brokenError?.textContent ?? "",
      recoveredTitle: readyDetail.timeline.metadata.title,
      recoveredState: recoveredHost?.dataset.state,
      recoveredErrorHidden: recoveredError?.hidden ?? false,
      viewerCount,
      remainingAfterRemove,
    };
  });

  expect(result.errorMessage).toContain("chart data is empty");
  expect(result.brokenErrorVisible).toBe(true);
  expect(result.brokenErrorText).toContain("chart data is empty");
  expect(result.recoveredTitle).toBe("Nebula Runner");
  expect(result.recoveredState).toBe("ready");
  expect(result.recoveredErrorHidden).toBe(true);
  expect(result.viewerCount).toBe(1);
  expect(result.remainingAfterRemove).toBe(0);
  expect(errors).toEqual([]);
});

test("reloading element inputs cancels pending loudness analysis", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await installHangingWorker(page);
  await page.goto(`${baseURL}/examples/plain.html`);
  await page.waitForFunction(() => (window.__workerProbe?.created ?? 0) > 0);
  expect(await page.evaluate(() => window.__workerProbe?.terminated ?? 0)).toBe(0);

  await page.evaluate(() => {
    const element = document.querySelector<ViewerElement>("spinxd-viewer");
    if (!element) throw new Error("example element missing");
    element.chart = "/examples/demo/nebula-runner.srtb";
  });
  await expect
    .poll(async () => (await page.evaluate(() => window.__workerProbe?.terminated)) ?? 0)
    .toBeGreaterThanOrEqual(1);
  await expect
    .poll(async () => (await page.evaluate(() => window.__workerProbe?.created)) ?? 0)
    .toBeGreaterThanOrEqual(2);

  await page.evaluate(() => document.querySelector("spinxd-viewer")?.remove());
  await expect
    .poll(async () => (await page.evaluate(() => window.__workerProbe?.terminated)) ?? 0)
    .toBeGreaterThanOrEqual(2);
  expect(errors).toEqual([]);
});

test("normalize-loudness property and attribute control element normalisation", async ({
  page,
}) => {
  if (!(await supportsAudioPlayback(page))) {
    test.skip(true, "Web Audio playback is unavailable in this browser");
    return;
  }
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await trackViewerGainNodes(page);
  await page.goto(`${baseURL}/examples/plain.html`);
  await waitForElementReady(page);

  await page.evaluate(() => {
    const sampleRate = 48000;
    const frames = sampleRate * 4;
    const buffer = new ArrayBuffer(44 + frames * 2);
    const view = new DataView(buffer);
    const writeAscii = (offset: number, text: string): void => {
      for (let index = 0; index < text.length; index += 1) {
        view.setUint8(offset + index, text.charCodeAt(index));
      }
    };
    writeAscii(0, "RIFF");
    view.setUint32(4, 36 + frames * 2, true);
    writeAscii(8, "WAVE");
    writeAscii(12, "fmt ");
    view.setUint32(16, 16, true);
    view.setUint16(20, 1, true);
    view.setUint16(22, 1, true);
    view.setUint32(24, sampleRate, true);
    view.setUint32(28, sampleRate * 2, true);
    view.setUint16(32, 2, true);
    view.setUint16(34, 16, true);
    writeAscii(36, "data");
    view.setUint32(40, frames * 2, true);
    for (let frame = 0; frame < frames; frame += 1) {
      const sample = 0.1 * Math.sin((2 * Math.PI * 997 * frame) / sampleRate);
      view.setInt16(44 + frame * 2, Math.round(sample * 32767), true);
    }
    const element = document.querySelector<ViewerElement>("spinxd-viewer");
    if (!element) throw new Error("example element missing");
    element.audio = new Blob([buffer], { type: "audio/wav" });
  });
  await waitForElementReady(page);

  await page.getByTestId("viewer-play").click();
  await expect(page.getByTestId("viewer-play")).toHaveText("Pause");
  await expect.poll(async () => await latestViewerGain(page)).toBeGreaterThan(0);
  const normalizedGain = (await latestViewerGain(page))!;
  const normalizedVolume = Number(await page.getByTestId("viewer-volume").inputValue());
  expect(normalizedGain).toBeGreaterThan(normalizedVolume * 1.8);
  expect(normalizedGain / normalizedVolume).toBeCloseTo(10 ** (7 / 20), 1);

  await page.evaluate(() => {
    const element = document.querySelector<ViewerElement>("spinxd-viewer");
    if (!element) throw new Error("example element missing");
    element.normalizeLoudness = false;
  });
  await waitForElementReady(page);
  await page.getByTestId("viewer-play").click();
  await expect(page.getByTestId("viewer-play")).toHaveText("Pause");
  await expect.poll(async () => await latestViewerGain(page)).toBeGreaterThan(0);
  const unityGain = (await latestViewerGain(page))!;
  const unityVolume = Number(await page.getByTestId("viewer-volume").inputValue());
  expect(unityGain).toBeCloseTo(unityVolume, 3);

  await page.evaluate(() => {
    const element = document.querySelector<ViewerElement>("spinxd-viewer");
    if (!element) throw new Error("example element missing");
    element.normalizeLoudness = true;
    element.setAttribute("normalize-loudness", "false");
    const invalid = (() => {
      try {
        element.normalizeLoudness = "false" as unknown as boolean;
        return false;
      } catch {
        return true;
      }
    })();
    if (!invalid) throw new Error("invalid normalizeLoudness value was accepted");
  });
  await waitForElementReady(page);
  await page.getByTestId("viewer-play").click();
  await expect(page.getByTestId("viewer-play")).toHaveText("Pause");
  await expect.poll(async () => await latestViewerGain(page)).toBeGreaterThan(0);
  const attributeUnityGain = (await latestViewerGain(page))!;
  const attributeUnityVolume = Number(await page.getByTestId("viewer-volume").inputValue());
  expect(attributeUnityGain).toBeCloseTo(attributeUnityVolume, 3);
  expect(normalizedGain / unityGain).toBeCloseTo(10 ** (7 / 20), 1);
  expect(errors).toEqual([]);
});
