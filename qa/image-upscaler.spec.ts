import { test, expect } from "@playwright/test";
import { assertNoMobileOverflow, inspectImage, openTool, raster, saveResult, uploadImage } from "./batch11.helpers";

test("Image Upscaler creates a nearest-neighbor 2x PNG with the expected pixels", async ({ page }) => {
  await openTool(page,"image-upscaler");
  await uploadImage(page,await raster(page,2,2,[[255,0,0,255],[0,255,0,255],[0,0,255,255],[255,255,255,255]]));
  await page.getByLabel("Interpolation method").selectOption("nearest");
  const file=await saveResult(page,"Create enlarged image");
  const result=await inspectImage(page,file,"image/png",[[0,0],[3,0],[0,3],[3,3]]);
  expect(result.dimensions).toEqual([4,4]);
  expect(result.colors).toEqual([[255,0,0,255],[0,255,0,255],[0,0,255,255],[255,255,255,255]]);
  await page.locator('input[type="file"]').last().setInputFiles({name:"broken.png",mimeType:"image/png",buffer:Buffer.alloc(0)});
  await expect(page.getByText(/could not be decoded/i)).toBeVisible();
  await assertNoMobileOverflow(page);
});
