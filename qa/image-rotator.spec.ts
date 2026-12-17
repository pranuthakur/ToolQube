import { test, expect, type Page } from "@playwright/test";
import * as fs from "fs";
import * as path from "path";
import { gotoTool } from "./readiness";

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
  await gotoTool(page, "image-rotator");
  await page.locator('input[type="file"]').setInputFiles(F(fixture));
  await expect(page.getByText(/300×200 px|200×200 px/)).toBeVisible({ timeout: 15000 });
}

async function rotateAndDownload(page: Page, saveAs: string) {
  await page.getByRole("button", { name: "Rotate image" }).click();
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

test.describe("Image Rotator", () => {
  test("route loads with rotation controls", async ({ page }) => {
    const res = await page.goto("/tools/image-rotator");
    expect(res?.status()).toBe(200);
    await expect(page.locator("h1")).toContainText("Image Rotator");
    await upload(page);
    await expect(page.getByRole("button", { name: "⟲ 90°" })).toBeVisible();
    await expect(page.getByRole("button", { name: "⟳ 90°" })).toBeVisible();
    await expect(page.getByRole("button", { name: "180°" })).toBeVisible();
    await expect(page.getByLabel("Custom angle in degrees")).toBeVisible();
  });

  test("90° rotation swaps dimensions", async ({ page }) => {
    await upload(page); // 300×200
    await page.getByRole("button", { name: "⟳ 90°" }).click();
    const out = await rotateAndDownload(page, "rot90.jpg");
    expect(imgDims(out)).toEqual({ w: 200, h: 300 });
  });

  test("180° rotation keeps dimensions", async ({ page }) => {
    await upload(page);
    await page.getByRole("button", { name: "180°" }).click();
    const out = await rotateAndDownload(page, "rot180.jpg");
    expect(imgDims(out)).toEqual({ w: 300, h: 200 });
  });

  test("custom 45° expands canvas without clipping", async ({ page }) => {
    await upload(page);
    await page.getByLabel("Custom angle in degrees").fill("45");
    const out = await rotateAndDownload(page, "rot45.jpg");
    const d = imgDims(out);
    // bounding box of 300×200 rotated 45° ≈ 353.6 → 354
    expect(d!.w).toBeGreaterThanOrEqual(350);
    expect(d!.w).toBeLessThanOrEqual(358);
    expect(d!.h).toBeGreaterThanOrEqual(350);
    expect(d!.h).toBeLessThanOrEqual(358);
  });

  test("reset returns to 0°", async ({ page }) => {
    await upload(page);
    await page.getByRole("button", { name: "⟳ 90°" }).click();
    await page.getByRole("button", { name: "Reset", exact: true }).click();
    const out = await rotateAndDownload(page, "rot_reset.jpg");
    expect(imgDims(out)).toEqual({ w: 300, h: 200 });
  });

  test("PNG output preserves format option", async ({ page }) => {
    await upload(page, "photo.png"); // 200×200
    await page.getByRole("button", { name: "⟳ 90°" }).click();
    await page.getByLabel("Output format").selectOption("png");
    const out = await rotateAndDownload(page, "rot_out.png");
    expect(imgDims(out)).toEqual({ w: 200, h: 200 });
    expect(fs.readFileSync(out)[0]).toBe(0x89);
  });

  test("save rotated output to Saved files", async ({ page }) => {
    await upload(page);
    await page.getByRole("button", { name: "Rotate image" }).click();
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await expect(page.getByText(/saved to Saved files/)).toBeVisible({ timeout: 10000 });
    await page.goto("/tools");
    await expect(page.getByText("photo_rotated.jpg", { exact: true })).toBeVisible({ timeout: 10000 });
  });

  test("invalid and corrupt files are rejected", async ({ page }) => {
    await gotoTool(page, "image-rotator");
    await page.locator('input[type="file"]').setInputFiles(F("notes.txt"));
    await expect(page.locator(".toast")).toBeVisible({ timeout: 5000 });
    await expect(page.getByRole("button", { name: "Rotate image" })).toBeDisabled();
    await page.locator('input[type="file"]').setInputFiles(F("corrupt.jpg"));
    await expect(page.locator(".toast").first()).toBeVisible({ timeout: 15000 });
  });
});
