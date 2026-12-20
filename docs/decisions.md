# Decisions

This file records choices that shape SpinXD Viewer and keeps open questions visible. The architecture and scope docs follow from these decisions.

## Settled

| ID | Topic | Decision |
| --- | --- | --- |
| D1 | Product | A preview-only 3D chart viewer: audio-synced playback, difficulty switching, seeking, playback speed and embedding. It is not a game clone or an editor. |
| D2 | Platform | Web-native TypeScript in the browser, using Three.js for rendering and Web Audio for playback timing. Not a Unity WebGL build. |
| D3 | Repository boundary | This repository owns the viewer, the chart/timeline package and the standalone site. SpinXD Generator consumes these packages; nothing here imports or depends on Generator. |
| D4 | Public developer experience | One installable viewer package. The primary input is a raw `.srtb` file plus audio. Built-in controls are on by default. The internal chart/timeline package is transparent to embedders. |
| D5 | Public surfaces | A JavaScript API first, with a thin `<spinxd-viewer>` custom element over the same engine. The standalone site and demo come alongside. An iframe embed page is a thin route on the site and comes later. |
| D6 | Visual target | Match the default game's gameplay layer as closely as is practical: perspective highway, wheel, note shapes, colours, holds, spins, scratches and beat bars. The backdrop is a simple original animated scene. Skins and unlockable styles are later. |
| D7 | Assets and fidelity | Clean-room visuals and original assets only. No ripped game art, fonts, logos, audio or UI. The parser and renderer rely on public format knowledge, real chart files and visual reference captures, not game code or asset extraction. |
| D8 | Timeline boundary | The renderer consumes only a normalised, versioned timeline model. Raw SRTB quirks stop at the parser. Tools that hold an unsaved timeline can pass it directly. |
| D9 | Validation split | The parser is lenient and only reports structural or format problems. Charting quality checks, linting and playability opinions are out of scope. |
| D10 | Playback model | The audio clock is authoritative during playback. Transport is separate from rendering, and hosts can either let the viewer own playback or drive the current time themselves. |
| D11 | Licence | AGPL-3.0 for now, matching SpinXD Generator. Revisit before the first public package release and before accepting outside contributions. |

## Notes on key decisions

### Repository boundary (D3)

SpinXD Viewer must stand on its own as a dependency that anyone can adopt. The chart package therefore lives with the viewer instead of in Generator. Embedders install the viewer package, which brings the chart package in as a dependency and exposes raw `.srtb` loading directly.

Generator imports the chart package for SRTB read, write and structural validation, and imports the viewer package for previews. Generator keeps generation, editing, packaging and install logic. It does not provide any parsing, timing or rendering code to this project.

This replaces the earlier Generator planning note that gave SRTB ownership to Generator. The format layer belongs to this repository; generation and editing belong to Generator.

### Public developer experience (D4, D5)

The intended basic integration is an import and two inputs:

- Importing the element entry registers `<spinxd-viewer>`, which accepts chart and audio URLs and includes controls.
- The JavaScript API accepts chart and audio as files, blobs, buffers or URLs, and returns a controller for programmatic playback.

The chart package can still be installed separately by tools that want to parse, validate or write SRTB files, but it is not required to use the viewer.

### Licence (D11)

Keeping AGPL-3.0 now is low risk: nothing is published and the project can be relicensed while the copyright holders are the only contributors. Two constraints apply if the project later moves to a permissive licence for the embeddable packages:

- Outside contributions would need a contributor agreement or permission from every contributor to relicense their work.
- Versions already published stay under the licence they were published with. Only future versions can change.

Because the goal is adoption by third-party sites, this decision should be reviewed before the first public package release.

## Open questions

These do not block documentation or initial scaffolding, but should be settled before they become expensive to change.

- Final package names, npm scope, custom element tag and site domain.
- The full Timeline schema, versioning rules and how unknown or unsupported fields are represented.
- Exact public API names, options, controller methods and events.
- How much of older or unusual SRTB data the MVP parser and renderer support, including multiple audio clips and clip transitions.
- Whether and when zip or game-backup loading becomes a first-class input.
- Modchart support, such as Chroma and dynamic track speed, and whether it belongs in the viewer or a separate extension.
- Default difficulty selection and the exact built-in control layout.
- How much of the backdrop reacts to audio while staying cheap to render.
- Standalone hosting, embed URL format and iframe options.
- Contributor process if the licence is changed to a permissive one, such as a CLA or equivalent.
- Minimum supported browsers and performance targets on lower-end devices.
- Which reference captures and fixture charts define visual and timing accuracy.
