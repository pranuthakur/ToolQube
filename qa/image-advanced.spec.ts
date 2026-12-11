import { test, expect } from "@playwright/test";
import * as fs from "fs";
import * as path from "path";
import JSZip from "jszip";

const fixture = (name: string) => path.join(__dirname, "fixtures", name);
const output = path.join(__dirname, "results");
async function openTool(page: import("@playwright/test").Page, slug: string) {
  await page.goto(`/tools/${slug}`);
  await page.waitForTimeout(500); // let Next hydrate the file input before setInputFiles dispatches change
}

test("Image Collage Maker exports a valid collage and supports layout controls", async ({ page }) => {
  await openTool(page, "image-collage-maker");
  await page.locator('input[type="file"]').setInputFiles([fixture("photo.png"), fixture("img2.jpg")]);
  await expect(page.getByText("photo.png")).toBeVisible();
  await expect(page.getByText("img2.jpg")).toBeVisible();
  await page.getByLabel("Layout").selectOption("strip");
  await page.getByRole("button", { name: "Create collage" }).click();
  const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Download", exact: true }).click()]);
  const file = path.join(output, download.suggestedFilename()); await download.saveAs(file);
  const bytes = fs.readFileSync(file); expect(bytes.subarray(0, 8).toString("hex")).toBe("89504e470d0a1a0a");
  expect(bytes.readUInt32BE(16)).toBe(480 * 2 + 12 + 32);
});

test("Image Collage Maker releases removed and active image URLs exactly once", async ({ page }) => {
  await page.addInitScript(() => {
    const originalCreate = URL.createObjectURL.bind(URL);
    const originalRevoke = URL.revokeObjectURL.bind(URL);
    (window as Window & { objectUrlAudit?: { created: string[]; revoked: string[] } }).objectUrlAudit = { created: [], revoked: [] };
    URL.createObjectURL = (object) => {
      const url = originalCreate(object);
      (window as Window & { objectUrlAudit?: { created: string[]; revoked: string[] } }).objectUrlAudit!.created.push(url);
      return url;
    };
    URL.revokeObjectURL = (url) => {
      (window as Window & { objectUrlAudit?: { created: string[]; revoked: string[] } }).objectUrlAudit!.revoked.push(url);
      originalRevoke(url);
    };
  });
  await openTool(page, "image-collage-maker");
  const input = page.locator('input[type="file"]');
  await input.setInputFiles([fixture("photo.png"), fixture("img2.jpg")]);
  const remainingPreview = page.getByRole("img", { name: "img2.jpg" });
  await expect(remainingPreview).toBeVisible();
  await page.getByRole("button", { name: "Remove photo.png" }).click();
  await expect(page.getByRole("img", { name: "photo.png" })).toHaveCount(0);
  await expect(remainingPreview).toBeVisible();
  expect(await remainingPreview.evaluate((image: HTMLImageElement) => image.complete && image.naturalWidth > 0)).toBe(true);
  await input.setInputFiles(fixture("img1.png"));
  await expect(page.getByRole("img", { name: "img1.png" })).toBeVisible();
  await page.getByRole("button", { name: "Remove img2.jpg" }).click();
  await page.getByRole("button", { name: "Remove img1.png" }).click();
  await input.setInputFiles(fixture("photo.png"));
  const beforeUnmount = await page.evaluate(() => (window as Window & { objectUrlAudit?: { created: string[]; revoked: string[] } }).objectUrlAudit!);
  expect(beforeUnmount.created).toHaveLength(4);
  expect(beforeUnmount.revoked).toHaveLength(3);
  await page.getByRole("link", { name: "All tools" }).first().click();
  await expect(page).toHaveURL(/\/tools$/);
  const afterUnmount = await page.evaluate(() => (window as Window & { objectUrlAudit?: { created: string[]; revoked: string[] } }).objectUrlAudit!);
  expect(afterUnmount.revoked).toHaveLength(4);
  expect(new Set(afterUnmount.revoked).size).toBe(afterUnmount.revoked.length);
});

test("Image Splitter exports exact tile count and valid tile images", async ({ page }) => {
  await openTool(page, "image-splitter");
  await page.locator('input[type="file"]').setInputFiles(fixture("photo.png"));
  await page.getByRole("button", { name: "Split into 4 tiles" }).click();
  await expect(page.getByRole("button", { name: /tile-\d-\d\.png/ })).toHaveCount(4);
  const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Download all as ZIP" }).click()]);
  const file = path.join(output, download.suggestedFilename()); await download.saveAs(file);
  const zip = await JSZip.loadAsync(fs.readFileSync(file));
  const names = Object.keys(zip.files).filter((n) => n.endsWith(".png")); expect(names).toHaveLength(4);
  const tile = await zip.file(names[0])!.async("uint8array"); expect(Buffer.from(tile).subarray(0, 8).toString("hex")).toBe("89504e470d0a1a0a");
});

test("Image Color Picker samples a known pixel and copies color values", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await openTool(page, "image-color-picker");
  await page.locator('input[type="file"]').setInputFiles(fixture("one-px.png"));
  const canvas = page.getByRole("img", { name: "Click an image pixel to pick its color" });
  await expect(canvas).toBeVisible(); await canvas.click({ position: { x: 0, y: 0 } });
  await expect(page.getByText("#FF0000")).toBeVisible();
  await expect(page.getByText("rgb(255, 0, 0)")).toBeVisible();
  await expect(page.getByText("hsl(0, 100%, 50%)")).toBeVisible();
});

test("Image DPI Changer writes PNG pHYs metadata without changing pixel dimensions", async ({ page }) => {
  await openTool(page, "image-dpi-changer");
  await page.locator('input[type="file"]').setInputFiles(fixture("photo.png"));
  await page.getByLabel("DPI preset").selectOption("300");
  await page.getByRole("button", { name: "Update DPI metadata" }).click();
  const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Download", exact: true }).click()]);
  const file = path.join(output, download.suggestedFilename()); await download.saveAs(file);
  const data = fs.readFileSync(file); let offset = 8; let density: number | null = null;
  while (offset + 12 < data.length) { const length = data.readUInt32BE(offset); const type = data.toString("ascii", offset + 4, offset + 8); if (type === "pHYs") density = data.readUInt32BE(offset + 8); offset += length + 12; if (type === "IEND") break; }
  expect(density).toBe(Math.round(300 / 0.0254)); expect(data.readUInt32BE(16)).toBe(fs.readFileSync(fixture("photo.png")).readUInt32BE(16));
});

test("PDF Compare renders pages and downloads overlay/report", async ({ page }) => {
  await openTool(page, "pdf-compare");
  const inputs = page.locator('input[type="file"]');
  await inputs.nth(0).setInputFiles(fixture("doc2.pdf")); await inputs.nth(1).setInputFiles(fixture("doc2.pdf"));
  await expect(page.getByAltText("PDF 1 page 1")).toBeVisible({ timeout: 30000 });
  await expect(page.getByAltText("PDF 2 page 1")).toBeVisible();
  const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Download visual overlay" }).click()]);
  const file = path.join(output, download.suggestedFilename()); await download.saveAs(file);
  expect(fs.readFileSync(file).subarray(0, 8).toString("hex")).toBe("89504e470d0a1a0a");
  await page.getByRole("button", { name: "Download comparison report" }).click();
  await expect(page.getByText(/not guaranteed semantic or legal/)).toBeVisible();
});
