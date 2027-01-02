# Delivery plan

This plan turns the [scope](scope.md) and [decisions](decisions.md) into small, shippable chunks. It covers the MVP only. Later ideas and deliberately deferred work are listed at the end so they stay out of the critical path.

## Stack at a glance

- **Language and modules:** strict TypeScript, ESM-only packages with standard `exports` and generated type declarations.
- **Tooling:** Node 24 LTS, npm workspaces, a single `package-lock.json`, `tsc` for package output, Vite for the browser test harness and release bundle, Vitest, Playwright, ESLint, Prettier and GitHub Actions. TypeScript stays on the latest 6.0.x until `typescript-eslint` supports 7.
- **Viewer:** Three.js behind an internal renderer boundary, Web Audio API for playback, and vanilla DOM with Shadow DOM for the built-in controls and custom element.
- **Chart package:** pure TypeScript with zero runtime dependencies and no DOM, Node built-in or rendering APIs. It reads SRTB format 0, legacy absent-format and format 2 files, and writes modern format 2 (`binaryNotes`).
- **Site:** the public SpinXD hub at `https://spinxd.telestolabs.com` lives in the separate `telestolabs.com` website repository and uses that app's Next.js/Tailwind stack. This repository keeps no standalone site app; shared demo assets live in `examples/demo` and the browser test harness in `tests/harness`.
- **Release:** ESM npm packages plus a self-contained browser-ready ESM bundle, with tag-triggered draft releases following docs/release.md.
- **Runtime targets:** current evergreen browsers for the viewer, Node 24 LTS and npm for tooling, and a runtime-neutral chart package. Wider package-manager and runtime smoke tests are added on demand.

## Status

Chunk 14 is done (scoped 0.1.0 packages, browser bundle, packed smoke tests, embedding docs and draft-release workflow). The tag and npm publish remain manual release steps. Chunk 15, the Orbit player UI redesign from issue #1, is done; fullscreen and auto-hiding chrome stay post-MVP. The standalone site from chunk 11 is retired: the public hub demo belongs to the separate `telestolabs.com` website repository, and this repository has moved shared demo assets to `examples/demo` and the browser test harness to `tests/harness` and removed `apps/site` (D3, D24).

Post-0.2.0 loudness normalisation (D32) is implemented and documented: BS.1770-5 measurement, -16 LUFS target with a -1 dBTP true-peak cap, inline worker analysis and playback gain applied by default (2027-01-02).

| # | Chunk | Status |
| --- | --- | --- |
| 1 | Workspace scaffold | Done (2026-12-20) |
| 2 | SRTB notes and fixtures | Done (2026-12-22) |
| 3 | Timeline v1 and validators | Done (2026-12-22) |
| 4 | SRTB reader | Done (2026-12-22) |
| 4b | SRTB writer and round-trip | Done (2026-12-22) |
| 5 | Transport and clock | Done (2026-12-23) |
| 6 | Scene and time mapping | Done (2026-12-23) |
| 7 | Basic notes | Done (2026-12-23) |
| 8 | Advanced notes | Done (2026-12-24) |
| 9 | Default-look and readability pass | Done (2026-12-25) |
| 10 | Public API and built-in controls | Done (2026-12-25) |
| 11 | Standalone site and demo | Done (2026-12-25, local-first); superseded by hub |
| 12 | Custom element | Done (2026-12-27) |
| 13 | Hardening and cross-browser pass | Done (2026-12-27) |
| 14 | Packaging and 0.1.0 release | Done (2026-12-27) |
| 15 | Player UI redesign (Orbit) | Done (2026-12-31) |

## Chunks

Chunks run in order by default. Chunks 1 to 4b form the chart core that SpinXD Generator depends on, so finish them before starting the viewer engine. Once the Timeline draft exists after chunk 3, chunks 5 to 9 can overlap with chunks 4 and 4b if parallel work is useful. Chunk numbers 3 and 4 stay stable because Generator's plan links to them.

### Phase 1: Foundations

#### 1. Workspace scaffold

- **Outcome:** npm workspaces with `packages/chart` and `packages/viewer`, strict shared TypeScript config, Vite, Vitest, a Playwright smoke test, ESLint and Prettier, and a GitHub Actions workflow.
- **Done when:** a clean checkout passes `npm install`, build, unit tests, browser smoke test and lint with the committed lockfile.
- **Depends on:** nothing.
- **Size:** S.

### Phase 2: Chart core

#### 2. SRTB notes and fixtures

- **Outcome:** `docs/srtb-format.md` describing the real SRTB wrapper, metadata, clip timing, difficulty slots, note types, timing conversion inputs and known quirks. It covers format 0 float notes, legacy files without the format field, format 2 `binaryNotes`, active and inactive difficulty slots, pairing rules, curves, visibility and same-time ordering. The published knowledge base in SpinXD-Generator is a useful cited input, verified against our own fixtures. A committed fixture set of synthetic or original files covers default note types, BPM and signature changes, multiple difficulties and a RemiXD-style entry. Local checks against privately held SpinShare downloads confirm the notes.
- **Done when:** the documented format answers everything the Timeline must represent, and all committed fixtures are synthetic, original or clearly licensed.
- **Depends on:** nothing for research; fixture layout can follow chunk 1.
- **Size:** M.

#### 3. Timeline v1 and validators

- **Outcome:** `docs/timeline.md` plus versioned Timeline types, runtime validators and timing helpers. Timeline is the single write-capable contract for reading, writing and rendering. It covers track metadata and asset references, difficulty slots with type, label, rating and active flag, clip data, BPM markers, time signatures, cue points, note pairing and curves, visibility, lanes, ordering, and an explicit time base and audio-offset mapping. It is JSON-serialisable so Generator's Rust side can emit it. The viewer exposes only active difficulties, while all slots are preserved for round trips.
- **Done when:** the contract covers both Generator's write inputs and the viewer's render needs, valid fixture timelines pass, malformed timelines return clear errors, and timing helper tests cover static and changing tempo.
- **Depends on:** chunk 2.
- **Size:** M/L.

#### 4. SRTB reader

- **Outcome:** conversion from raw `.srtb` text, bytes or objects into a Timeline. Supports format 0, legacy files without a format field and format 2 `binaryNotes`. Lenient handling of missing or unusual fields, all six difficulty slots including inactive ones, standard labels including RemiXD, fallback labels for unknown kinds, and all default note types.
- **Done when:** committed fixtures and private real charts convert with notes, pairing, timing markers, metadata, clip data and all difficulty slots intact, and unit tests pass.
- **Depends on:** chunk 3.
- **Size:** M/L.

#### 4b. SRTB writer and round-trip

- **Outcome:** writes a Timeline to a modern-schema `.srtb` using format 2 (`noteSerializationFormat: 2`, `binaryNotes`, 100,000 ticks per second). Unknown-field preservation for legacy charts is best effort. `docs/srtb-format.md` documents the write mapping, and the chart package can be handed to Generator as an `npm pack` tarball or an early `0.x` npm release once its name is fixed.
- **Done when:** fixture and permitted real charts round-trip notes, pairing, timing markers, time signatures, cue points, metadata, difficulty slots, clip data and asset references without semantic loss; the reader accepts the writer's output; private legacy charts parse without regressions; and the packed tarball installs in a fresh test project with parser, writer, validators and types available.
- **Depends on:** chunks 3 and 4.
- **Size:** M/L.

This chunk needs to land early because Generator's chart-core chunks 2 to 4 depend on the Timeline contract, the reader and the writer.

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
- **Done when:** a small page can drive a preview entirely through the API, a fixture with multiple active difficulties including a RemiXD-style entry switches mid-playback without changing time, inactive slots stay out of the selector, and built-in controls pass browser tests.
- **Depends on:** chunks 5, 6 and 8.
- **Size:** M.

#### 11. Standalone site and demo

- **Outcome:** static Vite and TypeScript site with local file selection or drag-and-drop, URL loading, a playable original demo with recorded provenance and responsive layout, plus a host-neutral relative-base static build. Public deployment is deferred until the site redesign and hosting target are ready; the build is ready for a self-hosted static host later.
- **Done when:** chart, audio and art stay in the browser, the demo plays without uploads, local file/drag-drop and URL loading work, the static build is host-neutral and browser tests cover the site flows.
- **Depends on:** chunk 10.
- **Size:** M.
- **Superseded:** the public hub now lives in the `telestolabs.com` website repository (D3, D24); this repository keeps demo assets in `examples/demo` and the browser test harness in `tests/harness`, and has removed `apps/site`.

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

- **Outcome:** final package exports and types, scoped npm package builds, a browser-ready ESM bundle for CDN use, tarball smoke tests in fresh plain and Vite projects, API and embedding docs, a release checklist and a tag-triggered draft release workflow.
- **Done when:** both packages install from tarballs into fresh projects, the plain HTML and JavaScript examples work from the built artifacts, and the 0.1.0 release is ready to tag and publish. Met 2026-12-27: `npm run test:pack` installs both tarballs in fresh plain and Vite projects and loads both browser examples; the tag-triggered draft release workflow is in place. Tagging and npm publishing are the manual release steps in `docs/release.md`.
- **Depends on:** chunk 13.
- **Size:** S/M.

### Phase 6: Post-release player UI

#### 15. Player UI redesign (Orbit)

- **Outcome:** the built-in player in `packages/viewer` uses the locked Orbit identity from pinned `@telestolabs/brand` `v0.1.0` assets inlined at build time with font licence notices. It includes custom accessible speed and difficulty listboxes, a fixed-width Play/Pause/Replay pill, a desktop vertical volume popover with inline tablet and phone volume, container-query layouts, a Timeline metadata card shown regardless of controls state, redesigned loading and error states without a status chip or ended bubble, and aspect-aware portrait camera framing. Public API, events and custom element behaviour remain intact.
- **Done when:** issue #1 acceptance criteria pass; the player states, custom controls, metadata card, touch/keyboard/reduced-motion behaviour and responsive layouts from 320px through desktop are covered in Chromium, Firefox and WebKit; tarball smoke tests pass with inlined brand assets; and docs reflect the new chrome. Met 2026-12-31: Orbit chrome, custom listboxes, metadata card, portrait framing, brand asset bundling, browser tests and packed smoke tests are in place. Fullscreen and auto-hiding chrome remain deferred.
- **Depends on:** chunk 14.
- **Size:** M/L.

## Gates

- **Chart core proven:** chunks 2 to 4b are done. `docs/timeline.md` and `docs/srtb-format.md` are written, real charts convert to a Timeline, all difficulty slots are preserved, format 2 files write and round-trip without semantic loss, the writer's output reads back, timing tests pass, and the packed chart package installs in a fresh project. Generator can consume the package from here.
- **Playable engine:** chunks 5 to 9 are done. The development harness plays and scrubs real charts in sync with audio across every default note type.
- **Embeddable MVP:** chunks 10 to 12 are done. The hub demo, JavaScript API and plain HTML custom element all work from the same engine, including mid-playback difficulty switching and seeking.
- **Release:** chunks 13 and 14 are done. All MVP acceptance criteria pass, the packages install cleanly from tarballs, and the 0.1.0 release is ready to tag and publish.

## Definition of done for every chunk

- New behaviour has tests, and typecheck, lint, unit tests and build pass.
- The relevant harness, demo or example is updated and works.
- `docs/plan.md` reflects the chunk's status, and other docs are updated when a contract or decision changes.
- No game assets, unlicensed third-party charts, audio or art, personal information or secrets enter the repository.
- `main` stays buildable. Commit at chunk boundaries; do not push unless asked.

## Risks and mitigations

- **Unknown SRTB details:** chunk 2 runs before production parser work, uses the published Generator knowledge base as a cited input, validates against local SpinShare charts and keeps parsing lenient.
- **Cross-repo contract drift:** Timeline is both a read and a write contract, so `docs/timeline.md` defines it before parser or writer work. JSON-serialisable types, runtime validators and fixture round trips catch mismatches between Rust output and TypeScript. Generator's plan links to the viewer-owned contract and chunk numbers 3, 4 and 4b.
- **Dependency timing with Generator:** Generator's chart-core chunks wait on viewer chunks 3, 4 and 4b. Finish chunks 1 to 4b before the viewer engine, keep Generator's audio chunks unblocked, and hand over a packed chart package as soon as chunk 4b passes.
- **Early package handoff:** Generator needs the chart package before the viewer 0.1.0 release. Chunk 4b includes an `npm pack` tarball smoke test, and an early `0.x` package can be published once the package name is fixed instead of relying on relative paths.
- **Visual scope creep:** chunk 9 is time-boxed to readability and the default look. No skins, stages or particle work in the MVP.
- **Audio sync and browser audio differences:** one clock abstraction, deterministic rendering from time, unit tests around state and rate, and a real-browser pass before release.
- **Performance on dense charts and mobile devices:** instancing, pooling, deterministic fixtures and a stress fixture in chunk 13. Exact low-end targets stay open until measured.
- **Demo asset licensing:** original or CC0 content only, with provenance recorded. No game soundtrack, official chart data or third-party SpinShare content in the public repository.
- **Scope creep:** the MVP acceptance criteria are the gate, and every new idea goes to the backlog unless it is required to preview and embed charts.
- **Licence and adoption:** review the licence before the first public package release and before accepting outside contributions.

## Post-MVP backlog

Not commitments and not ordered strictly.

- Full preservation of legacy or unknown SRTB fields in the writer, beyond the semantic round trip in chunk 4b.
- iframe embed route on the SpinXD hub site.
- Zip and game-backup loading as a convenience input.
- Customisable highways, wheel, note styles, skins and unlockable themes.
- Modchart support such as Chroma and dynamic track speed.
- Player extras: A-B or section looping, waveform seek bar, fullscreen, auto-hiding player chrome, camera modes and hitsounds.
- Hosted chart links, such as opening a chart from a community library URL.
- Framework wrappers if the custom element proves awkward for popular frameworks.
- Multiple audio clips and clip transitions.
- Richer backdrop reactions to the song.
- Support matrix expansion: package-manager consumer smoke tests for pnpm, Yarn and Bun, chart package tests under Bun and Deno, SSR framework smoke tests, and real Safari or mobile checks.
