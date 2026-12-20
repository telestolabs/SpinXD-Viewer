# Scope

This file defines what the first usable version of SpinXD Viewer must do, what it deliberately leaves out and how we will know the MVP is done. See [decisions.md](decisions.md) for the reasoning behind these choices.

## MVP

The first usable release is an embeddable preview that plays a chart in sync with its audio and looks close to the default game's gameplay layer.

### Loading and input

- Accept raw `.srtb` data as text, bytes, a `File` or `Blob`, both through the JavaScript API and the custom element.
- Accept audio as a `File`, `Blob`, `ArrayBuffer` or URL.
- Load chart and audio from URLs through declarative attributes on `<spinxd-viewer>`.
- Accept a pre-parsed Timeline from hosts such as editors.
- List the difficulties available in a chart and switch between them.
- Report clear errors for unreadable charts, missing audio or unsupported data.

### Rendering

- A 3D perspective highway and wheel that read as Spin Rhythm XD at a glance, matching the default game layout and gameplay layer as closely as practical.
- All default note types rendered and timed correctly: matched notes, tap notes, holds and hold points, spins, scratches, beat notes and beat releases.
- Correct spacing and motion through BPM changes and time signature changes.
- Holds, trails and beat bars drawn so their duration and path are readable.
- Clean-room original visuals and a simple, lightweight animated backdrop.
- Responsive canvas sizing and sensible rendering quality on ordinary desktop and mobile browsers.

### Playback and controls

- Audio-synced playback using the audio clock as the source of truth.
- Play, pause, seek and scrub, playback speed, a time display and difficulty switching.
- Built-in controls enabled by default, with touch-friendly targets and keyboard shortcuts for the main actions.
- The ability to hide built-in controls and drive playback through the JavaScript API.
- Host-driven time updates so an editor can keep the preview in step with its own transport.
- Clean pause, destroy and reload behaviour, with no leaked audio, animation loops or GPU resources.

### Embedding

- One installable viewer package that brings its own rendering dependency and styles.
- A framework-agnostic JavaScript API and a `<spinxd-viewer>` custom element with a separate registration entry.
- A standalone demo/site that can open local chart and audio files, keep them on device and play a preview without uploading anything.
- ESM builds for bundlers and a browser-ready ESM build usable from a CDN.
- Package documentation with a plain HTML example and a JavaScript example.

## MVP acceptance criteria

The MVP is done when all of these are true:

1. A page with no framework and no build step can import the element entry, pass chart and audio URLs, and get a working preview with controls.
2. A host application can install one package, pass a `.srtb` `File`/`Blob` and an audio `File`/`Blob`, and play, pause, seek and switch difficulty through the API.
3. A host can pass a Timeline directly and update it without re-encoding an `.srtb` file.
4. A chart with BPM and signature changes stays in sync with its audio across playback, seeking and speed changes.
5. Every default note type renders correctly, and dense sections, holds and long beat bars remain readable.
6. The standalone demo can open local files entirely in the browser and matches the embedded viewer's behaviour.
7. Destroying the viewer releases audio and rendering resources, and reloading or switching difficulty does not leave stale visual state.
8. No game art, fonts, audio, logos or other proprietary assets ship with the repository or packages.

## Explicit non-goals for the MVP

- Gameplay, input handling, scoring, hit judgement or combo systems.
- Chart creation, editing, exporting or validation beyond structural parsing.
- Charting quality advice, playability warnings or standards enforcement.
- Modcharts such as Chroma or dynamic track speed.
- Replay files, leaderboards, accounts or online uploads.
- Unlockable skins, highway or note editors, and per-song stage or menu recreations.
- Desktop application wrappers such as Electron or Tauri.
- Server-side rendering of the WebGL view. The viewer mounts in the browser.

## Later ideas

These are possible follow-ups, not commitments. Each should be picked up only when it supports the core embedding use case.

- iframe embed route on the standalone site.
- Zip and game-backup loading as a convenience input.
- Theme and skin support for highway, wheel and note styles.
- Modchart support, either built in or as an extension package.
- Richer backdrop reactions to the song.
- Hosted chart links, such as opening a chart directly from a community library URL.
- Camera presets or a free camera for inspecting patterns.
- Thin wrappers for popular frameworks if the custom element proves awkward for them.
- Multiple audio clips and clip transitions.

## Suggested delivery order

1. **Scaffold:** workspace, packages, linting, tests and docs.
2. **Chart package:** Timeline model, lenient SRTB reading and structural validation against real fixtures; writing when Generator needs it.
3. **Viewer engine:** transport, time mapping and a Three.js scene rendering all note types from a Timeline.
4. **Public API and controls:** `createViewer`, built-in controls and events, with host-driven time mode.
5. **Standalone demo:** local file and URL loading, used as the main manual test bed.
6. **Custom element:** declare element entry, URL attributes and property forwarding.
7. **First release:** browser build, package docs and a tagged version once acceptance criteria pass.

## Open questions

Exact package names, API signatures, Timeline fields, supported legacy chart cases, control layout and hosting are tracked in [decisions.md](decisions.md). None of them change the MVP boundary above.
