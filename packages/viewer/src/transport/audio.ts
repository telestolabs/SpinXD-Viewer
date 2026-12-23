export type AudioInput = ArrayBuffer | ArrayBufferView | Blob | string | URL;

const copyView = (view: ArrayBufferView): ArrayBuffer => {
  const source = new Uint8Array(view.buffer, view.byteOffset, view.byteLength);
  const copy = new Uint8Array(view.byteLength);
  copy.set(source);
  return copy.buffer;
};

const fetchArrayBuffer = async (url: string): Promise<ArrayBuffer> => {
  let response: Response;
  try {
    response = await fetch(url);
  } catch (error) {
    throw new Error(`Could not load audio from ${url}`, { cause: error });
  }
  if (!response.ok) {
    throw new Error(`Could not load audio from ${url}: HTTP ${response.status}`);
  }
  return response.arrayBuffer();
};

const readAudioBytes = async (input: AudioInput): Promise<ArrayBuffer> => {
  if (input instanceof ArrayBuffer) {
    return input.slice(0);
  }
  if (ArrayBuffer.isView(input)) {
    return copyView(input);
  }
  if (typeof Blob !== "undefined" && input instanceof Blob) {
    return input.arrayBuffer();
  }
  if (typeof URL !== "undefined" && input instanceof URL) {
    return fetchArrayBuffer(input.href);
  }
  if (typeof input === "string") {
    return fetchArrayBuffer(input);
  }
  throw new TypeError("Audio input must be an ArrayBuffer, bytes, Blob, URL or string");
};

export const decodeAudioInput = async (
  context: BaseAudioContext,
  input: AudioInput,
): Promise<AudioBuffer> => {
  const bytes = await readAudioBytes(input);
  try {
    return await context.decodeAudioData(bytes);
  } catch (error) {
    throw new Error("Could not decode audio data", { cause: error });
  }
};
