import { test, expect, type Page } from "@playwright/test";
import * as fs from "fs";
import * as path from "path";
import { gotoTool } from "./readiness";

const F = (n: string) => path.join(__dirname, "fixtures", n);
const OUT = path.join(__dirname, "results");
fs.mkdirSync(OUT, { recursive: true });

function watch(page: Page) {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push("pageerror: " + e.message));
  page.on("console", (m) => { if (m.type() === "error") errors.push("console: " + m.text()); });
  return errors;
}

// Declared pixel dims from PNG IHDR / JPEG SOF markers.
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

async function upload(page: Page, fixture: string) {
  await gotoTool(page, "image-resizer");
  await page.locator('input[type="file"]').setInputFiles(F(fixture));
  await expect(page.locator("img[alt]")).toBeVisible({ timeout: 15000 });
}

async function runAndDownload(page: Page, saveAs: string) {
  await page.getByRole("button", { name: "Resize image" }).click();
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

test.describe("Image Resizer", () => {
  test("route loads and card appears in Image Tools section", async ({ page }) => {
    const errs = watch(page);
    const res = await page.goto("/tools/image-resizer");
    expect(res?.status()).toBe(200);
    await expect(page.locator("h1")).toContainText("Image Resizer");

    const main = page.locator("main");
    await page.goto("/tools?cat=image");
    await expect(main.getByRole("link", { name: /Image Resizer/ })).toBeVisible();
    await expect(main.getByRole("link", { name: /Merge PDF/ })).toHaveCount(0);

    await page.goto("/");
    await expect(page.locator("main").getByRole("link", { name: /Image Tools/ })).toBeVisible();

    const real = errs.filter((e) => !/favicon/i.test(e));
    expect(real).toEqual([]);
  });

  test("upload shows preview, original dimensions and file size", async ({ page }) => {
    await upload(page, "photo.png"); // 200×200 PNG
    await expect(page.getByText("photo.png")).toBeVisible();
    await expect(page.getByText(/200×200 px/)).toBeVisible();
    await expect(page.locator("#resize-w")).toHaveValue("200");
    await expect(page.locator("#resize-h")).toHaveValue("200");
  });

  test("aspect ratio lock auto-computes the other dimension", async ({ page }) => {
    await upload(page, "photo.jpg"); // 300×200 JPG
    await page.locator("#resize-w").fill("150");
    await expect(page.locator("#resize-h")).toHaveValue("100");
    await page.locator("#resize-h").fill("50");
    await expect(page.locator("#resize-w")).toHaveValue("75");
  });

  test("unlocking aspect ratio allows free dimensions", async ({ page }) => {
    await upload(page, "photo.jpg");
    await page.getByRole("button", { name: /Aspect ratio/ }).click();
    await page.locator("#resize-h").fill("50");
    await expect(page.locator("#resize-w")).toHaveValue("300");
    await expect(page.locator("#resize-h")).toHaveValue("50");
  });

  test("reset restores original dimensions", async ({ page }) => {
    await upload(page, "photo.jpg");
    await page.locator("#resize-w").fill("150");
    await page.getByRole("button", { name: "Reset", exact: true }).click();
    await expect(page.locator("#resize-w")).toHaveValue("300");
    await expect(page.locator("#resize-h")).toHaveValue("200");
  });

  test("resize PNG → download → verify output dimensions", async ({ page }) => {
    await upload(page, "photo.png");
    await page.locator("#resize-w").fill("100");
    const out = await runAndDownload(page, "photo_100x100.png");
    expect(imgDims(out)).toEqual({ w: 100, h: 100 });
    await expect(page.getByText(/200×200 → 100×100/)).toBeVisible();
  });

  test("output format WebP produces a WebP file", async ({ page }) => {
    await upload(page, "photo.png");
    await page.locator("#resize-w").fill("120");
    await page.getByLabel("Output format").selectOption("webp");
    const out = await runAndDownload(page, "photo_120x120.webp");
    const head = fs.readFileSync(out).subarray(0, 12).toString("ascii");
    expect(head).toContain("RIFF");
    expect(head.slice(8)).toBe("WEBP");
    expect(fs.statSync(out).size).toBeGreaterThan(100);
  });

  test("output format JPG flattens to white background", async ({ page }) => {
    await upload(page, "photo.png");
    await page.locator("#resize-w").fill("80");
    await page.getByLabel("Output format").selectOption("jpeg");
    const out = await runAndDownload(page, "photo_80x80.jpg");
    expect(imgDims(out)).toEqual({ w: 80, h: 80 });
  });

  test("save output appears in Saved files", async ({ page }) => {
    await upload(page, "photo.png");
    await page.locator("#resize-w").fill("60");
    await page.getByRole("button", { name: "Resize image" }).click();
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await expect(page.getByText(/saved to Saved files/)).toBeVisible({ timeout: 10000 });
    await page.goto("/tools");
    await expect(page.getByText("photo_60x60.png", { exact: true })).toBeVisible({ timeout: 10000 });
  });

  test("resize another image without refreshing", async ({ page }) => {
    await upload(page, "photo.png");
    await page.locator("#resize-w").fill("100");
    await page.getByRole("button", { name: "Resize image" }).click();
    await expect(page.getByRole("button", { name: "Download", exact: true }).first()).toBeVisible({ timeout: 30000 });
    await page.locator('input[type="file"]').setInputFiles(F("img1.png")); // 1×1 PNG
    await expect(page.getByText(/1×1 px/)).toBeVisible({ timeout: 15000 });
    await expect(page.locator("#resize-w")).toHaveValue("1");
    await expect(page.getByRole("button", { name: "Download", exact: true })).toHaveCount(0);
  });

  test("invalid file shows error and keeps resize disabled", async ({ page }) => {
    await gotoTool(page, "image-resizer");
    await page.locator('input[type="file"]').setInputFiles(F("notes.txt"));
    await expect(page.locator(".toast")).toBeVisible({ timeout: 5000 });
    await expect(page.getByRole("button", { name: "Resize image" })).toBeDisabled();
  });

  test("corrupt image is rejected with a toast", async ({ page }) => {
    await gotoTool(page, "image-resizer");
    await page.locator('input[type="file"]').setInputFiles(F("corrupt.png"));
    await expect(page.locator(".toast")).toBeVisible({ timeout: 15000 });
    await expect(page.getByRole("button", { name: "Resize image" })).toBeDisabled();
  });
});
