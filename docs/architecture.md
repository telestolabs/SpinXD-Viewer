# Architecture

This document describes the structure of SpinXD Viewer. It is split into a small format layer and a viewer package, with the public SpinXD hub and demo in the separate `telestolabs.com` website repository. Settled names and API signatures are recorded in [decisions.md](decisions.md) and [plan.md](plan.md).

## Goals

- Make embedding a preview a single dependency and two inputs: chart and audio.
- Keep the viewer independent of any one host, including SpinXD Generator.
- Keep SRTB parsing, timeline timing and rendering in one place each.
- Let editor-style hosts preview unsaved charts by handing over a timeline instead of a file.
- Stay usable on ordinary websites without a framework, a build step or a separate Three.js setup.

## Workspace and tooling

The repository is an npm workspace with two publishable packages. It uses a single root `package.json`, a single `package-lock.json` and standard npm scripts. The public site lives in the separate `telestolabs.com` website repository; shared demo assets live in `examples/demo` and the browser test harness in `tests/harness`.

| Part | Working name | Responsibility | Published |
| --- | --- | --- | --- |
| Chart package | `@telestolabs/spinxd-chart` | SRTB read, write and structural validation; normalised Timeline model and versioning. Runs in browsers and Node with no DOM or rendering dependencies. | Yes, optional for consumers |
| Viewer package | `@telestolabs/spinxd-viewer` | Playback transport, Three.js renderer, built-in controls, JavaScript API and the `<spinxd-viewer>` custom element. Depends on the chart package. | Yes, primary package |

Repository layout:

```text
.
├─ packages/
│  ├─ chart/
│  └─ viewer/
├─ examples/          # embedding examples and shared demo assets
├─ tests/             # browser suites and test harness
├─ docs/
├─ package.json       # private root, workspaces and shared scripts
├─ package-lock.json
└─ tsconfig.base.json
```

Tooling choices:

- **Node 24 LTS and npm** for development, scripts and CI. npm workspaces link local packages automatically when an ordinary semver range matches the workspace version. There is no `workspace:` protocol and no second lockfile.
- **Strict TypeScript** with ESM-only output, standard `exports` maps and generated declarations. No CommonJS build for the MVP.
- **`tsc`** emits ESM packages and declarations for `packages/chart` and declarations for `packages/viewer`. **Vite** builds the viewer ESM library entries, produces the self-contained browser bundle at `packages/viewer/dist/browser/spinxd-viewer.js`, builds the browser test harness and inlines pinned brand assets. **Vitest** shares Vite's transform pipeline for fast unit tests in Node.
- **Playwright** drives real Chromium, Firefox and WebKit for rendering, audio, controls, custom element and harness checks. Hub site browser tests live with the website repository.
- **ESLint and Prettier** for static checks and formatting.
- **GitHub Actions** runs install from the lockfile, build, typecheck, lint, formatting, unit tests, browser tests on Chromium, Firefox and WebKit, and packed package smoke tests. The tag-triggered release workflow verifies tag/package versions, repeats the checks, packs both npm tarballs, writes checksums and creates a draft GitHub release. Deployment and production smoke checks for the SpinXD hub live in the `telestolabs.com` website repository.
- **Release rules** live in [release.md](release.md): manual version bumps in release prep, semantic tags, hand-written release notes, draft review and manual or trusted-publishing npm steps. Changesets is not used.
- **Three.js** is the viewer's main runtime dependency and stays behind the renderer boundary.

Internal dependencies use ordinary version ranges. During development npm links the matching local package; when published, the same range tells consumers which chart package version works with that viewer version.

Generator consumes the chart package as a packed npm tarball or the published 0.1.0 package. Relative paths between checkouts are for local experiments only and are not used in CI.

## Package responsibilities

### Chart package

- Converts raw `.srtb` data into the Timeline model. The reader (`readSrtb`) accepts format 0 float notes, legacy files without a format field and format 2 `binaryNotes`; the format reference is [srtb-format.md](srtb-format.md).
- Serialises timelines back to modern-schema `.srtb` using format 2 (`noteSerializationFormat: 2`, `binaryNotes`, 100,000 ticks per second) via `writeSrtb`. The writer is chunk 4b and lands before the viewer engine because Generator depends on it.
- Round trips preserve notes, pairing, timing markers, time signatures, cue points, metadata, difficulty slots, clip data and asset references. Preserving every legacy or unknown field from old charts is best effort, not a release gate.
- Reports structural problems clearly, but does not reject charts for style or playability reasons.
- Contains no Three.js, DOM, audio, rendering or Node built-in APIs. Inputs are plain strings, byte arrays or objects, which keeps it runtime-neutral.
- Is consumable by Generator through a packed npm tarball or the published 0.1.0 package. The packed chart tarball is checked in a fresh project.

### Viewer package

- Depends on the chart package and re-exports the convenience helpers an embedder needs, so installing the viewer is enough.
- Entry points:
  - Root entry (`.`): ESM JavaScript API, types and helpers a host needs.
  - Element entry (`./element`): importing it registers `<spinxd-viewer>`. Registration is not a side effect of the root entry, so hosts that only want the API are unaffected.
  - Browser entry (`./browser`): self-contained ESM browser bundle exposing the API and registering the custom element for no-build or CDN use.
- Built-in controls and the custom element use vanilla DOM, Shadow DOM and CSS custom properties. CSS variables are internal in the MVP, not a public theming contract.
- Ships its own styles and rendering code. A host should not need a separate CSS file or Three.js installation.
- Consumes the pinned `@telestolabs/brand` package at build time for Orbit tokens, fonts and spin shapes, inlining them into the viewer outputs and shipping font licence notices. Brand runtime assets are never copied into this repository, and the brand repository does not own player UI.
- Does not depend on a UI framework and has no knowledge of Generator or any particular host site.
- Never touches the DOM at module load time, so server-side rendering can import it safely and mount it only in the browser.

### SpinXD hub site (separate repository)

- The public SpinXD hub lives at `https://spinxd.telestolabs.com` in the `telestolabs.com` website repository and uses that site's Next.js/Tailwind app and deployment setup. It is not built or deployed from this repository.
- It is the SpinXD family page: the playable Viewer demo comes first, with a Generator landing section or link later.
- The Viewer demo is local-first: open local chart and audio files by picker or drag-and-drop, load CORS-enabled URLs and play the original Nebula Runner demo. Chart, audio and art stay in the browser; no bytes are uploaded.
- The hub embeds `@telestolabs/spinxd-viewer` and consumes the pinned `@telestolabs/brand` pack rather than copying brand assets. Its routing, metadata, social preview, deployment and later iframe embed route belong there.
- Uses original demo content generated by `scripts/generate-demo-assets.mjs`, with provenance recorded alongside the assets (CC0-1.0).

### Demo assets and test harness

- Shared original CC0 demo assets live in `examples/demo`, with provenance in `examples/demo/README.md`. The plain HTML examples, browser tests and future hub use them, and `scripts/generate-demo-assets.mjs` regenerates them deterministically.
- The minimal Vite test harness lives in `tests/harness`. It serves `harness.html` (development scene harness with synthetic fixture Timelines and a generated click track) and `viewer.html` (API and Orbit chrome test page) for local development and Playwright; `viewer.html` also has a local chart/audio picker and loudness normalisation checkbox for manual testing with private songs.
- Root `npm run dev` starts the harness with `tests/harness/vite.config.ts`. The old `apps/site` marketing page, upload UI and site-only tests are removed; this repository produces no public site build.

## Data flow

```text
.srtb file or data ---> chart package ---> Timeline (versioned)
                                               |
                         +---------------------+---------------------+
                         |                                           |
                         v                                           v
                 viewer package                                Generator
          transport + 3D renderer + controls            generation, editing, export
                         |
                         v
             SpinXD hub site, custom element,
             host sites such as SpinShare-style libraries
```

- External embedders start at the viewer package and pass raw chart data plus audio.
- The viewer parses raw chart data through the chart package, then hands only the Timeline to playback and rendering.
- Generator's Rust side emits JSON-serialisable Timeline data and uses the chart package to validate and write `.srtb` files. It can also hand a Timeline it already holds to the viewer without encoding it first.
- Nothing flows from Generator into this repository.

## Timeline contract

The Timeline is the single write-capable contract between Generator, the chart package, playback and rendering. [timeline.md](timeline.md) defines the v1 fields, versioning rules and time base. It is JSON-serialisable so Generator's Rust side can produce it, and validators run at package and viewer boundaries.

It covers:

- A format version, so hosts, generators and stored timelines can be checked against what the reader, writer and viewer understand.
- Track metadata such as title, artist, charter and display fields, plus asset references for the shared audio clip and album art. Media bytes are never embedded in the Timeline.
- Shared timing at chart level: audio offset, BPM markers with marker type, time signatures, cue points and lyrics.
- Ordered difficulty slots (5 or 6 in standard charts), each with its difficulty type, active flag, display label, rating, per-difficulty clip data and notes. Standard labels cover Easy, Normal, Hard, Expert, XD and RemiXD. Active unknown or custom kinds still get a fallback label when their notes can be read.
- Per-difficulty clip data: clip index, start and end bars, transition modes, transition values and offsets.
- Note events for every default note type: matched notes, tap notes, holds and hold points, spins, scratches, beat notes and beat releases. The data includes pairing and durations, hold curve types, release and liftoff markers, explicit spin or scratch ends, colour and visibility, column, and same-time ordering.
- Optional JSON-only `extensions` bags for best-effort legacy or unknown field preservation.

### Time base and offset

Timeline playback time is audio-clip seconds. `timeBase` explicitly records the unit, origin and `audioOffsetSeconds`; BPM markers and cue points already use that base, and the first BPM marker is beat 0.

The first BPM marker's `clipTime` becomes the audio offset and marker time. Source notes use chart-timeline seconds, so the reader normalises them with `audio time = offset + source note time`. The writer subtracts the offset before converting notes back to 100,000-tick integers. The transport, renderer and host-driven time therefore never need to know about the source offset; the conversion exists only at the chart package boundary.

### Write-only fields and rendering

The Timeline carries fields that only the writer needs, such as asset references, marker types and clip transitions. The renderer ignores those and derives its own playback structures from the same Timeline. Hosts, Generator and the viewer all speak one contract.

The Timeline is self-contained per difficulty for playback: shared chart timing is read once, each difficulty carries its clip data and notes, and inactive slots can hold stale notes and are preserved solely for round trips. The viewer exposes only active difficulty slots; switching difficulty does not reparse the source file, it selects another active difficulty entry and resets derived visual state at the current time.

The renderer must never branch on raw SRTB fields. If a chart cannot be represented cleanly in the Timeline, the right fix is usually in the contract or chart package, not in the renderer or the public API.

## Playback and timing

- **Audio clock first.** During playback, the audio clock is the source of truth. `PlaybackClock` maps audio-context seconds to transport time using anchors and rate; animation frames may interpolate between authoritative samples but never accumulate their own time.
- **Transport separate from renderer.** One `Transport` interface exposes paused/playing/ended state, time, playback rate, volume, mute, play, pause, seek, restart, events and destroy. Rendering receives a time and derives all note positions from it, so scrubbing and pausing are deterministic.
- **Two modes.** In normal embeds `WebAudioTransport` owns decoded audio and playback using `AudioContext.currentTime`, `AudioBufferSourceNode` and a gain node. In host-driven mode `HostTransport` renders at time pushed by the host (`setTime`/`setDuration`), which lets an editor drive the preview alongside its own playback engine. `decodeAudioInput` accepts `ArrayBuffer`, typed views, `Blob`/`File`, URLs and strings.
- **Loudness normalisation.** After decoding, the viewer measures integrated loudness to ITU-R BS.1770-5 (K-weighting, 400 ms blocks with 100 ms hops, -70 LUFS absolute gate and -10 LU relative gate) for mono or stereo at the audio sample rate, plus true peak with 4x oversampling. Gain targets -16 LUFS (AES TD1008 music streaming convention); positive gain is capped by headroom to a -1 dBTP true-peak ceiling while attenuation is uncapped. Silence, short or invalid audio, unsupported layouts and analysis failures fall back to unity. The worker client copies channel buffers before transferring them so the decoded `AudioBuffer` stays intact, cancels on destroy or reload, and falls back to yielding main-thread analysis if workers are unavailable or blocked. Analysis starts after decode, runs alongside scene preparation and completes before `ready`. `WebAudioTransport` multiplies the resultant gain with volume and mute while reported volume remains the slider value. The inline classic worker keeps the browser bundle single-file.
- **Seeking.** A seek updates the audio position and render time together. Seeking while paused stays paused; seeking while playing resumes from the new position. Dragging a scrubber gives the same result as setting the time directly.
- **Rate changes.** Playback speed adjusts transport timing and Web Audio `playbackRate`; pitch follows speed (no time-stretch) and chart data is unchanged.
- **Difficulty switching.** Switching keeps the current time, selects the new active difficulty entry and clears derived per-note visual state so no stale notes remain.
- **Autoplay rules.** Browsers block audio until a user gesture. Built-in controls naturally satisfy this; hosts calling `play()` programmatically must account for it. A suspended `AudioContext` is resumed before playback starts.
- **End state.** Reaching the end stops playback in a clear `ended` state with an `ended` event, and releases the active source; restart or seeking recovers from it.

## Rendering

- **Scene.** Three.js stays behind the internal `scene/` boundary exposed as `createSceneRenderer`. The base scene has a perspective camera, an eight-lane gently curved highway set inside a wider deck with side margins, clean-room rails and dividers, a layered curved wheel with beveled colour wedges, recessed tick channel, hub trim and an emissive mint rim, fogged background and beat-driven flow rows. The highway cross-section follows `highwayCurveY` (radius 6.8), is pitched upward 0.09 rad and shares the lane curve with notes. The side margins keep wide edge-lane notes inside the outer rails. The target is a readable default-game-style gameplay layer, not a pixel-matched recreation of effects or stages.
- **Basic notes (chunk 7).** The renderer uses the selected active difficulty (`setTimeline` picks the first active slot unless a slot is passed; `setDifficulty(slot)` switches without changing time). Match notes are beveled 3D discs sized to 85% of a lane width, tap notes are rounded 3D bars and beat notes are raised green rounded bars spanning the lane field. Columns map directly across the highway as `x = -column * (highwayWidth / 8)` so `0` is the centre, positive columns are left, `±2` are the main lanes and `±4` sit on the outer rails; colours map blue/red and never shift horizontal position. Each note sits centred on its column guide on `highwayCurveY` with local tangent tilt inside the pitched highway group. Notes enter at the far end of the lane and approach over a game-calibrated 1.5 seconds / 72 units at 48 units/s to a hit line at the wheel arc; BPM only dates notes and beat rows, so travel speed stays constant across tempos. Notes remain visible past the hit line until they pass behind the wheel, so they slide out of sight instead of popping at the hit line, while invisible notes are skipped.
- **Advanced notes (chunk 8).** A pure placement module pairs `holdStart`/`holdPoint`/`holdEnd` chains, `beat`/`beatRelease` holds and spin/scratch windows, samples hold curves (`default`/`cosine`, `curve-out`, `curve-in`, `linear`, `angular`) and clips trails and zones to the approach window, letting them continue past the hit line until hidden behind the wheel. Holds render as two-lane translucent trails centred on their sampled column path and keep the hold start colour across every segment and the release marker: plain ends fade out to transparent over their final stretch, while release ends stay solid and end in raised double forward chevrons. Spins and scratches render as full-width chevron zones: teal left spins, purple right spins and amber alternating scratch chevrons. Beat holds render as a green outline frame with slim side rails along the outer lane edges, raised bars at the start and plain end, and bright forward chevrons for release ends; the rail and chevron layer draws over spin, scratch and hold-trail layers while note bodies stay in front and lower layers slide behind the wheel.
- **Instancing and pooling.** Match rings, tap bars, beat bars, hold starts/release markers and plain beat-hold end bars each use a fixed-capacity `InstancedMesh` pool (512 instances) reused on every update, with matrices and instance colours refreshed in place and unused instances hidden by instance count. Hold trails, spin/scratch zones and beat-hold beams write into fixed-capacity dynamic geometry buffers reused each frame; hold trails also carry per-vertex alpha for their end fade.
- **Deterministic rendering.** Given the same Timeline, difficulty, viewport and time, the scene looks the same whether reached by playback or by a seek. The renderer updates scene state only from the supplied time and Timeline timing (`timeToBeat`) and renders on demand; there is no persistent animation loop inside the renderer or accumulated frame time. This makes scrubbing, screenshots and tests reliable.
- **Resize and DPR.** `createSceneRenderer` sizes the canvas with `ResizeObserver` and window resize events, clamps the device pixel ratio to 2 by default and updates camera aspect, portrait framing FOV, viewport and backing-store size together. Narrow stages widen the vertical FOV just enough to keep the wheel within the width, without changing lane or timing geometry. `resize(width, height, dpr)` remains available for explicit deterministic sizing.
- **Backdrop.** A lightweight original animated backdrop covers the whole background behind the highway: a full-frame seeded starfield with varied sizes and tinted stars, soft additive nebula/horizon glow layers and a subtle beat pulse derived from Timeline timing, all driven deterministically by the current time. Per-song stages, unlockable styles and advanced reactive scenes are outside the MVP.
- **Themes later.** Colours, material response, fog, exposure and lighting live in the internal `scene/palette.ts` constant, with a single `SCENE_BRAND_COLOR` token driving neutral accents while note, beat and zone colours stay semantic. A future theme or brand input can build on that rather than hard-coded branches, without touching timing or parsing. No public theming API is promised in the MVP.
- **Frame loop.** Only one animation loop runs while visible and playing. It pauses when the player is offscreen or the document is hidden.
- **No WebGL fallback in the MVP.** Browsers without WebGL receive a clear `SceneRendererError` instead of a broken canvas.

## Public API shape

### JavaScript API

```ts
import { createViewer } from "@telestolabs/spinxd-viewer";

const viewer = createViewer(document.querySelector("#preview")!, {
  chart: srtbData,       // Timeline, raw SRTB text/bytes/object, File/Blob or URL
  audio: audioData,      // File/Blob, ArrayBuffer/bytes or URL
  difficulty: "expert",  // optional active slot number or label; defaults to first active
  controls: true,        // built-in controls footer; false hides it
  playbackRate: 1,
  volume: 0.5, // default 50%
  muted: false,
  normalizeLoudness: true, // default; false plays the original level
});

await viewer.ready;
viewer.play();
viewer.pause();
viewer.restart();
viewer.seek(42.5);          // keeps playing if already playing
viewer.setTime(42.5);       // host-driven time; pauses and does not start playback
viewer.setPlaybackRate(0.75);
viewer.setVolume(0.8);
viewer.setMuted(true);
viewer.getDifficulties();   // active difficulty entries only
viewer.difficulty;          // current entry or null before ready
viewer.setDifficulty("hard"); // slot number or case-insensitive label, keeps time and state
viewer.on("ended", () => {});
viewer.destroy();
```

- `createViewer` is synchronous and returns a controller with a `ready: Promise<void>`. The promise resolves after the chart and audio are loaded, scene preparation and loudness analysis (when enabled) complete and (when enabled) controls are mounted; load failures reject it and emit `error`.
- Chart input accepts a parsed Timeline, raw SRTB JSON text/bytes/object, `File`/`Blob`, `URL` or URL string. Strings starting with `{` or `[` are parsed as inline chart text; other strings are fetched as URLs.
- Audio input accepts `ArrayBuffer`, typed-array views, `Blob`/`File`, `URL` or URL string and is decoded through Web Audio. Missing, malformed or undecodable inputs reject with clear errors and show the viewer error state.
- Options validate eagerly where structural (`chart`/`audio` required, positive playback rate, finite volume, boolean flags); difficulty resolution happens after the Timeline loads.
- `normalizeLoudness` is a boolean option defaulting to `true`. It normalises playback towards -16 LUFS and caps positive gain at -1 dBTP with 4x-oversampled true peak, leaving attenuation uncapped; there is no built-in UI toggle or runtime setter. Silence, short or invalid audio, unsupported layouts and analysis failures fall back to unity gain without rejecting `ready`.
- Methods called before `ready` resolve throw `Viewer is not ready yet`; methods called after `destroy` throw a destroyed error. Destroying stops animation frames and audio, releases GPU/audio resources, clears listeners and removes the viewer root.
- Events are `ready`, `timeupdate`, `play`, `pause`, `ended`, `seek`, `ratechange`, `volumechange`, `difficultychange` and `error`. `on` returns an unsubscribe function; `off` removes a listener.
- `difficulty` selection accepts an active slot number or a case-insensitive label. Inactive slots are never listed or accepted. Switching keeps the current time and play/pause state, swaps the scene difficulty without reloading and emits `difficultychange`.
- `controls: false` hides the controls footer for hosts using their own UI, leaving the scene stage full height. The track metadata card remains visible once ready because it is separate from the transport chrome. Host-driven time uses `setTime`, which pauses active playback, seeks and renders without starting internal playback.
- Importing the package is safe on a server: DOM, WebGL and Web Audio are only touched inside `createViewer`.

### Built-in controls

- Mounted in the viewer's Shadow DOM underneath the scene stage, enabled by default and hidden with `controls: false`, so the hit line and wheel are never covered by the footer. The Orbit shell uses the pinned brand tokens, Archivo and Geist Mono, with flat chrome surfaces and inlined font faces.
- Controls cover Play/Pause (Replay after ending), Restart, timeline scrubber with current and total time, playback speed, volume, mute and a difficulty selector. The selector is shown whenever an active difficulty exists and is disabled when the chart has only one. Positive difficulty ratings appear in the trigger as `Expert (27)` and as a right-aligned number beside each dropdown option; unrated difficulties show only their label.
- Play/Pause/Replay is a fixed-width pill with a fixed label slot so changing state never shifts the footer. Speed and difficulty are custom listbox buttons with arrow, Home, End, Enter, Space, Escape and Tab handling instead of native selects. Desktop volume uses a hover/focus vertical popover with a percentage readout; tablet and phone layouts show an inline horizontal volume slider.
- Layout is driven by container queries on the viewer root: a single row from 740px, two rows from 560px, three phone rows below 560px, an icon-only Play pill below 350px and a stacked fallback below 280px. Difficulty is capped at 104px and controls are ordered as transport, timeline, volume, speed and difficulty.
- Keyboard shortcuts: Space toggles play/pause; Left/Right arrows seek by 5 seconds when focus is not inside a control; listbox navigation is scoped to the open menu.
- Interaction targets are at least 44px, focus-visible rings use the brand focus treatment and `prefers-reduced-motion` disables transitions, popover motion and the loading fan spin.
- Loading and error remain full-stage overlays with `role="status"` and `role="alert"`; the error card is compact and scroll-safe in short hosts. The persistent stage status chip and Ended bubble are removed; ended state is shown by the Replay control.
- The track metadata card is rendered from Timeline metadata once ready: title, artist with featured artists when present, `Mapped by` plus charter when present, and audio duration. It stays visible for both `controls: true` and `controls: false`, and in paused, playing and ended states. Below 560px it spans the stage width with title and artist left and duration and mapper right-aligned; from 560px it is a compact top-left card. It is hidden only while loading or when the viewer has no ready metadata.
- Portrait stages use aspect-aware camera framing so the highway and outer lanes remain readable without changing note timing or lane geometry.

### Custom element

```html
<script type="module" src="/path/to/element.js"></script>

<spinxd-viewer
  chart-src="/songs/song.srtb"
  audio-src="/songs/song.ogg"
  difficulty="expert"
  normalize-loudness="true"
></spinxd-viewer>
```

- Importing the `@telestolabs/spinxd-viewer/element` entry registers `<spinxd-viewer>`. `registerViewerElement(tagName?)` returns the registered constructor and derives a separate class for alternate tag names, since the browser only allows one registration per constructor.
- Observed attributes are `chart-src`, `audio-src`, `difficulty` and `normalize-loudness`. URL attributes cover URL or inline chart inputs; a numeric difficulty attribute is treated as a slot number and other values as labels. Set the `chart` and `audio` properties for `File`, `Blob`, bytes, URL or Timeline input, and the `difficulty` property for a slot number or label string. `normalize-loudness` defaults to enabled and treats `false`, `0`, `off` and `no` as disabled; the `normalizeLoudness` boolean property mirrors it and rejects non-boolean values.
- Changing `chart` or `audio` tears down the current controller and mounts a fresh one through `createViewer`; changing `difficulty` before ready remounts with the new option and after ready calls `setDifficulty`. Changing `normalizeLoudness` or `normalize-loudness` also remounts because there is no runtime setter. Removing the element from the DOM destroys its controller. The element has no renderer or timing code of its own.
- Each viewer event is re-dispatched on the element as a non-bubbling `CustomEvent` with the viewer event payload as `detail`: `ready`, `timeupdate`, `play`, `pause`, `ended`, `seek`, `ratechange`, `volumechange`, `difficultychange` and `error`.
- The element host defaults to `display: block`, full width/height and a `240px` minimum height through its shadow stylesheet; hosts can size it with normal CSS. Built-in controls include play and pause, restart, a timeline scrubber with current and total time, playback speed, volume and mute, a difficulty selector listing every active difficulty in the chart and disabled when there is only one, and the always-visible track metadata card once ready.
- `examples/plain.html` and `examples/javascript.html` are zero-build embed examples using the built browser bundle and the original demo assets; run `npm install`, `npm run build` and serve the repository root. Full usage guidance lives in [embedding.md](embedding.md).

### Packaging and release

- Public packages are `@telestolabs/spinxd-chart` and `@telestolabs/spinxd-viewer` at matching versions (0.1.0 for the first release), published under the free `@telestolabs` npm organisation with public access.
- Each package keeps `dist/` plus declarations in its tarball; the viewer also ships the self-contained browser ESM bundle at `dist/browser/spinxd-viewer.js` with its source map. Brand tokens, fonts and spin shapes are inlined at build time, the loudness analysis worker is inlined as a classic worker, `@telestolabs/brand` stays a build dependency pinned to its release tag, and the viewer package carries the OFL font notices for the inlined files.
- `npm run test:pack` packs both packages and tests them in fresh plain HTML/JavaScript and Vite projects, including SSR-safe root and element imports, declarations, both browser examples and a Vite build, and checks the browser bundle stays single-file with its inline worker.
- Pushing a `v*` tag triggers `.github/workflows/release.yml`, which verifies the tag matches both package versions, runs the full checks, creates both npm tarballs plus `spinxd-viewer-<version>.js` and `SHA256SUMS`, and opens a draft GitHub release for review. Publishing that GitHub release triggers `.github/workflows/publish.yml`, which publishes both packages through npm Trusted Publishing (OIDC, no stored token) in chart-then-viewer order and supports manual dispatch; already-published versions are skipped. Release titles, notes, artifact rules and npm publishing rules are in [release.md](release.md).

### Iframe page

- A route on the SpinXD hub site in the `telestolabs.com` website repository, not a separate package.
- Reads chart and audio URLs from its query string and mounts the same viewer with built-in controls.
- Useful for hosts that cannot add JavaScript, but not required for the SpinShare-style integration path.

## Inputs, content and loading

- Raw chart input can be text, bytes, a `File` or `Blob`, or an already-parsed object. The reader accepts format 0 float notes, legacy files without a format field and format 2 `binaryNotes`. A Timeline can be passed directly by trusted hosts.
- Writing `.srtb` is a chart package operation separate from the viewer: it takes a Timeline and emits modern-schema format 2.
- Audio is always explicit and separate from the chart. The `.srtb` references a clip by name; the host supplies the actual audio.
- URL loading uses ordinary browser fetches and therefore follows CORS. Passing a `File` or `Blob` lets a host fetch data itself and avoids cross-origin surprises.
- Zip or game-backup loading is a convenience layer for later. It should feed the same chart and audio inputs rather than creating a second loading path inside the viewer.
- Public repository fixtures and demo assets are synthetic, original or permissively licensed only. Downloaded SpinShare charts are used locally for compatibility checks and are not committed.
- The public demo uses original or CC0 audio, chart and art with recorded provenance. Game soundtracks, official chart data, game art and third-party community charts are not redistributed without explicit permission.

## Runtime and consumer targets

- **Primary:** Node 24 LTS and npm for development, current evergreen browsers for the viewer, and a runtime-neutral chart package.
- **Server-side rendering:** importing the package on a server must not touch the DOM. Frameworks call `createViewer` or register the element only in the browser.
- **Other package managers:** packages are ordinary npm-registry ESM packages with declared dependencies and no install scripts. pnpm, Yarn and Bun consumers should work without special builds; smoke tests are added later when needed.
- **Other runtimes:** the chart package avoids Node built-ins and accepts plain strings or byte arrays, so Bun and Deno can run it without extra builds. The viewer needs a browser environment with DOM, WebGL and Web Audio.
- **Desktop shells:** Tauri and Electron provide a webview and use the normal browser build. Native mobile and React Native are outside this package's scope.

## Errors and robustness

- Untrusted chart and audio data are handled as data only. No chart field is evaluated as code or injected as HTML.
- Malformed charts fail with a clear error event or rejected load instead of leaving a blank canvas. Empty chart input reports that the chart data is empty, and unavailable WebGL reports that a WebGL-capable browser is required.
- Unknown note types or fields should not crash the player; the parser decides whether to skip, preserve or report them.
- Charts are validated for structure only. The viewer does not warn about awkward patterns, density or charting standards.
- Playback pauses when the document becomes hidden or the viewer leaves the viewport, without auto-resuming. Destroying, disconnecting the custom element or reloading a source cancels animation loops, closes Web Audio transports and contexts, disconnects observers and disposes renderer geometry, materials and WebGL contexts.
- Dense charts stay deterministic across full-chart scrubbing, and narrow mobile viewports resize the canvas without breaking playback or overflowing controls.

## Testing

- **Chart package:** unit tests for wrapper parsing, timing conversion, BPM and signature changes, note parsing, pairing, format 0 and format 2 reading, difficulty slot and active-flag preservation, writing format 2, and round trips. Fixture and tarball tests confirm the `.srtb` output and package exports. Committed fixtures are synthetic, original or permissively licensed; local SpinShare downloads are used privately for extra compatibility validation.
- **Renderer, playback and loudness:** deterministic snapshots at fixed times and difficulties, plus unit tests for transport state, seeking, time mapping and the volume/mute/normalisation gain product. Loudness tests cover BS.1770 calibrated tones at 44.1, 48 and 96 kHz, absolute and relative gating, silence, short clips and unsupported layouts, 4x-oversampled true peak, the -16 LUFS target and -1 dBTP cap, worker channel copying, cancellation, worker failures and yielding main-thread fallback.
- **Browser flows:** Playwright runs Chromium, Firefox and WebKit projects covering URL and file loading, seeking and scrubbing, difficulty switching mid-playback, speed, volume, loudness normalisation, blocked-worker fallback, cancellation on destroy and element reload, keyboard controls, custom element registration and properties, hidden/offscreen pause, malformed input and WebGL-unavailable errors, dense fixture scrubbing and narrow mobile resizing. Firefox runs headed under Xvfb on Linux so WebGL is available; Web Audio playback checks are capability-gated when a browser has no audio output device (Firefox in headless container runs skips them while rendering, loading and layout checks still run).
- **Scene harness:** unit tests cover pure layout, curved highway maths, lane placement, note lane/colour mapping, note approach positions, flow-row beat mapping and viewport/DPR maths; Playwright tests cover fixture loading, scrub readout, deterministic canvas screenshots when returning to the same time, no frame-time accumulation, resize/backing-size updates and Play/Pause audio playback driven by the generated click track.
- **Demo assets and local harness:** Playwright tests in this repository cover the development scene harness and the API/custom-element examples, while the SpinXD hub's browser tests live in the `telestolabs.com` website repository and cover the demo, local picker and drag-and-drop, URL loading, clear errors and responsive layout. Demo provenance lives in `examples/demo/README.md`.
- **Packaging:** `npm run test:pack` installs packed chart and viewer tarballs into fresh plain and Vite projects, checks declarations and SSR-safe imports, loads both browser examples with Playwright and runs a Vite build; CI runs it alongside the browser suite.
- **Visual readability:** compare captured frames against reference captures of the default game look and adjust geometry, spacing and timing. Reference captures are not committed to the repository.
