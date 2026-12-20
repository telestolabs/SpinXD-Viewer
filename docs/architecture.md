# Architecture

This document describes the planned structure of SpinXD Viewer. It is deliberately split into a small format layer, a viewer package and a site. Names and API signatures are still open; see [decisions.md](decisions.md).

## Goals

- Make embedding a preview a single dependency and two inputs: chart and audio.
- Keep the viewer independent of any one host, including SpinXD Generator.
- Keep SRTB parsing, timeline timing and rendering in one place each.
- Let editor-style hosts preview unsaved charts by handing over a timeline instead of a file.
- Stay usable on ordinary websites without a framework, a build step or a separate Three.js setup.

## Package layout

The repository is planned as a small workspace with two publishable packages and one site app. Working names are shown in brackets.

| Part | Working name | Responsibility | Published |
| --- | --- | --- | --- |
| Chart package | `chart` | SRTB read, write and structural validation; normalised Timeline model and versioning. Browser and Node compatible, with no DOM or rendering dependencies. | Yes, optional for consumers |
| Viewer package | `spinxd-viewer` | Playback transport, Three.js renderer, built-in controls, JavaScript API and the `<spinxd-viewer>` custom element. Depends on the chart package. | Yes, primary package |
| Site app | `site` | Standalone viewer, demo and later the iframe embed route. Uses both packages. | No, deployed as a static site |

### Chart package

- Converts raw `.srtb` data into the normalised Timeline model.
- Serialises timelines back to valid SRTB data for Generator and other tools.
- Reports structural problems clearly, but does not reject charts for style or playability reasons.
- Preserves unknown or unsupported data where practical so read-write round trips do not silently lose information.
- Contains no Three.js, DOM, audio or rendering code.

### Viewer package

- Depends on the chart package and re-exports the convenience helpers an embedder needs, so installing the viewer is enough.
- Entry points:
  - Root entry: JavaScript API, types and any helpers a host needs.
  - Element entry: importing it registers `<spinxd-viewer>`. Registration is not a side effect of the root entry, so hosts that only want the API are unaffected.
- Bundles its own styles and rendering code. A host should not need a separate CSS file or Three.js installation.
- Has no knowledge of Generator or any particular host site.

### Site app

- Provides the standalone previewer experience: open local files, load from URLs and play.
- Doubles as the manual test bed and public demo.
- Later serves a thin iframe embed route over the same viewer package.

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
             standalone site, custom element,
             host sites such as SpinShare-style libraries
```

- External embedders start at the viewer package and pass raw chart data plus audio.
- The viewer parses raw chart data through the chart package, then hands only the Timeline to playback and rendering.
- Generator uses the chart package directly for file reading, writing and validation, and can hand a Timeline it already holds to the viewer without encoding it first.
- Nothing flows from Generator into this repository.

## Timeline contract

The Timeline is the stable internal boundary between formats, playback and rendering. Exact fields will be defined in code and a schema document, but it must cover:

- Format version, so hosts and stored timelines can be checked against what the viewer understands.
- Track metadata: title, artist, charter, difficulty ratings and other display information.
- Audio clip references, without embedding audio data in the timeline.
- Timing data: BPM changes, time signatures and cue points, with notes resolved to absolute time in seconds.
- Difficulties with their note events.
- Note events covering every default note type: matched notes, tap notes, holds and hold points, spins, scratches, beat notes and beat releases.
- Lane, colour and duration information where the note type needs it.

The renderer must never branch on raw SRTB fields. If a chart cannot be represented cleanly in the Timeline, the right fix is usually in the chart package, not in the renderer or the public API.

## Playback and timing

- **Audio clock first.** During playback, the audio clock is the source of truth. Animation frames interpolate between clock updates only for smooth rendering; they never accumulate their own time.
- **Transport separate from renderer.** The transport exposes play, pause, seek and playback rate. Rendering receives a time and derives all note positions from it, so scrubbing and pausing are deterministic.
- **Two modes.** In normal embeds the viewer owns the audio and transport through the built-in controls. In host-driven mode the viewer renders at a time supplied by the host, which lets an editor drive the preview alongside its own playback engine.
- **Autoplay rules.** Browsers block audio until a user gesture. Built-in controls naturally satisfy this; hosts calling `play()` programmatically must account for it.
- **Rate changes.** Playback speed affects transport timing without changing chart data. Pitch behaviour will follow the underlying Web Audio approach chosen in implementation.

## Rendering

- **Scene.** Three.js renders the perspective highway, wheel, notes, hold trails and beat bars. Geometry and shaders aim to match the default game's gameplay layer in an original, clean-room way.
- **Instancing and pooling.** Notes and trails are reused and drawn efficiently so dense charts and repeated seeks do not allocate wildly or stutter.
- **Deterministic rendering.** Given the same Timeline, difficulty, viewport and time, the scene should look the same whether reached by playback or by a seek. This makes scrubbing, screenshots and tests reliable.
- **Backdrop.** A lightweight original animated background sits behind the highway. Per-song stages, unlockable styles and advanced reactive scenes are outside the MVP.
- **Themes later.** Colours, note materials and highway geometry should eventually be theme inputs rather than hard-coded branches, so future skins do not touch timing or parsing.
- **Frame loop.** Only one animation loop runs while visible and playing. It pauses when the player is offscreen or the document is hidden.

## Public API shape

The following sketches show intent, not final names.

### JavaScript API

```ts
import { createViewer } from "spinxd-viewer";

const viewer = createViewer(container, {
  chart: srtbData,       // File, Blob, ArrayBuffer, raw text/object or Timeline
  audio: audioData,      // File, Blob, ArrayBuffer or URL
  difficulty: "expert",  // optional, defaults decided later
  controls: true,        // built-in controls overlay
});

viewer.play();
viewer.pause();
viewer.seek(42.5);          // seconds
viewer.setTime(42.5);       // set current time without starting playback
viewer.setPlaybackRate(0.75);
viewer.setDifficulty("hard");
viewer.destroy();
```

- `createViewer` returns a controller immediately or a promise resolving to one; loading state is exposed through events or a ready promise.
- Events cover readiness, time updates, play/pause, ending, difficulty changes and errors.
- `controls: false` hides the overlay for hosts using their own UI.
- Host-driven mode exposes a way to push time updates and disable internal audio transport.

### Custom element

```html
<script type="module" src="/path/to/element.js"></script>

<spinxd-viewer
  chart-src="/songs/song.srtb"
  audio-src="/songs/song.ogg"
  difficulty="expert"
></spinxd-viewer>
```

- Importing the element entry registers the tag. A programmatic registration helper can allow a different tag name if needed.
- URL attributes cover the simple case. For `File`, `Blob`, `ArrayBuffer` or Timeline input, hosts set properties on the element.
- The element forwards to the same controller as the JavaScript API. It does not have its own renderer or timing code.
- Built-in controls include play/pause, a scrubber, time display, playback speed and difficulty selection when more than one difficulty exists.

### Iframe page

- A route on the standalone site, not a separate package.
- Reads chart and audio URLs from its query string and mounts the same viewer with built-in controls.
- Useful for hosts that cannot add JavaScript, but not required for the SpinShare-style integration path.

## Inputs and loading

- Raw chart input can be text, bytes, a `File` or `Blob`, or an already-parsed object. A Timeline can be passed directly by trusted hosts.
- Audio is always explicit and separate from the chart. The `.srtb` references a clip by name; the host supplies the actual audio.
- URL loading uses ordinary browser fetches and therefore follows CORS. Passing a `File` or `Blob` lets a host fetch data itself and avoids cross-origin surprises.
- Zip or game-backup loading is a convenience layer to be decided later. It should feed the same chart and audio inputs rather than creating a second loading path inside the viewer.

## Errors and robustness

- Untrusted chart and audio data are handled as data only. No chart field is evaluated as code or injected as HTML.
- Malformed charts fail with a clear error event or rejection instead of leaving a blank canvas.
- Unknown note types or fields should not crash the player; the parser decides whether to skip, preserve or report them.
- Charts are validated for structure only. The viewer does not warn about awkward patterns, density or charting standards.

## Testing

- **Chart package:** unit tests for timing conversion, BPM and signature changes, note parsing and round trips, using real chart fixtures with permission to include them.
- **Renderer and playback:** deterministic snapshots at fixed times and difficulties, plus unit tests for transport and time mapping.
- **Browser flows:** load from URLs, load from files, seek, switch difficulty, change speed and custom element registration.
- **Visual accuracy:** compare captured frames against reference captures of the default game look and adjust geometry, spacing and timing.
