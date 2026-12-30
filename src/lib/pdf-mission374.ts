import { pdfFieldType } from "./pdf-field-type";
import { PDFArray, PDFBool, PDFDict, PDFDocument, PDFHexString, PDFName, PDFRef } from "pdf-lib";

type Output = { blob: Blob; name: string; meta: string; preview?: string };
const n = (name: string) => PDFName.of(name);
const MAX_PDF = 50 * 1024 * 1024;
const MAX_REPORT = 5 * 1024 * 1024;
async function savePdf(doc: PDFDocument, name: string, meta: string): Promise<Output> {
  const bytes = Uint8Array.from(await doc.save());
  return { blob: new Blob([bytes.buffer as ArrayBuffer], { type: "application/pdf" }), name, meta };
}

function lookup(doc: PDFDocument, value: any): any {
  try { return value instanceof PDFRef ? doc.context.lookup(value) : value; } catch { return null; }
}

async function open(input: ArrayBuffer): Promise<PDFDocument> {
  if (!(input instanceof ArrayBuffer) || input.byteLength < 8 || input.byteLength > MAX_PDF) throw new Error("Choose a PDF between 8 bytes and 50 MB.");
  try { return await PDFDocument.load(input.slice(0), { updateMetadata: false }); }
  catch { throw new Error("The PDF is malformed, encrypted or unsupported."); }
}

function output(name: string, data: unknown, meta: string, format = "json"): Output {
  if (format === "csv") {
    const rows = Array.isArray(data) ? data : Object.values(data as object).find(Array.isArray) as unknown[] | undefined ?? [data];
    const keys = [...new Set(rows.flatMap((r) => Object.keys((r ?? {}) as object)))];
    const quote = (value: unknown) => `"${String(value == null ? "" : typeof value === "object" ? JSON.stringify(value) : value).replaceAll('"', '""')}"`;
    const text = [keys.map(quote).join(","), ...rows.map((row) => keys.map((key) => quote((row as any)?.[key])).join(","))].join("\r\n");
    if (text.length > MAX_REPORT) throw new Error("The report exceeds the 5 MB output limit.");
    return { blob: new Blob([text], { type: "text/csv;charset=utf-8" }), name: name.replace(/\.pdf$/i, "") + "-report.csv", meta, preview: text.slice(0, 20_000) };
  }
  const text = JSON.stringify(data, null, 2);
  if (text.length > MAX_REPORT) throw new Error("The report exceeds the 5 MB output limit.");
  return { blob: new Blob([text], { type: "application/json" }), name: name.replace(/\.pdf$/i, "") + "-report.json", meta, preview: text.slice(0, 20_000) };
}

function asText(value: any): string {
  try { return String(value?.decodeText?.() ?? value?.asString?.() ?? ""); } catch { return ""; }
}

function destArray(doc: PDFDocument, value: any): PDFArray | null {
  let target = lookup(doc, value);
  if (target instanceof PDFDict) target = lookup(doc, target.get(n("D")));
  return target instanceof PDFArray ? target : null;
}

function pageNumber(doc: PDFDocument, target: any): number | null {
  const ref = target instanceof PDFRef ? target : null;
  for (let i = 0; i < doc.getPages().length; i++) if (ref && doc.getPage(i).ref === ref) return i + 1;
  return null;
}

function namedDestinationEntries(doc: PDFDocument): { name: string; page: number | null; mode: string }[] {
  const catalog = doc.catalog;
  const rows: { name: string; page: number | null; mode: string }[] = [];
  const legacy = lookup(doc, catalog.get(n("Dests")));
  if (legacy instanceof PDFDict) {
    for (const key of legacy.keys()) {
      const dest = destArray(doc, legacy.get(key));
      rows.push({ name: key.toString().replace(/^\//, ""), page: dest ? pageNumber(doc, dest.get(0)) : null, mode: dest ? String(lookup(doc, dest.get(1)) ?? "") : "invalid" });
      if (rows.length > 10_000) throw new Error("Named destination tree exceeds the 10,000-entry limit.");
    }
  }
  const namesRoot = lookup(doc, catalog.get(n("Names")));
  const treeRoot = namesRoot instanceof PDFDict ? lookup(doc, namesRoot.get(n("Dests"))) : null;
  const seen = new Set<any>();
  let nodes = 0;
  const walk = (node: any, depth: number) => {
    if (!(node instanceof PDFDict) || depth > 32 || seen.has(node)) return;
    seen.add(node);
    if (++nodes > 10_000) throw new Error("Named destination tree exceeds the 10,000-node limit.");
    const pairs = lookup(doc, node.get(n("Names")));
    if (pairs instanceof PDFArray) {
      for (let i = 0; i + 1 < pairs.size(); i += 2) {
        const key = asText(lookup(doc, pairs.get(i)));
        const dest = destArray(doc, pairs.get(i + 1));
        rows.push({ name: key, page: dest ? pageNumber(doc, dest.get(0)) : null, mode: dest ? String(lookup(doc, dest.get(1)) ?? "") : "invalid" });
        if (rows.length > 10_000) throw new Error("Named destination tree exceeds the 10,000-entry limit.");
      }
    }
    const kids = lookup(doc, node.get(n("Kids")));
    if (kids instanceof PDFArray) for (let i = 0; i < kids.size(); i++) walk(lookup(doc, kids.get(i)), depth + 1);
  };
  walk(treeRoot, 0);
  const unique = new Map<string, { name: string; page: number | null; mode: string }>();
  for (const row of rows) unique.set(row.name, row);
  return [...unique.values()].sort((a, b) => a.name.localeCompare(b.name));
}

function normalizeField(field: any): { type: string; value: unknown; supported: boolean } {
  const type = pdfFieldType(field);
  try {
    if (type === "PDFTextField") return { type, value: field.getText(), supported: true };
    if (type === "PDFCheckBox") return { type, value: field.isChecked(), supported: true };
    if (type === "PDFRadioGroup" || type === "PDFDropdown" || type === "PDFOptionList") return { type, value: field.getSelected(), supported: true };
    if (type === "PDFButton") return { type, value: field.getSelected(), supported: true };
  } catch { return { type, value: null, supported: false }; }
  return { type, value: null, supported: false };
}

async function fingerprint(input: ArrayBuffer, name: string, format: string): Promise<Output> {
  const doc = await open(input);
  if (doc.getPageCount() > 5_000) throw new Error("Fingerprint export is limited to 5,000 pages.");
  const pages: any[] = [];
  let aggregate = 0;
  const encoder = new TextEncoder();
  for (let i = 0; i < doc.getPageCount(); i++) {
    const page = doc.getPage(i);
    const content = lookup(doc, page.node.get(n("Contents")));
    const streams = content instanceof PDFArray ? Array.from({ length: content.size() }, (_, index) => lookup(doc, content.get(index))) : content ? [content] : [];
    const parts: { dictionary: Uint8Array; bytes: Uint8Array }[] = [];
    let pageBytes = 0;
    for (const stream of streams) {
      if (!stream || typeof stream.getContents !== "function") throw new Error(`Page ${i + 1} contains an unsupported content stream.`);
      let bytes: Uint8Array;
      try { bytes = Uint8Array.from(stream.getContents()); } catch { throw new Error(`Page ${i + 1} contains an unreadable content stream.`); }
      const dictionary = encoder.encode(String(stream.dict ?? ""));
      pageBytes += bytes.byteLength + dictionary.byteLength;
      if (pageBytes > 10_000_000) throw new Error(`Page ${i + 1} exceeds the 10 MB fingerprint input limit.`);
      parts.push({ dictionary, bytes });
    }
    aggregate += pageBytes;
    if (aggregate > 50_000_000) throw new Error("Fingerprint data exceeds the 50 MB aggregate input limit.");
    const header = encoder.encode(`ToolQube-PDF-Page-v1\0${page.getWidth()}\0${page.getHeight()}\0${page.getRotation().angle}\0${parts.length}\0`);
    const size = header.byteLength + parts.reduce((sum, part) => sum + 8 + part.dictionary.byteLength + part.bytes.byteLength, 0);
    const data = new Uint8Array(size);
    data.set(header);
    const view = new DataView(data.buffer);
    let offset = header.byteLength;
    for (const part of parts) {
      view.setUint32(offset, part.dictionary.byteLength, false); view.setUint32(offset + 4, part.bytes.byteLength, false); offset += 8;
      data.set(part.dictionary, offset); offset += part.dictionary.byteLength;
      data.set(part.bytes, offset); offset += part.bytes.byteLength;
    }
    const digest = await crypto.subtle.digest("SHA-256", data.buffer);
    const hash = [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
    pages.push({ page: i + 1, widthPoints: page.getWidth(), heightPoints: page.getHeight(), rotationDegrees: page.getRotation().angle, contentStreams: parts.length, sha256: hash });
  }
  return output(name, { algorithm: "SHA-256", pages, fingerprintScope: "Exact encoded bytes of each page /Contents stream, each stream dictionary, and the page width, height and rotation. Referenced fonts/images/forms, annotations, metadata and other document resources are excluded. This is not forensic authenticity or visual-equivalence verification." }, `${pages.length} page fingerprints exported from bounded page content streams (10 MB per page, 50 MB aggregate).`, format);
}

export async function pdf374(input: ArrayBuffer, name: string, action: string, settings: any = {}): Promise<Output> {
  if (action === "fingerprints") return fingerprint(input, name, settings.format);
  const doc = await open(input);
  if (action === "namedDestinations") {
    const entries = namedDestinationEntries(doc).map((row) => ({ ...row, valid: row.page !== null }));
    return output(name, { destinations: entries, count: entries.length }, "Enumerates supported legacy catalog destinations and name-tree entries. It does not execute PDF actions; unresolvable or malformed targets are marked invalid.", settings.format);
  }
  if (action === "listLinks") {
    const links: any[] = [];
    for (let pageIndex = 0; pageIndex < doc.getPages().length; pageIndex++) {
      const page = doc.getPage(pageIndex);
      const annotations = lookup(doc, page.node.get(n("Annots")));
      if (!(annotations instanceof PDFArray)) continue;
      for (let i = 0; i < annotations.size(); i++) {
        const annotation = lookup(doc, annotations.get(i));
        if (!(annotation instanceof PDFDict) || String(lookup(doc, annotation.get(n("Subtype")))) !== "/Link") continue;
        const rect = lookup(doc, annotation.get(n("Rect")));
        const action = lookup(doc, annotation.get(n("A")));
        const actionType = action instanceof PDFDict ? String(lookup(doc, action.get(n("S")))).replace(/^\//, "") : "";
        const uri = action instanceof PDFDict && actionType === "URI" ? asText(lookup(doc, action.get(n("URI")))) : "";
        const dest = destArray(doc, annotation.get(n("Dest")));
        links.push({ page: pageIndex + 1, annotationIndex: i, type: actionType || (dest ? "GoTo" : "unsupported"), uri, destinationPage: dest ? pageNumber(doc, dest.get(0)) : null, rectangle: rect instanceof PDFArray ? Array.from({ length: rect.size() }, (_, j) => lookup(doc, rect.get(j))?.asNumber?.() ?? null) : [] });
        if (links.length > 20_000) throw new Error("Link inspection is limited to 20,000 annotations.");
      }
    }
    return output(name, { links }, "Lists supported /Link annotations. External targets are displayed only and are never opened.", settings.format);
  }
  if (action === "editLink") {
    const pageNumberValue = Number(settings.page), annotationIndex = Number(settings.annotationIndex);
    if (!Number.isInteger(pageNumberValue) || pageNumberValue < 1 || pageNumberValue > doc.getPageCount() || !Number.isInteger(annotationIndex) || annotationIndex < 0) throw new Error("Choose a valid one-based page and annotation index from the link report.");
    const page = doc.getPage(pageNumberValue - 1);
    const annotations = lookup(doc, page.node.get(n("Annots")));
    if (!(annotations instanceof PDFArray) || annotationIndex >= annotations.size()) throw new Error("The selected page has no annotation at that index.");
    const annotation = lookup(doc, annotations.get(annotationIndex));
    if (!(annotation instanceof PDFDict) || String(lookup(doc, annotation.get(n("Subtype")))) !== "/Link") throw new Error("The selected annotation is not a supported link.");
    if (settings.destinationType === "internal") {
      const target = Number(settings.destinationPage);
      if (!Number.isInteger(target) || target < 1 || target > doc.getPageCount()) throw new Error("Choose a valid destination page.");
      annotation.set(n("Dest"), doc.context.obj([doc.getPage(target - 1).ref, n("Fit")]));
      annotation.delete(n("A"));
    } else if (settings.destinationType === "external") {
      let url: URL;
      try { url = new URL(String(settings.url)); } catch { throw new Error("Enter a valid absolute URL."); }
      if (!new Set(["http:", "https:"]).has(url.protocol) || url.username || url.password) throw new Error("Only http and https URLs without embedded credentials are supported.");
      annotation.set(n("A"), doc.context.obj({ S: n("URI"), URI: PDFHexString.fromText(url.toString()) }));
      annotation.delete(n("Dest"));
    } else throw new Error("Choose an internal page or validated external URL destination.");
    return savePdf(doc, name.replace(/\.pdf$/i, "") + "-links-edited.pdf", "Updated one existing supported link annotation and retained its rectangle and unrelated annotations. External URLs were validated but never opened.");
  }
  if (action === "viewerPreferences") {
    const existing = lookup(doc, doc.catalog.get(n("ViewerPreferences")));
    const prefs = existing instanceof PDFDict ? existing : doc.context.obj({});
    const layouts = new Set(["SinglePage", "OneColumn", "TwoColumnLeft", "TwoColumnRight", "TwoPageLeft", "TwoPageRight"]);
    const modes = new Set(["UseNone", "UseOutlines", "UseThumbs", "FullScreen", "UseOC", "UseAttachments"]);
    if (settings.pageLayout && layouts.has(settings.pageLayout)) doc.catalog.set(n("PageLayout"), n(settings.pageLayout));
    else if (settings.pageLayout) throw new Error("Unsupported page layout preference.");
    if (settings.pageMode && modes.has(settings.pageMode)) doc.catalog.set(n("PageMode"), n(settings.pageMode));
    else if (settings.pageMode) throw new Error("Unsupported page mode preference.");
    for (const key of ["HideToolbar", "HideMenubar", "HideWindowUI", "FitWindow", "CenterWindow", "DisplayDocTitle"] as const) {
      if (typeof settings[key] === "boolean") prefs.set(n(key), settings[key] ? PDFBool.True : PDFBool.False);
    }
    doc.catalog.set(n("ViewerPreferences"), prefs);
    return savePdf(doc, name.replace(/\.pdf$/i, "") + "-viewer-preferences.pdf", "Updated supported navigation and window preferences while retaining existing ViewerPreferences, including print settings. Reader support varies.");
  }
  if (action === "compareFields") {
    const second = settings.second;
    if (!(second instanceof ArrayBuffer) || second.byteLength > MAX_PDF) throw new Error("Choose a second PDF under 50 MB.");
    const other = await open(second);
    try {
      const fieldMap = (pdf: PDFDocument) => {
        const result = new Map<string, any>();
        for (const field of pdf.getForm().getFields()) {
          const value = normalizeField(field);
          result.set(field.getName(), { name: field.getName(), ...value });
          if (result.size > 50_000) throw new Error("AcroForm comparison is limited to 50,000 fields per document.");
        }
        return result;
      };
      const a = fieldMap(doc), b = fieldMap(other);
      const names = [...new Set([...a.keys(), ...b.keys()])].sort();
      const fields = names.map((field) => {
        const left = a.get(field), right = b.get(field);
        let status = !left ? "added" : !right ? "missing" : !left.supported || !right.supported ? "unsupported" : JSON.stringify(left.value) === JSON.stringify(right.value) ? "unchanged" : "changed";
        return { name: field, firstValue: left?.value ?? null, secondValue: right?.value ?? null, firstType: left?.type ?? null, secondType: right?.type ?? null, status };
      });
      return output(name, { fields, xfaSupported: false, note: "Supported AcroForm values only; XFA forms are not inspected." }, "Values are compared by fully qualified field name. Uncheckable widget types are marked unsupported; XFA is unsupported.", settings.format);
    } finally { /* PDFDocument has no explicit destroy lifecycle. */ }
  }
  throw new Error("Unsupported PDF operation.");
}
