import { expect, test, type Page } from "@playwright/test";
import * as fs from "node:fs/promises";
import * as path from "node:path";
import { PDFArray, PDFDict, PDFDocument, PDFName, PDFString, StandardFonts, rgb } from "pdf-lib";
import { gotoTool } from "./readiness";

const OUT = path.join(__dirname, "results", "expansion-250-batch1");
const inputPdf = path.join(OUT, "mixed.pdf");
const actionPdf = path.join(OUT, "active-action.pdf");
const otherPdf = path.join(OUT, "other-metadata.pdf");

test.beforeAll(async ({ browser }) => {
  await fs.mkdir(OUT, { recursive: true });
  const browserPage = await browser.newPage();
  const png = await browserPage.evaluate(() => {
    const canvas = document.createElement("canvas"); canvas.width = 8; canvas.height = 8;
    const context = canvas.getContext("2d")!; context.fillStyle = "#e02020"; context.fillRect(0, 0, 8, 8);
    return canvas.toDataURL("image/png").split(",")[1];
  });
  await browserPage.close();

  const doc = await PDFDocument.create(), font = await doc.embedFont(StandardFonts.Helvetica);
  doc.setTitle("Comparison A"); doc.setAuthor("ToolQube QA");
  const first = doc.addPage([240, 120]);
  first.drawText("Opening section with searchable words", { x: 12, y: 62, size: 12, font, color: rgb(0, 0, 0) });
  first.drawText("Page 1 of 3", { x: 12, y: 8, size: 8, font, color: rgb(0, 0, 0) });
  first.drawImage(await doc.embedPng(Buffer.from(png, "base64")), { x: 180, y: 30, width: 36, height: 36 });
  const second = doc.addPage([320, 440]);
  second.drawText("Methods section", { x: 24, y: 390, size: 16, font, color: rgb(0, 0, 0) });
  second.drawRectangle({ x: 30, y: 40, width: 230, height: 180, color: rgb(1, 0, 0) });
  doc.addPage([240, 120]);
  await fs.writeFile(inputPdf, await doc.save());

  const active = await PDFDocument.create(); active.addPage([240, 120]);
  const jsAction = active.context.register(active.context.obj({ Type: PDFName.of("Action"), S: PDFName.of("JavaScript"), JS: PDFString.of("app.alert('must not execute')") }));
  active.catalog.set(PDFName.of("OpenAction"), jsAction);
  await fs.writeFile(actionPdf, await active.save());

  const other = await PDFDocument.create(); other.addPage([240, 120]);
  other.setTitle("Comparison B"); other.setAuthor("ToolQube QA");
  await fs.writeFile(otherPdf, await other.save());
});

async function upload(page: Page, file: string, index = 0) {
  const input = page.locator('input[type="file"][data-upload-ready="true"]').nth(index);
  await expect(input).toBeAttached({ timeout: 30_000 });
  await input.setInputFiles(file);
}

async function saveResult(page: Page, action: string) {
  await page.getByRole("button", { name: action, exact: true }).click();
  try { await expect(page.getByTestId("result-download")).toBeVisible({ timeout: 30_000 }); }
  catch (error) {
    const messages = await page.locator(".toast").allTextContents();
    if (messages.length) throw new Error(`Tool processing failed: ${messages.join(" | ")}`);
    throw error;
  }
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.getByTestId("result-download").click(),
  ]);
  const output = path.join(OUT, download.suggestedFilename());
  await download.saveAs(output);
  expect((await fs.stat(output)).size).toBeGreaterThan(40);
  return output;
}

test("page number extractor marks footer candidates and reports confidence", async ({ page }) => {
  await gotoTool(page, "pdf-page-number-extractor"); await upload(page, inputPdf);
  await page.getByLabel("Report format").selectOption("json");
  const output = await saveResult(page, "Extract page-number candidates");
  const rows = JSON.parse(await fs.readFile(output, "utf8"));
  expect(rows).toHaveLength(3);
  expect(rows[0].candidates).toContain("Page 1 of 3");
  expect(rows[0].confidence).toBe("likely");
  expect(rows[2].confidence).toBe("missing");
});

test("manual contents generator inserts a page with internal link annotations", async ({ page }) => {
  await gotoTool(page, "pdf-toc-generator"); await upload(page, inputPdf);
  await page.getByLabel("Section source").selectOption("manual");
  await page.getByLabel("Sections: title | page").fill("Methods | 2\nOpening | 1");
  const output = await saveResult(page, "Generate linked contents page");
  const doc = await PDFDocument.load(await fs.readFile(output));
  expect(doc.getPageCount()).toBe(4);
  const annotations = doc.getPage(0).node.lookup(PDFName.of("Annots"), PDFArray);
  expect(annotations.size()).toBe(2);
  const firstLink = annotations.lookup(0, PDFDict);
  expect(firstLink.get(PDFName.of("Subtype"))?.toString()).toBe("/Link");
});

test("contact sheet output is a valid one-page landscape PDF", async ({ page }) => {
  await gotoTool(page, "pdf-contact-sheet"); await upload(page, inputPdf);
  await page.getByLabel("Columns").fill("2");
  const output = await saveResult(page, "Create contact sheet");
  const doc = await PDFDocument.load(await fs.readFile(output));
  expect(doc.getPageCount()).toBe(1);
  expect(doc.getPage(0).getWidth()).toBe(792);
  expect(doc.getPage(0).getHeight()).toBe(612);
});

test("text density report distinguishes populated and blank pages", async ({ page }) => {
  await gotoTool(page, "pdf-page-text-density"); await upload(page, inputPdf);
  const output = await saveResult(page, "Analyze page text density"), csv = await fs.readFile(output, "utf8");
  expect(csv).toContain('"1","');
  expect(csv).toContain('"yes"');
  expect(csv).toContain('"3","0","0","no"');
});

test("page color classifier detects rendered color and blank monochrome pages", async ({ page }) => {
  await gotoTool(page, "pdf-page-color-classifier"); await upload(page, inputPdf);
  const output = await saveResult(page, "Classify PDF pages"), csv = await fs.readFile(output, "utf8");
  const pageTwo = csv.split(/\r?\n/).find((row) => row.startsWith('"2"'));
  expect(pageTwo).toContain('"color"');
  const pageThree = csv.split(/\r?\n/).find((row) => row.startsWith('"3"'));
  expect(pageThree).toContain('"black-and-white"');
});

test("static action inspector reports JavaScript without executing it", async ({ page }) => {
  await gotoTool(page, "pdf-javascript-action-inspector"); await upload(page, actionPdf);
  const output = await saveResult(page, "Inspect PDF actions"), csv = await fs.readFile(output, "utf8");
  expect(csv).toContain("JavaScript action (not executed)");
  expect(csv).toContain("OpenAction");
  expect(csv).not.toContain("must not execute");
});

test("dimension normalizer produces equal A4 pages from mixed dimensions", async ({ page }) => {
  await gotoTool(page, "pdf-dimension-normalizer"); await upload(page, inputPdf);
  const output = await saveResult(page, "Normalize page dimensions"), doc = await PDFDocument.load(await fs.readFile(output));
  expect(doc.getPageCount()).toBe(3);
  for (const resultPage of doc.getPages()) {
    expect(resultPage.getWidth()).toBeCloseTo(595.28, 0);
    expect(resultPage.getHeight()).toBeCloseTo(841.89, 0);
  }
});

test("content bounds finds visible marks and labels empty pages", async ({ page }) => {
  await gotoTool(page, "pdf-content-bounds"); await upload(page, inputPdf);
  const output = await saveResult(page, "Detect content bounds"), csv = await fs.readFile(output, "utf8");
  expect(csv).toContain("approximate rendered-pixel bounds");
  expect(csv).toContain('"3","","","","","","","","","no visible marks found"');
});

test("image resolution auditor reports image dimensions and estimated DPI", async ({ page }) => {
  await gotoTool(page, "pdf-image-resolution-auditor"); await upload(page, inputPdf);
  const output = await saveResult(page, "Audit embedded image resolution"), csv = await fs.readFile(output, "utf8");
  expect(csv).toContain('"8","8"');
  expect(csv).toContain('"estimatedDpiX"');
});

test("metadata comparator marks changed and matching values", async ({ page }) => {
  await gotoTool(page, "pdf-metadata-comparator"); await upload(page, inputPdf); await upload(page, otherPdf);
  const output = await saveResult(page, "Compare PDF metadata"), csv = await fs.readFile(output, "utf8");
  expect(csv).toContain('"title","Comparison A","Comparison B","changed"');
  expect(csv).toContain('"author","ToolQube QA","ToolQube QA","match"');
});

test("Batch 1 routes expose canonical metadata and fit a phone viewport", async ({ page }) => {
  const slugs = ["pdf-page-number-extractor", "pdf-toc-generator", "pdf-contact-sheet", "pdf-page-text-density", "pdf-page-color-classifier", "pdf-javascript-action-inspector", "pdf-dimension-normalizer", "pdf-content-bounds", "pdf-image-resolution-auditor", "pdf-metadata-comparator"];
  await page.setViewportSize({ width: 390, height: 844 });
  for (const slug of slugs) {
    await gotoTool(page, slug);
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", new RegExp(slug));
    const bounds = await page.evaluate(() => ({ width: document.documentElement.clientWidth, scroll: document.documentElement.scrollWidth }));
    expect(bounds.scroll).toBeLessThanOrEqual(bounds.width + 1);
  }
});
