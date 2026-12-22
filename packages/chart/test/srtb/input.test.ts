/// <reference types="node" />

import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import { SrtbReadError } from "../../src/srtb/errors";
import { parseSrtbInput } from "../../src/srtb/input";

const fixturesDir = join(dirname(fileURLToPath(import.meta.url)), "../fixtures/srtb");
const fixtureText = readFileSync(join(fixturesDir, "format2-all-notes.srtb"), "utf8");

const expectReadError = (input: unknown, path: string): void => {
  try {
    parseSrtbInput(input as never);
    throw new Error("expected parseSrtbInput to throw");
  } catch (error) {
    expect(error).toBeInstanceOf(SrtbReadError);
    const readError = error as SrtbReadError;
    expect(readError.issues.some((issue) => issue.path === path)).toBe(true);
  }
};

describe("parseSrtbInput", () => {
  it("accepts raw text and strips a BOM", () => {
    const parsed = parseSrtbInput(fixtureText);
    expect(Object.keys(parsed)).toEqual([
      "unityObjectValuesContainer",
      "largeStringValuesContainer",
      "clipInfoCount",
    ]);

    const withBom = parseSrtbInput(`\uFEFF${fixtureText}`);
    expect(withBom).toEqual(parsed);
  });

  it("accepts UTF-8 bytes from typed arrays, offsets and ArrayBuffer", () => {
    const expected = parseSrtbInput(fixtureText);
    const bytes = Buffer.from(fixtureText, "utf8");
    expect(parseSrtbInput(new Uint8Array(bytes))).toEqual(expected);
    expect(parseSrtbInput(bytes)).toEqual(expected);

    const arrayBuffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
    expect(parseSrtbInput(arrayBuffer)).toEqual(expected);

    const padded = Buffer.concat([Buffer.from("xxxx"), bytes, Buffer.from("yyyy")]);
    const view = new DataView(padded.buffer, padded.byteOffset + 4, bytes.length);
    expect(parseSrtbInput(view)).toEqual(expected);
    const sliced = new Uint8Array(padded.buffer, padded.byteOffset + 4, bytes.length);
    expect(parseSrtbInput(sliced)).toEqual(expected);
  });

  it("accepts an already-parsed object by reference", () => {
    const object = JSON.parse(fixtureText) as Record<string, unknown>;
    expect(parseSrtbInput(object)).toBe(object);
  });

  it("reports clear errors for invalid input", () => {
    expectReadError("{not json", "input");
    expectReadError("[]", "input");
    expectReadError('"text"', "input");
    expectReadError("42", "input");
    expectReadError(new Uint8Array([0xff, 0xfe]), "input");
    expectReadError(42, "input");
    expectReadError(null, "input");
    expectReadError([], "input");
  });
});
