# Decisions

This file records choices that shape SpinXD Viewer and keeps open questions visible. The architecture, scope and delivery plan follow from these decisions.

## Settled

| ID | Topic | Decision |
| --- | --- | --- |
| D1 | Product | A preview-only 3D chart viewer for the MVP: audio-synced playback, every active difficulty selectable mid-playback, transport controls and embedding. It is not a game clone, editor or customisation tool. |
| D2 | Platform | Web-native TypeScript in the browser, using Three.js for rendering and Web Audio for playback timing. Not a Unity WebGL build. |
| D3 | Repository boundary | This repository owns the viewer and the chart/timeline package, plus examples, shared demo assets, docs and browser test harnesses. The public SpinXD hub site lives in the separate `telestolabs.com` website repository. SpinXD Generator consumes these packages; nothing here imports or depends on Generator. |
| D4 | Public developer experience | One installable viewer package. The primary input is a raw `.srtb` file plus audio. Built-in controls are on by default. The internal chart/timeline package is transparent to embedders. |
| D5 | Public surfaces | A JavaScript API first, with a thin `<spinxd-viewer>` custom element over the same engine. The public SpinXD hub and demo come alongside in the separate website repository. An iframe embed page is a thin route on the hub site and comes later. |
| D6 | Visual target | The MVP is a readable, default-game-style gameplay view: accurate timing, lanes, colours, note types, holds, beat bars, spins and scratches. Glow, particles and materials are simple rather than pixel-matched. The backdrop is a simple original animated scene; stages, menus and unlockable styles are later. |
| D7 | Visual assets | Clean-room visuals and original assets only. No ripped game art, fonts, logos, audio or UI. The parser and renderer rely on public format knowledge, privately held chart files and visual reference captures, not game code or asset extraction. |
| D8 | Timeline boundary | Timeline is the single versioned, write-capable contract for reading, writing and rendering. It preserves all six difficulty slots with their active flag, labels, ratings, timing, notes, clip data and asset references. The viewer lists only active difficulties. Raw SRTB quirks stop at the parser and format. |
| D9 | Validation split | The parser is lenient and only reports structural or format problems. Charting quality checks, linting and playability opinions are out of scope. |
| D10 | Playback model | The audio clock is authoritative during playback. Transport is separate from rendering, and hosts can either let the viewer own playback or drive the current time themselves. |
| D11 | Licence | AGPL-3.0-or-later, matching SpinXD Generator. Package manifests, README, docs and the repository licence wording use this licence. |
| D12 | Tooling and package manager | Node 24 LTS and npm workspaces with a single `package-lock.json`, npm scripts and npm in CI. npm is the default package manager; pnpm and the `workspace:` protocol are not used for development. `tsc` emits ESM packages and declarations, Vite builds the site and release bundle, and Vitest, Playwright, ESLint, Prettier and GitHub Actions form the rest of the toolchain. TypeScript stays on the latest 6.0.x until `typescript-eslint` supports 7. Releases follow docs/release.md and tag-triggered draft releases. |
| D13 | Language and module format | Strict TypeScript and ESM-only packages with standard `exports` maps and generated type declarations. No CommonJS build for the MVP. |
| D14 | Package runtime boundaries | The chart package is pure TypeScript with zero runtime dependencies and no DOM, Node built-in, audio or rendering APIs. The viewer depends on the chart package and Three.js and runs in the browser, with Three.js kept behind an internal renderer boundary. Published code is safe to import server-side; DOM work starts only in the browser. |
| D15 | Controls UI implementation | No UI framework in the core. Built-in controls and the custom element use vanilla DOM, Shadow DOM and CSS custom properties. CSS variables are internal implementation, not a public theming API in the MVP. |
| D16 | MVP player controls | Play and pause, restart, a timeline scrubber with current and total time, playback speed, volume and mute, difficulty selector, keyboard shortcuts, touch-friendly targets, and loading, error and ended states. Built-in controls are on by default and disabled with `controls: false`. The API exposes the same capabilities plus host-driven time. Section looping, a waveform, fullscreen, camera modes and hitsounds are later. |
| D17 | Fixtures and demo content | Committed fixtures and public demo assets must be synthetic, original or permissively licensed. The public demo uses original or CC0 audio, chart and art, with provenance recorded. No game soundtrack, official chart data, game art, or third-party SpinShare charts and audio unless there is explicit permission to redistribute them. Charts downloaded through SpinShare may be used locally for compatibility testing only. |
| D18 | Runtime and consumer support tiers | Primary target: Node 24 LTS and npm for tooling, modern evergreen browsers for the viewer, and a runtime-neutral chart package. Published packages are standard npm-registry ESM packages. Consumer smoke tests for pnpm, Yarn and Bun, chart tests under Bun and Deno, and real Safari or mobile checks are added on demand after the MVP. Tauri and Electron work through their webview; native mobile is out of scope. |
| D19 | Delivery plan | The MVP is split into the chunks in [plan.md](plan.md), including early chart-core chunk 4b for the SRTB writer, with gates, a per-chunk definition of done and a post-MVP backlog. The plan is updated as chunks land, and new ideas go to the backlog by default. |
| D20 | SRTB writer and handoff | The writer lands in Phase 2 as chunk 4b, not post-MVP, because SpinXD Generator depends on it. The reader accepts format 0, legacy absent-format and format 2; the writer emits modern format 2 `binaryNotes` at 100,000 ticks per second. Round trips preserve notes, pairing, timing markers, metadata, difficulty slots, clip data and asset references; legacy unknown-field preservation is best effort. Generator consumes the chart package as a packed npm tarball or an early `0.x` npm release. |
| D21 | Timeline v1 contract | Timeline v1 is versioned JSON with an explicit audio-clip-seconds time base and offset, shared chart timing, ordered 5- or 6-slot difficulties, a flat ordered semantic note list with pairing and durations, strict runtime validators, timing helpers and optional write-only `extensions` bags for best-effort legacy fields. See [timeline.md](timeline.md). |
| D22 | Transport and clock | One `Transport` interface (`paused`, `playing`, `ended`) backs both Web Audio and host-driven playback. The Web Audio transport decodes audio inputs, uses `AudioBufferSourceNode`/`GainNode` with an injected `AudioContext` clock and sets `playbackRate` so pitch follows speed. Host-driven transport receives pushed time and duration. Frame time is used only for bounded interpolation, never accumulated. |
| D23 | Viewer API and controls | `createViewer(container, options)` is synchronous and returns a controller with a `ready` promise, playback/difficulty/volume/rate methods, `on`/`off` events and `destroy`. `seek` preserves play state; `setTime` is host-driven time that pauses without starting playback. Difficulty selection accepts an active slot or case-insensitive label, defaults to the first active slot and preserves time/state when switching. Built-in Shadow DOM controls are enabled by default, hidden with `controls: false`, styled without a UI framework, sit in a footer below the 3D stage so they never cover the hit line or wheel, and include play/pause, restart, scrubber with times, speed, volume, mute, a difficulty selector shown whenever a difficulty exists and disabled for single-difficulty charts, and Space/arrow keyboard shortcuts. Playback volume defaults to 0.50 (50%) unless the host overrides it. |
| D24 | SpinXD hub and demo | The public SpinXD hub is `https://spinxd.telestolabs.com`, owned by the separate `telestolabs.com` website repository and built with its Next.js/Tailwind app. It is the family page for the local-first Viewer demo and a later Generator landing section or link. The demo uses the original Nebula Runner content, local chart/audio picker and drag-and-drop, CORS URL loading and responsive layout. Demo assets are original CC0-1.0 works generated by `scripts/generate-demo-assets.mjs` and stored in `examples/demo`; the old `apps/site` app is removed. |
| D25 | Lane geometry | SRTB `column` maps directly across the highway as `x = -column * (highwayWidth / 8)`: `0` is centre, positive columns are left, negative columns are right, `±2` are the main lanes and `±4` sit on the outer rails. Colours never shift horizontal position. Notes and holds are centred on their column guide, and a hold keeps its start colour across all segments and its release marker. SRTBEditor's `(p + 4 * (colorIndex % 2)) mod 8` is a wheel-alignment lane, not horizontal placement. |
| D26 | Note scroll speed | Note travel speed is independent of BPM: standard SRTB stores note times in seconds and has no scroll-speed field; track speed is a player setting, with only the non-vanilla `SpeedHelper` mod adding speed triggers. The viewer uses the game default visible window calibrated from reference capture: notes approach over 1.5 seconds across 72 units (48 units/s), giving roughly the in-game spacing of notes over the highway. |
| D27 | Custom element | Importing `@telestolabs/spinxd-viewer/element` registers `<spinxd-viewer>`; `registerViewerElement(tagName?)` returns the registered constructor and derives a separate class for alternate tag names. Attributes `chart-src`, `audio-src` and `difficulty` cover URL inputs and label/slot selection; properties `chart`, `audio` and `difficulty` forward files, blobs, bytes, URLs, Timelines and difficulty overrides. Input changes remount the controller through the same `createViewer` API, disconnect destroys it, and changing difficulty after ready calls `setDifficulty`. Viewer events are re-dispatched on the element as non-bubbling `CustomEvent`s whose `detail` is the viewer event payload. The element has no renderer or timing code of its own. |
| D28 | Hardening and cross-browser pass | Playback pauses when the document becomes hidden or the viewer leaves the viewport, without auto-resuming. Destroy, element disconnect and source reload cancel animation loops, stop and close Web Audio transports, disconnect observers and dispose scene geometry, materials and WebGL contexts. Empty or malformed chart input reports a clear error and element inputs can recover on reload. Playwright covers Chromium, Firefox and WebKit; Firefox runs headed under Xvfb on Linux for WebGL, and Web Audio playback assertions are capability-gated where the browser has no audio output device. |
| D29 | Packaging and release | Public packages are published under the free `@telestolabs` npm organisation as `@telestolabs/spinxd-chart` and `@telestolabs/spinxd-viewer` at matching versions, with `publishConfig.access` set to `public`. The viewer builds a self-contained browser ESM bundle at `dist/browser/spinxd-viewer.js`, exported as `./browser`. Tags in the form `vX.Y.Z` or `vX.Y.Z-beta.N` trigger the draft-release workflow, which verifies tag and package versions, runs all checks, packs both tarballs, attaches the browser bundle and `SHA256SUMS`, and creates a draft GitHub release for review. Release notes and publishing follow `docs/release.md`; Changesets is not used. The first publish was manual in chart-then-viewer order; later releases publish automatically from `.github/workflows/publish.yml`, triggered when a GitHub release is published, through npm Trusted Publishing (OIDC) with no stored token, chart before viewer, and prereleases under the `next` tag. |
| D30 | Family identity | SpinXD Viewer and SpinXD Generator share the locked Orbit identity selected from Relay round 02: one orbit grammar with a Viewer icon that frames the full orbit inside a dark monitor with a green pulse dot, a Generator icon that drops the screen and turns the centre into a green generation spark, outlined badge lockups (product tile, SpinXD wordmark and colour-coded role bubble), an original spin-shape kit, Archivo and Geist Mono (both SIL OFL) and versioned tokens. Final assets, tokens, fonts and usage rules live in the public `telestolabs/brand` repository (`@telestolabs/brand`, first released as `v0.1.0`); the player UI and SpinXD hub site consume that pack instead of keeping local copies. |
| D31 | Player chrome and metadata | Built-in player chrome adopts the locked Orbit identity from the pinned `@telestolabs/brand` `v0.1.0` pack, consumed at build time and inlined into the viewer outputs with font licence notices. It uses custom accessible listboxes for speed and difficulty, a fixed-width Play/Pause/Replay pill, a desktop hover/focus vertical volume popover with inline tablet and phone volume, 44px targets, focus-visible rings, reduced-motion handling and container-query layouts. The stage status chip and ended bubble are removed. Timeline metadata (title, artist, featured artists, charter when available and duration) is always shown once ready, regardless of the controls setting or playback state, as a top-left card from 560px or a full-width strip below 560px. Portrait stages use aspect-aware camera framing. Public API and custom element contracts remain unchanged; fullscreen and auto-hiding chrome stay deferred. |
| D32 | Loudness normalisation | Playback normalises loudness by default with the `normalizeLoudness` option (default `true`) and the custom element's `normalize-loudness` attribute and `normalizeLoudness` property; there is no built-in UI toggle or runtime setter yet. Measurement follows ITU-R BS.1770-5 K-weighting with 400 ms blocks, 100 ms hops and -70 LUFS absolute and -10 LU relative gating for mono and stereo at arbitrary sample rates. Gain targets -16 LUFS (AES TD1008 music streaming convention) and caps positive gain at a -1 dBTP ceiling using 4x-oversampled true peak, leaving attenuation uncapped. Silence, unsupported layouts, invalid or short audio and analysis failures fall back to unity gain. Analysis starts after decode, runs concurrently with scene preparation and completes before `ready`; it uses an inline classic Web Worker with copied channel buffers transferred, cancels on destroy or reload, falls back to yielding main-thread analysis when workers are unavailable or blocked, and keeps the browser bundle single-file. Gain multiplies with volume and mute in `WebAudioTransport` while reported volume stays the slider value. |

## Notes on key decisions

### Repository boundary (D3)

SpinXD Viewer must stand on its own as a dependency that anyone can adopt. The chart package therefore lives with the viewer instead of in Generator. Embedders install the viewer package, which brings the chart package in as a dependency and exposes raw `.srtb` loading directly.

Generator imports the chart package for SRTB read, write and structural validation, emits JSON-serialisable Timelines from its Rust side, and imports the viewer package for previews later. Generator keeps generation, editing, packaging and install logic. It does not provide any parsing, timing or rendering code to this project.

This replaces the earlier Generator planning note that gave SRTB ownership to Generator. The format layer belongs to this repository; generation and editing belong to Generator.

### Public developer experience (D4, D5)

The intended basic integration is an import and two inputs:

- Importing `@telestolabs/spinxd-viewer/element` registers `<spinxd-viewer>`, which accepts chart and audio URLs and includes controls.
- The JavaScript API from `@telestolabs/spinxd-viewer` accepts chart and audio as files, blobs, buffers or URLs, and returns a controller for programmatic playback.
- The self-contained browser bundle at `dist/browser/spinxd-viewer.js` exposes the JavaScript API and registers the custom element without a bundler.

The chart package can still be installed separately by tools that want to parse, validate or write SRTB files, but it is not required to use the viewer.

### npm as the default (D12, D13)

npm is the package manager most contributors already have and ships with Node. Since it is only our development and publishing tool, pnpm's stricter dependency layout and `workspace:*` linking do not justify an extra tool. Local workspace packages use ordinary semver ranges that npm links while developing and publishes for consumers.

npm is less strict than pnpm about undeclared transitive dependencies. Installing packed tarballs into fresh plain and Vite projects with `npm run test:pack` before release catches missing files, exports and dependency declarations, and CI always installs from the lockfile. Consumers remain free to install the published packages with npm, pnpm, Yarn or Bun.

### Timeline as the shared read/write contract (D8, D20)

The Timeline is not only playback data. It is the single JSON-serialisable contract used by Generator when producing a chart, by the chart package when reading or writing SRTB, and by the viewer when rendering. The written specification lives in `docs/timeline.md`, is owned by this repository and is linked from Generator's plan.

It carries both render inputs and fields only the writer needs:

- Track metadata and asset references for the audio clip and album art.
- All six difficulty slots, each with its type, label, rating, active flag, timing, notes, clip data and asset references.
- Per-difficulty clip data such as clip index, start and end bars and transition settings.
- BPM markers, time signatures and cue points with their marker types preserved, not just a precomputed note list.
- Note pairing and curve data for holds and sliders, beat holds and releases, and spin or scratch windows, plus colours, visibility, columns and same-time ordering.

The renderer ignores write-only fields and derives its playback structures from the same Timeline. If something cannot be represented cleanly, the fix belongs in the contract or chart package, not in host-specific branches.

The planned time base is audio-clip seconds. BPM markers and cue points already use that base. The first BPM marker's `clipTime` is the audio offset, notes are normalised to audio time when read (`audio time = offset + source note time`), and the writer subtracts the offset before converting notes back to integer ticks.

### Difficulties (D8, D16)

The Timeline preserves all six difficulty slots and their active flags so the writer can round-trip charts. The viewer exposes only active slots. Inactive slots can contain stale notes and must never appear in the selector or render.

Active standard kinds get their usual labels and ratings, including RemiXD. Active unknown or custom kinds still appear with a fallback label instead of being dropped. The built-in selector lists only the active difficulties in the loaded chart and stays visible but disabled when there is only one. Positive ratings show in the trigger as `Expert (27)` and beside each dropdown option; zero ratings show only the label. Switching difficulty keeps the current playback position and swaps the active notes and timing. The MVP assumes the supplied audio covers the selected difficulties; charts whose difficulties use different audio clips are an edge case for later.

### SRTB writer and Generator handoff (D20)

The reader accepts format 0 float notes, legacy files without a format field and format 2 `binaryNotes`. The writer emits the modern schema using format 2 at 100,000 ticks per second. Semantic round trips for notes, pairing, timing markers, metadata, difficulty slots, clip data and asset references are the release gate. Preserving every legacy or unknown field from old charts is best effort, not a guarantee.

The writer is chunk 4b, directly after the reader, because Generator's chart-core chunks wait on our Timeline, reader and writer. Chunk numbers 3 and 4 stay stable so Generator's plan can keep linking to them. Generator consumes the chart package through a packed npm tarball or an early `0.x` npm release rather than a relative path, so chunk 4b includes a tarball smoke test.

### Timeline v1 contract (D21)

The Timeline is versioned with `version: 1`; optional additive fields stay within v1 and breaking changes bump the version. Playback time is audio-clip seconds and `timeBase` records the unit, origin and `audioOffsetSeconds`. The first BPM marker is beat 0 and uses that same audio time.

Timing is shared at the chart level, mirroring the single SRTB `ClipInfo_0`: one audio clip reference, audio offset, BPM markers, time signatures, cue points and lyrics. Each difficulty owns its slot, type, label, rating, active flag, clip data and notes. Charts keep 5 or 6 ordered slots rather than padding 5-slot charts with dummy entries. All slots, including inactive stale ones, round trip; the viewer exposes only active slots.

Notes are a flat ordered array of semantic kinds (`match`, `tap`, `beat`, `beatRelease`, `holdStart`, `holdPoint`, `holdEnd`, `spinRight`, `spinLeft`, `spinEnd`, `scratch`). It preserves same-time order, colours, visibility, columns, curve enums, explicit/implicit/default spin ends, release flags, pair IDs and durations. Raw SRTB `tp`/`s` codes stay at the chart package boundary. Validators enforce structural invariants and report path-based issues; timing helpers convert between time, beats, active tempo, signatures and bar durations.

Unknown or legacy fields can be stored in optional JSON-only `extensions` bags on Timeline objects. Renderers ignore them, validators still check known structure strictly, and writers use them for best-effort preservation. Multi-clip charts remain out of v1, matching the MVP's single shared audio clip assumption.

### Transport and clock (D22)

`Transport` exposes `paused`, `playing` and `ended` states, current audio-clip seconds, `playbackRate`, `volume`, `muted`, `play`, `pause`, `seek`, `restart`, `setPlaybackRate`, `setVolume`, `setMuted`, `subscribe` and `destroy`. Events cover state changes, seeks, rate/volume changes and end-of-track. Invalid numbers throw `RangeError`; destroyed audio transports stop sources and disconnect their gain node, and reject `play`/`restart`.

`PlaybackClock` maps monotonic audio-context seconds to transport time using anchors and playback rate, handling pause, seeking, rate changes and end-of-track without rendering. The Web Audio transport reads `AudioContext.currentTime` as the master clock, schedules one `AudioBufferSourceNode` through a gain node, and creates or stops sources on play, pause, seek and restart. `decodeAudioInput` accepts `ArrayBuffer`, typed array views, `Blob` (including `File`), URLs and strings; source media stays explicit and separate from the chart package. Playback speed sets `AudioBufferSourceNode.playbackRate`, so pitch follows speed; pitch-preserving time-stretch is out of the MVP.

Host-driven playback implements the same interface through `HostTransport`, adding `setTime` and `setDuration` so an editor can push its own transport time. Frame timestamps are only used for bounded interpolation between authoritative clock samples (never accumulated as transport time).

### Viewer API and controls (D23)

`createViewer(container, options)` creates its own Shadow DOM root inside the container and returns synchronously so hosts can attach listeners before async loading finishes. The `ready` promise resolves once chart and audio are loaded, the scene is initialized and controls are mounted; load failures show an error state, emit `error` and reject `ready`. The chart loader accepts a parsed Timeline, raw SRTB JSON text/bytes/objects, files/blobs, URLs and URL strings; audio is decoded through Web Audio. Events cover ready, time updates, play, pause, ended, seek, rate, volume, difficulty changes and errors.

Host-driven time uses `setTime`, which pauses active playback and updates the renderer without starting audio. The built-in controls live in the same Shadow DOM, default on, and expose every action through the public API so hosts can set `controls: false` and use their own UI. They sit in a footer row below the scene stage rather than overlaying the canvas, leaving the full viewer height to the canvas when hidden; a fuller player/embed chrome redesign is deferred to the iframe/embed work.

### SpinXD hub and demo (D3, D24)

The public SpinXD hub lives at `https://spinxd.telestolabs.com`. It is owned by the separate `telestolabs.com` website repository and uses that site's Next.js/Tailwind app and deployment pipeline instead of a standalone site in this repository. The hub is the SpinXD family page: the playable Viewer demo comes first, with a Generator landing section or clear link added when Generator has a public destination. If the hub later moves to a dedicated domain, that is a host and routing change in the website repository.

The Viewer demo is local-first. It loads the original Nebula Runner demo (Hard, Expert and RemiXD active difficulties), embeds the shared viewer, and lets users pick or drag-drop a local `.srtb` chart and audio or load CORS-enabled URLs. Files are read in the browser and never uploaded. The hub consumes the published viewer package and the pinned `@telestolabs/brand` pack rather than copying brand assets.

This repository owns the chart and viewer packages, examples, docs and browser test harness. The old `apps/site` app from chunk 11 has been removed: its shared demo assets live in `examples/demo` and its development and browser test pages in `tests/harness`. The marketing page, upload UI and site-only tests were removed; hub site code and its browser tests live with the hub in the website repository. Demo assets are original CC0-1.0 works generated deterministically by `scripts/generate-demo-assets.mjs`, with provenance recorded in `examples/demo/README.md`.

### Visual bar and content policy (D6, D7, D17)

The viewer exists to show the general shape and timing of a mapping, not to play or render the game. Timing, lanes, colours, note types and readability matter. Exact glow, particles, shaders and stage recreations do not. Chunk 9 is therefore a readable default-look pass, not an open-ended visual accuracy project.

The game's soundtrack is licensed to Super Spin Digital for use in the game and is not ours to redistribute. The [Editor Guide](https://www.spinrhythmgame.com/editor-guide) notes that sharing copyrighted music and cover art cannot be facilitated, a [Steam discussion](https://steamcommunity.com/app/1058830/discussions/0/1696095260991436207/) explains that matching content to music needs sync and master licences, and the [OST Vol. 1 on Bandcamp](https://superspindigital.bandcamp.com/album/spin-rhythm-xd-ost-vol-1) is marked all rights reserved. Community charts can also carry their authors' work, so downloaded SpinShare content stays out of the public repository and demo unless permission is clear.

[CC0](https://creativecommons.org/publicdomain/zero/1.0/deed.en) is the cleanest option for a public demo because it allows copying, modification, distribution and performance without asking permission. Generic "royalty-free" music is not enough if its terms restrict redistribution or streaming. Provenance for any bundled demo asset goes in the repository, and no demo content has to be chosen until the site chunk.

### Runtime support tiers (D18)

The primary setup is deliberately the default one: Node 24 LTS, npm and current evergreen browsers. The chart package avoids Node built-ins and accepts strings or byte arrays, so it stays usable in other runtimes without extra builds. The viewer is browser code and never renders in Node.

Support for additional package managers, runtimes and devices is expanded through small CI smoke jobs when there is demand, not by maintaining multiple lockfiles or special builds up front. Importing the viewer package on a server must not touch the DOM; registration and rendering start only in a browser.

### Licence (D11)

SpinXD Viewer is licensed under AGPL-3.0-or-later, matching SpinXD Generator. Both packages and the site declare `AGPL-3.0-or-later`. This settles the earlier provisional AGPL-3.0 question before the first public package release; future published versions remain available under the licence they shipped with.

### Family identity (D30)

SpinXD Viewer and SpinXD Generator are sibling products under one locked family identity, Orbit, selected in December 2026 after the one-line-two-modes exploration. The shared grammar is an orbit: a blue arc and square, a red arc and circle, and a green centre. Viewer frames the full orbit inside a dark monitor and keeps a green pulse dot; Generator drops the screen and turns the centre into a four-point generation spark. Lockups pair each product tile with the wordmark and a colour-coded role bubble (blue for Viewer, red for Generator). The spin kit (orbit, fan, turn, spark) supplies original shapes for chrome and sites without borrowing game sprites. Archivo and Geist Mono are the only brand typefaces, both SIL OFL. The assets, fonts and tokens live in the public `telestolabs/brand` repo, whose `spinxd/README.md`, `tokens.json` and `orbit.html` reference board are the source of truth; this repo consumes the pinned package and keeps no local brand copies. The palette intentionally shares blue, red and green with gameplay; roles stay separate, with chrome using flat fills and ink text while notes, beats and zones keep their own semantic colours.

### Player chrome and metadata (D31)

- The brand repository owns shared identity assets, tokens, fonts and usage rules; the player UI itself lives in `packages/viewer`. `@telestolabs/brand` is pinned to `github:telestolabs/brand#v0.1.0` as a build dependency, and the viewer inlines the tokens, font files and spin shapes it needs into its own outputs. The published viewer does not require a runtime GitHub dependency, and its package ships the OFL font notices.
- The player shell, footer and metadata use Orbit tokens and Archivo and Geist Mono. Chrome stays flat, with ink and cloud surfaces, Spin Blue for primary actions and the scrubber fill, and Line Green for the scrubber knob.
- Built-in controls sit in a footer below the stage so they never cover the hit line or wheel. The footer is arranged with container queries on the viewer root: a single desktop row from 740px, two rows from 560px, three phone rows below 560px, an icon-only Play pill below 350px and a stacked fallback below 280px. The Play/Pause/Replay pill has a fixed width with a centered label slot so changing state never shifts the bar. Speed and Difficulty use custom listbox buttons with full keyboard support rather than native selects; Difficulty stays capped at 104px. Volume is a mute button with a hover/focus vertical popover on desktop and an inline horizontal slider on tablet and phone. Interactive targets are at least 44px, focus rings use the brand focus treatment and `prefers-reduced-motion` disables transitions, the loading fan spin and other motion.
- The persistent stage status chip and the Ended bubble are removed. Loading and error remain full-stage overlays with `role="status"` and `role="alert"`; the error card stays compact and scroll-safe in short hosts. Ended state is carried by the Replay control.
- Track metadata comes from the Timeline and shows the title, artist with featured artists when present, charter as "Mapped by ..." when present and the audio duration. It appears as soon as the player is ready and stays visible regardless of `controls` or playback state. Below a 560px container it spans the stage width with title and artist on the left and duration and mapper right-aligned; above 560px it is a compact top-left card. It is hidden only while loading or in error before metadata exists.
- The viewer still fills the size its host gives it. Narrow portrait stages use aspect-aware camera framing so the track fills the available width while outer lanes and wheel edges stay readable; the hub demo can use a 4:5 phone mount. Fullscreen mode and auto-hiding chrome remain post-MVP work.

### Loudness normalisation (D32)

Loudness normalisation is on by default so previews of quiet and loud charts sit at a comfortable, consistent level. It follows ITU-R BS.1770-5 integrated loudness measurement: K-weighting at the audio sample rate, 400 ms blocks with 100 ms hops, -70 LUFS absolute gating and a -10 LU relative gate. Mono and stereo are supported; unsupported channel layouts return no measurement. Gain targets -16 LUFS, the AES TD1008 music streaming convention. Positive gain is capped by the headroom to a -1 dBTP ceiling measured with 4x true-peak oversampling, while attenuation is uncapped. Silence, short or invalid audio, unsupported layouts and analysis failures all fall back to unity gain.

The `normalizeLoudness` viewer option defaults to `true`; setting it to `false` skips analysis and plays the original level. The custom element mirrors it with the `normalize-loudness` attribute and `normalizeLoudness` boolean property. There is no built-in UI toggle and no runtime setter, so changing the option tears down and remounts the element's controller. Analysis starts after decode and runs concurrently with scene preparation before `ready` resolves. It runs in an inline classic Web Worker with copied channel buffers transferred so the decoded AudioBuffer stays usable. Destroy and source reload cancel the analysis. If workers are unavailable or blocked, analysis falls back to a yielding main-thread pass instead of blocking the page. The applied gain multiplies with volume and mute in `WebAudioTransport`; reported volume stays the slider value. The inline worker keeps the browser bundle single-file.

## Open questions

These do not block documentation or initial scaffolding, but should be settled before they become expensive to change.

- When to add the iframe embed route to the SpinXD hub site.
- Handling of multiple audio clips and clip transitions in the MVP parser and renderer.
- When Generator switches from its vendored 0.0.0 chart tarball to the published `@telestolabs/spinxd-chart` 0.1.0 package, and integrates the viewer preview.
- Whether and when zip or game-backup loading becomes a first-class input.
- Modchart support, such as Chroma and dynamic track speed, and whether it belongs in the viewer or a separate extension.
- How much of the backdrop reacts to audio while staying cheap to render.
- The exact demo track, chart and art, and when to choose them.
- Minimum browser versions and performance targets on lower-end devices.
- Which reference captures define the default look for chunk 9.
- When to add consumer and runtime smoke matrices for pnpm, Yarn, Bun, Deno, SSR frameworks and real Safari or mobile devices.
