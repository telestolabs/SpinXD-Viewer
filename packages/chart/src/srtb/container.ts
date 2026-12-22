import { SrtbReadError, type SrtbReadIssue } from "./errors.js";
import { isSrtbRecord, type SrtbRecord } from "./input.js";

export interface DecodedSrtbContainer {
  clipInfoCount: number;
  trackInfo: SrtbRecord;
  clipInfo: SrtbRecord;
  trackDatas: ReadonlyMap<number, SrtbRecord>;
  ignoredValueKeys: string[];
}

const ROOT = "srtb";

const hasOwn = (value: SrtbRecord, key: string): boolean =>
  Object.prototype.hasOwnProperty.call(value, key);

const readRecord = (
  value: SrtbRecord,
  key: string,
  path: string,
  issues: SrtbReadIssue[],
): SrtbRecord | undefined => {
  const fieldPath = `${path}.${key}`;
  if (!hasOwn(value, key)) {
    issues.push({ path: fieldPath, message: "is required" });
    return undefined;
  }
  const field = value[key];
  if (!isSrtbRecord(field)) {
    issues.push({ path: fieldPath, message: "must be an object" });
    return undefined;
  }
  return field;
};

const readArray = (
  value: SrtbRecord,
  key: string,
  path: string,
  issues: SrtbReadIssue[],
): unknown[] | undefined => {
  const fieldPath = `${path}.${key}`;
  if (!hasOwn(value, key)) {
    issues.push({ path: fieldPath, message: "is required" });
    return undefined;
  }
  const field = value[key];
  if (!Array.isArray(field)) {
    issues.push({ path: fieldPath, message: "must be an array" });
    return undefined;
  }
  return field as unknown[];
};

interface StringValueEntry {
  index: number;
  value: string;
}

export const decodeSrtbContainer = (input: unknown): DecodedSrtbContainer => {
  const issues: SrtbReadIssue[] = [];

  if (!isSrtbRecord(input)) {
    throw new SrtbReadError([{ path: ROOT, message: "must be a JSON object" }]);
  }

  const uovContainer = readRecord(input, "unityObjectValuesContainer", ROOT, issues);
  const lsvContainer = readRecord(input, "largeStringValuesContainer", ROOT, issues);

  let clipInfoCount = 0;
  if (!hasOwn(input, "clipInfoCount")) {
    issues.push({ path: `${ROOT}.clipInfoCount`, message: "is required" });
  } else {
    const rawCount = input.clipInfoCount;
    if (typeof rawCount !== "number" || !Number.isInteger(rawCount) || rawCount < 1) {
      issues.push({
        path: `${ROOT}.clipInfoCount`,
        message: "must be a positive integer",
      });
    } else {
      clipInfoCount = rawCount;
    }
  }

  if (!uovContainer || !lsvContainer) {
    throw new SrtbReadError(issues);
  }

  const uovValues = readArray(uovContainer, "values", `${ROOT}.unityObjectValuesContainer`, issues);
  const lsvValues = readArray(lsvContainer, "values", `${ROOT}.largeStringValuesContainer`, issues);
  if (!uovValues || !lsvValues) {
    throw new SrtbReadError(issues);
  }

  const stringValues = new Map<string, StringValueEntry>();
  const lsvOrder: string[] = [];
  lsvValues.forEach((entry, index) => {
    const entryPath = `${ROOT}.largeStringValuesContainer.values[${index}]`;
    if (!isSrtbRecord(entry)) {
      issues.push({ path: entryPath, message: "must be an object" });
      return;
    }
    const key = entry.key;
    const value = entry.val;
    if (typeof key !== "string" || key.length === 0) {
      issues.push({ path: `${entryPath}.key`, message: "must be a non-empty string" });
      return;
    }
    if (typeof value !== "string") {
      issues.push({ path: `${entryPath}.val`, message: "must be a string" });
      return;
    }
    stringValues.set(key, { index, value });
    lsvOrder.push(key);
  });

  const decoded = new Map<string, SrtbRecord>();
  const consumedJsonKeys = new Set<string>();

  uovValues.forEach((entry, index) => {
    const entryPath = `${ROOT}.unityObjectValuesContainer.values[${index}]`;
    if (!isSrtbRecord(entry)) {
      issues.push({ path: entryPath, message: "must be an object" });
      return;
    }
    const key = entry.key;
    const jsonKey = entry.jsonKey;
    const fullType = entry.fullType;
    if (typeof key !== "string" || key.length === 0) {
      issues.push({ path: `${entryPath}.key`, message: "must be a non-empty string" });
      return;
    }
    if (typeof jsonKey !== "string" || jsonKey.length === 0) {
      issues.push({ path: `${entryPath}.jsonKey`, message: "must be a non-empty string" });
      return;
    }
    if (typeof fullType !== "string" || fullType.length === 0) {
      issues.push({ path: `${entryPath}.fullType`, message: "must be a non-empty string" });
      return;
    }

    const expectedType =
      key === "TrackInfo"
        ? "TrackInfo"
        : /^TrackData_\d+$/.test(key)
          ? "TrackData"
          : /^ClipInfo_\d+$/.test(key)
            ? "ClipInfo"
            : undefined;
    if (!expectedType) {
      return;
    }
    if (fullType !== expectedType) {
      issues.push({
        path: `${entryPath}.fullType`,
        message: `must be "${expectedType}"`,
      });
      return;
    }

    const stringEntry = stringValues.get(jsonKey);
    if (!stringEntry) {
      issues.push({
        path: `${entryPath}.jsonKey`,
        message: `missing large string value "${jsonKey}"`,
      });
      return;
    }

    if (decoded.has(key)) {
      issues.push({
        path: `${entryPath}.key`,
        message: `duplicate object key "${key}"`,
      });
      return;
    }

    let parsed: unknown;
    try {
      parsed = JSON.parse(stringEntry.value) as unknown;
    } catch (error) {
      const detail = error instanceof Error ? error.message : "parse failed";
      issues.push({
        path: `${ROOT}.largeStringValuesContainer.values[${stringEntry.index}].val`,
        message: `invalid JSON for "${key}": ${detail}`,
      });
      return;
    }
    if (!isSrtbRecord(parsed)) {
      issues.push({ path: `${ROOT}.${key}`, message: "must decode to an object" });
      return;
    }

    decoded.set(key, parsed);
    consumedJsonKeys.add(jsonKey);
  });

  const trackInfo = decoded.get("TrackInfo");
  if (!trackInfo) {
    issues.push({ path: `${ROOT}.TrackInfo`, message: "is required" });
  }
  const clipInfo = decoded.get("ClipInfo_0");
  if (!clipInfo) {
    issues.push({ path: `${ROOT}.ClipInfo_0`, message: "is required" });
  }

  const trackDatas = new Map<number, SrtbRecord>();
  for (const [key, object] of decoded) {
    const match = /^TrackData_(\d+)$/.exec(key);
    if (!match) continue;
    const index = Number(match[1]);
    if (Number.isInteger(index) && index >= 0) {
      trackDatas.set(index, object);
    }
  }

  if (issues.length > 0 || !trackInfo || !clipInfo) {
    throw new SrtbReadError(issues);
  }

  return {
    clipInfoCount,
    trackInfo,
    clipInfo,
    trackDatas,
    ignoredValueKeys: lsvOrder.filter((key) => !consumedJsonKeys.has(key)),
  };
};
