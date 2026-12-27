import "./style.css";

import {
  createViewer,
  type Viewer,
  type ViewerDifficulty,
  type ViewerOptions,
} from "@telestolabs/spinxd-viewer";

const DEMO = {
  chart: "./demo/nebula-runner.srtb",
  audio: "./demo/nebula-runner.wav",
  cover: "./demo/nebula-runner-cover.svg",
} as const;

const SOURCE_LABELS = {
  demo: "Demo track",
  local: "Local files",
  url: "From URLs",
} as const;

type SourceKind = keyof typeof SOURCE_LABELS;

const requireElement = <T extends HTMLElement>(id: string): T => {
  const element = document.getElementById(id);
  if (!element) throw new Error(`Site markup is missing #${id}`);
  return element as T;
};

const playDemoButton = requireElement<HTMLButtonElement>("play-demo");
const viewerMount = requireElement<HTMLElement>("viewer-mount");
const coverArt = requireElement<HTMLImageElement>("cover-art");
const coverFallback = requireElement<HTMLElement>("cover-fallback");
const sourceBadge = requireElement<HTMLElement>("source-badge");
const trackTitle = requireElement<HTMLElement>("track-title");
const trackArtist = requireElement<HTMLElement>("track-artist");
const trackCharter = requireElement<HTMLElement>("track-charter");
const difficultyPills = requireElement<HTMLUListElement>("difficulty-pills");
const sourceStatus = requireElement<HTMLElement>("source-status");
const dropzone = requireElement<HTMLElement>("dropzone");
const chartFileInput = requireElement<HTMLInputElement>("chart-file");
const audioFileInput = requireElement<HTMLInputElement>("audio-file");
const fileSelection = requireElement<HTMLElement>("file-selection");
const urlForm = requireElement<HTMLFormElement>("url-form");
const chartUrlInput = requireElement<HTMLInputElement>("chart-url");
const audioUrlInput = requireElement<HTMLInputElement>("audio-url");
const siteAlert = requireElement<HTMLElement>("site-alert");

let viewer: Viewer | null = null;
let activeSource: SourceKind = "demo";
let pendingChartFile: File | null = null;
let pendingAudioFile: File | null = null;
let pendingDemoPlay = false;

const errorMessage = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);

const showAlert = (message: string | null): void => {
  if (!message) {
    siteAlert.hidden = true;
    siteAlert.textContent = "";
    return;
  }
  siteAlert.hidden = false;
  siteAlert.textContent = message;
};

const setStatus = (message: string, state?: "loading" | "ready" | "error"): void => {
  sourceStatus.textContent = message;
  if (state) {
    sourceStatus.dataset.state = state;
  } else {
    delete sourceStatus.dataset.state;
  }
};

const updateDemoButton = (): void => {
  const playing = activeSource === "demo" && viewer?.state === "playing";
  playDemoButton.textContent = playing ? "Pause demo" : "Play demo";
  playDemoButton.setAttribute("aria-pressed", String(playing));
};

const setActivePill = (slot: number): void => {
  for (const pill of difficultyPills.querySelectorAll<HTMLElement>(".pill")) {
    pill.classList.toggle("is-active", Number(pill.dataset.slot) === slot);
  }
};

const renderPills = (difficulties: readonly ViewerDifficulty[], activeSlot: number): void => {
  difficultyPills.replaceChildren();
  for (const difficulty of difficulties) {
    const item = document.createElement("li");
    item.className = "pill";
    item.dataset.slot = String(difficulty.slot);
    item.textContent =
      difficulty.rating > 0 ? `${difficulty.label} · ${difficulty.rating}` : difficulty.label;
    difficultyPills.append(item);
  }
  setActivePill(activeSlot);
};

const syncCover = (source: SourceKind): void => {
  const isDemo = source === "demo";
  coverArt.hidden = !isDemo;
  coverFallback.hidden = isDemo;
  if (isDemo) {
    coverArt.src = DEMO.cover;
  }
};

const loadSource = (options: ViewerOptions, source: SourceKind, loadingTitle: string): void => {
  if (source !== "demo") {
    pendingDemoPlay = false;
  }
  showAlert(null);
  if (viewer) {
    viewer.destroy();
    viewer = null;
  }
  activeSource = source;
  syncCover(source);
  sourceBadge.textContent = SOURCE_LABELS[source];
  trackTitle.textContent = loadingTitle;
  trackArtist.textContent = "";
  trackCharter.textContent = "";
  difficultyPills.replaceChildren();
  viewerMount.dataset.state = "loading";
  setStatus("Loading chart and audio...", "loading");
  updateDemoButton();

  let next: Viewer;
  try {
    next = createViewer(viewerMount, { ...options, controls: true });
  } catch (error) {
    const message = errorMessage(error);
    showAlert(message);
    setStatus(message, "error");
    viewerMount.dataset.state = "error";
    updateDemoButton();
    return;
  }
  viewer = next;

  next.on("ready", (event) => {
    if (viewer !== next) return;
    const metadata = event.timeline.metadata;
    syncCover(source);
    sourceBadge.textContent = SOURCE_LABELS[source];
    trackTitle.textContent = metadata.title || "Untitled chart";
    trackArtist.textContent = metadata.artist || "Unknown artist";
    trackCharter.textContent = metadata.charter ? `Chart by ${metadata.charter}` : "";
    renderPills(event.difficulties, event.difficulty.slot);
    viewerMount.dataset.state = "ready";
    setStatus(`Ready · ${event.difficulty.label}`, "ready");
    updateDemoButton();
    if (pendingDemoPlay) {
      pendingDemoPlay = false;
      void next.play().catch((error: unknown) => {
        const message = errorMessage(error);
        showAlert(message);
        setStatus(message, "error");
      });
    }
  });

  next.on("difficultychange", (event) => {
    if (viewer !== next) return;
    setActivePill(event.difficulty.slot);
    setStatus(`Ready · ${event.difficulty.label}`, "ready");
  });

  next.on("play", () => {
    if (viewer === next) updateDemoButton();
  });
  next.on("pause", () => {
    if (viewer === next) updateDemoButton();
  });
  next.on("ended", () => {
    if (viewer === next) updateDemoButton();
  });
  next.on("error", (event) => {
    if (viewer !== next) return;
    showAlert(event.error.message);
    setStatus(event.error.message, "error");
    viewerMount.dataset.state = "error";
    updateDemoButton();
  });

  next.ready.catch((error: unknown) => {
    if (viewer !== next) return;
    const message = errorMessage(error);
    showAlert(message);
    setStatus(message, "error");
    viewerMount.dataset.state = "error";
    updateDemoButton();
  });
};

const loadDemo = (): void => {
  loadSource({ chart: DEMO.chart, audio: DEMO.audio }, "demo", "Loading Nebula Runner...");
};

const updateFileSelection = (): void => {
  const parts: string[] = [];
  if (pendingChartFile) parts.push(`Chart: ${pendingChartFile.name}`);
  if (pendingAudioFile) parts.push(`Audio: ${pendingAudioFile.name}`);
  fileSelection.textContent = parts.length > 0 ? parts.join(" · ") : "No files selected";
};

const loadLocalFiles = (chart: File, audio: File): void => {
  loadSource({ chart, audio }, "local", `Loading ${chart.name}...`);
};

const maybeLoadLocal = (): void => {
  if (!pendingChartFile || !pendingAudioFile) return;
  showAlert(null);
  loadLocalFiles(pendingChartFile, pendingAudioFile);
};

const isAudioFile = (file: File): boolean =>
  file.type.startsWith("audio/") || /\.(mp3|ogg|wav|flac|m4a|aac|opus)$/i.test(file.name);

const isChartFile = (file: File): boolean => /\.srtb$/i.test(file.name);

chartFileInput.addEventListener("change", () => {
  const file = chartFileInput.files?.[0] ?? null;
  if (file && !isChartFile(file)) {
    showAlert("Chart files must use the .srtb extension.");
    chartFileInput.value = "";
    return;
  }
  pendingChartFile = file;
  if (file) showAlert(null);
  updateFileSelection();
  if (file) maybeLoadLocal();
});

audioFileInput.addEventListener("change", () => {
  const file = audioFileInput.files?.[0] ?? null;
  pendingAudioFile = file;
  if (file) showAlert(null);
  updateFileSelection();
  if (file) maybeLoadLocal();
});

dropzone.addEventListener("dragover", (event) => {
  event.preventDefault();
  if (event.dataTransfer) event.dataTransfer.dropEffect = "copy";
  dropzone.classList.add("is-dragover");
});

dropzone.addEventListener("dragleave", (event) => {
  const related = event.relatedTarget;
  if (related instanceof Node && dropzone.contains(related)) return;
  dropzone.classList.remove("is-dragover");
});

dropzone.addEventListener("drop", (event) => {
  event.preventDefault();
  dropzone.classList.remove("is-dragover");
  const files = Array.from(event.dataTransfer?.files ?? []);
  if (files.length === 0) return;

  let chart: File | null = null;
  let audio: File | null = null;
  const unsupported: string[] = [];
  for (const file of files) {
    if (!chart && isChartFile(file)) {
      chart = file;
    } else if (!audio && isAudioFile(file)) {
      audio = file;
    } else {
      unsupported.push(file.name);
    }
  }
  if (chart) pendingChartFile = chart;
  if (audio) pendingAudioFile = audio;
  updateFileSelection();
  if (unsupported.length > 0) {
    showAlert(`Unsupported file${unsupported.length === 1 ? "" : "s"}: ${unsupported.join(", ")}`);
  } else if (!pendingChartFile || !pendingAudioFile) {
    showAlert("Add both an .srtb chart and an audio file to preview.");
  } else {
    maybeLoadLocal();
  }
});

const loadFromUrls = (chart: string, audio: string): void => {
  loadSource({ chart, audio }, "url", "Loading from URLs...");
};

urlForm.addEventListener("submit", (event) => {
  event.preventDefault();
  const chart = chartUrlInput.value.trim();
  const audio = audioUrlInput.value.trim();
  if (!chart || !audio) {
    showAlert("Enter both a chart URL and an audio URL.");
    return;
  }
  loadFromUrls(chart, audio);
});

playDemoButton.addEventListener("click", () => {
  const demoSection = document.getElementById("demo");
  demoSection?.scrollIntoView({ behavior: "smooth", block: "center" });
  if (activeSource === "demo" && viewer && viewerMount.dataset.state === "ready") {
    if (viewer.state === "playing") {
      viewer.pause();
      updateDemoButton();
      return;
    }
    void viewer.play().catch((error: unknown) => {
      const message = errorMessage(error);
      showAlert(message);
      setStatus(message, "error");
    });
    return;
  }
  pendingDemoPlay = true;
  loadDemo();
});

window.addEventListener(
  "pagehide",
  () => {
    viewer?.destroy();
    viewer = null;
  },
  { once: true },
);

updateFileSelection();
updateDemoButton();

const params = new URLSearchParams(window.location.search);
const chartParam = params.get("chart");
const audioParam = params.get("audio");
if (chartParam) chartUrlInput.value = chartParam;
if (audioParam) audioUrlInput.value = audioParam;
if (chartParam && audioParam) {
  loadFromUrls(chartParam, audioParam);
} else {
  loadDemo();
  if (chartParam || audioParam) {
    showAlert("Provide both chart and audio URL parameters. Loading the demo instead.");
  }
}
