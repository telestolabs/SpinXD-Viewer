# SpinXD Viewer 🎵

An open-source, embeddable 3D previewer for [Spin Rhythm XD](https://www.spinrhythmgame.com/) charts that runs in the browser.

SpinXD Viewer plays a chart alongside its song and renders a game-style view of the highway, wheel and notes. The goal is a simple previewer that anyone can drop into a website, editor or community tool, in the same spirit as ArcViewer for Beat Saber.

Loving this open-source project? Leaving a ⭐ on the repository would be much appreciated! ❤️

> [!NOTE]
> SpinXD Viewer is an early preview project and is unofficial. It is not affiliated with or endorsed by Super Spin Digital.

## Features 💡

- Load a `.srtb` chart and its audio from files, blobs or URLs.
- Loudness-normalised playback on by default: measured to ITU-R BS.1770-5 towards -16 LUFS with positive gain capped at -1 dBTP, and configurable with `normalizeLoudness` or the custom element's `normalize-loudness` attribute.
- Preview every active difficulty in the chart and switch between them at any time, including mid-playback, without losing your place.
- Readable 3D gameplay-style view close to the game's default look, with an original animated backdrop.
- Built-in Orbit player chrome: play and pause, restart, timeline scrubber, custom speed and difficulty selectors, volume and mute, a Timeline metadata card, keyboard shortcuts, responsive layouts and touch-friendly targets.
- A `<spinxd-viewer>` custom element for plain HTML pages, with URL attributes, property inputs and DOM events.
- A JavaScript API (`createViewer`) for hosts that want to use their own UI, including host-driven `setTime` updates.
- A self-contained browser ESM bundle for CDN or no-build embedding.
- A reusable chart package that reads format 0, legacy and format 2 `.srtb` files, validates the shared Timeline model and writes modern format 2 `.srtb` files.
- Accept an already-parsed Timeline from editors and tools, so unsaved charts can be previewed live.
- A public SpinXD hub (`spinxd.telestolabs.com`, built in the separate `telestolabs.com` website repository) planned as the home for the playable Nebula Runner demo, local `.srtb` and audio picker, drag-and-drop, URL loading and responsive desktop and mobile layouts.

## What it is not 🚫

- Not a game clone or gameplay client: there is no input handling, scoring, hit judgement or combo system.
- Not a chart editor or generator. [SpinXD Generator](https://github.com/telestolabs/SpinXD-Generator) handles chart generation and editing.
- Not bundled with game art, fonts, music, logos, official charts or third-party SpinShare content. You supply your own chart and audio.
- Modcharts such as Chroma, dynamic track speed, skins, camera modes and A-B looping are not in the 0.1.0 MVP.

See [docs/scope.md](docs/scope.md) for the full MVP boundary and later ideas.

## Installation 🔌

### Prerequisites 🛂

- A current evergreen browser with WebGL and Web Audio for viewing charts.
- [Node.js](https://nodejs.org/en) 24 LTS or newer and npm only if you want to install the packages for a bundler, build the project or run the browser tests.
- No account, backend or upload service is required. Chart and audio files stay in the browser.

### Use from npm 📦

Install the viewer package:

```bash
npm install @telestolabs/spinxd-viewer
```

Tools that only need SRTB and Timeline handling can install the chart package on its own:

```bash
npm install @telestolabs/spinxd-chart
```

### Plain HTML / no build 🔗

The browser bundle includes Three.js and the chart package, exports the JavaScript API and registers `<spinxd-viewer>` automatically:

```html
<script
  type="module"
  src="https://cdn.jsdelivr.net/npm/@telestolabs/spinxd-viewer@0.2.0/dist/browser/spinxd-viewer.js"
></script>

<spinxd-viewer
  chart-src="/songs/song.srtb"
  audio-src="/songs/song.ogg"
  difficulty="expert"
></spinxd-viewer>
```

Size the element with normal CSS, for example `spinxd-viewer { width: 100%; aspect-ratio: 16 / 9; }`.

> [!IMPORTANT]
> A `.srtb` chart references its audio but does not contain the song, so always pass `audio-src` or the `audio` property. URL loading needs same-origin or CORS-enabled responses; pass `File` or `Blob` objects through the element properties to avoid fetching.

You can replace the CDN URL with a self-hosted copy of `dist/browser/spinxd-viewer.js`.

### Build from source 🛠️

```bash
git clone https://github.com/telestolabs/SpinXD-Viewer.git
cd SpinXD-Viewer
npm install
npm run build
npm run dev
```

`npm run dev` serves the local browser test harness at `/harness.html` and `/viewer.html` from `tests/harness`; `/viewer.html` includes a file picker for testing local chart and audio files without uploading them. The public hub site is developed in the `telestolabs.com` website repository. To try the zero-build examples, serve the repository root with any static server (for example `python3 -m http.server 8000`) and open `/examples/plain.html` or `/examples/javascript.html`.

## Usage 🎮

### Custom element

Import the element entry in your own bundle to register `<spinxd-viewer>` without the full browser bundle:

```ts
import "@telestolabs/spinxd-viewer/element";
```

For `File`, `Blob` or parsed Timeline inputs, set properties on the element:

```js
const viewer = document.querySelector("spinxd-viewer");
viewer.chart = srtbFile;
viewer.audio = audioFile;
viewer.difficulty = "expert";
```

Listen for viewer events such as `ready`, `error`, `play`, `pause` and `timeupdate`; the event `detail` contains the viewer event payload.

### JavaScript API

```ts
import { createViewer } from "@telestolabs/spinxd-viewer";

const viewer = createViewer(document.querySelector("#preview")!, {
  chart: srtbFile, // Timeline, raw SRTB text/bytes/object, File/Blob or URL
  audio: audioFile, // File, Blob, URL or ArrayBuffer
  difficulty: "expert",
  controls: true, // set false to hide built-in controls and drive the API yourself
  normalizeLoudness: true, // default; false plays the original level
});

await viewer.ready;
viewer.play();
viewer.seek(42.5); // keeps playing if already playing
viewer.setTime(42.5); // host-driven time without starting playback
viewer.setPlaybackRate(0.75);
viewer.setVolume(0.8);
viewer.setMuted(true);
viewer.setDifficulty("hard");
viewer.on("ended", () => console.log("finished"));
viewer.destroy();
```

`createViewer` is synchronous and returns a controller with a `ready` promise. `seek` preserves the current play/pause state, `setTime` is for host-driven preview and does not start playback, and difficulty switching keeps the current time. Built-in controls appear in Shadow DOM by default with play/pause, restart, scrubber with times, custom speed and difficulty listboxes, volume and mute, and Space/Left/Right keyboard shortcuts. The Timeline metadata card shows whenever ready even with `controls: false`. Playback is loudness-normalised by default (ITU-R BS.1770-5, -16 LUFS target, -1 dBTP cap); set `normalizeLoudness: false` or `normalize-loudness="false"` to keep the original level.

### Chart package

```ts
import { readSrtb, validateTimeline, writeSrtb } from "@telestolabs/spinxd-chart";

const timeline = readSrtb(srtbText);
const result = validateTimeline(timeline);
const output = writeSrtb(timeline);
```

Full API details, custom element attributes, properties, events, options and browser bundle usage are in [docs/embedding.md](docs/embedding.md).

> [!TIP]
> Playback pauses automatically when the page is hidden or the viewer scrolls offscreen. It does not auto-resume; press Play when you return.

## Examples 🎛️

After `npm install && npm run build`, serve the repository root and open:

- [`examples/plain.html`](examples/plain.html) - `<spinxd-viewer>` custom element with URL attributes and built-in controls.
- [`examples/javascript.html`](examples/javascript.html) - JavaScript API using `createViewer` from the browser bundle.

The public SpinXD hub (`spinxd.telestolabs.com`, built in the separate `telestolabs.com` website repository) will provide the playable **Nebula Runner** demo (Hard, Expert and RemiXD active difficulties), local `.srtb` chart and audio picker or drag-and-drop, CORS-enabled URL loading and responsive layouts, plus Generator links later. Shared original CC0 demo assets live in `examples/demo`, and `npm run dev` serves the test harness at `/harness.html` and `/viewer.html`.

## Development 🧪

Requires Node 24 LTS and npm. The workspace contains `packages/chart` (`@telestolabs/spinxd-chart`) and `packages/viewer` (`@telestolabs/spinxd-viewer`). Shared demo assets live in `examples/demo` and the browser test harness in `tests/harness`; the public hub lives in the `telestolabs.com` website repository.

```bash
npm install
npm run build
npm run typecheck
npm run lint
npm run format:check
npm test
npm run test:pack
npm run test:e2e
```

- `npm test` runs the Vitest unit suites.
- `npm run test:pack` packs both npm packages and checks them in fresh plain and Vite projects, including the browser examples.
- `npm run test:e2e` runs Playwright on Chromium, Firefox and WebKit. Install the browsers first with `npx playwright install chromium firefox webkit`; on headless Linux run it with `xvfb-run -a npm run test:e2e` so Firefox can use WebGL.

## Troubleshooting 🩺

### No sound when I press Play

Browsers block audio until a user gesture starts it. Press the Play button or call `viewer.play()` from a click handler. Also check the volume and mute controls. Firefox in a headless container can lack an audio output device; normal desktop browsers are unaffected.

### The chart or audio fails to load

Check that both files are passed. A `.srtb` file does not include its audio. URL loading needs same-origin or CORS-enabled hosts; use the file picker or pass `File`/`Blob` objects if a remote host blocks CORS. The viewer shows a clear error in the page when a chart is malformed or audio cannot be decoded.

### WebGL is not available

The viewer needs WebGL. Enable hardware acceleration or use a current desktop or mobile browser; without WebGL it shows a clear message instead of a blank canvas.

### The viewer pauses on its own

Playback pauses when the page is hidden, the viewer scrolls offscreen or the system suspends the audio context. Press Play again to resume.

### Something else

Open an [issue](https://github.com/telestolabs/SpinXD-Viewer/issues/new) with your browser, what you were doing and the full error message. Please do not upload copyrighted chart or audio files from the game or SpinShare; synthetic fixture charts or a short description are enough.

## Contributing 🤝

Issues and pull requests are welcome. For a large change, open an issue first so we can agree on the approach before you spend time on it.

- Keep the chart package pure TypeScript with no DOM, Node built-in, audio or rendering APIs.
- Public fixtures and demo content must be synthetic, original or permissively licensed only.
- Release preparation and publishing follow [docs/release.md](docs/release.md).

## Support 🆘

Found a bug or need help? Open an issue on the [repository](https://github.com/telestolabs/SpinXD-Viewer/issues/new). For Spin Rhythm XD itself, use the official game channels.

## Documentation 📚

- [Embedding](docs/embedding.md) - API, custom element, browser bundle and examples.
- [SRTB format](docs/srtb-format.md) - container, notes, timing, quirks and fixtures.
- [Timeline](docs/timeline.md) - versioned Timeline contract, validators and timing helpers.
- [Architecture](docs/architecture.md) - packages, timeline boundary, playback and embedding API.
- [Scope](docs/scope.md) - MVP, acceptance criteria, non-goals and later ideas.
- [Plan](docs/plan.md) - locked stack, chunked delivery plan, gates and backlog.
- [Release rules](docs/release.md) - versioning, release notes, artifacts and npm publishing.

## Licence 📄

[GNU Affero General Public License v3.0 or later © Telesto Labs](./LICENSE)

---

SpinXD Viewer is unofficial and not affiliated with or endorsed by Super Spin Digital. Spin Rhythm XD and related names and assets belong to their respective owners. The project does not include or distribute game assets. Users supply their own charts and audio.
