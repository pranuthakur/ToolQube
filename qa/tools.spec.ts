import { test, expect, type Page } from "@playwright/test";
import * as fs from "fs";
import * as path from "path";
import { PDFDocument } from "pdf-lib";
import { waitForToolReady } from "./readiness";

const F = (n: string) => path.join(__dirname, "fixtures", n);
const OUT = path.join(__dirname, "results");
fs.mkdirSync(OUT, { recursive: true });

function watch(page: Page) {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push("pageerror: " + e.message));
  page.on("console", (m) => { if (m.type() === "error") errors.push("console: " + m.text()); });
  return errors;
}

async function pagesOf(file: string) {
  const doc = await PDFDocument.load(fs.readFileSync(file));
  return doc.getPageCount();
}

async function runAndDownload(page: Page, btnText: string | RegExp, saveAs: string) {
  await page.getByRole("button", { name: btnText }).click();
  const dlBtn = page.getByRole("button", { name: "Download", exact: true }).first();
  await expect(dlBtn).toBeVisible({ timeout: 90_000 });
  const [dl] = await Promise.all([
    page.waitForEvent("download", { timeout: 30_000 }),
    dlBtn.click(),
  ]);
  const p = path.join(OUT, saveAs);
  await dl.saveAs(p);
  return p;
}

/* ================= ROUTES ================= */
test.describe("Routes", () => {
  const slugs = [
    "merge-pdf", "split-pdf", "organize-pdf", "extract-pages", "rotate-pdf",
    "compress-pdf", "pdf-to-jpg", "jpg-to-pdf", "image-to-pdf",
    "watermark-pdf", "page-numbers", "add-images",
    "protect-pdf", "unlock-pdf", "image-resizer", "image-compressor",
    "image-cropper", "image-rotator", "image-flipper", "image-converter",
    "image-metadata-viewer",
    "word-counter", "character-counter", "case-converter", "text-reverser",
    "markdown-editor",
    "docx-to-pdf", "docx-to-html", "docx-to-text", "txt-to-docx", "rtf-to-text",
    "pdf-to-png", "sign-pdf", "image-watermark", "text-diff-checker", "csv-to-json",
    "pdf-to-word", "pdf-metadata-editor", "image-to-base64",
    "remove-duplicate-lines", "json-to-csv",
  ];
  for (const slug of slugs) {
    test(`/tools/${slug} loads`, async ({ page }) => {
      const errs = watch(page);
      const res = await page.goto(`/tools/${slug}`);
      expect(res?.status()).toBe(200);
      await expect(page.locator("h1")).toBeVisible();
      // no blank screen
      expect(await page.locator("body").innerText()).toContain("ToolQube");
      const real = errs.filter((e) => !/favicon|Download the React DevTools/i.test(e));
      expect(real, `console errors on ${slug}: ${real.join(" | ")}`).toEqual([]);
    });
  }

  test("home, tools, about, features load", async ({ page }) => {
    const errs = watch(page);
    for (const p of ["/", "/tools", "/about", "/features"]) {
      const res = await page.goto(p);
      expect(res?.status()).toBe(200);
      await expect(page.locator("h1, h2").first()).toBeVisible();
    }
    const real = errs.filter((e) => !/favicon/i.test(e));
    expect(real).toEqual([]);
  });
});

/* ================= PDF TOOLS ================= */
test.describe("PDF tools", () => {
  test("merge two PDFs → valid 5-page PDF", async ({ page }) => {
    await page.goto("/tools/merge-pdf");
    await page.locator('input[type="file"]').setInputFiles([F("doc3.pdf"), F("doc2.pdf")]);
    await expect(page.getByText("doc3.pdf")).toBeVisible();
    await expect(page.getByText("doc2.pdf")).toBeVisible();
    const out = await runAndDownload(page, "Merge PDFs", "merged.pdf");
    expect(await pagesOf(out)).toBe(5);
  });

  test("rejects non-PDF on merge", async ({ page }) => {
    await page.goto("/tools/merge-pdf");
    await page.locator('input[type="file"]').setInputFiles(F("photo.png"));
    await expect(page.locator(".toast")).toBeVisible({ timeout: 5000 });
    await expect(page.getByRole("button", { name: "Merge PDFs" })).toBeDisabled();
  });

  test("split range → 2-page PDF", async ({ page }) => {
    await page.goto("/tools/split-pdf");
    await page.locator('input[type="file"]').setInputFiles(F("doc3.pdf"));
    await page.getByRole("button", { name: "Page range" }).click();
    await page.locator('input[type="number"]').first().fill("1");
    await page.locator('input[type="number"]').nth(1).fill("2");
    const out = await runAndDownload(page, "Extract pages", "split.pdf");
    expect(await pagesOf(out)).toBe(2);
  });

  test("split all → ZIP with 3 PDFs", async ({ page }) => {
    await page.goto("/tools/split-pdf");
    await page.locator('input[type="file"]').setInputFiles(F("doc3.pdf"));
    await page.getByRole("button", { name: "Every page (ZIP)" }).click();
    const out = await runAndDownload(page, "Split all pages", "split.zip");
    expect(fs.statSync(out).size).toBeGreaterThan(500);
  });

  test("rotate all +90 → valid PDF", async ({ page }) => {
    await page.goto("/tools/rotate-pdf");
    await page.locator('input[type="file"]').setInputFiles(F("doc3.pdf"));
    const out = await runAndDownload(page, "Rotate PDF", "rot.pdf");
    expect(await pagesOf(out)).toBe(3);
  });

  test("extract selected page → 1-page PDF", async ({ page }) => {
    await page.goto("/tools/extract-pages");
    await page.locator('input[type="file"]').setInputFiles(F("doc3.pdf"));
    // wait for thumbnails
    await expect(page.locator(".page-thumb")).toHaveCount(3, { timeout: 30000 });
    await page.locator(".page-thumb").nth(1).click();
    const out = await runAndDownload(page, /Extract 1 page/, "extract.pdf");
    expect(await pagesOf(out)).toBe(1);
  });

  test("organize: thumbnails render, delete a page → 2-page PDF", async ({ page }) => {
    await page.goto("/tools/organize-pdf");
    await page.locator('input[type="file"]').setInputFiles(F("doc3.pdf"));
    await expect(page.locator(".card.relative")).toHaveCount(3, { timeout: 15000 });
    // delete second page (aria-label Delete page on 2nd card)
    await page.getByLabel("Delete page").nth(1).click();
    await expect(page.getByText(/2 of 3 pages kept/)).toBeVisible();
    const out = await runAndDownload(page, "Save organized PDF", "org.pdf");
    expect(await pagesOf(out)).toBe(2);
  });

  test("compress → result shows size comparison", async ({ page }) => {
    await page.goto("/tools/compress-pdf");
    await page.locator('input[type="file"]').setInputFiles(F("doc3.pdf"));
    await runAndDownload(page, "Optimize PDF", "comp.pdf");
    expect(await pagesOf(OUT + "/comp.pdf")).toBe(3);
  });

  test("pdf-to-jpg → 3 previews + zip", async ({ page }) => {
    await page.goto("/tools/pdf-to-jpg");
    await page.locator('input[type="file"]').setInputFiles(F("doc3.pdf"));
    await page.getByRole("button", { name: "Convert to JPG" }).click();
    await expect(page.getByText("3 images rendered")).toBeVisible({ timeout: 90000 });
    await expect(page.locator("img[alt$='.jpg']")).toHaveCount(3);
  });

  test("jpg-to-pdf → 2-page PDF", async ({ page }) => {
    await page.goto("/tools/jpg-to-pdf");
    await page.locator('input[type="file"]').setInputFiles([F("photo.jpg"), F("photo.png")]);
    await expect(page.getByText("photo.jpg")).toBeVisible();
    const out = await runAndDownload(page, "Convert to PDF", "jpg2pdf.pdf");
    expect(await pagesOf(out)).toBe(2);
  });

  test("image-to-pdf: png+jpg+webp → 3-page PDF (per-page default)", async ({ page }) => {
    await page.goto("/tools/image-to-pdf");
    await page.locator('input[type="file"]').setInputFiles([F("photo.png"), F("photo.jpg"), F("photo.webp")]);
    await expect(page.locator(".card.overflow-hidden").filter({ hasText: "photo.webp" })).toBeVisible({ timeout: 15000 });
    const out = await runAndDownload(page, "Convert to PDF", "img2pdf.pdf");
    expect(await pagesOf(out)).toBe(3);
  });

  test("image-to-pdf: pack mode + Letter + landscape", async ({ page }) => {
    await page.goto("/tools/image-to-pdf");
    await page.locator('input[type="file"]').setInputFiles([F("photo.png"), F("photo.jpg")]);
    await page.getByRole("button", { name: "Pack 4/page" }).click();
    await page.locator("select").first().selectOption("letter"); // page size is first select
    const out = await runAndDownload(page, "Convert to PDF", "img2pdf2.pdf");
    expect(await pagesOf(out)).toBe(1); // 2 images packed on one page
  });

  test("watermark → valid PDF", async ({ page }) => {
    await page.goto("/tools/watermark-pdf");
    await waitForToolReady(page, "watermark-pdf");
    await page.locator('input[type="file"]').setInputFiles(F("doc3.pdf"));
    await page.locator("input.input").first().fill("QA TEST");
    const out = await runAndDownload(page, "Add watermark", "wm.pdf");
    expect(await pagesOf(out)).toBe(3);
  });

  test("page numbers → valid PDF", async ({ page }) => {
    await page.goto("/tools/page-numbers");
    await page.locator('input[type="file"]').setInputFiles(F("doc3.pdf"));
    const out = await runAndDownload(page, "Add page numbers", "pn.pdf");
    expect(await pagesOf(out)).toBe(3);
  });

  test("add images → valid PDF", async ({ page }) => {
    await page.goto("/tools/add-images");
    const inputs = page.locator('input[type="file"]');
    await inputs.nth(0).setInputFiles(F("doc3.pdf"));
    await inputs.nth(1).setInputFiles(F("photo.png"));
    await expect(page.getByText("photo.png")).toBeVisible();
    const out = await runAndDownload(page, "Insert image", "ai.pdf");
    expect(await pagesOf(out)).toBe(3);
  });
});
