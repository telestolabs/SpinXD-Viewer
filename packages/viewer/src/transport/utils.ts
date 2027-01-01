export const DEFAULT_VOLUME = 0.25;

export const assertFiniteNumber = (value: number, name: string): void => {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    throw new RangeError(`${name} must be a finite number`);
  }
};

export const assertPositiveRate = (rate: number): void => {
  assertFiniteNumber(rate, "playbackRate");
  if (rate <= 0) {
    throw new RangeError("playbackRate must be greater than 0");
  }
};

export const validateDuration = (duration: number, name = "duration"): void => {
  assertFiniteNumber(duration, name);
  if (duration < 0) {
    throw new RangeError(`${name} must be at least 0`);
  }
};

export const clamp = (value: number, min: number, max: number): number =>
  Math.min(max, Math.max(min, value));

export const clampTime = (time: number, duration: number): number => clamp(time, 0, duration);

export const clampVolume = (volume: number): number => {
  assertFiniteNumber(volume, "volume");
  return clamp(volume, 0, 1);
};
