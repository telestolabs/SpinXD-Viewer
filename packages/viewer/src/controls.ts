import { SPIN_TURN_MARKUP } from "./brand.js";
import type { TransportState } from "./transport/types.js";
import { DEFAULT_VOLUME } from "./transport/utils.js";
import type { ViewerDifficulty } from "./viewer-types.js";

export interface ViewerControlsState {
  state: TransportState;
  time: number;
  duration: number;
  playbackRate: number;
  volume: number;
  muted: boolean;
  difficulties: readonly ViewerDifficulty[];
  difficulty: ViewerDifficulty | null;
}

export interface ViewerControlsCallbacks {
  onPlayPause(): void;
  onRestart(): void;
  onSeek(time: number): void;
  onPlaybackRateChange(rate: number): void;
  onVolumeChange(volume: number): void;
  onMuteToggle(): void;
  onDifficultyChange(slot: number): void;
}

export interface ViewerControls {
  update(state: ViewerControlsState): void;
  destroy(): void;
}

const SPEED_OPTIONS = [0.5, 0.75, 1, 1.25, 1.5, 2] as const;
const KEYBOARD_SEEK_SECONDS = 5;

export const formatViewerTime = (seconds: number): string => {
  if (!Number.isFinite(seconds) || seconds < 0) return "0:00";
  const whole = Math.floor(Math.round(seconds * 1000) / 1000);
  const minutes = Math.floor(whole / 60);
  const remainder = whole % 60;
  return `${minutes}:${String(remainder).padStart(2, "0")}`;
};

const svg = (viewBox: string, markup: string, extra = ""): string =>
  `<svg viewBox="${viewBox}" aria-hidden="true"${extra}>${markup}</svg>`;

const PLAY_ICON = svg("0 0 24 24", '<path d="M7 4.5 19 12 7 19.5Z" fill="currentColor"/>');
const PAUSE_ICON = svg(
  "0 0 24 24",
  '<rect x="6" y="4.5" width="4.2" height="15" rx="1.2" fill="currentColor"/><rect x="13.8" y="4.5" width="4.2" height="15" rx="1.2" fill="currentColor"/>',
);
const TURN_ICON = svg("0 0 32 32", SPIN_TURN_MARKUP, ' fill="none"');
const VOLUME_ICON = svg(
  "0 0 24 24",
  '<path d="M4 9.5h3.2L12 5.5v13l-4.8-4H4z" fill="currentColor" stroke="none"/><path d="M15.5 9a4.2 4.2 0 0 1 0 6"/><path d="M18.2 6.5a8 8 0 0 1 0 11"/>',
  ' fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"',
);
const MUTED_ICON = svg(
  "0 0 24 24",
  '<path d="M4 9.5h3.2L12 5.5v13l-4.8-4H4z" fill="currentColor" stroke="none"/><path d="m16 9.5 4.5 5"/><path d="m20.5 9.5-4.5 5"/>',
  ' fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"',
);
const CHEVRON_ICON = svg(
  "0 0 24 24",
  '<path d="m6 9 6 6 6-6" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>',
);

interface SelectOption {
  value: string;
  label: string;
  triggerLabel?: string;
  meta?: string;
  ariaLabel?: string;
}

export const formatDifficultyLabel = (difficulty: ViewerDifficulty): string =>
  difficulty.rating > 0 ? `${difficulty.label} (${difficulty.rating})` : difficulty.label;

interface SelectController {
  root: HTMLElement;
  trigger: HTMLButtonElement;
  close(focusTrigger?: boolean): void;
  setOptions(options: readonly SelectOption[], selectedValue?: string): void;
  setValue(value: string): void;
  setDisabled(disabled: boolean): void;
}

export const difficultySelectorState = (
  difficultyCount: number,
): { visible: boolean; disabled: boolean } => ({
  visible: difficultyCount > 0,
  disabled: difficultyCount <= 1,
});

const controlsStyles = (): string => `
.spinxd-controls,
.spinxd-controls *,
.spinxd-controls *::before,
.spinxd-controls *::after {
  box-sizing: border-box;
}
.spinxd-controls [hidden] {
  display: none !important;
}
.spinxd-controls {
  --spinxd-popover-lift: 20px;
  display: grid;
  grid-template-columns: auto auto auto minmax(90px, 1fr) auto auto auto auto;
  grid-template-areas: "play restart cur scrub total volume speed difficulty";
  align-items: center;
  gap: 10px;
  min-height: 68px;
  padding: 12px 14px;
  border-top: 1px solid rgba(247, 245, 252, 0.15);
  background: var(--sx-color-ink-800);
  color: var(--sx-color-cloud-100);
  font-family: var(--sx-font-body);
}
.spinxd-play-group,
.spinxd-timeline {
  display: contents;
}
.spinxd-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 7px;
  min-height: 44px;
  border-radius: 999px;
  color: var(--sx-color-cloud-100);
  font: inherit;
  cursor: pointer;
  transition:
    background 120ms ease,
    border-color 120ms ease,
    transform 120ms ease;
}
.spinxd-btn svg {
  display: block;
  flex: none;
  width: 14px;
  height: 14px;
}
.spinxd-play-btn {
  grid-area: play;
  justify-content: center;
  width: 96px;
  padding: 0 13px;
  border: 0;
  background: var(--sx-color-blue-500);
  color: var(--sx-color-ink-900);
  font: 600 12px/1 var(--sx-font-mono);
  letter-spacing: 0.02em;
}
.spinxd-play-btn:hover:not(:disabled) {
  background: #55adff;
}
.spinxd-play-btn:active:not(:disabled) {
  transform: translateY(1px);
}
.spinxd-play-label {
  display: inline-block;
  width: 6ch;
  text-align: center;
  white-space: nowrap;
}
.spinxd-icon-btn {
  width: 44px;
  height: 44px;
  padding: 0;
  border: 1px solid rgba(247, 245, 252, 0.18);
  background: transparent;
}
.spinxd-icon-btn:hover:not(:disabled) {
  border-color: rgba(247, 245, 252, 0.28);
  background: var(--sx-color-ink-700);
}
.spinxd-restart-btn {
  grid-area: restart;
}
.spinxd-icon-play,
.spinxd-icon-pause,
.spinxd-icon-replay {
  display: none;
  line-height: 0;
}
.spinxd-play-btn[data-state="playing"] .spinxd-icon-pause,
.spinxd-play-btn[data-state="paused"] .spinxd-icon-play,
.spinxd-play-btn[data-state="ended"] .spinxd-icon-replay {
  display: flex;
}
.spinxd-time {
  color: var(--sx-color-slate-300);
  font: 500 12px/1 var(--sx-font-mono);
  font-variant-numeric: tabular-nums;
  letter-spacing: 0.02em;
  white-space: nowrap;
}
.spinxd-current {
  grid-area: cur;
  color: var(--sx-color-cloud-100);
}
.spinxd-total {
  grid-area: total;
}
.spinxd-total::before {
  margin-right: 6px;
  color: rgba(166, 171, 196, 0.55);
  content: "/";
}
.spinxd-range {
  appearance: none;
  -webkit-appearance: none;
  min-width: 0;
  height: 44px;
  margin: 0;
  padding: 0;
  border: 0;
  background: transparent;
  cursor: pointer;
}
.spinxd-scrub {
  grid-area: scrub;
  width: 100%;
}
.spinxd-range::-webkit-slider-runnable-track {
  height: 4px;
  border-radius: 999px;
  background: linear-gradient(
    to right,
    var(--sx-color-blue-500) 0 var(--spinxd-progress, 0%),
    rgba(247, 245, 252, 0.16) var(--spinxd-progress, 0%) 100%
  );
}
.spinxd-range::-moz-range-track {
  height: 4px;
  border-radius: 999px;
  background: rgba(247, 245, 252, 0.16);
}
.spinxd-range::-moz-range-progress {
  height: 4px;
  border-radius: 999px;
  background: var(--sx-color-blue-500);
}
.spinxd-range::-webkit-slider-thumb {
  appearance: none;
  -webkit-appearance: none;
  width: 14px;
  height: 14px;
  margin-top: -5px;
  border: 0;
  border-radius: 50%;
  background: var(--sx-color-green-500);
  box-shadow: 0 0 0 3px var(--sx-color-ink-800);
  transition: transform 120ms ease;
}
.spinxd-range::-moz-range-thumb {
  width: 14px;
  height: 14px;
  border: 0;
  border-radius: 50%;
  background: var(--sx-color-green-500);
  box-shadow: 0 0 0 3px var(--sx-color-ink-800);
}
.spinxd-range:hover::-webkit-slider-thumb {
  transform: scale(1.12);
}
.spinxd-range:focus-visible {
  border-radius: 999px;
  outline-offset: -8px;
}
.spinxd-btn:focus-visible,
.spinxd-select-trigger:focus-visible,
.spinxd-select-option:focus-visible,
.spinxd-range:focus-visible {
  outline: 2px solid var(--sx-color-blue-500);
  outline-offset: 2px;
}
.spinxd-volume-cluster {
  position: relative;
  grid-area: volume;
  display: flex;
  align-items: center;
  justify-self: start;
  gap: 4px;
  width: max-content;
  min-width: 0;
}
.spinxd-volume-btn {
  border-radius: 50%;
}
.spinxd-volume-btn[aria-pressed="true"] {
  border-color: var(--sx-color-blue-500);
  background: var(--sx-color-blue-500);
  color: var(--sx-color-ink-900);
}
.spinxd-volume-btn[aria-pressed="true"]:hover:not(:disabled) {
  border-color: #55adff;
  background: #55adff;
  color: var(--sx-color-ink-900);
}
.spinxd-volume-btn .spinxd-icon-volume,
.spinxd-volume-btn .spinxd-icon-muted {
  display: flex;
  align-items: center;
  justify-content: center;
  line-height: 0;
}
.spinxd-volume-btn .spinxd-icon-muted,
.spinxd-volume-btn[aria-pressed="true"] .spinxd-icon-volume {
  display: none;
}
.spinxd-volume-btn[aria-pressed="true"] .spinxd-icon-muted {
  display: flex;
}
.spinxd-volume-popover {
  position: absolute;
  bottom: 100%;
  left: 50%;
  z-index: 15;
  display: flex;
  justify-content: center;
  padding-bottom: 20px;
  opacity: 0;
  visibility: hidden;
  pointer-events: none;
  transform: translateX(-50%) translateY(4px);
  transition:
    opacity 120ms ease,
    transform 120ms ease,
    visibility 120ms ease;
}
.spinxd-volume-panel {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 4px;
  padding: 10px 8px 8px;
  border: 1px solid rgba(247, 245, 252, 0.15);
  border-radius: 18px;
  background: var(--sx-color-ink-800);
  box-shadow: 0 16px 34px rgba(9, 11, 20, 0.38);
}
.spinxd-volume-meter {
  position: relative;
  width: 44px;
  height: 132px;
}
.spinxd-volume-range {
  --spinxd-progress: 100%;
  position: absolute;
  top: 50%;
  left: 50%;
  width: 132px;
  height: 44px;
  transform: translate(-50%, -50%) rotate(-90deg);
}
.spinxd-volume-range::-webkit-slider-runnable-track {
  background: linear-gradient(
    to right,
    var(--sx-color-cloud-100) 0 var(--spinxd-progress, 0%),
    rgba(247, 245, 252, 0.18) var(--spinxd-progress, 0%) 100%
  );
}
.spinxd-volume-range::-moz-range-progress {
  background: var(--sx-color-cloud-100);
}
.spinxd-volume-range::-webkit-slider-thumb,
.spinxd-volume-range::-moz-range-thumb {
  background: var(--sx-color-cloud-100);
}
.spinxd-volume-value {
  color: var(--sx-color-slate-300);
  font: 500 10px/1 var(--sx-font-mono);
  font-variant-numeric: tabular-nums;
  letter-spacing: 0.02em;
}
@container (min-width: 740px) {
  .spinxd-volume-cluster:hover .spinxd-volume-popover,
  .spinxd-volume-cluster:focus-within .spinxd-volume-popover {
    opacity: 1;
    visibility: visible;
    pointer-events: auto;
    transform: translateX(-50%) translateY(0);
  }
}
.spinxd-select {
  position: relative;
  display: inline-flex;
  align-items: center;
  min-width: 0;
}
.spinxd-select-trigger {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  width: 100%;
  height: 44px;
  padding: 0 10px 0 12px;
  border: 1px solid rgba(247, 245, 252, 0.18);
  border-radius: 999px;
  background: transparent;
  color: var(--sx-color-cloud-100);
  font: 500 12px/1 var(--sx-font-mono);
  letter-spacing: 0.02em;
  text-align: left;
  cursor: pointer;
  transition:
    background 120ms ease,
    border-color 120ms ease;
}
.spinxd-select-trigger:hover:not(:disabled),
.spinxd-select-trigger[aria-expanded="true"] {
  border-color: rgba(247, 245, 252, 0.3);
  background: var(--sx-color-ink-700);
}
.spinxd-select-trigger:disabled {
  border-color: rgba(247, 245, 252, 0.1);
  color: var(--sx-color-slate-300);
  cursor: default;
}
.spinxd-select-trigger:disabled .spinxd-select-chevron {
  opacity: 0.6;
}
.spinxd-select-value {
  flex: 1 1 auto;
  min-width: 3ch;
  overflow: hidden;
  font-weight: 600;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.spinxd-select-chevron {
  display: flex;
  flex: none;
  width: 12px;
  height: 12px;
  color: var(--sx-color-slate-300);
  transition: transform 140ms ease;
}
.spinxd-select-chevron svg {
  display: block;
  width: 100%;
  height: 100%;
}
.spinxd-select-trigger[aria-expanded="true"] .spinxd-select-chevron {
  transform: rotate(180deg);
}
.spinxd-select-menu {
  position: absolute;
  bottom: calc(100% + var(--spinxd-popover-lift, 20px));
  left: 0;
  z-index: 20;
  display: flex;
  flex-direction: column;
  gap: 2px;
  width: max-content;
  min-width: 100%;
  max-width: 240px;
  max-height: 280px;
  padding: 6px;
  overflow-y: auto;
  border: 1px solid rgba(247, 245, 252, 0.15);
  border-radius: 18px;
  background: var(--sx-color-ink-800);
  box-shadow: 0 16px 34px rgba(9, 11, 20, 0.38);
  overscroll-behavior: contain;
  scrollbar-color: var(--sx-color-ink-700) transparent;
  scrollbar-width: thin;
}
.spinxd-difficulty-field .spinxd-select-menu {
  right: 0;
  left: auto;
}
.spinxd-select-option {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  min-height: 38px;
  padding: 0 10px;
  border: 0;
  border-radius: 12px;
  background: transparent;
  color: var(--sx-color-cloud-100);
  font: 500 12px/1 var(--sx-font-mono);
  letter-spacing: 0.02em;
  text-align: left;
  white-space: nowrap;
  cursor: pointer;
}
.spinxd-select-option:hover:not([aria-selected="true"]) {
  background: var(--sx-color-ink-700);
}
.spinxd-select-option:focus-visible {
  outline-offset: -2px;
}
.spinxd-select-option[aria-selected="true"] {
  background: var(--sx-color-blue-500);
  color: var(--sx-color-ink-900);
  font-weight: 600;
}
.spinxd-select-option[aria-selected="true"]:focus-visible {
  outline-color: var(--sx-color-cloud-100);
}
.spinxd-select-option-label {
  overflow: hidden;
  text-overflow: ellipsis;
}
.spinxd-select-option-meta {
  flex: none;
  color: var(--sx-color-slate-300);
  font-variant-numeric: tabular-nums;
}
.spinxd-select-option[aria-selected="true"] .spinxd-select-option-meta {
  color: var(--sx-color-ink-900);
}
.spinxd-speed-field {
  grid-area: speed;
  justify-self: start;
  width: 84px;
  min-width: 70px;
}
.spinxd-difficulty-field {
  grid-area: difficulty;
  justify-self: end;
  width: 132px;
  min-width: 82px;
}
@container (max-width: 739px) {
  .spinxd-controls {
    --spinxd-popover-lift: 72px;
    grid-template-columns: auto minmax(0, 1fr) auto auto;
    grid-template-areas:
      "play-group timeline timeline timeline"
      "volume volume speed difficulty";
    gap: 8px 10px;
    padding: 12px;
  }
  .spinxd-timeline {
    display: flex;
    grid-area: timeline;
    align-items: center;
    gap: 10px;
    width: 100%;
    min-width: 0;
  }
  .spinxd-timeline .spinxd-time {
    flex: none;
  }
  .spinxd-timeline .spinxd-scrub {
    flex: 1 1 auto;
    width: auto;
    min-width: 0;
  }
  .spinxd-play-group {
    display: flex;
    grid-area: play-group;
    align-items: center;
    gap: 10px;
  }
  .spinxd-volume-cluster {
    justify-self: stretch;
    gap: 6px;
    width: auto;
  }
  .spinxd-volume-popover {
    position: static;
    flex: 1 1 auto;
    width: auto;
    padding-bottom: 0;
    opacity: 1;
    visibility: visible;
    pointer-events: auto;
    transform: none;
    transition: none;
  }
  .spinxd-volume-panel {
    flex-direction: row;
    gap: 8px;
    width: 100%;
    padding: 0;
    border: 0;
    border-radius: 0;
    background: transparent;
    box-shadow: none;
  }
  .spinxd-volume-meter {
    flex: 1 1 auto;
    width: auto;
    height: 44px;
  }
  .spinxd-volume-range {
    position: static;
    flex: 1 1 auto;
    width: 100%;
    height: 44px;
    transform: none;
  }
  .spinxd-volume-value {
    flex: none;
    width: 34px;
    text-align: right;
  }
  .spinxd-speed-field {
    justify-self: end;
  }
  .spinxd-difficulty-field {
    justify-self: end;
  }
}
@container (max-width: 559px) {
  .spinxd-controls {
    --spinxd-popover-lift: 70px;
    grid-template-columns: auto 70px minmax(82px, 1fr);
    grid-template-areas:
      "timeline timeline timeline"
      "play-group speed difficulty"
      "volume volume volume";
    gap: 8px;
    padding: 10px 12px 12px;
  }
  .spinxd-timeline {
    display: flex;
    grid-area: timeline;
    align-items: center;
    gap: 8px;
    width: 100%;
    min-width: 0;
  }
  .spinxd-timeline .spinxd-time {
    flex: none;
  }
  .spinxd-timeline .spinxd-scrub {
    flex: 1 1 auto;
    width: auto;
    min-width: 0;
  }
  .spinxd-play-group {
    display: flex;
    grid-area: play-group;
    align-items: center;
    gap: 8px;
  }
  .spinxd-play-btn {
    width: 88px;
    padding: 0 11px;
    font-size: 11px;
  }
  .spinxd-time {
    font-size: 11px;
  }
  .spinxd-total::before {
    margin-right: 4px;
  }
  .spinxd-speed-field {
    width: 70px;
    min-width: 70px;
  }
  .spinxd-difficulty-field {
    width: min(100%, 132px);
    min-width: 82px;
    justify-self: start;
  }
  .spinxd-select-trigger {
    gap: 4px;
    padding: 0 8px 0 10px;
    font-size: 11px;
  }
  .spinxd-select-chevron {
    width: 11px;
    height: 11px;
  }
  .spinxd-select-menu {
    max-height: 240px;
    padding: 5px;
    border-radius: 16px;
  }
  .spinxd-select-option {
    min-height: 36px;
    padding: 0 9px;
    border-radius: 11px;
    font-size: 11px;
  }
}
@container (max-width: 349px) {
  .spinxd-controls {
    gap: 6px;
    padding-right: 8px;
    padding-left: 8px;
  }
  .spinxd-timeline,
  .spinxd-play-group {
    gap: 6px;
  }
  .spinxd-select-menu {
    max-height: 222px;
  }
  .spinxd-play-label {
    display: none;
  }
  .spinxd-controls .spinxd-play-btn {
    width: 44px;
    padding: 0;
  }
}
@container (max-width: 279px) {
  .spinxd-controls {
    grid-template-columns: auto minmax(0, 1fr);
    grid-template-areas:
      "timeline timeline"
      "play-group speed"
      "difficulty difficulty"
      "volume volume";
  }
  .spinxd-speed-field {
    justify-self: end;
  }
  .spinxd-difficulty-field {
    --spinxd-popover-lift: 118px;
  }
}
@media (prefers-reduced-motion: reduce) {
  .spinxd-controls *,
  .spinxd-controls *::before,
  .spinxd-controls *::after {
    transition-duration: 0.001ms !important;
    animation-duration: 0.001ms !important;
    animation-iteration-count: 1 !important;
  }
}
`;

export const createViewerControls = (
  shadowRoot: ShadowRoot,
  slot: HTMLElement,
  callbacks: ViewerControlsCallbacks,
  initialState: ViewerControlsState,
): ViewerControls => {
  const style = document.createElement("style");
  style.textContent = controlsStyles();
  shadowRoot.append(style);

  const root = document.createElement("div");
  root.className = "spinxd-controls";
  root.dataset.testid = "viewer-controls";
  root.setAttribute("role", "group");
  root.setAttribute("aria-label", "Playback controls");
  root.innerHTML = `
<div class="spinxd-play-group">
  <button type="button" class="spinxd-btn spinxd-play-btn" data-testid="viewer-play" data-state="paused" aria-label="Play" title="Play">
    <span class="spinxd-icon-play">${PLAY_ICON}</span>
    <span class="spinxd-icon-pause">${PAUSE_ICON}</span>
    <span class="spinxd-icon-replay">${TURN_ICON}</span>
    <span class="spinxd-play-label">Play</span>
  </button>
  <button type="button" class="spinxd-btn spinxd-icon-btn spinxd-restart-btn" data-testid="viewer-restart" aria-label="Restart" title="Restart">${TURN_ICON}</button>
</div>
<div class="spinxd-timeline">
  <span class="spinxd-time spinxd-current" data-testid="viewer-current-time">0:00</span>
  <input class="spinxd-range spinxd-scrub" data-testid="viewer-scrub" type="range" min="0" max="1" step="0.01" value="0" aria-label="Seek time" />
  <span class="spinxd-time spinxd-total" data-testid="viewer-total-time">0:00</span>
</div>
<div class="spinxd-volume-cluster">
  <button type="button" class="spinxd-btn spinxd-icon-btn spinxd-volume-btn" data-testid="viewer-mute" aria-label="Mute" aria-pressed="false" title="Mute">
    <span class="spinxd-icon-volume">${VOLUME_ICON}</span>
    <span class="spinxd-icon-muted">${MUTED_ICON}</span>
  </button>
  <div class="spinxd-volume-popover">
    <div class="spinxd-volume-panel">
      <div class="spinxd-volume-meter">
        <input class="spinxd-range spinxd-volume-range" data-testid="viewer-volume" type="range" min="0" max="1" step="0.01" value="${DEFAULT_VOLUME}" aria-label="Volume" aria-valuetext="${Math.round(DEFAULT_VOLUME * 100)}%" />
      </div>
      <span class="spinxd-volume-value" data-testid="viewer-volume-value">${Math.round(DEFAULT_VOLUME * 100)}%</span>
    </div>
  </div>
</div>
<div class="spinxd-select spinxd-speed-field">
  <button type="button" class="spinxd-select-trigger" data-testid="viewer-speed" aria-haspopup="listbox" aria-expanded="false" aria-controls="spinxd-speed-menu" aria-label="Playback speed: 1x">
    <span class="spinxd-select-value">1x</span>
    <span class="spinxd-select-chevron">${CHEVRON_ICON}</span>
  </button>
  <div class="spinxd-select-menu" id="spinxd-speed-menu" data-testid="viewer-speed-menu" role="listbox" aria-label="Playback speed" hidden></div>
</div>
<div class="spinxd-select spinxd-difficulty-field" data-testid="viewer-difficulty-field" hidden>
  <button type="button" class="spinxd-select-trigger" data-testid="viewer-difficulty" aria-haspopup="listbox" aria-expanded="false" aria-controls="spinxd-difficulty-menu" aria-label="Difficulty">
    <span class="spinxd-select-value"></span>
    <span class="spinxd-select-chevron">${CHEVRON_ICON}</span>
  </button>
  <div class="spinxd-select-menu" id="spinxd-difficulty-menu" data-testid="viewer-difficulty-menu" role="listbox" aria-label="Difficulty" hidden></div>
</div>`;
  slot.append(root);

  const query = <T extends Element>(testId: string): T => {
    const element = root.querySelector<T>(`[data-testid="${testId}"]`);
    if (!element) throw new Error(`Missing viewer control: ${testId}`);
    return element;
  };

  const playButton = query<HTMLButtonElement>("viewer-play");
  const playLabelElement = playButton.querySelector<HTMLElement>(".spinxd-play-label");
  const restartButton = query<HTMLButtonElement>("viewer-restart");
  const scrubber = query<HTMLInputElement>("viewer-scrub");
  const currentLabel = query<HTMLElement>("viewer-current-time");
  const totalLabel = query<HTMLElement>("viewer-total-time");
  const volumeCluster = root.querySelector<HTMLElement>(".spinxd-volume-cluster");
  const volumeSlider = query<HTMLInputElement>("viewer-volume");
  const volumeValue = query<HTMLElement>("viewer-volume-value");
  const muteButton = query<HTMLButtonElement>("viewer-mute");
  const speedField = root.querySelector<HTMLElement>(".spinxd-speed-field");
  const speedTrigger = query<HTMLButtonElement>("viewer-speed");
  const speedValue = speedTrigger.querySelector<HTMLElement>(".spinxd-select-value");
  const speedMenu = query<HTMLElement>("viewer-speed-menu");
  const difficultyField = query<HTMLElement>("viewer-difficulty-field");
  const difficultyTrigger = query<HTMLButtonElement>("viewer-difficulty");
  const difficultyValue = difficultyTrigger.querySelector<HTMLElement>(".spinxd-select-value");
  const difficultyMenu = query<HTMLElement>("viewer-difficulty-menu");
  if (!playLabelElement || !speedValue || !difficultyValue || !volumeCluster || !speedField) {
    throw new Error("Could not create viewer controls");
  }

  const selectControllers: SelectController[] = [];

  const createSelect = (config: {
    root: HTMLElement;
    trigger: HTMLButtonElement;
    valueElement: HTMLElement;
    menu: HTMLElement;
    accessibleLabel: string;
    onChange: (value: string) => void;
  }): SelectController => {
    const { root: selectRoot, trigger, valueElement, menu, accessibleLabel, onChange } = config;
    let options: SelectOption[] = [];
    let selected = "";
    let open = false;

    const optionButtons = (): HTMLButtonElement[] =>
      Array.from(menu.querySelectorAll<HTMLButtonElement>(".spinxd-select-option"));

    const updateLabel = (): void => {
      const current = options.find((option) => option.value === selected);
      if (current) valueElement.textContent = current.triggerLabel ?? current.label;
      trigger.setAttribute(
        "aria-label",
        `${accessibleLabel}: ${current?.ariaLabel ?? current?.label ?? ""}`,
      );
      trigger.dataset.value = selected;
      for (const button of optionButtons()) {
        button.setAttribute("aria-selected", String(button.dataset.value === selected));
      }
    };

    const close = (focusTrigger = false): void => {
      if (!open) return;
      open = false;
      menu.hidden = true;
      trigger.setAttribute("aria-expanded", "false");
      if (focusTrigger) trigger.focus();
    };

    const choose = (value: string): void => {
      if (trigger.disabled) return;
      selected = value;
      updateLabel();
      close(true);
      onChange(value);
    };

    const renderOptions = (): void => {
      menu.replaceChildren();
      for (const option of options) {
        const button = document.createElement("button");
        button.type = "button";
        button.className = "spinxd-select-option";
        button.setAttribute("role", "option");
        button.dataset.value = option.value;
        const label = document.createElement("span");
        label.className = "spinxd-select-option-label";
        label.textContent = option.label;
        button.append(label);
        if (option.meta) {
          const meta = document.createElement("span");
          meta.className = "spinxd-select-option-meta";
          meta.textContent = option.meta;
          button.append(meta);
        }
        if (option.ariaLabel) button.setAttribute("aria-label", option.ariaLabel);
        button.setAttribute("aria-selected", String(option.value === selected));
        button.addEventListener("click", () => {
          choose(option.value);
        });
        menu.append(button);
      }
    };

    const focusOption = (index: number): void => {
      const items = optionButtons();
      if (items.length === 0) return;
      const wrapped = ((index % items.length) + items.length) % items.length;
      items[wrapped]?.focus();
    };

    const openMenu = (): void => {
      if (trigger.disabled) return;
      for (const other of selectControllers) {
        if (other.root !== selectRoot) other.close();
      }
      if (!open) {
        open = true;
        menu.hidden = false;
        trigger.setAttribute("aria-expanded", "true");
      }
      const items = optionButtons();
      const selectedIndex = items.findIndex((button) => button.dataset.value === selected);
      (items[selectedIndex >= 0 ? selectedIndex : 0] ?? items[0])?.focus();
    };

    trigger.addEventListener("click", () => {
      if (open) {
        close(true);
      } else {
        openMenu();
      }
    });

    trigger.addEventListener("keydown", (event) => {
      if (event.key === "ArrowDown" || event.key === "ArrowUp") {
        event.preventDefault();
        openMenu();
      }
    });

    menu.addEventListener("keydown", (event) => {
      const items = optionButtons();
      const currentIndex = items.indexOf(shadowRoot.activeElement as HTMLButtonElement);
      switch (event.key) {
        case "ArrowDown":
          event.preventDefault();
          focusOption(currentIndex + 1);
          break;
        case "ArrowUp":
          event.preventDefault();
          focusOption(currentIndex - 1);
          break;
        case "Home":
          event.preventDefault();
          focusOption(0);
          break;
        case "End":
          event.preventDefault();
          focusOption(items.length - 1);
          break;
        case "Escape":
          event.preventDefault();
          event.stopPropagation();
          close(true);
          break;
        case "Tab":
          close();
          break;
        default:
          break;
      }
    });

    const controller: SelectController = {
      root: selectRoot,
      trigger,
      close,
      setOptions(nextOptions: readonly SelectOption[], selectedValue?: string): void {
        options = [...nextOptions];
        if (selectedValue !== undefined) selected = selectedValue;
        if (!options.some((option) => option.value === selected)) {
          selected = options[0]?.value ?? "";
        }
        close();
        renderOptions();
        updateLabel();
      },
      setValue(value: string): void {
        if (value === selected) return;
        selected = value;
        updateLabel();
      },
      setDisabled(disabled: boolean): void {
        trigger.disabled = disabled;
        if (disabled) close();
      },
    };
    selectControllers.push(controller);
    return controller;
  };

  const speedSelect = createSelect({
    root: speedField,
    trigger: speedTrigger,
    valueElement: speedValue,
    menu: speedMenu,
    accessibleLabel: "Playback speed",
    onChange(value) {
      callbacks.onPlaybackRateChange(Number(value));
    },
  });

  const difficultySelect = createSelect({
    root: difficultyField,
    trigger: difficultyTrigger,
    valueElement: difficultyValue,
    menu: difficultyMenu,
    accessibleLabel: "Difficulty",
    onChange(value) {
      callbacks.onDifficultyChange(Number(value));
    },
  });

  let speedOptions: SelectOption[] = SPEED_OPTIONS.map((rate) => ({
    value: String(rate),
    label: `${rate}x`,
  }));
  speedSelect.setOptions(speedOptions, String(initialState.playbackRate));

  const onPointerDown = (event: PointerEvent): void => {
    const path = event.composedPath();
    const target = path[0];
    if (!(target instanceof Node)) return;
    for (const select of selectControllers) {
      if (!select.root.contains(target)) select.close();
    }
  };
  document.addEventListener("pointerdown", onPointerDown, true);

  let scrubbing = false;
  let currentState = initialState;
  let difficultySignature = "";
  let lastPlayState = "";
  let lastCurrentText = "";
  let lastTotalText = "";
  let lastProgressText = "";
  let lastVolumeText = "";
  let lastMuted: boolean | null = null;

  const setProgress = (value: number, duration: number): void => {
    const percent = duration > 0 ? Math.max(0, Math.min(100, (value / duration) * 100)) : 0;
    scrubber.style.setProperty("--spinxd-progress", `${percent}%`);
  };

  const render = (state: ViewerControlsState): void => {
    currentState = state;
    const stateName = state.state;
    if (lastPlayState !== stateName) {
      lastPlayState = stateName;
      const label = stateName === "playing" ? "Pause" : stateName === "ended" ? "Replay" : "Play";
      playButton.dataset.state = stateName;
      playLabelElement.textContent = label;
      playButton.setAttribute("aria-label", label);
      playButton.title = label;
    }

    const duration = Math.max(0, state.duration);
    scrubber.max = String(duration);
    if (!scrubbing) {
      const time = Math.min(duration, Math.max(0, state.time));
      scrubber.value = String(time);
      setProgress(time, duration);
      const currentText = formatViewerTime(time);
      if (lastCurrentText !== currentText) {
        lastCurrentText = currentText;
        currentLabel.textContent = currentText;
      }
      const progressText = `${currentText} / ${formatViewerTime(duration)}`;
      if (lastProgressText !== progressText) {
        lastProgressText = progressText;
        scrubber.setAttribute("aria-valuetext", progressText);
      }
    }
    const totalText = formatViewerTime(duration);
    if (lastTotalText !== totalText) {
      lastTotalText = totalText;
      totalLabel.textContent = totalText;
    }

    const rate = String(state.playbackRate);
    if (!speedOptions.some((option) => option.value === rate)) {
      speedOptions = [...speedOptions, { value: rate, label: `${state.playbackRate}x` }];
      speedSelect.setOptions(speedOptions, rate);
    } else {
      speedSelect.setValue(rate);
    }

    const volume = Math.max(0, Math.min(1, state.volume));
    volumeSlider.value = String(volume);
    volumeSlider.style.setProperty("--spinxd-progress", `${volume * 100}%`);
    const volumeText = `${Math.round(volume * 100)}%`;
    if (lastVolumeText !== volumeText) {
      lastVolumeText = volumeText;
      volumeValue.textContent = volumeText;
      volumeSlider.setAttribute("aria-valuetext", volumeText);
    }

    const muted = state.muted;
    if (lastMuted !== muted) {
      lastMuted = muted;
      const muteLabel = muted ? "Unmute" : "Mute";
      muteButton.setAttribute("aria-label", muteLabel);
      muteButton.setAttribute("aria-pressed", String(muted));
      muteButton.title = muteLabel;
    }

    const signature = state.difficulties
      .map((difficulty) => `${difficulty.slot}:${difficulty.label}`)
      .join("|");
    if (signature !== difficultySignature) {
      difficultySignature = signature;
      difficultySelect.setOptions(
        state.difficulties.map((difficulty) => ({
          value: String(difficulty.slot),
          label: difficulty.label,
          triggerLabel: formatDifficultyLabel(difficulty),
          ...(difficulty.rating > 0 ? { meta: String(difficulty.rating) } : {}),
          ariaLabel:
            difficulty.rating > 0
              ? `${difficulty.label}, rating ${difficulty.rating}`
              : difficulty.label,
        })),
        state.difficulty ? String(state.difficulty.slot) : undefined,
      );
    }
    if (state.difficulty) {
      difficultySelect.setValue(String(state.difficulty.slot));
    }
    const difficultyState = difficultySelectorState(state.difficulties.length);
    difficultyField.hidden = !difficultyState.visible;
    difficultySelect.setDisabled(difficultyState.disabled);
  };

  const handlePlayPause = (): void => {
    callbacks.onPlayPause();
  };
  const handleRestart = (): void => {
    callbacks.onRestart();
  };
  const handleScrubStart = (): void => {
    scrubbing = true;
  };
  const stopScrubbing = (): void => {
    if (!scrubbing) return;
    scrubbing = false;
    render(currentState);
  };
  const handleScrubInput = (): void => {
    const time = Number(scrubber.value);
    const currentText = formatViewerTime(time);
    currentLabel.textContent = currentText;
    lastCurrentText = currentText;
    setProgress(time, Math.max(0, currentState.duration));
    scrubber.setAttribute(
      "aria-valuetext",
      `${currentText} / ${formatViewerTime(currentState.duration)}`,
    );
    callbacks.onSeek(time);
  };
  const handleVolumeInput = (): void => {
    const volume = Number(volumeSlider.value);
    volumeSlider.style.setProperty("--spinxd-progress", `${volume * 100}%`);
    const volumeText = `${Math.round(volume * 100)}%`;
    volumeValue.textContent = volumeText;
    volumeSlider.setAttribute("aria-valuetext", volumeText);
    lastVolumeText = volumeText;
    callbacks.onVolumeChange(volume);
  };
  const handleMute = (): void => {
    callbacks.onMuteToggle();
  };
  const handleKeyDown = (event: Event): void => {
    if (event.defaultPrevented) return;
    const keyboardEvent = event as KeyboardEvent;
    if (keyboardEvent.ctrlKey || keyboardEvent.metaKey || keyboardEvent.altKey) return;
    const target = keyboardEvent.composedPath()[0];
    const tagName =
      target instanceof HTMLElement || target instanceof SVGElement ? target.tagName : "";
    if (tagName === "INPUT" || tagName === "SELECT" || tagName === "TEXTAREA") return;
    if (
      target instanceof Element &&
      target.closest(".spinxd-select-menu, .spinxd-select-trigger")
    ) {
      return;
    }
    if (tagName === "BUTTON" && (keyboardEvent.key === " " || keyboardEvent.key === "Enter")) {
      return;
    }
    if (keyboardEvent.key === " " || keyboardEvent.code === "Space") {
      keyboardEvent.preventDefault();
      callbacks.onPlayPause();
    } else if (keyboardEvent.key === "ArrowLeft" || keyboardEvent.key === "ArrowRight") {
      keyboardEvent.preventDefault();
      const delta =
        keyboardEvent.key === "ArrowLeft" ? -KEYBOARD_SEEK_SECONDS : KEYBOARD_SEEK_SECONDS;
      const next = Math.min(
        Math.max(0, currentState.duration),
        Math.max(0, currentState.time + delta),
      );
      callbacks.onSeek(next);
    }
  };

  playButton.addEventListener("click", handlePlayPause);
  restartButton.addEventListener("click", handleRestart);
  scrubber.addEventListener("pointerdown", handleScrubStart);
  scrubber.addEventListener("pointerup", stopScrubbing);
  scrubber.addEventListener("pointercancel", stopScrubbing);
  scrubber.addEventListener("blur", stopScrubbing);
  scrubber.addEventListener("input", handleScrubInput);
  scrubber.addEventListener("change", stopScrubbing);
  volumeSlider.addEventListener("input", handleVolumeInput);
  muteButton.addEventListener("click", handleMute);
  shadowRoot.host.addEventListener("keydown", handleKeyDown);
  render(initialState);

  return {
    update(state: ViewerControlsState): void {
      render(state);
    },
    destroy(): void {
      document.removeEventListener("pointerdown", onPointerDown, true);
      shadowRoot.host.removeEventListener("keydown", handleKeyDown);
      root.remove();
      style.remove();
    },
  };
};
