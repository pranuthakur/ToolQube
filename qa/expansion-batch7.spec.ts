import { test, expect, type Page } from "@playwright/test";
import JSZip from "jszip";
import * as XLSX from "xlsx";
import * as fs from "node:fs/promises";
import * as path from "node:path";

const OUT = path.join(__dirname, "results", "batch7");
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/G9sAAAAASUVORK5CYII=", "base64");
const docxPath = path.join(OUT, "sample.docx"), pptxPath = path.join(OUT, "sample.pptx"), xlsxPath = path.join(OUT, "sample.xlsx"), bombPath = path.join(OUT, "bomb.pptx");

async function makeFixtures() {
  await fs.mkdir(OUT, { recursive: true });
  const doc = new JSZip();
  doc.file("[Content_Types].xml", '<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>');
  doc.file("_rels/.rels", '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>');
  doc.file("word/document.xml", '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><w:body><w:p><w:hyperlink r:id="rIdLink"><w:r><w:t>Open example</w:t></w:r></w:hyperlink></w:p><w:tbl><w:tr><w:tc><w:p><w:r><w:t>Name</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>City</w:t></w:r></w:p></w:tc></w:tr><w:tr><w:tc><w:p><w:r><w:t>Ada</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>London</w:t></w:r></w:p></w:tc></w:tr></w:tbl><w:sectPr/></w:body></w:document>');
  doc.file("word/_rels/document.xml.rels", '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rIdLink" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink" Target="https://example.com/docs" TargetMode="External"/></Relationships>');
  doc.file("docProps/core.xml", '<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/"><dc:title>Private title</dc:title><dc:creator>Ada Example</dc:creator><cp:lastModifiedBy>Other User</cp:lastModifiedBy><dcterms:created>2024-01-01T00:00:00Z</dcterms:created></cp:coreProperties>');
  doc.file("docProps/app.xml", '<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties"><Company>Example Corp</Company><Manager>Manager Name</Manager><Application>Test Writer</Application></Properties>');
  doc.file("word/media/image1.png", PNG);
  await fs.writeFile(docxPath, await doc.generateAsync({ type: "nodebuffer" }));

  const ppt = new JSZip();
  ppt.file("[Content_Types].xml", '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Default Extension="mp3" ContentType="audio/mpeg"/><Default Extension="mp4" ContentType="video/mp4"/></Types>');
  ppt.file("ppt/presentation.xml", '<p:presentation xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"/>');
  ppt.file("ppt/media/image1.png", PNG); ppt.file("ppt/media/audio1.mp3", Buffer.from([0x49, 0x44, 0x33, 0x01])); ppt.file("ppt/media/video1.mp4", Buffer.from([0, 0, 0, 0x18, 0x66, 0x74, 0x79, 0x70]));
  await fs.writeFile(pptxPath, await ppt.generateAsync({ type: "nodebuffer" }));

  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet([["id", "name"], [1, "Ada"], [1, "Ada"], [2, "Lin"]]), "Data");
  XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet([["id", "name"], [3, "Grace"], [4, "Lin"]]), "East");
  XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet([["value"], [3]]), "Summary");
  workbook.Sheets.Summary.B2 = { t: "n", v: 3, f: "1+2" };
  workbook.Sheets.Summary["!ref"] = "A1:B2";
  await fs.writeFile(xlsxPath, Buffer.from(XLSX.write(workbook, { bookType: "xlsx", type: "array" })));

  const bomb = new JSZip();
  bomb.file("[Content_Types].xml", "<Types/>"); bomb.file("ppt/presentation.xml", "<Presentation/>");
  bomb.file("ppt/media/repeated.bin", "A".repeat(2_000_000));
  await fs.writeFile(bombPath, await bomb.generateAsync({ type: "nodebuffer", compression: "DEFLATE", compressionOptions: { level: 9 } }));
}

test.beforeAll(makeFixtures);

async function ready(page: Page, slug: string) {
  await page.goto(`/tools/${slug}`); await expect(page.locator("h1")).toBeVisible(); await page.waitForLoadState("networkidle"); await page.waitForTimeout(300);
}
async function upload(page: Page, filepath: string, action: string) {
  const input = page.locator('input[type="file"]').first(); await expect(input).toBeAttached({ timeout: 30000 }); await input.setInputFiles(filepath);
  await expect(page.getByRole("button", { name: action, exact: true })).toBeEnabled({ timeout: 30000 });
}
async function downloadResult(page: Page, action: string) {
  await page.getByRole("button", { name: action, exact: true }).click();
  const button = page.getByRole("button", { name: "Download", exact: true }).last(); await expect(button).toBeVisible({ timeout: 30000 });
  const [event] = await Promise.all([page.waitForEvent("download"), button.click()]); await fs.mkdir(OUT, { recursive: true });
  const output = path.join(OUT, event.suggestedFilename()); await event.saveAs(output); expect((await fs.stat(output)).size).toBeGreaterThan(0); return output;
}

test("DOCX inspector reads properties, structure and media inventory", async ({ page }) => {
  await ready(page, "docx-inspector"); await upload(page, docxPath, "Inspect document");
  const output = await downloadResult(page, "Inspect document"), report = JSON.parse(await fs.readFile(output, "utf8"));
  expect(report.metadata.creator).toBe("Ada Example"); expect(report.metadata.title).toBe("Private title");
  expect(report.structure.sections).toBe(1); expect(report.structure.paragraphs).toBeGreaterThanOrEqual(4); expect(report.structure.tables).toBe(1);
  expect(report.media).toEqual([{ name: "image1.png", size: PNG.length }]);
});

test("DOCX image extractor downloads the original embedded image bytes", async ({ page }) => {
  await ready(page, "docx-image-extractor"); await upload(page, docxPath, "Extract images");
  const output = await downloadResult(page, "Extract images"), zip = await JSZip.loadAsync(await fs.readFile(output));
  expect(Object.keys(zip.files)).toContain("image1.png"); expect(Buffer.from(await zip.file("image1.png")!.async("uint8array"))).toEqual(PNG);
});

test("DOCX metadata cleaner clears supported properties and keeps document parts", async ({ page }) => {
  await ready(page, "docx-metadata-cleaner"); await upload(page, docxPath, "Clean metadata");
  const output = await downloadResult(page, "Clean metadata"), zip = await JSZip.loadAsync(await fs.readFile(output));
  expect(zip.file("word/document.xml")).not.toBeNull();
  const core = await zip.file("docProps/core.xml")!.async("string"), app = await zip.file("docProps/app.xml")!.async("string");
  expect(core).not.toContain("Ada Example"); expect(core).not.toContain("Private title"); expect(app).not.toContain("Example Corp");
});

test("DOCX hyperlink extractor resolves external targets without opening them", async ({ page }) => {
  await ready(page, "docx-hyperlink-extractor"); await upload(page, docxPath, "Extract hyperlinks");
  const output = await downloadResult(page, "Extract hyperlinks"), csv = await fs.readFile(output, "utf8");
  expect(csv).toContain('"Open example","https://example.com/docs","External"');
});

test("DOCX table extractor exports structured cell text as valid JSON", async ({ page }) => {
  await ready(page, "docx-table-extractor"); await upload(page, docxPath, "Extract tables");
  const output = await downloadResult(page, "Extract tables"), tables = JSON.parse(await fs.readFile(output, "utf8"));
  expect(tables).toEqual([{ table: 1, rows: [["Name", "City"], ["Ada", "London"]] }]);
});

test("XLSX workbook inspector reports sheet dimensions and formula types", async ({ page }) => {
  await ready(page, "xlsx-inspector"); await upload(page, xlsxPath, "Inspect workbook");
  const output = await downloadResult(page, "Inspect workbook"), report = JSON.parse(await fs.readFile(output, "utf8"));
  expect(report.sheetCount).toBe(3); expect(report.sheets.find((sheet: { name: string }) => sheet.name === "Data").dimensions).toMatchObject({ rows: 4, columns: 2 });
  expect(report.sheets.find((sheet: { name: string }) => sheet.name === "Summary").formulaCells).toBe(1);
  expect(report.populatedCells).toBeGreaterThan(10);
});

test("XLSX duplicate remover exports a parseable workbook with unique rows", async ({ page }) => {
  await ready(page, "xlsx-duplicate-row-remover"); await upload(page, xlsxPath, "Remove duplicate rows");
  await page.getByLabel("Worksheet").selectOption("Data");
  const output = await downloadResult(page, "Remove duplicate rows"), workbook = XLSX.read(await fs.readFile(output), { type: "buffer" });
  const rows = XLSX.utils.sheet_to_json<unknown[]>(workbook.Sheets.Data, { header: 1, raw: true });
  expect(rows).toEqual([["id", "name"], [1, "Ada"], [2, "Lin"]]);
});

test("XLSX sheet splitter packages valid one-sheet workbooks", async ({ page }) => {
  await ready(page, "xlsx-sheet-splitter"); await upload(page, xlsxPath, "Split selected sheets");
  const output = await downloadResult(page, "Split selected sheets"), archive = await JSZip.loadAsync(await fs.readFile(output));
  expect(Object.keys(archive.files).filter((name) => name.endsWith(".xlsx"))).toHaveLength(3);
  for (const entry of Object.values(archive.files).filter((item) => item.name.endsWith(".xlsx"))) {
    const part = XLSX.read(await entry.async("uint8array"), { type: "array" }); expect(part.SheetNames).toHaveLength(1);
  }
});

test("XLSX sheet merger combines rows and applies configurable header handling", async ({ page }) => {
  await ready(page, "xlsx-sheet-merger"); await upload(page, xlsxPath, "Merge selected sheets");
  await page.getByLabel("Add a source worksheet column").check();
  const output = await downloadResult(page, "Merge selected sheets"), workbook = XLSX.read(await fs.readFile(output), { type: "buffer" });
  const rows = XLSX.utils.sheet_to_json<unknown[]>(workbook.Sheets.Merged, { header: 1, raw: true });
  expect(rows).toEqual([["Source sheet", "id", "name"], ["Data", 1, "Ada"], ["Data", 1, "Ada"], ["Data", 2, "Lin"], ["East", 3, "Grace"], ["East", 4, "Lin"]]);
});

test("PPTX media extractor returns original image, audio and video bytes", async ({ page }) => {
  await ready(page, "pptx-media-extractor"); await upload(page, pptxPath, "Extract presentation media");
  const output = await downloadResult(page, "Extract presentation media"), zip = await JSZip.loadAsync(await fs.readFile(output));
  expect(Object.keys(zip.files).sort()).toEqual(["audio1.mp3", "image1.png", "video1.mp4"]);
  expect(Buffer.from(await zip.file("image1.png")!.async("uint8array"))).toEqual(PNG);
  expect([...await zip.file("audio1.mp3")!.async("uint8array")]).toEqual([0x49, 0x44, 0x33, 0x01]);
});

test("Office package upload rejects a highly compressed ZIP bomb candidate", async ({ page }) => {
  await ready(page, "pptx-media-extractor");
  await page.locator('input[type="file"]').first().setInputFiles(bombPath);
  await expect(page.getByRole("status")).toContainText("unusually compressed", { timeout: 30000 });
  await expect(page.getByRole("button", { name: "Extract presentation media", exact: true })).toBeDisabled();
});

test("Batch 7 routes include canonical metadata and fit a mobile viewport", async ({ page }) => {
  const slugs = ["docx-inspector", "docx-image-extractor", "docx-metadata-cleaner", "docx-hyperlink-extractor", "docx-table-extractor", "xlsx-inspector", "xlsx-duplicate-row-remover", "xlsx-sheet-splitter", "xlsx-sheet-merger", "pptx-media-extractor"];
  await page.setViewportSize({ width: 390, height: 844 });
  for (const slug of slugs) {
    await ready(page, slug); await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", new RegExp(slug));
    const dimensions = await page.evaluate(() => ({ width: document.documentElement.clientWidth, scroll: document.documentElement.scrollWidth })); expect(dimensions.scroll).toBeLessThanOrEqual(dimensions.width + 1);
  }
});
