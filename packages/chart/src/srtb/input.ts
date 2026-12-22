import { SrtbReadError } from "./errors.js";

export type SrtbRecord = Record<string, unknown>;

export type SrtbInput = string | ArrayBuffer | ArrayBufferView | SrtbRecord;

interface TextDecoderLike {
  decode(input?: Uint8Array): string;
}

type TextDecoderConstructor = new (
  label?: string,
  options?: { fatal?: boolean; ignoreBOM?: boolean },
) => TextDecoderLike;

export const isSrtbRecord = (value: unknown): value is SrtbRecord =>
  typeof value === "object" &&
  value !== null &&
  !Array.isArray(value) &&
  Object.prototype.toString.call(value) === "[object Object]";

const getTextDecoder = (): TextDecoderConstructor => {
  const candidate: unknown = (globalThis as unknown as Record<string, unknown>).TextDecoder;
  if (typeof candidate !== "function") {
    throw new SrtbReadError([
      { path: "input", message: "TextDecoder is not available in this runtime" },
    ]);
  }
  return candidate as TextDecoderConstructor;
};

const decodeUtf8 = (bytes: Uint8Array): string => {
  const Decoder = getTextDecoder();
  let text: string;
  try {
    text = new Decoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    throw new SrtbReadError([{ path: "input", message: "bytes must be valid UTF-8" }]);
  }
  return text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
};

const toBytes = (input: ArrayBuffer | ArrayBufferView): Uint8Array => {
  if (input instanceof ArrayBuffer) {
    return new Uint8Array(input);
  }
  if (!ArrayBuffer.isView(input)) {
    throw new SrtbReadError([{ path: "input", message: "must be a string, bytes or an object" }]);
  }
  const view = input;
  const buffer = view.buffer;
  const bytes = new Uint8Array(view.byteLength);
  bytes.set(new Uint8Array(buffer, view.byteOffset, view.byteLength));
  return bytes;
};

const parseText = (text: string): SrtbRecord => {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text) as unknown;
  } catch (error) {
    const detail = error instanceof Error ? error.message : "parse failed";
    throw new SrtbReadError([{ path: "input", message: `invalid JSON: ${detail}` }]);
  }
  if (!isSrtbRecord(parsed)) {
    throw new SrtbReadError([{ path: "input", message: "must decode to a JSON object" }]);
  }
  return parsed;
};

export const parseSrtbInput = (input: SrtbInput): SrtbRecord => {
  if (typeof input === "string") {
    const text = input.charCodeAt(0) === 0xfeff ? input.slice(1) : input;
    return parseText(text);
  }
  if (input instanceof ArrayBuffer || ArrayBuffer.isView(input)) {
    return parseText(decodeUtf8(toBytes(input)));
  }
  if (isSrtbRecord(input)) {
    return input;
  }
  throw new SrtbReadError([{ path: "input", message: "must be a string, bytes or an object" }]);
};
