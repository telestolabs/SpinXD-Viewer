# SpinXD Viewer

An open-source, embeddable 3D previewer for Spin Rhythm XD charts that runs in the browser.

SpinXD Viewer plays a chart alongside its song and renders a game-style view of the highway, wheel and notes. The goal is a simple previewer that anyone can drop into a website, editor or community tool, in the same spirit as ArcViewer for Beat Saber.

## Features

- Load a `.srtb` chart and its audio from files, blobs or URLs.
- Preview every active difficulty in the chart and switch between them at any time, including mid-playback, without losing your place.
- Render a readable 3D gameplay-style view close to the game's default look, with a simple original backdrop.
- Built-in player controls: play and pause, restart, timeline scrubber, speed, volume, mute, difficulty selector, keyboard shortcuts and touch-friendly targets.
- A JavaScript API (`createViewer`) for hosts that want to use their own UI, including host-driven `setTime` updates.
- A `<spinxd-viewer>` custom element for plain HTML pages, with URL attributes, property forwarding for files and Timelines, and DOM events.
- A self-contained browser ESM bundle for CDN or no-build embedding.
- A local-first standalone site and demo with original demo assets, local chart/audio picker and drag-and-drop, URL loading and responsive layout.
- A reusable chart package that reads format 0, legacy and format 2 `.srtb` files, validates the shared Timeline model and writes modern format 2 `.srtb` files for tools such as SpinXD Generator.
- Accept an already-parsed Timeline from editors and tools, so unsaved charts can be previewed live.

## Not planned for now

- Gameplay, scoring, input or hit judgement.
- Chart creation, editing or export UI in the viewer.
- Chart quality checks or linting.
- Replays or leaderboards.
- Customisable highways, wheels or note styles, unlockable skins and per-song stage recreations in the MVP.
- A-B looping, waveform scrubbing, fullscreen, camera modes and hitsounds in the MVP.
- Modcharts such as Chroma or dynamic track speed in the MVP.
- Bundling game art, fonts, music, logos or other game assets.

See [docs/scope.md](docs/scope.md) for the MVP boundary, acceptance criteria and later ideas.

## Usage

### Plain HTML

The browser bundle includes Three.js and the chart package, exports the JavaScript API and registers `<spinxd-viewer>` automatically:

```html
<script
  type="module"
  src="https://cdn.jsdelivr.net/npm/@telestolabs/spinxd-viewer@0.1.0/dist/browser/spinxd-viewer.js"
></script>

<spinxd-viewer
  chart-src="/songs/song.srtb"
  audio-src="/songs/song.ogg"
  difficulty="expert"
></spinxd-viewer>
```

Importing the element entry registers `<spinxd-viewer>`. It fetches the files, parses the chart, renders the preview and shows the built-in player controls, including a selector for every active difficulty in the chart. For `File`, `Blob` or Timeline inputs, set the `chart` and `audio` properties on the element.

```ts
import "@telestolabs/spinxd-viewer/element";
```

### From JavaScript

```bash
npm install @telestolabs/spinxd-viewer
```

```ts
import { createViewer } from "@telestolabs/spinxd-viewer";

const viewer = createViewer(document.querySelector("#preview")!, {
  chart: srtbFile, // Timeline, raw SRTB text/bytes/object, File/Blob or URL
  audio: audioFile, // File, Blob, URL or ArrayBuffer
  difficulty: "expert",
  controls: true, // set false to hide built-in controls and drive the API yourself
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

`createViewer` is synchronous and returns a controller with a `ready` promise. `seek` preserves the current play/pause state, `setTime` is for host-driven preview and does not start playback, and difficulty switching keeps the current time. Built-in controls appear in Shadow DOM by default and include play/pause, restart, scrubber with times, speed, volume, mute, a difficulty selector when more than one active difficulty exists, and Space/Left/Right keyboard shortcuts.

The audio is always passed explicitly: a `.srtb` references its audio clip by name but does not contain the song. URL loading requires the files to be same-origin or served with CORS headers; hosts can pass a `File` or `Blob` instead.

Full API, custom element, events and browser bundle details are in [docs/embedding.md](docs/embedding.md).

### Chart package

Tools such as SpinXD Generator can consume the chart package directly without installing Three.js or browser code:

```bash
npm install @telestolabs/spinxd-chart
```

```ts
import { readSrtb, validateTimeline, writeSrtb } from "@telestolabs/spinxd-chart";

const timeline = readSrtb(srtbText);
const output = writeSrtb(timeline);
```

## Examples

After installing dependencies and building (`npm install && npm run build`), serve the repository root and open:

- [`examples/plain.html`](examples/plain.html) - `<spinxd-viewer>` custom element with URL attributes and built-in controls.
- [`examples/javascript.html`](examples/javascript.html) - JavaScript API using `createViewer` from the browser bundle.

## Standalone site (local)

`npm run dev` serves the local-first static site at `/` (plus the dev scene harness at `/harness.html` and the API/controls test page at `/viewer.html`). The home page loads the original **Nebula Runner** demo with Hard, Expert and RemiXD active difficulties, and lets you open your own `.srtb` chart plus audio by file picker or drag-and-drop, or load them from CORS-enabled URLs. Files stay in the browser.

```bash
npm run dev
# or build the host-neutral static bundle into apps/site/dist
npm run build -w spinxd-site
```

There is no public deployment workflow yet while the repository is private; the static `dist` output uses relative asset paths and can be served later from a self-hosted static host. Demo assets are original CC0-1.0 content generated by `scripts/generate-demo-assets.mjs`; provenance is in [apps/site/public/demo/README.md](apps/site/public/demo/README.md).

## How it fits in

- **Standalone site:** the public previewer and demo for the project, using original or CC0 demo assets.
- **Community sites and editors:** embed the viewer package and pass a chart plus audio. Sites such as SpinShare-style song libraries are a primary use case.
- **SpinXD Generator:** a separate project that consumes the chart and viewer packages for in-app previews. SpinXD Viewer never depends on Generator.

## Technical approach

The stack is a TypeScript workspace built with npm, Vite, Three.js and the Web Audio API. It ships one installable viewer package, a separate pure TypeScript chart package for SRTB and timeline handling, and a standalone static Vite site with no backend. See [docs/architecture.md](docs/architecture.md) and [docs/plan.md](docs/plan.md).

## Development

Requires Node 24 LTS and npm. The workspace contains `packages/chart` (`@telestolabs/spinxd-chart`), `packages/viewer` (`@telestolabs/spinxd-viewer`) and `apps/site` (`spinxd-site`).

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

`npm run dev` starts the Vite site from `apps/site`. `/harness.html` is the scene harness loading synthetic Timeline fixtures with a fixture selector, scrubber and Play/Pause click track. `/viewer.html` exercises the public `createViewer` API and built-in controls with the multi-difficulty RemiXD fixture.

`npm test` runs the Vitest unit suites. `npm run test:pack` packs both npm packages and checks them in fresh plain and Vite projects, including the browser examples. `npm run test:e2e` runs Playwright coverage on Chromium, Firefox and WebKit; install the browsers first with `npx playwright install chromium firefox webkit`. On headless Linux run the browser tests under `xvfb-run -a npm run test:e2e` so Firefox can use WebGL.

## Documentation

- [Embedding](docs/embedding.md) - API, custom element, browser bundle and examples.
- [Decisions](docs/decisions.md) - agreed choices and open questions.
- [SRTB format](docs/srtb-format.md) - container, notes, timing, quirks and fixtures.
- [Timeline](docs/timeline.md) - versioned Timeline contract, validators and timing helpers.
- [Architecture](docs/architecture.md) - packages, timeline boundary, playback and embedding API.
- [Scope](docs/scope.md) - MVP, acceptance criteria, non-goals and later ideas.
- [Plan](docs/plan.md) - locked stack, chunked delivery plan, gates and backlog.
- [Release rules](docs/release.md) - versioning, release notes, artifacts and npm publishing.

## Licence

GNU Affero General Public License v3.0 or later (`AGPL-3.0-or-later`). See [LICENSE](LICENSE).

## Disclaimer

SpinXD Viewer is unofficial and is not affiliated with or endorsed by Super Spin Digital. Spin Rhythm XD and related names and assets belong to their respective owners. The project does not include or distribute game assets. Users supply their own charts and audio.
