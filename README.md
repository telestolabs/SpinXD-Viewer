# SpinXD Viewer

An open-source, embeddable 3D previewer for Spin Rhythm XD charts that runs in the browser.

SpinXD Viewer plays a chart alongside its song and renders a game-style view of the highway, wheel and notes. The goal is a simple previewer that anyone can drop into a website, editor or community tool, in the same spirit as ArcViewer for Beat Saber.

> [!NOTE]
> SpinXD Viewer is in early planning. There is no usable build, package or release yet. The API examples below show the intended shape, not something that exists today.

## Planned features

- Load a `.srtb` chart and its audio from files, blobs or URLs.
- Render a 3D gameplay-style view close to the game's default look, with a clean-room backdrop.
- Audio-synced playback with play, pause, seek, playback speed and difficulty switching.
- Sensible built-in controls, plus a JavaScript API for hosts that want to use their own UI.
- A `<spinxd-viewer>` custom element for plain HTML pages.
- A standalone viewer site and demo, with an iframe embed page later.
- One installable viewer package, with no Three.js setup or SRTB parsing required by the host.
- Accept an already-parsed timeline from editors and tools, so unsaved charts can be previewed live.

## Not planned for now

- Gameplay, scoring, input or hit judgement.
- Chart creation, editing or export.
- Chart quality checks or linting.
- Replays or leaderboards.
- Modcharts, unlockable skins and per-song stage recreations in the MVP.
- Bundling game art, fonts, music, logos or other game assets.

See [docs/scope.md](docs/scope.md) for the MVP boundary and later ideas.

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

Importing the element entry registers `<spinxd-viewer>`. It fetches the files, parses the chart, renders the preview and shows basic controls.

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
viewer.setDifficulty("hard");
viewer.destroy();
```

The audio is always passed explicitly: a `.srtb` references its audio clip by name but does not contain the song. URL loading requires the files to be same-origin or served with CORS headers; hosts can pass a `File` or `Blob` instead.

## How it fits in

- **Standalone site:** the public previewer and demo for the project.
- **Community sites and editors:** embed the viewer package and pass a chart plus audio. Sites such as SpinShare-style song libraries are a primary use case.
- **SpinXD Generator:** a separate project that will consume the chart and viewer packages for in-app previews. SpinXD Viewer never depends on Generator.

## Documentation

- [Decisions](docs/decisions.md) - agreed choices and open questions.
- [Architecture](docs/architecture.md) - packages, timeline boundary, playback and embedding API.
- [Scope](docs/scope.md) - MVP, non-goals, later ideas and acceptance criteria.

## Licence

GNU Affero General Public License v3.0. See [LICENSE](LICENSE).

The licence is provisional for now. It will be revisited before the first public package release and before accepting outside contributions, since changing it later affects existing contributors and published versions. See [docs/decisions.md](docs/decisions.md).

## Disclaimer

SpinXD Viewer is unofficial and is not affiliated with or endorsed by Super Spin Digital. Spin Rhythm XD and related names and assets belong to their respective owners. The project does not include or distribute game assets. Users supply their own charts and audio.
