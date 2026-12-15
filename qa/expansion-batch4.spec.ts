import { test, expect, type Page } from "@playwright/test";
import * as fs from "node:fs/promises";
import * as path from "node:path";
import { PDFDocument, StandardFonts, rgb, PDFDict, PDFName, PDFHexString, type PDFObject } from "pdf-lib";

const OUT = path.join(__dirname, "results", "batch4");
const pdfPath = path.join(OUT, "pdf-fixture.pdf"), imagePath = path.join(OUT, "texture.png");

test.beforeAll(async ({ browser }) => {
  await fs.mkdir(OUT, { recursive: true });
  const doc = await PDFDocument.create(), font = await doc.embedFont(StandardFonts.Helvetica);
  for (const text of ["SAME PAGE", "SAME PAGE", "DIFFERENT PAGE"]) {
    const page = doc.addPage([240, 120]); page.drawText(text, { x: 30, y: 56, size: 16, font, color: rgb(0, 0, 0) });
  }
  const linkPage = doc.getPage(0);
  const action = PDFDict.fromMapWithContext(new Map<PDFName, PDFObject>([[PDFName.of("Type"), PDFName.of("Action")], [PDFName.of("S"), PDFName.of("URI")], [PDFName.of("URI"), PDFHexString.fromText("https://example.test/info")]]), doc.context);
  const annotation = PDFDict.fromMapWithContext(new Map<PDFName, PDFObject>([[PDFName.of("Type"), PDFName.of("Annot")], [PDFName.of("Subtype"), PDFName.of("Link")], [PDFName.of("Rect"), doc.context.obj([20, 20, 140, 45])], [PDFName.of("A"), action]]), doc.context);
  linkPage.node.addAnnot(doc.context.register(annotation));
  await fs.writeFile(pdfPath, await doc.save());
  const p = await browser.newPage();
  const png = await p.evaluate(() => {
    const c = document.createElement("canvas"); c.width = 64; c.height = 32; const x = c.getContext("2d")!;
    x.fillStyle = "black"; x.fillRect(0, 0, 32, 32); x.fillStyle = "white"; x.fillRect(32, 0, 32, 32);
    return c.toDataURL("image/png").split(",")[1];
  });
  await fs.writeFile(imagePath, Buffer.from(png, "base64")); await p.close();
});

async function ready(page: Page, slug: string) {
  await page.goto(`/tools/${slug}`); await expect(page.locator("h1")).toBeVisible();
  // Tool modules are code-split, so the initial HTML may arrive before the uploader
  // has hydrated and attached its file-change handler.
  await page.waitForLoadState("networkidle");
  await expect(page.locator('input[type="file"]').first()).toBeAttached({ timeout: 30000 });
  await page.waitForTimeout(300);
}
async function runAndDownload(page: Page, file: string, action: string) {
  await page.locator('input[type="file"]').first().setInputFiles(file);
  await expect(page.getByRole("button", { name: action })).toBeEnabled({ timeout: 30000 });
  await page.getByRole("button", { name: action }).click();
  const button = page.getByRole("button", { name: "Download", exact: true }).last(); await expect(button).toBeVisible({ timeout: 30000 });
  const [event] = await Promise.all([page.waitForEvent("download"), button.click()]);
  const output = path.join(OUT, event.suggestedFilename()); await event.saveAs(output); expect((await fs.stat(output)).size).toBeGreaterThan(40); return output;
}
async function pixel(page: Page, file: string, x: number, y: number) {
  const b64 = (await fs.readFile(file)).toString("base64");
  return page.evaluate(async ({ b64, x, y }) => { const raw = atob(b64), d = new Uint8Array(raw.length); for (let i = 0; i < raw.length; i++) d[i] = raw.charCodeAt(i); const bmp = await createImageBitmap(new Blob([d])); const c = document.createElement("canvas"); c.width = bmp.width; c.height = bmp.height; const ctx = c.getContext("2d")!; ctx.drawImage(bmp, 0, 0); const p = Array.from(ctx.getImageData(x, y, 1, 1).data); bmp.close(); return { width: c.width, height: c.height, pixel: p }; }, { b64, x, y });
}

test("PDF margin adjustment preserves vector pages and adds the requested border", async ({ page }) => {
  await ready(page, "pdf-margin-adjuster");
  const output = await runAndDownload(page, pdfPath, "Add margins");
  const generated = await PDFDocument.load(await fs.readFile(output));
  expect(generated.getPageCount()).toBe(3);
  expect(generated.getPage(0).getWidth()).toBeCloseTo(288, 0);
  expect(generated.getPage(0).getHeight()).toBeCloseTo(168, 0);
});

test("PDF page box inspector reports supported dimensions in a valid CSV", async ({ page }) => {
  await ready(page, "pdf-page-box-inspector");
  const boxFile = await runAndDownload(page, pdfPath, "Inspect page boxes"); const boxes = await fs.readFile(boxFile, "utf8");
  expect(boxes).toContain("MediaBox width"); expect(boxes).toContain("CropBox height"); expect(boxes).toContain("240.00");
});

test("PDF font inspector reports referenced font names in a valid CSV", async ({ page }) => {
  await ready(page, "pdf-font-inspector");
  const fontFile = await runAndDownload(page, pdfPath, "Inspect fonts"); const fonts = await fs.readFile(fontFile, "utf8");
  expect(fonts).toContain("fontResource"); expect(fonts).toContain("Helvetica");
});

test("PDF duplicate detection finds repeated rendered pages", async ({ page }) => {
  await ready(page, "pdf-duplicate-page-detector");
  const file = await runAndDownload(page, pdfPath, "Find duplicate pages"); const csv = await fs.readFile(file, "utf8");
  expect(csv).toContain('"1","2"'); expect(csv).toContain("likelyDuplicate");
});

test("PDF link extractor exports supported URI links", async ({ page }) => {
  await ready(page, "pdf-link-extractor");
  const links = await runAndDownload(page, pdfPath, "Extract links"); const csv = await fs.readFile(links, "utf8");
  expect(csv).toContain("https://example.test/info"); expect(csv).toContain("Link");
});

test("PDF annotation inspector lists supported annotation data", async ({ page }) => {
  await ready(page, "pdf-annotation-inspector");
  const annotations = await runAndDownload(page, pdfPath, "Inspect annotations"); const ann = await fs.readFile(annotations, "utf8");
  expect(ann).toContain("https://example.test/info"); expect(ann).toContain("Link");
});

test("Image normal map uses Sobel gradients and preserves dimensions", async ({ page }) => {
  await ready(page, "image-normal-map");
  const normal = await runAndDownload(page, imagePath, "Generate normal map"); const n = await pixel(page, normal, 16, 16);
  expect(n.width).toBe(64); expect(n.height).toBe(32); expect(n.pixel[2]).toBeGreaterThan(180);
});

test("Image luminance mask maps dark and bright pixels to grayscale", async ({ page }) => {
  await ready(page, "image-luminance-mask");
  const mask = await runAndDownload(page, imagePath, "Generate luminance mask");
  expect((await pixel(page, mask, 10, 10)).pixel).toEqual([0, 0, 0, 255]);
  expect((await pixel(page, mask, 50, 10)).pixel).toEqual([255, 255, 255, 255]);
});

test("Image convolution kernel exports a valid filtered image", async ({ page }) => {
  await ready(page, "image-kernel-editor");
  const kernel = await runAndDownload(page, imagePath, "Apply 3×3 kernel"); const filtered = await pixel(page, kernel, 10, 10);
  expect(filtered.width).toBe(64); expect(filtered.height).toBe(32);
});

test("Image palette contrast report calculates black-and-white contrast", async ({ page }) => {
  await ready(page, "image-palette-contrast");
  const report = await runAndDownload(page, imagePath, "Analyze palette contrast"); const csv = await fs.readFile(report, "utf8");
  expect(csv).toContain("contrastRatio"); expect(csv).toContain("21.00");
});

test("all ten Batch 4 routes expose metadata and avoid horizontal overflow on mobile", async ({ page }) => {
  const slugs = ["pdf-margin-adjuster", "pdf-page-box-inspector", "pdf-duplicate-page-detector", "pdf-font-inspector", "pdf-link-extractor", "pdf-annotation-inspector", "image-normal-map", "image-palette-contrast", "image-luminance-mask", "image-kernel-editor"];
  await page.setViewportSize({ width: 390, height: 844 });
  for (const slug of slugs) {
    await ready(page, slug); await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", new RegExp(slug));
    const dimensions = await page.evaluate(() => ({ width: document.documentElement.clientWidth, scroll: document.documentElement.scrollWidth }));
    expect(dimensions.scroll).toBeLessThanOrEqual(dimensions.width + 1);
  }
});
