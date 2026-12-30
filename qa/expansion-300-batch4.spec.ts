import { expect, test, type Page } from "@playwright/test";
import * as fs from "node:fs/promises";
import * as path from "node:path";
import JSZip from "jszip";
import Papa from "papaparse";
import { csvToMarkdownTable, iniToJson, jsonToIni, markdownTableToCsv, srtToWebVtt } from "../src/lib/converter-mission-300";
import { gotoTool } from "./readiness";

const OUT = path.join(__dirname, "results", "expansion-300-batch4"), FIXTURE = path.join(OUT, "mission.docx");
const W = "http://schemas.openxmlformats.org/wordprocessingml/2006/main", R = "http://schemas.openxmlformats.org/officeDocument/2006/relationships", PR = "http://schemas.openxmlformats.org/package/2006/relationships", CT = "http://schemas.openxmlformats.org/package/2006/content-types";

test.beforeAll(async () => {
  await fs.mkdir(OUT, { recursive: true });
  const zip = new JSZip();
  zip.file("[Content_Types].xml", `<Types xmlns="${CT}"><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="document"/><Override PartName="/word/header1.xml" ContentType="header"/><Override PartName="/word/footer1.xml" ContentType="footer"/><Override PartName="/word/footnotes.xml" ContentType="footnotes"/><Override PartName="/word/endnotes.xml" ContentType="endnotes"/></Types>`);
  zip.file("word/document.xml", `<w:document xmlns:w="${W}" xmlns:r="${R}"><w:body><w:p><w:r><w:t>Reference paragraph</w:t></w:r><w:footnoteReference w:id="1"/><w:endnoteReference w:id="2"/></w:p><w:p><w:bookmarkStart w:id="1" w:name="Alpha"/><w:r><w:t>Bookmark text</w:t></w:r><w:bookmarkEnd w:id="2"/></w:p><w:p><w:fldSimple w:instr="TOC \\o &quot;1-3&quot;"><w:r><w:t>Contents entry</w:t></w:r></w:fldSimple></w:p><w:sectPr><w:headerReference w:type="default" r:id="rIdHeader"/><w:footerReference w:type="default" r:id="rIdFooter"/></w:sectPr></w:body></w:document>`);
  zip.file("word/_rels/document.xml.rels", `<Relationships xmlns="${PR}"><Relationship Id="rIdHeader" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/header" Target="header1.xml"/><Relationship Id="rIdFooter" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/footer" Target="footer1.xml"/></Relationships>`);
  zip.file("word/header1.xml", `<w:hdr xmlns:w="${W}"><w:p><w:r><w:t>Header content</w:t></w:r></w:p></w:hdr>`);
  zip.file("word/footer1.xml", `<w:ftr xmlns:w="${W}"><w:p><w:r><w:t>Footer content</w:t></w:r></w:p></w:ftr>`);
  zip.file("word/footnotes.xml", `<w:footnotes xmlns:w="${W}"><w:footnote w:type="separator" w:id="-1"><w:p/></w:footnote><w:footnote w:id="1"><w:p><w:r><w:t>Footnote body</w:t></w:r></w:p></w:footnote></w:footnotes>`);
  zip.file("word/endnotes.xml", `<w:endnotes xmlns:w="${W}"><w:endnote w:id="2"><w:p><w:r><w:t>Endnote body</w:t></w:r></w:p></w:endnote></w:endnotes>`);
  await fs.writeFile(FIXTURE, await zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE" }));
});

test("CSV to Markdown escapes literal pipes and emits selected alignment", async () => {
  const text = (await csvToMarkdownTable('name,note\nAda,"a | b"', "center")).text;
  expect(text).toContain("| :---: | :---: |"); expect(text).toContain("a \\| b");
});

test("Markdown table to CSV handles escaped pipes and quotes", async () => {
  const result = await markdownTableToCsv('| name | note |\n| :--- | ---: |\n| Ada | a \\| b |\n| Lin | "quoted" |');
  const rows = Papa.parse<string[]>(result.text, { quoteChar: '"', escapeChar: '"' });
  expect(rows.errors).toHaveLength(0); expect(rows.data).toEqual([["name", "note"], ["Ada", "a | b"], ["Lin", '"quoted"']]);
});

test("JSON to INI and INI to JSON round-trip supported nested objects", () => {
  const ini = jsonToIni('{"app":{"name":"ToolQube","enabled":true},"port":3000}').text;
  expect(ini).toContain("[root]"); expect(ini).toContain("[app]");
  const result = JSON.parse(iniToJson(ini, true).text);
  expect(result).toEqual({ port: 3000, app: { name: "ToolQube", enabled: true } });
});

test("INI parsing rejects duplicate sections and prototype-sensitive properties", () => {
  expect(() => iniToJson("[app]\na = 1\n[app]\nb = 2")).toThrow(/duplicate INI section/i);
  expect(() => iniToJson("[app]\n__proto__ = polluted")).toThrow(/unsafe/i);
});

test("SRT conversion validates cue times and preserves cue IDs and text", () => {
  const result = srtToWebVtt("1\n00:00:01,000 --> 00:00:02,000\n<i>Hello</i>\n\n2\n00:00:03,000 --> 00:00:04,000\nWorld").text;
  expect(result).toContain("WEBVTT\n\n1\n00:00:01.000 --> 00:00:02.000\n<i>Hello</i>");
  expect(() => srtToWebVtt("1\n00:00:03,000 --> 00:00:04,000\nlate\n\n2\n00:00:01,000 --> 00:00:02,000\nearly")).toThrow(/nondecreasing/i);
});

async function upload(page: Page) {
  const input = page.locator('input[type="file"][data-upload-ready="true"]');
  await expect(input).toBeAttached({ timeout: 20_000 }); await input.setInputFiles(FIXTURE);
  await expect(page.getByText(/mission\.docx/)).toBeVisible({ timeout: 20_000 });
}
async function downloadedBuffer(page: Page, button: string) {
  await page.getByRole("button", { name: button, exact: true }).click();
  await expect(page.getByTestId("result-download")).toBeVisible({ timeout: 30_000 });
  const [download] = await Promise.all([page.waitForEvent("download"), page.getByTestId("result-download").click()]);
  const stream = await download.createReadStream(); if (!stream) throw new Error("Download stream was unavailable.");
  const chunks: Buffer[] = []; for await (const chunk of stream) chunks.push(Buffer.from(chunk));
  return { filename: download.suggestedFilename(), bytes: Buffer.concat(chunks) };
}

test("DOCX header/footer extraction follows section relationships", async ({ page }) => {
  await gotoTool(page, "docx-header-footer-extractor"); await upload(page);
  const report = JSON.parse((await downloadedBuffer(page, "Extract header/footer text")).bytes.toString("utf8"));
  expect(report.sections).toHaveLength(2);
  expect(report.sections.map((item: { text: string }) => item.text)).toEqual(["Header content", "Footer content"]);
});

test("DOCX header remover deletes selected package parts and references only", async ({ page }) => {
  await gotoTool(page, "docx-header-footer-remover"); await upload(page);
  await page.getByLabel("Remove footers").uncheck();
  const output = await downloadedBuffer(page, "Remove selected parts"), zip = await JSZip.loadAsync(output.bytes);
  expect(zip.file("word/header1.xml")).toBeNull(); expect(zip.file("word/footer1.xml")).not.toBeNull();
  const rels = await zip.file("word/_rels/document.xml.rels")!.async("string");
  expect(rels).not.toContain("rIdHeader"); expect(rels).toContain("rIdFooter");
  const document = await zip.file("word/document.xml")!.async("string"); expect(document).not.toContain("headerReference"); expect(document).toContain("footerReference");
});

test("DOCX footnote extractor associates stored note with its document reference", async ({ page }) => {
  await gotoTool(page, "docx-footnote-extractor"); await upload(page);
  const report = JSON.parse((await downloadedBuffer(page, "Extract footnotes")).bytes.toString("utf8"));
  expect(report.notes).toEqual([{ id: "1", text: "Footnote body", referenced: true }]);
});

test("DOCX endnote extractor retains note ID and reference ordering", async ({ page }) => {
  await gotoTool(page, "docx-endnote-extractor"); await upload(page);
  const report = JSON.parse((await downloadedBuffer(page, "Extract endnotes")).bytes.toString("utf8"));
  expect(report.notes).toEqual([{ id: "2", text: "Endnote body", referenced: true }]);
});

test("DOCX bookmark inspector reports mismatched bookmark markers and paragraph text", async ({ page }) => {
  await gotoTool(page, "docx-bookmark-inspector"); await upload(page);
  const report = JSON.parse((await downloadedBuffer(page, "Inspect bookmarks")).bytes.toString("utf8"));
  expect(report.bookmarks[0]).toMatchObject({ id: "1", name: "Alpha", paragraphText: "Bookmark text", matchingEndCount: 0 });
  expect(report.issues).toContainEqual({ id: "1", name: "Alpha", issue: "unmatched bookmark start" });
  expect(report.issues).toContainEqual({ id: "2", name: "", issue: "unmatched bookmark end" });
});
