import { test, expect } from "@playwright/test";
import { assertNoMobileOverflow, inspectImage, openTool, raster, saveResult, uploadImage } from "./batch11.helpers";

test("Image Background Remover turns sampled solid-color pixels transparent", async ({ page }) => {
  await openTool(page, "image-background-remover");
  const pixels: number[][] = [];
  for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) pixels.push(x >= 1 && x <= 2 && y >= 1 && y <= 2 ? [255, 0, 0, 255] : [255, 255, 255, 255]);
  await uploadImage(page, await raster(page, 4, 4, pixels));
  await page.getByLabel("Source color").fill("#ffffff");
  await page.getByLabel("Tolerance").fill("60");
  const file = await saveResult(page, "Remove matching background");
  const result = await inspectImage(page, file, "image/png", [[0, 0], [1, 1], [3, 3]]);
  expect(result.dimensions).toEqual([4, 4]);
  expect(result.colors[0][3]).toBe(0);
  expect(result.colors[2][3]).toBe(0);
  expect(result.colors[1][3]).toBe(255);
  expect(result.colors[1][0]).toBeGreaterThan(200);
  await expect(page.getByText(/does not automatically segment/i)).toBeVisible();
  await assertNoMobileOverflow(page);
});

test("Image Background Remover rejects undecodable files", async ({ page }) => {
  await openTool(page, "image-background-remover");
  await page.locator('input[type="file"]').first().setInputFiles({ name: "broken.png", mimeType: "image/png", buffer: Buffer.alloc(0) });
  await expect(page.getByText(/could not be decoded/i)).toBeVisible();
});
