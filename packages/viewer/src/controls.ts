import { SCENE_BRAND_COLOR } from "./scene/palette.js";
import type { TransportState } from "./transport/types.js";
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
  const whole = Math.floor(seconds);
  const minutes = Math.floor(whole / 60);
  const remainder = whole % 60;
  return `${minutes}:${String(remainder).padStart(2, "0")}`;
};

const controlsStyles = (): string => `
.spinxd-controls {
  position: absolute;
  left: 12px;
  right: 12px;
  bottom: 12px;
  z-index: 3;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px 12px;
  padding: 10px 12px;
  border: 1px solid rgba(63, 93, 168, 0.6);
  border-radius: 12px;
  background: rgba(8, 14, 32, 0.86);
  box-shadow: 0 10px 28px rgba(0, 0, 0, 0.35);
  backdrop-filter: blur(8px);
  color: #c9d6ff;
  font-size: 0.82rem;
}
.spinxd-controls * {
  box-sizing: border-box;
}
.spinxd-controls button,
.spinxd-controls select {
  min-height: 40px;
  padding: 6px 10px;
  border: 1px solid #3f5da8;
  border-radius: 8px;
  background: #14214a;
  color: #eef3ff;
  font: inherit;
  font-weight: 600;
  cursor: pointer;
}
.spinxd-controls button:hover,
.spinxd-controls select:hover {
  background: #1e3268;
}
.spinxd-controls button:focus-visible,
.spinxd-controls select:focus-visible,
.spinxd-controls input:focus-visible {
  outline: 2px solid ${SCENE_BRAND_COLOR};
  outline-offset: 2px;
}
.spinxd-play {
  min-width: 68px;
}
.spinxd-time {
  display: inline-flex;
  gap: 4px;
  align-items: baseline;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}
.spinxd-current {
  color: #eef3ff;
  font-weight: 600;
}
.spinxd-scrub {
  flex: 1 1 160px;
  min-width: 120px;
  min-height: 28px;
  accent-color: #5d8bff;
  cursor: pointer;
}
.spinxd-field {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  white-space: nowrap;
}
.spinxd-volume {
  width: 84px;
  min-height: 28px;
  accent-color: #5d8bff;
  cursor: pointer;
}
.spinxd-mute[aria-pressed="true"] {
  border-color: ${SCENE_BRAND_COLOR};
  color: #07130f;
  background: ${SCENE_BRAND_COLOR};
}
.spinxd-field[hidden] {
  display: none;
}
@media (max-width: 680px) {
  .spinxd-controls {
    left: 8px;
    right: 8px;
    bottom: 8px;
    padding: 8px;
    gap: 6px 8px;
  }
  .spinxd-time {
    order: 3;
  }
  .spinxd-scrub {
    order: 4;
    flex-basis: 100%;
  }
  .spinxd-field {
    flex: 1 1 auto;
    justify-content: space-between;
  }
  .spinxd-speed,
  .spinxd-volume-field,
  .spinxd-difficulty-field {
    flex: 1 1 140px;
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
<button type="button" class="spinxd-play" data-testid="viewer-play" aria-label="Play">Play</button>
<button type="button" class="spinxd-restart" data-testid="viewer-restart" aria-label="Restart">Restart</button>
<span class="spinxd-time">
  <span class="spinxd-current" data-testid="viewer-current-time">0:00</span>
  <span aria-hidden="true">/</span>
  <span data-testid="viewer-total-time">0:00</span>
</span>
<input class="spinxd-scrub" data-testid="viewer-scrub" type="range" min="0" max="1" step="0.01" value="0" aria-label="Seek time" />
<label class="spinxd-field spinxd-speed">
  <span>Speed</span>
  <select data-testid="viewer-speed" aria-label="Playback speed">
    ${SPEED_OPTIONS.map((rate) => `<option value="${rate}">${rate}x</option>`).join("")}
  </select>
</label>
<label class="spinxd-field spinxd-volume-field">
  <span>Volume</span>
  <input class="spinxd-volume" data-testid="viewer-volume" type="range" min="0" max="1" step="0.01" value="1" aria-label="Volume" />
</label>
<button type="button" class="spinxd-mute" data-testid="viewer-mute" aria-label="Mute" aria-pressed="false">Mute</button>
<label class="spinxd-field spinxd-difficulty-field">
  <span>Difficulty</span>
  <select data-testid="viewer-difficulty" aria-label="Difficulty"></select>
</label>`;
  slot.append(root);

  const query = <T extends Element>(testId: string): T => {
    const element = root.querySelector<T>(`[data-testid="${testId}"]`);
    if (!element) throw new Error(`Missing viewer control: ${testId}`);
    return element;
  };
  const playButton = query<HTMLButtonElement>("viewer-play");
  const restartButton = query<HTMLButtonElement>("viewer-restart");
  const scrubber = query<HTMLInputElement>("viewer-scrub");
  const currentLabel = query<HTMLElement>("viewer-current-time");
  const totalLabel = query<HTMLElement>("viewer-total-time");
  const speedSelect = query<HTMLSelectElement>("viewer-speed");
  const volumeSlider = query<HTMLInputElement>("viewer-volume");
  const muteButton = query<HTMLButtonElement>("viewer-mute");
  const difficultyField = root.querySelector<HTMLElement>(".spinxd-difficulty-field");
  const difficultySelect = query<HTMLSelectElement>("viewer-difficulty");

  let scrubbing = false;
  let currentState = initialState;
  let difficultySignature = "";

  const render = (state: ViewerControlsState): void => {
    currentState = state;
    const stateName = state.state;
    playButton.dataset.state = stateName;
    playButton.textContent =
      stateName === "playing" ? "Pause" : stateName === "ended" ? "Replay" : "Play";
    playButton.setAttribute(
      "aria-label",
      stateName === "playing" ? "Pause" : stateName === "ended" ? "Replay" : "Play",
    );

    const duration = Math.max(0, state.duration);
    scrubber.max = String(duration);
    if (!scrubbing) {
      const time = Math.min(duration, Math.max(0, state.time));
      scrubber.value = String(time);
      currentLabel.textContent = formatViewerTime(time);
    }
    totalLabel.textContent = formatViewerTime(duration);

    speedSelect.value = String(state.playbackRate);
    if (speedSelect.value !== String(state.playbackRate)) {
      const option = document.createElement("option");
      option.value = String(state.playbackRate);
      option.textContent = `${state.playbackRate}x`;
      speedSelect.append(option);
      speedSelect.value = option.value;
    }

    volumeSlider.value = String(Math.min(1, Math.max(0, state.volume)));
    muteButton.textContent = state.muted ? "Unmute" : "Mute";
    muteButton.setAttribute("aria-pressed", String(state.muted));
    muteButton.setAttribute("aria-label", state.muted ? "Unmute" : "Mute");

    const signature = state.difficulties
      .map((difficulty) => `${difficulty.slot}:${difficulty.label}`)
      .join("|");
    if (signature !== difficultySignature) {
      difficultySignature = signature;
      difficultySelect.replaceChildren();
      for (const difficulty of state.difficulties) {
        const option = document.createElement("option");
        option.value = String(difficulty.slot);
        option.textContent = difficulty.label;
        difficultySelect.append(option);
      }
    }
    if (state.difficulty) {
      difficultySelect.value = String(state.difficulty.slot);
    }
    if (difficultyField) {
      difficultyField.hidden = state.difficulties.length <= 1;
    }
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
    scrubbing = false;
    render(currentState);
  };
  const handleScrubInput = (): void => {
    const time = Number(scrubber.value);
    currentLabel.textContent = formatViewerTime(time);
    callbacks.onSeek(time);
  };
  const handleSpeedChange = (): void => {
    callbacks.onPlaybackRateChange(Number(speedSelect.value));
  };
  const handleVolumeInput = (): void => {
    callbacks.onVolumeChange(Number(volumeSlider.value));
  };
  const handleMute = (): void => {
    callbacks.onMuteToggle();
  };
  const handleDifficultyChange = (): void => {
    callbacks.onDifficultyChange(Number(difficultySelect.value));
  };
  const handleKeyDown = (event: Event): void => {
    if (event.defaultPrevented) return;
    const keyboardEvent = event as KeyboardEvent;
    if (keyboardEvent.ctrlKey || keyboardEvent.metaKey || keyboardEvent.altKey) return;
    const target = keyboardEvent.composedPath()[0];
    const tagName =
      target instanceof HTMLElement || target instanceof SVGElement ? target.tagName : "";
    if (tagName === "INPUT" || tagName === "SELECT" || tagName === "TEXTAREA") return;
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
  speedSelect.addEventListener("change", handleSpeedChange);
  volumeSlider.addEventListener("input", handleVolumeInput);
  muteButton.addEventListener("click", handleMute);
  difficultySelect.addEventListener("change", handleDifficultyChange);
  shadowRoot.host.addEventListener("keydown", handleKeyDown);
  render(initialState);

  return {
    update(state: ViewerControlsState): void {
      render(state);
    },
    destroy(): void {
      shadowRoot.host.removeEventListener("keydown", handleKeyDown);
      root.remove();
      style.remove();
    },
  };
};
