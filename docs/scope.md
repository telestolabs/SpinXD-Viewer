# Scope

This file defines what the first usable version of SpinXD Viewer must do, what it deliberately leaves out and how we will know the MVP is done. See [decisions.md](decisions.md) for the reasoning and [plan.md](plan.md) for the chunked delivery plan.

## MVP

The first usable release is an embeddable preview player. It plays a chart in sync with its audio and shows a readable, default-game-style 3D view of the mapping. It is for seeing the general shape and timing of a chart, not for playing it or recreating the game pixel for pixel.

### Loading and input

- Accept raw `.srtb` data as text, bytes, a `File` or `Blob`, through both the JavaScript API and the custom element.
- Accept audio as a `File`, `Blob`, `ArrayBuffer` or URL.
- Load chart and audio from URLs through declarative attributes on `<spinxd-viewer>`.
- Accept a pre-parsed Timeline from hosts such as editors.
- Report clear errors for unreadable charts, missing audio, unsupported browsers and malformed timelines.

### Shared chart package and contract

- Timeline is the single versioned, JSON-serialisable contract for Generator, the chart package and the viewer. Its fields, versioning and time base are documented in `docs/timeline.md` before parser, writer or viewer engine work.
- The chart package reads SRTB format 0, legacy files without a format field and format 2 `binaryNotes`.
- The writer emits modern-schema SRTB using format 2 at 100,000 ticks per second. It lands early in Phase 2 as chunk 4b because Generator depends on it.
- Round trips preserve notes, pairing, timing markers, time signatures, cue points, metadata, all difficulty slots, clip data and asset references. Preserving every legacy or unknown field is best effort.
- Timeline playback time is audio-clip seconds. The first BPM marker's `clipTime` is the audio offset, notes are normalised on read and the writer reverses that conversion.
- The Timeline carries write-only fields such as asset references, marker types and clip transitions. The renderer ignores those and derives playback structures from the same contract.
- After chunk 4b, Generator can consume the chart package from a packed npm tarball or an early `0.x` npm release, without a relative link between checkouts.

### Difficulties

- Preserve all six difficulty slots in the Timeline with their slot order, type, label, rating and active flag so the writer can round-trip charts.
- Expose only active difficulty slots in the viewer. Inactive slots can contain stale notes and are never listed or rendered.
- Show standard labels and ratings for active difficulties, including RemiXD. Active unknown or custom difficulty kinds still appear with a fallback label if their notes can be read.
- List only the active difficulties in the loaded chart, hiding the selector when there is only one.
- Allow switching between any active difficulties at any time, including mid-playback, without reloading the chart.
- Keep the current playback time when switching and immediately replace the visible notes, timing and difficulty information.
- Treat charts where different difficulties use different audio clips as an edge case for later. The MVP assumes the supplied audio covers the selected difficulties.

### Rendering

- A 3D perspective highway and wheel that read as the default Spin Rhythm XD gameplay layer at a glance: accurate layout, lanes, colours, note shapes and movement.
- All default note types rendered and timed correctly: matched notes, tap notes, holds and hold points, spins, scratches, beat notes and beat releases.
- Correct note spacing and motion through BPM changes and time signature changes.
- Holds, trails, spin zones, scratches and beat bars drawn so their path and duration are readable.
- A simple, lightweight original animated backdrop. No per-song stages, menus or unlockable backgrounds.
- Clean-room original visuals with simple materials and glow. Exact particles, shaders and post-processing are not required.
- Responsive canvas sizing and sensible rendering quality on ordinary desktop and mobile browsers.
- A clear error instead of a broken canvas when WebGL is unavailable.

### Playback and player controls

- Audio-synced playback using the audio clock as the source of truth.
- Play and pause, plus restart back to the beginning.
- A timeline scrubber with current time and total duration, supporting click and drag seeking. Seeking while paused stays paused; seeking while playing continues from the new position.
- Playback speed selection.
- Volume and mute controls.
- Difficulty selector covering every active difficulty in the chart.
- Track metadata from the Timeline shown in the player whenever ready: title, artists, charter when available and duration, independent of the controls setting and playback state.
- Basic keyboard shortcuts, such as Space for play or pause and arrow keys for seeking.
- Clear loading, error and ended states, with replay or seeking available after the chart ends.
- Built-in controls enabled by default, with touch-friendly targets and responsive layouts through phone and desktop widths.
- The ability to hide built-in controls with `controls: false` and drive playback through the JavaScript API, which covers the same capabilities.
- Host-driven time updates so an editor can keep the preview in step with its own transport.
- Clean pause, destroy, reload and difficulty-switch behaviour, with no leaked audio, animation loops, GPU resources or stale visual state.

### Embedding

- One installable viewer package that brings its own rendering dependency and styles.
- A framework-agnostic JavaScript API and a `<spinxd-viewer>` custom element with a separate registration entry.
- A public SpinXD hub (owned by the separate `telestolabs.com` website repository) whose Viewer demo opens local chart and audio files, keeps them on device and plays a preview without uploading anything, with future Generator links alongside.
- ESM builds for bundlers and a browser-ready ESM build usable from a CDN.
- Package documentation with a plain HTML example and a JavaScript example.

### Content and fixtures

- No game soundtrack, official chart data, game art, fonts, logos or other proprietary assets in the repository, packages or public demo.
- No third-party SpinShare charts, audio or art in the public repository or demo unless there is explicit permission to redistribute them.
- Charts downloaded through SpinShare may be used locally for compatibility testing only.
- Committed test fixtures are synthetic, original or clearly licensed, and cover default note types, timing changes, format 0 and format 2, multiple active difficulties, an inactive slot that must stay hidden and a RemiXD-style entry.
- The public demo uses original or CC0 audio, chart and art, with source, author and licence recorded in the repository.

### Support targets

- Primary tooling: Node 24 LTS and npm workspaces, with a committed `package-lock.json`.
- Primary viewer runtime: current evergreen desktop and mobile browsers.
- Published packages are standard npm-registry ESM packages, so other package managers can install them without special builds.
- Importing the viewer package on a server must not touch the DOM; rendering starts only in the browser.
- The chart package stays runtime-neutral and avoids Node built-in APIs.

## MVP acceptance criteria

The MVP is done when all of these are true:

1. A page with no framework and no build step can import the element entry, pass chart and audio URLs, and get a working preview with built-in controls.
2. The chart package reads format 0, legacy absent-format and format 2 fixtures; writes modern format 2 SRTB; round-trips notes, pairing, timing markers, metadata, difficulty slots, clip data and asset references without semantic loss; and installs from a packed tarball in a fresh project. Generator can consume it from there.
3. A host application can install one package, pass a `.srtb` `File`/`Blob` and an audio `File`/`Blob`, and play, pause, restart, seek, change speed, adjust volume and switch difficulty through the API.
4. A host can pass a Timeline directly and update it without re-encoding an `.srtb` file.
5. A chart with BPM and signature changes stays in sync with its audio across playback, seeking, speed changes and difficulty switching.
6. Every default note type renders correctly, and dense sections, holds and long beat bars remain readable in the default-style view.
7. A chart with multiple active difficulties, including a RemiXD-style entry, lists only its active slots and hides any inactive slot; switching mid-playback keeps the same playback time, updates the notes, timing and rating, and leaves no stale notes.
8. The built-in controls cover play and pause, restart, the timeline scrubber, speed, volume and mute, difficulty selection and keyboard shortcuts, the player shows Timeline metadata whenever ready including with `controls: false`, and the API exposes the same playback capabilities.
9. The SpinXD hub demo opens local files entirely in the browser, matches the embedded viewer's behaviour, and its demo assets are original or CC0 with provenance recorded.
10. Destroying the viewer or reloading a chart releases audio and rendering resources, with no leaked loops or stale visual state.
11. No game art, fonts, audio, logos, chart data or other proprietary assets ship with the repository, packages or public demo.

## Explicit non-goals for the MVP

- Gameplay, input handling, scoring, hit judgement or combo systems.
- Chart creation, editing or export UI in the viewer. Generator handles generation and editing; the chart package only handles format reading, structural validation and writing.
- Full preservation of every legacy or unknown field from old SRTB charts in the writer. Semantic round trips are the release gate.
- Charting quality advice, playability warnings or standards enforcement.
- Customisable highways, wheel, notes, skins, unlockable themes or per-song stage recreations.
- Modcharts such as Chroma or dynamic track speed.
- A-B or section looping, a waveform seek bar, fullscreen, camera modes and hitsounds.
- Replay files, leaderboards, accounts or online uploads.
- Desktop application wrappers such as Electron or Tauri.
- Native mobile or React Native renderers.
- Server-side rendering of the WebGL view. Only safe package import on the server is supported.

## Later ideas

These are possible follow-ups, not commitments. Each should be picked up only when it supports the core embedding use case.

- Full legacy and unknown-field preservation in the SRTB writer beyond the semantic round trip.
- iframe embed route on the SpinXD hub site.
- Zip and game-backup loading as a convenience input.
- Customisable highway, wheel and note styles, skins and unlockable themes.
- Modchart support, either built in or as an extension package.
- Player extras: A-B or section looping, waveform seek bar, fullscreen, camera modes and hitsounds.
- Richer backdrop reactions to the song.
- Hosted chart links, such as opening a chart directly from a community library URL.
- Camera presets or a free camera for inspecting patterns.
- Thin wrappers for popular frameworks if the custom element proves awkward for them.
- Multiple audio clips and clip transitions.
- Wider support checks: package-manager smoke tests for pnpm, Yarn and Bun, chart package tests under Bun and Deno, SSR framework smoke tests, and real Safari or mobile device checks.

## Delivery order

The [delivery plan](plan.md) breaks the MVP into small chunks with finish lines, gates, a per-chunk definition of done and a status table. It includes early chart-core chunk 4b for the SRTB writer because Generator depends on it. This document defines the boundary; the plan defines how we get there.

## Open questions

Package names, API signatures, Timeline fields, supported legacy chart cases, default difficulty, demo asset choice and other unsettled details are tracked in [decisions.md](decisions.md). None of them change the MVP boundary above.
