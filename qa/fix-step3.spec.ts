import { test, expect } from "@playwright/test";
import path from "path";
import fs from "fs";
import { PDFDocument } from "pdf-lib";
import { gotoTool } from "./readiness";

const F = (n: string) => path.join(__dirname, "fixtures", n);
const JPG = F("img2.jpg"), PNG = F("img1.png"), WEBP = F("img3.webp");
const TRUNC = F("trunc.png"), CORRUPT_PNG = F("corrupt.png"), CORRUPT_JPG = F("corrupt.jpg");
const ONEPX = F("one-px.png");

async function makePdf(page: any, files: string[], outName: string) {
  await gotoTool(page, "image-to-pdf");
  await page.locator(".dropzone input[type=file]").first().setInputFiles(files);
  await page.waitForTimeout(1000);
  await page.getByRole("button", { name: "Convert to PDF" }).click();
  await expect(page.getByRole("button", { name: "Download" })).toBeVisible({ timeout: 30000 });
  const [dl] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: "Download" }).click(),
  ]);
  const p = path.join(__dirname, "fixtures", "step3-out", outName);
  fs.mkdirSync(path.dirname(p), { recursive: true });
  await dl.saveAs(p);
  return p;
}

test.describe("Step3 — Image to PDF corrupt image handling", () => {
  test("valid JPG + PNG + WEBP each produce a valid PDF", async ({ page }) => {
    for (const [f, name] of [[JPG, "jpg"], [PNG, "png"], [WEBP, "webp"]] as const) {
      const p = await makePdf(page, [f], `valid-${name}.pdf`);
      const doc = await PDFDocument.load(fs.readFileSync(p));
      expect(doc.getPageCount()).toBe(1);
      console.log(`valid-${name}.pdf: ${doc.getPageCount()} page(s), ${fs.statSync(p).size}B`);
    }
  });

  test("truncated + corrupt PNG + corrupt JPG rejected with toast, no cards", async ({ page }) => {
    await gotoTool(page, "image-to-pdf");
    await page.locator(".dropzone input[type=file]").first().setInputFiles([TRUNC, CORRUPT_PNG, CORRUPT_JPG]);
    await page.waitForTimeout(1200);
    await expect(page.locator(".toast").first()).toBeVisible();
    await expect(page.getByText(/skipped|corrupted|unreadable/i)).toBeVisible();
    // no image cards remain
    await expect(page.getByText("trunc.png")).toHaveCount(0);
    await expect(page.getByText("corrupt.png")).toHaveCount(0);
    await expect(page.getByText("corrupt.jpg")).toHaveCount(0);
  });

  test("mixed batch: corrupt skipped, valid kept, output PDF has correct pages", async ({ page }) => {
    const p = await makePdf(page, [JPG, TRUNC, PNG, CORRUPT_PNG, WEBP], "mixed.pdf");
    const doc = await PDFDocument.load(fs.readFileSync(p));
    expect(doc.getPageCount()).toBe(3); // jpg + png + webp only
    console.log(`mixed.pdf pages=${doc.getPageCount()}`);
  });

  test("legitimate 1x1 PNG is accepted", async ({ page }) => {
    await gotoTool(page, "image-to-pdf");
    await page.locator(".dropzone input[type=file]").first().setInputFiles(ONEPX);
    await page.waitForTimeout(800);
    await expect(page.getByText("one-px.png")).toBeVisible();
    const cards = await page.locator(".card").count();
    expect(cards).toBeGreaterThanOrEqual(1);
  });
});
