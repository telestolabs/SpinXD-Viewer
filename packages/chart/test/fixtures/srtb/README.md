# SRTB test fixtures

Original synthetic `.srtb` charts used by the chart package tests. Every file is a
single-line UTF-8 JSON SRTB wrapper authored for this repository from the
documented format in [docs/srtb-format.md](../../../../../docs/srtb-format.md).

No game assets, third-party chart data, audio, album art or metadata from real
charts are included. Track titles, artists and charter names are invented, and
the asset references are fictional names with no bundled media. The files are
part of the repository and covered by the project licence (AGPL-3.0-only).

## Fixtures

| File | Encoding | Slots | What it covers |
| --- | --- | --- | --- |
| `format0-all-notes.srtb` | Format 0 (`noteSerializationFormat: 0`, float `notes`) | 5 | Every default note type, slider curve codes 0-5, hold release (`s = 2`) and regular end, beat release (`s = 1`) and hold end (`s = 2`), explicit spin and scratch ends, invisible colours, off-track columns, same-time stacks, two active difficulties, an inactive stale slot, an inactive empty slot, clip transitions, cues, positive audio offset |
| `format2-all-notes.srtb` | Format 2 (`noteSerializationFormat: 2`, integer `binaryNotes`) | 5 | Every default note type, tick encoding, same-time ordering, explicit and implicit spin/scratch windows, slider curves, release and regular hold ends, invisible notes, off-track column, single active difficulty, inactive stale slot with binary notes, negative audio offset and cue |
| `timing-changes.srtb` | Format 2 | 5 | Three BPM markers, four time-signature markers including 3/4, 7/4 and 8/8 plus a negative `startingBeat`, notes across tempo changes, four cue points, one active and four inactive slots, clip data transitions |
| `legacy-no-format.srtb` | Legacy absent `noteSerializationFormat`, float `notes` | 5 | Pre-2022 wrapper shape, legacy `TrackInfo` fields, legacy difficulty refs (`_difficulty`, `_compatibilityVersion`), legacy `TrackData` keys and `noteStats`, omitted `notesCompressed`/`binaryNotes`, legacy 4-key `ClipInfo`, two BPM markers, active Normal difficulty and inactive stale Hard slot |
| `six-difficulties-remixd.srtb` | Format 2 | 6 | All six difficulty slots, active Hard/Expert/XD/RemiXD-style (`difficultyType: 7`, `TrackData_5`) entries, inactive Easy/Normal slots with stale Normal notes, per-difficulty ratings and clip transitions, one clip |

The fixtures intentionally contain no media files. `albumArtReference.assetName`
and `clipAssetReference.assetName` point at fictional names matching each test
chart; hosts supplying audio or art map those names themselves.
