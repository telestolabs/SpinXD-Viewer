# Delivery plan

This plan turns the [scope](scope.md) and [decisions](decisions.md) into small, shippable chunks. It covers the MVP only. Later ideas and deliberately deferred work are listed at the end so they stay out of the critical path.

## Stack at a glance

- **Language and modules:** strict TypeScript, ESM-only packages with standard `exports` and generated type declarations.
- **Tooling:** Node 24 LTS, npm workspaces, a single `package-lock.json`, Vite, Vitest, Playwright, ESLint, Prettier and GitHub Actions.
- **Viewer:** Three.js behind an internal renderer boundary, Web Audio API for playback, and vanilla DOM with Shadow DOM for the built-in controls and custom element.
- **Chart package:** pure TypeScript with zero runtime dependencies and no DOM, Node built-in or rendering APIs.
- **Site:** static Vite and TypeScript app with no backend and no UI framework. Hosting is decided in the site chunk.
- **Release:** ESM npm packages plus a browser-ready CDN bundle, with Changesets introduced when packaging starts.
- **Runtime targets:** current evergreen browsers for the viewer, Node 24 LTS and npm for tooling, and a runtime-neutral chart package. Wider package-manager and runtime smoke tests are added on demand.

## Status

Planning docs are complete. Chunk 1 is the next piece of work.

| # | Chunk | Status |
| --- | --- | --- |
| 1 | Workspace scaffold | Planned |
| 2 | SRTB notes and fixtures | Planned |
| 3 | Timeline v1 and validators | Planned |
| 4 | SRTB reader | Planned |
| 5 | Transport and clock | Planned |
| 6 | Scene and time mapping | Planned |
| 7 | Basic notes | Planned |
| 8 | Advanced notes | Planned |
| 9 | Default-look and readability pass | Planned |
| 10 | Public API and built-in controls | Planned |
| 11 | Standalone site and demo | Planned |
| 12 | Custom element | Planned |
| 13 | Hardening and cross-browser pass | Planned |
| 14 | Packaging and 0.1.0 release | Planned |

## Chunks

Chunks run in order by default. Once the Timeline draft exists after chunk 3, chunks 5 to 9 can overlap with the remaining chart work if parallel work is useful.

### Phase 1: Foundations

#### 1. Workspace scaffold

- **Outcome:** npm workspaces with `packages/chart`, `packages/viewer` and `apps/site`, strict shared TypeScript config, Vite, Vitest, a Playwright smoke test, ESLint and Prettier, and a GitHub Actions workflow.
- **Done when:** a clean checkout passes `npm install`, build, unit tests, browser smoke test and lint with the committed lockfile.
- **Depends on:** nothing.
- **Size:** S.

### Phase 2: Chart core

#### 2. SRTB notes and fixtures

- **Outcome:** `docs/srtb-format.md` describing the real SRTB wrapper, metadata, clip timing, difficulty entries, note types, timing conversion inputs and known quirks. A committed fixture set of synthetic or original files covering default note types, BPM and signature changes, multiple difficulties and a nonstandard or RemiXD-style entry. Local checks against privately held SpinShare downloads confirm the notes.
- **Done when:** the documented format answers everything the Timeline must represent, and all committed fixtures are synthetic, original or clearly licensed.
- **Depends on:** nothing for research; fixture layout can follow chunk 1.
- **Size:** M.

#### 3. Timeline v1 and validators

- **Outcome:** versioned Timeline types, runtime validation and timing helpers for bars, beats, BPM changes and signatures. The model stores every difficulty entry present, each with its own label, kind, rating, timing, notes and clip references.
- **Done when:** valid fixture timelines pass, malformed timelines return clear errors, and timing helper tests cover static and changing tempo.
- **Depends on:** chunk 2.
- **Size:** M.

#### 4. SRTB reader

- **Outcome:** conversion from raw `.srtb` text, bytes or objects into a Timeline. Lenient handling of missing or unusual fields, standard difficulty labels including RemiXD, fallback labels for unknown kinds, and all default note types.
- **Done when:** committed fixtures and private real charts convert with notes, timing and all difficulty entries intact, and unit tests pass.
- **Depends on:** chunk 3.
- **Size:** M/L.

The SRTB writer is not on the viewer's critical path. It is in the post-MVP backlog and should be pulled forward when Generator needs it.

### Phase 3: Viewer engine

#### 5. Transport and clock

- **Outcome:** a transport interface with a Web Audio implementation (decode, play, pause, seek, playback rate, volume, end) and a host-driven implementation. Audio time is the master clock, with frame time used only for interpolation.
- **Done when:** unit tests cover state changes, seeking, rate changes, end-of-track and time mapping without any rendering.
- **Depends on:** chunk 3 for duration and timing types; audio input types.
- **Size:** M.

#### 6. Scene and time mapping

- **Outcome:** Three.js canvas with camera, highway, wheel, resize and DPR handling, deterministic render-at-time behaviour, and a development harness with a scrub control loaded from a fixture Timeline.
- **Done when:** the harness opens on a fixture chart and scrubs smoothly at any time without accumulating frame time.
- **Depends on:** chunk 3; chunk 5 when audio playback is wired into the harness.
- **Size:** M.

#### 7. Basic notes

- **Outcome:** matched notes, tap notes and beat bars with lane and colour mapping, instancing and pooling, and time-based approach positions.
- **Done when:** a basic fixture chart renders the right notes at the right times and stays in sync with audio in the harness.
- **Depends on:** chunks 5 and 6.
- **Size:** M.

#### 8. Advanced notes

- **Outcome:** holds, hold points and lifts, spin zones, scratches, beat holds and beat releases, with readable trails and overlap handling.
- **Done when:** every default note type renders correctly and stays readable in dense sections of the advanced fixture.
- **Depends on:** chunk 7.
- **Size:** M/L.

#### 9. Default-look and readability pass

- **Outcome:** clean-room default-game-style palette, note shapes, wheel appearance and motion, simple materials and glow, plus a lightweight original animated backdrop. Side-by-side reference captures guide proportions and colours.
- **Done when:** the scene reads at a glance as the default gameplay layer, the agreed readability bar is met, and no proprietary assets or reference captures are committed. This chunk is time-boxed; further effects go to the backlog.
- **Depends on:** chunk 8.
- **Size:** M.

### Phase 4: Public product

#### 10. Public API and built-in controls

- **Outcome:** `createViewer` controller with load, play, pause, restart, seek, time setting, playback rate, volume and mute, difficulty listing and switching, events and error states. Built-in Shadow DOM controls cover play and pause, restart, a timeline scrubber with current and total time, speed, volume and mute, difficulty selection, keyboard shortcuts and touch targets. `controls: false` hides the overlay, and host-driven time is supported.
- **Done when:** a small page can drive a preview entirely through the API, a fixture with multiple difficulties including a nonstandard entry switches mid-playback without changing time, and built-in controls pass browser tests.
- **Depends on:** chunks 5, 6 and 8.
- **Size:** M.

#### 11. Standalone site and demo

- **Outcome:** static Vite and TypeScript site with local file selection or drag-and-drop, URL loading, a playable demo using original or CC0 assets with recorded provenance, responsive layout and deployment to a static host.
- **Done when:** chart, audio and art stay in the browser, the demo plays without uploads, and the deployed site matches the embedded viewer's behaviour.
- **Depends on:** chunk 10.
- **Size:** M.

#### 12. Custom element

- **Outcome:** element registration entry, `chart-src` and `audio-src` attributes, difficulty attribute, property forwarding for files, blobs and Timelines, events, and a programmatic registration helper. A zero-build plain HTML example lives in `examples/`.
- **Done when:** the plain HTML example loads from URLs and plays with built-in controls, and a host can pass `File` or `Blob` objects through element properties.
- **Depends on:** chunk 10.
- **Size:** S/M.

### Phase 5: Release

#### 13. Hardening and cross-browser pass

- **Outcome:** cleanup on destroy and reload, pause when hidden or offscreen, clear errors for malformed input, stress tests for dense charts, responsive mobile viewport handling, and browser runs on Chromium, Firefox and WebKit.
- **Done when:** every MVP acceptance criterion in [scope.md](scope.md) passes and no stale audio, animation loops or rendering resources remain after switching, reloading or destroying.
- **Depends on:** chunks 10, 11 and 12.
- **Size:** M.

#### 14. Packaging and 0.1.0 release

- **Outcome:** final package exports and types, npm package builds, a browser-ready ESM bundle for CDN use, tarball smoke tests in fresh plain and Vite projects, Changesets, API and embedding docs, and a release checklist.
- **Done when:** both packages install from tarballs into fresh projects, the plain HTML and JavaScript examples work from the built artifacts, and the 0.1.0 release is ready to tag and publish.
- **Depends on:** chunk 13.
- **Size:** S/M.

## Gates

- **Chart core proven:** chunks 2 to 4 are done. A real chart converts to a Timeline, all difficulty entries are preserved, and timing tests pass.
- **Playable engine:** chunks 5 to 9 are done. The development harness plays and scrubs real charts in sync with audio across every default note type.
- **Embeddable MVP:** chunks 10 to 12 are done. The standalone site, JavaScript API and plain HTML custom element all work from the same engine, including mid-playback difficulty switching and seeking.
- **Release:** chunks 13 and 14 are done. All MVP acceptance criteria pass and the packages install cleanly from tarballs.

## Definition of done for every chunk

- New behaviour has tests, and typecheck, lint, unit tests and build pass.
- The relevant harness, demo or example is updated and works.
- `docs/plan.md` reflects the chunk's status, and other docs are updated when a contract or decision changes.
- No game assets, unlicensed third-party charts, audio or art, personal information or secrets enter the repository.
- `main` stays buildable. Commit at chunk boundaries; do not push unless asked.

## Risks and mitigations

- **Unknown SRTB details:** chunk 2 runs before production parser work, uses local SpinShare charts for validation and keeps parsing lenient.
- **Visual scope creep:** chunk 9 is time-boxed to readability and the default look. No skins, stages or particle work in the MVP.
- **Audio sync and browser audio differences:** one clock abstraction, deterministic rendering from time, unit tests around state and rate, and a real-browser pass before release.
- **Performance on dense charts and mobile devices:** instancing, pooling, deterministic fixtures and a stress fixture in chunk 13. Exact low-end targets stay open until measured.
- **Demo asset licensing:** original or CC0 content only, with provenance recorded. No game soundtrack, official chart data or third-party SpinShare content in the public repository.
- **Scope creep:** the MVP acceptance criteria are the gate, and every new idea goes to the backlog unless it is required to preview and embed charts.
- **Licence and adoption:** review the licence before the first public package release and before accepting outside contributions.

## Post-MVP backlog

Not commitments and not ordered strictly, except that the writer is the first likely pull-forward.

- SRTB writer and round-trip tests, pulled forward when Generator needs export.
- iframe embed route on the standalone site.
- Zip and game-backup loading as a convenience input.
- Customisable highways, wheel, note styles, skins and unlockable themes.
- Modchart support such as Chroma and dynamic track speed.
- Player extras: A-B or section looping, waveform seek bar, fullscreen, camera modes and hitsounds.
- Hosted chart links, such as opening a chart from a community library URL.
- Framework wrappers if the custom element proves awkward for popular frameworks.
- Multiple audio clips and clip transitions.
- Richer backdrop reactions to the song.
- Support matrix expansion: package-manager consumer smoke tests for pnpm, Yarn and Bun, chart package tests under Bun and Deno, SSR framework smoke tests, and real Safari or mobile checks.
