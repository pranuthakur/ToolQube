/**
 * Client-side DOCX / TXT / RTF helpers.
 *
 * DOCX is a ZIP package; we parse `word/document.xml` with jszip + DOMParser
 * (no new dependencies) into a small block model, then render that model to
 * plain text, sanitized HTML, or a pdf-lib document.
 *
 * TXT → DOCX builds a minimal valid .docx package with jszip.
 * RTF → text is a real tokenizer/parser (groups, control words, \'hh hex,
 * \uN unicode, ignorable destinations) — not a regex strip.
 */

import type JSZip from "jszip";
import { loadJSZip } from "@/lib/lazy-deps";
import type { PDFDocument } from "@/lib/pdf-doc";
import { esc, safeUrl } from "@/lib/markdown";
import { loadSafeOfficeZip, type OfficeReadOptions } from "@/lib/office-zip";
import { loadCheckedOfficeZip } from "@/lib/office-secure";
import { parseSafeXml } from "@/lib/safe-xml";

/* ============================== model ============================== */

export interface DocRun {
  text: string;
  bold?: boolean;
  italic?: boolean;
  link?: string;
}

export interface DocPara {
  runs: DocRun[];
}

export type DocBlock =
  | { type: "heading"; level: number; runs: DocRun[] } // level 1..6
  | { type: "para"; runs: DocRun[] }
  | { type: "list"; ordered: boolean; items: { level: number; para: DocPara }[] }
  | { type: "table"; rows: DocPara[][] };

const paraText = (p: DocPara) => p.runs.map((r) => r.text).join("");
const runsText = (runs: DocRun[]) => runs.map((r) => r.text).join("");

/* ============================== DOCX parse ============================== */

const W = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
const REL = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const MAX_DOCX_XML_BYTES = 15 * 1024 * 1024;

function parseSafeOfficeXml(xml: string, path: string): Document {
  return parseSafeXml(xml, `The DOCX ${path}`);
}

async function readSafeOfficeXml(zip: JSZip, path: string, optional = false): Promise<string | null> {
  const entry = zip.file(path);
  if (!entry) {
    if (optional) return null;
    throw new Error(`This doesn't look like a DOCX — no ${path} found.`);
  }
  const metadata = (entry as unknown as { _data?: { uncompressedSize?: number } })._data;
  if (!Number.isFinite(metadata?.uncompressedSize) || metadata!.uncompressedSize! > MAX_DOCX_XML_BYTES) {
    throw new Error(`The DOCX ${path} exceeds its 15 MB XML-part limit.`);
  }
  let xml: string;
  try {
    xml = await entry.async("string");
  } catch {
    throw new Error(`The DOCX ${path} could not be safely decompressed.`);
  }
  parseSafeOfficeXml(xml, path);
  return xml;
}

const isOn = (el: Element | null): boolean => {
  if (!el) return false;
  const v = el.getAttribute("w:val") ?? el.getAttributeNS(W, "val");
  return !(v === "0" || v === "false" || v === "off" || v === "none");
};

const attr = (el: Element, ns: string | null, name: string): string | null =>
  ns ? el.getAttributeNS(ns, name) : el.getAttribute(name);

const kids = (el: Element, name: string): Element[] =>
  Array.from(el.children).filter((c) => c.localName === name);

const first = (el: Element, name: string): Element | null =>
  el.getElementsByTagNameNS(W, name)[0] ?? null;

/** Collect descendant elements by local name, skipping nested tables. */
function descendants(el: Element, name: string, stopAtTable = false): Element[] {
  const out: Element[] = [];
  const walk = (e: Element) => {
    for (const c of Array.from(e.children)) {
      if (c.localName === name) out.push(c);
      if (stopAtTable && c.localName === "tbl" && c !== el) continue;
      walk(c);
    }
  };
  walk(el);
  return out;
}

/** Parse the runs inside a w:p / w:hyperlink / w:sdtContent, preserving order. */
function parseInline(el: Element, links: Map<string, string>, link?: string): DocRun[] {
  const runs: DocRun[] = [];
  const visit = (e: Element, curLink?: string) => {
    for (const c of Array.from(e.children)) {
      if (c.localName === "r") {
        const run = parseRun(c, curLink);
        if (run.text) runs.push(run);
      } else if (c.localName === "hyperlink") {
        const rid = attr(c, REL, "id");
        const url = rid ? links.get(rid) : undefined;
        visit(c, url ?? curLink);
      } else if (
        c.localName === "sdtContent" || c.localName === "smartTag" ||
        c.localName === "customXml" || c.localName === "fldSimple" ||
        c.localName === "ins" || c.localName === "moveTo"
      ) {
        visit(c, curLink);
      }
      // proofErr, bookmarkStart/End, fldChar, instrText containers, etc. skipped
    }
  };
  visit(el, link);
  return runs;
}

function parseRun(r: Element, link?: string): DocRun {
  const rPr = first(r, "rPr");
  const bold = rPr ? isOn(first(rPr, "b")) : false;
  const italic = rPr ? isOn(first(rPr, "i")) : false;
  const text: string[] = [];
  for (const c of Array.from(r.children)) {
    if (c.localName === "t") text.push(c.textContent ?? "");
    else if (c.localName === "tab") text.push("\t");
    else if (c.localName === "br" || c.localName === "cr") text.push("\n");
    else if (c.localName === "noBreakHyphen") text.push("‑");
    else if (c.localName === "softHyphen") { /* invisible */ }
    // drawing/pict/sym/instrText/delText ignored
  }
  const run: DocRun = { text: text.join("") };
  if (bold) run.bold = true;
  if (italic) run.italic = true;
  if (link) run.link = link;
  return run;
}

/** Heading level from pStyle ("Heading2", "Title") or w:outlineLvl. */
function headingLevel(p: Element): number | null {
  const pPr = first(p, "pPr");
  if (!pPr) return null;
  const pStyle = first(pPr, "pStyle");
  const sv = (pStyle?.getAttribute("w:val") ?? pStyle?.getAttributeNS(W, "val") ?? "").toLowerCase();
  const m = /heading\s*(\d)/.exec(sv) ?? /titre\s*(\d)/.exec(sv);
  if (m) return Math.min(6, Math.max(1, parseInt(m[1], 10)));
  if (sv === "title" || sv === "titre" || sv === "subtitle") return 1;
  const ol = first(pPr, "outlineLvl");
  if (ol) {
    const v = ol.getAttribute("w:val") ?? ol.getAttributeNS(W, "val");
    const n = parseInt(v ?? "", 10);
    if (Number.isFinite(n)) return Math.min(6, n + 1);
  }
  return null;
}

function parseParagraph(p: Element, links: Map<string, string>): { runs: DocRun[]; heading: number | null; numId: string | null; ilvl: number } {
  const pPr = first(p, "pPr");
  let numId: string | null = null;
  let ilvl = 0;
  if (pPr) {
    const numPr = first(pPr, "numPr");
    if (numPr) {
      const n = first(numPr, "numId");
      const il = first(numPr, "ilvl");
      numId = n?.getAttribute("w:val") ?? n?.getAttributeNS(W, "val") ?? null;
      ilvl = parseInt(il?.getAttribute("w:val") ?? il?.getAttributeNS(W, "val") ?? "0", 10) || 0;
    }
  }
  return { runs: parseInline(p, links), heading: headingLevel(p), numId, ilvl };
}

function parseTable(tbl: Element, links: Map<string, string>): DocPara[][] {
  const rows: DocPara[][] = [];
  for (const tr of descendants(tbl, "tr")) {
    // only rows belonging to THIS table (not nested ones)
    let p = tr.parentElement;
    while (p && p.localName !== "tbl") p = p.parentElement;
    if (p !== tbl) continue;
    const cells: DocPara[] = [];
    for (const tc of kids(tr, "tc")) {
      const paras: DocRun[][] = [];
      for (const cp of descendants(tc, "p", true)) {
        // skip paragraphs inside nested tables
        let a = cp.parentElement;
        let nested = false;
        while (a && a !== tc) { if (a.localName === "tbl") { nested = true; break; } a = a.parentElement; }
        if (!nested) paras.push(parseInline(cp, links));
      }
      cells.push({ runs: paras.flatMap((rs, i) => (i ? [{ text: "\n", } as DocRun, ...rs] : rs)) });
    }
    rows.push(cells);
  }
  return rows;
}

/** numId → ordered? from word/numbering.xml (decimal-ish formats are ordered). */
function parseNumbering(xml: string | null): Map<string, boolean> {
  const map = new Map<string, boolean>();
  if (!xml) return map;
  const doc = parseSafeOfficeXml(xml, "word/numbering.xml");
  const absFmt = new Map<string, boolean>();
  for (const abs of descendants(doc.documentElement, "abstractNum")) {
    const aid = abs.getAttribute("w:abstractNumId") ?? abs.getAttributeNS(W, "abstractNumId");
    if (!aid) continue;
    const lvl = descendants(abs, "lvl")[0];
    const fmt = lvl ? first(lvl, "numFmt") : null;
    const fv = (fmt?.getAttribute("w:val") ?? fmt?.getAttributeNS(W, "val") ?? "").toLowerCase();
    absFmt.set(aid, fv !== "bullet" && fv !== "none");
  }
  for (const num of descendants(doc.documentElement, "num")) {
    const nid = num.getAttribute("w:numId") ?? num.getAttributeNS(W, "numId");
    const aidEl = first(num, "abstractNumId");
    const aid = aidEl?.getAttribute("w:val") ?? aidEl?.getAttributeNS(W, "val");
    if (nid && aid) map.set(nid, absFmt.get(aid) ?? false);
  }
  return map;
}

function parseRelationships(xml: string | null): Map<string, string> {
  const map = new Map<string, string>();
  if (!xml) return map;
  const doc = parseSafeOfficeXml(xml, "word/_rels/document.xml.rels");
  for (const rel of Array.from(doc.getElementsByTagName("Relationship"))) {
    const id = rel.getAttribute("Id");
    const target = rel.getAttribute("Target");
    const mode = rel.getAttribute("TargetMode");
    if (id && target && mode === "External") map.set(id, target);
  }
  return map;
}

export async function parseDocx(buf: ArrayBuffer, options?: OfficeReadOptions): Promise<DocBlock[]> {
  let zip: JSZip;
  try {
    const packageInput = options ? await loadCheckedOfficeZip(buf, options) : await loadSafeOfficeZip(buf);
    zip = packageInput.zip;
  } catch (error) {
    if (error instanceof Error) throw error;
    throw new Error("That file isn't a valid DOCX (it's not a readable ZIP package).");
  }
  if (zip.file("word/vbaProject.bin")) throw new Error("Macro-enabled Word documents are not supported. Macros are never executed.");
  const xml = await readSafeOfficeXml(zip, "word/document.xml");
  options?.signal?.throwIfAborted();
  const doc = parseSafeOfficeXml(xml!, "word/document.xml");

  const relsXml = await readSafeOfficeXml(zip, "word/_rels/document.xml.rels", true);
  options?.signal?.throwIfAborted();
  const links = parseRelationships(relsXml);
  const numXml = await readSafeOfficeXml(zip, "word/numbering.xml", true);
  options?.signal?.throwIfAborted();
  const numMap = parseNumbering(numXml);

  const body = doc.getElementsByTagNameNS(W, "body")[0];
  if (!body) throw new Error("The DOCX has no document body.");

  const blocks: DocBlock[] = [];
  let curList: { ordered: boolean; items: { level: number; para: DocPara }[] } | null = null;

  const flushList = () => { if (curList) { blocks.push({ type: "list", ...curList }); curList = null; } };

  const walkBlocks = (container: Element) => {
    for (const c of Array.from(container.children)) {
      if (c.localName === "p") {
        const { runs, heading, numId, ilvl } = parseParagraph(c, links);
        if (heading !== null) { flushList(); blocks.push({ type: "heading", level: heading, runs }); continue; }
        if (numId !== null) {
          const ordered = numMap.get(numId) ?? false;
          if (!curList || curList.ordered !== ordered) { flushList(); curList = { ordered, items: [] }; }
          curList.items.push({ level: ilvl, para: { runs } });
          continue;
        }
        flushList();
        if (runsText(runs).trim() || runs.some((r) => r.text.includes("\n"))) {
          blocks.push({ type: "para", runs });
        }
      } else if (c.localName === "tbl") {
        flushList();
        blocks.push({ type: "table", rows: parseTable(c, links) });
      } else if (c.localName === "sdt") {
        const content = descendants(c, "sdtContent")[0];
        if (content) walkBlocks(content);
      }
      // sectPr and anything else ignored
    }
  };
  walkBlocks(body);
  flushList();
  return blocks;
}

/* ============================== renderers ============================== */

function runHtml(r: DocRun): string {
  let inner = esc(r.text).replace(/\n/g, "<br>");
  if (r.bold) inner = `<strong>${inner}</strong>`;
  if (r.italic) inner = `<em>${inner}</em>`;
  if (r.link) {
    const u = safeUrl(r.link);
    if (u) inner = `<a href="${esc(u)}" target="_blank" rel="noopener noreferrer">${inner}</a>`;
  }
  return inner;
}

const runsHtml = (runs: DocRun[]) => runs.map(runHtml).join("");

/** Sanitized HTML fragment — all text escaped, only whitelisted tags emitted. */
export function docxToHtml(blocks: DocBlock[]): string {
  const out: string[] = [];
  for (const b of blocks) {
    if (b.type === "heading") {
      const lvl = Math.min(6, Math.max(1, b.level));
      out.push(`<h${lvl}>${runsHtml(b.runs)}</h${lvl}>`);
    } else if (b.type === "para") {
      out.push(`<p>${runsHtml(b.runs)}</p>`);
    } else if (b.type === "list") {
      const tag = b.ordered ? "ol" : "ul";
      const items = b.items
        .map((it) => `<li${it.level ? ` style="margin-left:${it.level * 1.4}em"` : ""}>${runsHtml(it.para.runs)}</li>`)
        .join("");
      out.push(`<${tag}>${items}</${tag}>`);
    } else {
      const rows = b.rows
        .map((row) => `<tr>${row.map((cell) => `<td>${runsHtml(cell.runs)}</td>`).join("")}</tr>`)
        .join("");
      out.push(`<table><tbody>${rows}</tbody></table>`);
    }
  }
  return out.join("\n");
}

/** Plain-text extraction. Paragraphs/headings separated by blank lines. */
export function docxToText(blocks: DocBlock[]): string {
  return blocks
    .map((b) => {
      if (b.type === "heading" || b.type === "para") return runsText(b.runs).replace(/\n/g, "\n");
      if (b.type === "list") {
        let n = 0;
        return b.items
          .map((it) => {
            const indent = "  ".repeat(it.level);
            const marker = b.ordered ? `${++n}.` : "•";
            return `${indent}${marker} ${paraText(it.para)}`;
          })
          .join("\n");
      }
      return b.rows
        .map((row) => row.map((cell) => paraText(cell).replace(/\n/g, " ")).join("\t"))
        .join("\n");
    })
    .join("\n\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/* ============================== DOCX → PDF ============================== */

// pdf-lib's built-in fonts use WinAnsi — chars outside this set can't encode.
const WINANSI_OK = /[\x20-\x7E\xA0-\xFF‐-‧‘‚„‰‹›€™Ÿﬁﬂ]/;
const cleanWinAnsi = (s: string) =>
  [...s].map((c) => (WINANSI_OK.test(c) ? c : "?")).join("");

interface PdfFonts {
  reg: Awaited<ReturnType<PDFDocument["embedFont"]>>;
  bold: Awaited<ReturnType<PDFDocument["embedFont"]>>;
  ital: Awaited<ReturnType<PDFDocument["embedFont"]>>;
  bi: Awaited<ReturnType<PDFDocument["embedFont"]>>;
}

type Piece = { text: string; bold: boolean; italic: boolean };

/** Flatten runs into wrappable word pieces (formatting preserved per word). */
function piecesOf(runs: DocRun[]): Piece[] {
  const pieces: Piece[] = [];
  for (const r of runs) {
    // split keeping whitespace attached to preceding word where possible
    const parts = r.text.split(/(\s+)/).filter((p) => p.length);
    for (const p of parts) {
      if (/^\s+$/.test(p)) {
        const last = pieces[pieces.length - 1];
        if (last) last.text += p; // trailing space rides with previous word
        else pieces.push({ text: p, bold: !!r.bold, italic: !!r.italic });
      } else {
        pieces.push({ text: p, bold: !!r.bold, italic: !!r.italic });
      }
    }
  }
  return pieces;
}

const fontFor = (f: PdfFonts, bold: boolean, italic: boolean) =>
  bold && italic ? f.bi : bold ? f.bold : italic ? f.ital : f.reg;

/** Greedy word-wrap pieces into lines that fit maxWidth. Returns text lines with per-piece fmt. */
function layoutLines(
  pieces: Piece[],
  f: PdfFonts,
  size: number,
  maxWidth: number
): { pieces: Piece[]; width: number }[] {
  const lines: { pieces: Piece[]; width: number }[] = [];
  let cur: Piece[] = [];
  let curW = 0;

  const pushLine = () => { if (cur.length) lines.push({ pieces: cur, width: curW }); cur = []; curW = 0; };

  for (const pc of pieces) {
    // explicit newlines inside a piece → forced break
    const segs = pc.text.split("\n");
    for (let si = 0; si < segs.length; si++) {
      const seg = segs[si];
      if (si > 0) pushLine();
      if (!seg) continue;
      const piece = { ...pc, text: seg };
      const w = fontFor(f, pc.bold, pc.italic).widthOfTextAtSize(cleanWinAnsi(seg), size);
      const pieceW = w;
      if (curW > 0 && curW + pieceW > maxWidth && !/^\s/.test(seg)) {
        pushLine();
        cur.push(piece); curW = pieceW;
      } else {
        cur.push(piece); curW += pieceW;
      }
    }
  }
  pushLine();
  return lines;
}

function drawLine(
  page: import("pdf-lib").PDFPage,
  pieces: Piece[],
  f: PdfFonts,
  x: number,
  y: number,
  size: number,
  color: import("pdf-lib").RGB
) {
  let cx = x;
  for (const p of pieces) {
    const font = fontFor(f, p.bold, p.italic);
    page.drawText(cleanWinAnsi(p.text), { x: cx, y, size, font, color });
    cx += font.widthOfTextAtSize(cleanWinAnsi(p.text), size);
  }
}

export async function docxToPdf(buf: ArrayBuffer, onProgress?: (pct: number) => void): Promise<Uint8Array> {
  const blocks = await parseDocx(buf);
  onProgress?.(20);

  const { PDFDocument, StandardFonts, rgb } = await import("@/lib/pdf-doc");
  const doc = await PDFDocument.create();
  const textColor = rgb(0.12, 0.1, 0.09);
  const f: PdfFonts = {
    reg: await doc.embedFont(StandardFonts.Helvetica),
    bold: await doc.embedFont(StandardFonts.HelveticaBold),
    ital: await doc.embedFont(StandardFonts.HelveticaOblique),
    bi: await doc.embedFont(StandardFonts.HelveticaBoldOblique),
  };

  const PW = 595.28, PH = 841.89; // A4
  const M = 56;
  const maxW = PW - M * 2;
  let page = doc.addPage([PW, PH]);
  let y = PH - M;

  const newPage = () => { page = doc.addPage([PW, PH]); y = PH - M; };
  const ensure = (need: number) => { if (y - need < M) newPage(); };

  const blockCount = Math.max(1, blocks.length);
  let done = 0;

  const drawParagraph = (pieces: Piece[], size: number, indent: number, gapAfter: number) => {
    const lines = layoutLines(pieces, f, size, maxW - indent);
    for (const ln of lines) {
      ensure(size * 1.4);
      drawLine(page, ln.pieces, f, M + indent, y, size, textColor);
      y -= size * 1.35;
    }
    y -= gapAfter;
  };

  for (const b of blocks) {
    done++;
    if (b.type === "heading") {
      const size = b.level <= 1 ? 20 : b.level === 2 ? 16 : b.level === 3 ? 13 : 12;
      ensure(size * 2);
      y -= size * 0.35;
      drawParagraph(b.runs.map((r) => ({ text: r.text, bold: true, italic: !!r.italic })), size, 0, 6);
    } else if (b.type === "para") {
      drawParagraph(piecesOf(b.runs), 11, 0, 7);
    } else if (b.type === "list") {
      let n = 0;
      for (const it of b.items) {
        const marker = b.ordered ? `${++n}.` : "•";
        const indent = it.level * 14;
        const pieces: Piece[] = [
          { text: marker + " ", bold: false, italic: false },
          ...piecesOf(it.para.runs),
        ];
        drawParagraph(pieces, 11, indent, 3);
      }
      y -= 4;
    } else {
      // Tables: flatten each row to "cell | cell | cell" text (limitation).
      for (const row of b.rows) {
        const text = row.map((c) => paraText(c).replace(/\n/g, " ")).join("  |  ");
        drawParagraph([{ text, bold: false, italic: false }], 9.5, 0, 3);
      }
      y -= 4;
    }
    onProgress?.(20 + Math.round((done / blockCount) * 75));
  }

  onProgress?.(100);
  return doc.save();
}

/* ============================== TXT → DOCX ============================== */

const xmlEsc = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

function lineToXml(line: string, title = false): string {
  if (!line) return "<w:p/>";
  const rpr = title
    ? `<w:rPr><w:b/><w:sz w:val="32"/><w:szCs w:val="32"/></w:rPr>`
    : "";
  // tabs → <w:tab/>, keep other whitespace via xml:space="preserve"
  const parts = xmlEsc(line).split("\t");
  const inner = parts
    .map((p, i) => (i ? "<w:tab/>" : "") + (p ? `<w:t xml:space="preserve">${p}</w:t>` : ""))
    .join("");
  return `<w:p><w:r>${rpr}${inner}</w:r></w:p>`;
}

async function docxZip(documentXml: string, title?: string): Promise<Uint8Array> {
  const t = title?.trim();
  const coreXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><dc:title>${xmlEsc(t ?? "")}</dc:title><dcterms:created xsi:type="dcterms:W3CDTF">${new Date().toISOString()}</dcterms:created></cp:coreProperties>`;

  const JSZipCtor = (await loadJSZip()).default;
  const zip = new JSZipCtor();
  zip.file("[Content_Types].xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/></Types>`);
  zip.file("_rels/.rels", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/></Relationships>`);
  zip.file("word/document.xml", documentXml);
  zip.file("docProps/core.xml", coreXml);
  return zip.generateAsync({ type: "uint8array", compression: "DEFLATE" });
}

const DOC_SECT = `<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440" w:header="708" w:footer="708" w:gutter="0"/></w:sectPr>`;

export async function txtToDocx(text: string, title?: string): Promise<Uint8Array> {
  const lines = text.replace(/\r\n?/g, "\n").split("\n");
  const paras: string[] = [];
  const t = title?.trim();
  if (t) paras.push(lineToXml(t, true));
  for (const l of lines) paras.push(lineToXml(l));

  const documentXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="${W}"><w:body>${paras.join("")}${DOC_SECT}</w:body></w:document>`;

  return docxZip(documentXml, t || title);
}

/**
 * Build a DOCX from paragraphs of styled runs (bold/italic preserved).
 * Used by PDF→Word where pdf.js font names hint at emphasis.
 */
export async function docxFromRuns(paras: DocRun[][], title?: string): Promise<Uint8Array> {
  const runXml = (r: DocRun) => {
    const rpr = [r.bold && "<w:b/>", r.italic && "<w:i/>"].filter(Boolean).join("");
    const props = rpr ? `<w:rPr>${rpr}</w:rPr>` : "";
    return `<w:r>${props}<w:t xml:space="preserve">${xmlEsc(r.text)}</w:t></w:r>`;
  };
  const body = paras
    .map((runs) => `<w:p>${runs.map(runXml).join("")}</w:p>`)
    .join("");
  const documentXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="${W}"><w:body>${body}${DOC_SECT}</w:body></w:document>`;
  return docxZip(documentXml, title);
}

function htmlText(el: Element): string {
  return (el.textContent ?? "").replace(/\u00a0/g, " ").replace(/\s+/g, " ").trim();
}

function htmlRuns(el: Node, bold = false, italic = false): DocRun[] {
  if (el.nodeType === Node.TEXT_NODE) return el.textContent ? [{ text: el.textContent, bold: bold || undefined, italic: italic || undefined }] : [];
  if (!(el instanceof Element)) return [];
  const tag = el.localName.toLowerCase();
  if (["script", "style", "iframe", "object", "embed", "svg", "img"].includes(tag)) return [];
  const nextBold = bold || tag === "strong" || tag === "b";
  const nextItalic = italic || tag === "em" || tag === "i";
  const runs = Array.from(el.childNodes).flatMap((child) => htmlRuns(child, nextBold, nextItalic));
  if (tag === "a") {
    const href = safeUrl(el.getAttribute("href") ?? "");
    if (href) runs.push({ text: ` (${href})`, italic: true });
  }
  return runs;
}

function htmlParagraphXml(el: Element, style?: string): string {
  const runs = htmlRuns(el).filter((r) => r.text);
  const pPr = style ? `<w:pPr><w:pStyle w:val="${style}"/></w:pPr>` : "";
  const body = runs.map((r) => {
    const props = [r.bold && "<w:b/>", r.italic && "<w:i/>"].filter(Boolean).join("");
    return `<w:r>${props ? `<w:rPr>${props}</w:rPr>` : ""}<w:t xml:space="preserve">${xmlEsc(r.text)}</w:t></w:r>`;
  }).join("");
  return `<w:p>${pPr}${body || "<w:r><w:t></w:t></w:r>"}</w:p>`;
}

function htmlBlocksXml(root: Element): string {
  const out: string[] = [];
  const walk = (el: Element) => {
    const tag = el.localName.toLowerCase();
    if (["script", "style", "iframe", "object", "embed", "svg", "img", "head"].includes(tag)) return;
    if (/^h[1-6]$/.test(tag)) { out.push(htmlParagraphXml(el, `Heading${tag.slice(1)}`)); return; }
    if (["p", "div", "blockquote", "pre"].includes(tag)) { out.push(htmlParagraphXml(el)); return; }
    if (tag === "ul" || tag === "ol") {
      for (const li of Array.from(el.children).filter((c) => c.localName.toLowerCase() === "li")) {
        const runs = htmlRuns(li);
        const marker = tag === "ol" ? `${out.filter((x) => x.includes("ListNumber")).length + 1}. ` : "• ";
        out.push(`<w:p><w:pPr><w:pStyle w:val="${tag === "ol" ? "ListNumber" : "ListBullet"}"/></w:pPr><w:r><w:t xml:space="preserve">${xmlEsc(marker)}</w:t></w:r>${runs.map((r) => `<w:r>${r.bold ? "<w:rPr><w:b/></w:rPr>" : ""}<w:t xml:space="preserve">${xmlEsc(r.text)}</w:t></w:r>`).join("")}</w:p>`);
      }
      return;
    }
    if (tag === "table") {
      const rows = Array.from(el.querySelectorAll("tr")).map((tr) => `<w:tr>${Array.from(tr.children).filter((c) => ["td", "th"].includes(c.localName.toLowerCase())).map((cell) => `<w:tc><w:tcPr><w:tcW w:w="0" w:type="auto"/></w:tcPr>${htmlParagraphXml(cell)}</w:tc>`).join("")}</w:tr>`).join("");
      if (rows) out.push(`<w:tbl><w:tblPr><w:tblBorders><w:top w:val="single" w:sz="4"/><w:left w:val="single" w:sz="4"/><w:bottom w:val="single" w:sz="4"/><w:right w:val="single" w:sz="4"/><w:insideH w:val="single" w:sz="4"/><w:insideV w:val="single" w:sz="4"/></w:tblBorders></w:tblPr>${rows}</w:tbl>`);
      return;
    }
    for (const child of Array.from(el.children)) walk(child);
  };
  for (const child of Array.from(root.children)) walk(child);
  return out.join("");
}

/** Convert a sanitized HTML fragment into a genuine, locally generated DOCX. */
export async function htmlToDocx(html: string, title?: string): Promise<Uint8Array> {
  const doc = new DOMParser().parseFromString(`<body>${html}</body>`, "text/html");
  const body = doc.body;
  if (!body) throw new Error("The HTML could not be parsed.");
  return docxZip(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="${W}"><w:body>${htmlBlocksXml(body)}${DOC_SECT}</w:body></w:document>`, title);
}

/* ============================== RTF → text ============================== */

const RTF_SKIP_DESTS = new Set([
  "fonttbl", "colortbl", "stylesheet", "info", "pict", "object",
  "header", "footer", "headerl", "headerr", "headerf",
  "footerl", "footerr", "footerf", "footnote", "annotation",
  "xe", "index", "tc", "listtable", "listoverridetable", "rsidtbl",
  "datastore", "themedata", "colorschememapping", "latentstyles",
  "generator", "xmlnstbl", "filetbl", "revtbl", "mmathPr",
]);

// Single-character control symbols (\~ \_ \{ \} \\ \: \; \| \* \-).
const RTF_SYMBOLS: Record<string, string> = {
  "~": " ", "_": "_", "{": "{", "}": "}", "\\": "\\",
  ":": "", ";": "", "|": "", "*": "", "-": "",
};

// Windows-1252 supplement for \'hh bytes in 0x80–0x9F.
const CP1252: Record<number, string> = {
  0x80: "€", 0x82: "‚", 0x83: "ƒ", 0x84: "„", 0x85: "…", 0x86: "†",
  0x87: "‡", 0x88: "ˆ", 0x89: "‰", 0x8a: "Š", 0x8b: "‹", 0x8c: "Œ",
  0x8e: "Ž", 0x91: "‘", 0x92: "’", 0x93: "“", 0x94: "”", 0x95: "•",
  0x96: "–", 0x97: "—", 0x98: "˜", 0x99: "™", 0x9a: "š", 0x9b: "›",
  0x9c: "œ", 0x9e: "ž", 0x9f: "Ÿ",
};
const cp1252Char = (h: number) =>
  h >= 0xa0 ? String.fromCharCode(h) : (CP1252[h] ?? "");

export function rtfToText(src: string): string {
  const out: string[] = [];
  // stack of ignorable-group flags; index 0 = document root (never ignored)
  const ignorable: boolean[] = [false];
  let ucSkip = 1;   // \ucN — chars to skip after \uN (default 1)
  let pendingUSkip = 0; // remaining raw chars to swallow after a \uN
  let pos = 0;
  const n = src.length;

  const peekWord = (from: number): string => {
    let i = from;
    while (i < n && src[i] === " ") i++;
    if (src[i] !== "\\") return "";
    i++;
    if (src[i] === "*") return "*"; // \* ignorable-destination marker
    let w = "";
    while (i < n && /[a-zA-Z]/.test(src[i])) { w += src[i]; i++; }
    return w.toLowerCase();
  };

  while (pos < n) {
    const ch = src[pos];

    if (pendingUSkip > 0) {
      // swallow the \uN fallback representation (usually \'hh or plain chars);
      // a real control word means the fallback never came — stop skipping
      if (ch === "\\" && src[pos + 1] === "'") { pos += 4; pendingUSkip--; continue; }
      if (ch === "\\" && /[a-zA-Z]/.test(src[pos + 1] ?? "")) { pendingUSkip = 0; continue; }
      pos++;
      pendingUSkip--;
      continue;
    }

    if (ch === "{") {
      const w = peekWord(pos + 1);
      const ign = w === "*" || RTF_SKIP_DESTS.has(w);
      ignorable.push(ignorable[ignorable.length - 1] || ign);
      pos++;
      continue;
    }
    if (ch === "}") {
      if (ignorable.length > 1) ignorable.pop();
      pos++;
      continue;
    }
    if (ch === "\\") {
      const next = src[pos + 1];
      // \'hh hex byte
      if (next === "'") {
        const hex = src.slice(pos + 2, pos + 4);
        const v = parseInt(hex, 16);
        if (!ignorable[ignorable.length - 1] && Number.isFinite(v)) out.push(cp1252Char(v));
        pos += 4;
        continue;
      }
      // control symbol (single non-letter)
      if (next !== undefined && !/[a-zA-Z]/.test(next)) {
        const sym = RTF_SYMBOLS[next] ?? "";
        if (!ignorable[ignorable.length - 1] && sym) out.push(sym);
        pos += 2;
        continue;
      }
      // control word
      let i = pos + 1;
      let word = "";
      while (i < n && /[a-zA-Z]/.test(src[i])) { word += src[i]; i++; }
      word = word.toLowerCase();
      // optional signed numeric argument
      let arg = 0;
      let hasArg = false;
      if (src[i] === "-") { hasArg = true; arg = -1; i++; }
      let digits = "";
      while (i < n && /\d/.test(src[i])) { digits += src[i]; i++; }
      if (digits) { hasArg = true; arg = parseInt((arg < 0 ? "-" : "") + digits, 10); }
      // a single space after the control word is a delimiter, not content
      if (src[i] === " ") i++;
      pos = i;

      if (ignorable[ignorable.length - 1]) {
        if (word === "bin" && hasArg) pos += Math.max(0, arg); // skip binary payload
        continue;
      }

      if (word === "par" || word === "line") out.push("\n");
      else if (word === "tab") out.push("\t");
      else if (word === "u" && hasArg) {
        let cp = arg < 0 ? arg + 65536 : arg;
        // \uN is a UTF-16 code unit; combine surrogate pairs crudely
        out.push(String.fromCharCode(cp));
        pendingUSkip = ucSkip;
      } else if (word === "uc" && hasArg) ucSkip = Math.max(0, arg);
      else if (word === "bin" && hasArg) pos += Math.max(0, arg);
      else if (word === "emdash") out.push("—");
      else if (word === "endash") out.push("–");
      else if (word === "bullet") out.push("•");
      else if (word === "lquote") out.push("‘");
      else if (word === "rquote") out.push("’");
      else if (word === "ldblquote") out.push("“");
      else if (word === "rdblquote") out.push("”");
      // all other control words (fonts, sizes, colors, fields…) ignored
      continue;
    }

    // literal character — raw RTF newlines are just spaces
    if (ch === "\r" || ch === "\n") { pos++; continue; }
    if (!ignorable[ignorable.length - 1]) out.push(ch);
    pos++;
  }

  return out
    .join("")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n[ \t]+/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}
