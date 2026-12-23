import { afterEach, describe, expect, it, vi } from "vitest";

import { decodeAudioInput, type AudioInput } from "../../src/transport/index";

const fakeBuffer = { duration: 12 } as AudioBuffer;

const createDecodeContext = (decode?: (bytes: ArrayBuffer) => Promise<AudioBuffer>) => {
  const calls: ArrayBuffer[] = [];
  const decodeAudioData = vi.fn(async (bytes: ArrayBuffer) => {
    calls.push(bytes);
    return decode ? decode(bytes) : fakeBuffer;
  });
  const context = { decodeAudioData } as unknown as BaseAudioContext;
  return { context, calls, decodeAudioData };
};

const bytesOf = (buffer: ArrayBuffer): number[] => [...new Uint8Array(buffer)];

describe("decodeAudioInput", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("decodes ArrayBuffer and copied typed array views", async () => {
    const { context, calls } = createDecodeContext();

    const arrayBuffer = new Uint8Array([1, 2, 3, 4]).buffer;
    expect(await decodeAudioInput(context, arrayBuffer)).toBe(fakeBuffer);
    expect(bytesOf(calls[0]!)).toEqual([1, 2, 3, 4]);

    const backing = new Uint8Array([0, 1, 2, 3, 4]);
    const view = new Uint8Array(backing.buffer, 1, 2);
    await decodeAudioInput(context, view);
    expect(bytesOf(calls[1]!)).toEqual([1, 2]);
  });

  it("reads Blob inputs", async () => {
    const { context, calls } = createDecodeContext();
    const blob = new Blob([new Uint8Array([7, 8, 9])]);
    expect(await decodeAudioInput(context, blob)).toBe(fakeBuffer);
    expect(bytesOf(calls[0]!)).toEqual([7, 8, 9]);
  });

  it("fetches string and URL inputs", async () => {
    const { context, calls } = createDecodeContext();
    const fetchMock = vi.fn(() =>
      Promise.resolve({
        ok: true,
        status: 200,
        arrayBuffer: () => Promise.resolve(new Uint8Array([5, 6]).buffer),
      } as unknown as Response),
    );
    vi.stubGlobal("fetch", fetchMock);

    expect(await decodeAudioInput(context, "https://example.test/song.ogg")).toBe(fakeBuffer);
    expect(fetchMock).toHaveBeenCalledWith("https://example.test/song.ogg");
    expect(bytesOf(calls[0]!)).toEqual([5, 6]);

    await decodeAudioInput(context, new URL("https://example.test/other.mp3"));
    expect(fetchMock).toHaveBeenLastCalledWith("https://example.test/other.mp3");
    expect(bytesOf(calls[1]!)).toEqual([5, 6]);
  });

  it("reports fetch and decode failures clearly", async () => {
    const { context } = createDecodeContext();

    vi.stubGlobal(
      "fetch",
      vi.fn(() =>
        Promise.resolve({
          ok: false,
          status: 404,
          arrayBuffer: () => Promise.resolve(new ArrayBuffer(0)),
        } as unknown as Response),
      ),
    );
    await expect(decodeAudioInput(context, "https://example.test/missing.ogg")).rejects.toThrow(
      "HTTP 404",
    );

    vi.stubGlobal(
      "fetch",
      vi.fn(() => Promise.reject(new Error("network down"))),
    );
    await expect(decodeAudioInput(context, "https://example.test/down.ogg")).rejects.toThrow(
      "Could not load audio",
    );

    const failing = createDecodeContext(() => Promise.reject(new Error("bad codec")));
    await expect(decodeAudioInput(failing.context, new Uint8Array([1]).buffer)).rejects.toThrow(
      "Could not decode audio data",
    );

    const input = 42 as unknown as AudioInput;
    await expect(decodeAudioInput(context, input)).rejects.toThrow(TypeError);
  });
});
