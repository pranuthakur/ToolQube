import { parseDocx, type DocBlock } from "@/lib/docx";
import { loadCheckedOfficeZip, readOfficeXml } from "@/lib/office-secure";
import type { OfficeReadOptions } from "@/lib/office-zip";
import type { OfficeOutput } from "@/lib/office-expansion";
import type JSZip from "jszip";

const W = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
const P = "http://schemas.openxmlformats.org/presentationml/2006/main";
const A = "http://schemas.openxmlformats.org/drawingml/2006/main";
const R = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const PKG_REL = "http://schemas.openxmlformats.org/package/2006/relationships";
const MAX_REPORT_ROWS = 200_000;

function attr(element: Element | null, name: string) {
  if (!element) return "";
  return Array.from(element.attributes).find((attribute) => attribute.localName === name)?.value ?? "";
}
function csvCell(value: unknown) { return `"${String(value ?? "").replaceAll('"', '""')}"`; }
function csv(rows: unknown[][]) { return rows.map((row) => row.map(csvCell).join(",")).join("\r\n"); }
function words(block: DocBlock) {
  if (block.type === "heading" || block.type === "para") return block.runs.map((run) => run.text).join("");
  if (block.type === "list") return block.items.map((item) => item.para.runs.map((run) => run.text).join("")).join("\n");
  return block.rows.map((row) => row.map((cell) => cell.runs.map((run) => run.text).join("")).join("\t")).join("\n");
}

export async function extractDocxHeadings(input: ArrayBuffer, fileName: string, format: "markdown" | "text" | "json"): Promise<OfficeOutput> {
  const blocks = await parseDocx(input);
  const headings = blocks.filter((block): block is Extract<DocBlock, { type: "heading" }> => block.type === "heading").map((block) => ({ level: block.level, text: words(block).trim() })).filter((heading) => heading.text);
  if (headings.length > MAX_REPORT_ROWS) throw new Error("Heading output is limited to 200,000 entries.");
  const output = format === "json" ? JSON.stringify(headings, null, 2) : format === "markdown" ? headings.map(({ level, text }) => `${"#".repeat(Math.min(6, Math.max(1, level)))} ${text}`).join("\n") : headings.map(({ level, text }) => `${"  ".repeat(level - 1)}${text}`).join("\n");
  const extension = format === "markdown" ? "md" : format === "text" ? "txt" : "json";
  return { blob: new Blob([output], { type: format === "json" ? "application/json" : "text/plain;charset=utf-8" }), name: `${fileName.replace(/\.docx$/i, "")}-headings.${extension}`, meta: `${headings.length} explicit heading(s) in document order · headings are based on supported paragraph styles or outline levels; no layout inference is performed`, preview: output };
}

export async function inspectDocxSections(input: ArrayBuffer, fileName: string): Promise<OfficeOutput> {
  const { zip } = await loadCheckedOfficeZip(input);
  const document = await readOfficeXml(zip, "word/document.xml");
  const sections = Array.from(document!.getElementsByTagNameNS(W, "sectPr")).map((section, index) => {
    const type = section.getElementsByTagNameNS(W, "type")[0] ?? null;
    const size = section.getElementsByTagNameNS(W, "pgSz")[0] ?? null;
    const margins = section.getElementsByTagNameNS(W, "pgMar")[0] ?? null;
    const parent = section.parentElement;
    return {
      section: index + 1,
      location: parent?.localName === "pPr" ? "paragraph section break" : "document final section",
      startType: attr(type, "val") || "nextPage (default)",
      pageWidthTwips: attr(size, "w"), pageHeightTwips: attr(size, "h"), orientation: attr(size, "orient") || "portrait/default",
      marginTopTwips: attr(margins, "top"), marginRightTwips: attr(margins, "right"), marginBottomTwips: attr(margins, "bottom"), marginLeftTwips: attr(margins, "left"),
    };
  });
  const output = csv([["section", "location", "startType", "pageWidthTwips", "pageHeightTwips", "orientation", "marginTopTwips", "marginRightTwips", "marginBottomTwips", "marginLeftTwips"], ...sections.map((section) => Object.values(section))]);
  return { blob: new Blob([output], { type: "text/csv;charset=utf-8" }), name: `${fileName.replace(/\.docx$/i, "")}-sections.csv`, meta: `${sections.length} section definition(s) · one document-final section is present even when no explicit mid-document break exists`, preview: output };
}

function child(parent: Element, name: string) { return Array.from(parent.children).find((element) => element.namespaceURI === W && element.localName === name) ?? null; }
function styleProperties(style: Element) {
  const properties: Record<string, string | boolean> = {};
  const pPr = child(style, "pPr"), rPr = child(style, "rPr");
  const jc = pPr && child(pPr, "jc"), spacing = pPr && child(pPr, "spacing"), indent = pPr && child(pPr, "ind"), outline = pPr && child(pPr, "outlineLvl");
  const fonts = rPr && child(rPr, "rFonts"), size = rPr && child(rPr, "sz"), color = rPr && child(rPr, "color"), underline = rPr && child(rPr, "u"), vertical = rPr && child(rPr, "vertAlign");
  const value = (element: Element | null, name: string) => attr(element, name);
  if (jc) properties.alignment = value(jc, "val");
  if (spacing) { if (value(spacing, "before")) properties.spacingBeforeTwips = value(spacing, "before"); if (value(spacing, "after")) properties.spacingAfterTwips = value(spacing, "after"); if (value(spacing, "line")) properties.lineSpacing = value(spacing, "line"); }
  if (indent) { for (const name of ["left", "right", "firstLine", "hanging"]) if (value(indent, name)) properties[`indent${name[0]!.toUpperCase()}${name.slice(1)}Twips`] = value(indent, name); }
  if (outline) properties.outlineLevel = value(outline, "val");
  if (fonts) for (const name of ["ascii", "hAnsi", "eastAsia", "cs"]) if (value(fonts, name)) properties[`font${name[0]!.toUpperCase()}${name.slice(1)}`] = value(fonts, name);
  if (size) properties.fontHalfPoints = value(size, "val");
  if (color) properties.fontColor = value(color, "val");
  if (underline) properties.underline = value(underline, "val");
  if (vertical) properties.verticalAlignment = value(vertical, "val");
  for (const name of ["b", "i", "caps", "smallCaps", "strike", "dstrike"]) if (rPr && child(rPr, name)) properties[name] = attr(child(rPr, name), "val") !== "0";
  return properties;
}

export async function inspectDocxStyles(input: ArrayBuffer, fileName: string): Promise<OfficeOutput> {
  const { zip } = await loadCheckedOfficeZip(input);
  const styles = await readOfficeXml(zip, "word/styles.xml", true);
  const entries = styles ? Array.from(styles.getElementsByTagNameNS(W, "style")) : [];
  const records = entries.map((style) => ({ id: attr(style, "styleId"), type: attr(style, "type"), name: attr(style.getElementsByTagNameNS(W, "name")[0] ?? null, "val"), basedOn: attr(style.getElementsByTagNameNS(W, "basedOn")[0] ?? null, "val"), next: attr(style.getElementsByTagNameNS(W, "next")[0] ?? null, "val"), isDefault: attr(style, "default") === "1", properties: styleProperties(style) }));
  const output = JSON.stringify(records, null, 2);
  return { blob: new Blob([output], { type: "application/json" }), name: `${fileName.replace(/\.docx$/i, "")}-styles.json`, meta: `${records.length} style definition(s) · only listed paragraph and character properties are surfaced; inherited style properties are not resolved`, preview: output };
}

function pathFromTarget(base: string, target: string) {
  if (!target || /^[a-z][a-z\d+.-]*:/i.test(target) || target.includes("\\") || /[\u0000-\u001f]/.test(target)) throw new Error("Presentation package contains an unsupported relationship target.");
  const parts = (target.startsWith("/") ? [] : base.split("/")).filter(Boolean);
  for (const segment of target.replace(/^\//, "").split("/")) {
    if (!segment || segment === ".") continue;
    if (segment === "..") { if (!parts.length) throw new Error("Presentation relationship escapes the package root."); parts.pop(); }
    else parts.push(segment);
  }
  return parts.join("/");
}

async function relationshipMap(zip: JSZip, path: string, signal?: AbortSignal) {
  const doc = await readOfficeXml(zip, path, true, signal), map = new Map<string, { target: string; type: string; external: boolean }>();
  if (!doc) return map;
  for (const relation of Array.from(doc.getElementsByTagNameNS(PKG_REL, "Relationship"))) {
    const id = relation.getAttribute("Id") ?? "", target = relation.getAttribute("Target") ?? "", type = relation.getAttribute("Type") ?? "", external = (relation.getAttribute("TargetMode") ?? "").toLowerCase() === "external";
    if (id) map.set(id, { target, type, external });
  }
  return map;
}

async function orderedSlides(zip: JSZip, files: Array<[string, JSZip.JSZipObject]>, signal?: AbortSignal) {
  const presentation = await readOfficeXml(zip, "ppt/presentation.xml", true, signal);
  const rels = await relationshipMap(zip, "ppt/_rels/presentation.xml.rels", signal);
  const ordered: string[] = [];
  if (presentation) for (const slide of Array.from(presentation.getElementsByTagNameNS(P, "sldId"))) {
    const id = slide.getAttributeNS(R, "id") ?? attr(slide, "id"), relationship = rels.get(id);
    if (!relationship || relationship.external || !relationship.type.endsWith("/slide")) continue;
    ordered.push(pathFromTarget("ppt", relationship.target));
  }
  if (!ordered.length) ordered.push(...files.map(([path]) => path).filter((path) => /^ppt\/slides\/slide\d+\.xml$/i.test(path)).sort((a, b) => Number(/slide(\d+)/i.exec(a)?.[1]) - Number(/slide(\d+)/i.exec(b)?.[1])));
  if (ordered.length > 10_000) throw new Error("Presentation inspection is limited to 10,000 slides.");
  return ordered;
}

function* slideParagraphs(document: Document, charLimit = Infinity) {
  const paragraphs = document.getElementsByTagNameNS(A, "p");
  for (const paragraph of paragraphs) {
    const parts = paragraph.getElementsByTagNameNS(A, "t");
    let line = "";
    for (const part of parts) {
      line += (part.textContent ?? "").slice(0, charLimit - line.length);
      if (line.length >= charLimit) break;
    }
    if (line) yield line;
  }
}

/** Keep only the package and slide index in memory until a slide is selected. */
export async function readPptxContent(input: ArrayBuffer, options: OfficeReadOptions) {
  const { zip, files } = await loadCheckedOfficeZip(input, options);
  if (!zip.file("ppt/presentation.xml")) throw new Error("The package does not contain a PPTX presentation.");
  if (files.some(([path]) => /(?:^|\/)vbaProject\.bin$/i.test(path))) {
    throw new Error("Macro-enabled presentations are not supported.");
  }
  const slides = await orderedSlides(zip, files, options.signal);
  if (!slides.length) throw new Error("The presentation has no slides.");

  return {
    slideCount: slides.length,
    async readSlide(index: number, signal: AbortSignal) {
      const path = slides[index];
      if (!path) throw new Error("Slide unavailable.");
      const document = await readOfficeXml(zip, path, false, signal);
      const lines: string[] = [];
      const maxChars = 40_000;
      let remaining = maxChars;
      for (const line of slideParagraphs(document!, maxChars + 1)) {
        if (lines.length === 300 || line.length > remaining) {
          if (remaining > 0 && lines.length < 300) lines.push(line.slice(0, remaining));
          return { lines, truncated: true };
        }
        lines.push(line);
        remaining -= line.length;
      }
      return { lines, truncated: false };
    },
  };
}

async function slideNotes(zip: JSZip, slidePath: string) {
  const directory = slidePath.slice(0, slidePath.lastIndexOf("/")), base = slidePath.slice(slidePath.lastIndexOf("/") + 1), relPath = `${directory}/_rels/${base}.rels`;
  const rels = await relationshipMap(zip, relPath);
  const relation = [...rels.values()].find((item) => !item.external && item.type.endsWith("/notesSlide"));
  if (!relation) return null;
  const notesPath = pathFromTarget(directory, relation.target), notes = await readOfficeXml(zip, notesPath, true);
  if (!notes) return null;
  const lines: string[] = [];
  for (const shape of Array.from(notes.getElementsByTagNameNS(P, "sp"))) {
    const placeholder = shape.getElementsByTagNameNS(P, "ph")[0] ?? null, kind = attr(placeholder, "type");
    if (["sldNum", "dt", "hdr", "ftr"].includes(kind)) continue;
    const text = Array.from(shape.getElementsByTagNameNS(A, "p")).map((paragraph) => Array.from(paragraph.getElementsByTagNameNS(A, "t")).map((part) => part.textContent ?? "").join("")).filter(Boolean);
    lines.push(...text);
  }
  return { path: notesPath, text: lines.join("\n") };
}

export async function extractPptxText(input: ArrayBuffer, fileName: string, includeNotes: boolean, format: "text" | "markdown" | "json"): Promise<OfficeOutput> {
  const { zip, files } = await loadCheckedOfficeZip(input), slides = await orderedSlides(zip, files);
  const records: Array<{ slide: number; type: string; text: string }> = [];
  for (const [index, path] of slides.entries()) {
    const document = await readOfficeXml(zip, path);
    const lines = [...slideParagraphs(document!)];
    records.push({ slide: index + 1, type: "slide", text: lines.join("\n") });
    if (includeNotes) {
      const notes = await slideNotes(zip, path);
      if (notes?.text) records.push({ slide: index + 1, type: "speaker notes", text: notes.text });
    }
  }
  if (records.length > MAX_REPORT_ROWS) throw new Error("Presentation text report is limited to 200,000 entries.");
  const output = format === "json" ? JSON.stringify(records, null, 2) : format === "markdown"
    ? records.map((record) => `${record.type === "slide" ? `## Slide ${record.slide}` : `### Slide ${record.slide} speaker notes`}\n\n${record.text}`).join("\n\n")
    : records.map((record) => `${record.type === "slide" ? `Slide ${record.slide}` : `Slide ${record.slide} speaker notes`}\n${record.text}`).join("\n\n");
  const extension = format === "markdown" ? "md" : format === "text" ? "txt" : "json";
  const mime = format === "json" ? "application/json" : "text/plain;charset=utf-8";
  return { blob: new Blob([output], { type: mime }), name: `${fileName.replace(/\.pptx$/i, "")}-slide-text.${extension}`, meta: `${slides.length} slides · ${format.toUpperCase()} · notes ${includeNotes ? "included where linked" : "not requested"} · slide order follows presentation relationships`, preview: output };
}

export async function inspectPptx(input: ArrayBuffer, fileName: string): Promise<OfficeOutput> {
  const { zip, files, expandedBytes } = await loadCheckedOfficeZip(input), slides = await orderedSlides(zip, files);
  const presentation = await readOfficeXml(zip, "ppt/presentation.xml", true), size = presentation?.getElementsByTagNameNS(P, "sldSz")[0] ?? null;
  const core = await readOfficeXml(zip, "docProps/core.xml", true), app = await readOfficeXml(zip, "docProps/app.xml", true);
  const metadata: Record<string, string> = {};
  if (core) for (const tag of ["title", "subject", "creator", "keywords", "description", "lastModifiedBy", "created", "modified"]) {
    const value = core.getElementsByTagNameNS("http://purl.org/dc/elements/1.1/", tag)[0]?.textContent ?? core.getElementsByTagNameNS("http://schemas.openxmlformats.org/package/2006/metadata/core-properties", tag)[0]?.textContent ?? "";
    if (value) metadata[tag] = value;
  }
  if (app) { const appVersion = app.getElementsByTagNameNS("http://schemas.openxmlformats.org/officeDocument/2006/extended-properties", "AppVersion")[0]?.textContent; if (appVersion) metadata.applicationVersion = appVersion; }
  const media = files.filter(([path, entry]) => !entry.dir && /^ppt\/media\//i.test(path)).map(([path, entry]) => ({ path, expandedBytes: (entry as unknown as { _data?: { uncompressedSize?: number } })._data?.uncompressedSize ?? 0 }));
  const noteSlides = files.filter(([path]) => /^ppt\/notesSlides\/notesSlide\d+\.xml$/i.test(path)).map(([path]) => path);
  const report = {
    slideCount: slides.length,
    slideDimensions: size ? { widthEmu: Number(attr(size, "cx")) || 0, heightEmu: Number(attr(size, "cy")) || 0, widthInches: (Number(attr(size, "cx")) / 914400).toFixed(3), heightInches: (Number(attr(size, "cy")) / 914400).toFixed(3) } : null,
    metadata,
    speakerNotes: { notesPartCount: noteSlides.length, available: noteSlides.length > 0, parts: noteSlides.slice(0, 500) },
    mediaCount: media.length,
    media: media.slice(0, 500),
    packageExpandedBytes: expandedBytes,
    note: media.length > 500 ? "Media inventory display is capped at 500 entries." : "Static package inventory only; no embedded content is opened or executed.",
  };
  const output = JSON.stringify(report, null, 2);
  return { blob: new Blob([output], { type: "application/json" }), name: `${fileName.replace(/\.pptx$/i, "")}-presentation-inspection.json`, meta: `${slides.length} slides · ${media.length} media parts · speaker notes ${noteSlides.length ? "available" : "not found"} · metadata is limited to standard package properties`, preview: output };
}
