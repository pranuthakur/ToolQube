import { expect, test, type Page } from "@playwright/test";
import * as fs from "node:fs/promises";
import * as path from "node:path";
import JSZip from "jszip";
import * as XLSX from "xlsx";
import { gotoTool } from "./readiness";

const OUT = path.join(__dirname, "results", "expansion-250-batch5");
const docxPath = path.join(OUT, "sections-styles.docx"), xlsxPath = path.join(OUT, "workbook.xlsx"), cleanupPath = path.join(OUT, "cleanup.xlsx"), pptxPath = path.join(OUT, "presentation.pptx"), maliciousXlsxPath = path.join(OUT, "malicious.xlsx");
const W = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
const P = "http://schemas.openxmlformats.org/presentationml/2006/main";
const A = "http://schemas.openxmlformats.org/drawingml/2006/main";

async function makeDocx() {
  const zip = new JSZip();
  zip.file("[Content_Types].xml", `<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/></Types>`);
  zip.file("word/document.xml", `<?xml version="1.0"?><w:document xmlns:w="${W}"><w:body><w:p><w:pPr><w:pStyle w:val="Heading1"/></w:pPr><w:r><w:t>Guide</w:t></w:r></w:p><w:p><w:pPr><w:pStyle w:val="Heading2"/><w:sectPr><w:type w:val="continuous"/><w:pgSz w:w="12240" w:h="15840" w:orient="portrait"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1800"/></w:sectPr></w:pPr><w:r><w:t>Setup</w:t></w:r></w:p><w:sectPr><w:type w:val="nextPage"/><w:pgSz w:w="15840" w:h="12240" w:orient="landscape"/></w:sectPr></w:body></w:document>`);
  zip.file("word/styles.xml", `<?xml version="1.0"?><w:styles xmlns:w="${W}"><w:style w:type="paragraph" w:styleId="Heading1" w:default="0"><w:name w:val="Heading 1"/><w:basedOn w:val="Normal"/><w:pPr><w:jc w:val="center"/><w:outlineLvl w:val="0"/></w:pPr><w:rPr><w:rFonts w:ascii="Arial"/><w:b/><w:sz w:val="32"/><w:color w:val="112233"/></w:rPr></w:style></w:styles>`);
  return zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE" });
}

function xlsxBytes(workbook: XLSX.WorkBook) {
  return Buffer.from(XLSX.write(workbook, { type: "buffer", bookType: "xlsx" }) as Buffer);
}

async function makePptx() {
  const zip = new JSZip();
  zip.file("[Content_Types].xml", `<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Override PartName="/ppt/presentation.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml"/><Override PartName="/ppt/slides/slide1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slide+xml"/><Override PartName="/ppt/slides/slide2.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slide+xml"/></Types>`);
  zip.file("ppt/presentation.xml", `<?xml version="1.0"?><p:presentation xmlns:p="${P}" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><p:sldIdLst><p:sldId id="256" r:id="rId2"/><p:sldId id="257" r:id="rId1"/></p:sldIdLst><p:sldSz cx="12192000" cy="6858000"/></p:presentation>`);
  zip.file("ppt/_rels/presentation.xml.rels", `<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="slides/slide1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="slides/slide2.xml"/></Relationships>`);
  zip.file("ppt/slides/slide1.xml", `<?xml version="1.0"?><p:sld xmlns:p="${P}" xmlns:a="${A}"><p:spTree><p:sp><p:txBody><a:p><a:r><a:t>First slide</a:t></a:r></a:p></p:txBody></p:sp></p:spTree></p:sld>`);
  zip.file("ppt/slides/slide2.xml", `<?xml version="1.0"?><p:sld xmlns:p="${P}" xmlns:a="${A}"><p:spTree><p:sp><p:txBody><a:p><a:r><a:t>Second slide</a:t></a:r></a:p></p:txBody></p:sp></p:spTree></p:sld>`);
  zip.file("ppt/slides/_rels/slide2.xml.rels", `<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rIdNotes" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/notesSlide" Target="../notesSlides/notesSlide1.xml"/></Relationships>`);
  zip.file("ppt/notesSlides/notesSlide1.xml", `<?xml version="1.0"?><p:notes xmlns:p="${P}" xmlns:a="${A}"><p:sp><p:nvSpPr><p:nvPr><p:ph type="body"/></p:nvPr></p:nvSpPr><p:txBody><a:p><a:r><a:t>Speaker note</a:t></a:r></a:p></p:txBody></p:sp><p:sp><p:nvSpPr><p:nvPr><p:ph type="sldNum"/></p:nvPr></p:nvSpPr><p:txBody><a:p><a:r><a:t>999</a:t></a:r></a:p></p:txBody></p:sp></p:notes>`);
  zip.file("docProps/core.xml", `<?xml version="1.0"?><cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>Quarterly Review</dc:title><dc:creator>Ada</dc:creator></cp:coreProperties>`);
  zip.file("ppt/media/pixel.png", Buffer.from([137, 80, 78, 71]));
  return zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE" });
}

async function makeMaliciousXlsx() {
  const zip = new JSZip();
  zip.file("[Content_Types].xml", `<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="xml" ContentType="application/xml"/></Types>`);
  zip.file("xl/workbook.xml", `<?xml version="1.0"?><workbook/>`);
  zip.file("xl/worksheets/sheet1.xml", `<?xml version="1.0"?><!DOCTYPE x [<!ENTITY e "bad">]><worksheet>&e;</worksheet>`);
  return zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE" });
}

test.beforeAll(async () => {
  await fs.mkdir(OUT, { recursive: true });
  await fs.writeFile(docxPath, await makeDocx());
  const formulas = XLSX.utils.book_new();
  const data: XLSX.WorkSheet = { A1: { t: "n", v: 5 }, B1: { t: "n", f: "'Data'!A1*2+\"Data!A1\"", v: 10 }, "!ref": "A1:B1" };
  const other: XLSX.WorkSheet = { A1: { t: "n", f: "Data!A1+'Data'!$A$1", v: 10 }, B1: { t: "s", v: "Data!A1" }, "!ref": "A1:B1" };
  XLSX.utils.book_append_sheet(formulas, data, "Data"); XLSX.utils.book_append_sheet(formulas, other, "Other");
  (formulas.Workbook as any) = { Names: [{ Name: "DataRange", Ref: "'Data'!$A$1:$B$1" }] };
  await fs.writeFile(xlsxPath, xlsxBytes(formulas));
  const cleanup = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(cleanup, XLSX.utils.aoa_to_sheet([["name", "value", "", "note"], ["", "", "", ""], ["Ada", 42, "", "first"]]), "Data");
  await fs.writeFile(cleanupPath, xlsxBytes(cleanup));
  await fs.writeFile(pptxPath, await makePptx());
  await fs.writeFile(maliciousXlsxPath, await makeMaliciousXlsx());
});

async function ready(page: Page, slug: string) { await gotoTool(page, slug); }
async function upload(page: Page, file: string) {
  await page.locator('input[type="file"][data-upload-ready="true"]').first().setInputFiles(file);
}
async function exportFile(page: Page, action: string) {
  await page.getByRole("button", { name: action, exact: true }).click();
  await expect(page.getByTestId("result-download")).toBeVisible({ timeout: 30_000 });
  const [download] = await Promise.all([page.waitForEvent("download"), page.getByTestId("result-download").click()]);
  const file = path.join(OUT, download.suggestedFilename()); await download.saveAs(file);
  expect((await fs.stat(file)).size).toBeGreaterThan(0); return file;
}

test("DOCX heading extractor exports the supported heading hierarchy", async ({ page }) => {
  await ready(page, "docx-heading-extractor"); await upload(page, docxPath); await page.getByLabel("Output format").selectOption("markdown");
  const file = await exportFile(page, "Extract headings");
  expect(await fs.readFile(file, "utf8")).toBe("# Guide\n## Setup");
});

test("DOCX section inspector reports section break types and page setup", async ({ page }) => {
  await ready(page, "docx-section-break-inspector"); await upload(page, docxPath);
  const file = await exportFile(page, "Inspect sections"), csv = await fs.readFile(file, "utf8");
  expect(csv).toContain('"1","paragraph section break","continuous","12240","15840","portrait"');
  expect(csv).toContain('"2","document final section","nextPage","15840","12240","landscape"');
});

test("DOCX style inspector exposes stored font and paragraph properties", async ({ page }) => {
  await ready(page, "docx-style-inspector"); await upload(page, docxPath);
  const file = await exportFile(page, "Inspect styles"), rows = JSON.parse(await fs.readFile(file, "utf8"));
  expect(rows).toContainEqual(expect.objectContaining({ id: "Heading1", name: "Heading 1", properties: expect.objectContaining({ alignment: "center", fontAscii: "Arial", fontHalfPoints: "32", fontColor: "112233", b: true }) }));
});

test("XLSX sheet renamer updates standard references and leaves string literals intact", async ({ page }) => {
  await ready(page, "xlsx-sheet-renamer"); await upload(page, xlsxPath);
  await page.getByLabel("Worksheet", { exact: true }).selectOption("Data"); await page.getByLabel("New worksheet name").fill("Input Data");
  const file = await exportFile(page, "Rename worksheet"), workbook = XLSX.read(await fs.readFile(file), { type: "buffer", cellFormula: true });
  expect(workbook.SheetNames).toContain("Input Data");
  expect(workbook.Sheets["Input Data"].B1.f).toBe("'Input Data'!A1*2+\"Data!A1\"");
  expect(workbook.Sheets.Other.A1.f).toBe("'Input Data'!A1+'Input Data'!$A$1");
  expect(workbook.Sheets.Other.B1.v).toBe("Data!A1");
  expect((workbook.Workbook as any).Names[0].Ref).toBe("'Input Data'!$A$1:$B$1");
});

test("XLSX cleaner previews and compacts truly empty interior rows and columns", async ({ page }) => {
  await ready(page, "xlsx-empty-row-column-cleaner"); await upload(page, cleanupPath);
  await page.getByRole("button", { name: "Preview empty ranges" }).click();
  await expect(page.getByText(/"emptyRows": 1/)).toBeVisible(); await expect(page.getByText(/"emptyColumns": 1/)).toBeVisible();
  const file = await exportFile(page, "Remove empty ranges"), workbook = XLSX.read(await fs.readFile(file), { type: "buffer" });
  const sheet = workbook.Sheets.Data;
  expect(sheet["!ref"]).toBe("A1:C2"); expect(sheet.A2.v).toBe("Ada"); expect(sheet.B2.v).toBe(42); expect(sheet.C2.v).toBe("first");
});

test("XLSX cleaner preserves formulas and limits cleanup to trailing blanks", async ({ page }) => {
  await ready(page, "xlsx-empty-row-column-cleaner"); await upload(page, xlsxPath); await page.getByLabel("Worksheet", { exact: true }).selectOption("Data");
  await page.getByRole("button", { name: "Preview empty ranges" }).click();
  await expect(page.getByText(/"mode": "trailing-only"/)).toBeVisible();
  const file = await exportFile(page, "Remove empty ranges"), workbook = XLSX.read(await fs.readFile(file), { type: "buffer", cellFormula: true });
  expect(workbook.Sheets.Data.B1.f).toContain("Data");
});

test("XLSX column extractor selects requested columns and exports cached values", async ({ page }) => {
  const workbook = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet([["Name", "Age", "City"], ["Ada", 36, "London"]]), "Roster");
  const fixture = path.join(OUT, "roster.xlsx"); await fs.writeFile(fixture, xlsxBytes(workbook));
  await ready(page, "xlsx-column-extractor"); await upload(page, fixture);
  await page.getByLabel("Columns (comma-separated letters)").fill("A,C");
  const file = await exportFile(page, "Export selected columns"), csv = await fs.readFile(file, "utf8");
  expect(csv).toContain('"Name","City"'); expect(csv).toContain('"Ada","London"'); expect(csv).not.toContain("Age");
});

test("XLSX named range inspector inventories scoped references", async ({ page }) => {
  await ready(page, "xlsx-named-range-inspector"); await upload(page, xlsxPath);
  const file = await exportFile(page, "Inventory defined names"), csv = await fs.readFile(file, "utf8");
  expect(csv).toContain('"DataRange","workbook","\'Data\'!$A$1:$B$1"');
});

test("XLSX formula inspector lists locations without calculating formulas", async ({ page }) => {
  await ready(page, "xlsx-formula-inspector"); await upload(page, xlsxPath);
  const file = await exportFile(page, "Inventory formulas"), csv = await fs.readFile(file, "utf8");
  expect(csv).toContain('"Data","B1","\'Data\'!A1*2+""Data!A1"""');
  expect(csv).toContain('"Other","A1","Data!A1+\'Data\'!$A$1"');
});

test("PPTX text extractor follows presentation order and includes linked notes", async ({ page }) => {
  await ready(page, "pptx-text-extractor"); await upload(page, pptxPath); await page.getByLabel("Include supported speaker notes").check();
  const file = await exportFile(page, "Extract presentation text"), records = JSON.parse(await fs.readFile(file, "utf8"));
  expect(records).toEqual([{ slide: 1, type: "slide", text: "Second slide" }, { slide: 1, type: "speaker notes", text: "Speaker note" }, { slide: 2, type: "slide", text: "First slide" }]);
});

test("PPTX text extractor exports Markdown by slide with notes", async ({ page }) => {
  await ready(page, "pptx-text-extractor"); await upload(page, pptxPath);
  await page.getByLabel("Output format").selectOption("markdown"); await page.getByLabel("Include supported speaker notes").check();
  const file = await exportFile(page, "Extract presentation text"), text = await fs.readFile(file, "utf8");
  expect(text).toContain("## Slide 1\n\nSecond slide"); expect(text).toContain("### Slide 1 speaker notes\n\nSpeaker note"); expect(text).toContain("## Slide 2\n\nFirst slide");
});

test("PPTX inspector reports slide dimensions, metadata, media and notes", async ({ page }) => {
  await ready(page, "pptx-presentation-inspector"); await upload(page, pptxPath);
  const file = await exportFile(page, "Inspect presentation"), report = JSON.parse(await fs.readFile(file, "utf8"));
  expect(report).toMatchObject({ slideCount: 2, slideDimensions: { widthEmu: 12192000, heightEmu: 6858000 }, metadata: { title: "Quarterly Review", creator: "Ada" }, speakerNotes: { available: true, notesPartCount: 1 }, mediaCount: 1 });
});

test("XLSX upload rejects a DTD-bearing XML part before SheetJS parsing", async ({ page }) => {
  await ready(page, "xlsx-formula-inspector"); await upload(page, maliciousXlsxPath);
  await expect(page.getByRole("status")).toContainText(/prohibited DTD or entity declaration/i);
  await expect(page.getByRole("button", { name: "Inventory formulas" })).toBeDisabled();
});

test("Batch 5 routes expose metadata and fit a phone viewport", async ({ page }) => {
  const slugs = ["docx-heading-extractor", "docx-section-break-inspector", "docx-style-inspector", "xlsx-sheet-renamer", "xlsx-empty-row-column-cleaner", "xlsx-column-extractor", "xlsx-named-range-inspector", "xlsx-formula-inspector", "pptx-text-extractor", "pptx-presentation-inspector"];
  await page.setViewportSize({ width: 390, height: 844 });
  for (const slug of slugs) {
    await gotoTool(page, slug); await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", new RegExp(slug));
    const bounds = await page.evaluate(() => ({ width: document.documentElement.clientWidth, scroll: document.documentElement.scrollWidth }));
    expect(bounds.scroll).toBeLessThanOrEqual(bounds.width + 1);
  }
});
