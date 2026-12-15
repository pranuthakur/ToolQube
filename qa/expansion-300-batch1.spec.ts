import { expect, test, type Page } from "@playwright/test";
import * as fs from "node:fs/promises";
import * as path from "node:path";
import { PDFDocument, PDFName, PDFString, StandardFonts, degrees } from "pdf-lib";
import { gotoTool } from "./readiness";

const OUT = path.join(__dirname, "results", "expansion-300-batch1");
const mainPdf = path.join(OUT, "main.pdf"), formPdf = path.join(OUT, "form.pdf"), secondPdf = path.join(OUT, "second.pdf");

test.beforeAll(async () => {
  await fs.mkdir(OUT, { recursive: true });
  const doc = await PDFDocument.create(), font = await doc.embedFont(StandardFonts.Helvetica);
  doc.setTitle("A tagged sample");
  doc.catalog.set(PDFName.of("Lang"), PDFString.of("en-US"));
  const marked = doc.context.obj({ Marked: true }); doc.catalog.set(PDFName.of("MarkInfo"), doc.context.register(marked));
  const first = doc.addPage([240, 120]); first.drawText("First page", { x: 20, y: 70, font });
  const second = doc.addPage([320, 440]); second.drawText("Second page", { x: 20, y: 70, font }); second.setRotation(degrees(90));
  doc.addPage([240, 120]);
  const uriAction = doc.context.register(doc.context.obj({ Type: PDFName.of("Action"), S: PDFName.of("URI"), URI: PDFString.of("not a URL") }));
  first.node.addAnnot(doc.context.register(doc.context.obj({ Type: PDFName.of("Annot"), Subtype: PDFName.of("Link"), Rect: [0, 0, 100, 30], A: uriAction })));
  const groupRef = doc.context.register(doc.context.obj({ Type: PDFName.of("OCG"), Name: PDFString.of("Draft layer") }));
  const defaultConfig = doc.context.obj({ ON: [groupRef] });
  doc.catalog.set(PDFName.of("OCProperties"), doc.context.register(doc.context.obj({ OCGs: [groupRef], D: defaultConfig })));
  await fs.writeFile(mainPdf, await doc.save());

  const fields = await PDFDocument.create(); fields.addPage([240, 120]);
  const form = fields.getForm(); form.createTextField("Name").setText("Ada"); form.createTextField("Keep").setText("Keep me");
  await fs.writeFile(formPdf, await fields.save());

  const other = await PDFDocument.create(); other.addPage([100, 100]); other.addPage([100, 100]);
  await fs.writeFile(secondPdf, await other.save());
});

async function upload(page: Page, filePath: string, index = 0) {
  const input = page.locator('input[type="file"][data-upload-ready="true"]').nth(index);
  await expect(input).toBeAttached({ timeout: 20_000 }); await input.setInputFiles(filePath);
}
async function download(page: Page, button: string) {
  await page.getByRole("button", { name: button, exact: true }).click();
  await expect(page.getByTestId("result-download")).toBeVisible({ timeout: 30_000 });
  const [event] = await Promise.all([page.waitForEvent("download"), page.getByTestId("result-download").click()]);
  const output = path.join(OUT, event.suggestedFilename()); await event.saveAs(output);
  expect((await fs.stat(output)).size).toBeGreaterThan(40); return output;
}

test("link checker identifies malformed URI without fetching external targets", async ({ page }) => {
  await gotoTool(page, "pdf-broken-link-checker"); await upload(page, mainPdf);
  const out = await download(page, "Check PDF links"), csv = await fs.readFile(out, "utf8");
  expect(csv).toContain("malformed URL"); expect(csv).toContain("not a URL"); expect(csv).toContain("External availability was not checked");
});

test("accessibility inspector reports detectable language and tagging indicators", async ({ page }) => {
  await gotoTool(page, "pdf-accessibility-inspector"); await upload(page, mainPdf);
  const csv = await fs.readFile(await download(page, "Inspect accessibility indicators"), "utf8");
  expect(csv).toContain('"document language","present","en-US"'); expect(csv).toContain('"marked content indicator","present"'); expect(csv).toContain("Not PDF/UA certification");
});

test("optional content inspector reports PDF layer names and default visibility", async ({ page }) => {
  await gotoTool(page, "pdf-ocg-inspector"); await upload(page, mainPdf);
  const csv = await fs.readFile(await download(page, "Inspect PDF layers"), "utf8");
  expect(csv).toContain("Draft layer"); expect(csv).toContain("on");
});

test("page repeater emits the requested grouped page count", async ({ page }) => {
  await gotoTool(page, "pdf-page-range-repeater"); await upload(page, mainPdf);
  await page.getByLabel("Pages or ranges").fill("1,3"); await page.getByLabel("Repeat count").fill("3");
  await expect(page.getByRole("button", { name: "Repeat selected pages" })).toBeEnabled({ timeout: 20_000 });
  const order = await page.locator("p.font-mono.text-xs").textContent();
  expect(order).toMatch(/1.*3.*1.*3.*1.*3/);
  const output = await download(page, "Repeat selected pages"), doc = await PDFDocument.load(await fs.readFile(output));
  expect(doc.getPageCount()).toBe(6);
});

test("page interleaver handles unequal PDF lengths", async ({ page }) => {
  await gotoTool(page, "pdf-page-interleaver");
  const input = page.locator('input[type="file"][data-upload-ready="true"]');
  await expect(input).toBeAttached(); await input.setInputFiles([mainPdf, secondPdf]);
  const output = await download(page, "Interleave PDF pages"), doc = await PDFDocument.load(await fs.readFile(output));
  expect(doc.getPageCount()).toBe(5);
  expect(doc.getPage(0).getWidth()).toBe(240); expect(doc.getPage(1).getWidth()).toBe(100); expect(doc.getPage(4).getWidth()).toBe(240);
});

test("text layer report separates selectable text from blank pages", async ({ page }) => {
  await gotoTool(page, "pdf-text-layer-inspector"); await upload(page, mainPdf);
  const csv = await fs.readFile(await download(page, "Inspect text coverage"), "utf8");
  expect(csv).toContain('"1","10"'); expect(csv).toContain("image-only or text-less candidate");
});

test("field renamer preserves value and changes the field name", async ({ page }) => {
  await gotoTool(page, "pdf-form-field-renamer"); await upload(page, formPdf);
  await expect(page.getByRole("option", { name: "Name" })).toBeAttached({ timeout: 20_000 });
  await page.getByLabel("New field name").fill("FullName");
  const output = await download(page, "Rename field"), doc = await PDFDocument.load(await fs.readFile(output)), fields = doc.getForm().getFields();
  expect(fields.map((field) => field.getName())).toContain("FullName"); expect(doc.getForm().getTextField("FullName").getText()).toBe("Ada");
});

test("field remover cleans selected widgets and preserves other fields", async ({ page }) => {
  await gotoTool(page, "pdf-form-field-remover"); await upload(page, formPdf);
  const checkbox = page.getByRole("checkbox", { name: "Name" }); await expect(checkbox).toBeVisible({ timeout: 20_000 }); await checkbox.check();
  const output = await download(page, "Remove selected fields"), doc = await PDFDocument.load(await fs.readFile(output)), names = doc.getForm().getFields().map((field) => field.getName());
  expect(names).toEqual(["Keep"]);
});

test("revision inspector reports raw incremental markers with heuristic caveat", async ({ page }) => {
  await gotoTool(page, "pdf-revision-history-inspector"); await upload(page, mainPdf);
  const csv = await fs.readFile(await download(page, "Inspect revision markers"), "utf8");
  expect(csv).toContain("%%EOF markers"); expect(csv).toContain("forensic parser");
});

test("rotation auditor exports page-level rotation metadata", async ({ page }) => {
  await gotoTool(page, "pdf-page-rotation-auditor"); await upload(page, mainPdf);
  const csv = await fs.readFile(await download(page, "Audit page rotations"), "utf8");
  expect(csv).toContain('"2","90","landscape-like"'); expect(csv).toContain("Rotation metadata only");
});
