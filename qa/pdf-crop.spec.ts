import { test, expect, type Page } from "@playwright/test";
import * as fs from "node:fs";
import * as path from "node:path";
import { PDFDocument } from "pdf-lib";

const fixture = (name: string) => path.join(__dirname, "fixtures", name);
const outputDir = path.join(__dirname, "results");
fs.mkdirSync(outputDir, { recursive: true });
async function openTool(page: Page) { await page.goto("/tools/pdf-crop"); await page.waitForTimeout(500); }

test("PDF Crop previews and exports crop boxes on all pages", async ({ page }) => {
  await openTool(page);
  await page.locator('input[type="file"]').setInputFiles(fixture("doc2.pdf"));
  await expect(page.locator("p").filter({ hasText: /^2 pages ·/ })).toBeVisible({ timeout: 30000 });
  await expect(page.getByAltText("Original PDF page 1")).toBeVisible({ timeout: 30000 });
  await page.getByLabel("Top margin").fill("40");
  await page.getByLabel("Left margin").fill("25");
  await page.getByLabel("Apply these margins to all 2 pages").check();
  await page.getByRole("button", { name: "Preview crop" }).click();
  const croppedPreview = page.getByAltText("Cropped PDF page 1");
  await expect(croppedPreview).toBeVisible({ timeout: 30000 });
  const renderedSize = await croppedPreview.evaluate((image: HTMLImageElement) => [image.naturalWidth, image.naturalHeight]);
  expect(renderedSize).toEqual([428, 613]);
  await croppedPreview.screenshot({ path: path.join(outputDir, "pdf-crop-preview.png") });
  await page.getByRole("button", { name: "Export cropped PDF" }).click();
  await expect(page.getByRole("button", { name: "Download", exact: true })).toBeVisible();
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: "Download", exact: true }).click(),
  ]);
  const file = path.join(outputDir, download.suggestedFilename());
  await download.saveAs(file);
  const result = await PDFDocument.load(fs.readFileSync(file));
  expect(result.getPageCount()).toBe(2);
  for (const outputPage of result.getPages()) {
    const crop = outputPage.getCropBox();
    expect(crop.x).toBeCloseTo(25, 1);
    expect(crop.y).toBeCloseTo(36, 1);
    expect(crop.width).toBeCloseTo(534, 1);
    expect(crop.height).toBeCloseTo(766, 1);
  }
});

test("PDF Crop rejects margins that leave no page area", async ({ page }) => {
  await openTool(page);
  await page.locator('input[type="file"]').setInputFiles(fixture("merge-a.pdf"));
  await expect(page.locator("p").filter({ hasText: /^1 pages ·/ })).toBeVisible({ timeout: 30000 });
  await page.getByLabel("Top margin").fill("180");
  await page.getByRole("button", { name: "Preview crop" }).click();
  await expect(page.getByText(/Margins leave no printable area/)).toBeVisible({ timeout: 10000 });
  await expect(page.getByRole("button", { name: "Export cropped PDF" })).toBeDisabled();
});

test("PDF Crop rejects non-PDF input and remains usable on mobile", async ({ page }) => {
  await openTool(page);
  await page.locator('input[type="file"]').setInputFiles(fixture("sample.csv"));
  await expect(page.getByText(/Drop a PDF to crop/i)).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  const width = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(width).toBeLessThanOrEqual(391);
});

