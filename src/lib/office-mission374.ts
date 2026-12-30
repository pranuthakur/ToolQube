import type JSZip from "jszip";
import { loadCheckedOfficeZip, readOfficeXml } from "@/lib/office-secure";

type OfficeResult = { blob: Blob; name: string; meta: string; preview?: string };
const W = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
const S = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
const P = "http://schemas.openxmlformats.org/presentationml/2006/main";
const A = "http://schemas.openxmlformats.org/drawingml/2006/main";
const R = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const PR = "http://schemas.openxmlformats.org/package/2006/relationships";
const EMU_PER_INCH = 914_400;

function elements(document: Document, namespace: string, name: string): Element[] {
  return Array.from({ length: document.getElementsByTagNameNS(namespace, name).length }, (_, i) => document.getElementsByTagNameNS(namespace, name).item(i) as Element);
}
function descendants(element: Element, namespace: string, name: string): Element[] {
  if (!element) return [];
  return Array.from({ length: element.getElementsByTagNameNS(namespace, name).length }, (_, i) => element.getElementsByTagNameNS(namespace, name).item(i) as Element);
}
function directElements(element: Element) { return Array.from({ length: element.childNodes.length }, (_, i) => element.childNodes.item(i)).filter((node): node is Element => node?.nodeType === 1); }
function attr(element: Element | undefined | null, namespace: string, name: string) { return element?.getAttributeNS(namespace, name) ?? ""; }
function value(element: Element | undefined | null, namespace: string, name: string) { return element ? descendants(element, namespace, name)[0]?.getAttributeNS(namespace, "val") ?? "" : ""; }
function parentPath(path: string) { return path.slice(0, path.lastIndexOf("/") + 1); }
function relsPath(path: string) { const slash = path.lastIndexOf("/"); return `${path.slice(0, slash + 1)}_rels/${path.slice(slash + 1)}.rels`; }

function safeTarget(sourcePath: string, target: string): string {
  if (!target || /^[a-z][a-z0-9+.-]*:/i.test(target)) throw new Error("External or empty Office relationship targets are unsupported here.");
  const stack = target.startsWith("/") ? [] : sourcePath.split("/").slice(0, -1);
  for (const part of target.replace(/^\//, "").split("/")) {
    if (!part || part === ".") continue;
    if (part === "..") { if (!stack.length) throw new Error("Office relationship path escapes the package."); stack.pop(); }
    else stack.push(part);
  }
  const path = stack.join("/");
  if (!path || path.split("/").some((part) => part === "..")) throw new Error("Unsafe Office relationship path.");
  return path;
}

async function openOffice(input: ArrayBuffer, name: string, extension: "docx" | "xlsx" | "pptx") {
  if (!(input instanceof ArrayBuffer) || input.byteLength > 50 * 1024 * 1024) throw new Error("Office input is limited to 50 MB.");
  if (!name.toLowerCase().endsWith(`.${extension}`)) throw new Error(`Choose a .${extension} file.`);
  const { zip } = await loadCheckedOfficeZip(input);
  if (!zip.file("[Content_Types].xml")) throw new Error("Office package is missing its content type manifest.");
  const required = extension === "docx" ? "word/document.xml" : extension === "xlsx" ? "xl/workbook.xml" : "ppt/presentation.xml";
  if (!zip.file(required)) throw new Error(`Office package is missing ${required}.`);
  return zip;
}

function fileBase(name: string) { return name.replace(/\.[^.]+$/, ""); }
function report(name: string, data: unknown, meta: string): OfficeResult {
  const text = JSON.stringify(data, null, 2);
  if (text.length > 5_000_000) throw new Error("Report exceeds the 5 MB output limit.");
  return { blob: new Blob([text], { type: "application/json;charset=utf-8" }), name: `${fileBase(name)}-report.json`, meta, preview: text.slice(0, 20_000) };
}

async function packageOutput(zip: JSZip, name: string, extension: string, outName: string, meta: string, requiredPart: string): Promise<OfficeResult> {
  const bytes = await zip.generateAsync({ type: "arraybuffer", compression: "DEFLATE", compressionOptions: { level: 6 } });
  const { zip: checked } = await loadCheckedOfficeZip(bytes);
  if (!checked.file(requiredPart)) throw new Error("Edited Office package failed required-part validation.");
  for (const path of Object.keys(checked.files).filter((part) => /\.(?:xml|rels)$/i.test(part))) await readOfficeXml(checked, path);
  return { blob: new Blob([bytes], { type: extension === "docx" ? "application/vnd.openxmlformats-officedocument.wordprocessingml.document" : "application/vnd.openxmlformats-officedocument.presentationml.presentation" }), name: `${fileBase(name)}-${outName}.${extension}`, meta };
}

function contentParts(zip: JSZip) {
  return Object.keys(zip.files).filter((path) => /^word\/(?:document|header\d+|footer\d+|footnotes|endnotes|comments)\.xml$/i.test(path)).sort();
}

async function trackedChanges(input: ArrayBuffer, name: string, accept: boolean): Promise<OfficeResult> {
  const zip = await openOffice(input, name, "docx"), parts = contentParts(zip);
  if (!parts.includes("word/document.xml")) throw new Error("DOCX main document part is missing.");
  const docs = new Map<string, Document>();
  const supported = new Set(["ins", "del"]);
  const unsupported: string[] = [];
  for (const path of parts) {
    const document = await readOfficeXml(zip, path);
    if (!document) continue;
    docs.set(path, document);
    for (const element of Array.from(document.getElementsByTagName("*"))) {
      if (element.namespaceURI !== W) continue;
      const local = element.localName;
      if (supported.has(local)) continue;
      if (/^(?:move|customXml(?:Ins|Del)Range|cellIns|cellDel|cellMerge)|Change$/.test(local) || /Change$/.test(local)) unsupported.push(`${path}:${local}`);
    }
  }
  if (unsupported.length) throw new Error(`Unsupported revision structures found (${unsupported.slice(0, 8).join(", ")}). No changes were written.`);
  let insertionCount = 0, deletionCount = 0;
  for (const [path, document] of docs) {
    const revisions = elements(document, W, "ins").concat(elements(document, W, "del")).sort((a, b) => {
      const depth = (element: Element) => { let result = 0, node: Node | null = element; while (node?.parentNode) { result++; node = node.parentNode; } return result; };
      return depth(b) - depth(a);
    });
    for (const revision of revisions) {
      if (revision.localName === "ins") insertionCount++; else deletionCount++;
      const remove = accept ? revision.localName === "del" : revision.localName === "ins";
      if (remove) { revision.parentNode?.removeChild(revision); continue; }
      const parent = revision.parentNode;
      if (!parent) continue;
      while (revision.firstChild) parent.insertBefore(revision.firstChild, revision);
      parent.removeChild(revision);
    }
    if (!accept) {
      for (const deletedText of elements(document, W, "delText")) {
        const text = document.createElementNS(W, "w:t");
        for (const attribute of Array.from({ length: deletedText.attributes.length }, (_, i) => deletedText.attributes.item(i)!)) text.setAttributeNS(attribute.namespaceURI, attribute.name, attribute.value);
        while (deletedText.firstChild) text.appendChild(deletedText.firstChild);
        deletedText.parentNode?.replaceChild(text, deletedText);
      }
    }
    zip.file(path, new XMLSerializer().serializeToString(document));
  }
  return packageOutput(zip, name, "docx", accept ? "accepted-revisions" : "rejected-revisions", `${accept ? "Accepted" : "Rejected"} ${insertionCount} insertion and ${deletionCount} deletion revision wrapper(s). Supported insertion/deletion structures only; unrelated content and package relationships were retained.`, "word/document.xml");
}

async function numberingReport(input: ArrayBuffer, name: string): Promise<OfficeResult> {
  const zip = await openOffice(input, name, "docx"), document = await readOfficeXml(zip, "word/document.xml"), numbering = await readOfficeXml(zip, "word/numbering.xml", true);
  const abstract = new Map<string, any>(), num = new Map<string, string>();
  for (const item of numbering ? elements(numbering, W, "abstractNum") : []) {
    const id = item.getAttributeNS(W, "abstractNumId") ?? "", levels = descendants(item, W, "lvl").map((level) => ({ level: Number(level.getAttributeNS(W, "ilvl") || 0), format: value(level, W, "numFmt"), text: value(level, W, "lvlText"), start: value(level, W, "start"), justification: value(level, W, "lvlJc") }));
    abstract.set(id, levels);
  }
  for (const item of numbering ? elements(numbering, W, "num") : []) num.set(item.getAttributeNS(W, "numId") ?? "", value(item, W, "abstractNumId"));
  const paragraphs = elements(document!, W, "p").map((paragraph, index) => {
    const props = descendants(paragraph, W, "numPr")[0];
    if (!props) return null;
    const numId = value(props, W, "numId"), level = Number(value(props, W, "ilvl") || 0), abstractId = num.get(numId), levels = abstract.get(abstractId ?? "") ?? [], style = levels.find((item: any) => item.level === level) ?? null;
    return { paragraph: index + 1, text: (descendants(paragraph, W, "t").map((item) => item.textContent ?? "").join("")).slice(0, 500), numId, level, abstractNumId: abstractId ?? null, style, valid: !!numId && !!abstractId && !!style };
  }).filter(Boolean);
  return report(name, { numberingDefinitions: [...abstract].map(([abstractNumId, levels]) => ({ abstractNumId, levels })), instances: [...num].map(([numId, abstractNumId]) => ({ numId, abstractNumId, validAbstractReference: abstract.has(abstractNumId) })), paragraphReferences: paragraphs, missingReferences: paragraphs.filter((item: any) => !item.valid) }, "Reports direct paragraph numPr references and supported numbering levels. Style-inherited list assignments are not inferred.");
}

type Relationship = { id: string; type: string; target: string; mode: string };
async function relationships(zip: JSZip, path: string): Promise<Relationship[]> {
  const document = await readOfficeXml(zip, path, true);
  return document ? elements(document, PR, "Relationship").map((item) => ({ id: item.getAttribute("Id") ?? "", type: item.getAttribute("Type") ?? "", target: item.getAttribute("Target") ?? "", mode: item.getAttribute("TargetMode") ?? "" })) : [];
}

async function worksheets(zip: JSZip) {
  const workbook = await readOfficeXml(zip, "xl/workbook.xml"), rels = await relationships(zip, "xl/_rels/workbook.xml.rels"), map = new Map(rels.map((item) => [item.id, item]));
  return elements(workbook!, S, "sheet").map((sheet) => {
    const rel = map.get(attr(sheet, R, "id"));
    if (!rel || rel.mode === "External") throw new Error("Workbook contains an unsupported worksheet relationship.");
    return { name: sheet.getAttribute("name") ?? "", path: safeTarget("xl/workbook.xml", rel.target) };
  });
}

function rangeCoordinates(range: string) {
  const match = range.toUpperCase().match(/^([A-Z]{1,3}\d{1,7})(?::([A-Z]{1,3}\d{1,7}))?$/);
  if (!match) throw new Error("Cell range must look like A1 or A1:C20.");
  const decode = (address: string) => { const m = address.match(/^([A-Z]+)(\d+)$/)!; let column = 0; for (const ch of m[1]) column = column * 26 + ch.charCodeAt(0) - 64; return { column, row: Number(m[2]) }; };
  const a = decode(match[1]), b = decode(match[2] ?? match[1]);
  const rows = Math.abs(a.row - b.row) + 1, columns = Math.abs(a.column - b.column) + 1;
  if (rows * columns > 50_000) throw new Error("Selected cell range is limited to 50,000 cells.");
  return { minRow: Math.min(a.row, b.row), maxRow: Math.max(a.row, b.row), minColumn: Math.min(a.column, b.column), maxColumn: Math.max(a.column, b.column) };
}
function addressCoordinates(address: string) { try { return rangeCoordinates(address); } catch { return null; } }
function colorValue(element: Element | undefined) { if (!element) return null; return { rgb: element.getAttribute("rgb") || "", theme: element.getAttribute("theme") || "", indexed: element.getAttribute("indexed") || "", tint: element.getAttribute("tint") || "" }; }

async function cellFormats(input: ArrayBuffer, name: string, settings: any): Promise<OfficeResult> {
  const zip = await openOffice(input, name, "xlsx"), sheets = await worksheets(zip);
  const chosen = settings.sheetName ? sheets.find((sheet) => sheet.name === settings.sheetName) : sheets[0];
  if (!chosen) throw new Error("Selected worksheet was not found.");
  const range = settings.range ? rangeCoordinates(String(settings.range)) : null;
  const styles = await readOfficeXml(zip, "xl/styles.xml", true);
  const numFormats = new Map<number, string>([[0, "General"], [1, "0"], [2, "0.00"], [3, "#,##0"], [4, "#,##0.00"], [9, "0%"], [10, "0.00%"], [14, "m/d/yy"], [49, "@"]]);
  for (const item of styles ? elements(styles, S, "numFmt") : []) numFormats.set(Number(item.getAttribute("numFmtId") ?? 0), item.getAttribute("formatCode") ?? "");
  const fonts = styles ? elements(styles, S, "font") : [], fills = styles ? elements(styles, S, "fill") : [], borders = styles ? elements(styles, S, "border") : [], cellXfs = styles ? elements(styles, S, "cellXfs")[0] : undefined, xfs = cellXfs ? descendants(cellXfs, S, "xf") : [];
  const fontInfo = (index: number) => { const font = fonts[index]; if (!font) return null; const val = (local: string) => descendants(font, S, local)[0]; return { name: val("name")?.getAttribute("val") ?? "", size: val("sz")?.getAttribute("val") ?? "", bold: !!val("b"), italic: !!val("i"), color: colorValue(val("color")) }; };
  const fillInfo = (index: number) => { const fill = fills[index]; if (!fill) return null; const pattern = descendants(fill, S, "patternFill")[0]; return { pattern: pattern?.getAttribute("patternType") ?? "", foreground: colorValue(descendants(pattern!, S, "fgColor")[0]), background: colorValue(descendants(pattern!, S, "bgColor")[0]) }; };
  const borderInfo = (index: number) => { const border = borders[index]; if (!border) return null; return Object.fromEntries(["left", "right", "top", "bottom", "diagonal"].map((side) => { const item = descendants(border, S, side)[0]; return [side, item ? { style: item.getAttribute("style") || "", color: colorValue(descendants(item, S, "color")[0]) } : null]; })); };
  const sheetXml = await readOfficeXml(zip, chosen.path), rows = elements(sheetXml!, S, "c"), reportRows = [];
  for (const cell of rows) {
    const address = cell.getAttribute("r") ?? "", coords = addressCoordinates(address);
    if (range && (!coords || coords.minColumn < range.minColumn || coords.minColumn > range.maxColumn || coords.minRow < range.minRow || coords.minRow > range.maxRow)) continue;
    const styleId = Number(cell.getAttribute("s") || 0), xf = xfs[styleId];
    reportRows.push({ sheet: chosen.name, cell: address, styleId, numFmtId: Number(xf?.getAttribute("numFmtId") || 0), numberFormat: numFormats.get(Number(xf?.getAttribute("numFmtId") || 0)) ?? "unsupported custom format", fontId: Number(xf?.getAttribute("fontId") || 0), font: fontInfo(Number(xf?.getAttribute("fontId") || 0)), fillId: Number(xf?.getAttribute("fillId") || 0), fill: fillInfo(Number(xf?.getAttribute("fillId") || 0)), borderId: Number(xf?.getAttribute("borderId") || 0), border: borderInfo(Number(xf?.getAttribute("borderId") || 0)), alignment: xf ? descendants(xf, S, "alignment")[0] ? Object.fromEntries(Array.from({ length: descendants(xf, S, "alignment")[0].attributes.length }, (_, i) => descendants(xf, S, "alignment")[0].attributes.item(i)!).map((item) => [item.name, item.value])) : {} : {} });
    if (reportRows.length >= 5_000) break;
  }
  return report(name, { sheet: chosen.name, selectedRange: settings.range || null, cells: reportRows, truncatedAt5000: reportRows.length === 5_000 }, "Style IDs are mapped to supported number format, font, fill, border and alignment properties. Theme-resolved colors and inherited table styles are not expanded.");
}

async function protection(input: ArrayBuffer, name: string): Promise<OfficeResult> {
  const zip = await openOffice(input, name, "xlsx"), workbook = await readOfficeXml(zip, "xl/workbook.xml"), workbookProtection = elements(workbook!, S, "workbookProtection")[0];
  const sheets = await worksheets(zip), sheetProtection = [];
  for (const sheet of sheets) {
    const xml = await readOfficeXml(zip, sheet.path), protectedNode = elements(xml!, S, "sheetProtection")[0];
    sheetProtection.push({ sheet: sheet.name, protected: protectedNode?.getAttribute("sheet") === "1" || protectedNode?.getAttribute("sheet") === "true", passwordHashPresent: !!protectedNode?.getAttribute("password") || !!protectedNode?.getAttribute("hashValue"), flags: protectedNode ? Object.fromEntries(Array.from({ length: protectedNode.attributes.length }, (_, i) => protectedNode.attributes.item(i)!).filter((item) => item.name !== "password" && item.name !== "hashValue").map((item) => [item.name, item.value])) : {} });
  }
  const workbookFlags = workbookProtection ? Object.fromEntries(Array.from({ length: workbookProtection.attributes.length }, (_, i) => workbookProtection.attributes.item(i)!).filter((item) => item.name !== "workbookPassword" && item.name !== "revisionsPassword").map((item) => [item.name, item.value])) : {};
  return report(name, { workbook: { protectionElementPresent: !!workbookProtection, passwordHashPresent: !!workbookProtection?.getAttribute("workbookPassword") || !!workbookProtection?.getAttribute("revisionsPassword"), flags: workbookFlags }, worksheets: sheetProtection, encryption: "Protection flags do not indicate file encryption. Encrypted Office packages are rejected; passwords are never guessed or cracked." }, "Reports stored protection metadata only. Workbook/worksheet protection is not encryption; no password cracking is attempted.");
}

const PPT_REL = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
async function changeSlideSize(input: ArrayBuffer, name: string, settings: any): Promise<OfficeResult> {
  const zip = await openOffice(input, name, "pptx"), presentation = await readOfficeXml(zip, "ppt/presentation.xml"), slideSize = elements(presentation!, P, "sldSz")[0];
  if (!slideSize) throw new Error("Presentation has no supported slide size element.");
  const currentWidth = Number(slideSize.getAttribute("cx")), currentHeight = Number(slideSize.getAttribute("cy"));
  if (!Number.isFinite(currentWidth) || !Number.isFinite(currentHeight) || currentWidth <= 0 || currentHeight <= 0) throw new Error("Presentation contains invalid slide dimensions.");
  const current = { widthEmu: currentWidth, heightEmu: currentHeight, widthInches: currentWidth / EMU_PER_INCH, heightInches: currentHeight / EMU_PER_INCH, presetType: slideSize.getAttribute("type") || "custom" };
  if (settings.mode === "inspect") return report(name, { currentDimensions: current, note: "Dimensions are read from the presentation sldSz metadata. The report does not infer whether slide content fits the canvas." }, "Inspected current PPTX slide dimensions without changing the package.");
  const preset = String(settings.preset ?? "wide");
  const presets: Record<string, { width: number; height: number; type: string }> = { wide: { width: 13.333333, height: 7.5, type: "screen16x9" }, standard: { width: 10, height: 7.5, type: "screen4x3" }, letter: { width: 11, height: 8.5, type: "letter" }, a4: { width: 11.692913, height: 8.267717, type: "A4" }, portrait: { width: 7.5, height: 13.333333, type: "screen16x9" } };
  if (!presets[preset] && preset !== "custom") throw new Error("Choose a supported slide-size preset or custom dimensions.");
  const size = presets[preset] ?? { width: Number(settings.width), height: Number(settings.height), type: "" };
  if (!Number.isFinite(size.width) || !Number.isFinite(size.height) || size.width < 1 || size.height < 1 || size.width > 56 || size.height > 56) throw new Error("Slide width and height must be between 1 and 56 inches.");
  slideSize.setAttribute("cx", String(Math.round(size.width * EMU_PER_INCH))); slideSize.setAttribute("cy", String(Math.round(size.height * EMU_PER_INCH)));
  if (size.type) slideSize.setAttribute("type", size.type); else slideSize.removeAttribute("type");
  zip.file("ppt/presentation.xml", new XMLSerializer().serializeToString(presentation!));
  return packageOutput(zip, name, "pptx", "slide-size", `Set slide dimensions to ${size.width} × ${size.height} inches. Changing dimensions does not guarantee automatic content reflow; content may need manual repositioning.`, "ppt/presentation.xml");
}

async function themeReport(input: ArrayBuffer, name: string): Promise<OfficeResult> {
  const zip = await openOffice(input, name, "pptx"), masters = Object.keys(zip.files).filter((path) => /^ppt\/slideMasters\/slideMaster\d+\.xml$/i.test(path)).sort(), themes: any[] = [];
  for (const master of masters) {
    const rel = (await relationships(zip, relsPath(master))).find((item) => item.type.endsWith("/theme"));
    if (!rel || rel.mode === "External") continue;
    const themePath = safeTarget(master, rel.target); if (themes.some((theme: any) => theme.part === themePath)) continue;
    const theme = await readOfficeXml(zip, themePath, true); if (!theme) continue;
    const scheme = elements(theme, A, "clrScheme")[0], colors = scheme ? directElements(scheme).map((item) => {
      const color = directElements(item)[0] ?? null; return { name: item.localName, type: color?.localName ?? "", value: color?.getAttribute("val") ?? color?.getAttribute("lastClr") ?? "" };
    }) : [];
    const fonts = elements(theme, A, "fontScheme")[0];
    const fontGroup = (name: string) => { const group = descendants(fonts!, A, name)[0]; const latin = group ? descendants(group, A, "latin")[0] : null; const eastAsia = group ? descendants(group, A, "ea")[0] : null; const complex = group ? descendants(group, A, "cs")[0] : null; return { latin: latin?.getAttribute("typeface") ?? "", eastAsia: eastAsia?.getAttribute("typeface") ?? "", complexScript: complex?.getAttribute("typeface") ?? "" }; };
    themes.push({ part: themePath, name: scheme?.getAttribute("name") ?? "", colors, fonts: { major: fontGroup("majorFont"), minor: fontGroup("minorFont") } });
  }
  return report(name, { themes }, "Reports theme relationships reachable from slide masters, supported color-scheme values and major/minor font references. Theme colors are not resolved through system/user color environments.");
}

export async function office374(input: ArrayBuffer, name: string, action: string, settings: any = {}): Promise<OfficeResult> {
  if (action === "acceptTrackedChanges") return trackedChanges(input, name, true);
  if (action === "rejectTrackedChanges") return trackedChanges(input, name, false);
  if (action === "numbering") return numberingReport(input, name);
  if (action === "cellFormats") return cellFormats(input, name, settings);
  if (action === "protection") return protection(input, name);
  if (action === "slideSize") return changeSlideSize(input, name, settings);
  if (action === "theme") return themeReport(input, name);
  throw new Error("Unsupported Office inspection or edit operation.");
}
