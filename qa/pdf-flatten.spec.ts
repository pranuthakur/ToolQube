import { test, expect, type Page } from "@playwright/test";
import * as fs from "node:fs";
import * as path from "node:path";
import { PDFDocument } from "pdf-lib";
import { openTool } from "./batch11.helpers";

const F = (name: string) => path.join(__dirname, "fixtures", name);
const OUT = path.join(__dirname, "results");
fs.mkdirSync(OUT, { recursive: true });

let formPdf = "";

test.beforeAll(async () => {
  const doc = await PDFDocument.create();
  const page = doc.addPage([300, 300]);
  const form = doc.getForm();
  const field = form.createTextField("qa.name");
  field.setText("Jane Doe");
  field.addToPage(page, { x: 50, y: 200, width: 180, height: 24 });
  formPdf = path.join(OUT, "flatten-fixture.pdf");
  fs.writeFileSync(formPdf, await doc.save());
});

async function flatten(page: Page, file: string, action = "Flatten supported form fields") {
  await openTool(page, "pdf-flatten");
  await page.locator('input[type="file"]').first().setInputFiles(file);
  await expect(page.getByRole("button", { name: action, exact: true })).toBeEnabled({ timeout: 30000 });
  await page.getByRole("button", { name: action, exact: true }).click();
  const dlBtn = page.getByRole("button", { name: "Download", exact: true }).last();
  await expect(dlBtn).toBeVisible({ timeout: 60000 });
  const [dl] = await Promise.all([page.waitForEvent("download", { timeout: 30000 }), dlBtn.click()]);
  const out = path.join(OUT, dl.suggestedFilename());
  await dl.saveAs(out);
  return out;
}

test("PDF Flatten removes interactive form fields and keeps a valid PDF", async ({ page }) => {
  const out = await flatten(page, formPdf);
  const doc = await PDFDocument.load(fs.readFileSync(out));
  expect(doc.getPageCount()).toBe(1);
  expect(doc.getForm().getFields()).toHaveLength(0);
  expect(fs.readFileSync(out).subarray(0, 5).toString("latin1")).toBe("%PDF-");
});

test("PDF Flatten reports PDFs without form fields", async ({ page }) => {
  await openTool(page, "pdf-flatten");
  await page.locator('input[type="file"]').first().setInputFiles(F("doc2.pdf"));
  await expect(page.getByRole("button", { name: "Flatten supported form fields", exact: true })).toBeEnabled({ timeout: 30000 });
  await page.getByRole("button", { name: "Flatten supported form fields", exact: true }).click();
  await expect(page.getByText(/No AcroForm fields found/)).toBeVisible({ timeout: 60000 });
  const dlBtn = page.getByRole("button", { name: "Download", exact: true }).last();
  const [dl] = await Promise.all([page.waitForEvent("download", { timeout: 30000 }), dlBtn.click()]);
  const out = path.join(OUT, dl.suggestedFilename());
  await dl.saveAs(out);
  const doc = await PDFDocument.load(fs.readFileSync(out));
  expect(doc.getPageCount()).toBeGreaterThan(0);
});
