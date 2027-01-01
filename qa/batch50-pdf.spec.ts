import { test, expect } from "@playwright/test";
import * as fs from "node:fs";
import * as path from "node:path";
import { PDFDocument, PDFName, PDFArray, PDFRawStream } from "pdf-lib";
import { openTool, F, uploadFiles, runAndDownload, pagesOf, isValidPdf, magic, batch50Out } from "./batch50.helpers";

const PDF_MIME = "application/pdf";

async function annotsOf(pdfPath: string): Promise<number> {
  const doc = await PDFDocument.load(fs.readFileSync(pdfPath), { ignoreEncryption: true });
  let n = 0;
  for (const p of doc.getPages()) {
    const a = p.node.Annots();
    if (a instanceof PDFArray) n += a.size();
  }
  return n;
}

/** Build a small PDF containing a JPEG image, for extract-images testing. */
async function pdfWithJpeg(): Promise<Buffer> {
  const jpg = new Uint8Array(fs.readFileSync(F("photo.jpg"))); // copy out of Buffer pool
  const doc = await PDFDocument.create();
  const img = await doc.embedJpg(jpg);
  const page = doc.addPage([300, 300]);
  page.drawImage(img, { x: 20, y: 20, width: 200, height: 200 });
  return Buffer.from(await doc.save());
}

test.describe("Batch 50 — PDF tools", () => {
  test("pdf-booklet reorders pages into imposed sheets", async ({ page }) => {
    await openTool(page, "pdf-booklet", "Booklet");
    await uploadFiles(page, [{ name: "doc3.pdf", mimeType: PDF_MIME, buffer: fs.readFileSync(F("doc3.pdf")) }]);
    const out = await runAndDownload(page, "Make booklet");
    expect(out).toMatch(/\.pdf$/);
    // 3 pages -> padded to 4 imposed pages
    expect(await pagesOf(out)).toBe(4);
    expect(await isValidPdf(out)).toBe(true);
  });

  test("pdf-page-labels writes PageLabels into catalog", async ({ page }) => {
    await openTool(page, "pdf-page-labels", "Page Label");
    await uploadFiles(page, [{ name: "doc2.pdf", mimeType: PDF_MIME, buffer: fs.readFileSync(F("doc2.pdf")) }]);
    await page.getByLabel("Label prefix").fill("A-");
    const out = await runAndDownload(page, "Apply labels");
    const doc = await PDFDocument.load(fs.readFileSync(out));
    const labels = doc.catalog.lookup(PDFName.of("PageLabels"));
    expect(labels).toBeTruthy();
    expect(await pagesOf(out)).toBe(2);
  });

  test("pdf-bates-numbering stamps every page", async ({ page }) => {
    await openTool(page, "pdf-bates-numbering", "Bates");
    await uploadFiles(page, [{ name: "doc3.pdf", mimeType: PDF_MIME, buffer: fs.readFileSync(F("doc3.pdf")) }]);
    await page.getByLabel("Bates prefix").fill("TQ");
    const out = await runAndDownload(page, "Stamp Bates numbers");
    expect(await isValidPdf(out)).toBe(true);
    expect(await pagesOf(out)).toBe(3);
  });

  test("extract-pdf-images pulls JPEGs into a ZIP", async ({ page }) => {
    await openTool(page, "extract-pdf-images", "Extract PDF Images");
    const buf = await pdfWithJpeg();
    await uploadFiles(page, [{ name: "withimg.pdf", mimeType: PDF_MIME, buffer: buf }]);
    const out = await runAndDownload(page, "Extract images");
    expect(out).toMatch(/\.zip$/);
    expect(magic(out, [0x50, 0x4b])).toBe(true);
  });

  test("remove-pdf-annotations strips link annots", async ({ page }) => {
    // first create a linked PDF via the add-links tool
    await openTool(page, "add-links-pdf", "Add Links");
    await uploadFiles(page, [{ name: "doc2.pdf", mimeType: PDF_MIME, buffer: fs.readFileSync(F("doc2.pdf")) }]);
    await page.getByLabel("Link URL").fill("https://example.com");
    const linked = await runAndDownload(page, "Add links");
    expect(await annotsOf(linked)).toBeGreaterThan(0);

    await openTool(page, "remove-pdf-annotations", "Remove PDF Annotations");
    const linkedBuf = fs.readFileSync(linked);
    await uploadFiles(page, [{ name: "linked.pdf", mimeType: PDF_MIME, buffer: linkedBuf }]);
    const clean = await runAndDownload(page, "Remove annotations");
    expect(await annotsOf(clean)).toBe(0);
    expect(await isValidPdf(clean)).toBe(true);
  });

  test("pdf-n-up imposes 2x2 grid onto one sheet", async ({ page }) => {
    await openTool(page, "pdf-n-up", "N-Up");
    await uploadFiles(page, [{ name: "doc3.pdf", mimeType: PDF_MIME, buffer: fs.readFileSync(F("doc3.pdf")) }]);
    const out = await runAndDownload(page, "Impose pages");
    expect(await isValidPdf(out)).toBe(true);
    expect(await pagesOf(out)).toBe(1); // 3 pages fit one 2x2 sheet
  });

  test("pdf-grayscale keeps page count and stays valid", async ({ page }) => {
    await openTool(page, "pdf-grayscale", "Grayscale");
    await uploadFiles(page, [{ name: "doc3.pdf", mimeType: PDF_MIME, buffer: fs.readFileSync(F("doc3.pdf")) }]);
    const out = await runAndDownload(page, "Convert to grayscale", 90000);
    expect(await isValidPdf(out)).toBe(true);
    expect(await pagesOf(out)).toBe(3);
  });

  test("pdf-to-pdfa preserves text by default and supports selective image pages", async ({ page }) => {
    await openTool(page, "pdf-to-pdfa", "PDF/A");
    const input = await PDFDocument.create();
    for (const text of ["Keep", "Render"]) input.addPage([300, 200]).drawText(text, { x: 15, y: 100 });
    await uploadFiles(page, [{ name: "two.pdf", mimeType: PDF_MIME, buffer: Buffer.from(await input.save()) }]);
    const images = page.getByRole("checkbox", { name: /Image-based archival/ });
    await expect(images).not.toBeChecked();
    for (const render of [false, true]) {
      if (render) {
        await images.check();
        await page.getByLabel("Pages to render").fill("2");
      }
      const out = await runAndDownload(page, "Prepare for PDF/A");
      const doc = await PDFDocument.load(fs.readFileSync(out));
      expect(doc.catalog.has(PDFName.of("MarkInfo"))).toBe(false);
      const metadata = doc.catalog.lookup(PDFName.of("Metadata"));
      if (!(metadata instanceof PDFRawStream)) throw new Error("Missing XMP stream");
      expect(metadata.dict.has(PDFName.of("Filter"))).toBe(false);
      expect(new TextDecoder().decode(metadata.contents)).toContain("<pdfaid:conformance>B</pdfaid:conformance>");
      expect(doc.catalog.lookup(PDFName.of("OutputIntents"), PDFArray).size()).toBe(1);
      expect(doc.getPageCount()).toBe(2);
      for (const [index, sheet] of doc.getPages().entries()) {
        expect(sheet.getSize()).toEqual({ width: 300, height: 200 });
        const resources = sheet.node.normalizedEntries();
        const raster = render && index === 1;
        expect(resources.Font.keys().length > 0).toBe(!raster);
        expect(resources.XObject.keys()).toHaveLength(raster ? 1 : 0);
      }
    }
  });

  test("encrypt-pdf then decrypt-pdf round-trips", async ({ page }) => {
    // encrypt requires classic xref tables — generate one without object streams
    const classic = await PDFDocument.create();
    classic.addPage([300, 300]);
    classic.addPage([300, 300]);
    const classicBuf = Buffer.from(await classic.save({ useObjectStreams: false }));

    await openTool(page, "encrypt-pdf", "Encrypt PDF");
    await uploadFiles(page, [{ name: "classic.pdf", mimeType: PDF_MIME, buffer: classicBuf }]);
    await page.getByLabel("User password").fill("tq-test-123");
    const enc = await runAndDownload(page, "Encrypt PDF");
    // encrypted file must contain an /Encrypt entry and NOT load unencrypted
    const encBytes = fs.readFileSync(enc, "latin1");
    expect(encBytes).toContain("/Encrypt");
    await expect(isValidPdf(enc)).resolves.toBe(false);

    await openTool(page, "decrypt-pdf", "Decrypt PDF");
    await uploadFiles(page, [{ name: "enc.pdf", mimeType: PDF_MIME, buffer: fs.readFileSync(enc) }]);
    await page.getByLabel("Password").fill("tq-test-123");
    const dec = await runAndDownload(page, "Decrypt PDF");
    expect(await isValidPdf(dec)).toBe(true);
    expect(await pagesOf(dec)).toBe(2);
    expect(fs.readFileSync(dec, "latin1")).not.toContain("/Encrypt");
  });

  test("pdf-repair handles a corrupt file gracefully", async ({ page }) => {
    await openTool(page, "pdf-repair", "Repair");
    await uploadFiles(page, [{ name: "corrupt.pdf", mimeType: PDF_MIME, buffer: fs.readFileSync(F("corrupt.pdf")) }]);
    await page.getByRole("button", { name: "Repair PDF" }).click();
    // either a result or an error toast — must not crash
    const outcome = await Promise.race([
      page.getByRole("button", { name: "Download", exact: true }).waitFor({ timeout: 30000 }).then(() => "download"),
      page.locator(".toast").waitFor({ timeout: 30000 }).then(() => "toast"),
    ]);
    expect(["download", "toast"]).toContain(outcome);
  });

  test("pdf-page-background produces valid PDF", async ({ page }) => {
    await openTool(page, "pdf-page-background", "Background");
    await uploadFiles(page, [{ name: "doc2.pdf", mimeType: PDF_MIME, buffer: fs.readFileSync(F("doc2.pdf")) }]);
    const out = await runAndDownload(page, "Change background", 90000);
    expect(await isValidPdf(out)).toBe(true);
    expect(await pagesOf(out)).toBe(2);
  });

  test("pdf-ocr extracts text from a PDF page", async ({ page }) => {
    test.setTimeout(180000);
    await openTool(page, "pdf-ocr", "OCR");
    await uploadFiles(page, [{ name: "text-heavy.pdf", mimeType: PDF_MIME, buffer: fs.readFileSync(F("text-heavy.pdf")) }]);
    await page.getByLabel("Page range").fill("1-1");
    const out = await runAndDownload(page, "Run OCR", 150000);
    expect(out).toMatch(/\.txt$/);
    const text = fs.readFileSync(out, "utf8");
    expect(text).toContain("Page 1");
  });
});
