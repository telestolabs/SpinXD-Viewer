# @telestolabs/spinxd-chart 🎵

Pure TypeScript SRTB and Timeline handling for [SpinXD Viewer](https://github.com/telestolabs/SpinXD-Viewer) and [SpinXD Generator](https://github.com/telestolabs/SpinXD-Generator).

- Reads `.srtb` format 0, legacy files without a format field and format 2 `binaryNotes`.
- Validates, normalises and version-checks the shared Timeline v1 model.
- Writes modern format 2 `.srtb` files at 100,000 ticks per second.
- Includes timing helpers for BPM changes, time signatures, bars, beats and audio-clip offsets.
- Zero runtime dependencies and no DOM, Node built-in, audio or rendering APIs, so it runs in Node, browsers and other JavaScript runtimes.

## Installation 📦

```bash
npm install @telestolabs/spinxd-chart
```

## Usage

```ts
import { readSrtb, validateTimeline, writeSrtb } from "@telestolabs/spinxd-chart";

const timeline = readSrtb(srtbText);
const result = validateTimeline(timeline);
if (!result.ok) {
  console.error(result.issues);
}

const modernSrtb = writeSrtb(timeline);
```

Inputs can be UTF-8 JSON text, bytes, a plain object, a `File` or a `Blob`. The reader accepts format 0, legacy and format 2 charts; the writer emits format 2 with `binaryNotes`. Round trips preserve notes, pairing, timing markers, metadata, difficulty slots, clip data and asset references.

## Documentation 📚

- [Timeline v1 contract](https://github.com/telestolabs/SpinXD-Viewer/blob/main/docs/timeline.md)
- [SRTB format](https://github.com/telestolabs/SpinXD-Viewer/blob/main/docs/srtb-format.md)
- [Embedding guide](https://github.com/telestolabs/SpinXD-Viewer/blob/main/docs/embedding.md)
- [SpinXD Viewer package](https://www.npmjs.com/package/@telestolabs/spinxd-viewer)
- [Repository and issues](https://github.com/telestolabs/SpinXD-Viewer)

## Licence 📄

[GNU Affero General Public License v3.0 or later © Telesto Labs](https://github.com/telestolabs/SpinXD-Viewer/blob/main/LICENSE)

---

SpinXD Viewer and SpinXD Generator are unofficial and not affiliated with or endorsed by Super Spin Digital. Spin Rhythm XD and related names and assets belong to their respective owners. This package does not include or distribute game assets.
