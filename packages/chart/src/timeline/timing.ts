import type { Timeline, TimelineBpmMarker, TimelineTimeSignatureMarker } from "./types.js";

const BEAT_EPSILON = 1e-9;

const assertFinite = (name: string, value: number): void => {
  if (!Number.isFinite(value)) {
    throw new RangeError(`${name} must be a finite number`);
  }
};

const requireFirstMarker = (markers: readonly TimelineBpmMarker[]): TimelineBpmMarker => {
  const first = markers[0];
  if (!first) {
    throw new Error("timeline requires at least one BPM marker");
  }
  return first;
};

const getMarkerBeats = (markers: readonly TimelineBpmMarker[]): number[] => {
  const positions = [0];
  let beat = 0;
  for (let index = 1; index < markers.length; index += 1) {
    const previous = markers[index - 1];
    const current = markers[index];
    if (!previous || !current) {
      break;
    }
    beat += (current.time - previous.time) / previous.beatLength;
    positions.push(beat);
  }
  return positions;
};

const getMarkerIndexAtTime = (markers: readonly TimelineBpmMarker[], time: number): number => {
  let selected = 0;
  for (let index = 1; index < markers.length; index += 1) {
    const marker = markers[index];
    if (!marker || marker.time > time) {
      break;
    }
    selected = index;
  }
  return selected;
};

export const getAudioOffset = (timeline: Timeline): number => timeline.timeBase.audioOffsetSeconds;

export const timeToBeat = (timeline: Timeline, time: number): number => {
  assertFinite("time", time);
  const markers = timeline.timing.bpmMarkers;
  requireFirstMarker(markers);
  const positions = getMarkerBeats(markers);
  const markerIndex = getMarkerIndexAtTime(markers, time);
  const marker = markers[markerIndex];
  if (!marker) {
    throw new Error("timeline BPM marker is missing");
  }
  const markerBeat = positions[markerIndex] ?? 0;
  return markerBeat + (time - marker.time) / marker.beatLength;
};

export const beatToTime = (timeline: Timeline, beat: number): number => {
  assertFinite("beat", beat);
  const markers = timeline.timing.bpmMarkers;
  requireFirstMarker(markers);
  const positions = getMarkerBeats(markers);

  let markerIndex = 0;
  for (let index = 1; index < markers.length; index += 1) {
    const markerBeat = positions[index];
    if (markerBeat === undefined || markerBeat > beat + BEAT_EPSILON) {
      break;
    }
    markerIndex = index;
  }

  const marker = markers[markerIndex];
  if (!marker) {
    throw new Error("timeline BPM marker is missing");
  }
  const markerBeat = positions[markerIndex] ?? 0;
  return marker.time + (beat - markerBeat) * marker.beatLength;
};

export const beatLengthAtTime = (timeline: Timeline, time: number): number => {
  assertFinite("time", time);
  const markers = timeline.timing.bpmMarkers;
  requireFirstMarker(markers);
  const marker = markers[getMarkerIndexAtTime(markers, time)];
  if (!marker) {
    throw new Error("timeline BPM marker is missing");
  }
  return marker.beatLength;
};

export const beatLengthAtBeat = (timeline: Timeline, beat: number): number => {
  assertFinite("beat", beat);
  const markers = timeline.timing.bpmMarkers;
  requireFirstMarker(markers);
  const positions = getMarkerBeats(markers);

  let markerIndex = 0;
  for (let index = 1; index < markers.length; index += 1) {
    const markerBeat = positions[index];
    if (markerBeat === undefined || markerBeat > beat + BEAT_EPSILON) {
      break;
    }
    markerIndex = index;
  }

  const marker = markers[markerIndex];
  if (!marker) {
    throw new Error("timeline BPM marker is missing");
  }
  return marker.beatLength;
};

export const timeSignatureAtBeat = (
  timeline: Timeline,
  beat: number,
): TimelineTimeSignatureMarker => {
  assertFinite("beat", beat);
  const markers = timeline.timing.timeSignatureMarkers;
  const first = markers[0];
  if (!first) {
    throw new Error("timeline requires at least one time signature marker");
  }
  let selected = first;
  for (const marker of markers) {
    if (marker.startingBeat > beat) {
      break;
    }
    selected = marker;
  }
  return selected;
};

export const barDurationAtBeat = (timeline: Timeline, beat: number): number => {
  const signature = timeSignatureAtBeat(timeline, beat);
  const beatLength = beatLengthAtBeat(timeline, beat);
  return beatLength * (4 / signature.tickDivisor) * signature.ticksPerBar;
};
