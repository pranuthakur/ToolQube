import { test, expect, type Page } from "@playwright/test";
import * as fs from "node:fs/promises";
import * as path from "node:path";
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";

const OUT = path.join(__dirname, "results", "batch2");
const pdfPath = path.join(OUT, "mixed-pages.pdf");

test.beforeAll(async () => {
  await fs.mkdir(OUT, { recursive: true });
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const p1 = doc.addPage([240, 120]);
  p1.drawText("VISIBLE PAGE", { x: 35, y: 55, size: 16, font, color: rgb(0, 0, 0) });
  p1.drawRectangle({ x: 15, y: 15, width: 20, height: 20, color: rgb(0, 0, 0) });
  doc.addPage([320, 440]); // intentionally blank, with a distinct page size
  await fs.writeFile(pdfPath, await doc.save());
});

async function ready(page: Page, slug: string) {
  await page.goto(`/tools/${slug}`);
  await expect(page.locator("h1")).toBeVisible();
  await expect(page.getByRole("button", { name: "Upload files" })).toBeVisible({ timeout: 30000 });
  await page.waitForTimeout(1000);
}

async function exportFile(page: Page, input: string, action: RegExp | string) {
  const isPdf = input.toLowerCase().endsWith(".pdf");
  await page.locator('input[type="file"]').first().setInputFiles({ name: path.basename(input), mimeType: isPdf ? "application/pdf" : "image/png", buffer: await fs.readFile(input) });
  await expect(page.getByRole("button", { name: action })).toBeEnabled({ timeout: 30000 });
  await page.getByRole("button", { name: action }).click();
  const dl = page.getByRole("button", { name: "Download", exact: true }).last();
  await Promise.race([dl.waitFor({ state: "visible", timeout: 30000 }), page.locator(".toast").waitFor({ state: "visible", timeout: 30000 }).then(async () => { throw new Error(`Tool processing failed: ${await page.locator(".toast").last().innerText()}`); })]);
  const [event] = await Promise.all([page.waitForEvent("download"), dl.click()]);
  const output = path.join(OUT, event.suggestedFilename());
  await event.saveAs(output);
  expect((await fs.stat(output)).size).toBeGreaterThan(40);
  return output;
}

async function makeImage(page: Page) {
  const base64 = await page.evaluate(() => {
    const canvas = document.createElement("canvas"); canvas.width = 100; canvas.height = 80;
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = "rgb(200,30,30)"; ctx.fillRect(0, 0, 50, 80);
    ctx.fillStyle = "rgb(30,30,200)"; ctx.fillRect(50, 0, 50, 80);
    const data = ctx.getImageData(0, 0, 100, 80); data.data.set([255, 0, 0, 5], 4 * (20 * 100 + 20)); ctx.putImageData(data, 0, 0);
    return canvas.toDataURL("image/png").split(",")[1];
  });
  const file = path.join(OUT, "image.png");
  await fs.writeFile(file, Buffer.from(base64, "base64"));
  return file;
}

async function inspectRaster(page: Page, file: string) {
  const b64 = (await fs.readFile(file)).toString("base64");
  return page.evaluate(async (encoded) => {
    const bin = atob(encoded), data = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) data[i] = bin.charCodeAt(i);
    const image = await createImageBitmap(new Blob([data]));
    const c = document.createElement("canvas"); c.width = image.width; c.height = image.height;
    const ctx = c.getContext("2d")!; ctx.drawImage(image, 0, 0); image.close();
    const get = (x: number, y: number) => Array.from(ctx.getImageData(x, y, 1, 1).data);
    return { width: c.width, height: c.height, sample: get(25, 40), fringe: get(50, 40), alpha: get(20, 20), guide: get(8, 40) };
  }, b64);
}

test("PDF poster tiler creates valid vector PDF tiles; mirror, scale, and alignment keep valid pages", async ({ page }) => {
  await ready(page, "pdf-poster-tiler");
  await page.locator('input[type="file"]').first().setInputFiles(pdfPath);
  await expect(page.getByRole("button", { name: "Create poster tiles" })).toBeEnabled();
  const poster = await exportFile(page, pdfPath, "Create poster tiles");
  let doc = await PDFDocument.load(await fs.readFile(poster));
  expect(doc.getPageCount()).toBe(8); // two source pages, 2×2 tiles each
  expect(doc.getPage(0).getWidth()).toBeCloseTo(120, 0);
  expect(doc.getPage(0).getHeight()).toBeCloseTo(60, 0);

  for (const [slug, action] of [["pdf-mirror-pages", "Mirror pages"], ["pdf-page-scaling", "Scale page content"], ["pdf-page-alignment", "Align page content"]] as const) {
    await ready(page, slug);
    const output = await exportFile(page, pdfPath, action);
    doc = await PDFDocument.load(await fs.readFile(output));
    expect(doc.getPageCount()).toBe(2);
    if (slug === "pdf-page-scaling" || slug === "pdf-mirror-pages") expect(doc.getPage(0).getWidth()).toBeCloseTo(240, 0);
    if (slug === "pdf-page-alignment") { expect(doc.getPage(0).getWidth()).toBeCloseTo(595, 0); expect(doc.getPage(0).getHeight()).toBeCloseTo(842, 0); }
  }
});

test("blank detector and page size analyzer produce correct downloadable CSV reports", async ({ page }) => {
  await ready(page, "pdf-blank-page-detector");
  const blank = await exportFile(page, pdfPath, "Analyze pages");
  const blankCsv = await fs.readFile(blank, "utf8");
  expect(blankCsv).toContain('"1","');
  expect(blankCsv).toContain('"2","0.000","yes"');
  await ready(page, "pdf-page-size-analyzer");
  const sizes = await exportFile(page, pdfPath, "Analyze pages");
  const sizeCsv = await fs.readFile(sizes, "utf8");
  expect(sizeCsv).toContain("240.00"); expect(sizeCsv).toContain("320.00");
  expect(sizeCsv).toContain("landscape"); expect(sizeCsv).toContain("portrait");
});

test("chromatic aberration, tone curves, transparency cleanup and safe guides alter valid raster outputs", async ({ page }) => {
  const image = await makeImage(page);
  await ready(page, "image-chromatic-aberration");
  await page.locator('input[type="file"]').first().setInputFiles(image);
  await expect(page.getByRole("button", { name: "Apply RGB separation" })).toBeEnabled();
  const aberration = await exportFile(page, image, "Apply RGB separation");
  const fringe = await inspectRaster(page, aberration);
  expect(fringe).toMatchObject({ width: 100, height: 80 });
  expect(fringe.fringe.slice(0, 3)).toEqual([30, 30, 30]);

  await ready(page, "image-curves-editor");
  await page.locator('input[type="file"]').first().setInputFiles(image);
  await page.getByRole("slider", { name: "Curve midpoint" }).fill("220");
  const curved = await exportFile(page, image, "Apply tone curve");
  const curvePixel = await inspectRaster(page, curved);
  expect(curvePixel.sample[0]).toBeGreaterThan(200);

  await ready(page, "image-transparency-cleaner");
  await page.locator('input[type="file"]').first().setInputFiles(image);
  await page.getByRole("slider", { name: "Alpha cutoff" }).fill("12");
  const cleaned = await exportFile(page, image, "Clean transparent pixels");
  const alpha = await inspectRaster(page, cleaned);
  expect(alpha.alpha).toEqual([0, 0, 0, 0]);

  await ready(page, "image-safe-area-overlay");
  await page.locator('input[type="file"]').first().setInputFiles(image);
  const safe = await exportFile(page, image, "Export safe area guides");
  const guide = await inspectRaster(page, safe);
  expect(guide.width).toBe(100); expect(guide.height).toBe(80);
  expect(guide.guide[0]).toBeGreaterThan(150);
});

test("all ten batch routes expose canonical metadata and fit a phone viewport", async ({ page }) => {
  const slugs = ["pdf-poster-tiler", "pdf-mirror-pages", "pdf-page-scaling", "pdf-page-alignment", "pdf-blank-page-detector", "pdf-page-size-analyzer", "image-chromatic-aberration", "image-curves-editor", "image-transparency-cleaner", "image-safe-area-overlay"];
  await page.setViewportSize({ width: 390, height: 844 });
  for (const slug of slugs) {
    await ready(page, slug);
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", new RegExp(slug));
    const layout = await page.evaluate(() => ({ viewport: document.documentElement.clientWidth, content: document.documentElement.scrollWidth }));
    expect(layout.content).toBeLessThanOrEqual(layout.viewport + 1);
    await page.keyboard.press("Tab");
    await expect(page.locator(":focus")).toBeVisible();
  }
});
