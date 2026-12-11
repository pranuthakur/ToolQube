import { test, expect } from "@playwright/test";
import * as fs from "node:fs";
import * as path from "node:path";
import { PDFDocument, PDFRawStream, StandardFonts, decodePDFRawStream } from "pdf-lib";
import { openTool } from "./batch11.helpers";

const OUT = path.join(__dirname, "results");
fs.mkdirSync(OUT, { recursive: true });

const SECRET = "TOP SECRET CODE 42";
let secretPdf = "";

test.beforeAll(async () => {
  const doc = await PDFDocument.create();
  const page = doc.addPage([300, 300]);
  const f = await doc.embedFont(StandardFonts.Helvetica);
  page.drawText("Public heading", { x: 50, y: 40, size: 14, font: f });
  page.drawText(SECRET, { x: 50, y: 260, size: 18, font: f });
  secretPdf = path.join(OUT, "redact-fixture.pdf");
  fs.writeFileSync(secretPdf, await doc.save());
});

function pageContentText(doc: PDFDocument, pageIndex: number): string {
  const page = doc.getPage(pageIndex);
  const contents = page.node.Contents();
  const streams: PDFRawStream[] = [];
  const visit = (obj: unknown) => {
    const resolved = doc.context.lookup(obj as never);
    if (resolved instanceof PDFRawStream) streams.push(resolved);
    else if (resolved && typeof resolved === "object" && "asArray" in resolved) {
      for (const entry of (resolved as { asArray: () => unknown[] }).asArray()) visit(entry);
    }
  };
  if (contents) visit(contents);
  return streams.map((s) => Buffer.from(decodePDFRawStream(s).decode()).toString("latin1")).join("\n");
}

test("PDF Redaction permanently removes concealed text from the output", async ({ page }) => {
  await openTool(page, "pdf-redaction");
  await page.locator('input[type="file"]').first().setInputFiles(secretPdf);
  const preview = page.getByAltText("Redaction preview, page 1");
  await expect(preview).toBeVisible({ timeout: 60000 });

  const box = (await preview.boundingBox())!;
  // Drag a rectangle over the upper-left area where the secret text is drawn.
  await page.mouse.move(box.x + box.width * 0.1, box.y + box.height * 0.08);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.7, box.y + box.height * 0.35, { steps: 8 });
  await page.mouse.up();
  await expect(page.getByRole("button", { name: /Undo last mark \(1\)/ })).toBeVisible();

  await page.getByRole("button", { name: "Apply permanent redactions" }).click();
  const dlBtn = page.getByRole("button", { name: "Download", exact: true }).last();
  await expect(dlBtn).toBeVisible({ timeout: 120000 });
  const [dl] = await Promise.all([page.waitForEvent("download", { timeout: 60000 }), dlBtn.click()]);
  const out = path.join(OUT, dl.suggestedFilename());
  await dl.saveAs(out);

  const raw = fs.readFileSync(out);
  expect(raw.subarray(0, 5).toString("latin1")).toBe("%PDF-");
  expect(raw.toString("latin1")).not.toContain(SECRET);

  const doc = await PDFDocument.load(raw);
  expect(doc.getPageCount()).toBe(1);
  const content = pageContentText(doc, 0);
  expect(content).not.toMatch(/\bTj\b|\bTJ\b/);
  expect(content).toMatch(/\bDo\b/); // page is a single raster image XObject

  // End-to-end: the app's own PDF text extractor must find no selectable text.
  await page.goto("/tools/pdf-to-text");
  await page.locator('input[type="file"]').first().setInputFiles(out);
  await expect(page.locator(".toast").filter({ hasText: /No selectable text|OCR/i })).toBeVisible({ timeout: 60000 });
});
