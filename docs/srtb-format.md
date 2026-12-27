# SRTB format

This document describes the Spin Rhythm XD track bundle (`.srtb`) format as far as the
chart package needs it. It is the reference for the reader (chunk 4), the writer (chunk
4b) and the Timeline contract in [timeline.md](timeline.md). The reader accepts format 0
float notes, legacy files without a format field and format 2 `binaryNotes`; the writer
emits the modern schema with format 2 notes at 100,000 ticks per second.

The format facts below come from public tools, community documentation, a private
local survey of SpinShare charts and the synthetic fixtures in
`packages/chart/test/fixtures/srtb/`. No game code, game assets, chart data or copied
code from unlicensed tools is included in this repository. Items that are not proven
in-engine are listed under [Unverified behaviour](#unverified-behaviour).

## 1. Container

A `.srtb` file is a single-line, UTF-8 JSON object without a byte-order mark. It has
exactly three top-level keys:

| Key | Shape | Meaning |
| --- | --- | --- |
| `unityObjectValuesContainer` | `{"values": [Entry, ...]}` | Object table. Every entry has exactly `key`, `jsonKey` and `fullType`. |
| `largeStringValuesContainer` | `{"values": [Entry, ...]}` | Encoded object values. Every entry has `key` and `val`, where `val` is a JSON-encoded **string**, not an object. Older files may also carry a legacy per-entry `loadedGenerationId` integer. |
| `clipInfoCount` | integer | Number of audio clip info objects. Observed as `1` on every surveyed chart; the format names clips `ClipInfo_<i>`. |

There is no top-level format version. `TrackData.revisionVersion`,
`TrackData.compatibilityVersion` and `noteSerializationFormat` are per-difficulty fields.

### Object table mapping

Each `unityObjectValuesContainer.values[]` entry maps a short key to a
`largeStringValuesContainer` entry:

| `key` | `jsonKey` (UOV) / LSV `key` | `fullType` |
| --- | --- | --- |
| `TrackInfo` | `SO_TrackInfo_TrackInfo` | `TrackInfo` |
| `TrackData_<i>` | `SO_TrackData_TrackData_<i>` | `TrackData` |
| `ClipInfo_<k>` | `SO_ClipInfo_ClipInfo_<k>` | `ClipInfo` |

Decoding a `largeStringValuesContainer` value means parsing `val` as JSON a second
time. Writing reverses that step, so every nested object is stored as a stringified
JSON value.

Mod charts can add extra LSV entries with no matching UOV entry, for example
`SpeedHelper_SpeedTriggers_<difficulty>` or
`SpeenChroma_ChromaTriggers_<difficulty>`. The vanilla reader must ignore unknown LSV
entries rather than fail. Format preservation of these entries is best effort.

## 2. TrackInfo

`SO_TrackInfo_TrackInfo` holds song metadata and references. Modern editor-saved
charts use 22 keys; older files can have legacy keys instead. Fields observed:

| Field | Type | Meaning |
| --- | --- | --- |
| `trackOrder`, `trackId` | integer | Track ordering and identifier, normally `0`. |
| `albumArtReference` | AssetReference | Album art reference. `assetName` maps to `AlbumArt/<assetName>.<ext>`; empty `assetName` is accepted by the game. Older files omit `m_guid`. |
| `artistName`, `featArtists` | string | Artist metadata. `featArtists` is separate from `artistName`. |
| `title`, `subtitle`, `trackLabel` | string | Display metadata. |
| `charter` | string | Charter name. |
| `description` | string | Free-text description. |
| `titleOffsetY` | number | Title display offset. |
| `spotifyLink`, `appleMusicLink` | string | Optional external links. `appleMusicLink` is absent from some modern files. |
| `difficulties` | DifficultyRef[] | Slot-ordered difficulty references, one per `TrackData_<i>`. See [Difficulty slots](#4-difficulty-slots-and-trackdata). |
| `trackType` | integer | `1` for songs in surveyed files. |
| `editorFunction` | string | Editor field, normally `""`. |
| `allowCustomLeaderboardCreation` | boolean | Modern field, absent in 2020-2021 charts. |
| `backgroundId` | `{"backgroundId": string}` | Background identifier, empty for custom/no background. |
| `backgroundColoring` | `{"id": string}` | Background colour identifier, empty for custom/no background. |
| `fallbackBackgroundId` | `{"backgroundId": string}` | Fallback background reference. |
| `fallbackColoringBackgroundId` | `{"id": string}` | Fallback background colour reference. |
| `objectReplacements`, `endlessModeClipBarRanges` | array | Modern editor arrays, empty in observed custom charts. |

Asset references use the shape `{"bundle": string, "assetName": string, "m_guid": string}`.
`bundle` is `""` for custom audio and album art, and `m_guid` is `""` in modern custom
files. Older references omit `m_guid`.

Legacy 2020-2021 `TrackInfo` files can also contain `platformFilter` (observed `-1`),
`isReleasable`, `unlockAtLevel`, `countdownOffset`, `difficultyRatings`,
`titleTextColor`, `subtitleTextColor` (RGBA objects with `r`, `g`, `b`, `a`),
`tourTrackDataTestGroupOverrides` and `difficultyTutorialMechanics`. Preserve legacy
fields only as best effort; they are not required for a new modern chart.

`albumArtReference.assetName` is usually the chart file basename, and
`clipAssetReference.assetName` in `ClipInfo_0` is usually `<basename>_0`. Other names
are accepted by the game, for example `"song"` in editor-created charts. The `.srtb`
basename is the chart identity used by the game's scan.

## 3. Audio clips and ClipInfo

The `.srtb` references audio but never contains it. `clipAssetReference.assetName`
maps to `AudioClips/<assetName>.<ext>`. Observed audio files are OGG Vorbis or MP3,
usually 44.1 kHz stereo; MP3 playback has about 30 ms of leading silence. One clip is
the norm (`clipInfoCount: 1`), and all surveyed charts use `clipIndex: 0`.

Modern `SO_ClipInfo_ClipInfo_0` has six keys:

| Field | Type | Meaning |
| --- | --- | --- |
| `decibelOffset` | number | Volume trim, not timing. Absent in older files. |
| `timeSignatureMarkers` | TimeSignatureMarker[] | Time signature changes, sorted by `startingBeat`. |
| `bpmMarkers` | BpmMarker[] | Tempo changes, sorted by `clipTime`. |
| `cuePoints` | `{"name": string, "time": number}[]` | Named cue points in audio-clip seconds. |
| `clipAssetReference` | AssetReference | Audio clip reference. |
| `lyrics` | `{"events": array, "fullLyricsString": string}` | Lyric data, absent in older files. |

Older `ClipInfo` entries have only the four required keys
(`timeSignatureMarkers`, `bpmMarkers`, `cuePoints`, `clipAssetReference`) and their
asset references may omit `m_guid`.

Formats with `clipInfoCount > 1`, `ClipInfo_<i>` for `i > 0` and the corresponding
`clipData[].clipIndex` mapping are syntactically present but not observed in real
charts. Treat multi-clip timing as an edge case until a real file settles it.

## 4. Difficulty slots and TrackData

`TrackInfo.difficulties[i]` points to `TrackData_<i>`. The slot index fixes the
difficulty type and label:

| Slot / asset | `difficultyType` | Standard label | Notes |
| ---: | ---: | --- | --- |
| `TrackData_0` | `2` | Easy | |
| `TrackData_1` | `3` | Normal | |
| `TrackData_2` | `4` | Hard | |
| `TrackData_3` | `5` | Expert | |
| `TrackData_4` | `6` | XD | |
| `TrackData_5` | `7` | RemiXD | Six-slot charts added with Update 1.9; name is provisional because one community reference calls type 7 `Custom`. |

Modern difficulty refs have the shape
`{"bundle": "CUSTOM", "assetName": "TrackData_<i>", "m_guid": "", "_active": boolean}`.
Legacy refs use `{"bundle": "CUSTOM", "assetName": "TrackData_<i>", "_difficulty": i + 2, "_compatibilityVersion": 0, "_active": boolean}` without `m_guid`.

`_active` controls whether the difficulty is offered by the game and viewer. A
difficulty with `_active: false` still has a full `TrackData` object and can hold stale
notes or `clipData` from an earlier edit; it must be preserved for round trips and never
listed or rendered. Active unknown or custom difficulty kinds still get a fallback
label when their notes are readable. Standard 5-slot charts use `TrackData_0` through
`TrackData_4`; 6-slot charts add `TrackData_5`.

### TrackData fields

Modern `SO_TrackData_TrackData_<i>` has 22 keys:

| Field | Type | Meaning |
| --- | --- | --- |
| `revisionVersion`, `compatibilityVersion` | integer | Schema values, `0` in observed files. |
| `noteSerializationFormat` | integer | `0` (float `notes`), `2` (`binaryNotes`) or absent in legacy files. See [Note encodings](#6-note-encodings). |
| `difficultyRating` | integer | Per-difficulty rating. Stored here, not in `TrackInfo`; inactive slots are normally `0`. |
| `previewLoopBars` | `{"min": integer, "max": integer}` | Default `{ "min": 4, "max": 12 }`; can be customised per difficulty. |
| `goBeatOffsetFromFirstNote` | number | Normally `-4.0`. Some real files contain `10000`; its effect is unverified, so preserve the value. |
| `difficultyType` | integer | Slot index plus 2 (`2`-`7`). |
| `isTutorial` | boolean | Tutorial flag. |
| `tutorialTitleTranslation` | `{"key": string}` | Empty for custom charts. |
| `clipInfoAssetReferences` | AssetReference[] | References `ClipInfo_0` (array length one in all observed files). |
| `backgroundId`, `background`, `groundSettingsToUse`, `groundSettingsOverTime` | objects | Background/ground references; empty for custom/no background. |
| `splinePath`, `splinePathData`, `references` | objects | Flight-path/track-turn extras. Defaults are `{"rid": -2}`, `{"instanceID": 0}` and a single `rid: -2` dummy reference. Flight-path data is outside the MVP preview features, so preserve it best effort. |
| `clipData` | ClipDataEntry[] | Per-difficulty clip ranges and transition fades. See [Clip data](#clip-data). |
| `notesCompressed` | string | Format 1 compressed notes field; `""` in every observed file. |
| `notes` | Note0[] | Format 0 float-second notes. Empty array when format 2 is used. |
| `binaryNotes` | Note2[] | Format 2 integer-tick notes. Empty array when format 0 is used. |
| `lastEditedOnDate` | string | `"YYYY_MM_DD HHMM"` or `""`. |

Legacy TrackData objects (2020-2021) omit `noteSerializationFormat`,
`notesCompressed` and `binaryNotes` and include older fields such as `scoreMedalThresholds`,
`meshTrails`, `initialWheelAngle`, `isCalibration`, `tutorialObjects`, `tutorialTexts`,
`events`, `rewindSections` and `noteStats`. Parse them leniently and do not depend on
them for a new written chart.

### Clip data

Each `clipData` entry selects an audio clip and the bar range shown for the difficulty.
All observed entries have nine keys:

| Field | Type | Meaning |
| --- | --- | --- |
| `clipIndex` | integer | Index into clip info; `0` in every observed active difficulty. |
| `startBar`, `endBar` | integer | Clip range in bars. `startBar` can be negative; ranges depend on tempo and signatures. |
| `transitionIn` | integer | `0` hard start, `1` fade in before clip begins, `2` fade in after clip begins. Enum names in one reference are `None`, `FadeOutsideBorder`, `FadeInsideBorder`. |
| `transitionInValue`, `transitionInOffset` | number | Fade duration and offset in seconds. |
| `transitionOut` | integer | `0` hard end, `1` fade out after clip ends, `2` fade out before clip ends. |
| `transitionOutValue`, `transitionOutOffset` | number | Fade duration and offset in seconds. |

Bar arithmetic uses the active `beatLength` and time signature: for a marker with
denominator `tickDivisor` and numerator `ticksPerBar`, bar duration is
`beatLength * (4 / tickDivisor) * ticksPerBar` seconds. This matches tested single- and
multi-signature examples, but exact bar mapping across all tempo/signature combinations
and negative `startingBeat` values remains partly unverified (see
[Unverified behaviour](#unverified-behaviour)). `clipData` is write-only for playback
and must still be preserved by the Timeline.

## 5. Timing model

### Time bases and audio offset

There are two time bases:

- **Chart timeline seconds** start at beat `0` of the chart. Format 0 note `time` and
  format 2 note `tk / 100000` use this base.
- **Audio-clip seconds** include the audio offset. BPM marker `clipTime` values and cue
  point `time` values use this base.

The first BPM marker's `clipTime` is the audio offset:

```text
offset = bpmMarkers[0].clipTime
audioTime(note) = offset + chartTime(note)
chartTime(note) = audioTime(note) - offset
```

The audio offset can be positive, negative or zero. The Timeline time base is
audio-clip seconds. On read, normalise every note to audio seconds with
`audioTime = offset + chartTime`; on write, subtract `offset` before converting notes
back to integer format 2 ticks. BPM markers and cue points are already in audio-clip
seconds and are not shifted.

### Tick scale

The tick scale is `100,000` ticks per second. Format 2 `tk` values are integers; format
0 `time` values are floats in seconds. A float-to-tick conversion is not lossless for
arbitrary decimals, and community tools differ between `Math.floor(time * 100000)` and
`Math.round(time * 100000)`. Exact tick multiples are lossless either way; the writer
must document and test its chosen rounding at the chart package boundary.

### BPM markers

Each marker is `{"beatLength": number, "clipTime": number, "type": integer}`:

- `beatLength` is seconds per quarter-note beat. `BPM = 60 / beatLength`.
- `clipTime` is audio-clip seconds. The first marker defines the audio offset;
  subsequent markers define BPM changes in ascending time order.
- `type` is `0` (`Fixed`) or `1` (`Interpolated`). Every observed local marker is type
  `0`; the interpolation formula for type `1` is unverified, so preserve the value
  without inventing a formula.

Real charts can have anywhere from one to dozens of BPM markers. Community tools warn
that out-of-order markers, duplicate times and markers closer than about `0.0021`
seconds can break leaderboard validation; the parser should preserve source data and
not silently rewrite it.

### Time signature markers

Each marker is `{"startingBeat": integer, "ticksPerBar": integer, "tickDivisor": integer, "beatLengthType": integer, "beatLengthDotted": integer}`.

- `startingBeat` is the beat index on the chart timeline where the signature starts;
  it can be negative to offset measure numbering (for example `-12`, `-10`, `-8`).
- `ticksPerBar` and `tickDivisor` form the signature numerator/denominator, for example
  `7` and `4` for 7/4, or `8` and `8` for 8/8.
- `beatLengthType` is `Crotchet=0`, `Quaver=1` or `Minim=2`; `beatLengthDotted` is
  `NoDot=0` or `Dotted=1`. Every observed marker uses `0` for both; their exact gameplay
  effect is unverified. Do not reject non-zero values, store them on the marker.
- The working bar-duration formula is
  `beatLength * (4 / tickDivisor) * ticksPerBar` seconds using the tempo in effect at
  that point.

### Cue points

Each cue point is `{"name": string, "time": number}` with `time` in audio-clip seconds
(offset included). Cue points are markers only; they do not affect note pairing or
duration.

## 6. Note encodings

`notes` and `binaryNotes` are mutually exclusive according to `noteSerializationFormat`:

| `noteSerializationFormat` | Array used | Entry shape | Time unit | Status |
| --- | --- | --- | --- | --- |
| `0` | `notes[]` (`binaryNotes: []`) | `{"time": number, "type": integer, "colorIndex": integer, "column": integer, "m_size": integer}` | float chart-timeline seconds | Valid, including recent charts. |
| `1` | `notesCompressed` string | Brotli-compressed data in one reference | unknown | Never observed; do not emit. |
| `2` | `binaryNotes[]` (`notes: []`) | `{"tk": integer, "tp": integer, "c": integer, "p": integer, "s": integer}` | integer ticks at 100,000/s | Valid modern encoding. |
| absent | `notes[]` | same as format 0 | float seconds | Legacy inference: pre-2022 files are read as format 0. The game's exact default is unverified; always write the field explicitly. |

Field mapping between formats is direct: `time`/`tk`, `type`/`tp`, `colorIndex`/`c`,
`column`/`p`, `m_size`/`s`.

Notes in real charts are stored in non-decreasing time order. Multiple notes at the
same timestamp are normal.

## 7. Note types and semantics

### Default note types

| `type`/`tp` | Name | Meaning |
| ---: | --- | --- |
| `0` | Match | Wheel-alignment-only note; no timed press. |
| `1` | Beat | Timed beat press; independent of wheel notes. Also starts a beat hold when paired with a later `tp 11`. |
| `2` | SpinRight | Quick right spin/flick window. |
| `3` | SpinLeft | Quick left spin/flick window. |
| `4` | Slider/Hold start | Timed tap/grab followed by slider path waypoints. |
| `5` | HoldPoint / SpinEnd | Slider waypoint/end, or an explicit spin/scratch end marker. |
| `8` | Tap | Timed tap/grab with wheel alignment. |
| `11` | BeatRelease | Ends a beat hold started by `tp 1`. |
| `12` | Scratch | Sustained scratch zone. |

`tp 10` is named `Experimental` in one public enum and was not observed in the local
sample. Unknown note types must not crash the parser or renderer; preserve or skip them
according to the reader policy and report only structural problems.

### Note fields

- **`colorIndex` / `c`**: `0` blue, `1` red. For `c >= 2`, even values are invisible
  blue and odd values are invisible red; visibility is `c < 2`. Invisible values are
  mostly seen on match notes (`c = 2`/`3`) and occasionally on sliders (`c = 3`).
- **`column` / `p`**: signed column across the track. The on-track range used by chart
  tools is `-4` through `4`: `0` is the centre, positive columns are left of centre and
  negative columns are right, `±2` are the two main lanes and `±4` sit on the outer
  rails. Colours do not affect horizontal position. Values outside `-5..5` are used for
  off-track/invisible match-note effects and should be preserved as raw columns.
  SRTBEditor's `(p + 4 * (colorIndex % 2)) mod 8` is a wheel-alignment lane used by its
  diagnostics, not the horizontal track position.
- **`m_size` / `s`**: type-dependent. For spin, scratch, beat, tap, match and beat
  release notes, write `0`; legacy charts contain a few non-zero values whose meaning is
  unverified. For sliders and hold points:
  - On `tp 4` (slider start), `s` is the curve type toward the next hold point:
    `0` default (Cosine), `1` Cosine, `2` CurveOut/curve-late (`t^2`, slow start then
    fast end), `3` CurveIn/curve-early (`1 - (1 - t)^2`, fast start then slow end),
    `4` Linear, `5` Angular/90 (stays then moves rapidly).
  - On intermediate `tp 5` points, `s` is the curve type for the segment to the next
    point.
  - On the **last** `tp 5` of a slider/hold, `s = 2` marks release/liftoff and any
    other value marks a regular hold end. A `tp 5` immediately after a spin/scratch
    with no active hold is an explicit spin/scratch end.
  - On `tp 11` (beat release), `s = 2` is a plain hold end, while `s = 1` is a release;
    `s = 0` also appears in legacy files. Public tools disagree slightly on score
    semantics; preserve the raw value and write `1` for release or `2` for a plain end.

### Pairing rules

The Timeline needs explicit pairing and durations, so the reader applies these rules
without rejecting unusual or orphan notes:

- **Sliders and holds.** A `tp 4` starts a hold. Scan forward until the next note of
  type `2`, `3`, `4` or `12` (spins, other sliders and scratches end the hold scan).
  The `tp 5` notes in between are waypoints; the last one is the endpoint. Its `s = 2`
  means release/liftoff, otherwise a regular end. A slider with no endpoint is invalid
  charting practice but can exist; keep the note and do not crash.
- **Spins and scratches.** A `tp 2`, `tp 3` or `tp 12` starts a window with no mandatory
  end marker. The window ends at the next note of type `0`, `2`, `3`, `4`, `5`, `8` or
  `12`. Beats (`1`) and beat releases (`11`) do not end a spin or scratch. If no ender
  exists, tools assume a default 1-second window. A `tp 5` immediately after a spin or
  scratch with no active hold is an explicit end marker.
- **Beat holds.** A `tp 11` pairs with the nearest preceding `tp 1` and ends that beat
  hold. It should not pair across an earlier `tp 11`; an unpaired `tp 11` is an orphan
  edge case. The `s` value carries release vs plain-end meaning as above.
- **Same-time stacks.** Multiple notes can share a timestamp (match chords, beat plus
  wheel note, beat plus release, spin plus beat, and so on). The common convention
  orders beats before wheel notes and `tp 11` release markers after wheel notes at the
  same timestamp, but the engine's exact tie-order requirement is unverified. Preserve
  source order for equal timestamps and keep arrays sorted by non-decreasing time.
- **Orphans and anomalies.** Real charts contain occasional orphan `tp 5` points and
  other odd sequences. The parser is lenient: surface structural/format problems, do not
  enforce charting quality or playability rules.

## 8. Schema history and compatibility

There is no single top-level schema version. These eras are observed:

| Era | Shape |
| --- | --- |
| 2020-2021 | Absent `noteSerializationFormat`, only `notes`; legacy `TrackInfo` fields, legacy difficulty refs with `_difficulty`/`_compatibilityVersion`, legacy `TrackData` keys, 4-key `ClipInfo`, optional per-entry `loadedGenerationId`. |
| 2022 | `noteSerializationFormat` present (`0` for float notes), `notesCompressed`/`binaryNotes` present, some legacy `TrackInfo` fields can still appear; optional legacy keys. |
| 2023-2026 | Modern 22-key `TrackInfo`, 22-key `TrackData`, 6-key `ClipInfo`, with either format 0 float notes or format 2 `binaryNotes`. |
| 2026 six-slot | Adds `TrackData_5` with `difficultyType: 7` (RemiXD-style). |

Format 2 is valid for modern charts, but format 0 also remains accepted in recent
charts, so reading both is required. The writer targets the modern schema with format
2 `binaryNotes` and tick scale `100000`. It emits explicit `noteSerializationFormat`,
`notes` as `[]` and `notesCompressed` as `""`. Unknown legacy or mod fields are
preserved on a best-effort basis only; semantic round trips of notes, pairing, timing
markers, time signatures, cue points, metadata, difficulty slots, clip data and asset
references are the release gate.

## 9. Timeline coverage

The Timeline in [timeline.md](timeline.md) needs to represent every playback and
write-only input below. Hosts supply media bytes; the Timeline carries references only.

| Timeline data | SRTB source |
| --- | --- |
| Track metadata | `TrackInfo` title, subtitle, artist/feat artists, charter, description, track label, links, display fields. |
| Asset references | `TrackInfo.albumArtReference`, `ClipInfo.clipAssetReference`, plus any background references preserved for writing. |
| Difficulty slots | All `TrackInfo.difficulties[]` refs with order, `_active`, `assetName`, raw `difficultyType`, label resolution and `difficultyRating`. Inactive slots remain write-only for round trips. |
| Per-difficulty notes | Parsed from `notes` (format 0/absent) or `binaryNotes` (format 2), normalised to audio seconds, with raw note type, pairing, curves, visibility, column, duration and same-time order. |
| Timing data | `ClipInfo.bpmMarkers` (preserving marker `type`), `timeSignatureMarkers` (including `beatLengthType`, `beatLengthDotted`, negative `startingBeat`), and `cuePoints`. |
| Clip data | `TrackData.clipData` entries with clip index, bar range, transition modes, values and offsets. |
| Time base and offset | Timeline time is audio-clip seconds; `bpmMarkers[0].clipTime` is the offset used on read and reversed on write. |
| Write-only fields | Asset references, marker types, clip transitions, legacy/extra objects and other parsing details the renderer ignores. |

The renderer derives playback structures from the Timeline and never branches on raw
SRTB fields. If something cannot be represented cleanly, fix the Timeline contract or
the chart package rather than the renderer.

## 10. Reader and writer boundaries

- **Reader (chunk 4):** `readSrtb(input)` in `@telestolabs/spinxd-chart` accepts UTF-8 JSON text,
  bytes (`ArrayBuffer` or typed array views) or an already-parsed wrapper object and
  returns a validated Timeline. It accepts formats 0, absent and 2, normalises note
  times with the audio offset, maps default note types to semantic kinds and applies
  the hold, spin and beat pairing rules above. `SrtbInput` and `SrtbReadIssue` are
  exported alongside `readSrtb` and `SrtbReadError`.
  - Structural failures throw `SrtbReadError` with path issues: invalid input or JSON,
    missing container keys or required objects, missing TrackData for a difficulty
    slot, missing audio reference, a difficulty list that is not 5 or 6 slots or has
    no active slot, empty BPM or time-signature lists, and unsupported
    `noteSerializationFormat` values other than 0, 2 or absent.
  - Lenient handling fills defaults for missing optional metadata, asset, clip and
    lyrics fields; ignores unknown fields and extra mod LSV entries; keeps unknown
    difficulty types with a `Difficulty <type>` fallback label; sorts or de-duplicates
    marker lists; normalises malformed clip ranges and transitions; and skips
    malformed or unknown note rows without crashing. It returns no separate warnings
    list. The output is always checked with `validateTimeline`.
  - The reader never executes chart data as code or injects it into HTML.
- **Writer (chunk 4b):** `writeSrtb(timeline)` in `@telestolabs/spinxd-chart` validates the Timeline
  (throwing `TimelineValidationError` with issues if invalid) and returns a single-line
  UTF-8 JSON `.srtb` string with no BOM or trailing newline. Output uses the modern
  three-key wrapper, `clipInfoCount: 1`, modern TrackInfo/TrackData/ClipInfo keys and
  format 2 notes. Writing the same Timeline twice produces identical output.
- **Media:** the chart package never decodes or embeds audio or album art. It only reads
  references for the viewer and writer.

### Writer mapping

| Timeline | Written SRTB |
| --- | --- |
| Root | Exactly `unityObjectValuesContainer`, `largeStringValuesContainer`, `clipInfoCount`. UOV entries are TrackInfo, TrackData_0 to TrackData_n-1 and ClipInfo_0; LSV values are stringified JSON objects. |
| `version` | Not stored; the writer emits format 2 schema. |
| `metadata` | Modern TrackInfo keys: track order/id/type, artist, feat artists, title, subtitle, label, charter, description, title offset, links, editor flags, album art reference, empty background fields and difficulty refs in slot order. `appleMusicLink` is emitted only when non-empty. |
| `assets.albumArt`, `assets.audio` | Asset references become `{"bundle","assetName","m_guid": guid}`; `audio.reference` goes to `ClipInfo.clipAssetReference`; `audio.decibelOffset` goes to `ClipInfo.decibelOffset`. |
| `timing.bpmMarkers` | `{"beatLength","clipTime": time,"type"}`; first marker time equals `timeBase.audioOffsetSeconds`. |
| `timing.timeSignatureMarkers` | The five marker fields unchanged. |
| `timing.cuePoints` | `{"name","time"}` unchanged. |
| `timing.lyrics` | `{"events","fullLyricsString"}` unchanged. |
| `difficulties[]` | `TrackData_i` modern keys with `difficultyType`, `difficultyRating`, active ref in `TrackInfo.difficulties[i]`, clip data and format 2 notes. Labels are derived on read; standard/fallback labels are not stored in SRTB. Defaults use `revisionVersion: 0`, `compatibilityVersion: 0`, `previewLoopBars: {min: 4, max: 12}`, `goBeatOffsetFromFirstNote: -4.0`, empty tutorial/background/spline references and `lastEditedOnDate: ""`. |
| `difficulty.clipData` | `clipIndex`, bar range, transitions flattened to `transitionIn`/`transitionInValue`/`transitionInOffset` and the matching out fields. Modes map `none` to 0, `fade-outside` to 1, `fade-inside` to 2. |
| `difficulty.notes` | Format 2 `binaryNotes` in the Timeline's order, `notes: []`, `noteSerializationFormat: 2`, `notesCompressed: ""`. `tk = Math.round((time - audioOffsetSeconds) * 100000)`; non-tick-aligned times round to the nearest tick. |

Note field mapping:

| Timeline note | Written `tp` | Written `s` |
| --- | --- | --- |
| `match`, `tap`, `beat`, `spinRight`, `spinLeft`, `scratch` | `0`, `8`, `1`, `2`, `3`, `12` | `0` |
| `holdStart`, `holdPoint` | `4`, `5` | curve code `0`-`5` from `curve` |
| `holdEnd` | `5` | `2` when `release`, otherwise `0` |
| `spinEnd` | `5` | `0` |
| `beatRelease` | `11` | `1` when `release`, otherwise `2` |

`color` and `visible` map to `c`: blue visible `0`, red visible `1`, blue invisible
`2`, red invisible `3`. `column` maps to `p`. Pair IDs are not serialized; the flat
same-time order and event kinds are written so the reader reconstructs the same pairing
and deterministic IDs. Explicit spin ends stay `spinEnd` rows; implicit and default spin
durations are derived on read from following notes.

`extensions` bags on embedded objects with an SRTB analogue (metadata, asset references,
timing, markers, cue points, lyrics, difficulty, clip data, notes) are merged into the
written object after known keys when their keys do not collide. Root, timeBase, assets
container and audio container extensions are not emitted. Unknown legacy fields not
stored in `extensions` are dropped; unknown-field preservation is best effort, while the
semantic fields round trip.

## 11. Verification and fixtures

The committed fixtures in `packages/chart/test/fixtures/srtb/` are original synthetic
charts authored for this repository. See the fixture `README.md` for the coverage
matrix and provenance. They cover:

- format 0, format 2 and absent-format legacy files
- every default note type: `0`, `1`, `2`, `3`, `4`, `5`, `8`, `11`, `12`
- slider curve codes `0`-`5`, hold release and regular end, beat release and hold end
- explicit and implicit spin/scratch ends, same-time stacks and off-track columns
- BPM changes and time-signature changes including negative `startingBeat`
- 5-slot and 6-slot charts, active/inactive slots, stale inactive notes and a RemiXD-style
  `difficultyType: 7` entry
- modern and legacy wrappers, cue points, clip data and asset references

### Local sample check

On 2026-12-22 eight public SpinShare charts were downloaded to a private local folder
outside the repository (not committed) for format confirmation. They covered five
legacy-absent, 21 format 0 and 16 format 2 TrackData objects across 5-slot and 6-slot
charts. All eight files had the three top-level keys, no BOM, no newlines, stringified
LSV values and no parse failures. Across 27,291 note rows:

- note types were exactly `0`, `1`, `2`, `3`, `4`, `5`, `8`, `11`, `12`
- note times were sorted non-decreasing and binary `tk` values were integers
- all 1,835 `tp 4` sliders had a later `tp 5` endpoint before the next `tp 2/3/4/12`
- all 1,065 `tp 11` beat releases had a preceding `tp 1`; `s` values `0/1/2` matched the
  legacy/plain-end/release distinction
- slider `tp 4` values covered `0`-`5`; `tp 5` endpoint `s = 2` and other values were
  both present
- active difficulty types covered `2`-`7`; one inactive slot carried stale notes
- 24 BPM markers were all type `0`; observed BPM pairs included `(4,4)`, `(2,4)`,
  `(8,4)` and `(7,4)` signatures
- legacy extras included `loadedGenerationId`, `platformFilter`, `titleTextColor`,
  `scoreMedalThresholds`, `noteStats` and legacy difficulty refs
- one 2026 mod chart carried extra LSV keys with no matching UOV entries

This confirms the documented field shapes and the notes in the synthetic fixtures.
After the chunk 4 reader landed, `readSrtb` converted all eight private charts to valid
Timelines with 42 difficulty slots (25 active, 17 inactive, 1 with stale notes) and
27,291 notes in total. Every slot, note count, note order and normalised note time
(within 1e-6 seconds), BPM/time-signature/cue count, clipData count, metadata field and
audio reference matched the source, and every Timeline passed `validateTimeline`.

After the chunk 4b writer landed, all eight private charts also round-tripped through
`readSrtb` -> `writeSrtb` -> `readSrtb`, and a second write of the round-tripped
Timeline was byte-identical. Every slot, type, label, rating, active flag, clipData, timing
marker, metadata field and asset reference matched; note kinds, pairings, curves,
releases, columns and colours matched; note times differed by at most 5e-6 seconds (half
a 100,000-tick step) and durations by at most 9.71e-6 seconds from tick rounding.
In-engine writer acceptance and unknown-field preservation still need a game test.

## Unverified behaviour

These format points are parsed and preserved but still need a game or editor test. The
safe implementation is to keep raw values and avoid inventing semantics.

| Item | Current status | What settles it |
| --- | --- | --- |
| Format 1 compressed notes | Never observed; `notesCompressed` always `""` | A real format 1 chart or engine docs; do not emit |
| Interpolated BPM markers (`type: 1`) | Enum name only; all observed markers are type 0 | Real marker with known audio timing or editor test |
| `beatLengthType` / `beatLengthDotted` | All observed markers are `0`/`0` | Editor-saved non-crotchet/dotted chart |
| Exact `tp 11` release score semantics | Tools agree on pairing but describe `s` score naming differently | Controlled in-game test |
| Official name of slot 5 (`difficultyType: 7`) | Charts/tool call it RemiXD; one enum calls it Custom | Current editor/template or patch notes |
| `clipData` bar arithmetic across all tempo/signature combinations | Working formula matches tested examples | In-game clip editor measurements |
| `s != 0` on spins, scratches, beats, taps and matches | Rare legacy values exist | Controlled test or engine docs; write `0` |
| Whether the engine uses `p`/`c` visually on non-positional notes | Values vary in real files | Controlled in-game test |
| Exact same-timestamp tie ordering | Observed convention only; reverse pairs exist in real charts | Controlled reversed-tie test |
| `startingBeat` unit for non-/4 signatures | Partially observed | Editor-saved marker test |
| `goBeatOffsetFromFirstNote: 10000` outliers | Meaning unknown | Editor/engine test; preserve value |
| Absence of `noteSerializationFormat` defaulting | Inferred legacy format 0 | Engine/format docs or load test; always write explicitly |
| Multi-`ClipInfo` / `clipIndex` mapping | Only `clipInfoCount: 1` observed | Legitimate multi-clip chart or game test |
| Writer output acceptance by the game and editor | Not tested on a generated chart | Open/save/play round trip in the game |
| Unknown/legacy field preservation by the editor | Unverified | Sentinel-field save test in the game |

## References

Public documentation and reference projects used for the format facts:

- [Spin Rhythm XD editor guide](https://www.spinrhythmgame.com/editor-guide)
- [SRTBEditor](https://github.com/plushproto/SRTBEditor) (MIT; templates, diagnostics and note pairing reference)
- [SRXDChartStatistics](https://github.com/SRXDModdingGroup/SRXDChartStatistics) (no licence file; reference only, no code copied)
- [SpinShare client-next](https://github.com/SpinShare/client-next) (AGPL-3.0; unpacking and scan behaviour)
- [SpinShare wiki](https://github.com/useredge/spinshare-wiki) (MIT; charting and package conventions)
- [SpinShare open API docs](https://spinsha.re/api/docs/open/songs)
- [Spin Rhythm XD on Steam](https://store.steampowered.com/app/1058830/Spin_Rhythm_XD/)

The private survey files, audio and art used for local checks are not part of this
repository.
