# Timeline v1

The Timeline is the single versioned, JSON-serialisable contract shared by SpinXD
Generator, the chart package and the viewer. It is the write-capable model for reading,
writing and rendering charts. Raw `.srtb` details stop at the chart package boundary;
the viewer and renderer consume only the Timeline and never branch on raw SRTB fields.

This document defines Timeline version 1. The SRTB mapping is in
[srtb-format.md](srtb-format.md).

## 1. Versioning and shape

Every Timeline is a plain JSON object with `version: 1`:

```json
{
  "version": 1,
  "timeBase": { "unit": "seconds", "origin": "audio-clip", "audioOffsetSeconds": 0 },
  "metadata": {},
  "assets": {},
  "timing": {},
  "difficulties": []
}
```

The root keys are:

| Key | Type | Purpose |
| --- | --- | --- |
| `version` | `1` | Contract version. Validators reject any other value. |
| `timeBase` | TimeBase | Explicit unit, origin and audio offset. |
| `metadata` | Metadata | Track metadata and display fields. |
| `assets` | Assets | Album art and shared audio clip references. |
| `timing` | Timing | Shared BPM markers, time signatures, cue points and lyrics. |
| `difficulties` | Difficulty[] | Ordered difficulty slots, 5 or 6 entries. |
| `extensions` | Extensions (optional) | Write-only JSON values for unknown or legacy fields. |

Versioning policy:

- Additive optional fields may be introduced within version 1.
- A breaking change to field meanings or required structure bumps `version` to 2.
- `TIMELINE_SCHEMA_VERSION` from `@telestolabs/spinxd-chart` is `1`.
- Unknown keys on known objects are rejected by validators, except inside `extensions`.
- All numbers must be finite; JSON values in `extensions` must not contain cycles,
  `undefined`, `NaN` or `Infinity`.

`extensions` is optional on every object except `timeBase`. It holds best-effort
write-only data such as legacy SRTB fields. Renderers ignore it; `writeSrtb` merges it
into embedded SRTB objects whose keys do not collide. Root, `timeBase`, `assets` and
audio-container extensions are not emitted.

## 2. Time base and audio offset

Timeline time is **audio-clip seconds**: the same clock the audio element plays in.
It includes the source audio offset, so no renderer or transport code needs to know
about SRTB's chart-timeline offset.

```text
timeBase.unit = "seconds"
timeBase.origin = "audio-clip"
timeBase.audioOffsetSeconds = source bpmMarkers[0].clipTime
audioTime = audioOffsetSeconds + sourceChartTime
```

The first BPM marker also has `time = audioOffsetSeconds` and is the chart's beat 0.
Charts can have positive, negative or zero offsets. On read, the chart package adds
the offset to every note time; on write, it subtracts the offset before converting
notes to integer format 2 ticks.

`timeBase.audioOffsetSeconds` and `timing.bpmMarkers[0].time` must match (within a
1e-9 second tolerance for floating-point serialisation).

## 3. Metadata

`metadata` covers TrackInfo fields used by the viewer, editor and writer:

| Field | Type | Meaning |
| --- | --- | --- |
| `title`, `subtitle`, `artist`, `featArtists`, `charter` | string | Display metadata. |
| `description`, `trackLabel` | string | Additional labels. |
| `spotifyLink`, `appleMusicLink` | string | Optional links. |
| `titleOffsetY` | number | Title display offset. |
| `trackOrder`, `trackId`, `trackType` | integer | Track identity metadata. |
| `editorFunction` | string | Editor field. |
| `allowCustomLeaderboardCreation` | boolean | Leaderboard flag. |

All fields are required, though strings may be empty. Legacy TrackInfo fields such as
`platformFilter` or `titleTextColor` are not playback inputs; preserve them in
`metadata.extensions` when best-effort round trips need them.

## 4. Assets

```ts
interface AssetReference {
  bundle: string;
  assetName: string;
  guid: string;
  extensions?: Extensions;
}

interface Assets {
  albumArt: AssetReference;
  audio: {
    reference: AssetReference;
    decibelOffset: number;
    extensions?: Extensions;
  };
  extensions?: Extensions;
}
```

- `albumArt.assetName` maps to `AlbumArt/<assetName>.<ext>`; an empty name means no
  custom art in source files.
- `audio.reference.assetName` maps to `AudioClips/<assetName>.<ext>` and must be
  non-empty.
- `bundle` and `guid` preserve source asset reference fields; modern writers use
  `bundle: ""` for custom clips/art and `guid: ""` when no GUID is present.
- `decibelOffset` is the source `ClipInfo.decibelOffset` volume trim, not timing.
- The Timeline never embeds audio or image bytes. Hosts supply the media separately.

Version 1 models one shared audio clip, matching all observed SRTB charts. Multiple
clips and clip transitions between audio files remain outside the MVP.

## 5. Timing

```ts
interface Timing {
  bpmMarkers: {
    time: number;
    beatLength: number;
    type: 0 | 1;
    extensions?: Extensions;
  }[];
  timeSignatureMarkers: {
    startingBeat: number;
    ticksPerBar: number;
    tickDivisor: number;
    beatLengthType: 0 | 1 | 2;
    beatLengthDotted: 0 | 1;
    extensions?: Extensions;
  }[];
  cuePoints: {
    name: string;
    time: number;
    extensions?: Extensions;
  }[];
  lyrics: {
    events: JsonValue[];
    fullLyricsString: string;
    extensions?: Extensions;
  };
  extensions?: Extensions;
}
```

- `bpmMarkers` must contain at least one marker. `time` is audio-clip seconds and is
  strictly increasing; `beatLength` is seconds per quarter-note beat and must be
  greater than 0; `type` is `0` Fixed or `1` Interpolated. The first marker's `time`
  is the audio offset and is beat 0. The interpolation formula for `type: 1` is still
  unverified; preserve the type without inventing a formula.
- `timeSignatureMarkers` must contain at least one marker. `startingBeat` is a chart
  beat index (can be negative) and is strictly increasing; `ticksPerBar` and
  `tickDivisor` are positive integers; `beatLengthType` is `0` crotchet, `1` quaver
  or `2` minim; `beatLengthDotted` is `0` or `1`. The working bar-duration formula is
  `beatLength * (4 / tickDivisor) * ticksPerBar` seconds.
- `cuePoints` carry a name and an audio-clip seconds time.
- `lyrics.events` holds raw JSON event values because the event schema is not needed
  for playback. `fullLyricsString` is preserved verbatim.

All timing markers are shared by every difficulty, mirroring the single SRTB
`ClipInfo_0`. Difficulty switching never changes chart timing.

## 6. Difficulties and clip data

`difficulties` is ordered by slot and has 5 or 6 entries. Real SRTB charts use five
slots (Easy, Normal, Hard, Expert, XD); six-slot charts add slot 5 (RemiXD-style).
Each entry has:

| Field | Type | Meaning |
| --- | --- | --- |
| `slot` | integer | Array index, 0 to 4 or 5. |
| `type` | integer | Raw difficulty type, normally slot + 2 (2 Easy, 3 Normal, 4 Hard, 5 Expert, 6 XD, 7 RemiXD). Unknown values are preserved. |
| `label` | string | Display label; non-empty. Standard labels are Easy, Normal, Hard, Expert, XD and RemiXD; unknown active kinds get a fallback label. |
| `rating` | integer | Difficulty rating, at least 0. `0` is normal for inactive slots. |
| `active` | boolean | Whether the viewer and game should offer the slot. At least one difficulty must be active. |
| `clipData` | ClipData[] | Per-difficulty audio scope and fades. |
| `notes` | Note[] | Ordered note events, normalised to audio-clip seconds. |
| `extensions` | Extensions (optional) | Write-only source fields. |

Inactive slots can carry stale notes or clip data from earlier edits. They must be
preserved for round trips and never listed or rendered. The viewer exposes only
active slots.

### Clip data

| Field | Type | Meaning |
| --- | --- | --- |
| `clipIndex` | integer | Audio clip index. Version 1 supports `0` only. |
| `startBar`, `endBar` | integer | Clip range in bars; `endBar >= startBar`; `startBar` can be negative. |
| `transitionIn` | ClipTransition | Start transition. |
| `transitionOut` | ClipTransition | End transition. |
| `extensions` | Extensions (optional) | Write-only source fields. |

`ClipTransition` is `{ mode: "none" | "fade-outside" | "fade-inside", value: number, offset: number, extensions? }`.
`value` and `offset` are non-negative seconds. The modes map to SRTB transition codes:
`none` = 0, `fade-outside` = 1, `fade-inside` = 2. For a start transition,
`fade-outside` is a fade before the clip starts and `fade-inside` after it starts; for
an end transition, `fade-outside` is after the clip ends and `fade-inside` before it
ends. `clipData` is write-only for rendering and must still be preserved.

Maps and bars with multiple BPM or time-signature changes are written back using
the source `ClipData` fields as-is; exact bar arithmetic across every combination is
still partly unverified.

## 7. Notes

`notes` is one flat, ordered array. Equal-time events keep their source order so
same-time stacks round trip and render deterministically. Note times must be
non-decreasing and are audio-clip seconds. Every note has these base fields:

| Field | Type | Meaning |
| --- | --- | --- |
| `kind` | NoteKind | Semantic event kind (see below). |
| `time` | number | Audio-clip seconds. |
| `column` | integer | Signed column; on-track is normally `-4` to `4`, off-track values are preserved. |
| `color` | `"blue"` or `"red"` | Note colour, including invisible notes. |
| `visible` | boolean | `false` maps to invisible SRTB `colorIndex` 2/3. |
| `extensions` | Extensions (optional) | Write-only source fields. |

`kind` values and their extra fields:

| Kind | SRTB type | Extra fields |
| --- | --- | --- |
| `match` | `0` | None. |
| `tap` | `8` | None. |
| `beat` | `1` | Optional `pairId` and `duration` (both present when starting a beat hold; both omitted for a plain beat). |
| `spinRight` | `2` | `duration`, `end`, optional `pairId`. |
| `spinLeft` | `3` | `duration`, `end`, optional `pairId`. |
| `scratch` | `12` | `duration`, `end`, optional `pairId`. |
| `holdStart` | `4` | `curve`, `duration`, optional `pairId`. |
| `holdPoint` | `5` (intermediate) | `curve`, optional `pairId`. |
| `holdEnd` | `5` (final) | `release`, optional `pairId`. |
| `spinEnd` | `5` (explicit spin/scratch end) | Optional `pairId`. |
| `beatRelease` | `11` | `release`, optional `pairId`. |

### Curves, releases and durations

`curve` is one of `"default"`, `"cosine"`, `"curve-out"`, `"curve-in"`, `"linear"` or
`"angular"`, mapping to SRTB `m_size`/`s` codes 0 to 5. On `holdStart` it describes the
segment toward the next hold point; on `holdPoint` it describes the segment toward the
next point.

- `holdStart.duration` is the time from the start to the paired `holdEnd` (0 when there
  is no endpoint). When paired, it must equal `holdEnd.time - holdStart.time`.
- `holdEnd.release` is `true` when the source last point has `s = 2` (liftoff/release)
  and `false` for a regular hold end. Writers emit `s = 2` for `true` and a regular-end
  code such as `s = 0` for `false`.
- `beatRelease.release` maps source `tp 11` `s = 1` (and legacy `0`) to `true` and
  `s = 2` to `false`.
- `spinRight`, `spinLeft` and `scratch` carry `duration` and `end`:
  - `"explicit"`: an explicit `spinEnd` event follows with the same `pairId`; duration
    equals `spinEnd.time - start.time`.
  - `"implicit"`: the window ends at the next SRTB ender note; no `spinEnd` event is
    emitted and duration is that distance.
  - `"default"`: no ender follows; duration is the 1-second SRTB tool fallback.
- Paired start events (`holdStart`, `beat`, explicit spin/scratch) require the matching
  end event with the same `pairId` and its `duration` must equal the end minus the
  start (validator tolerance 1e-6 seconds).

### Pairing

- Holds use one `pairId` across `holdStart`, any intermediate `holdPoint`s and the
  final `holdEnd`, in that order. A hold can have zero intermediate points.
- Spins and scratches with an explicit end use one `pairId` across the start and its
  `spinEnd`. Implicit/default spins have no `pairId` and no end event.
- Beat holds use one `pairId` on the starting `beat` (with `duration`) and its
  `beatRelease`.
- `pairId` values must be non-empty and unique per start event. Orphan source notes
  can be represented without a `pairId`; when a `pairId` is present it must link a
  valid start to one matching end of the right kind.
- Pair endpoints must not precede their start, `holdPoint`s must appear before their
  `holdEnd`, and duplicate starts or duplicate ends for one `pairId` are invalid.
- Unknown or unsupported note kinds are skipped or reported by the reader, never
  crashed on. The Timeline contract only represents the documented default kinds.

Colour and visibility map from SRTB `colorIndex` as follows: `0` blue visible, `1` red
visible, even values at least 2 invisible blue, odd values at least 3 invisible red.
The writer maps blue/red and visible back to those codes.

## 8. Extensions and legacy fields

Unknown or legacy SRTB fields that are not modelled above can be stored in an
`extensions` object on the relevant Timeline object. `extensions` values must be JSON
values without cycles, `undefined`, `NaN` or `Infinity`. Validators allow any JSON
shape there and still validate the known fields strictly. Renderers ignore
`extensions`; writers may merge them when producing SRTB, best effort only. Preserving
every legacy or unknown field is not a release gate; preserving semantic fields is.

## 9. Runtime validators

`packages/chart` exports:

```ts
validateTimeline(value: unknown):
  | { ok: true; timeline: Timeline }
  | { ok: false; issues: TimelineValidationIssue[] };

isTimeline(value: unknown): value is Timeline;
assertTimeline(value: unknown): asserts value is Timeline;

interface TimelineValidationIssue {
  path: string;   // e.g. "timeline.difficulties[2].notes[5].time"
  message: string;
}

class TimelineValidationError extends Error {
  readonly issues: readonly TimelineValidationIssue[];
}
```

`validateTimeline` never throws for bad input; it collects every issue it can find.
`assertTimeline` throws `TimelineValidationError` with all issues. Validation enforces:

- exact root keys, `version: 1` and known fields on every object (except `extensions`)
- finite numbers and integer where required
- 5 or 6 difficulties, `slot` equal to array index, at least one active slot
- non-empty timing marker lists, first BPM marker at the audio offset, increasing
  marker times/beats, positive beat lengths and bar values, valid enum values
- `clipIndex: 0`, `endBar >= startBar`, non-negative transition values/offsets
- non-decreasing note times, valid kind fields, consistent pairs and durations
- JSON-valid `extensions`, including rejecting circular references at validation time

Readers remain lenient about charting quality and unverified quirks; the Timeline is
normalised to this valid shape at the chart package boundary.

## 10. Timing helpers

`packages/chart` exports these timing helpers for a valid Timeline:

| Function | Behaviour |
| --- | --- |
| `getAudioOffset(timeline)` | Returns `timeBase.audioOffsetSeconds`. |
| `timeToBeat(timeline, time)` | Converts audio-clip seconds to a timeline beat. Beat 0 is the first BPM marker; segments use the active marker's `beatLength`. Times outside the marker list extrapolate with the first or last marker. |
| `beatToTime(timeline, beat)` | Inverse conversion; marker boundaries are computed from the BPM markers and use a small epsilon for floating-point boundary stability. |
| `beatLengthAtTime(timeline, time)` | Active seconds-per-beat at a time. |
| `beatLengthAtBeat(timeline, beat)` | Active seconds-per-beat at a beat. |
| `timeSignatureAtBeat(timeline, beat)` | Last time-signature marker with `startingBeat <= beat`, or the first marker before the list. |
| `barDurationAtBeat(timeline, beat)` | `beatLength * (4 / tickDivisor) * ticksPerBar` at that beat. |

All helpers throw `RangeError` for non-finite numeric input. They assume a valid
Timeline; run validation at the host or package boundary before using them.
`beatLengthType != 0` and dotted values are preserved on markers but the bar formula
above does not yet model their unverified gameplay effect.

## 11. Mapping to SRTB

The complete source format is in [srtb-format.md](srtb-format.md). The main mappings:

| Timeline | SRTB source |
| --- | --- |
| `version` | Contract field; SRTB has no top-level version. |
| `timeBase.audioOffsetSeconds` | First `bpmMarkers[0].clipTime`. |
| `metadata` fields | TrackInfo title/subtitle/artist/featArtists/charter/description/links/track fields. |
| `assets.albumArt` | `TrackInfo.albumArtReference` (`m_guid` maps to `guid`). |
| `assets.audio.reference` | `ClipInfo.clipAssetReference`. |
| `assets.audio.decibelOffset` | `ClipInfo.decibelOffset` (0 if absent). |
| `timing.bpmMarkers` | `ClipInfo.bpmMarkers` (`clipTime` maps to `time`). |
| `timing.timeSignatureMarkers` | `ClipInfo.timeSignatureMarkers` unchanged. |
| `timing.cuePoints` | `ClipInfo.cuePoints` unchanged. |
| `timing.lyrics` | `ClipInfo.lyrics` or empty defaults. |
| `difficulties[i]` | `TrackData_<i>` with `TrackInfo.difficulties[i]` `_active`. |
| `difficulty.slot` / `type` | Array index `i` / `difficultyType`. |
| `difficulty.label` | Derived from difficulty type (Easy, Normal, Hard, Expert, XD, RemiXD) or fallback. |
| `difficulty.rating` | `difficultyRating`. |
| `difficulty.clipData` | `clipData`; transition codes map to `none`/`fade-outside`/`fade-inside`. |
| Note times | Format 0 `time` or format 2 `tk / 100000`, plus audio offset. |
| Note kinds | `tp`/`type` values mapped to semantic kinds; pairing, curves, releases and durations as in [Notes](#7-notes). |
| `extensions` | Optional best-effort storage for legacy/mod fields. |

## 12. Fixtures and verification

Synthetic valid Timeline fixtures live in
`packages/chart/test/fixtures/timeline/` and mirror the synthetic SRTB fixtures in
`packages/chart/test/fixtures/srtb/`. They cover static and changing tempo, 5 and 6
slots, active and inactive slots, stale inactive notes, RemiXD-style `type: 7`,
explicit and implicit spin/scratch ends, hold curves and releases, beat holds,
invalid-format cases in unit tests and extension values. All fixtures are original
synthetic data generated from our own SRTB fixtures; no real chart, audio or art is
committed.

Not yet in v1: multiple audio clips, multi-clip `clipIndex` mappings, unknown note
kinds as first-class events, and in-engine verification of writer acceptance or
`beatLengthType`/dotted/time-signature quirks. Those remain tracked in
[plan.md](plan.md), [decisions.md](decisions.md) and [srtb-format.md](srtb-format.md).

`readSrtb(input)` from the chart package converts raw SRTB text, bytes or wrapper
objects into this contract and validates the result. Reader inputs, leniency rules and
errors are documented in [srtb-format.md](srtb-format.md#10-reader-and-writer-boundaries).

`writeSrtb(timeline)` validates a Timeline and returns a modern single-line SRTB format
2 string; the field-by-field mapping is in
[srtb-format.md](srtb-format.md#writer-mapping).
