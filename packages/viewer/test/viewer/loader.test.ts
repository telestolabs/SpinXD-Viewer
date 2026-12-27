/// <reference types="node" />

import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { afterEach, describe, expect, it, vi } from "vitest";
import type { Timeline } from "@telestolabs/spinxd-chart";

import { loadAudio, loadChart } from "../../src/loader.js";
import type { ViewerAudioInput, ViewerChartInput } from "../../src/viewer-types.js";

const fixturesDir = join(dirname(fileURLToPath(import.meta.url)), "../../../chart/test/fixtures");
const timelineDir = join(fixturesDir, "timeline");
const srtbDir = join(fixturesDir, "srtb");

const timelineText = (name = "six-difficulties-remixd.timeline.json"): string =>
  readFileSync(join(timelineDir, name), "utf8");
const srtbText = (name = "six-difficulties-remixd.srtb"): string =>
  readFileSync(join(srtbDir, name), "utf8");
const timelineObject = (name = "six-difficulties-remixd.timeline.json"): Timeline =>
  JSON.parse(timelineText(name)) as Timeline;

const fakeDecodeContext = () => {
  const decodeAudioData = vi.fn(() => Promise.resolve({ duration: 12 } as AudioBuffer));
  return { context: { decodeAudioData } as unknown as BaseAudioContext, decodeAudioData };
};

describe("loadChart", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("accepts an already parsed Timeline object", async () => {
    const input = timelineObject();
    const timeline = await loadChart(input);
    expect(timeline).toBe(input);
    expect(timeline.metadata.title).toBeTruthy();
  });

  it("reads raw SRTB text and bytes, including a leading BOM", async () => {
    const text = srtbText();
    const fromText = await loadChart(text);
    expect(
      fromText.difficulties.filter((entry) => entry.active).map((entry) => entry.label),
    ).toEqual(["Hard", "Expert", "XD", "RemiXD"]);

    const bytes = new TextEncoder().encode(`\uFEFF${text}`);
    const fromBytes = await loadChart(bytes);
    expect(fromBytes.metadata.title).toBe(fromText.metadata.title);

    const buffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
    const fromBuffer = await loadChart(buffer);
    expect(fromBuffer.metadata.title).toBe(fromText.metadata.title);
  });

  it("reads Blob and File inputs", async () => {
    const text = timelineText();
    const blob = new Blob([text], { type: "application/json" });
    expect((await loadChart(blob)).metadata.title).toBe(timelineObject().metadata.title);

    const file = new File([text], "chart.timeline.json", { type: "application/json" });
    expect((await loadChart(file)).metadata.title).toBe(timelineObject().metadata.title);
  });

  it("fetches URL strings and URL objects and reports HTTP failures", async () => {
    const fetchMock = vi.fn(() =>
      Promise.resolve({
        ok: true,
        status: 200,
        text: () => Promise.resolve(srtbText()),
      } as unknown as Response),
    );
    vi.stubGlobal("fetch", fetchMock);

    const fromString = await loadChart("https://example.test/chart.srtb");
    const fromUrl = await loadChart(new URL("https://example.test/other.srtb"));
    expect(fromString.metadata.title).toBe(fromUrl.metadata.title);
    expect(fetchMock).toHaveBeenNthCalledWith(1, "https://example.test/chart.srtb");
    expect(fetchMock).toHaveBeenNthCalledWith(2, "https://example.test/other.srtb");

    vi.stubGlobal(
      "fetch",
      vi.fn(() =>
        Promise.resolve({
          ok: false,
          status: 404,
          text: () => Promise.resolve("missing"),
        } as unknown as Response),
      ),
    );
    await expect(loadChart("https://example.test/missing.srtb")).rejects.toThrow("HTTP 404");

    vi.stubGlobal(
      "fetch",
      vi.fn(() => Promise.reject(new Error("network down"))),
    );
    await expect(loadChart("https://example.test/down.srtb")).rejects.toThrow(
      "Could not load chart",
    );
  });

  it("reports invalid JSON, invalid UTF-8, invalid Timeline and invalid SRTB clearly", async () => {
    await expect(loadChart("")).rejects.toThrow("chart data is empty");
    await expect(loadChart("  \n\t ")).rejects.toThrow("chart data is empty");
    await expect(loadChart(new Uint8Array([]))).rejects.toThrow("chart data is empty");
    await expect(loadChart("{not json")).rejects.toThrow("Invalid chart data");
    await expect(loadChart("[]")).rejects.toThrow("expected a JSON object");
    await expect(loadChart(new Uint8Array([0xff, 0xfe]))).rejects.toThrow("valid UTF-8");
    await expect(loadChart({ version: 1 })).rejects.toThrow("Invalid Timeline");
    await expect(
      loadChart(
        '{"unityObjectValuesContainer":{"values":[]},"largeStringValuesContainer":{"values":[]},"clipInfoCount":1}',
      ),
    ).rejects.toThrow();
    await expect(loadChart(42 as unknown as ViewerChartInput)).rejects.toThrow(TypeError);
  });
});

describe("loadAudio", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("delegates to the audio decoder with clear failures", async () => {
    const { context, decodeAudioData } = fakeDecodeContext();
    const buffer = await loadAudio(context, new Uint8Array([1, 2, 3]).buffer);
    expect(buffer.duration).toBe(12);
    expect(decodeAudioData).toHaveBeenCalledTimes(1);

    await expect(loadAudio(context, 42 as unknown as ViewerAudioInput)).rejects.toThrow(TypeError);

    vi.stubGlobal(
      "fetch",
      vi.fn(() =>
        Promise.resolve({
          ok: false,
          status: 500,
          arrayBuffer: () => Promise.resolve(new ArrayBuffer(0)),
        } as unknown as Response),
      ),
    );
    await expect(loadAudio(context, "https://example.test/missing.ogg")).rejects.toThrow(
      "HTTP 500",
    );
  });
});
