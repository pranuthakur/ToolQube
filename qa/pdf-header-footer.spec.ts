import { test, expect, type Page } from "@playwright/test";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { PDFDocument } from "pdf-lib";
import * as pdfjsLib from "pdfjs-dist/legacy/build/pdf.mjs";

const fixture = (name: string) => path.join(__dirname, "fixtures", name);
const tempDir = path.join(os.tmpdir(), "toolqube-pdf-header-footer");
fs.mkdirSync(tempDir, { recursive: true });

async function openTool(page: Page) {
  await page.goto("/tools/pdf-header-footer");
  await expect(page.locator("h1")).toBeVisible();
  await page.waitForTimeout(500);
}

async function downloadPdf(page: Page) {
  await page.getByRole("button", { name: "Prepare PDF download" }).click();
  await expect(page.getByRole("button", { name: "Download", exact: true })).toBeVisible();
  const [event] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: "Download", exact: true }).click(),
  ]);
  const file = path.join(tempDir, event.suggestedFilename());
  await event.saveAs(file);
  return file;
}

test("PDF Header & Footer stamps selected pages and preserves the PDF page boxes", async ({ page }) => {
  await openTool(page);
  await page.locator('input[type="file"]').setInputFiles(fixture("doc2.pdf"));
  await expect(page.getByText(/2 pages ·/)).toBeVisible({ timeout: 30000 });
  const source = await PDFDocument.load(fs.readFileSync(fixture("doc2.pdf")));
  const sourceSizes = source.getPages().map((pdfPage) => pdfPage.getSize());

  await page.getByLabel("Apply to all pages").uncheck();
  await page.getByLabel("Page range").fill("2");
  await page.getByLabel("Header left").fill("TOOLQUBE QA");
  await page.getByLabel("Footer center").fill("Page {{page}} of {{pages}}");
  await page.getByLabel("Preview page number").fill("2");
  await expect(page.getByAltText("Original PDF page 2")).toBeVisible({ timeout: 30000 });
  const beforeSrc = await page.getByAltText("Original PDF page 2").getAttribute("src");

  await page.getByRole("button", { name: "Preview header and footer" }).click();
  const after = page.getByAltText("PDF header footer preview page 2");
  await expect(after).toBeVisible({ timeout: 30000 });
  const changedPixels = await page.evaluate(async (beforeUrl) => {
    const read = async (url: string) => { const bitmap = await createImageBitmap(await (await fetch(url)).blob()); const canvas = document.createElement("canvas"); canvas.width = bitmap.width; canvas.height = bitmap.height; const ctx = canvas.getContext("2d")!; ctx.drawImage(bitmap, 0, 0); const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height).data; bitmap.close(); return { pixels, width: canvas.width, height: canvas.height }; };
    const [a, b] = await Promise.all([read(beforeUrl!), read((document.querySelector('img[alt="PDF header footer preview page 2"]') as HTMLImageElement).src)]);
    let different = 0; for (let i = 0; i < a.pixels.length; i += 4) if (a.pixels[i] !== b.pixels[i] || a.pixels[i + 1] !== b.pixels[i + 1] || a.pixels[i + 2] !== b.pixels[i + 2]) different++;
    return { different, sameSize: a.width === b.width && a.height === b.height };
  }, beforeSrc);
  expect(changedPixels.sameSize).toBe(true);
  expect(changedPixels.different).toBeGreaterThan(0);

  const outputFile = await downloadPdf(page);
  const output = await PDFDocument.load(fs.readFileSync(outputFile));
  expect(output.getPageCount()).toBe(2);
  const outputSizes = output.getPages().map((pdfPage) => pdfPage.getSize());
  expect(outputSizes).toEqual(sourceSizes);
  const standardFontDataUrl = path.join(process.cwd(), "node_modules", "pdfjs-dist", "standard_fonts") + path.sep;
  const task = pdfjsLib.getDocument({ data: new Uint8Array(fs.readFileSync(outputFile)), standardFontDataUrl });
  const verified = await task.promise;
  const textByPage: string[] = [];
  for (let pageNumber = 1; pageNumber <= verified.numPages; pageNumber++) {
    const content = await (await verified.getPage(pageNumber)).getTextContent();
    textByPage.push(content.items.map((item) => "str" in item ? item.str : "").join(" "));
  }
  await verified.destroy();
  expect(textByPage[0]).not.toContain("TOOLQUBE QA");
  expect(textByPage[1]).toContain("TOOLQUBE QA");
  expect(textByPage[1]).toContain("Page 2 of 2");
});

test("PDF Header & Footer rejects invalid ranges and empty PDFs", async ({ page }) => {
  await openTool(page);
  await page.locator('input[type="file"]').setInputFiles({ name: "empty.pdf", mimeType: "application/pdf", buffer: Buffer.alloc(0) });
  await expect(page.getByText(/Drop a PDF to add headers or footers/i)).toBeVisible();
  await page.locator('input[type="file"]').setInputFiles(fixture("doc2.pdf"));
  await expect(page.getByText(/2 pages ·/)).toBeVisible({ timeout: 30000 });
  await page.getByLabel("Apply to all pages").uncheck();
  await page.getByLabel("Page range").fill("1-9");
  await page.getByLabel("Header left").fill("Only a test");
  await page.getByRole("button", { name: "Preview header and footer" }).click();
  await expect(page.getByText(/Page ranges must be between 1 and 2/)).toBeVisible({ timeout: 10000 });
  await expect(page.getByRole("button", { name: "Prepare PDF download" })).toHaveCount(0);
});

test("PDF Header & Footer stamps a selected range in a 30-page PDF", async ({ page }) => {
  await openTool(page);
  await page.locator('input[type="file"]').setInputFiles(fixture("big30.pdf"));
  await expect(page.getByText(/30 pages ·/)).toBeVisible({ timeout: 30000 });
  await page.getByLabel("Apply to all pages").uncheck();
  await page.getByLabel("Page range").fill("29-30");
  await page.getByLabel("Header left").fill("Long document");
  await page.getByLabel("Footer center").fill("{{page}} of {{pages}}");
  await page.getByLabel("Preview page number").fill("30");
  await page.getByRole("button", { name: "Preview header and footer" }).click();
  await expect(page.getByAltText("PDF header footer preview page 30")).toBeVisible({ timeout: 30000 });
  const file = await downloadPdf(page);
  const output = await PDFDocument.load(fs.readFileSync(file));
  expect(output.getPageCount()).toBe(30);
});

test("PDF Header & Footer remains usable on a narrow viewport", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openTool(page);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(391);
});
