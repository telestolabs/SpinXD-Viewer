/// <reference lib="dom" />

import { expect, test, type Page } from "@playwright/test";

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

  await page.goto("/");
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
  await page.goto("/");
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

test("resizing the viewport updates the canvas backing size", async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 700 });
  await page.goto("/");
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
