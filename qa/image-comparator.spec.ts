import { test, expect } from "@playwright/test";
import * as path from "node:path";
import { assertNoMobileOverflow, inspectImage, openTool, raster, uploadImage } from "./batch11.helpers";

test("Image Comparator synchronizes zoom/pan and exports a difference image", async ({ page }) => {
  await openTool(page, "image-comparator");
  await uploadImage(page, await raster(page, 2, 2, [[255, 0, 0, 255]]), "a.png", 0);
  await uploadImage(page, await raster(page, 4, 4, [[0, 0, 255, 255]]), "b.png", 1);

  const a = page.getByAltText("Image A comparison preview");
  const b = page.getByAltText("Image B comparison preview");
  await expect(a).toBeVisible({ timeout: 15000 });
  await expect(b).toBeVisible();
  await expect(page.getByText(/2 × 2 px/)).toBeVisible();
  await expect(page.getByText(/4 × 4 px/)).toBeVisible();

  await page.getByLabel("Synchronized zoom").fill("200");
  await expect(a).toHaveAttribute("style", /scale\(2\)/);
  await expect(b).toHaveAttribute("style", /scale\(2\)/);

  // Filling the zoom control can start smooth scrolling. Finish positioning
  // the preview before sampling viewport coordinates for the pointer gesture.
  await a.evaluate(image => image.scrollIntoView({ block: "center", behavior: "instant" }));
  const box = (await a.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 + 40, box.y + box.height / 2 + 20, { steps: 5 });
  await page.mouse.up();
  await expect(a).toHaveAttribute("style", /translate\(40px, ?20px\)/);
  await expect(b).toHaveAttribute("style", /translate\(40px, ?20px\)/);

  await page.getByLabel("Comparison layout").selectOption("stack");
  await expect(page.getByLabel("Comparison layout")).toHaveValue("stack");

  await page.getByRole("button", { name: "Difference view" }).click();
  await expect(page.getByAltText("Image difference preview")).toBeVisible({ timeout: 30000 });
  const dlBtn = page.getByRole("button", { name: "Download", exact: true }).last();
  const [dl] = await Promise.all([page.waitForEvent("download", { timeout: 30000 }), dlBtn.click()]);
  const out = path.join(__dirname, "results", dl.suggestedFilename());
  await dl.saveAs(out);
  const result = await inspectImage(page, out, "image/png", [[0, 0], [3, 3]]);
  expect(result.dimensions).toEqual([4, 4]);
  expect(result.colors[0]).toEqual([255, 0, 255, 255]);
  await assertNoMobileOverflow(page);
});
