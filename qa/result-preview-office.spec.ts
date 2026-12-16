import { expect, test, type Page } from "@playwright/test";
import JSZip from "jszip";
import * as XLSX from "xlsx";

const officeMime = "application/vnd.openxmlformats-officedocument";
const relationshipType = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const relationshipsXml = "http://schemas.openxmlformats.org/package/2006/relationships";

async function upload(page: Page, name: string, mimeType: string, buffer: Buffer) {
  await page.locator('input[type="file"][data-upload-ready="true"]').first().setInputFiles({ name, mimeType, buffer });
}

async function openPreview(page: Page) {
  await page.getByRole("button", { name: "Preview Result", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  return dialog;
}

function officePackage(mainPart: string, contentType: string) {
  const zip = new JSZip();
  zip.file("[Content_Types].xml", `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="xml" ContentType="application/xml"/><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Override PartName="/${mainPart}" ContentType="${contentType}"/></Types>`);
  return zip;
}

test("DOCX result preview shows generated revisions, formatting and tables as inert content", async ({ page }) => {
  const zip = officePackage("word/document.xml", `${officeMime}.wordprocessingml.document.main+xml`);
  zip.file("word/document.xml", `<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="${relationshipType}">
    <w:body>
      <w:p><w:ins w:id="1"><w:r><w:rPr><w:b/></w:rPr><w:t>Accepted text</w:t></w:r></w:ins><w:del w:id="2"><w:r><w:delText>Removed revision</w:delText></w:r></w:del></w:p>
      <w:tbl><w:tr><w:tc><w:p><w:r><w:t>Cell content</w:t></w:r></w:p></w:tc></w:tr></w:tbl>
      <w:p><w:hyperlink r:id="rIdLink"><w:r><w:t>&lt;img src="https://preview.invalid/remote.png"&gt;</w:t></w:r></w:hyperlink></w:p>
    </w:body></w:document>`);
  zip.file("word/_rels/document.xml.rels", `<Relationships xmlns="${relationshipsXml}"><Relationship Id="rIdLink" Type="${relationshipType}/hyperlink" Target="https://preview.invalid/remote.png" TargetMode="External"/></Relationships>`);

  const requests: string[] = [];
  page.on("request", (request) => {
    if (request.url().includes("preview.invalid")) requests.push(request.url());
  });
  await page.goto("/tools/docx-tracked-changes-acceptor");
  await upload(page, "tracked.docx", `${officeMime}.wordprocessingml.document`, await zip.generateAsync({ type: "nodebuffer" }));
  await page.getByRole("button", { name: "Process file", exact: true }).click();
  const dialog = await openPreview(page);
  const content = dialog.getByRole("region", { name: "Document content" });
  await expect(content.locator("strong")).toHaveText("Accepted text");
  await expect(content).not.toContainText("Removed revision");
  await expect(content.getByRole("cell")).toHaveText("Cell content");
  await expect(content).toContainText('<img src="https://preview.invalid/remote.png">');
  await expect(content.locator("img, a")).toHaveCount(0);
  expect(requests).toEqual([]);
});

test("XLSX result preview uses generated sheet names and bounded saved values", async ({ page }) => {
  const workbook = XLSX.utils.book_new();
  const data = XLSX.utils.aoa_to_sheet(Array.from({ length: 120 }, (_, index) => [`Record ${index + 1}`]));
  data.B1 = { t: "n", v: 42, f: "40+3" };
  data["!ref"] = "A1:B120";
  XLSX.utils.book_append_sheet(workbook, data, "Original");
  XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet([["Second sheet value"]]), "Archive");

  await page.goto("/tools/xlsx-sheet-renamer");
  await upload(page, "workbook.xlsx", `${officeMime}.spreadsheetml.sheet`, XLSX.write(workbook, { bookType: "xlsx", type: "buffer" }) as Buffer);
  await page.getByRole("textbox", { name: "New worksheet name" }).fill("Updated");
  await page.getByRole("button", { name: "Rename worksheet", exact: true }).click();
  const dialog = await openPreview(page);
  const worksheet = dialog.getByRole("combobox", { name: "Worksheet" });
  await expect(worksheet).toHaveValue("Updated");
  const cells = dialog.getByRole("region", { name: "Worksheet cells" });
  await expect(cells.getByRole("columnheader", { name: "B", exact: true })).toBeVisible();
  await expect(cells.getByRole("rowheader", { name: "1", exact: true })).toBeVisible();
  await expect(cells.getByRole("cell", { name: "42", exact: true })).toBeVisible();
  await expect(cells.getByRole("cell", { name: "Record 101", exact: true })).toHaveCount(0);
  await expect(dialog.getByRole("status")).toContainText("100 rows");
  await worksheet.selectOption("Archive");
  await expect(cells.getByRole("cell", { name: "Second sheet value", exact: true })).toBeVisible();
});

test("PPTX result preview selects slides in presentation order", async ({ page }) => {
  const p = "http://schemas.openxmlformats.org/presentationml/2006/main";
  const drawing = "http://schemas.openxmlformats.org/drawingml/2006/main";
  const zip = officePackage("ppt/presentation.xml", `${officeMime}.presentationml.presentation.main+xml`);
  zip.file("ppt/presentation.xml", `<p:presentation xmlns:p="${p}" xmlns:r="${relationshipType}"><p:sldIdLst><p:sldId id="257" r:id="rId2"/><p:sldId id="256" r:id="rId1"/></p:sldIdLst><p:sldSz cx="9144000" cy="6858000"/></p:presentation>`);
  zip.file("ppt/_rels/presentation.xml.rels", `<Relationships xmlns="${relationshipsXml}"><Relationship Id="rId1" Type="${relationshipType}/slide" Target="slides/slide1.xml"/><Relationship Id="rId2" Type="${relationshipType}/slide" Target="slides/slide2.xml"/></Relationships>`);
  for (const [index, text] of [[1, "Second in the deck"], [2, "First in the deck"]] as const) {
    zip.file(`ppt/slides/slide${index}.xml`, `<p:sld xmlns:p="${p}" xmlns:a="${drawing}"><p:cSld><p:spTree><p:sp><p:txBody><a:p><a:r><a:t>${text}</a:t></a:r></a:p></p:txBody></p:sp></p:spTree></p:cSld></p:sld>`);
  }

  await page.goto("/tools/pptx-slide-dimensions-editor");
  await upload(page, "slides.pptx", `${officeMime}.presentationml.presentation`, await zip.generateAsync({ type: "nodebuffer" }));
  await page.getByRole("combobox", { name: "Action" }).selectOption("edit");
  await page.getByRole("button", { name: "Update slide dimensions", exact: true }).click();
  const dialog = await openPreview(page);
  const content = dialog.getByRole("region", { name: "Slide content" });
  await expect(content).toHaveText("First in the deck");
  await dialog.getByRole("combobox", { name: "Slide", exact: true }).selectOption("1");
  await expect(content).toHaveText("Second in the deck");
  await expect(dialog.getByText(/PowerPoint content preview/)).toBeVisible();
});
