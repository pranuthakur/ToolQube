import { test, expect } from "@playwright/test";
import { assertNoMobileOverflow, inspectImage, openTool, raster, saveResult, uploadImage } from "./batch11.helpers";

test("Image Noise Reducer smooths color variation without changing source alpha", async ({ page }) => {
  await openTool(page,"image-noise-reducer");
  const pixels=Array.from({length:25},(_,i)=>i===0?[100,100,100,0]:(i%2?[20,20,20,255]:[230,230,230,255]));
  await uploadImage(page,await raster(page,5,5,pixels));
  await page.getByLabel("Strength").fill("80");
  const file=await saveResult(page,"Reduce noise");
  const result=await inspectImage(page,file,"image/png",[[2,2],[0,0]]);
  expect(result.dimensions).toEqual([5,5]);
  expect(result.colors[0][0]).not.toBe(20);
  expect(result.colors[1][3]).toBe(0);
  expect(result.colors[0][3]).toBe(255);
  await expect(page.getByText(/not AI restoration/i).first()).toBeVisible();
  await assertNoMobileOverflow(page);
});
