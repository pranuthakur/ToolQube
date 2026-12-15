import { expect, test, type Page } from "@playwright/test";
import * as fs from "node:fs/promises";
import * as path from "node:path";
import JSZip from "jszip";
import { gotoTool } from "./readiness";

const OUT = path.join(__dirname, "results", "expansion-250-batch4");
const docxPath = path.join(OUT, "sample.docx"), dtdPath = path.join(OUT, "dtd.docx");
const W = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";

async function makeDocx(malicious = false) {
  const zip = new JSZip();
  zip.file("[Content_Types].xml", `<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/comments.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.comments+xml"/></Types>`);
  const documentXml = malicious
    ? `<?xml version="1.0"?><!DOCTYPE w:document [<!ENTITY x "unsafe">]><w:document xmlns:w="${W}"><w:body><w:p><w:r><w:t>&x;</w:t></w:r></w:p></w:body></w:document>`
    : `<?xml version="1.0"?><w:document xmlns:w="${W}"><w:body><w:p><w:commentRangeStart w:id="1"/><w:r><w:t>hel</w:t></w:r><w:r><w:t>lo</w:t></w:r><w:commentRangeEnd w:id="1"/><w:r><w:commentReference w:id="1"/></w:r></w:p><w:p><w:ins w:id="2" w:author="Grace" w:date="2025-01-02T03:04:05Z"><w:r><w:t>added</w:t></w:r></w:ins><w:del w:id="3" w:author="Ada" w:date="2025-01-03T03:04:05Z"><w:r><w:delText>removed</w:delText></w:r></w:del><w:moveFrom w:id="4" w:author="Ada"><w:r><w:delText>moved away</w:delText></w:r></w:moveFrom></w:p></w:body></w:document>`;
  zip.file("word/document.xml", documentXml);
  if (!malicious) {
    zip.file("word/comments.xml", `<?xml version="1.0"?><w:comments xmlns:w="${W}"><w:comment w:id="1" w:author="Ada" w:initials="A" w:date="2025-02-03T04:05:06Z"><w:p><w:r><w:t>Review note</w:t></w:r></w:p></w:comment></w:comments>`);
    zip.file("word/_rels/document.xml.rels", `<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/comments" Target="comments.xml"/></Relationships>`);
  }
  return zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE" });
}

test.beforeAll(async () => {
  await fs.mkdir(OUT, { recursive: true });
  await fs.writeFile(docxPath, await makeDocx());
  await fs.writeFile(dtdPath, await makeDocx(true));
});

async function ready(page: Page, slug: string) { await gotoTool(page, slug); }
async function exportText(page: Page, action: string) {
  await page.getByRole("button", { name: action, exact: true }).click();
  await expect(page.getByTestId("result-download")).toBeVisible({ timeout: 30_000 });
  const [download] = await Promise.all([page.waitForEvent("download"), page.getByTestId("result-download").click()]);
  const file = path.join(OUT, download.suggestedFilename()); await download.saveAs(file);
  expect((await fs.stat(file)).size).toBeGreaterThan(0); return file;
}
async function uploadDocx(page: Page, file = docxPath) {
  const input = page.locator('input[type="file"][data-upload-ready="true"]').first();
  await expect(input).toBeAttached({ timeout: 30_000 }); await input.setInputFiles(file);
}

test("JSON Lines converter parses records and ignores blank lines", async ({ page }) => {
  await ready(page, "jsonl-to-json-array");
  await page.getByLabel("JSON Lines input").fill('{"id":1}\n\n{"id":2,"name":"Ada"}');
  const file = await exportText(page, "Convert JSON Lines"), value = JSON.parse(await fs.readFile(file, "utf8"));
  expect(value).toEqual([{ id: 1 }, { id: 2, name: "Ada" }]);
});

test("JSON to YAML preserves nested arrays, booleans and quoted strings", async ({ page }) => {
  await ready(page, "json-to-yaml");
  await page.getByLabel("JSON input").fill('{"name":"Ada: yes","active":true,"roles":["admin","editor"],"empty":[]}');
  const file = await exportText(page, "Convert JSON to YAML"), text = await fs.readFile(file, "utf8");
  expect(text).toContain('"name": "Ada: yes"'); expect(text).toContain('"active": true');
  expect(text).toContain('  - "admin"'); expect(text).toContain('  - "editor"'); expect(text).toContain('"empty": []');
});

test("JSON array converter emits one valid compact JSON value per line", async ({ page }) => {
  await ready(page, "json-array-to-jsonl");
  await page.getByLabel("JSON array input").fill('[{"id":1},[2,3],null]');
  const file = await exportText(page, "Convert array to JSON Lines"), lines = (await fs.readFile(file, "utf8")).split(/\r?\n/);
  expect(lines.map((line) => JSON.parse(line))).toEqual([{ id: 1 }, [2, 3], null]);
});

test("CSV to XML quotes and escapes field content and sanitizes headers", async ({ page }) => {
  await ready(page, "csv-to-xml");
  await page.getByLabel("CSV input").fill('full name,note\n"Ada & <Lovelace>","comma, quote ""ok"""');
  const file = await exportText(page, "Convert CSV to XML"), xml = await fs.readFile(file, "utf8");
  expect(xml).toContain("<full_name>Ada &amp; &lt;Lovelace&gt;</full_name>");
  expect(xml).toContain("<note>comma, quote \"ok\"</note>");
  const parsed = await page.evaluate((source) => new DOMParser().parseFromString(source, "application/xml").querySelector("parsererror") === null, xml);
  expect(parsed).toBe(true);
});

test("XML to CSV flattens nested elements and supports field selection", async ({ page }) => {
  await ready(page, "xml-to-csv");
  await page.getByLabel("XML input").fill('<records><record id="7"><person><name>Ada</name></person><note><part>A, B</part></note></record><record id="8"><person><name>Grace</name></person><note><part>compiler</part></note></record></records>');
  await page.getByLabel("Fields to include (comma-separated paths)").fill("@id,person/name,note/part");
  const file = await exportText(page, "Convert XML to CSV"), csv = await fs.readFile(file, "utf8");
  expect(csv).toContain('"@id","person/name","note/part"'); expect(csv).toContain('"7","Ada","A, B"'); expect(csv).toContain('"8","Grace","compiler"');
});

test("HTML entity converter handles named, decimal and hexadecimal references as text", async ({ page }) => {
  await ready(page, "html-entities");
  await page.getByLabel("Text input").fill("A & <é>"); await page.getByLabel("Encode non-ASCII characters").check();
  await page.getByLabel("Numeric format").selectOption("hexadecimal");
  let file = await exportText(page, "Encode entities"), text = await fs.readFile(file, "utf8");
  expect(text).toBe("A &amp; &lt;&#xE9;&gt;");
  await page.getByLabel("Text input").fill("&copy; &eacute; &#169; &#x1F600; &unknown;");
  await page.getByLabel("Operation").selectOption("decode");
  file = await exportText(page, "Decode entities"); text = await fs.readFile(file, "utf8");
  expect(text).toBe("© é © 😀 &unknown;");
});

test("DOCX replacer handles common split-run text and keeps a readable package", async ({ page }) => {
  await ready(page, "docx-text-replacer"); await uploadDocx(page);
  await page.getByLabel("Find text").fill("hello"); await page.getByLabel("Replacement text").fill("greetings");
  const file = await exportText(page, "Replace document text"), zip = await JSZip.loadAsync(await fs.readFile(file));
  const xml = await zip.file("word/document.xml")!.async("string");
  expect(xml).toContain("greetings"); expect(xml).not.toContain(">hel</w:t>"); expect(await zip.file("word/comments.xml")!.async("string")).toContain("Review note");
});

test("DOCX comment extractor reports author, date and selected range text", async ({ page }) => {
  await ready(page, "docx-comment-extractor"); await uploadDocx(page);
  const file = await exportText(page, "Extract comments"), csv = await fs.readFile(file, "utf8");
  expect(csv).toContain('"Ada","A","2025-02-03T04:05:06Z","Review note","hello","matched comment range"');
});

test("DOCX comment remover clears comment part, relationship and all markers", async ({ page }) => {
  await ready(page, "docx-comment-remover"); await uploadDocx(page);
  const file = await exportText(page, "Remove comments"), zip = await JSZip.loadAsync(await fs.readFile(file));
  expect(zip.file("word/comments.xml")).toBeNull();
  expect(await zip.file("word/document.xml")!.async("string")).not.toContain("commentRange");
  expect(await zip.file("word/_rels/document.xml.rels")!.async("string")).not.toContain("/comments");
  expect(await zip.file("[Content_Types].xml")!.async("string")).not.toContain("/word/comments.xml");
  const documentXml = await zip.file("word/document.xml")!.async("string");
  expect(documentXml).toContain(">hel</w:t>"); expect(documentXml).toContain(">lo</w:t>");
});

test("DOCX revision inspector reports supported author, timestamp and inserted/deleted text", async ({ page }) => {
  await ready(page, "docx-tracked-changes-inspector"); await uploadDocx(page);
  const file = await exportText(page, "Inspect tracked changes"), csv = await fs.readFile(file, "utf8");
  expect(csv).toContain('"insertion","2","Grace","2025-01-02T03:04:05Z","added"');
  expect(csv).toContain('"deletion","3","Ada","2025-01-03T03:04:05Z","removed"');
  expect(csv).toContain('"moved-from","4","Ada"');
});

test("malformed DTD-bearing DOCX is rejected before XML parsing", async ({ page }) => {
  await ready(page, "docx-text-replacer"); await uploadDocx(page, dtdPath);
  await page.getByLabel("Find text").fill("unsafe"); await page.getByLabel("Replacement text").fill("safe");
  await page.getByRole("button", { name: "Replace document text" }).click();
  await expect(page.getByRole("status")).toContainText(/prohibited DTD or entity declaration/i);
  await expect(page.getByLabel("Find text")).toBeEnabled();
});

test("Batch 4 routes expose metadata and fit a phone viewport", async ({ page }) => {
  const slugs = ["jsonl-to-json-array", "json-to-yaml", "json-array-to-jsonl", "csv-to-xml", "xml-to-csv", "html-entities", "docx-text-replacer", "docx-comment-extractor", "docx-comment-remover", "docx-tracked-changes-inspector"];
  await page.setViewportSize({ width: 390, height: 844 });
  for (const slug of slugs) {
    await ready(page, slug); await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", new RegExp(slug));
    const bounds = await page.evaluate(() => ({ width: document.documentElement.clientWidth, scroll: document.documentElement.scrollWidth }));
    expect(bounds.scroll).toBeLessThanOrEqual(bounds.width + 1);
  }
});
