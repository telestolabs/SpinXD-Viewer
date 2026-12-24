# Timeline test fixtures

Synthetic Timeline v1 JSON fixtures used by the chart package and viewer tests. The
SRTB-derived fixtures are the expected Timeline representation of the matching
synthetic `.srtb` file in `../srtb/`, using the contract in
[docs/timeline.md](../../../../../docs/timeline.md). `dense-notes.timeline.json` is
a standalone viewer readability fixture.

They are original test data generated for this repository. No real charts, audio,
art or personal data are included. The linked media names are fictional and no
media files are bundled.

- `format0-all-notes.timeline.json` - format 0 source, multiple active and inactive
  slots, every default note type, curves, releases, explicit/implicit spin ends and
  clip transitions
- `format2-all-notes.timeline.json` - format 2 source, binary note ticks normalised to
  audio-clip seconds, negative audio offset and stale inactive notes
- `timing-changes.timeline.json` - three BPM markers, four time-signature markers
  including 3/4, 7/4 and 8/8, and the `timing-changes.srtb` notes
- `legacy-no-format.timeline.json` - source without `noteSerializationFormat`, legacy
  metadata and inactive stale notes normalised to the v1 contract
- `six-difficulties-remixd.timeline.json` - six slots with an active RemiXD-style entry
  (`type: 7`) and inactive stale notes
- `dense-notes.timeline.json` - standalone dense readability fixture with realistic
  single-note streams, wide holds, beat holds, spins and scratches; green beats may
  coincide with or run inside holds and spins, but playable notes never stack or
  overlap a hold or spin
