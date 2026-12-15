import { PDFArray, PDFDict, PDFDocument, PDFName, PDFRef, PDFString } from "pdf-lib";
import { ensurePdfWorker, pdfjsLib } from "@/lib/pdf";

const N = (value: string) => PDFName.of(value);
const LIMIT_BYTES = 50 * 1024 * 1024;
const csvValue = (value: unknown) => `"${String(value ?? "").replaceAll('"', '""')}"`;
export const reportCsv = (rows: unknown[][]) => rows.map((row) => row.map(csvValue).join(",")).join("\r\n");
export type PdfReport = { blob: Blob; name: string; meta: string; preview?: string };

function assertPdfSize(input: ArrayBuffer) {
  if (input.byteLength < 8 || input.byteLength > LIMIT_BYTES) throw new Error("PDF input must be between 8 bytes and 50 MB.");
}
async function loadPdf(input: ArrayBuffer) {
  assertPdfSize(input);
  try { return await PDFDocument.load(input.slice(0), { updateMetadata: false }); }
  catch { throw new Error("The PDF is malformed, password-protected or unsupported."); }
}
function lookup(doc: PDFDocument, value: any): any {
  try { return value instanceof PDFRef ? doc.context.lookup(value) : value; } catch { return null; }
}
function textValue(value: any): string {
  if (!value) return "";
  try { return value instanceof PDFString ? value.decodeText() : value.asString?.() ?? value.toString?.() ?? ""; }
  catch { return ""; }
}
function safeCsvReport(name: string, rows: unknown[][], meta: string, type = "text/csv;charset=utf-8"): PdfReport {
  const body = reportCsv(rows);
  return { blob: new Blob([body], { type }), name, meta, preview: body.slice(0, 20_000) };
}
function blobBytes(bytes: Uint8Array) {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return new Blob([copy.buffer], { type: "application/pdf" });
}

export async function inspectPdfLinks(input: ArrayBuffer, fileName: string): Promise<PdfReport> {
  const doc = await loadPdf(input), pageRefs = new Map(doc.getPages().map((page, index) => [page.ref.toString(), index + 1]));
  const rows: unknown[][] = [["page", "annotation", "kind", "destination", "status", "details"]];
  let examined = 0;
  for (let p = 0; p < doc.getPageCount(); p++) {
    const annots = lookup(doc, doc.getPage(p).node.get(N("Annots")));
    if (!(annots instanceof PDFArray)) continue;
    for (let i = 0; i < annots.size(); i++) {
      if (++examined > 50_000) throw new Error("Link inspection is limited to 50,000 annotations.");
      const annot = lookup(doc, annots.get(i));
      if (!(annot instanceof PDFDict) || annot.get(N("Subtype"))?.toString() !== "/Link") continue;
      const action = lookup(doc, annot.get(N("A")));
      const actionType = action instanceof PDFDict ? lookup(doc, action.get(N("S")))?.toString() : "";
      const uri = action instanceof PDFDict && actionType === "/URI" ? textValue(lookup(doc, action.get(N("URI")))) : "";
      const dest = lookup(doc, annot.get(N("Dest"))) ?? (action instanceof PDFDict && actionType === "/GoTo" ? lookup(doc, action.get(N("D"))) : null);
      if (uri) {
        let status = "valid syntax (not fetched)";
        try {
          const parsed = new URL(uri);
          if (!new Set(["http:", "https:", "mailto:"]).has(parsed.protocol)) status = "unsupported scheme";
        } catch { status = "malformed URL"; }
        rows.push([p + 1, i + 1, "external URI", uri.slice(0, 2000), status, "External availability was not checked"]);
      } else if (dest) {
        if (Array.isArray(dest) || dest instanceof PDFArray) {
          const first = dest instanceof PDFArray ? dest.get(0) : dest[0];
          const target = pageRefs.get(first?.toString?.() ?? "");
          rows.push([p + 1, i + 1, "internal destination", target ? `page ${target}` : "unresolved", target ? "valid" : "invalid page reference", ""]);
        } else if (typeof dest === "string" || dest instanceof PDFString || dest?.toString?.().startsWith("/") || dest instanceof PDFName) {
          rows.push([p + 1, i + 1, "named destination", textValue(dest) || dest.toString(), "not resolved", "Named destinations are not expanded by this check"]);
        } else rows.push([p + 1, i + 1, "internal destination", "", "malformed destination", ""]);
      } else if (actionType === "/GoToR") rows.push([p + 1, i + 1, "remote destination", "", "not inspected", "Remote document destinations are not opened"]);
      else rows.push([p + 1, i + 1, "link annotation", "", "missing action or destination", ""]);
    }
  }
  return safeCsvReport(`${fileName.replace(/\.pdf$/i, "")}-link-report.csv`, rows, `${rows.length - 1} link annotation(s) inspected; no external URL was fetched`);
}

export async function inspectPdfAccessibility(input: ArrayBuffer, fileName: string): Promise<PdfReport> {
  const doc = await loadPdf(input), catalog = doc.catalog;
  const lang = textValue(lookup(doc, catalog.get(N("Lang"))));
  const markInfo = lookup(doc, catalog.get(N("MarkInfo")));
  const marked = markInfo instanceof PDFDict ? lookup(doc, markInfo.get(N("Marked")))?.toString() === "true" : false;
  const structure = lookup(doc, catalog.get(N("StructTreeRoot")));
  let structNodes = 0, altCount = 0, capped = false;
  const seen = new Set<string>();
  const visit = (node: any, depth: number) => {
    if (!node || depth > 64 || structNodes >= 100_000) { if (depth > 64 || structNodes >= 100_000) capped = true; return; }
    const key = node instanceof PDFRef ? node.toString() : "";
    if (key && seen.has(key)) return;
    if (key) seen.add(key);
    node = lookup(doc, node); if (!node) return;
    if (node instanceof PDFDict) {
      structNodes++;
      if (node.has(N("Alt")) && textValue(lookup(doc, node.get(N("Alt")))).trim()) altCount++;
      const kids = lookup(doc, node.get(N("K")));
      if (kids instanceof PDFArray) for (let i = 0; i < kids.size(); i++) visit(kids.get(i), depth + 1);
      else if (kids instanceof PDFDict || kids instanceof PDFRef) visit(kids, depth + 1);
    } else if (node instanceof PDFArray) for (let i = 0; i < node.size(); i++) visit(node.get(i), depth + 1);
  };
  visit(structure, 0);
  const title = doc.getTitle() ?? "";
  const rows: unknown[][] = [["check", "result", "details"],
    ["document title", title ? "present" : "missing", title], ["document language", lang ? "present" : "missing", lang],
    ["marked content indicator", marked ? "present" : "missing", "MarkInfo/Marked"], ["structure tree", structure ? "present" : "missing", `${structNodes} bounded structure nodes inspected${capped ? " (scan limit reached)" : ""}`],
    ["structure alt text", altCount ? "present" : "none detected", `${altCount} structure entries contain Alt text`], ["page count", doc.getPageCount(), ""],
    ["scope", "limited indicator scan", "Not PDF/UA certification; not all accessibility requirements can be verified automatically"]];
  return safeCsvReport(`${fileName.replace(/\.pdf$/i, "")}-accessibility-inspection.csv`, rows, "Detectable indicators only; this is not a PDF/UA conformance test or certification");
}

export async function inspectPdfOcg(input: ArrayBuffer, fileName: string): Promise<PdfReport> {
  const doc = await loadPdf(input), properties = lookup(doc, doc.catalog.get(N("OCProperties")));
  const rows: unknown[][] = [["group", "name", "intent", "defaultVisibility", "usage"],];
  if (properties instanceof PDFDict) {
    const groups = lookup(doc, properties.get(N("OCGs"))), defaults = lookup(doc, properties.get(N("D")));
    const visible = new Set<string>(), hidden = new Set<string>();
    if (defaults instanceof PDFDict) {
      const on = lookup(doc, defaults.get(N("ON"))), off = lookup(doc, defaults.get(N("OFF")));
      if (on instanceof PDFArray) for (let i = 0; i < on.size(); i++) visible.add(on.get(i).toString());
      if (off instanceof PDFArray) for (let i = 0; i < off.size(); i++) hidden.add(off.get(i).toString());
    }
    if (groups instanceof PDFArray) for (let i = 0; i < groups.size() && i < 20_000; i++) {
      const group = lookup(doc, groups.get(i)); if (!(group instanceof PDFDict)) continue;
      rows.push([i + 1, textValue(lookup(doc, group.get(N("Name")))), lookup(doc, group.get(N("Intent")))?.toString() ?? "", hidden.has(groups.get(i).toString()) ? "off" : visible.has(groups.get(i).toString()) ? "on" : "default", group.has(N("Usage")) ? "present" : "not declared"]);
    }
  }
  return safeCsvReport(`${fileName.replace(/\.pdf$/i, "")}-optional-content-groups.csv`, rows, `${rows.length - 1} optional content group(s); no layer content was changed`);
}

export function parsePdfPageRange(spec: string, pageCount: number): number[] {
  if (!Number.isInteger(pageCount) || pageCount < 1) throw new Error("PDF has no pages.");
  const pages: number[] = [];
  for (const part of spec.split(",")) {
    const token = part.trim(); if (!token) continue;
    const match = token.match(/^(\d+)(?:\s*-\s*(\d+))?$/);
    if (!match) throw new Error(`Invalid page range: ${token}`);
    const start = Number(match[1]), end = Number(match[2] ?? match[1]);
    if (start < 1 || end < start || end > pageCount || end - start > 1000) throw new Error(`Page range ${token} is outside the document or too large.`);
    for (let page = start; page <= end; page++) pages.push(page - 1);
    if (pages.length > 2_000) throw new Error("Selection is limited to 2,000 page instances.");
  }
  if (!pages.length) throw new Error("Enter at least one page or range, such as 1,3-5.");
  return pages;
}

export async function repeatPdfPages(input: ArrayBuffer, fileName: string, range: string, repeats: number, mode: "sequential" | "grouped") {
  if (!Number.isInteger(repeats) || repeats < 2 || repeats > 100) throw new Error("Repeat count must be between 2 and 100.");
  const source = await loadPdf(input), selected = parsePdfPageRange(range, source.getPageCount());
  if (selected.length * repeats > 2_000) throw new Error("Generated document is limited to 2,000 pages.");
  const order = mode === "grouped" ? Array.from({ length: repeats }, () => selected).flat() : selected.flatMap((page) => Array(repeats).fill(page));
  const output = await PDFDocument.create();
  for (let i = 0; i < order.length; i += 100) {
    const copied = await output.copyPages(source, order.slice(i, i + 100)); copied.forEach((page) => output.addPage(page));
  }
  const bytes = await output.save();
  return { blob: blobBytes(bytes), name: `${fileName.replace(/\.pdf$/i, "")}-repeated.pdf`, meta: `${order.length} output pages · ${mode} order: ${order.map((page) => page + 1).join(", ")}` };
}

export async function interleavePdfs(files: Array<{ name: string; input: ArrayBuffer }>, groupSize: number) {
  if (files.length < 2 || files.length > 10) throw new Error("Choose 2 to 10 PDF files.");
  if (!Number.isInteger(groupSize) || groupSize < 1 || groupSize > 50) throw new Error("Group size must be from 1 to 50 pages.");
  const sources = await Promise.all(files.map((file) => loadPdf(file.input))), total = sources.reduce((sum, pdf) => sum + pdf.getPageCount(), 0);
  if (total > 2_000) throw new Error("Interleaving is limited to 2,000 output pages.");
  const order: Array<[number, number]> = [], cursor = sources.map(() => 0);
  let active = true;
  while (active) {
    active = false;
    for (let source = 0; source < sources.length; source++) {
      for (let count = 0; count < groupSize && cursor[source] < sources[source].getPageCount(); count++) {
        order.push([source, cursor[source]++]); active = true;
      }
    }
  }
  const output = await PDFDocument.create();
  for (const [source, page] of order) {
    const copied = await output.copyPages(sources[source], [page]); output.addPage(copied[0]);
  }
  const bytes = await output.save();
  return { blob: blobBytes(bytes), name: "interleaved.pdf", meta: `${total} pages · grouped round-robin order across ${files.length} documents` };
}

export async function inspectPdfTextLayer(input: ArrayBuffer, fileName: string): Promise<PdfReport> {
  assertPdfSize(input); ensurePdfWorker();
  const pdf = await pdfjsLib.getDocument({ data: new Uint8Array(input.slice(0)), isEvalSupported: false, enableXfa: false }).promise;
  try {
    if (pdf.numPages > 500) throw new Error("Text layer inspection is limited to 500 pages.");
    const rows: unknown[][] = [["page", "characters", "wordLikeTokens", "hasSelectableText", "assessment"]];
    for (let pageNo = 1; pageNo <= pdf.numPages; pageNo++) {
      const page = await pdf.getPage(pageNo), content = await page.getTextContent({ includeMarkedContent: false });
      let text = "";
      for (const item of content.items) if ("str" in item) text += `${item.str} `;
      const normalized = text.trim(), characters = normalized.length, words = normalized ? normalized.split(/\s+/).filter(Boolean).length : 0;
      rows.push([pageNo, characters, words, characters > 0 ? "yes" : "no", characters > 0 ? "selectable text detected" : "image-only or text-less candidate; not OCR-verified"]);
      page.cleanup();
    }
    return safeCsvReport(`${fileName.replace(/\.pdf$/i, "")}-text-layer.csv`, rows, "Selectable text is counted from PDF.js text content; empty pages may be scanned or genuinely blank and are not OCR results");
  } finally { await pdf.destroy(); }
}

export async function listPdfAcroFields(input: ArrayBuffer) {
  const doc = await loadPdf(input); let form;
  try { form = doc.getForm(); } catch { throw new Error("This PDF form structure is unsupported."); }
  const fields = form.getFields();
  return { doc, form, fields };
}

export async function renamePdfFormField(input: ArrayBuffer, fileName: string, oldName: string, newName: string) {
  if (!newName.trim() || newName.length > 128 || /[\u0000-\u001f]/.test(newName)) throw new Error("Field name must contain 1–128 printable characters.");
  if (oldName.includes(".")) throw new Error("Hierarchical field renames are not supported; choose a top-level field name.");
  if (newName.includes(".")) throw new Error("New field name cannot contain a period because it would create an ambiguous hierarchy.");
  const { doc, form, fields } = await listPdfAcroFields(input), selected = fields.find((field) => field.getName() === oldName);
  if (!selected) throw new Error("Choose a supported AcroForm field to rename.");
  if (fields.some((field) => field !== selected && field.getName() === newName)) throw new Error("A field with that name already exists.");
  const dict = (selected as any).acroField?.dict as PDFDict | undefined;
  if (!dict) throw new Error("This field structure cannot be renamed safely.");
  dict.set(N("T"), PDFString.of(newName));
  const bytes = await doc.save({ updateFieldAppearances: false });
  return { blob: blobBytes(bytes), name: `${fileName.replace(/\.pdf$/i, "")}-renamed-fields.pdf`, meta: `Renamed “${oldName}” to “${newName}”; field value and widget appearances preserved where supported` };
}

export async function removePdfFormField(input: ArrayBuffer, fileName: string, selectedNames: string[]) {
  if (!selectedNames.length || selectedNames.length > 1000) throw new Error("Select 1 to 1,000 fields to remove.");
  const { doc, form, fields } = await listPdfAcroFields(input), byName = new Map(fields.map((field) => [field.getName(), field]));
  const selected = [...new Set(selectedNames)].map((name) => byName.get(name));
  if (selected.some((field) => !field)) throw new Error("One or more selected fields are no longer present.");
  selected.forEach((field) => form.removeField(field!));
  const bytes = await doc.save({ updateFieldAppearances: false });
  return { blob: blobBytes(bytes), name: `${fileName.replace(/\.pdf$/i, "")}-fields-removed.pdf`, meta: `${selected.length} AcroForm field(s) removed using pdf-lib widget cleanup; unrelated page content retained` };
}

export async function inspectPdfRevisions(input: ArrayBuffer, fileName: string): Promise<PdfReport> {
  assertPdfSize(input);
  const latin = Array.from(new Uint8Array(input), (byte) => String.fromCharCode(byte)).join("");
  const eof = latin.match(/%%EOF\s*/g)?.length ?? 0, startxref = latin.match(/startxref\s+\d+/g) ?? [], prev = latin.match(/\/Prev\s+\d+/g) ?? [];
  const rows: unknown[][] = [["indicator", "count", "interpretation"], ["%%EOF markers", eof, "May indicate saved revisions; malformed or embedded streams can affect counts"], ["startxref records", startxref.length, "Not a complete xref parser"], ["/Prev links", prev.length, "Incremental revision predecessor indicators"], ["signature byte-range markers", (latin.match(/\/ByteRange\s*\[/g) ?? []).length, "Presence does not validate a digital signature"], ["scope", "heuristic marker scan", "Not a complete forensic parser or proof of document history"]];
  return safeCsvReport(`${fileName.replace(/\.pdf$/i, "")}-revision-history.csv`, rows, "Raw marker scan only; this is not a complete forensic parser or proof of document history");
}

export async function auditPdfRotation(input: ArrayBuffer, fileName: string): Promise<PdfReport> {
  const doc = await loadPdf(input), rows: unknown[][] = [["page", "rotationDegrees", "orientation", "consistentWithPrevious", "note"]];
  let previous = "";
  for (let index = 0; index < doc.getPageCount(); index++) {
    const page = doc.getPage(index), raw = page.getRotation().angle, angle = ((raw % 360) + 360) % 360;
    const normalized = angle % 180 === 0 ? "portrait-like" : "landscape-like";
    const signature = `${normalized}:${angle}`;
    rows.push([index + 1, angle, normalized, index === 0 ? "baseline" : signature === previous ? "yes" : "no", "Rotation metadata only; visible content may have its own transform"]);
    previous = signature;
  }
  return safeCsvReport(`${fileName.replace(/\.pdf$/i, "")}-rotation-audit.csv`, rows, `${doc.getPageCount()} pages inspected; reports page Rotate entries as interpreted by pdf-lib`);
}

export async function inspectPdfSignatures(input: ArrayBuffer, fileName: string): Promise<PdfReport> {
  const doc = await loadPdf(input);
  const rows: unknown[][] = [["field", "fieldType", "signaturePresent", "byteRange", "contentsBytes", "note"]];
  const acroForm = lookup(doc, doc.catalog.get(N("AcroForm"))), rootFields = acroForm instanceof PDFDict ? lookup(doc, acroForm.get(N("Fields"))) : null;
  let scanned = 0;
  const visit = (entry: any, parentName: string, inheritedType: string, depth: number) => {
    if (depth > 40 || scanned++ > 50_000) return;
    const field = lookup(doc, entry); if (!(field instanceof PDFDict)) return;
    const partial = textValue(lookup(doc, field.get(N("T")))), name = [parentName, partial].filter(Boolean).join("."), type = lookup(doc, field.get(N("FT")))?.toString() ?? inheritedType;
    if (type === "/Sig" && (field.has(N("FT")) || field.has(N("T")))) {
      const value = lookup(doc, field.get(N("V"))), rawRange = value instanceof PDFDict ? lookup(doc, value.get(N("ByteRange"))) : null;
      const byteRange = rawRange instanceof PDFArray ? Array.from({ length: rawRange.size() }, (_, i) => lookup(doc, rawRange.get(i))?.toString() ?? "").join(" ") : "";
      const contents = value instanceof PDFDict ? lookup(doc, value.get(N("Contents"))) : null;
      const contentsBytes = contents?.asBytes?.()?.length ?? 0;
      rows.push([name || "(unnamed signature field)", "signature field", value ? "yes" : "no", byteRange, contentsBytes || "", "Presence and metadata only; cryptographic integrity and certificate trust were not validated"]);
    }
    const kids = lookup(doc, field.get(N("Kids")));
    if (kids instanceof PDFArray) for (let i = 0; i < kids.size(); i++) visit(kids.get(i), name, type, depth + 1);
  };
  if (rootFields instanceof PDFArray) for (let i = 0; i < rootFields.size(); i++) visit(rootFields.get(i), "", "", 0);
  if (rows.length === 1) rows.push(["", "", "no signature fields detected", "", "", "XFA-only or unsupported signature structures may not be listed"]);
  return safeCsvReport(`${fileName.replace(/\.pdf$/i, "")}-signature-inspection.csv`, rows, `${rows.length - 1} row(s); inspection only, not cryptographic validation`);
}
