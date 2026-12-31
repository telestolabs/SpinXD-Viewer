# Agent guide

SpinXD Viewer is an open-source, embeddable 3D previewer for Spin Rhythm XD charts that runs in the browser: users load a chart and its audio, switch between any active difficulty and preview it with normal player controls. It is preview-only, not a game clone or editor. This repo owns the shared chart/timeline package (`packages/chart`, `@telestolabs/spinxd-chart`) and the viewer package (`packages/viewer`, `@telestolabs/spinxd-viewer`), plus examples, docs and browser test harnesses. The public SpinXD hub at `spinxd.telestolabs.com` lives in the separate `telestolabs.com` website repository; the legacy `apps/site` app in this repo is being retired. SpinXD Generator is a separate repository that consumes the chart and viewer packages. Licence AGPL-3.0-or-later; repo telestolabs/SpinXD-Viewer.

## Read first

- docs/plan.md - locked stack, chunked delivery plan, status, gates and backlog
- docs/decisions.md - agreed decisions and open questions
- docs/architecture.md - package boundaries, Timeline contract, playback and API shape
- docs/scope.md - MVP boundary, acceptance criteria and non-goals
- docs/release.md - versioning, release notes, artifacts and npm publishing rules

## Rules

- Plan changes, new files, dependencies and file names go to the user first.
- Keep MVP scope tight: preview-only. Customisation, skins, modcharts, zip loading, iframe embeds and extra player features stay in the backlog unless the user promotes them.
- No guessing: cite file:line, URL or command output, else mark UNVERIFIED with the artifact that would settle it.
- `packages/chart` stays pure TypeScript with zero runtime dependencies and no DOM, Node built-in, audio or rendering APIs. `packages/viewer` consumes it; nothing here imports SpinXD Generator.
- Timeline is the single write-capable contract. Raw SRTB quirks stay in `packages/chart`, and the renderer never branches on raw SRTB fields. The reader accepts format 0, legacy and format 2; the writer emits format 2.
- The viewer exposes only active difficulty slots. Inactive slots can hold stale notes and are kept for round trips only.
- Public repo and fixtures: only synthetic, original or permissively licensed test and demo content. No game assets, official chart data, game soundtrack or third-party SpinShare charts, audio or art. Downloaded charts are untrusted data and stay local for testing only.
- Do not touch the game install except read-only.
- Keep public files free of personal information, secrets and local machine paths.
- Brand assets live in `telestolabs/brand`; consume the pinned `@telestolabs/brand` package rather than copying or hand-maintaining brand files here.
- Code comments: lowercase, no punctuation, max 10 words, only where needed.
- Never commit or push unless the user asks.
- Before finishing a chunk: run build, typecheck, lint, format check, unit tests and relevant browser tests; update docs/plan.md status and other docs when contracts or decisions change.
- Before tagging or publishing a release: follow docs/release.md, including the tag/version agreement, release notes format, draft review and npm publish order.
