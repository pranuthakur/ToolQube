import { test, expect, type Page } from "@playwright/test";
import * as fs from "node:fs/promises";
import * as path from "node:path";
import JSZip from "jszip";
import { PDFArray, PDFDict, PDFDocument, PDFName, StandardFonts, rgb } from "pdf-lib";

const OUT = path.join(__dirname, "results", "batch5");
const pdfPath = path.join(OUT, "sample.pdf"), attachmentPath = path.join(OUT, "readme.txt");

test.beforeAll(async () => {
  await fs.mkdir(OUT, { recursive: true });
  const doc = await PDFDocument.create(), font = await doc.embedFont(StandardFonts.Helvetica);
  const p1 = doc.addPage([240, 120]), p2 = doc.addPage([240, 120]), p3 = doc.addPage([240, 120]);
  p1.drawText("Black page one", { x: 20, y: 70, size: 14, font, color: rgb(0, 0, 0) });
  p2.drawText("Black page two", { x: 20, y: 70, size: 14, font, color: rgb(0, 0, 0) });
  p3.drawRectangle({ x: 20, y: 20, width: 180, height: 80, color: rgb(1, 0, 0) });
  const form = doc.getForm();
  const text = form.createTextField("applicant.name"); text.setText("Ada Lovelace"); text.addToPage(p1, { x: 20, y: 35, width: 120, height: 20, font });
  const check = form.createCheckBox("terms.accepted"); check.check(); check.addToPage(p1, { x: 160, y: 35, width: 16, height: 16 });
  form.updateFieldAppearances(font);
  await doc.attach(new TextEncoder().encode("This attached file is data only."), "note.txt", { mimeType: "text/plain" });
  await fs.writeFile(pdfPath, await doc.save());
  await fs.writeFile(attachmentPath, "secondary attachment contents");
});

async function ready(page: Page, slug: string) {
  await page.goto(`/tools/${slug}`);
  await expect(page.locator("h1")).toBeVisible();
  await page.waitForLoadState("networkidle");
  await page.waitForTimeout(300);
}
async function uploadPdf(page: Page, action: string) {
  const input = page.locator('input[type="file"]').first(); await expect(input).toBeAttached({ timeout: 30000 });
  await input.setInputFiles(pdfPath);
  await expect(page.getByRole("button", { name: action })).toBeEnabled({ timeout: 30000 });
}
async function downloadResult(page: Page, action: string) {
  await page.getByRole("button", { name: action }).click();
  const button = page.getByRole("button", { name: "Download", exact: true }).last();
  await expect(button).toBeVisible({ timeout: 30000 });
  const [event] = await Promise.all([page.waitForEvent("download"), button.click()]);
  const output = path.join(OUT, event.suggestedFilename()); await event.saveAs(output);
  expect((await fs.stat(output)).size).toBeGreaterThan(40); return output;
}

test("PDF page box editor creates a valid PDF with the requested crop margins", async ({ page }) => {
  await ready(page, "pdf-page-box-editor"); await uploadPdf(page, "Edit page boxes");
  const output = await downloadResult(page, "Edit page boxes"); const doc = await PDFDocument.load(await fs.readFile(output));
  expect(doc.getPageCount()).toBe(3);
  expect(doc.getPage(0).getCropBox()).toMatchObject({ x: 12, y: 12, width: 216, height: 96 });
});

test("PDF color usage analyzer identifies a rendered color page", async ({ page }) => {
  await ready(page, "pdf-color-usage-analyzer"); await uploadPdf(page, "Analyze color usage");
  const output = await downloadResult(page, "Analyze color usage"), csv = await fs.readFile(output, "utf8");
  expect(csv).toContain("estimatedColorPixelsPercent");
  const colorPage = csv.split(/\r?\n/).find((line) => line.startsWith('"3"')) ?? "";
  expect(Number(colorPage.split(",")[2]?.replaceAll('"', ""))).toBeGreaterThan(1);
});

test("PDF ink coverage estimator exports approximate channel values", async ({ page }) => {
  await ready(page, "pdf-ink-coverage-estimator"); await uploadPdf(page, "Estimate ink coverage");
  const output = await downloadResult(page, "Estimate ink coverage"), csv = await fs.readFile(output, "utf8");
  expect(csv).toContain("approximateCyanPercent"); expect(csv).toContain("approximateTotalInkPercent");
  const redPage = csv.split(/\r?\n/).find((line) => line.startsWith('"3"')) ?? "";
  expect(Number(redPage.split(",")[2]?.replaceAll('"', ""))).toBeGreaterThan(10);
});

test("PDF print cost calculator classifies pages and applies the entered rates", async ({ page }) => {
  await ready(page, "pdf-print-cost-calculator"); await uploadPdf(page, "Estimate print cost");
  const output = await downloadResult(page, "Estimate print cost"), csv = await fs.readFile(output, "utf8");
  expect(csv).toContain("estimatedType");
  const records = csv.split(/\r?\n/).slice(1).filter(Boolean);
  expect(records.filter((line) => line.includes('"monochrome"')).length).toBe(2);
  expect(records.filter((line) => line.includes('"color"')).length).toBe(1);
  expect(records.reduce((sum, line) => sum + Number(line.match(/"([0-9.]+)"$/)?.[1] ?? 0), 0)).toBeCloseTo(0.7, 2);
});

test("PDF attachment extractor packages embedded files without opening them", async ({ page }) => {
  await ready(page, "pdf-attachment-extractor"); await uploadPdf(page, "Extract attachments");
  const output = await downloadResult(page, "Extract attachments"); const zip = await JSZip.loadAsync(await fs.readFile(output));
  expect(Object.keys(zip.files)).toContain("note.txt");
  expect(await zip.file("note.txt")!.async("string")).toBe("This attached file is data only.");
});

test("PDF attachment embedder saves selected files in the PDF name tree", async ({ page }) => {
  await ready(page, "pdf-attachment-embedder"); const pdfInput = page.locator('input[type="file"]').first(); await expect(pdfInput).toBeAttached({ timeout: 30000 }); await pdfInput.setInputFiles(pdfPath);
  const attachInput = page.getByLabel("Files to embed"); await expect(attachInput).toBeAttached({ timeout: 30000 });
  await attachInput.setInputFiles(attachmentPath); await expect(page.getByRole("button", { name: "Embed attachments" })).toBeEnabled();
  const output = await downloadResult(page, "Embed attachments"), doc = await PDFDocument.load(await fs.readFile(output));
  const names = doc.catalog.lookup(PDFName.of("Names"), PDFDict), embedded = names.lookup(PDFName.of("EmbeddedFiles"), PDFDict);
  const entries = embedded.lookup(PDFName.of("Names"), PDFArray);
  expect(entries.size()).toBe(4);
});

test("PDF form field inspector reads names, types, text and checkboxes", async ({ page }) => {
  await ready(page, "pdf-form-field-inspector"); await uploadPdf(page, "Inspect form fields");
  const output = await downloadResult(page, "Inspect form fields"), csv = await fs.readFile(output, "utf8");
  expect(csv).toContain("applicant.name"); expect(csv).toContain("Ada Lovelace");
  expect(csv).toContain("terms.accepted"); expect(csv).toContain("CheckBox"); expect(csv).toContain("true");
});

test("PDF form data exporter produces parseable JSON values", async ({ page }) => {
  await ready(page, "pdf-form-data-exporter"); await uploadPdf(page, "Export form data");
  const output = await downloadResult(page, "Export form data"), fields = JSON.parse(await fs.readFile(output, "utf8"));
  expect(fields).toEqual(expect.arrayContaining([
    { name: "applicant.name", value: "Ada Lovelace" },
    { name: "terms.accepted", value: true },
  ]));
});

test("Text n-gram analyzer counts word pairs and downloads CSV", async ({ page }) => {
  await ready(page, "text-ngram-analyzer");
  await page.getByLabel("Input text").fill("alpha beta alpha beta gamma");
  const output = await downloadResult(page, "Analyze n-grams"), csv = await fs.readFile(output, "utf8");
  expect(csv).toContain('"alpha beta","2"'); expect(csv).toContain('"beta alpha","1"');
  await page.getByRole("button", { name: "Start over" }).click(); await expect(page.getByLabel("Input text")).toHaveValue("");
});

test("Text concordance returns whole-word matches with surrounding context", async ({ page }) => {
  await ready(page, "text-concordance");
  await page.getByLabel("Input text").fill("The fox jumps over a log. Fox rests; foxes are quick.");
  await page.getByLabel("Keyword or phrase").fill("fox"); await page.getByLabel("Whole word").check();
  const output = await downloadResult(page, "Generate concordance"), csv = await fs.readFile(output, "utf8");
  expect(csv).toContain("⟦fox⟧"); expect(csv).toContain("⟦Fox⟧"); expect(csv).not.toContain("⟦Foxes⟧");
  expect(csv.split(/\r?\n/)).toHaveLength(3);
});

test("all Batch 5 routes have canonical metadata and mobile layout", async ({ page }) => {
  const slugs = ["pdf-page-box-editor", "pdf-color-usage-analyzer", "pdf-ink-coverage-estimator", "pdf-print-cost-calculator", "pdf-attachment-extractor", "pdf-attachment-embedder", "pdf-form-field-inspector", "pdf-form-data-exporter", "text-ngram-analyzer", "text-concordance"];
  await page.setViewportSize({ width: 390, height: 844 });
  for (const slug of slugs) {
    await ready(page, slug); await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", new RegExp(slug));
    const dims = await page.evaluate(() => ({ width: document.documentElement.clientWidth, scroll: document.documentElement.scrollWidth }));
    expect(dims.scroll).toBeLessThanOrEqual(dims.width + 1);
  }
});
