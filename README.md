# SpinXD Viewer

An open-source, embeddable 3D previewer for Spin Rhythm XD charts that runs in the browser.

SpinXD Viewer plays a chart alongside its song and renders a game-style view of the highway, wheel and notes. The goal is a simple previewer that anyone can drop into a website, editor or community tool, in the same spirit as ArcViewer for Beat Saber.

> [!NOTE]
> SpinXD Viewer is in early development. The workspace scaffold, chart package (Timeline, SRTB reader and writer), transport and clock, and a scrubbable scene harness are in place, but there is no public viewer build, embeddable API or release yet. The API examples below show the intended shape, not something that exists today.

## Planned features

- Load a `.srtb` chart and its audio from files, blobs or URLs.
- Preview every active difficulty in the chart and switch between them at any time, including mid-playback, without losing your place.
- Render a readable 3D gameplay-style view close to the game's default look, with a simple original backdrop.
- Audio-synced playback with built-in player controls: play and pause, restart, timeline scrubber, speed, volume, mute and keyboard shortcuts.
- Sensible built-in controls, plus a JavaScript API for hosts that want to use their own UI.
- A `<spinxd-viewer>` custom element for plain HTML pages.
- A standalone viewer site and demo, with an iframe embed page later.
- One installable viewer package, with no Three.js setup or SRTB parsing required by the host.
- A reusable chart package that reads format 0, legacy and format 2 `.srtb` files, validates the shared Timeline model and writes modern format 2 `.srtb` files for tools such as SpinXD Generator.
- Accept an already-parsed timeline from editors and tools, so unsaved charts can be previewed live.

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

## Intended usage

The package and element names below are working names and are not final.

### Plain HTML

```html
<script type="module" src="https://cdn.example/spinxd-viewer/element.js"></script>

<spinxd-viewer
  chart-src="/songs/song.srtb"
  audio-src="/songs/song.ogg"
  difficulty="expert"
></spinxd-viewer>
```

Importing the element entry registers `<spinxd-viewer>`. It fetches the files, parses the chart, renders the preview and shows the built-in player controls, including a selector for every active difficulty in the chart.

### From JavaScript

```ts
import { createViewer } from "spinxd-viewer";

const viewer = createViewer(document.querySelector("#preview")!, {
  chart: srtbFile,   // File, Blob, ArrayBuffer, raw text/object or a parsed timeline
  audio: audioFile,  // File, Blob, URL or ArrayBuffer
  difficulty: "expert",
  controls: true,
});

viewer.play();
viewer.seek(42.5);
viewer.setPlaybackRate(0.75);
viewer.setDifficulty("hard");
viewer.destroy();
```

The audio is always passed explicitly: a `.srtb` references its audio clip by name but does not contain the song. URL loading requires the files to be same-origin or served with CORS headers; hosts can pass a `File` or `Blob` instead.

## How it fits in

- **Standalone site:** the public previewer and demo for the project, using original or CC0 demo assets.
- **Community sites and editors:** embed the viewer package and pass a chart plus audio. Sites such as SpinShare-style song libraries are a primary use case.
- **SpinXD Generator:** a separate project that will consume the chart and viewer packages for in-app previews. SpinXD Viewer never depends on Generator.

## Technical approach

The planned stack is a TypeScript workspace built with npm, Vite, Three.js and the Web Audio API. It will ship one installable viewer package, with a separate pure TypeScript chart package for SRTB and timeline handling. The standalone site will be a static Vite app with no backend. See [docs/architecture.md](docs/architecture.md) and [docs/plan.md](docs/plan.md).

## Development

Requires Node 24 LTS and npm. The workspace contains `packages/chart`, `packages/viewer` and `apps/site`; package names are working names and not final.

```bash
npm install
npm run build
npm run typecheck
npm run lint
npm run format:check
npm test
npm run test:e2e
```

`npm run dev` starts the Vite scene harness from `apps/site`, loading committed synthetic Timeline fixtures into the Three.js scene with a fixture selector (basic timing notes, all note types or dense readability), a time scrubber and Play/Pause using a generated click track aligned to the fixture timing. Before the first browser test run, install Chromium with `npx playwright install chromium`. `npm test` runs the Vitest unit suites (chart, validators, SRTB reader/writer, transport, scene layout, basic/advanced note placement and dynamic buffers), and `npm run test:e2e` runs the Playwright harness, fixture switching, audio playback, deterministic scrub and resize checks against the built workspace packages.

## Documentation

- [Decisions](docs/decisions.md) - agreed choices and open questions.
- [SRTB format](docs/srtb-format.md) - container, notes, timing, quirks and fixtures.
- [Timeline](docs/timeline.md) - versioned Timeline contract, validators and timing helpers.
- [Architecture](docs/architecture.md) - packages, timeline boundary, playback and embedding API.
- [Scope](docs/scope.md) - MVP, acceptance criteria, non-goals and later ideas.
- [Plan](docs/plan.md) - locked stack, chunked delivery plan, gates and backlog.

## Licence

GNU Affero General Public License v3.0. See [LICENSE](LICENSE).

The licence is provisional for now. It will be revisited before the first public package release and before accepting outside contributions, since changing it later affects existing contributors and published versions. See [docs/decisions.md](docs/decisions.md).

## Disclaimer

SpinXD Viewer is unofficial and is not affiliated with or endorsed by Super Spin Digital. Spin Rhythm XD and related names and assets belong to their respective owners. The project does not include or distribute game assets. Users supply their own charts and audio.
