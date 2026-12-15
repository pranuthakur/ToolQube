import { expect, test, type Page } from "@playwright/test";
import * as fs from "node:fs/promises";
import * as path from "node:path";
import JSZip from "jszip";
import { gotoTool } from "./readiness";

const OUT = path.join(__dirname, "results", "expansion-250-batch2");
const imagePath = path.join(OUT, "bars.png"), morphPath = path.join(OUT, "morph.png");

test.beforeAll(async ({ browser }) => {
  await fs.mkdir(OUT, { recursive: true });
  const page = await browser.newPage();
  const encoded = await page.evaluate(() => {
    const canvas = document.createElement("canvas"); canvas.width = 10; canvas.height = 4;
    const ctx = canvas.getContext("2d")!;
    ["#ff0000", "#00ff00", "#000000", "#ffffff", "#787878"].forEach((color, index) => { ctx.fillStyle = color; ctx.fillRect(index * 2, 0, 2, 4); });
    return canvas.toDataURL("image/png").split(",")[1];
  });
  const morph = await page.evaluate(() => {
    const canvas = document.createElement("canvas"); canvas.width = 5; canvas.height = 5;
    const ctx = canvas.getContext("2d")!; ctx.fillStyle = "black"; ctx.fillRect(0, 0, 5, 5); ctx.fillStyle = "white"; ctx.fillRect(2, 2, 1, 1);
    return canvas.toDataURL("image/png").split(",")[1];
  });
  await page.close();
  await fs.writeFile(imagePath, Buffer.from(encoded, "base64"));
  await fs.writeFile(morphPath, Buffer.from(morph, "base64"));
});

async function ready(page: Page, slug: string) { await gotoTool(page, slug); }
async function upload(page: Page, file: string) {
  const input = page.locator('input[type="file"][data-upload-ready="true"]').first();
  await expect(input).toBeAttached({ timeout: 30_000 }); await input.setInputFiles(file);
}
async function exportResult(page: Page, action: string) {
  await page.getByRole("button", { name: action, exact: true }).click();
  await expect(page.getByTestId("result-download")).toBeVisible({ timeout: 30_000 });
  const [download] = await Promise.all([page.waitForEvent("download"), page.getByTestId("result-download").click()]);
  const output = path.join(OUT, download.suggestedFilename()); await download.saveAs(output);
  expect((await fs.stat(output)).size).toBeGreaterThan(40); return output;
}
async function pixels(page: Page, bytes: Uint8Array) {
  const encoded = Buffer.from(bytes).toString("base64");
  return page.evaluate(async (value) => {
    const binary = atob(value), data = new Uint8Array(binary.length); for (let i = 0; i < binary.length; i++) data[i] = binary.charCodeAt(i);
    const bitmap = await createImageBitmap(new Blob([data])); const canvas = document.createElement("canvas"); canvas.width = bitmap.width; canvas.height = bitmap.height;
    const ctx = canvas.getContext("2d")!; ctx.drawImage(bitmap, 0, 0); bitmap.close();
    const sample = (x: number, y: number) => Array.from(ctx.getImageData(x, y, 1, 1).data);
    return { width: canvas.width, height: canvas.height, red: sample(0, 1), green: sample(2, 1), black: sample(4, 1), white: sample(6, 1), gray: sample(8, 1), center: sample(2, 2) };
  }, encoded);
}

test("channel clipping report measures black and white samples by channel", async ({ page }) => {
  await ready(page, "image-channel-clipping-analyzer"); await upload(page, imagePath); await page.getByLabel("Clipping cutoff").fill("0");
  const output = await exportResult(page, "Analyze channel clipping"), report = await fs.readFile(output, "utf8");
  expect(report).toContain('"red","40.0000","40.0000"');
  expect(report).toContain("luminanceStdDev");
});

test("print-size calculator uses pixel dimensions and selected DPI", async ({ page }) => {
  await ready(page, "image-print-size-calculator"); await upload(page, imagePath); await page.getByLabel("Print resolution DPI").fill("200");
  const output = await exportResult(page, "Calculate print dimensions"), csv = await fs.readFile(output, "utf8");
  expect(csv).toContain("widthInches,0.05"); expect(csv).toContain("heightInches,0.02");
  expect(csv).toContain("widthCentimeters,0.13");
});

test("false-color output maps luminance and preserves alpha", async ({ page }) => {
  await ready(page, "image-false-color"); await upload(page, imagePath);
  const output = await exportResult(page, "Generate false color"), result = await pixels(page, await fs.readFile(output));
  expect(result).toMatchObject({ width: 10, height: 4 });
  expect(result.black.slice(0, 3)).toEqual([19, 0, 124]); expect(result.white[0]).toBeGreaterThan(245);
});

test("gradient map uses three selected colors at tonal endpoints", async ({ page }) => {
  await ready(page, "image-gradient-map"); await upload(page, imagePath);
  await page.getByLabel("Shadow color").fill("#0000ff"); await page.getByLabel("Highlight color").fill("#ffffff");
  const output = await exportResult(page, "Apply gradient map"), result = await pixels(page, await fs.readFile(output));
  expect(result.black.slice(0, 3)).toEqual([0, 0, 255]); expect(result.white).toEqual([255, 255, 255, 255]);
});

test("exposure bracketing exports ordered EV variants in a ZIP", async ({ page }) => {
  await ready(page, "image-exposure-bracketing"); await upload(page, imagePath);
  const output = await exportResult(page, "Generate exposure bracket"), archive = await JSZip.loadAsync(await fs.readFile(output));
  const files = Object.values(archive.files).filter((entry) => !entry.dir);
  expect(files).toHaveLength(5); expect(files.map((file) => file.name)).toEqual(expect.arrayContaining([expect.stringContaining("EV-2.00"), expect.stringContaining("EV+2.00")]));
  const under = await pixels(page, await archive.file(files.find((file) => file.name.includes("EV-2.00"))!.name)!.async("uint8array"));
  const over = await pixels(page, await archive.file(files.find((file) => file.name.includes("EV+2.00"))!.name)!.async("uint8array"));
  expect(over.gray[0]).toBeGreaterThan(under.gray[0]);
});

test("morphology worker expands a single foreground pixel with dilation", async ({ page }) => {
  await ready(page, "image-morphology"); await upload(page, morphPath);
  await page.getByLabel("Operation").selectOption("dilate");
  const output = await exportResult(page, "Apply morphology"), result = await pixels(page, await fs.readFile(output));
  expect(result).toMatchObject({ width: 5, height: 5 });
  expect(result.center[0]).toBe(255); expect(result.green[0]).toBe(255); expect(result.red[0]).toBe(0); expect(result.black[0]).toBe(0);
});

test("chroma key removes the selected green while keeping foreground opacity", async ({ page }) => {
  await ready(page, "image-chroma-key"); await upload(page, imagePath);
  const output = await exportResult(page, "Remove background color"), result = await pixels(page, await fs.readFile(output));
  expect(result.green[3]).toBe(0); expect(result.red[3]).toBe(255);
});

test("aspect analyzer reports simplified ratio and compatible common formats", async ({ page }) => {
  await ready(page, "image-aspect-ratio-analyzer"); await upload(page, imagePath);
  const output = await exportResult(page, "Analyze aspect ratios"), csv = await fs.readFile(output, "utf8");
  expect(csv).toContain('"16:9 video","16:9"'); expect(csv).toContain('"1:1 square","1:1"');
  await expect(page.getByText(/simplified ratio 5:2/)).toBeVisible();
});

test("PDF text locator returns contextual matches with page locations", async ({ page }) => {
  await ready(page, "pdf-text-search-locator");
  const buffer = await (await import("pdf-lib")).PDFDocument.create();
  const font = await buffer.embedFont((await import("pdf-lib")).StandardFonts.Helvetica); const p = buffer.addPage([300, 200]);
  p.drawText("Alpha beta, alpha gamma", { x: 20, y: 100, size: 16, font });
  const input = path.join(OUT, "search.pdf"); await fs.writeFile(input, await buffer.save()); await upload(page, input);
  await page.getByLabel("Search text").fill("alpha"); await page.getByLabel("Whole word").check();
  const output = await exportResult(page, "Search PDF text"), csv = await fs.readFile(output, "utf8");
  expect(csv).toContain('"1","Alpha"'); expect(csv).toContain("Selectable text item");
  await expect(page.getByText("Matches · 2")).toBeVisible();
});

test("page inventory reports dimensions, text availability and annotations", async ({ page }) => {
  await ready(page, "pdf-page-inventory");
  const { PDFDocument, StandardFonts } = await import("pdf-lib"); const doc = await PDFDocument.create(); const font = await doc.embedFont(StandardFonts.Helvetica);
  doc.addPage([300, 200]).drawText("Inventory page", { x: 20, y: 100, font }); doc.addPage([200, 300]);
  const input = path.join(OUT, "inventory.pdf"); await fs.writeFile(input, await doc.save()); await upload(page, input); await page.getByLabel("Report format").selectOption("json");
  const output = await exportResult(page, "Create page inventory"), rows = JSON.parse(await fs.readFile(output, "utf8"));
  expect(rows).toHaveLength(2); expect(rows[0]).toMatchObject({ page: 1, widthPt: 300, heightPt: 200, orientation: "landscape", textAvailable: true });
  expect(rows[1]).toMatchObject({ page: 2, orientation: "portrait", textAvailable: false });
});

test("Batch 2 routes expose canonical metadata and fit a phone viewport", async ({ page }) => {
  const slugs = ["pdf-text-search-locator", "pdf-page-inventory", "image-channel-clipping-analyzer", "image-print-size-calculator", "image-false-color", "image-gradient-map", "image-exposure-bracketing", "image-morphology", "image-chroma-key", "image-aspect-ratio-analyzer"];
  await page.setViewportSize({ width: 390, height: 844 });
  for (const slug of slugs) {
    await ready(page, slug); await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", new RegExp(slug));
    const bounds = await page.evaluate(() => ({ width: document.documentElement.clientWidth, scroll: document.documentElement.scrollWidth }));
    expect(bounds.scroll).toBeLessThanOrEqual(bounds.width + 1);
  }
});
