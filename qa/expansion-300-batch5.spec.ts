import { expect, test, type Page } from "@playwright/test";
import * as fs from "node:fs/promises";
import * as path from "node:path";
import JSZip from "jszip";
import { gotoTool } from "./readiness";

const OUT = path.join(__dirname, "results", "expansion-300-batch5"), DOCX = path.join(OUT, "fields.docx"), XLSX = path.join(OUT, "workbook.xlsx"), PPTX = path.join(OUT, "slides.pptx");
const W = "http://schemas.openxmlformats.org/wordprocessingml/2006/main", WR = "http://schemas.openxmlformats.org/officeDocument/2006/relationships", S = "http://schemas.openxmlformats.org/spreadsheetml/2006/main", R = "http://schemas.openxmlformats.org/officeDocument/2006/relationships", P = "http://schemas.openxmlformats.org/presentationml/2006/main", A = "http://schemas.openxmlformats.org/drawingml/2006/main", PR = "http://schemas.openxmlformats.org/package/2006/relationships", CT = "http://schemas.openxmlformats.org/package/2006/content-types";

test.beforeAll(async () => {
  await fs.mkdir(OUT, { recursive: true });
  const docx = new JSZip();
  docx.file("[Content_Types].xml", `<Types xmlns="${CT}"><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="document"/></Types>`);
  docx.file("word/document.xml", `<w:document xmlns:w="${W}" xmlns:r="${WR}"><w:body><w:p><w:fldSimple w:instr="TOC \\o &quot;1-3&quot;"><w:r><w:t>Contents item</w:t></w:r></w:fldSimple></w:p><w:p><w:pPr><w:pStyle w:val="TOC1"/></w:pPr><w:hyperlink w:anchor="_Heading1"><w:r><w:t>Introduction</w:t></w:r></w:hyperlink></w:p><w:p><w:fldChar w:fldCharType="begin"/><w:instrText> PAGE </w:instrText><w:fldChar w:fldCharType="separate"/><w:r><w:t>7</w:t></w:r><w:fldChar w:fldCharType="end"/></w:p><w:sectPr/></w:body></w:document>`);
  await fs.writeFile(DOCX, await docx.generateAsync({ type: "nodebuffer", compression: "DEFLATE" }));

  const xlsx = new JSZip();
  xlsx.file("[Content_Types].xml", `<Types xmlns="${CT}"><Default Extension="xml" ContentType="application/xml"/><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Override PartName="/xl/workbook.xml" ContentType="workbook"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="worksheet"/><Override PartName="/xl/worksheets/sheet2.xml" ContentType="worksheet"/><Override PartName="/xl/externalLinks/externalLink1.xml" ContentType="external"/></Types>`);
  xlsx.file("xl/workbook.xml", `<workbook xmlns="${S}" xmlns:r="${R}"><sheets><sheet name="Visible" sheetId="1" r:id="rIdSheet1"/><sheet name="Hidden" sheetId="2" state="veryHidden" r:id="rIdSheet2"/></sheets></workbook>`);
  xlsx.file("xl/_rels/workbook.xml.rels", `<Relationships xmlns="${PR}"><Relationship Id="rIdSheet1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rIdSheet2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet2.xml"/><Relationship Id="rIdExternal" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/externalLink" Target="externalLinks/externalLink1.xml"/></Relationships>`);
  const sheet = `<worksheet xmlns="${S}"><sheetData><row r="1"><c r="A1"><f>SUM([1]Budget.xlsx!Sheet1!A1)</f><v>4</v></c></row></sheetData><mergeCells count="1"><mergeCell ref="B1:C2"/></mergeCells><conditionalFormatting sqref="A1:A5"><cfRule type="cellIs" priority="1"><formula>3</formula></cfRule></conditionalFormatting><dataValidations count="1"><dataValidation type="whole" operator="greaterThan" sqref="A1:A5"><formula1>0</formula1></dataValidation></dataValidations><extLst/></worksheet>`;
  xlsx.file("xl/worksheets/sheet1.xml", sheet); xlsx.file("xl/worksheets/sheet2.xml", `<worksheet xmlns="${S}"><sheetData/></worksheet>`);
  xlsx.file("xl/externalLinks/externalLink1.xml", `<externalLink xmlns="${S}"/>`);
  xlsx.file("xl/externalLinks/_rels/externalLink1.xml.rels", `<Relationships xmlns="${PR}"><Relationship Id="rIdTarget" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/externalLinkPath" Target="file:///outside/never-open.xlsx" TargetMode="External"/></Relationships>`);
  await fs.writeFile(XLSX, await xlsx.generateAsync({ type: "nodebuffer", compression: "DEFLATE" }));

  const pptx = new JSZip();
  pptx.file("[Content_Types].xml", `<Types xmlns="${CT}"><Default Extension="xml" ContentType="application/xml"/><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Override PartName="/ppt/presentation.xml" ContentType="presentation"/><Override PartName="/ppt/slides/slide1.xml" ContentType="slide"/><Override PartName="/ppt/slides/slide2.xml" ContentType="slide"/></Types>`);
  pptx.file("ppt/presentation.xml", `<p:presentation xmlns:p="${P}" xmlns:r="${R}"><p:sldIdLst><p:sldId id="256" r:id="rIdSlide1"/><p:sldId id="257" r:id="rIdSlide2"/></p:sldIdLst></p:presentation>`);
  pptx.file("ppt/_rels/presentation.xml.rels", `<Relationships xmlns="${PR}"><Relationship Id="rIdSlide1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="slides/slide1.xml"/><Relationship Id="rIdSlide2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="slides/slide2.xml"/></Relationships>`);
  pptx.file("ppt/slides/slide1.xml", `<p:sld xmlns:p="${P}" xmlns:a="${A}" xmlns:r="${R}"><p:cSld><p:spTree><p:sp><p:nvSpPr/><p:txBody><a:p><a:r><a:rPr><a:hlinkClick r:id="rIdLink" tooltip="External"/></a:rPr><a:t>Visit site</a:t></a:r></a:p></p:txBody></p:sp></p:spTree></p:cSld></p:sld>`);
  pptx.file("ppt/slides/slide2.xml", `<p:sld xmlns:p="${P}" xmlns:a="${A}"><p:cSld><p:spTree/></p:cSld></p:sld>`);
  pptx.file("ppt/slides/_rels/slide1.xml.rels", `<Relationships xmlns="${PR}"><Relationship Id="rIdLink" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink" Target="https://example.invalid" TargetMode="External"/></Relationships>`);
  await fs.writeFile(PPTX, await pptx.generateAsync({ type: "nodebuffer", compression: "DEFLATE" }));
});

async function upload(page: Page, extension: "docx" | "xlsx" | "pptx", file: string) {
  const input = page.locator('input[type="file"][data-upload-ready="true"]');
  await expect(input).toBeAttached({ timeout: 20_000 }); await input.setInputFiles(file);
  await expect(page.getByText(new RegExp(`\\.${extension}$`, "i"))).toBeVisible({ timeout: 20_000 });
}
async function downloadedBuffer(page: Page, button: string) {
  await page.getByRole("button", { name: button, exact: true }).click(); await expect(page.getByTestId("result-download")).toBeVisible({ timeout: 30_000 });
  const [download] = await Promise.all([page.waitForEvent("download"), page.getByTestId("result-download").click()]);
  const stream = await download.createReadStream(); if (!stream) throw new Error("Download stream was unavailable."); const chunks: Buffer[] = [];
  for await (const chunk of stream) chunks.push(Buffer.from(chunk)); return { filename: download.suggestedFilename(), bytes: Buffer.concat(chunks) };
}

test("DOCX field inspector parses simple TOC and complex PAGE fields", async ({ page }) => {
  await gotoTool(page, "docx-field-code-inspector"); await upload(page, "docx", DOCX);
  const report = JSON.parse((await downloadedBuffer(page, "Inspect field codes")).bytes.toString("utf8"));
  expect(report.fields.map((field: { type: string }) => field.type)).toEqual(expect.arrayContaining(["TOC", "PAGE"]));
  expect(report.fields.find((field: { type: string }) => field.type === "PAGE")).toMatchObject({ result: "7", complete: true, kind: "complex" });
});

test("DOCX TOC inspector reports stored field and linked entry without claiming pagination", async ({ page }) => {
  await gotoTool(page, "docx-toc-inspector"); await upload(page, "docx", DOCX);
  const report = JSON.parse((await downloadedBuffer(page, "Inspect table of contents")).bytes.toString("utf8"));
  expect(report.tocFields).toHaveLength(1); expect(report.entries).toContainEqual({ style: "TOC1", anchors: ["_Heading1"], text: "Introduction" });
  expect(report.note).toContain("pagination is not reproduced");
});

test("XLSX hidden sheet report distinguishes very hidden state", async ({ page }) => {
  await gotoTool(page, "xlsx-hidden-sheet-inspector"); await upload(page, "xlsx", XLSX);
  const report = JSON.parse((await downloadedBuffer(page, "Inspect sheet visibility")).bytes.toString("utf8"));
  expect(report.sheets).toEqual(expect.arrayContaining([expect.objectContaining({ name: "Visible", state: "visible" }), expect.objectContaining({ name: "Hidden", state: "veryHidden" })]));
});

test("XLSX visibility editor unhides a worksheet and preserves other package parts", async ({ page }) => {
  await gotoTool(page, "xlsx-sheet-visibility-editor"); await upload(page, "xlsx", XLSX);
  await page.getByLabel("Worksheet name").fill("Hidden"); await page.getByLabel("Worksheet visibility").selectOption("visible");
  const output = await downloadedBuffer(page, "Update worksheet visibility"), zip = await JSZip.loadAsync(output.bytes);
  const workbook = await zip.file("xl/workbook.xml")!.async("string"); expect(workbook).toContain('name="Visible"'); expect(workbook).toContain('name="Hidden"');
  expect(workbook).not.toMatch(/name="Hidden"[^>]*state="(?:hidden|veryHidden)"/);
  expect(zip.file("xl/worksheets/sheet1.xml")).not.toBeNull(); expect(zip.file("xl/externalLinks/externalLink1.xml")).not.toBeNull();
});

test("XLSX data validation report lists range, type and stored formula", async ({ page }) => {
  await gotoTool(page, "xlsx-data-validation-inspector"); await upload(page, "xlsx", XLSX);
  const report = JSON.parse((await downloadedBuffer(page, "Inspect validation rules")).bytes.toString("utf8"));
  expect(report.rules).toContainEqual(expect.objectContaining({ worksheet: "Visible", range: "A1:A5", type: "whole", operator: "greaterThan", formula1: "0" }));
});

test("XLSX conditional formatting report identifies standard rule and extension limitation", async ({ page }) => {
  await gotoTool(page, "xlsx-conditional-formatting-inspector"); await upload(page, "xlsx", XLSX);
  const report = JSON.parse((await downloadedBuffer(page, "Inspect formatting rules")).bytes.toString("utf8"));
  expect(report.rules).toContainEqual(expect.objectContaining({ worksheet: "Visible", range: "A1:A5", type: "cellIs", priority: "1", formulas: ["3"] }));
  expect(report.unsupportedExtensionParts).toContain("xl/worksheets/sheet1.xml");
});

test("XLSX external link report lists targets but never opens them", async ({ page }) => {
  await gotoTool(page, "xlsx-external-link-inspector"); await upload(page, "xlsx", XLSX);
  const report = JSON.parse((await downloadedBuffer(page, "Inspect external references")).bytes.toString("utf8"));
  expect(report.externalTargets).toContainEqual(expect.objectContaining({ target: "file:///outside/never-open.xlsx", targetMode: "External" }));
  expect(report.formulas).toContainEqual(expect.objectContaining({ worksheet: "Visible", cell: "A1", formula: "SUM([1]Budget.xlsx!Sheet1!A1)" }));
  expect(report.note).toContain("never opened");
});

test("XLSX merged cell report calculates range dimensions", async ({ page }) => {
  await gotoTool(page, "xlsx-merged-cell-inspector"); await upload(page, "xlsx", XLSX);
  const report = JSON.parse((await downloadedBuffer(page, "Inspect merged ranges")).bytes.toString("utf8"));
  expect(report.ranges).toContainEqual({ worksheet: "Visible", range: "B1:C2", rows: 2, columns: 2, cells: 4, additionalCells: 3 });
});

test("PPTX hyperlink inspector reports raw external target without navigation", async ({ page }) => {
  await gotoTool(page, "pptx-hyperlink-inspector"); await upload(page, "pptx", PPTX);
  const report = JSON.parse((await downloadedBuffer(page, "Inspect slide hyperlinks")).bytes.toString("utf8"));
  expect(report.links).toContainEqual(expect.objectContaining({ slide: 1, text: "Visit site", target: "https://example.invalid", targetMode: "External" }));
  expect(report.note).toContain("never opened");
});

test("PPTX slide visibility edit preserves count and does not hide every slide", async ({ page }) => {
  await gotoTool(page, "pptx-slide-visibility-editor"); await upload(page, "pptx", PPTX);
  await page.getByLabel("Slide number").fill("1"); await page.getByLabel("Make slide visible").uncheck();
  const output = await downloadedBuffer(page, "Update slide visibility"), zip = await JSZip.loadAsync(output.bytes);
  const presentation = await zip.file("ppt/presentation.xml")!.async("string");
  expect(presentation).toMatch(/<p:sldId id="256"[^>]*show="0"/); expect((presentation.match(/<p:sldId\b/g) ?? []).length).toBe(2);
  expect(zip.file("ppt/slides/slide1.xml")).not.toBeNull(); expect(zip.file("ppt/slides/slide2.xml")).not.toBeNull();
});
