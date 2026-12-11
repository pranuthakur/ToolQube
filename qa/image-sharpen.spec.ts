import { test, expect } from "@playwright/test";
import { assertNoMobileOverflow, inspectImage, openTool, raster, saveResult, uploadImage } from "./batch11.helpers";

test("Image Sharpen changes high-contrast pixels and keeps transparent alpha", async ({ page }) => {
  await openTool(page,"image-sharpen");
  const pixels=Array.from({length:25},(_,i)=>i===12?[35,35,35,255]:i===0?[40,80,120,0]:[190,190,190,255]);
  await uploadImage(page,await raster(page,5,5,pixels));
  await page.getByLabel("Strength").fill("100");
  await page.getByLabel("Threshold").fill("0");
  const file=await saveResult(page,"Sharpen image");
  const result=await inspectImage(page,file,"image/png",[[2,2],[0,0],[1,1]]);
  expect(result.dimensions).toEqual([5,5]);
  expect(result.colors[0][0]).toBeLessThan(35);
  expect(result.colors[1][3]).toBe(0);
  expect(result.colors[2][3]).toBe(255);
  await page.getByLabel("Output format").selectOption("webp");
  const webp=await saveResult(page,"Sharpen image");
  expect((await inspectImage(page,webp,"image/webp",[[2,2]])).dimensions).toEqual([5,5]);
  await assertNoMobileOverflow(page);
});
