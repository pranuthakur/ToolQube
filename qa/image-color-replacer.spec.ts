import { test, expect } from "@playwright/test";
import { assertNoMobileOverflow, inspectImage, openTool, raster, saveResult, uploadImage } from "./batch11.helpers";

const PIXELS = [[255, 0, 0, 255], [250, 10, 10, 255], [0, 0, 255, 255], [0, 0, 0, 0]];

test("Image Color Replacer swaps matching colors, respects tolerance and alpha", async ({ page }) => {
  await openTool(page, "image-color-replacer");
  await uploadImage(page, await raster(page, 4, 1, PIXELS));
  await page.getByLabel("Source color").fill("#ff0000");
  await page.getByLabel("Replacement color").fill("#00ff00");
  const file = await saveResult(page, "Replace matching color");
  const result = await inspectImage(page, file, "image/png", [[0, 0], [1, 0], [2, 0], [3, 0]]);
  expect(result.dimensions).toEqual([4, 1]);
  expect(result.colors[0].slice(0, 3)).toEqual([0, 255, 0]);
  expect(result.colors[1].slice(0, 3)).toEqual([0, 255, 0]); // near-red inside tolerance
  expect(result.colors[2]).toEqual([0, 0, 255, 255]); // blue untouched
  expect(result.colors[3][3]).toBe(0); // transparent pixel preserved

  await page.getByLabel("Tolerance").fill("0");
  const strict = await saveResult(page, "Replace matching color");
  const strictResult = await inspectImage(page, strict, "image/png", [[1, 0]]);
  expect(strictResult.colors[0][0]).toBeGreaterThan(200); // near-red no longer matches at tolerance 0
  await assertNoMobileOverflow(page);
});
