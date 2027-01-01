/// <reference lib="dom" />

import { expect, test, type Page } from "@playwright/test";

import { supportsAudioPlayback } from "./support";

const waitForViewerReady = async (page: Page, query = ""): Promise<void> => {
  await page.goto(`/viewer.html${query}`);
  await page.waitForFunction(() => document.body.dataset.ready === "true");
};

const shadowMetrics = async (page: Page) =>
  page.evaluate(() => {
    const host = document.querySelector<HTMLElement>(".spinxd-viewer");
    const root = host?.shadowRoot;
    if (!root) throw new Error("viewer shadow root missing");
    const rect = (selector: string) => {
      const element = root.querySelector<Element>(selector);
      if (!element) throw new Error(`missing ${selector}`);
      const box = element.getBoundingClientRect();
      return {
        x: box.x,
        y: box.y,
        width: box.width,
        height: box.height,
        right: box.right,
        bottom: box.bottom,
      };
    };
    const styleValue = (selector: string, property: string): string => {
      const element = root.querySelector<Element>(selector);
      if (!element) throw new Error(`missing ${selector}`);
      return getComputedStyle(element).getPropertyValue(property);
    };
    return {
      root: rect(".spinxd-root"),
      stage: rect(".spinxd-stage"),
      controls: rect('[data-testid="viewer-controls"]'),
      scrub: rect('[data-testid="viewer-scrub"]'),
      play: rect('[data-testid="viewer-play"]'),
      playLabel: rect(".spinxd-play-label"),
      restart: rect('[data-testid="viewer-restart"]'),
      mute: rect('[data-testid="viewer-mute"]'),
      speed: rect('[data-testid="viewer-speed"]'),
      difficulty: rect('[data-testid="viewer-difficulty"]'),
      volumeSlider: rect('[data-testid="viewer-volume"]'),
      volumePopoverVisibility: styleValue(".spinxd-volume-popover", "visibility"),
      volumePanel: rect(".spinxd-volume-panel"),
      trackCard: rect('[data-testid="viewer-track-card"]'),
      trackCardDisplay: styleValue('[data-testid="viewer-track-card"]', "display"),
      statusHidden: root.querySelector('[data-testid="viewer-status"]')?.hasAttribute("hidden"),
      errorHidden: root.querySelector('[data-testid="viewer-error"]')?.hasAttribute("hidden"),
      documentOverflow: document.documentElement.scrollWidth - window.innerWidth,
    };
  });

test("desktop chrome shows metadata and keeps the transport button stable", async ({ page }) => {
  const audioAvailable = await supportsAudioPlayback(page);
  await page.setViewportSize({ width: 1280, height: 900 });
  await waitForViewerReady(page);

  const rootStyle = await page.evaluate(() => {
    const host = document.querySelector<HTMLElement>(".spinxd-viewer");
    const root = host?.shadowRoot?.querySelector<HTMLElement>(".spinxd-root");
    if (!root) throw new Error("root missing");
    const style = getComputedStyle(root);
    return { borderRadius: style.borderRadius, fontFamily: style.fontFamily };
  });
  expect(rootStyle.borderRadius).toBe("28px");
  expect(rootStyle.fontFamily).toContain("Archivo");

  await expect(page.getByTestId("viewer-track-card")).toBeVisible();
  await expect(page.getByTestId("viewer-track-title")).toHaveText("Sixfold");
  await expect(page.getByTestId("viewer-track-artist")).toHaveText("Fixture Ensemble");
  await expect(page.getByTestId("viewer-track-mapper")).toHaveText("Mapped by SpinXD Viewer Tests");
  await expect(page.getByTestId("viewer-track-duration")).toHaveText("0:21");
  await expect(page.getByTestId("viewer-status")).toBeHidden();
  await expect(page.getByTestId("viewer-error")).toBeHidden();
  expect(await page.locator(".proto-ended, .spinxd-ended, .spinxd-status-chip").count()).toBe(0);

  const paused = await shadowMetrics(page);
  expect(paused.trackCard.x).toBeGreaterThanOrEqual(paused.stage.x);
  expect(paused.trackCard.y).toBeGreaterThanOrEqual(paused.stage.y);
  expect(paused.trackCard.width).toBeLessThanOrEqual(262);

  if (audioAvailable) {
    await page.getByTestId("viewer-play").click();
    await expect(page.getByTestId("viewer-play")).toHaveText("Pause");
    const playing = await shadowMetrics(page);
    expect(playing.play.width).toBeCloseTo(paused.play.width, 1);
    expect(playing.playLabel.x + playing.playLabel.width / 2).toBeCloseTo(
      paused.playLabel.x + paused.playLabel.width / 2,
      1,
    );
    await page.getByTestId("viewer-play").click();
    await expect(page.getByTestId("viewer-play")).toHaveText("Play");
  }

  await waitForViewerReady(page, "?controls=0");
  await expect(page.getByTestId("viewer-controls")).toHaveCount(0);
  await expect(page.getByTestId("viewer-track-card")).toBeVisible();
  await expect(page.getByTestId("viewer-track-title")).toHaveText("Sixfold");
});

test("custom listboxes open above the controls bar and support keyboard selection", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await waitForViewerReady(page);

  const speedTrigger = page.getByTestId("viewer-speed");
  await speedTrigger.focus();
  await page.keyboard.press("ArrowDown");
  const speedMenu = page.getByTestId("viewer-speed-menu");
  await expect(speedMenu).toBeVisible();
  const focusedOption = await page.evaluate(() => {
    const host = document.querySelector<HTMLElement>(".spinxd-viewer");
    return host?.shadowRoot?.activeElement?.textContent?.trim() ?? null;
  });
  expect(focusedOption).toBe("1x");
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  await expect(speedTrigger).toHaveAttribute("aria-label", "Playback speed: 1.25x");
  await expect(speedTrigger).toHaveAttribute("data-value", "1.25");
  expect(
    await page.evaluate(() => {
      const viewer = (
        window as unknown as {
          spinxdViewer?: { playbackRate: number };
        }
      ).spinxdViewer;
      return viewer?.playbackRate;
    }),
  ).toBe(1.25);

  const difficultyTrigger = page.getByTestId("viewer-difficulty");
  await difficultyTrigger.click();
  const difficultyMenu = page.getByTestId("viewer-difficulty-menu");
  await expect(difficultyMenu).toBeVisible();
  await expect(difficultyMenu.locator(".spinxd-select-option-label")).toHaveText([
    "Hard",
    "Expert",
    "XD",
    "RemiXD",
  ]);
  await expect(difficultyMenu.locator(".spinxd-select-option-meta")).toHaveText([
    "14",
    "27",
    "45",
    "58",
  ]);
  const metrics = await shadowMetrics(page);
  expect(metrics.difficulty.width).toBeCloseTo(132, 0);
  const menuBox = await difficultyMenu.boundingBox();
  expect(menuBox).not.toBeNull();
  expect(menuBox!.y + menuBox!.height).toBeLessThanOrEqual(metrics.controls.y - 4);
  expect(menuBox!.y).toBeGreaterThanOrEqual(metrics.stage.y);

  await page.keyboard.press("Escape");
  await expect(difficultyMenu).toBeHidden();
  expect(
    await page.evaluate(() => {
      const host = document.querySelector<HTMLElement>(".spinxd-viewer");
      return host?.shadowRoot?.activeElement?.getAttribute("data-testid");
    }),
  ).toBe("viewer-difficulty");

  await difficultyTrigger.click();
  await difficultyMenu.locator('[data-value="3"]').click();
  await expect(difficultyTrigger).toHaveText("Expert (27)");
  await expect(difficultyTrigger).toHaveAttribute("aria-label", "Difficulty: Expert, rating 27");
  await expect(difficultyTrigger).toHaveAttribute("data-value", "3");
  expect((await shadowMetrics(page)).difficulty.width).toBeCloseTo(metrics.difficulty.width, 1);
  expect(
    await page.evaluate(() => {
      const viewer = (
        window as unknown as {
          spinxdViewer?: { difficulty: { label: string } | null };
        }
      ).spinxdViewer;
      return viewer?.difficulty?.label;
    }),
  ).toBe("Expert");

  await difficultyTrigger.click();
  await expect(difficultyMenu).toBeVisible();
  await page.locator("#viewer-page-status").click();
  await expect(difficultyMenu).toBeHidden();
});

test("single-difficulty charts keep a disabled difficulty selector visible", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await waitForViewerReady(page, "?single=1");

  const field = page.getByTestId("viewer-difficulty-field");
  const trigger = page.getByTestId("viewer-difficulty");
  const menu = page.getByTestId("viewer-difficulty-menu");
  await expect(field).toBeVisible();
  await expect(trigger).toBeVisible();
  await expect(trigger).toBeDisabled();
  await expect(trigger).toHaveText("Hard (14)");
  await expect(trigger).toHaveAttribute("data-value", "2");
  await expect(trigger).toHaveAttribute("aria-label", "Difficulty: Hard, rating 14");
  await expect(trigger).toHaveCSS("color", "rgb(166, 171, 196)");
  await expect(trigger).toHaveCSS("cursor", "default");

  await trigger.evaluate((element) => {
    const button = element as HTMLButtonElement;
    button.focus();
    button.click();
    button.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true }));
  });
  await expect(menu).toBeHidden();
  expect(
    await page.evaluate(() => {
      const host = document.querySelector<HTMLElement>(".spinxd-viewer");
      return host?.shadowRoot?.activeElement?.getAttribute("data-testid");
    }),
  ).not.toBe("viewer-difficulty");

  await page.setViewportSize({ width: 320, height: 640 });
  await page.waitForTimeout(150);
  const narrow = await shadowMetrics(page);
  expect(narrow.difficulty.width).toBeGreaterThanOrEqual(82);
  expect(narrow.difficulty.width).toBeLessThanOrEqual(132.5);
  expect(narrow.documentOverflow).toBeLessThanOrEqual(1);
  await expect(field).toBeVisible();
});

test("desktop volume popover and mobile inline volume are easy to target", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await waitForViewerReady(page);

  const popover = page.locator(".spinxd-volume-popover");
  await expect(popover).toHaveCSS("visibility", "hidden");
  await page.getByTestId("viewer-mute").hover();
  await expect(popover).toHaveCSS("visibility", "visible");
  await expect
    .poll(async () => {
      const desktop = await shadowMetrics(page);
      return desktop.controls.y - desktop.volumePanel.bottom;
    })
    .toBeGreaterThanOrEqual(4);

  await page.getByTestId("viewer-volume").evaluate((element) => {
    const input = element as HTMLInputElement;
    input.value = "0.35";
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await expect(page.getByTestId("viewer-volume-value")).toHaveText("35%");
  await expect(page.getByTestId("viewer-volume")).toHaveAttribute("aria-valuetext", "35%");
  expect(
    await page.evaluate(() => {
      const viewer = (
        window as unknown as {
          spinxdViewer?: { volume: number };
        }
      ).spinxdViewer;
      return viewer?.volume;
    }),
  ).toBeCloseTo(0.35, 2);

  await page.getByTestId("viewer-mute").click();
  await expect(page.getByTestId("viewer-mute")).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByTestId("viewer-mute")).toHaveAttribute("aria-label", "Unmute");
  await expect
    .poll(() =>
      page.getByTestId("viewer-mute").evaluate((element) => {
        const style = getComputedStyle(element);
        return { background: style.backgroundColor, color: style.color };
      }),
    )
    .toEqual({ background: "rgb(85, 173, 255)", color: "rgb(9, 11, 20)" });
  await page.getByTestId("viewer-mute").click();
  await expect(page.getByTestId("viewer-mute")).toHaveAttribute("aria-pressed", "false");

  await page.getByTestId("viewer-mute").focus();
  await page.keyboard.press("Tab");
  const focusedSlider = await page.evaluate(() => {
    const host = document.querySelector<HTMLElement>(".spinxd-viewer");
    return host?.shadowRoot?.activeElement?.getAttribute("data-testid");
  });
  expect(focusedSlider).toBe("viewer-volume");
  await expect(popover).toHaveCSS("visibility", "visible");

  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(150);
  const mobile = await shadowMetrics(page);
  expect(mobile.volumeSlider.width).toBeGreaterThan(140);
  expect(mobile.volumePopoverVisibility).toBe("visible");
  expect(mobile.play.width).toBeGreaterThanOrEqual(88);
  expect(mobile.play.height).toBeGreaterThanOrEqual(44);
  expect(mobile.restart.width).toBeGreaterThanOrEqual(44);
  expect(mobile.mute.width).toBeGreaterThanOrEqual(44);
  expect(mobile.trackCard.x - mobile.stage.x).toBeCloseTo(10, 0);
  expect(mobile.stage.right - mobile.trackCard.right).toBeCloseTo(10, 0);
  expect(mobile.trackCardDisplay).toBe("grid");
  expect(mobile.documentOverflow).toBeLessThanOrEqual(1);
});

test("container breakpoints stay readable from desktop down to 320px", async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 800 });
  await waitForViewerReady(page);

  const desktop = await shadowMetrics(page);
  expect(desktop.controls.height).toBeLessThan(80);
  expect(desktop.speed.y).toBeCloseTo(desktop.play.y, 0);
  expect(desktop.difficulty.width).toBeCloseTo(132, 0);

  await page.setViewportSize({ width: 700, height: 800 });
  await page.waitForTimeout(150);
  const tablet = await shadowMetrics(page);
  expect(tablet.controls.height).toBeGreaterThanOrEqual(110);
  expect(tablet.controls.height).toBeLessThan(135);
  expect(tablet.difficulty.y).toBeGreaterThan(tablet.play.y + 20);
  expect(tablet.difficulty.width).toBeCloseTo(132, 0);

  await page.setViewportSize({ width: 480, height: 800 });
  await page.waitForTimeout(150);
  const phone = await shadowMetrics(page);
  expect(phone.controls.height).toBeGreaterThanOrEqual(160);
  expect(phone.scrub.width).toBeGreaterThan(phone.controls.width * 0.45);
  expect(phone.difficulty.width).toBeLessThanOrEqual(132.5);
  expect(phone.trackCard.x - phone.stage.x).toBeCloseTo(10, 0);
  await expect(page.getByTestId("viewer-track-title")).toHaveText("Sixfold");

  await page.setViewportSize({ width: 320, height: 640 });
  await page.waitForTimeout(150);
  const narrow = await shadowMetrics(page);
  expect(narrow.play.width).toBeCloseTo(44, 0);
  expect(narrow.scrub.width).toBeGreaterThan(120);
  expect(narrow.difficulty.width).toBeGreaterThanOrEqual(82);
  expect(narrow.difficulty.width).toBeLessThanOrEqual(132.5);
  expect(narrow.speed.width).toBeCloseTo(70, 0);
  await expect(page.getByTestId("viewer-difficulty")).toHaveAttribute(
    "aria-label",
    /Difficulty: \w+, rating \d+/,
  );
  expect(narrow.documentOverflow).toBeLessThanOrEqual(1);
});

test("error states fit and reduced motion disables chrome motion", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 640 });
  await page.goto("/viewer.html?error=chart");
  await page.waitForFunction(() => typeof document.body.dataset.error === "string");
  await expect(page.getByTestId("viewer-error")).toBeVisible();
  await expect(page.getByTestId("viewer-error")).toContainText("Invalid chart data");
  await expect(page.getByTestId("viewer-controls")).toHaveCount(0);
  await expect(page.getByTestId("viewer-track-card")).toBeHidden();
  const errorLayout = await page.evaluate(() => {
    const host = document.querySelector<HTMLElement>(".spinxd-viewer");
    const root = host?.shadowRoot;
    const layer = root?.querySelector<HTMLElement>('[data-testid="viewer-error"]');
    const card = layer?.querySelector<HTMLElement>(".spinxd-error-card");
    if (!layer || !card) throw new Error("error card missing");
    const layerBox = layer.getBoundingClientRect();
    const cardBox = card.getBoundingClientRect();
    return {
      fitsWidth: cardBox.left >= layerBox.left - 0.5 && cardBox.right <= layerBox.right + 0.5,
      scrollable: layer.scrollHeight >= layer.clientHeight,
    };
  });
  expect(errorLayout.fitsWidth).toBe(true);
  expect(errorLayout.scrollable).toBe(true);

  await waitForViewerReady(page);
  await page.emulateMedia({ reducedMotion: "reduce" });
  const reduced = await page.evaluate(() => {
    const host = document.querySelector<HTMLElement>(".spinxd-viewer");
    const root = host?.shadowRoot;
    const fan = root?.querySelector<HTMLElement>(".spinxd-loader-fan");
    const play = root?.querySelector<HTMLElement>('[data-testid="viewer-play"]');
    if (!fan || !play) throw new Error("controls missing");
    return {
      fanAnimation: Number.parseFloat(getComputedStyle(fan).animationDuration),
      playTransition: Number.parseFloat(getComputedStyle(play).transitionDuration),
    };
  });
  expect(reduced.fanAnimation).toBeLessThan(0.01);
  expect(reduced.playTransition).toBeLessThan(0.01);
});

test("ended state switches to Replay without an ended bubble", async ({ page }) => {
  if (!(await supportsAudioPlayback(page))) {
    test.skip(true, "Web Audio playback is unavailable in this browser");
    return;
  }
  await page.setViewportSize({ width: 1024, height: 800 });
  await waitForViewerReady(page);
  const paused = await shadowMetrics(page);
  const duration = await page.evaluate(() => {
    const viewer = (
      window as unknown as {
        spinxdViewer?: { duration: number; seek(time: number): void; play(): Promise<void> };
      }
    ).spinxdViewer;
    if (!viewer) throw new Error("viewer missing");
    viewer.seek(Math.max(0, viewer.duration - 0.4));
    return viewer.duration;
  });
  await page.getByTestId("viewer-play").click();
  await page.waitForFunction(() => {
    const viewer = (
      window as unknown as {
        spinxdViewer?: { state: string };
      }
    ).spinxdViewer;
    return viewer?.state === "ended";
  });
  await expect(page.getByTestId("viewer-play")).toHaveText("Replay");
  await expect(page.getByTestId("viewer-play")).toHaveAttribute("aria-label", "Replay");
  await expect(page.getByTestId("viewer-current-time")).toHaveText("0:21");
  await expect(page.getByTestId("viewer-track-card")).toBeVisible();
  const ended = await shadowMetrics(page);
  expect(ended.play.width).toBeCloseTo(paused.play.width, 1);
  expect(ended.playLabel.x + ended.playLabel.width / 2).toBeCloseTo(
    paused.playLabel.x + paused.playLabel.width / 2,
    1,
  );
  expect(await page.locator(".proto-ended, .spinxd-ended").count()).toBe(0);
  expect(duration).toBeGreaterThan(0);
});
