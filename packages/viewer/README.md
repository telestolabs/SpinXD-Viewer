# @telestolabs/spinxd-viewer 🎵

An open-source, embeddable 3D previewer for [Spin Rhythm XD](https://www.spinrhythmgame.com/) charts that runs in the browser.

Load a `.srtb` chart and its audio, preview every active difficulty, and embed the player with a custom element or JavaScript API. Built for websites, editors and community tools such as [SpinXD Generator](https://github.com/telestolabs/SpinXD-Generator).

> [!NOTE]
> SpinXD Viewer is an early preview project and is unofficial. It is not affiliated with or endorsed by Super Spin Digital.

## Features 💡

- Audio-synced 3D gameplay-style preview of the highway, wheel and notes.
- Loudness normalisation on by default: ITU-R BS.1770-5 measurement towards -16 LUFS with a -1 dBTP true-peak cap, configurable with `normalizeLoudness` or the element's `normalize-loudness` attribute.
- All default note types: matches, taps, beats, beat holds and releases, holds, sliders, spins and scratches.
- Switch between active difficulties mid-playback without losing your place.
- Built-in Orbit Shadow DOM controls: play and pause, restart, timeline scrubber, custom speed and difficulty listboxes, volume and mute, responsive layouts, keyboard shortcuts and a Timeline metadata card.
- A `<spinxd-viewer>` custom element with URL attributes, property inputs and DOM events.
- A `createViewer` JavaScript API with host-driven time (`setTime`), volume, playback rate and difficulty control.
- A self-contained browser ESM bundle with Three.js and the chart package included.
- Loads charts and audio from URLs, `File`/`Blob` objects or an already-parsed Timeline. Files stay in the browser.

## Installation 🔌

```bash
npm install @telestolabs/spinxd-viewer
```

### Plain HTML / no build 🔗

```html
<script
  type="module"
  src="https://cdn.jsdelivr.net/npm/@telestolabs/spinxd-viewer@0.3.0/dist/browser/spinxd-viewer.js"
></script>

<spinxd-viewer
  chart-src="/songs/song.srtb"
  audio-src="/songs/song.ogg"
  difficulty="expert"
></spinxd-viewer>
```

Size the element with normal CSS, for example `spinxd-viewer { width: 100%; aspect-ratio: 16 / 9; }`.

> [!IMPORTANT]
> A `.srtb` chart references its audio but does not contain the song, so always pass `audio-src` or the `audio` property. URL loading needs same-origin or CORS-enabled responses.

### JavaScript API

```ts
import { createViewer } from "@telestolabs/spinxd-viewer";

const viewer = createViewer(document.querySelector("#preview")!, {
  chart: srtbFile,
  audio: audioFile,
  difficulty: "expert",
  controls: true,
  normalizeLoudness: true,
});

await viewer.ready;
viewer.play();
viewer.seek(42.5);
viewer.setTime(42.5); // host-driven time without starting playback
viewer.setDifficulty("hard");
viewer.destroy();
```

Import `@telestolabs/spinxd-viewer/element` in your own bundle to register `<spinxd-viewer>` separately from the root API.

## Documentation 📚

- [Embedding guide](https://github.com/telestolabs/SpinXD-Viewer/blob/main/docs/embedding.md) - full API, custom element attributes, properties and events
- [README](https://github.com/telestolabs/SpinXD-Viewer#readme) - examples, test harness and development
- [Timeline contract](https://github.com/telestolabs/SpinXD-Viewer/blob/main/docs/timeline.md) and [SRTB format](https://github.com/telestolabs/SpinXD-Viewer/blob/main/docs/srtb-format.md)
- [Repository and issues](https://github.com/telestolabs/SpinXD-Viewer)
- [Chart package](https://www.npmjs.com/package/@telestolabs/spinxd-chart)

## Licence 📄

[GNU Affero General Public License v3.0 or later © Telesto Labs](https://github.com/telestolabs/SpinXD-Viewer/blob/main/LICENSE)

---

SpinXD Viewer is unofficial and not affiliated with or endorsed by Super Spin Digital. Spin Rhythm XD and related names and assets belong to their respective owners. The project does not include or distribute game assets. Users supply their own charts and audio.
