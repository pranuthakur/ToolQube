import { test, expect, type Page } from "@playwright/test";
import { PDFDocument } from "pdf-lib";
import path from "path";
import fs from "fs";

const FIX = path.resolve(__dirname, "fixtures");
const OUT = path.resolve(__dirname, "results");
fs.mkdirSync(OUT, { recursive: true });

const IMG_PDF = path.join(FIX, "compress-img.pdf");   // 3 pages w/ embedded JPEG, 13465 B
const TEXT_PDF = path.join(FIX, "text-heavy.pdf");   // 4 pages text, 4917 B
const SMALL_PDF = path.join(FIX, "merge-a.pdf");     // 1 page, 574 B
const PDF6 = path.join(FIX, "split6.pdf");           // 6 tiny pages, 644 B

async function compress(page: Page, fixture: string, outName: string) {
  await page.goto("/tools/compress-pdf");
  await page.locator(".dropzone input[type=file]").setInputFiles(fixture);
  const origSize = fs.statSync(fixture).size;
  await expect(page.getByText(path.basename(fixture))).toBeVisible();
  await page.getByRole("button", { name: "Optimize PDF" }).click();
  const dl = page.getByRole("button", { name: "Download" });
  await expect(dl).toBeVisible({ timeout: 30000 });
  const meta = await page.locator("text=/→/").first().innerText().catch(() => "");
  const [d] = await Promise.all([page.waitForEvent("download"), dl.click()]);
  const dest = path.join(OUT, outName);
  await d.saveAs(dest);
  const outSize = fs.statSync(dest).size;
  const doc = await PDFDocument.load(fs.readFileSync(dest));
  return { origSize, outSize, pages: doc.getPageCount(), meta, dest };
}

test.describe("Phase 2F — Optimize PDF", () => {
  test("TC1: image-heavy PDF — record sizes, verify valid output + page count", async ({ page }) => {
    const r = await compress(page, IMG_PDF, "cmp-img.pdf");
    const pct = ((r.origSize - r.outSize) / r.origSize * 100).toFixed(1);
    console.log(`TC1 compress-img: ${r.origSize}B → ${r.outSize}B (${pct}%) pages=${r.pages} meta="${r.meta}"`);
    expect(fs.readFileSync(r.dest).subarray(0, 5).toString()).toBe("%PDF-");
    expect(r.pages).toBe(3);
    expect(r.outSize).toBeGreaterThan(0);
  });

  test("TC2: text-heavy PDF", async ({ page }) => {
    const r = await compress(page, TEXT_PDF, "cmp-text.pdf");
    const pct = ((r.origSize - r.outSize) / r.origSize * 100).toFixed(1);
    console.log(`TC2 text-heavy: ${r.origSize}B → ${r.outSize}B (${pct}%) pages=${r.pages} meta="${r.meta}"`);
    expect(r.pages).toBe(4);
  });

  test("TC3: already-tiny PDF (574B) — honest size reporting", async ({ page }) => {
    const r = await compress(page, SMALL_PDF, "cmp-small.pdf");
    const pct = ((r.origSize - r.outSize) / r.origSize * 100).toFixed(1);
    console.log(`TC3 merge-a: ${r.origSize}B → ${r.outSize}B (${pct}%) pages=${r.pages} meta="${r.meta}"`);
    console.log("TC3 meta contains honest message:", /no reduction|optimal/i.test(r.meta) || Number(pct) <= 0 ? "YES" : "check");
    expect(r.pages).toBe(1);
  });

  test("TC4: 6-page tiny PDF", async ({ page }) => {
    const r = await compress(page, PDF6, "cmp-6p.pdf");
    const pct = ((r.origSize - r.outSize) / r.origSize * 100).toFixed(1);
    console.log(`TC4 split6: ${r.origSize}B → ${r.outSize}B (${pct}%) pages=${r.pages} meta="${r.meta}"`);
    expect(r.pages).toBe(6);
  });

  test("TC5: invalid uploads — observed behavior", async ({ page }) => {
    await page.goto("/tools/compress-pdf");
    await page.locator(".dropzone input[type=file]").setInputFiles(path.join(FIX, "notes.txt"));
    await page.waitForTimeout(1200);
    console.log("TC5 notes.txt: toasts=", await page.locator(".toast").count());
    const errs: string[] = [];
    page.on("pageerror", (e) => errs.push(e.message));
    await page.locator(".dropzone input[type=file]").setInputFiles(path.join(FIX, "corrupt.pdf"));
    await page.waitForTimeout(1500);
    await page.getByRole("button", { name: "Optimize PDF" }).click();
    await page.waitForTimeout(2500);
    console.log("TC5 corrupt.pdf: toasts=", await page.locator(".toast").allInnerTexts(),
      "pageerrors=", errs, "download=", await page.getByRole("button", { name: "Download" }).count());
  });

  test("TC6: upload another PDF after completed compression", async ({ page }) => {
    await compress(page, IMG_PDF, "cmp-first.pdf");
    // result card still visible; upload second file
    await page.locator(".dropzone input[type=file]").setInputFiles(TEXT_PDF);
    await expect(page.getByText("text-heavy.pdf")).toBeVisible();
    await page.getByRole("button", { name: "Optimize PDF" }).click();
    const dl = page.getByRole("button", { name: "Download" });
    await expect(dl).toBeVisible({ timeout: 30000 });
    const [d] = await Promise.all([page.waitForEvent("download"), dl.click()]);
    const dest = path.join(OUT, "cmp-second.pdf");
    await d.saveAs(dest);
    const doc = await PDFDocument.load(fs.readFileSync(dest));
    expect(doc.getPageCount()).toBe(4);
    console.log(`TC6 second compress: ${fs.statSync(TEXT_PDF).size}B → ${fs.statSync(dest).size}B`);
  });

  test("TC7: input filename + size displayed before processing", async ({ page }) => {
    await page.goto("/tools/compress-pdf");
    await page.locator(".dropzone input[type=file]").setInputFiles(IMG_PDF);
    await expect(page.getByText("compress-img.pdf")).toBeVisible();
    await expect(page.getByText(/Input:/)).toBeVisible();
    await expect(page.getByText(/13\.\d KB|13,\d{3} B|13465/)).toBeVisible();
  });
});
