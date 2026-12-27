import { readSrtb, validateTimeline, type Timeline } from "@telestolabs/spinxd-chart";

import { decodeAudioInput } from "./transport/audio.js";
import type { ViewerAudioInput, ViewerChartInput } from "./viewer-types.js";

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" &&
  value !== null &&
  !Array.isArray(value) &&
  Object.prototype.toString.call(value) === "[object Object]";

const looksLikeSrtb = (value: Record<string, unknown>): boolean =>
  "unityObjectValuesContainer" in value ||
  "largeStringValuesContainer" in value ||
  "TrackInfo" in value ||
  "ClipInfo" in value ||
  Object.keys(value).some((key) => key.startsWith("TrackData_"));

const formatIssues = (issues: readonly { path: string; message: string }[]): string =>
  issues
    .slice(0, 3)
    .map((issue) => `${issue.path}: ${issue.message}`)
    .join("; ");

const timelineFromRecord = (record: Record<string, unknown>): Timeline => {
  const result = validateTimeline(record);
  if (result.ok) return result.timeline;
  if (looksLikeSrtb(record)) {
    return readSrtb(record);
  }
  throw new Error(`Invalid Timeline: ${formatIssues(result.issues)}`);
};

const timelineFromText = (text: string): Timeline => {
  const source = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
  if (source.trim().length === 0) {
    throw new Error("Invalid chart data: chart data is empty");
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(source) as unknown;
  } catch (error) {
    throw new Error(
      `Invalid chart data: ${error instanceof Error ? error.message : "invalid JSON"}`,
      { cause: error },
    );
  }
  if (!isRecord(parsed)) {
    throw new Error("Invalid chart data: expected a JSON object");
  }
  return timelineFromRecord(parsed);
};

const timelineFromBytes = (bytes: ArrayBuffer | ArrayBufferView): Timeline => {
  const view =
    bytes instanceof ArrayBuffer
      ? new Uint8Array(bytes)
      : new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let text: string;
  try {
    text = new TextDecoder("utf-8", { fatal: true }).decode(view);
  } catch (error) {
    throw new Error("Invalid chart data: bytes must be valid UTF-8", { cause: error });
  }
  return timelineFromText(text);
};

const timelineFromUrl = async (url: string): Promise<Timeline> => {
  let response: Response;
  try {
    response = await fetch(url);
  } catch (error) {
    throw new Error(`Could not load chart from ${url}`, { cause: error });
  }
  if (!response.ok) {
    throw new Error(`Could not load chart from ${url}: HTTP ${response.status}`);
  }
  return timelineFromText(await response.text());
};

const isInlineJson = (value: string): boolean => {
  const trimmed = value.trimStart();
  return trimmed.startsWith("{") || trimmed.startsWith("[");
};

export const loadChart = async (input: ViewerChartInput): Promise<Timeline> => {
  if (typeof input === "string") {
    if (input.trim().length === 0 || isInlineJson(input)) {
      return timelineFromText(input);
    }
    return timelineFromUrl(input);
  }
  if (typeof URL !== "undefined" && input instanceof URL) {
    return timelineFromUrl(input.href);
  }
  if (input instanceof ArrayBuffer || ArrayBuffer.isView(input)) {
    return timelineFromBytes(input);
  }
  if (typeof Blob !== "undefined" && input instanceof Blob) {
    return timelineFromBytes(await input.arrayBuffer());
  }
  if (isRecord(input)) {
    return timelineFromRecord(input);
  }
  throw new TypeError("Chart input must be a Timeline, SRTB data, Blob, URL or object");
};

export const loadAudio = (
  context: BaseAudioContext,
  input: ViewerAudioInput,
): Promise<AudioBuffer> => decodeAudioInput(context, input);
