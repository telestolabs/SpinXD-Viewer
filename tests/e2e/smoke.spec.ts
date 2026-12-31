import { expect, test } from "@playwright/test";

test("harness loads the workspace viewer package", async ({ page }) => {
  await page.goto("/harness.html");

  await expect(page.getByRole("heading", { name: "SpinXD Viewer" })).toBeVisible();
  await expect(page.getByTestId("status")).toContainText("@telestolabs/spinxd-viewer linked");
  await expect(page.getByTestId("status")).toContainText("shared Timeline v1");
});
