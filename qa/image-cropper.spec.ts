import { test, expect, type Page } from "@playwright/test";
import * as fs from "fs";
import * as path from "path";

const F = (n: string) => path.join(__dirname, "fixtures", n);
const OUT = path.join(__dirname, "results");
fs.mkdirSync(OUT, { recursive: true });

function imgDims(file: string): { w: number; h: number } | null {
  const b = fs.readFileSync(file);
  if (b.length > 24 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) {
    return { w: b.readUInt32BE(16), h: b.readUInt32BE(20) };
  }
  if (b.length > 4 && b[0] === 0xff && b[1] === 0xd8) {
    let i = 2;
    while (i + 9 < b.length) {
      if (b[i] !== 0xff) { i++; continue; }
      const m = b[i + 1];
      if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) {
        return { h: b.readUInt16BE(i + 5), w: b.readUInt16BE(i + 7) };
      }
      i += 2 + ((b[i + 2] << 8) | b[i + 3]);
    }
  }
  return null;
}

async function upload(page: Page, fixture = "photo.jpg") {
  await page.goto("/tools/image-cropper");
  await page.locator('input[type="file"]').setInputFiles(F(fixture));
  await expect(page.getByText(/300×200 px|200×200 px/)).toBeVisible({ timeout: 15000 });
}

async function cropAndDownload(page: Page, saveAs: string) {
  await page.getByRole("button", { name: "Crop image" }).click();
  const dlBtn = page.getByRole("button", { name: "Download", exact: true }).first();
  await expect(dlBtn).toBeVisible({ timeout: 30000 });
  const [dl] = await Promise.all([
    page.waitForEvent("download", { timeout: 30000 }),
    dlBtn.click(),
  ]);
  const p = path.join(OUT, saveAs);
  await dl.saveAs(p);
  return p;
}

test.describe("Image Cropper", () => {
  test("route loads and crop UI appears after upload", async ({ page }) => {
    const res = await page.goto("/tools/image-cropper");
    expect(res?.status()).toBe(200);
    await expect(page.locator("h1")).toContainText("Image Cropper");
    await upload(page);
    await expect(page.getByText("Crop area — drag to move, drag corners to resize")).toBeVisible();
    // aspect preset buttons
    for (const label of ["Free", "1:1", "4:3", "16:9", "3:2", "Custom"]) {
      await expect(page.getByRole("button", { name: label, exact: true })).toBeVisible();
    }
  });

  test("1:1 preset produces a square crop", async ({ page }) => {
    await upload(page); // 300×200
    await page.getByRole("button", { name: "1:1", exact: true }).click();
    const out = await cropAndDownload(page, "crop_square.jpg");
    expect(imgDims(out)).toEqual({ w: 200, h: 200 });
  });

  test("16:9 preset produces 16:9 crop", async ({ page }) => {
    await upload(page);
    await page.getByRole("button", { name: "16:9", exact: true }).click();
    const out = await cropAndDownload(page, "crop_169.jpg");
    const d = imgDims(out);
    expect(d).not.toBeNull();
    expect(Math.abs(d!.w / d!.h - 16 / 9)).toBeLessThan(0.02);
  });

  test("free crop (full image) keeps original dimensions", async ({ page }) => {
    await upload(page);
    const out = await cropAndDownload(page, "crop_full.jpg");
    expect(imgDims(out)).toEqual({ w: 300, h: 200 });
  });

  test("dragging the crop box moves it", async ({ page }) => {
    await upload(page);
    await page.getByRole("button", { name: "1:1", exact: true }).click();
    const box = page.locator(".border-\\[var\\(--primary\\)\\]").first();
    const before = await box.boundingBox();
    expect(before).not.toBeNull();
    await page.mouse.move(before!.x + before!.width / 2, before!.y + before!.height / 2);
    await page.mouse.down();
    await page.mouse.move(before!.x + before!.width / 2 + 60, before!.y + before!.height / 2 + 30, { steps: 5 });
    await page.mouse.up();
    const after = await box.boundingBox();
    expect(after!.x).not.toBe(before!.x);
  });

  test("WebP output produces a WebP file", async ({ page }) => {
    await upload(page);
    await page.getByLabel("Output format").selectOption("webp");
    const out = await cropAndDownload(page, "crop_out.webp");
    const head = fs.readFileSync(out).subarray(0, 12).toString("ascii");
    expect(head.slice(8)).toBe("WEBP");
  });

  test("reset crop restores full area", async ({ page }) => {
    await upload(page);
    await page.getByRole("button", { name: "1:1", exact: true }).click();
    await page.getByRole("button", { name: "Reset crop" }).click();
    const out = await cropAndDownload(page, "crop_reset.jpg");
    expect(imgDims(out)).toEqual({ w: 300, h: 200 });
  });

  test("save cropped output to Saved files", async ({ page }) => {
    await upload(page);
    await page.getByRole("button", { name: "Crop image" }).click();
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await expect(page.getByText(/saved to Saved files/)).toBeVisible({ timeout: 10000 });
    await page.goto("/tools");
    await expect(page.getByText("photo_cropped.jpg", { exact: true })).toBeVisible({ timeout: 10000 });
  });

  test("invalid and corrupt files are rejected", async ({ page }) => {
    await page.goto("/tools/image-cropper");
    await page.locator('input[type="file"]').setInputFiles(F("notes.txt"));
    await expect(page.locator(".toast")).toBeVisible({ timeout: 5000 });
    await expect(page.getByRole("button", { name: "Crop image" })).toBeDisabled();
    await page.locator('input[type="file"]').setInputFiles(F("corrupt.png"));
    await expect(page.locator(".toast").first()).toBeVisible({ timeout: 15000 });
  });
});
