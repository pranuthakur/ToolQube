import type JSZip from "jszip";
import { loadSafeOfficeZip, OFFICE_ZIP_LIMITS } from "@/lib/office-zip";
import { parseSafeXml } from "@/lib/safe-xml";
import type { OfficeOutput } from "@/lib/office-expansion";

const W = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
const R = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const P = "http://schemas.openxmlformats.org/presentationml/2006/main";
const A = "http://schemas.openxmlformats.org/drawingml/2006/main";
const S = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
const PR = "http://schemas.openxmlformats.org/package/2006/relationships";
const CT = "http://schemas.openxmlformats.org/package/2006/content-types";
const DOCX_MIME = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
const XLSX_MIME = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
const PPTX_MIME = "application/vnd.openxmlformats-officedocument.presentationml.presentation";
const XML_PART_LIMIT = 15 * 1024 * 1024;
const MAX_REPORT_ROWS = 20_000;
type Progress = (percent: number, message?: string) => void;
type Rel = { id: string; type: string; target: string; targetMode: string };

function xml(documentText: string, context: string) { return parseSafeXml(documentText, context); }
async function readXml(zip: JSZip, path: string, optional = false): Promise<Document | null> {
  const entry = zip.file(path);
  if (!entry) { if (optional) return null; throw new Error(`Office package is missing ${path}.`); }
  const size = (entry as unknown as { _data?: { uncompressedSize?: number } })._data?.uncompressedSize;
  if (!Number.isFinite(size) || size! < 0 || size! > XML_PART_LIMIT) throw new Error(`Office XML part ${path} exceeds the 15 MB XML-part limit.`);
  let text: string; try { text = await entry.async("string"); } catch { throw new Error(`Office XML part ${path} could not be decompressed.`); }
  return xml(text, `Office package part ${path}`);
}
function saveXml(zip: JSZip, path: string, document: Document) { zip.file(path, new XMLSerializer().serializeToString(document)); }
function relationships(document: Document | null): Rel[] {
  if (!document) return [];
  const rels = Array.from(document.getElementsByTagNameNS(PR, "Relationship")).map((item) => ({
    id: item.getAttribute("Id") ?? "", type: item.getAttribute("Type") ?? "", target: item.getAttribute("Target") ?? "", targetMode: item.getAttribute("TargetMode") ?? "",
  }));
  const ids = new Set<string>();
  for (const relation of rels) {
    if (!relation.id || ids.has(relation.id)) throw new Error("Office relationships contain a missing or duplicate relationship ID.");
    ids.add(relation.id);
  }
  return rels;
}
function resolvePart(basePart: string, target: string, allowedRoot: string) {
  if (!target || target.includes("\\") || /[%?#\u0000-\u001f]/.test(target) || /^[a-z][a-z0-9+.-]*:/i.test(target)) throw new Error("Office relationship contains an unsupported package target.");
  const stack = target.startsWith("/") ? [] : basePart.split("/").slice(0, -1);
  const segments = target.replace(/^\//, "").split("/");
  for (const segment of segments) {
    if (!segment || segment === ".") throw new Error("Office relationship contains an unsafe package target.");
    if (segment === "..") { if (!stack.length) throw new Error("Office relationship escapes the package root."); stack.pop(); }
    else stack.push(segment);
  }
  const result = stack.join("/");
  if (!result.startsWith(allowedRoot + "/") || result.split("/").some((segment) => segment === "..")) throw new Error("Office relationship points outside its supported package area.");
  return result;
}
function textFromElement(node: Element, namespace = W) {
  const parts: string[] = [];
  const walk = (element: Element) => {
    for (const child of Array.from(element.children)) {
      if (child.namespaceURI !== namespace) continue;
      if (child.localName === "t" || child.localName === "delText" || child.localName === "instrText") parts.push(child.textContent ?? "");
      else if (child.localName === "tab") parts.push("\t");
      else if (["br", "cr"].includes(child.localName)) parts.push("\n");
      else walk(child);
    }
  };
  walk(node); return parts.join("");
}
function paragraphs(document: Document) { return Array.from(document.getElementsByTagNameNS(W, "p")).map((paragraph) => textFromElement(paragraph)); }
async function loadDocx(input: ArrayBuffer) {
  const safe = await loadSafeOfficeZip(new Uint8Array(input));
  if (safe.zip.file("word/vbaProject.bin")) throw new Error("Macro-enabled Word packages are not supported. Macros are never executed.");
  if (!safe.zip.file("[Content_Types].xml") || !safe.zip.file("word/document.xml")) throw new Error("The uploaded ZIP is not a supported DOCX package.");
  return safe;
}
async function loadXlsx(input: ArrayBuffer) {
  const safe = await loadSafeOfficeZip(new Uint8Array(input));
  if (safe.zip.file("xl/vbaProject.bin") || safe.zip.file("xl/macrosheets/sheet1.xml")) throw new Error("Macro-enabled Excel packages are not supported. Macros are never run.");
  if (!safe.zip.file("[Content_Types].xml") || !safe.zip.file("xl/workbook.xml")) throw new Error("The uploaded ZIP is not a supported XLSX package.");
  return safe.zip;
}
async function loadPptx(input: ArrayBuffer) {
  const safe = await loadSafeOfficeZip(new Uint8Array(input));
  if (safe.zip.file("ppt/vbaProject.bin")) throw new Error("Macro-enabled presentations are not supported. Macros are never run.");
  if (!safe.zip.file("[Content_Types].xml") || !safe.zip.file("ppt/presentation.xml")) throw new Error("The uploaded ZIP is not a supported PPTX package.");
  return safe.zip;
}
async function outputPackage(zip: JSZip, filename: string, mime: string, meta: string, expectedRoot: "word" | "xl" | "ppt") {
  const bytes = await zip.generateAsync({ type: "uint8array", compression: "DEFLATE", compressionOptions: { level: 3 } });
  if (bytes.byteLength > OFFICE_ZIP_LIMITS.expandedBytes) throw new Error("Generated Office file exceeds the 150 MB output limit.");
  const checked = await loadSafeOfficeZip(bytes);
  if (!checked.files.some(([name]) => name.startsWith(expectedRoot + "/"))) throw new Error("Generated Office package failed its integrity check.");
  return { blob: new Blob([bytes as unknown as BlobPart], { type: mime }), name: filename, meta } satisfies OfficeOutput;
}
function outputJson(value: unknown, filename: string, meta: string): OfficeOutput {
  const stack: unknown[] = [value]; let estimatedChars = 0, objects = 0;
  while (stack.length) {
    const item = stack.pop();
    if (typeof item === "string") estimatedChars += item.length;
    else if (item && typeof item === "object") {
      if (++objects > 100_000) throw new Error("Office report is limited to 100,000 values.");
      if (Array.isArray(item)) for (const child of item) stack.push(child);
      else for (const [key, child] of Object.entries(item)) { estimatedChars += key.length; stack.push(child); }
    }
    if (estimatedChars > 5 * 1024 * 1024) throw new Error("Office report exceeds the 5 MB output limit.");
  }
  const text = JSON.stringify(value, null, 2);
  if (text.length > 5 * 1024 * 1024) throw new Error("Office report exceeds the 5 MB output limit.");
  return { blob: new Blob([text], { type: "application/json;charset=utf-8" }), name: filename, meta, preview: text.slice(0, 20_000) };
}
function relsPath(part: string) { const slash = part.lastIndexOf("/"); return part.slice(0, slash + 1) + "_rels/" + part.slice(slash + 1) + ".rels"; }

async function documentRelationships(zip: JSZip) { return relationships(await readXml(zip, "word/_rels/document.xml.rels", true)); }
function docxRelPart(relation: Rel) {
  if (relation.targetMode.toLowerCase() === "external") throw new Error("A header/footer relationship unexpectedly points outside the DOCX package.");
  return resolvePart("word/document.xml", relation.target, "word");
}
function sectionReferences(document: Document) {
  return Array.from(document.getElementsByTagNameNS(W, "sectPr")).flatMap((section, index) =>
    [...Array.from(section.getElementsByTagNameNS(W, "headerReference")), ...Array.from(section.getElementsByTagNameNS(W, "footerReference"))].map((reference) => ({
      section: index + 1, kind: reference.localName === "headerReference" ? "header" as const : "footer" as const,
      type: reference.getAttributeNS(W, "type") ?? "default", id: reference.getAttributeNS(R, "id") ?? "",
    })),
  );
}

export async function extractDocxHeadersFooters(input: ArrayBuffer, fileName: string, format: "text" | "json") {
  const { zip } = await loadDocx(input), document = await readXml(zip, "word/document.xml"), rels = await documentRelationships(zip);
  const byId = new Map(rels.map((relation) => [relation.id, relation]));
  const references = sectionReferences(document!);
  const records = [];
  for (const reference of references) {
    const relation = byId.get(reference.id);
    if (!relation || !relation.type.endsWith("/" + reference.kind)) throw new Error(`Section ${reference.section} has an unsupported ${reference.kind} relationship.`);
    const part = docxRelPart(relation), partXml = await readXml(zip, part);
    records.push({ ...reference, part, text: paragraphs(partXml!).join("\n"), relationshipId: relation.id });
  }
  const name = fileName.replace(/\.docx$/i, "");
  if (format === "text") {
    const text = records.map((record) => `Section ${record.section} ${record.kind} (${record.type})\n${record.text}`).join("\n\n");
    if (text.length > 5 * 1024 * 1024) throw new Error("Extracted header/footer text exceeds the 5 MB output limit.");
    return { blob: new Blob([text], { type: "text/plain;charset=utf-8" }), name: `${name}-headers-footers.txt`, meta: `${records.length} section reference(s) extracted; linked package parts are reported separately` } satisfies OfficeOutput;
  }
  return outputJson({ sections: records, note: "Text is extracted from supported Word paragraph runs; layout, fields and visual positioning are not rendered." }, `${name}-headers-footers.json`, `${records.length} section header/footer reference(s)`);
}

export async function removeDocxHeadersFooters(input: ArrayBuffer, fileName: string, removeHeaders: boolean, removeFooters: boolean, progress: Progress) {
  if (!removeHeaders && !removeFooters) throw new Error("Choose whether to remove headers, footers or both.");
  const { zip } = await loadDocx(input), document = await readXml(zip, "word/document.xml"), relDoc = await readXml(zip, "word/_rels/document.xml.rels", true), types = await readXml(zip, "[Content_Types].xml");
  const rels = relationships(relDoc), removeKinds = new Set<string>([...(removeHeaders ? ["header"] : []), ...(removeFooters ? ["footer"] : [])]);
  const toRemove = new Set<string>(); let removedReferences = 0;
  for (const reference of sectionReferences(document!)) if (removeKinds.has(reference.kind)) {
    const relation = rels.find((item) => item.id === reference.id);
    if (relation && relation.type.endsWith("/" + reference.kind)) {
      toRemove.add(relation.id); toRemove.add(docxRelPart(relation));
    }
    const node = Array.from(document!.getElementsByTagNameNS(W, reference.kind + "Reference")).find((item) => item.getAttributeNS(R, "id") === reference.id);
    node?.parentNode?.removeChild(node); removedReferences++;
  }
  const removedRelationshipIds = new Set([...toRemove].filter((path) => rels.some((item) => item.id === path)));
  const remainingRels = rels.filter((relation) => !removedRelationshipIds.has(relation.id));
  for (const path of [...toRemove].filter((item) => item.includes("/"))) {
    const stillReferenced = remainingRels.some((relation) => relation.targetMode.toLowerCase() !== "external" && (() => { try { return docxRelPart(relation) === path; } catch { return false; } })());
    if (!stillReferenced) {
      zip.remove(path); zip.remove(relsPath(path));
      const override = Array.from(types!.getElementsByTagNameNS(CT, "Override")).find((item) => item.getAttribute("PartName") === "/" + path);
      override?.parentNode?.removeChild(override);
    }
  }
  const newRelDoc = relDoc;
  if (newRelDoc) for (const item of Array.from(newRelDoc.getElementsByTagNameNS(PR, "Relationship"))) if (removedRelationshipIds.has(item.getAttribute("Id") ?? "")) item.parentNode?.removeChild(item);
  saveXml(zip, "word/document.xml", document!); if (newRelDoc) saveXml(zip, "word/_rels/document.xml.rels", newRelDoc); saveXml(zip, "[Content_Types].xml", types!);
  progress(55, "Rebuilding and validating DOCX package");
  return outputPackage(zip, `${fileName.replace(/\.docx$/i, "")}-cleaned.docx`, DOCX_MIME, `${removedReferences} section reference(s) removed; unrelated document parts are preserved`, "word");
}

type NoteFormat = "text" | "markdown" | "json";
async function extractDocxNotes(input: ArrayBuffer, fileName: string, kind: "footnote" | "endnote", format: NoteFormat): Promise<OfficeOutput> {
  const { zip } = await loadDocx(input), document = await readXml(zip, "word/document.xml"), partPath = `word/${kind === "footnote" ? "footnotes" : "endnotes"}.xml`, noteDoc = await readXml(zip, partPath, true);
  const refsTag = kind === "footnote" ? "footnoteReference" : "endnoteReference", noteTag = kind;
  const references = Array.from(document!.getElementsByTagNameNS(W, refsTag)).map((ref) => ref.getAttributeNS(W, "id") ?? "");
  const notes = noteDoc ? Array.from(noteDoc.getElementsByTagNameNS(W, noteTag)).filter((note) => !["separator", "continuationSeparator"].includes(note.getAttributeNS(W, "type") ?? "")).map((note) => ({ id: note.getAttributeNS(W, "id") ?? "", text: textFromElement(note) })) : [];
  const byId = new Map(notes.map((note) => [note.id, note]));
  const ordered: Array<{ id: string; text: string; referenced: boolean }> = [];
  const added = new Set<string>();
  for (const id of references) { const note = byId.get(id); if (note && !added.has(id)) { ordered.push({ ...note, referenced: true }); added.add(id); } }
  for (const note of notes) if (!added.has(note.id)) ordered.push({ ...note, referenced: false });
  const base = fileName.replace(/\.docx$/i, "");
  if (format === "json") return outputJson({ kind, notes: ordered, note: "Ordering follows document references first, then unreferenced stored notes in package order." }, `${base}-${kind}s.json`, `${ordered.length} stored ${kind}s; ${references.length} reference(s)`);
  const body = ordered.map((note, index) => format === "markdown" ? `${index + 1}. **${kind} ${note.id}**${note.referenced ? "" : " (unreferenced)"}: ${note.text}` : `${kind} ${note.id}${note.referenced ? "" : " (unreferenced)"}: ${note.text}`).join("\n");
  if (body.length > 5 * 1024 * 1024) throw new Error("Extracted note text exceeds the 5 MB output limit.");
  return { blob: new Blob([body], { type: "text/plain;charset=utf-8" }), name: `${base}-${kind}s.${format === "markdown" ? "md" : "txt"}`, meta: `${ordered.length} stored ${kind}s; ${references.length} reference(s); text is extracted from supported Word runs` };
}
export const extractDocxFootnotes = (input: ArrayBuffer, fileName: string, format: NoteFormat) => extractDocxNotes(input, fileName, "footnote", format);
export const extractDocxEndnotes = (input: ArrayBuffer, fileName: string, format: NoteFormat) => extractDocxNotes(input, fileName, "endnote", format);

export async function inspectDocxBookmarks(input: ArrayBuffer, fileName: string) {
  const { zip } = await loadDocx(input), document = await readXml(zip, "word/document.xml");
  const starts = Array.from(document!.getElementsByTagNameNS(W, "bookmarkStart")), ends = Array.from(document!.getElementsByTagNameNS(W, "bookmarkEnd"));
  if (starts.length + ends.length > MAX_REPORT_ROWS * 2) throw new Error("Bookmark inventory is limited to 20,000 start and end markers each.");
  const endIds = new Map<string, number>(); for (const node of ends) { const id = node.getAttributeNS(W, "id") ?? ""; endIds.set(id, (endIds.get(id) ?? 0) + 1); }
  const startCounts = new Map<string, number>();
  const bookmarks = starts.map((node) => {
    const id = node.getAttributeNS(W, "id") ?? "", name = node.getAttributeNS(W, "name") ?? ""; startCounts.set(id, (startCounts.get(id) ?? 0) + 1);
    let parent: Node | null = node.parentNode; while (parent && !(parent instanceof Element && parent.namespaceURI === W && parent.localName === "p")) parent = parent.parentNode;
    return { id, name, paragraphText: parent instanceof Element ? textFromElement(parent) : "", matchingEndCount: endIds.get(id) ?? 0 };
  });
  const nameCounts = new Map<string, number>(); for (const bookmark of bookmarks) nameCounts.set(bookmark.name, (nameCounts.get(bookmark.name) ?? 0) + 1);
  const duplicateNames = [...nameCounts].filter(([name, count]) => name && count > 1).map(([name]) => name);
  const issues = bookmarks.filter((item) => !item.name || item.matchingEndCount !== 1 || startCounts.get(item.id) !== 1).map((item) => ({ id: item.id, name: item.name, issue: !item.name ? "missing bookmark name" : item.matchingEndCount === 0 ? "unmatched bookmark start" : item.matchingEndCount > 1 ? "multiple matching ends" : "duplicate bookmark ID" }));
  for (const [id, count] of endIds) if (!startCounts.has(id)) issues.push({ id, name: "", issue: count > 1 ? "duplicate unmatched bookmark end" : "unmatched bookmark end" });
  return outputJson({ document: fileName, bookmarks, duplicateNames, issues }, fileName.replace(/\.docx$/i, "") + "-bookmarks.json", `${bookmarks.length} bookmark start(s); ${issues.length} marker issue(s)`);
}

async function readDocxFields(zip: JSZip) {
  const files = Object.keys(zip.files).filter((path) => /^word\/(?:document|header\d*|footer\d*|footnotes|endnotes)\.xml$/i.test(path));
  const fields: Array<{ part: string; instruction: string; type: string; result: string; complete: boolean; kind: "simple" | "complex" }> = [];
  for (const path of files) {
    const document = await readXml(zip, path);
    const simple = Array.from(document!.getElementsByTagNameNS(W, "fldSimple"));
    for (const node of simple) {
      const instruction = node.getAttributeNS(W, "instr") ?? "", type = instruction.trim().split(/\s+/)[0]?.toUpperCase() ?? "";
      fields.push({ part: path, instruction, type, result: textFromElement(node), complete: !!instruction, kind: "simple" });
    }
    const all = Array.from(document!.getElementsByTagNameNS("*", "*"));
    const insideSimple = (node: Element) => { let parent = node.parentElement; while (parent) { if (parent.namespaceURI === W && parent.localName === "fldSimple") return true; parent = parent.parentElement; } return false; };
    const active: Array<{ instruction: string; result: string; separated: boolean }> = [];
    for (const node of all) {
      if (insideSimple(node)) continue;
      if (node.namespaceURI === W && node.localName === "fldChar") {
        const marker = node.getAttributeNS(W, "fldCharType");
        if (marker === "begin") active.push({ instruction: "", result: "", separated: false });
        else if (marker === "separate" && active.length) active[active.length - 1]!.separated = true;
        else if (marker === "end" && active.length) {
          const field = active.pop()!, type = field.instruction.trim().split(/\s+/)[0]?.toUpperCase() ?? "";
          fields.push({ part: path, instruction: field.instruction.trim(), type, result: field.result, complete: !!field.instruction, kind: "complex" });
        }
      } else if (node.namespaceURI === W && node.localName === "instrText" && active.length) active[active.length - 1]!.instruction += node.textContent ?? "";
      else if (node.namespaceURI === W && node.localName === "t") for (const field of active) if (field.separated) field.result += node.textContent ?? "";
      if (fields.length > MAX_REPORT_ROWS) throw new Error("Field inventory is limited to 20,000 entries.");
    }
    for (const field of active) fields.push({ part: path, instruction: field.instruction.trim(), type: field.instruction.trim().split(/\s+/)[0]?.toUpperCase() ?? "", result: field.result, complete: false, kind: "complex" });
  }
  return fields;
}

export async function inspectDocxFieldCodes(input: ArrayBuffer, fileName: string) {
  const { zip } = await loadDocx(input), fields = await readDocxFields(zip);
  return outputJson({ document: fileName, fields, note: "Field codes and cached result text are inspected; fields are not recalculated." }, fileName.replace(/\.docx$/i, "") + "-field-codes.json", `${fields.length} supported field code(s); no field is evaluated`);
}

export async function inspectDocxToc(input: ArrayBuffer, fileName: string) {
  const { zip } = await loadDocx(input), fields = await readDocxFields(zip), document = await readXml(zip, "word/document.xml");
  const tocFields = fields.filter((field) => field.type === "TOC");
  const entries = Array.from(document!.getElementsByTagNameNS(W, "p")).flatMap((paragraph) => {
    const style = Array.from(paragraph.getElementsByTagNameNS(W, "pStyle")).at(0)?.getAttributeNS(W, "val") ?? "";
    const links = Array.from(paragraph.getElementsByTagNameNS(W, "hyperlink"));
    const anchors = links.map((link) => link.getAttributeNS(W, "anchor")).filter((anchor): anchor is string => !!anchor);
    if (!/^TOC\d*$/i.test(style) && !anchors.length) return [];
    return [{ style, anchors, text: textFromElement(paragraph) }];
  }).slice(0, MAX_REPORT_ROWS);
  return outputJson({ document: fileName, tocFields, entries, note: "Stored TOC instructions and detectable TOC-style or anchored entries are shown. Word pagination is not reproduced." }, fileName.replace(/\.docx$/i, "") + "-toc-inspection.json", `${tocFields.length} TOC field(s); ${entries.length} detectable entry paragraph(s); pagination is not calculated`);
}

type XlsxSheet = { name: string; state: "visible" | "hidden" | "veryHidden"; path: string; node: Element };
async function xlsxParts(zip: JSZip) {
  const workbook = await readXml(zip, "xl/workbook.xml"), relDoc = await readXml(zip, "xl/_rels/workbook.xml.rels", true), rels = relationships(relDoc);
  const sheets = Array.from(workbook!.getElementsByTagNameNS(S, "sheet")).map((node) => {
    const name = node.getAttribute("name") ?? "", id = node.getAttributeNS(R, "id") ?? "", relation = rels.find((item) => item.id === id);
    if (!name || !relation || !relation.type.endsWith("/worksheet") || relation.targetMode.toLowerCase() === "external") throw new Error("Workbook contains a worksheet reference that cannot be resolved safely.");
    const stateValue = node.getAttribute("state") ?? "visible";
    if (!["visible", "hidden", "veryHidden"].includes(stateValue)) throw new Error("Workbook contains an unsupported worksheet visibility state.");
    return { name, state: stateValue as XlsxSheet["state"], path: resolvePart("xl/workbook.xml", relation.target, "xl"), node };
  });
  if (!sheets.length || sheets.length > MAX_REPORT_ROWS) throw new Error("Workbook must contain 1 to 20,000 worksheets.");
  const names = new Set<string>(); for (const sheet of sheets) { const key = sheet.name.toLocaleLowerCase(); if (names.has(key)) throw new Error("Workbook contains duplicate worksheet names."); names.add(key); }
  return { workbook: workbook!, rels, sheets };
}
async function readXlsxSheet(zip: JSZip, path: string) { return readXml(zip, path); }
export async function inspectXlsxHiddenSheets(input: ArrayBuffer, fileName: string) {
  const zip = await loadXlsx(input), { sheets } = await xlsxParts(zip);
  const records = sheets.map(({ name, state, path }) => ({ name, state, worksheetPart: path }));
  return outputJson({ workbook: fileName, sheets: records, hiddenCount: records.filter((sheet) => sheet.state !== "visible").length }, fileName.replace(/\.xlsx$/i, "") + "-sheet-visibility.json", `${records.length} worksheet(s); ${records.filter((sheet) => sheet.state !== "visible").length} hidden or very hidden`);
}
export async function setXlsxSheetVisibility(input: ArrayBuffer, fileName: string, sheetName: string, state: XlsxSheet["state"]) {
  if (!["visible", "hidden", "veryHidden"].includes(state)) throw new Error("Choose a supported visibility state.");
  const zip = await loadXlsx(input), parts = await xlsxParts(zip), target = parts.sheets.find((sheet) => sheet.name === sheetName);
  if (!target) throw new Error("Choose an existing worksheet.");
  target.node.setAttribute("state", state === "visible" ? "visible" : state);
  const visibleAfter = parts.sheets.filter((sheet) => sheet.name === sheetName ? state === "visible" : sheet.state === "visible").length;
  if (!visibleAfter) throw new Error("At least one worksheet must remain visible.");
  // SpreadsheetML defaults to visible; remove an explicit attribute when restoring visibility.
  if (state === "visible") target.node.removeAttribute("state");
  saveXml(zip, "xl/workbook.xml", parts.workbook);
  return outputPackage(zip, `${fileName.replace(/\.xlsx$/i, "")}-visibility-updated.xlsx`, XLSX_MIME, `Worksheet ${sheetName} is now ${state}; all other workbook parts remain in the package`, "xl");
}

export async function inspectXlsxDataValidations(input: ArrayBuffer, fileName: string) {
  const zip = await loadXlsx(input), { sheets } = await xlsxParts(zip), rules: Array<Record<string, unknown>> = [];
  for (const sheet of sheets) {
    const document = await readXlsxSheet(zip, sheet.path);
    for (const node of Array.from(document!.getElementsByTagNameNS(S, "dataValidation"))) {
      if (rules.length >= MAX_REPORT_ROWS) throw new Error("Data validation report is limited to 20,000 rules.");
      rules.push({ worksheet: sheet.name, range: node.getAttribute("sqref") ?? "", type: node.getAttribute("type") ?? "", operator: node.getAttribute("operator") ?? "", allowBlank: node.getAttribute("allowBlank") === "1", showErrorMessage: node.getAttribute("showErrorMessage"), formula1: node.getElementsByTagNameNS(S, "formula1").item(0)?.textContent ?? "", formula2: node.getElementsByTagNameNS(S, "formula2").item(0)?.textContent ?? "", prompt: node.getAttribute("prompt") ?? "", errorTitle: node.getAttribute("errorTitle") ?? "" });
    }
  }
  return outputJson({ workbook: fileName, count: rules.length, rules, note: "Validation formulas and constraints are listed, not evaluated." }, fileName.replace(/\.xlsx$/i, "") + "-data-validations.json", `${rules.length} validation rule(s) across ${sheets.length} worksheet(s)`);
}

export async function inspectXlsxConditionalFormatting(input: ArrayBuffer, fileName: string) {
  const zip = await loadXlsx(input), { sheets } = await xlsxParts(zip), rules: Array<Record<string, unknown>> = [], extensionParts: string[] = [];
  for (const sheet of sheets) {
    const document = await readXlsxSheet(zip, sheet.path);
    for (const container of Array.from(document!.getElementsByTagNameNS(S, "conditionalFormatting"))) {
      const range = container.getAttribute("sqref") ?? "";
      for (const node of Array.from(container.getElementsByTagNameNS(S, "cfRule"))) {
        if (rules.length >= MAX_REPORT_ROWS) throw new Error("Conditional formatting report is limited to 20,000 rules.");
        rules.push({ worksheet: sheet.name, range, type: node.getAttribute("type") ?? "", priority: node.getAttribute("priority") ?? "", dxfId: node.getAttribute("dxfId") ?? "", stopIfTrue: node.getAttribute("stopIfTrue") === "1", formulas: Array.from(node.getElementsByTagNameNS(S, "formula")).map((formula) => formula.textContent ?? "") });
      }
    }
    if (document!.getElementsByTagNameNS(S, "extLst").length) extensionParts.push(sheet.path);
  }
  return outputJson({ workbook: fileName, count: rules.length, rules, unsupportedExtensionParts: extensionParts, note: "Standard conditional-format rules are inspected; extension-based vendor rule formats may be incomplete." }, fileName.replace(/\.xlsx$/i, "") + "-conditional-formatting.json", `${rules.length} rule(s); ${extensionParts.length} worksheet(s) contain extension lists`);
}

export async function inspectXlsxExternalLinks(input: ArrayBuffer, fileName: string) {
  const zip = await loadXlsx(input), parts = await xlsxParts(zip), targets: Array<{ relationshipId: string; target: string; targetMode: string }> = [];
  const workbookRels = relationships(await readXml(zip, "xl/_rels/workbook.xml.rels", true));
  for (const relation of workbookRels.filter((item) => item.type.endsWith("/externalLink"))) {
    if (relation.targetMode.toLowerCase() === "external") { targets.push({ relationshipId: relation.id, target: relation.target, targetMode: "External" }); continue; }
    const part = resolvePart("xl/workbook.xml", relation.target, "xl"), relPath = relsPath(part);
    for (const nested of relationships(await readXml(zip, relPath, true)).filter((item) => item.targetMode.toLowerCase() === "external")) targets.push({ relationshipId: relation.id + ":" + nested.id, target: nested.target, targetMode: "External" });
  }
  const formulas: Array<{ worksheet: string; cell: string; formula: string }> = [];
  for (const sheet of parts.sheets) {
    const document = await readXlsxSheet(zip, sheet.path);
    for (const formula of Array.from(document!.getElementsByTagNameNS(S, "f"))) if (/\[[^\]]+\][^!]*!/u.test(formula.textContent ?? "")) {
      let cell = formula.parentElement; while (cell && !(cell.namespaceURI === S && cell.localName === "c")) cell = cell.parentElement;
      formulas.push({ worksheet: sheet.name, cell: cell?.getAttribute("r") ?? "", formula: formula.textContent ?? "" });
      if (formulas.length > MAX_REPORT_ROWS) throw new Error("External formula report is limited to 20,000 formulas.");
    }
  }
  return outputJson({ workbook: fileName, externalTargets: targets, formulas, note: "Targets and formula references are reported only. External workbooks are never opened." }, fileName.replace(/\.xlsx$/i, "") + "-external-links.json", `${targets.length} stored external target(s); ${formulas.length} formula reference(s); nothing was opened`);
}

function excelColumn(value: string) { let result = 0; for (const char of value) result = result * 26 + char.charCodeAt(0) - 64; return result; }
export async function inspectXlsxMergedCells(input: ArrayBuffer, fileName: string) {
  const zip = await loadXlsx(input), { sheets } = await xlsxParts(zip), merged: Array<Record<string, unknown>> = [];
  for (const sheet of sheets) {
    const document = await readXlsxSheet(zip, sheet.path);
    for (const node of Array.from(document!.getElementsByTagNameNS(S, "mergeCell"))) {
      if (merged.length >= MAX_REPORT_ROWS) throw new Error("Merged cell report is limited to 20,000 ranges.");
      const range = node.getAttribute("ref") ?? "", match = range.match(/^([A-Z]{1,3})(\d+)(?::([A-Z]{1,3})(\d+))?$/i);
      if (!match) throw new Error("Worksheet contains an unsupported merged-cell reference.");
      const firstColumn = excelColumn(match[1]!.toUpperCase()), firstRow = Number(match[2]), lastColumn = match[3] ? excelColumn(match[3].toUpperCase()) : firstColumn, lastRow = match[4] ? Number(match[4]) : firstRow;
      if (!Number.isSafeInteger(firstRow) || !Number.isSafeInteger(lastRow) || lastRow < firstRow || lastColumn < firstColumn) throw new Error("Worksheet contains an invalid merged-cell range.");
      const cells = (lastRow - firstRow + 1) * (lastColumn - firstColumn + 1);
      merged.push({ worksheet: sheet.name, range, rows: lastRow - firstRow + 1, columns: lastColumn - firstColumn + 1, cells, additionalCells: cells - 1 });
    }
  }
  return outputJson({ workbook: fileName, count: merged.length, ranges: merged }, fileName.replace(/\.xlsx$/i, "") + "-merged-cells.json", `${merged.length} merged range(s) across ${sheets.length} worksheet(s)`);
}

export async function inspectPptxHyperlinks(input: ArrayBuffer, fileName: string) {
  const zip = await loadPptx(input), slidePaths = Object.keys(zip.files).filter((path) => /^ppt\/slides\/slide\d+\.xml$/i.test(path)).sort((a, b) => Number(a.match(/slide(\d+)/i)?.[1]) - Number(b.match(/slide(\d+)/i)?.[1]));
  if (slidePaths.length > MAX_REPORT_ROWS) throw new Error("Presentation contains too many slides for hyperlink inventory.");
  const links: Array<Record<string, unknown>> = [];
  for (const path of slidePaths) {
    const slideNumber = Number(path.match(/slide(\d+)/i)?.[1]), document = await readXml(zip, path), rels = relationships(await readXml(zip, relsPath(path), true)), byId = new Map(rels.map((relation) => [relation.id, relation]));
    for (const node of Array.from(document!.getElementsByTagNameNS(A, "hlinkClick")).concat(Array.from(document!.getElementsByTagNameNS(A, "hlinkHover")))) {
      const id = node.getAttributeNS(R, "id") ?? "", relation = byId.get(id); let parent: Element | null = node.parentElement;
      while (parent && !(parent.namespaceURI === P && parent.localName === "sp")) parent = parent.parentElement;
      const text = parent ? Array.from(parent.getElementsByTagNameNS(A, "t")).map((item) => item.textContent ?? "").join("") : "";
      links.push({ slide: slideNumber, kind: node.localName, text, relationshipId: id, target: relation?.target ?? "", targetMode: relation?.targetMode ?? "", anchor: node.getAttribute("anchor") ?? "", action: node.getAttribute("action") ?? "", tooltip: node.getAttribute("tooltip") ?? "" });
      if (links.length > MAX_REPORT_ROWS) throw new Error("Hyperlink inventory is limited to 20,000 entries.");
    }
  }
  return outputJson({ presentation: fileName, slideCount: slidePaths.length, count: links.length, links, note: "Hyperlink targets are read from the local package only and are never opened." }, fileName.replace(/\.pptx$/i, "") + "-hyperlinks.json", `${links.length} hyperlink annotation(s) across ${slidePaths.length} slides; no targets were opened`);
}

export async function setPptxSlideVisibility(input: ArrayBuffer, fileName: string, slideNumber: number, visible: boolean) {
  const zip = await loadPptx(input), presentation = await readXml(zip, "ppt/presentation.xml"), slides = Array.from(presentation!.getElementsByTagNameNS(P, "sldId"));
  if (!Number.isInteger(slideNumber) || slideNumber < 1 || slideNumber > slides.length) throw new Error("Choose an existing slide number.");
  const node = slides[slideNumber - 1]!;
  if (visible) node.removeAttribute("show"); else node.setAttribute("show", "0");
  if (slides.every((slide) => slide.getAttribute("show") === "0" || slide.getAttribute("show") === "false")) throw new Error("At least one slide must remain visible.");
  saveXml(zip, "ppt/presentation.xml", presentation!);
  const result = await outputPackage(zip, `${fileName.replace(/\.pptx$/i, "")}-visibility-updated.pptx`, PPTX_MIME, `Slide ${slideNumber} is now ${visible ? "visible" : "hidden"}; slide order and media parts are preserved`, "ppt");
  const verify = await loadPptx(await result.blob.arrayBuffer()), checked = await readXml(verify, "ppt/presentation.xml"), checkedSlides = Array.from(checked!.getElementsByTagNameNS(P, "sldId"));
  if (checkedSlides.length !== slides.length || (checkedSlides[slideNumber - 1]!.getAttribute("show") === "0") === visible) throw new Error("Generated presentation did not preserve its slide count or requested visibility.");
  return result;
}
