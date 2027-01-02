# Embedding SpinXD Viewer

SpinXD Viewer ships two public npm packages under the `@telestolabs` organisation:

- `@telestolabs/spinxd-viewer` - the browser previewer, JavaScript API, `<spinxd-viewer>` custom element and standalone browser bundle. It depends on `three` and `@telestolabs/spinxd-chart`.
- `@telestolabs/spinxd-chart` - pure TypeScript SRTB and Timeline handling for Node, browsers and tools such as SpinXD Generator. It has no runtime dependencies and does not touch the DOM.

Most embedders only install `@telestolabs/spinxd-viewer`.

## Plain HTML with the browser bundle

The browser bundle is self-contained: it includes Three.js and the chart package, exports the JavaScript API and registers `<spinxd-viewer>` automatically.

```html
<script
  type="module"
  src="https://cdn.jsdelivr.net/npm/@telestolabs/spinxd-viewer@0.2.0/dist/browser/spinxd-viewer.js"
></script>

<spinxd-viewer
  chart-src="/songs/song.srtb"
  audio-src="/songs/song.ogg"
  difficulty="expert"
  normalize-loudness="true"
></spinxd-viewer>
```

- Replace the CDN URL with a self-hosted copy of `dist/browser/spinxd-viewer.js` if you do not want a third-party CDN.
- `chart-src` accepts a URL or inline chart JSON. `audio-src` accepts a URL or data URL.
- `difficulty` accepts a numeric slot such as `"3"` or a case-insensitive label such as `"expert"`. It defaults to the first active difficulty.
- `normalize-loudness` controls loudness normalisation and defaults to enabled. Set it to `false`, `0`, `off` or `no` to play the original level. The `normalizeLoudness` boolean property mirrors it.
- The element host defaults to `display: block`, full width/height and a `240px` minimum height. Size it with normal CSS, for example `spinxd-viewer { width: 100%; aspect-ratio: 16 / 9; }`.
- URL loading needs same-origin or CORS-enabled responses. The chart and audio never leave the browser.

### Custom element properties and events

Use properties for binary inputs that cannot live in HTML attributes:

```js
const viewer = document.querySelector("spinxd-viewer");
viewer.chart = srtbFile; // Timeline, SRTB text/bytes/object, File/Blob, URL or URL string
viewer.audio = audioFile; // File/Blob, ArrayBuffer/bytes, URL or URL string
viewer.difficulty = "hard"; // active slot number or label string
viewer.normalizeLoudness = false; // disable loudness normalisation
```

- `chart` and `audio` replace the current inputs, tear down the old controller and mount a fresh one.
- Changing `difficulty` after ready switches difficulty while keeping playback time and state.
- `normalize-loudness` / `normalizeLoudness` tears down and remounts the controller because there is no runtime setter. Removing the element from the DOM destroys its controller and releases audio and rendering resources.
- Viewer events are re-dispatched on the element as non-bubbling `CustomEvent`s. The `detail` is the viewer event payload:
  `ready`, `timeupdate`, `play`, `pause`, `ended`, `seek`, `ratechange`, `volumechange`, `difficultychange`, `error`.

```js
viewer.addEventListener("ready", (event) => {
  console.log("Loaded", event.detail.timeline.metadata.title);
});
viewer.addEventListener("error", (event) => {
  console.error(event.detail.error.message);
});
```

### Importing the element entry in your own bundle

```ts
import "@telestolabs/spinxd-viewer/element";
```

Importing `@telestolabs/spinxd-viewer/element` registers the default `<spinxd-viewer>` tag. Use the programmatic helper for another tag name; the browser only allows one registration per constructor, so alternate tags receive a derived class:

```ts
import { registerViewerElement } from "@telestolabs/spinxd-viewer/element";

const CustomViewer = registerViewerElement("my-chart-viewer");
```

## JavaScript API

Install the package and import the API from your bundler or module script:

```bash
npm install @telestolabs/spinxd-viewer
```

```ts
import { createViewer } from "@telestolabs/spinxd-viewer";

const viewer = createViewer(document.querySelector("#preview")!, {
  chart: srtbFile, // Timeline, raw SRTB text/bytes/object, File/Blob, URL or URL string
  audio: audioFile, // File/Blob, ArrayBuffer/bytes, URL or URL string
  difficulty: "expert", // optional active slot number or label; defaults to the first active slot
  controls: true, // built-in controls footer; set false for your own UI
  playbackRate: 1,
  volume: 0.25, // default 25%
  muted: false,
  normalizeLoudness: true, // default; false plays the original level
});

await viewer.ready;
await viewer.play();
viewer.pause();
await viewer.restart();
viewer.seek(42.5); // keeps playing when already playing
viewer.setTime(42.5); // host-driven time; pauses and does not start playback
viewer.setPlaybackRate(0.75);
viewer.setVolume(0.8);
viewer.setMuted(true);
viewer.getDifficulties(); // active difficulty entries only
viewer.difficulty; // current entry or null before ready
viewer.setDifficulty("hard"); // slot number or case-insensitive label
viewer.on("ended", () => console.log("finished"));
viewer.off("ended", handler);
viewer.destroy();
```

The browser bundle exports the same API, so a no-build page can also do:

```html
<script type="module">
  import { createViewer } from "./spinxd-viewer.js";

  const viewer = createViewer(document.querySelector("#preview"), {
    chart: "/songs/song.srtb",
    audio: "/songs/song.ogg",
  });
  viewer.ready.catch(() => undefined);
</script>
```

### API reference

`createViewer(container, options)` is synchronous and returns a `Viewer` controller with a `ready: Promise<void>`.

- **`chart`** (required): parsed Timeline, raw SRTB JSON text or bytes, SRTB object, `File`/`Blob`, `URL` or URL string. Strings starting with `{` or `[` are parsed as inline chart data; other strings are fetched as URLs.
- **`audio`** (required): `File`/`Blob`, `ArrayBuffer` or typed-array bytes, `URL` or URL string, decoded through Web Audio.
- **`difficulty`**: active slot number or case-insensitive label. Inactive slots are never listed or accepted.
- **`controls`**: built-in Shadow DOM footer controls, enabled by default. Set `false` to hide them and drive the API yourself. The track metadata card still appears once the viewer is ready because it is part of the stage chrome, not the transport controls.
- **`playbackRate` / `volume` / `muted`**: initial playback settings. `volume` defaults to `0.25` (25%) so browsers do not start at full loudness; pass a value from `0` to `1` to override it.
- **`normalizeLoudness`**: boolean, default `true`. Normalises playback loudness to a -16 LUFS target with positive gain capped at a -1 dBTP true-peak ceiling, while attenuation is uncapped. Silence, short or invalid audio, unsupported layouts and analysis failures fall back to unity gain. There is no built-in UI toggle or runtime setter; set this option when creating the viewer, or change the custom element attribute or property (which remounts it). Reported volume stays the slider value, with normalisation gain applied alongside volume and mute.

Controller members:

- Getters: `ready`, `state` (`paused` | `playing` | `ended`), `duration`, `currentTime`, `playbackRate`, `volume`, `muted`, `difficulty`.
- Playback: `play()`, `pause()`, `restart()`, `seek(seconds)`, `setTime(seconds)`, `setPlaybackRate(rate)`, `setVolume(volume)`, `setMuted(muted)`, `setDifficulty(slotOrLabel)`.
- Events: `on(type, listener)` returns an unsubscribe function; `off(type, listener)` removes one. Types are `ready`, `timeupdate`, `play`, `pause`, `ended`, `seek`, `ratechange`, `volumechange`, `difficultychange` and `error`.
- Lifecycle: `destroy()` stops playback and animation, closes audio contexts, disposes GPU resources, clears listeners and removes the viewer from the page.
- Methods called before `ready` reject or throw with `Viewer is not ready yet`; calls after `destroy` throw a destroyed error.

Behaviour notes:

- `ready` waits for loudness analysis when `normalizeLoudness` is enabled. Analysis starts after audio decode and runs concurrently with scene preparation. Playback gain is derived from ITU-R BS.1770-5 integrated loudness (K-weighting, 400 ms blocks with 100 ms hops and absolute/relative gating) for mono or stereo audio at any sample rate, with 4x-oversampled true peak. The target is -16 LUFS, the AES TD1008 music streaming convention; positive gain is capped by headroom to -1 dBTP and attenuation is uncapped.
- Analysis runs in an inline classic Web Worker with copied channel buffers transferred. Destroying the viewer or reloading element inputs cancels it. If workers are unavailable or blocked, a yielding main-thread pass runs instead; if analysis still fails, playback falls back to unity gain and `ready` still resolves.
- `seek()` preserves play/pause state. `setTime()` pauses active playback and renders the supplied time, which suits editor timelines.
- Switching difficulty keeps the current playback time and play/pause state, and updates the notes without reloading audio.
- Playback pauses when the page becomes hidden or the viewer is scrolled out of the viewport. It does not auto-resume.
- Built-in controls use the Orbit chrome: play/pause (Replay after ending), restart, timeline scrubbing, custom accessible speed and difficulty listboxes, a vertical volume popover on desktop, inline volume on narrow layouts, and Space/Left/Right keyboard shortcuts. A track metadata card from the Timeline (title, artists, charter when present and duration) appears whenever ready, including with `controls: false`.
- Importing `@telestolabs/spinxd-viewer` is safe in Node and SSR; DOM, WebGL and Web Audio are only touched inside `createViewer`. The browser bundle is intended for the browser.

## Errors and limits

- Missing or malformed chart data rejects `ready`, shows a clear error overlay and emits `error`.
- Undecodable audio rejects with `Could not decode audio data`.
- Loudness analysis failures do not reject `ready`; playback uses unity gain instead.
- Browsers without WebGL receive a clear message instead of a blank canvas.
- The viewer is preview-only: it does not include gameplay input, scoring, chart editing or chart generation. SpinXD Generator handles generation and editing.

## Examples

- [`examples/plain.html`](../examples/plain.html) - custom element with URL attributes and built-in controls.
- [`examples/javascript.html`](../examples/javascript.html) - JavaScript API using `createViewer`.

After installing dependencies and building (`npm install && npm run build`), serve the repository root and open `/examples/plain.html` or `/examples/javascript.html`.
