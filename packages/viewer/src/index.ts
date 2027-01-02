import { TIMELINE_SCHEMA_VERSION } from "@telestolabs/spinxd-chart";

export { TIMELINE_SCHEMA_VERSION };

export const VIEWER_PACKAGE_NAME = "@telestolabs/spinxd-viewer";

export * from "./transport/index.js";
export {
  LOUDNESS_TARGET_LUFS,
  TRUE_PEAK_CEILING_DBTP,
  UNITY_GAIN,
  analyseLoudness,
  calculateNormalisationGain,
  measureIntegratedLoudness,
  measureTruePeak,
  type LoudnessAnalysis,
} from "./audio/loudness.js";
export { SceneRendererError, createSceneRenderer } from "./scene/index.js";
export type { SceneRenderer, SceneRendererOptions, SceneViewport } from "./scene/index.js";
export { createViewer } from "./viewer.js";
export type {
  Viewer,
  ViewerAudioInput,
  ViewerChartInput,
  ViewerDifficulty,
  ViewerDifficultyChangeEvent,
  ViewerEndedEvent,
  ViewerErrorEvent,
  ViewerEvent,
  ViewerEventListener,
  ViewerEventMap,
  ViewerEventType,
  ViewerOptions,
  ViewerPauseEvent,
  ViewerPlayEvent,
  ViewerRateChangeEvent,
  ViewerReadyEvent,
  ViewerSeekEvent,
  ViewerTimeUpdateEvent,
  ViewerVolumeChangeEvent,
} from "./viewer-types.js";
