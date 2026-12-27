/// <reference lib="dom" />

import { expect, test, type Page } from "@playwright/test";

import { supportsAudioPlayback } from "./support";

const setScrub = async (page: Page, value: number): Promise<void> => {
  await page.locator("[data-testid='scrub']").evaluate((element, nextValue) => {
    const input = element as HTMLInputElement;
    input.value = String(nextValue);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  }, value);
};

test("scene harness loads the fixture canvas and scrubs", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));

  await page.goto("/harness.html");
  await expect(page.getByTestId("status")).toContainText("shared Timeline v1");
  await expect(page.getByTestId("status")).toContainText("Tempo Garden");
  await expect(page.getByTestId("error")).toBeHidden();

  const canvas = page.getByTestId("scene-canvas");
  await expect(canvas).toBeVisible();
  const box = await canvas.boundingBox();
  expect(box?.width ?? 0).toBeGreaterThan(100);
  expect(box?.height ?? 0).toBeGreaterThan(100);
  expect(await canvas.evaluate((element) => (element as HTMLCanvasElement).width)).toBeGreaterThan(
    0,
  );

  await setScrub(page, 3.25);
  await expect(page.getByTestId("current-time")).toHaveText("3.25");
  expect(errors).toEqual([]);
});

test("scrubbing is deterministic and does not accumulate frame time", async ({ page }) => {
  await page.goto("/harness.html");
  await expect(page.getByTestId("status")).toContainText("Tempo Garden");
  const canvas = page.getByTestId("scene-canvas");

  await setScrub(page, 3.25);
  const first = await canvas.screenshot();

  await setScrub(page, 7.75);
  const middle = await canvas.screenshot();
  expect(middle.equals(first)).toBe(false);

  await setScrub(page, 3.25);
  const second = await canvas.screenshot();
  expect(second.equals(first)).toBe(true);

  await page.waitForTimeout(150);
  const later = await canvas.screenshot();
  expect(later.equals(first)).toBe(true);
});

test("harness switches to the advanced fixture and scrubs all note types", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));

  await page.goto("/harness.html?fixture=all-notes");
  await expect(page.getByTestId("status")).toContainText("shared Timeline v1");
  await expect(page.getByTestId("status")).toContainText("Synthetic Circuit");
  await expect(page.getByTestId("fixture")).toHaveValue("all-notes");
  await expect(page.getByTestId("error")).toBeHidden();

  const canvas = page.getByTestId("scene-canvas");
  await expect(canvas).toBeVisible();

  await setScrub(page, 4.4);
  await expect(page.getByTestId("current-time")).toHaveText("4.40");
  const first = await canvas.screenshot();

  await setScrub(page, 2.7);
  const middle = await canvas.screenshot();
  expect(middle.equals(first)).toBe(false);

  await setScrub(page, 4.4);
  const second = await canvas.screenshot();
  expect(second.equals(first)).toBe(true);

  await page.getByTestId("fixture").selectOption("timing-changes");
  await expect(page.getByTestId("status")).toContainText("Tempo Garden");
  await expect(page.getByTestId("fixture")).toHaveValue("timing-changes");
  await expect(page.getByTestId("current-time")).toHaveText("0.00");
  expect(errors).toEqual([]);
});

test("dense readability fixture loads and scrubs deterministically", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));

  await page.goto("/harness.html?fixture=dense-notes");
  await expect(page.getByTestId("status")).toContainText("shared Timeline v1");
  await expect(page.getByTestId("status")).toContainText("Stress Bloom");
  await expect(page.getByTestId("fixture")).toHaveValue("dense-notes");
  await expect(page.getByTestId("error")).toBeHidden();

  const canvas = page.getByTestId("scene-canvas");
  await expect(canvas).toBeVisible();

  await setScrub(page, 5.5);
  await expect(page.getByTestId("current-time")).toHaveText("5.50");
  const first = await canvas.screenshot();

  await setScrub(page, 10.5);
  const middle = await canvas.screenshot();
  expect(middle.equals(first)).toBe(false);

  await setScrub(page, 5.5);
  const second = await canvas.screenshot();
  expect(second.equals(first)).toBe(true);
  expect(errors).toEqual([]);
});

test("dense fixture scrubs across the full chart without errors", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));

  await page.goto("/harness.html?fixture=dense-notes");
  await expect(page.getByTestId("status")).toContainText("Stress Bloom");
  const canvas = page.getByTestId("scene-canvas");
  await setScrub(page, 5.5);
  const baseline = await canvas.screenshot();

  const total = Number(await page.getByTestId("scrub").getAttribute("max"));
  expect(total).toBeGreaterThan(10);
  for (let time = 0; time <= total; time += 0.5) {
    await setScrub(page, Number(time.toFixed(2)));
  }
  await setScrub(page, total);
  await setScrub(page, 5.5);
  expect((await canvas.screenshot()).equals(baseline)).toBe(true);
  expect(errors).toEqual([]);
});

test("resizing the viewport updates the canvas backing size", async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 700 });
  await page.goto("/harness.html");
  await expect(page.getByTestId("status")).toContainText("Tempo Garden");

  const canvas = page.getByTestId("scene-canvas");
  const initial = await canvas.evaluate((element) => {
    const node = element as HTMLCanvasElement;
    return {
      clientWidth: node.clientWidth,
      clientHeight: node.clientHeight,
      width: node.width,
      height: node.height,
      dpr: window.devicePixelRatio,
    };
  });
  expect(initial.width).toBe(Math.max(1, Math.round(initial.clientWidth * initial.dpr)));
  expect(initial.height).toBe(Math.max(1, Math.round(initial.clientHeight * initial.dpr)));

  await page.setViewportSize({ width: 760, height: 540 });
  await expect
    .poll(async () =>
      canvas.evaluate((element) => {
        const node = element as HTMLCanvasElement;
        return node.width === Math.max(1, Math.round(node.clientWidth * window.devicePixelRatio));
      }),
    )
    .toBe(true);
});

test("audio playback advances harness time and pause stops it", async ({ page }) => {
  if (!(await supportsAudioPlayback(page))) {
    test.skip(true, "Web Audio playback is unavailable in this browser");
    return;
  }
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));

  await page.goto("/harness.html");
  await expect(page.getByTestId("status")).toContainText("Tempo Garden");

  const play = page.getByTestId("play");
  await expect(play).toHaveText("Play");
  await play.click();
  await expect(play).toHaveText("Pause");

  await expect
    .poll(async () => Number(await page.getByTestId("current-time").textContent()), {
      timeout: 5000,
    })
    .toBeGreaterThan(0.1);

  const first = Number(await page.getByTestId("current-time").textContent());
  await page.waitForTimeout(250);
  const second = Number(await page.getByTestId("current-time").textContent());
  expect(second).toBeGreaterThan(first);

  await play.click();
  await expect(play).toHaveText("Play");
  const paused = Number(await page.getByTestId("current-time").textContent());
  await page.waitForTimeout(250);
  const pausedLater = Number(await page.getByTestId("current-time").textContent());
  expect(Math.abs(pausedLater - paused)).toBeLessThan(0.02);
  expect(errors).toEqual([]);
});
