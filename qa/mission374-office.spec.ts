import { expect, test } from "@playwright/test";
import JSZip from "jszip";
import { DOMParser as XmlDOMParser, XMLSerializer } from "@xmldom/xmldom";
import { office374 } from "../src/lib/office-mission374";

class BrowserLikeDOMParser extends XmlDOMParser {
  parseFromString(source: string, mimeType: string) {
    const document: any = super.parseFromString(source, mimeType);
    if (!document.querySelector) document.querySelector = (selector: string) => selector === "parsererror" ? null : null;
    return document;
  }
}
(globalThis as any).DOMParser = BrowserLikeDOMParser;
(globalThis as any).XMLSerializer = XMLSerializer;
const W = "http://schemas.openxmlformats.org/wordprocessingml/2006/main", S = "http://schemas.openxmlformats.org/spreadsheetml/2006/main", P = "http://schemas.openxmlformats.org/presentationml/2006/main", A = "http://schemas.openxmlformats.org/drawingml/2006/main", R = "http://schemas.openxmlformats.org/officeDocument/2006/relationships", PR = "http://schemas.openxmlformats.org/package/2006/relationships";
async function makeDocx(documentXml: string, extra: Record<string, string> = {}) {
  const zip = new JSZip(); zip.file("[Content_Types].xml", '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="xml" ContentType="application/xml"/><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>');
  zip.file("word/document.xml", documentXml); for (const [path, xml] of Object.entries(extra)) zip.file(path, xml);
  return new Uint8Array(await zip.generateAsync({ type: "uint8array" })).buffer;
}
async function makeXlsx(sheetXml: string, styles: string, workbookExtra = "") {
  const zip = new JSZip();
  zip.file("[Content_Types].xml", '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="xml" ContentType="application/xml"/><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>');
  zip.file("xl/workbook.xml", `<workbook xmlns="${S}" xmlns:r="${R}"><sheets><sheet name="Data" sheetId="1" r:id="rId1"/></sheets>${workbookExtra}</workbook>`);
  zip.file("xl/_rels/workbook.xml.rels", `<Relationships xmlns="${PR}"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>`);
  zip.file("xl/worksheets/sheet1.xml", sheetXml); zip.file("xl/styles.xml", styles);
  return new Uint8Array(await zip.generateAsync({ type: "uint8array" })).buffer;
}
const parse = (preview?: string) => JSON.parse(preview ?? "{}");

test("DOCX revision acceptor/rejector resolves supported insertion and deletion markup", async () => {
  const xml = `<w:document xmlns:w="${W}"><w:body><w:p><w:ins w:id="1"><w:r><w:t>inserted</w:t></w:r></w:ins><w:del w:id="2"><w:r><w:delText>deleted</w:delText></w:r></w:del><w:r><w:t>kept</w:t></w:r></w:p></w:body></w:document>`;
  const input = await makeDocx(xml);
  const accepted = await JSZip.loadAsync(await (await office374(input, "tracked.docx", "acceptTrackedChanges")).blob.arrayBuffer());
  const acceptedXml = await accepted.file("word/document.xml")!.async("string");
  expect(acceptedXml).toContain("inserted"); expect(acceptedXml).toContain("kept"); expect(acceptedXml).not.toContain("deleted"); expect(acceptedXml).not.toContain("<w:ins");
  const rejected = await JSZip.loadAsync(await (await office374(input, "tracked.docx", "rejectTrackedChanges")).blob.arrayBuffer());
  const rejectedXml = await rejected.file("word/document.xml")!.async("string");
  expect(rejectedXml).toContain("deleted"); expect(rejectedXml).toContain("<w:t>deleted</w:t>"); expect(rejectedXml).not.toContain("inserted");
  expect(rejected.file("[Content_Types].xml")).not.toBeNull();
});

test("DOCX revision editors reject unsupported revision structures and unsafe XML", async () => {
  const unsupported = await makeDocx(`<w:document xmlns:w="${W}"><w:body><w:p><w:pPr><w:pPrChange w:id="1"/></w:pPr></w:p></w:body></w:document>`);
  await expect(office374(unsupported, "unsupported.docx", "acceptTrackedChanges")).rejects.toThrow(/Unsupported revision structures/);
  const dtd = await makeDocx(`<!DOCTYPE x [<!ENTITY e SYSTEM "file:///secret">]><w:document xmlns:w="${W}"/>`);
  await expect(office374(dtd, "unsafe.docx", "rejectTrackedChanges")).rejects.toThrow(/DTD|entity/i);
});

test("DOCX numbering inspector maps list definitions and detects missing paragraph references", async () => {
  const document = `<w:document xmlns:w="${W}"><w:body><w:p><w:pPr><w:numPr><w:ilvl w:val="0"/><w:numId w:val="5"/></w:numPr></w:pPr><w:r><w:t>first</w:t></w:r></w:p><w:p><w:pPr><w:numPr><w:numId w:val="99"/></w:numPr></w:pPr></w:p></w:body></w:document>`;
  const numbering = `<w:numbering xmlns:w="${W}"><w:abstractNum w:abstractNumId="0"><w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="bullet"/><w:lvlText w:val="•"/></w:lvl></w:abstractNum><w:num w:numId="5"><w:abstractNumId w:val="0"/></w:num></w:numbering>`;
  const report = parse((await office374(await makeDocx(document, { "word/numbering.xml": numbering }), "lists.docx", "numbering")).preview);
  expect(report.numberingDefinitions[0].levels[0]).toMatchObject({ format: "bullet", text: "•" });
  expect(report.paragraphReferences[0].valid).toBe(true);
  expect(report.missingReferences).toHaveLength(1);
});

test("XLSX format inspector maps selected cells to style records", async () => {
  const sheet = `<worksheet xmlns="${S}"><sheetData><row r="1"><c r="A1" s="1"><v>0.5</v></c><c r="B1"><v>1</v></c></row></sheetData></worksheet>`;
  const styles = `<styleSheet xmlns="${S}"><numFmts count="1"><numFmt numFmtId="164" formatCode="0.00%"/></numFmts><fonts count="1"><font><b/><sz val="12"/><name val="Aptos"/><color rgb="FFFF0000"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF00FF00"/></patternFill></fill></fills><borders count="2"><border/><border><left style="thin"><color rgb="FF112233"/></left></border></borders><cellXfs count="2"><xf/><xf numFmtId="164" fontId="0" fillId="1" borderId="1"><alignment horizontal="center" wrapText="1"/></xf></cellXfs></styleSheet>`;
  const result = await office374(await makeXlsx(sheet, styles), "format.xlsx", "cellFormats", { sheetName: "Data", range: "A1" });
  const cell = parse(result.preview).cells[0];
  expect(cell).toMatchObject({ cell: "A1", styleId: 1, numberFormat: "0.00%", font: { name: "Aptos", bold: true }, fill: { pattern: "solid" }, alignment: { horizontal: "center", wrapText: "1" } });
  expect(parse(result.preview).cells).toHaveLength(1);
});

test("XLSX protection inspector reports flags without returning password hashes", async () => {
  const workbookExtra = `<workbookProtection lockStructure="1" workbookPassword="ABCD"/>`;
  const input = await makeXlsx(`<worksheet xmlns="${S}"><sheetProtection sheet="1" objects="1" password="1234"/><sheetData/></worksheet>`, `<styleSheet xmlns="${S}"/>`, workbookExtra);
  const data = parse((await office374(input, "protect.xlsx", "protection")).preview);
  expect(data.workbook).toMatchObject({ protectionElementPresent: true, passwordHashPresent: true, flags: { lockStructure: "1" } });
  expect(data.worksheets[0]).toMatchObject({ protected: true, passwordHashPresent: true, flags: { sheet: "1", objects: "1" } });
  expect(JSON.stringify(data)).not.toContain("ABCD"); expect(JSON.stringify(data)).not.toContain("1234");
});

test("PPTX dimension editor writes EMU size and theme inspector follows safe master relationships", async () => {
  const zip = new JSZip();
  zip.file("[Content_Types].xml", '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="xml" ContentType="application/xml"/><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Override PartName="/ppt/presentation.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml"/></Types>');
  zip.file("ppt/presentation.xml", `<p:presentation xmlns:p="${P}"><p:sldSz cx="9144000" cy="6858000" type="screen4x3"/><p:sldIdLst/></p:presentation>`);
  zip.file("ppt/slideMasters/slideMaster1.xml", `<p:sldMaster xmlns:p="${P}"/>`);
  zip.file("ppt/slideMasters/_rels/slideMaster1.xml.rels", `<Relationships xmlns="${PR}"><Relationship Id="rIdTheme" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/theme" Target="../theme/theme1.xml"/></Relationships>`);
  zip.file("ppt/theme/theme1.xml", `<a:theme xmlns:a="${A}" name="Office"><a:themeElements><a:clrScheme name="Office"><a:dk1><a:sysClr val="windowText" lastClr="000000"/></a:dk1><a:lt1><a:srgbClr val="FFFFFF"/></a:lt1><a:accent1><a:srgbClr val="4472C4"/></a:accent1></a:clrScheme><a:fontScheme name="Office"><a:majorFont><a:latin typeface="Aptos Display"/><a:ea typeface=""/><a:cs typeface=""/></a:majorFont><a:minorFont><a:latin typeface="Aptos"/></a:minorFont></a:fontScheme></a:themeElements></a:theme>`);
  const input = new Uint8Array(await zip.generateAsync({ type: "uint8array" })).buffer;
  const inspected = parse((await office374(input, "slides.pptx", "slideSize", { mode: "inspect" })).preview);
  expect(inspected.currentDimensions).toMatchObject({ widthInches: 10, heightInches: 7.5, presetType: "screen4x3" });
  const resized = await JSZip.loadAsync(await (await office374(input, "slides.pptx", "slideSize", { preset: "wide" })).blob.arrayBuffer());
  const presentation = await resized.file("ppt/presentation.xml")!.async("string");
  expect(presentation).toContain('cx="12192000"'); expect(presentation).toContain('cy="6858000"'); expect(presentation).toContain("screen16x9");
  expect(resized.file("ppt/theme/theme1.xml")).not.toBeNull();
  const theme = parse((await office374(input, "slides.pptx", "theme")).preview);
  expect(theme.themes[0].part).toBe("ppt/theme/theme1.xml"); expect(theme.themes[0].colors).toContainEqual({ name: "accent1", type: "srgbClr", value: "4472C4" }); expect(theme.themes[0].fonts.major.latin).toBe("Aptos Display");
});
