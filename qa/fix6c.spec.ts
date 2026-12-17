import { test, expect } from "@playwright/test";
import { PDFDocument } from "pdf-lib";
import path from "path";
import fs from "fs";
import { gotoTool } from "./readiness";

const FIX = path.resolve(__dirname, "fixtures");
const OUT = path.resolve(__dirname, "results");
fs.mkdirSync(OUT, { recursive: true });
const TEXTY = path.join(FIX, "text-heavy.pdf");
const IMGPDF = path.join(FIX, "compress-img.pdf");
const PDF6 = path.join(FIX, "split6.pdf");
const JPG = path.join(FIX, "photo.jpg");
const PNG = path.join(FIX, "photo.png");
const WEBP = path.join(FIX, "photo.webp");
const TRUNCPNG = path.join(FIX, "trunc.png");
const ONEPX = path.join(FIX, "one-px.png");

async function dl(page: import("@playwright/test").Page, name = "Download", timeout = 60000) {
  const b = page.getByRole("button", { name });
  await expect(b).toBeVisible({ timeout });
  const [d] = await Promise.all([page.waitForEvent("download"), b.click()]);
  const dest = path.join(OUT, `fix6c-${Date.now()}-${Math.random().toString(36).slice(2, 6)}.pdf`);
  await d.saveAs(dest);
  return dest;
}

test.describe("Fix1 — Optimize PDF honesty", () => {
  test("UI renamed + honest messaging", async ({ page }) => {
    await page.goto("/tools/compress-pdf");
    await expect(page.getByRole("heading", { name: /Optimize PDF/i }).first()).toBeVisible();
    await expect(page.getByRole("button", { name: "Optimize PDF", exact: true })).toBeVisible();
    await expect(page.getByText(/lossless|may not/i).first()).toBeVisible();
    await expect(page.getByText(/Compress PDF/i)).toHaveCount(0);
  });
  test("image-heavy + text-heavy: real sizes, valid output", async ({ page }) => {
    for (const [name, f] of [["img", IMGPDF], ["text", TEXTY]] as const) {
      await gotoTool(page, "compress-pdf");
      await page.locator(".dropzone input[type=file]").first().setInputFiles(f);
      await page.waitForTimeout(400);
      const orig = fs.statSync(f).size;
      await page.getByRole("button", { name: "Optimize PDF", exact: true }).click();
      const out = await dl(page);
      const outSize = fs.statSync(out).size;
      const doc = await PDFDocument.load(fs.readFileSync(out));
      const src = await PDFDocument.load(fs.readFileSync(f));
      console.log(`${name}: ${orig}B → ${outSize}B (${(((outSize - orig) / orig) * 100).toFixed(1)}%) pages ${src.getPageCount()}→${doc.getPageCount()}`);
      expect(doc.getPageCount()).toBe(src.getPageCount());
      await expect(page.getByText(/→/).first()).toBeVisible(); // honest before→after meta
    }
  });
});

test.describe("Fix2 — quality preset label", () => {
  test("no '(smaller)' promise; sizes compared honestly", async ({ page }) => {
    await page.goto("/tools/image-to-pdf");
    await expect(page.locator("select").nth(4)).toContainText("Standard");
    await expect(page.getByText("Standard (smaller)")).toHaveCount(0);
    // compare high vs standard bytes on a JPEG
    const sizes: number[] = [];
    for (const q of ["high", "standard"] as const) {
      await page.goto("/tools/image-to-pdf");
      await page.locator(".dropzone input[type=file]").first().setInputFiles(JPG);
      await page.waitForTimeout(700);
      await page.locator("select").nth(4).selectOption(q);
      await page.getByRole("button", { name: "Convert to PDF" }).click();
      const out = await dl(page);
      sizes.push(fs.statSync(out).size);
    }
    console.log(`quality sizes: high=${sizes[0]}B standard=${sizes[1]}B`);
    expect(sizes[0]).toBeGreaterThan(0);
    expect(sizes[1]).toBeGreaterThan(0);
  });
});

test.describe("Fix3 — PDF.js buffer safety", () => {
  test("same file converts repeatedly at different resolutions", async ({ page }) => {
    const errs: string[] = [];
    page.on("pageerror", (e) => errs.push(e.message));
    await gotoTool(page, "pdf-to-jpg");
    await page.locator(".dropzone input[type=file]").first().setInputFiles(PDF6);
    await page.waitForTimeout(500);
    // convert at Standard
    await page.getByRole("button", { name: "Convert to JPG" }).click();
    await expect(page.getByText("6 images rendered")).toBeVisible({ timeout: 60000 });
    // switch resolution and convert AGAIN on the same file (buffer-detach check)
    await page.getByRole("button", { name: "Ultra", exact: true }).click();
    await page.getByRole("button", { name: "Convert to JPG" }).click();
    await expect(page.getByText("6 images rendered")).toBeVisible({ timeout: 60000 });
    // third time at High
    await page.getByRole("button", { name: "High", exact: true }).click();
    await page.getByRole("button", { name: "Convert to JPG" }).click();
    await expect(page.getByText("6 images rendered")).toBeVisible({ timeout: 60000 });
    // ZIP download works
    const [d] = await Promise.all([
      page.waitForEvent("download", { timeout: 15000 }),
      page.getByRole("button", { name: "Download all as ZIP" }).click(),
    ]);
    expect(d.suggestedFilename()).toContain(".zip");
    expect(errs).toEqual([]);
  });
});

test.describe("Fix4 — corrupt image feedback", () => {
  test("truncated PNG skipped with toast; legit images kept", async ({ page }) => {
    await page.goto("/tools/image-to-pdf");
    await page.locator(".dropzone input[type=file]").first().setInputFiles([TRUNCPNG, JPG, PNG, WEBP]);
    await page.waitForTimeout(1200);
    await expect(page.locator(".toast").first()).toBeVisible();
    await expect(page.getByText(/skipped|corrupted/i)).toBeVisible();
    // 3 valid remain
    const cards = await page.locator(".card").count();
    console.log("cards after mixed batch:", cards);
    expect(cards).toBeGreaterThanOrEqual(3);
    await expect(page.getByText("trunc.png")).toHaveCount(0);
  });

  test("legit 1×1 PNG is kept", async ({ page }) => {
    await page.goto("/tools/image-to-pdf");
    await page.locator(".dropzone input[type=file]").first().setInputFiles(ONEPX);
    await page.waitForTimeout(800);
    await expect(page.getByText("one-px.png")).toBeVisible();
    await expect(page.locator(".toast")).toHaveCount(0);
  });

  test("corrupt jpg rejected on jpg-to-pdf too", async ({ page }) => {
    await page.goto("/tools/jpg-to-pdf");
    await page.locator(".dropzone input[type=file]").first().setInputFiles([path.join(FIX, "corrupt.jpg"), JPG]);
    await page.waitForTimeout(1000);
    await expect(page.getByText(/skipped|corrupted/i)).toBeVisible();
    await expect(page.getByText("corrupt.jpg")).toHaveCount(0);
    await expect(page.getByText("photo.jpg")).toBeVisible();
  });
});
