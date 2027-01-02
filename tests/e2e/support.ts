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
