/// <reference lib="dom" />

import type { Page } from "@playwright/test";

const audioPlaybackByBrowser = new WeakMap<object, Promise<boolean>>();

const probeAudioPlayback = async (page: Page): Promise<boolean> => {
  await page.setContent('<button id="audio-probe" type="button">probe</button>');
  await page.evaluate(() => {
    const result = window as unknown as { __audioProbe?: boolean | undefined };
    result.__audioProbe = undefined;
    const button = document.getElementById("audio-probe");
    button?.addEventListener("click", () => {
      let context: AudioContext;
      try {
        context = new AudioContext();
      } catch {
        result.__audioProbe = false;
        return;
      }
      let settled = false;
      const finish = (available: boolean): void => {
        if (settled) return;
        settled = true;
        result.__audioProbe = available;
        void context.close().catch(() => undefined);
      };
      window.setTimeout(() => finish(false), 800);
      try {
        void context
          .resume()
          .then(() => finish(context.state === "running"))
          .catch(() => finish(false));
      } catch {
        finish(false);
      }
    });
  });
  await page.click("#audio-probe");
  await page.waitForFunction(
    () => (window as unknown as { __audioProbe?: boolean | undefined }).__audioProbe !== undefined,
    null,
    { timeout: 5000 },
  );
  return page.evaluate(
    () => (window as unknown as { __audioProbe?: boolean | undefined }).__audioProbe === true,
  );
};

export const supportsAudioPlayback = async (page: Page): Promise<boolean> => {
  const browser = page.context().browser();
  if (!browser) return probeAudioPlayback(page);
  const cached = audioPlaybackByBrowser.get(browser);
  if (cached) return cached;
  const probe = probeAudioPlayback(page);
  audioPlaybackByBrowser.set(browser, probe);
  return probe;
};

export interface WorkerProbeState {
  created: number;
  terminated: number;
}

declare global {
  interface Window {
    __workerProbe?: WorkerProbeState;
    __viewerGainNodes?: GainNode[];
  }
}

export const trackViewerGainNodes = async (page: Page): Promise<void> => {
  await page.addInitScript(() => {
    const nodes: GainNode[] = [];
    window.__viewerGainNodes = nodes;
    if (typeof AudioContext === "undefined") return;
    // eslint-disable-next-line @typescript-eslint/unbound-method
    const originalCreateGain = AudioContext.prototype.createGain;
    AudioContext.prototype.createGain = function (this: AudioContext): GainNode {
      const node = originalCreateGain.call(this);
      nodes.push(node);
      return node;
    };
  });
};

export const latestViewerGain = (page: Page): Promise<number | null> =>
  page.evaluate(() => {
    const nodes = window.__viewerGainNodes ?? [];
    const node = nodes[nodes.length - 1];
    return node ? node.gain.value : null;
  });

export const installHangingWorker = async (page: Page): Promise<void> => {
  await page.addInitScript(() => {
    const state: WorkerProbeState = { created: 0, terminated: 0 };
    window.__workerProbe = state;
    class HangingWorker {
      onmessage: ((event: MessageEvent) => void) | null = null;
      onerror: ((event: ErrorEvent) => void) | null = null;
      onmessageerror: ((event: MessageEvent) => void) | null = null;

      constructor() {
        state.created += 1;
      }

      addEventListener(): void {}
      postMessage(): void {}
      terminate(): void {
        state.terminated += 1;
      }
    }
    Object.defineProperty(window, "Worker", {
      configurable: true,
      writable: true,
      value: HangingWorker,
    });
  });
};

export const chooseViewerOption = async (
  page: Page,
  triggerTestId: string,
  value: string,
): Promise<void> => {
  const menuTestId = `${triggerTestId}-menu`;
  await page.getByTestId(triggerTestId).click();
  await page.getByTestId(menuTestId).locator(`[data-value="${value}"]`).click();
};

export const viewerOptionLabels = async (page: Page, triggerTestId: string): Promise<string[]> => {
  const menuTestId = `${triggerTestId}-menu`;
  await page.getByTestId(triggerTestId).click();
  const labels = await page
    .getByTestId(menuTestId)
    .locator(".spinxd-select-option-label")
    .allTextContents();
  await page.keyboard.press("Escape");
  return labels;
};
