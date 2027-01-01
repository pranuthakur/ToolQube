"use client";

import { InlineValidationMessage } from "./media-guidance";
import { takeView, takePdf, PdfSummary, usePdfInfo } from "./pdf-guidance";

import { useState } from "react";
import type { PDFDocument } from "pdf-lib";
import { UploadZone } from "@/components/upload-zone";
import { toast } from "@/lib/toast";
import { PDF_ACCEPT, baseName, fmtSize } from "@/lib/utils";
import { Shell } from "./shell";
import { SectionLabel, useProcessor, type PdfFile } from "./shared";

const MAX_PDF_BYTES = 50 * 1024 * 1024;
const MAX_ANALYSIS_PAGES = 200;
const pause = () => new Promise<void>((resolve) => setTimeout(resolve, 0));
const csvCell = (value: unknown) => `"${String(value ?? "").replaceAll('"', '""')}"`;
const toCsv = (rows: unknown[][]) => rows.map((row) => row.map(csvCell).join(",")).join("\r\n");

const reads = new WeakMap<(file: PdfFile) => void, File>();
function readPdfFile(files: File[], accept: (file: PdfFile) => void) {
  const file = files.find((candidate) => candidate.type === "application/pdf" || /\.pdf$/i.test(candidate.name));
  if (!file) { toast("Choose a PDF file."); return; }
  if (file.size > MAX_PDF_BYTES) { toast("PDF input is limited to 50 MB."); return; }
  reads.set(accept, file);
  void file.arrayBuffer().then((buf) => { if (reads.get(accept) === file) accept({ id: 1, name: file.name, size: file.size, buf }); }).catch(() => toast("Could not read that PDF."));
}

function bytesToArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const copy = new ArrayBuffer(bytes.byteLength);
  new Uint8Array(copy).set(bytes);
  return copy;
}

const openPdf = takeView;

function SinglePdfShell({ supplied, limit, file, onFiles, options, action, progress, result, reset, preview, uploadTitle = "Drop a PDF file" }: {
  supplied?: ReturnType<typeof usePdfInfo>; limit?: number; file: PdfFile | null; onFiles: (files: File[]) => void; options?: React.ReactNode;
  preview?: React.ReactNode;
  action: { label: string; busy: boolean; disabled?: boolean; onClick: () => void };
  progress: { pct: number; msg: string } | null; result: { blob: Blob; name: string; meta: string } | null;
  reset: () => void; uploadTitle?: string;
}) {
  const local = usePdfInfo(!supplied && limit ? file?.buf : undefined, limit === 300 ? "strict" : "view");
  const info = supplied ?? local;
  return <Shell
    upload={<UploadZone accept={PDF_ACCEPT} multiple={false} onFiles={onFiles} title={uploadTitle} subtitle="PDF stays on this device · maximum 50 MB" />}
    preview={<>{preview ?? (file && <p className="break-all text-sm">{file.name} · {fmtSize(file.size)}</p>)}{file && limit && <PdfSummary info={info} limit={limit} />}</>}
    options={options}
    action={{ label: action.label, disabled: !file || !!action.disabled || (!!limit && info.total > limit), busy: action.busy, onClick: action.onClick }}
    progress={progress} result={result} onReset={reset}
  />;
}


function rangeForPages(total: number) {
  if (total > MAX_ANALYSIS_PAGES) throw new Error(`This report is limited to ${MAX_ANALYSIS_PAGES} pages.`);
  return Array.from({ length: total }, (_, index) => index + 1);
}

export function PdfPageNumberExtractorTool() {
  const [file, setFile] = useState<PdfFile | null>(null), [format, setFormat] = useState<"csv" | "json">("csv");
  const { progress, result, busy, run, reset, setResult } = useProcessor();
  const process = () => run(async (setP) => {
    if (!file) return;
    const pdf = await openPdf(file.buf);
    try {
      const rows: Array<{ pageIndex: number; pageLabel: string; candidates: string[]; confidence: string; note: string }> = [];
      const pageNumbers = rangeForPages(pdf.numPages);
      for (let i = 0; i < pageNumbers.length; i++) {
        const pageIndex = pageNumbers[i], page = await pdf.getPage(pageIndex), viewport = page.getViewport({ scale: 1 });
        const content = await page.getTextContent();
        const footer: string[] = [], header: string[] = [], body: string[] = [];
        for (const item of content.items) {
          if (!('str' in item) || !item.str.trim()) continue;
          const y = item.transform[5];
          (y <= viewport.height * 0.2 ? footer : y >= viewport.height * 0.8 ? header : body).push(item.str.trim());
        }
        const candidates = new Set<string>();
        const collect = (text: string, strong: boolean) => {
          for (const match of text.matchAll(/\b(?:page\s*)?(\d{1,6})(?:\s*(?:of|\/)\s*\d{1,6})?\b/gi)) {
            const token = match[0].trim();
            if (strong || /\b(?:page|of)\b|\//i.test(token)) candidates.add(token);
          }
        };
        collect(footer.join(" "), true); collect(header.join(" "), true); collect(body.join(" "), false);
        const list = [...candidates].slice(0, 12);
        const hasPagePhrase = list.some((value) => /page\s*\d|\d+\s*(?:of|\/)\s*\d+/i.test(value));
        rows.push({ pageIndex, pageLabel: String(pageIndex), candidates: list, confidence: list.length === 0 ? "missing" : hasPagePhrase ? "likely" : "uncertain", note: list.length === 0 ? "No printed page number detected" : hasPagePhrase ? "Page-number phrase found; verify against the document" : "Number in header/footer may not be a page number" });
        page.cleanup(); setP(Math.round((i + 1) / pageNumbers.length * 90), `Reading page ${pageIndex}/${pdf.numPages}`); await pause();
      }
      const blob = format === "json"
        ? new Blob([JSON.stringify(rows, null, 2)], { type: "application/json" })
        : new Blob([toCsv([["pageIndex", "pageLabel", "candidates", "confidence", "note"], ...rows.map((row) => [row.pageIndex, row.pageLabel, row.candidates.join(" | "), row.confidence, row.note])])], { type: "text/csv" });
      setResult({ blob, name: `${baseName(file.name)}-page-number-candidates.${format}`, meta: `${rows.filter((row) => row.confidence === "likely").length} likely · ${rows.filter((row) => row.confidence === "uncertain").length} uncertain · ${rows.filter((row) => row.confidence === "missing").length} missing` });
      setP(100);
    } finally { await pdf.destroy(); }
  });
  return <SinglePdfShell limit={MAX_ANALYSIS_PAGES} file={file} onFiles={(files) => readPdfFile(files, setFile)} progress={progress} result={result} reset={reset} uploadTitle="Choose a text-based PDF"
    options={<div className="card flex items-center gap-3 p-4"><label className="text-sm">Report format <select aria-label="Report format" className="input ml-2 py-2" value={format} onChange={(event) => setFormat(event.target.value as "csv" | "json")}><option value="csv">CSV</option><option value="json">JSON</option></select></label><p className="text-xs text-[var(--muted)]">Detection is heuristic. Scanned pages need OCR; every candidate should be checked.</p></div>}
    action={{ label: "Extract page-number candidates", busy, onClick: process }} />;
}

function checkSections(text: string, count: number) {
  const lines = text.split(/\r?\n/);
  if (lines.length > 500) return "Use at most 500 section entries.";
  if (!text.trim()) return "Enter a title and page number for at least one section.";
  for (const [index, line] of lines.entries()) {
    if (!line.trim()) continue;
    const split = line.lastIndexOf("|"), page = Number(line.slice(split + 1));
    if (split < 1 || !line.slice(0, split).trim() || !Number.isInteger(page) || page < 1 || page > count)
      return "Check line " + (index + 1) + ". Use Title | page with a page from 1 to " + count + ".";
  }
  return "";
}

type TocEntry = { title: string; page: number };
export function PdfTocGeneratorTool() {
  const [file, setFile] = useState<PdfFile | null>(null), [manual, setManual] = useState(""), [source, setSource] = useState<"bookmarks" | "manual">("bookmarks");
  const { progress, result, busy, run, reset, setResult } = useProcessor();
  const info = usePdfInfo(file?.buf, "strict");
  const problem = source === "manual" && info.total ? checkSections(manual, info.total) : "";
  const process = () => run(async (setP) => {
    if (!file) return;
    const { PDFDocument, StandardFonts, rgb, PDFName } = await import("pdf-lib");
    const sourceDoc = await takePdf(file.buf, true);
    if (sourceDoc.getPageCount() > 500) throw new Error("TOC generation is limited to 500 source pages.");
    let entries: TocEntry[] = [];
    if (source === "manual") {
      const manualLines = manual.split(/\r?\n/);
      if (manualLines.length > 500) throw new Error("The contents page is limited to 500 section entries.");
      entries = manualLines.map((line) => {
        const splitAt = line.lastIndexOf("|");
        if (splitAt < 1) return null;
        const title = line.slice(0, splitAt).trim(), page = Number(line.slice(splitAt + 1).trim());
        return title && Number.isInteger(page) && page >= 1 && page <= sourceDoc.getPageCount() ? { title, page } : null;
      }).filter((entry): entry is TocEntry => !!entry);
    } else {
      const pdf = await openPdf(file.buf);
      try {
        const outline = await pdf.getOutline();
        if (!outline?.length) throw new Error("No PDF bookmarks were found. Choose manual sections instead.");
        const flattened: any[] = [];
        const visit = async (nodes: any[], depth = 0): Promise<void> => {
          for (const node of nodes) {
            if (flattened.length >= 500) return;
            let page = 0;
            try {
              const dest = typeof node.dest === "string" ? await pdf.getDestination(node.dest) : node.dest;
              if (Array.isArray(dest) && dest[0]) page = (await pdf.getPageIndex(dest[0])) + 1;
            } catch { /* unresolved bookmark is shown as page 0 then skipped */ }
            flattened.push({ title: `${"  ".repeat(Math.min(depth, 4))}${String(node.title ?? "")}`, page });
            if (Array.isArray(node.items)) await visit(node.items, depth + 1);
          }
        };
        await visit(outline);
        entries = flattened.filter((entry) => entry.title.trim() && entry.page > 0);
      } finally { await pdf.destroy(); }
    }
    if (!entries.length) throw new Error(source === "manual" ? "Enter sections as Title | page, one per line." : "No bookmarks with resolvable page references were found.");
    const out = await PDFDocument.create(), originalPages = await out.copyPages(sourceDoc, sourceDoc.getPageIndices());
    originalPages.forEach((page) => out.addPage(page));
    const font = await out.embedFont(StandardFonts.Helvetica), fontBold = await out.embedFont(StandardFonts.HelveticaBold);
    const { labelWriter } = await import("@/lib/pdf-label");
    const writer = await labelWriter(out, StandardFonts.Helvetica);
    const pageSize = sourceDoc.getPage(0).getSize();
    const perPage = Math.min(42, Math.floor((pageSize.height - 96) / 16) + 1);
    if (perPage < 1 || pageSize.width < 210) throw Error("Choose a larger page for the contents list.");
    const tocPages = Math.ceil(entries.length / perPage);
    const tocPageObjects = Array.from({ length: tocPages }, (_, index) => out.insertPage(index, [pageSize.width, pageSize.height]));
    for (let pageIndex = 0; pageIndex < tocPages; pageIndex++) {
      const toc = tocPageObjects[pageIndex], start = pageIndex * perPage, batch = entries.slice(start, start + perPage);
      const heading = pageIndex === 0 ? "Table of Contents" : "Table of Contents (continued)";
      const headingSize = Math.min(20, (pageSize.width - 84) / fontBold.widthOfTextAtSize(heading, 1));
      toc.drawText(heading, { x: 42, y: pageSize.height - 52, size: headingSize, font: fontBold, color: rgb(0.12, 0.15, 0.2) });
      for (const [offset, entry] of batch.entries()) {
        const y = pageSize.height - 86 - offset * 16, title = entry.title.trim(), pageText = String(entry.page);
        let line = await writer.layout(title, 10);
        const fit = 10 * (pageSize.width - 112) / line.width;
        if (fit < 7) throw Error("A contents title is too long. Shorten the title for page " + entry.page + ".");
        if (fit < 10) line = await writer.layout(title, fit);
        line.draw(toc, 46, y, rgb(0.12, 0.2, 0.36));
        toc.drawText(pageText, { x: pageSize.width - 54, y, size: 10, font, color: rgb(0.12, 0.2, 0.36) });
        const link = out.context.obj({ Type: "Annot", Subtype: "Link", Rect: [40, y - 2, pageSize.width - 38, y + 12], Border: [0, 0, 0], Dest: [originalPages[entry.page - 1].ref, PDFName.of("Fit")] });
        toc.node.addAnnot(out.context.register(link));
      }
    }
    writer.embed();
    const bytes = await out.save();
    setResult({ blob: new Blob([bytesToArrayBuffer(bytes)], { type: "application/pdf" }), name: `${baseName(file.name)}-with-contents.pdf`, meta: `Inserted ${entries.length} linked entries on ${tocPages} page${tocPages === 1 ? "" : "s"}; original content remains vector` }); setP(100);
  });
  const loadBookmarks = async () => {
    if (!file) return;
    try {
      const pdf = await openPdf(file.buf);
      try {
        const outline = await pdf.getOutline();
        setSource("bookmarks"); setManual(outline?.length ? `${outline.length} top-level bookmark(s) detected; generate to resolve destinations.` : "No bookmarks found.");
      } finally { await pdf.destroy(); }
    } catch { toast("Could not read PDF bookmarks."); }
  };
  return <SinglePdfShell supplied={info} limit={500} file={file} onFiles={(files) => { setResult(null); readPdfFile(files, setFile); }} progress={progress} result={result} reset={reset} uploadTitle="Choose a PDF to add a contents page"
    options={<div className="card space-y-4 p-4"><label className="text-sm">Section source <select aria-label="Section source" className="input ml-2 py-2" value={source} onChange={(e) => setSource(e.target.value as "bookmarks" | "manual")}><option value="bookmarks">Existing bookmarks</option><option value="manual">Manual sections</option></select></label>{source === "manual" ? <label className="block text-sm">Sections: title | page<textarea className="input block w-full" value={manual} rows={5} aria-invalid={!!problem} aria-describedby={problem ? "section-error" : undefined} placeholder="Introduction | 1" onChange={e=>{reset();setManual(e.target.value)}} />{problem && <InlineValidationMessage id="section-error">{problem}</InlineValidationMessage>}</label> : <button type="button" className="btn btn-soft px-4 py-2" disabled={!file} onClick={() => void loadBookmarks()}>Check bookmarks</button>}<p className="text-xs text-[var(--muted)]">The generated contents page is inserted before the original pages; internal links point to original page numbers after insertion.</p></div>}
    action={{ label: "Generate linked contents page", disabled: !!problem, busy, onClick: process }} />;
}

export function PdfContactSheetGeneratorTool() {
  const [file, setFile] = useState<PdfFile | null>(null), [columns, setColumns] = useState(3), [format, setFormat] = useState<"pdf" | "png">("pdf"), [orientation, setOrientation] = useState<"portrait" | "landscape">("landscape"), [spacing, setSpacing] = useState(16);
  const { progress, result, busy, run, reset, setResult } = useProcessor();
  const process = () => run(async (setP) => {
    if (!file) return;
    const pdf = await openPdf(file.buf);
    try {
      const pageNumbers = rangeForPages(pdf.numPages);
      if (pageNumbers.length > 100) throw new Error("Contact sheets are limited to 100 pages.");
      const cols = Math.max(1, Math.min(6, columns)), rows = Math.ceil(pageNumbers.length / cols);
      const cellW = 260, cellH = 330, width = cols * cellW + (cols + 1) * spacing, height = rows * cellH + (rows + 1) * spacing;
      if (width * height > 40_000_000) throw new Error("The contact sheet would exceed the 40 megapixel output limit.");
      const canvas = document.createElement("canvas"); canvas.width = width; canvas.height = height;
      const ctx = canvas.getContext("2d"); if (!ctx) throw new Error("Canvas is unavailable.");
      ctx.fillStyle = "#f4f5f7"; ctx.fillRect(0, 0, width, height); ctx.font = "14px sans-serif"; ctx.fillStyle = "#20242b";
      try {
        for (let i = 0; i < pageNumbers.length; i++) {
          const pageNo = pageNumbers[i], page = await pdf.getPage(pageNo), vp = page.getViewport({ scale: 1 });
          const maxW = cellW - 28, maxH = cellH - 48, scale = Math.min(maxW / vp.width, maxH / vp.height, 1.2);
          const thumb = document.createElement("canvas"); thumb.width = Math.max(1, Math.ceil(vp.width * scale)); thumb.height = Math.max(1, Math.ceil(vp.height * scale));
          try {
            await page.render({ canvasContext: thumb.getContext("2d")!, viewport: page.getViewport({ scale }) }).promise;
            const col = i % cols, row = Math.floor(i / cols), x = spacing + col * (cellW + spacing), y = spacing + row * (cellH + spacing);
            ctx.fillStyle = "#ffffff"; ctx.fillRect(x, y, cellW, cellH); ctx.drawImage(thumb, x + (cellW - thumb.width) / 2, y + 8);
            ctx.fillStyle = "#20242b"; ctx.fillText(`Page ${pageNo}`, x + 12, y + cellH - 12);
          } finally { thumb.width = 0; thumb.height = 0; page.cleanup(); }
          setP(Math.round((i + 1) / pageNumbers.length * 85), `Rendering page ${pageNo}/${pageNumbers.length}`); await pause();
        }
        const image = await new Promise<Blob>((resolve, reject) => canvas.toBlob((blob) => blob ? resolve(blob) : reject(new Error("Could not encode the contact sheet.")), "image/png"));
        if (format === "png") setResult({ blob: image, name: `${baseName(file.name)}-contact-sheet.png`, meta: `${pageNumbers.length} labeled pages · ${cols} columns · ${width}×${height}px` });
        else {
          const { PDFDocument } = await import("pdf-lib");
          const doc = await PDFDocument.create(), embedded = await doc.embedPng(await image.arrayBuffer());
          const pageW = orientation === "landscape" ? 792 : 612, pageH = orientation === "landscape" ? 612 : 792;
          const scaleToPage = Math.min((pageW - 48) / width, (pageH - 48) / height), out = doc.addPage([pageW, pageH]);
          out.drawImage(embedded, { x: (pageW - width * scaleToPage) / 2, y: (pageH - height * scaleToPage) / 2, width: width * scaleToPage, height: height * scaleToPage });
          setResult({ blob: new Blob([bytesToArrayBuffer(await doc.save())], { type: "application/pdf" }), name: `${baseName(file.name)}-contact-sheet.pdf`, meta: `${pageNumbers.length} labeled pages · ${cols} columns · ${orientation} sheet` });
        }
        setP(100);
      } finally { canvas.width = 0; canvas.height = 0; }
    } finally { await pdf.destroy(); }
  });
  return <SinglePdfShell limit={MAX_ANALYSIS_PAGES} file={file} onFiles={(files) => readPdfFile(files, setFile)} progress={progress} result={result} reset={reset} uploadTitle="Choose a PDF for a page contact sheet"
    options={<div className="card flex flex-wrap items-center gap-4 p-4"><label className="text-sm">Columns <input aria-label="Columns" className="input ml-2 w-20" type="number" min="1" max="6" value={columns} onChange={(e) => setColumns(Math.max(1, Math.min(6, Number(e.target.value) || 1)))} /></label><label className="text-sm">Spacing (px) <input aria-label="Spacing" className="input ml-2 w-20" type="number" min="0" max="64" value={spacing} onChange={(e) => setSpacing(Math.max(0, Math.min(64, Number(e.target.value) || 0)))} /></label><label className="text-sm">Output <select aria-label="Output format" className="input ml-2 py-2" value={format} onChange={(e) => setFormat(e.target.value as "pdf" | "png")}><option value="pdf">PDF</option><option value="png">PNG image</option></select></label>{format === "pdf" && <label className="text-sm">Orientation <select aria-label="Orientation" className="input ml-2 py-2" value={orientation} onChange={(e) => setOrientation(e.target.value as "portrait" | "landscape")}><option value="landscape">Landscape</option><option value="portrait">Portrait</option></select></label>}</div>}
    action={{ label: "Create contact sheet", busy, onClick: process }} />;
}

export function PdfPageTextDensityTool() {
  const [file, setFile] = useState<PdfFile | null>(null);
  const { progress, result, busy, run, reset, setResult } = useProcessor();
  const process = () => run(async (setP) => {
    if (!file) return;
    const pdf = await openPdf(file.buf);
    try {
      const pages = rangeForPages(pdf.numPages), rows: unknown[][] = [["page", "characters", "words", "textAvailable", "densityCharactersPer1000Points"]];
      for (let i = 0; i < pages.length; i++) {
        const page = await pdf.getPage(pages[i]), size = page.getViewport({ scale: 1 });
        const { selectableItems, linesOfText } = await import("@/lib/pdf-selectable");
        const content = linesOfText((await selectableItems(page)).runs);
        const chars = [...content].length, words = content.match(/[\p{L}\p{N}][\p{L}\p{M}\p{N}\u200c\u200d]*/gu)?.length ?? 0, area = size.width * size.height;
        rows.push([pages[i], chars, words, chars > 0 ? "yes" : "no", area ? (chars * 1000 / area).toFixed(3) : "0"]);
        page.cleanup(); setP(Math.round((i + 1) / pages.length * 90), `Analyzing page ${pages[i]}/${pages.length}`); await pause();
      }
      setResult({ blob: new Blob([toCsv(rows)], { type: "text/csv" }), name: `${baseName(file.name)}-text-density.csv`, meta: `${pages.length} pages · text density is characters per 1,000 square points` }); setP(100);
    } finally { await pdf.destroy(); }
  });
  return <SinglePdfShell limit={MAX_ANALYSIS_PAGES} file={file} onFiles={(files) => readPdfFile(files, setFile)} progress={progress} result={result} reset={reset}
    options={<p className="card p-4 text-xs text-[var(--muted)]">Reports extracted selectable text. Empty pages may be blank or scanned; this is not OCR or a content-quality score.</p>}
    action={{ label: "Analyze page text density", busy, onClick: process }} />;
}

export function PdfPageColorClassifierTool() {
  const [file, setFile] = useState<PdfFile | null>(null), [colorThreshold, setColorThreshold] = useState(2), [bwCutoff, setBwCutoff] = useState(8);
  const { progress, result, busy, run, reset, setResult } = useProcessor();
  const process = () => run(async (setP) => {
    if (!file) return;
    const pdf = await openPdf(file.buf);
    try {
      const pages = rangeForPages(pdf.numPages), rows: unknown[][] = [["page", "classification", "coloredSamplePercent", "thresholdPercent", "method"]];
      for (let i = 0; i < pages.length; i++) {
        const page = await pdf.getPage(pages[i]), unit = page.getViewport({ scale: 1 }), scale = Math.min(0.22, 1800 / Math.max(unit.width, unit.height)), viewport = page.getViewport({ scale }), canvas = document.createElement("canvas");
        canvas.width = Math.ceil(viewport.width); canvas.height = Math.ceil(viewport.height);
        try {
          await page.render({ canvasContext: canvas.getContext("2d")!, viewport }).promise;
          const ctx = canvas.getContext("2d")!, pixels = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
          let sampled = 0, colored = 0, nearBlackOrWhite = 0;
          for (let p = 0; p < pixels.length; p += 4 * 8) {
            const r = pixels[p], g = pixels[p + 1], b = pixels[p + 2], max = Math.max(r, g, b), min = Math.min(r, g, b), lum = (r + g + b) / 3;
            sampled++; if (max - min > 18) colored++; if (lum <= 18 || lum >= 237) nearBlackOrWhite++;
          }
          const colorPercent = sampled ? colored / sampled * 100 : 0, bwPercent = sampled ? nearBlackOrWhite / sampled * 100 : 0;
          const classification = colorPercent >= colorThreshold ? "color" : bwPercent >= 100 - bwCutoff ? "black-and-white" : "grayscale";
          rows.push([pages[i], classification, colorPercent.toFixed(2), colorThreshold, "Rendered low-resolution sample; approximate pixel classification"]);
        } finally { canvas.width = 0; canvas.height = 0; page.cleanup(); }
        setP(Math.round((i + 1) / pages.length * 90), `Classifying page ${pages[i]}/${pages.length}`); await pause();
      }
      setResult({ blob: new Blob([toCsv(rows)], { type: "text/csv" }), name: `${baseName(file.name)}-page-color-classification.csv`, meta: `${pages.length} pages · approximate rendered-pixel analysis; annotations and transparency may affect results` }); setP(100);
    } finally { await pdf.destroy(); }
  });
  return <SinglePdfShell limit={MAX_ANALYSIS_PAGES} file={file} onFiles={(files) => readPdfFile(files, setFile)} progress={progress} result={result} reset={reset}
    options={<div className="card flex flex-wrap gap-5 p-4"><label className="text-sm">Color threshold % <input className="input ml-2 w-24" aria-label="Color threshold percent" type="number" min="0.1" max="50" step="0.5" value={colorThreshold} onChange={(e) => setColorThreshold(Math.max(0.1, Math.min(50, Number(e.target.value) || 2)))} /></label><label className="text-sm">B/W tolerance % <input className="input ml-2 w-24" aria-label="Black and white tolerance percent" type="number" min="0" max="40" value={bwCutoff} onChange={(e) => setBwCutoff(Math.max(0, Math.min(40, Number(e.target.value) || 0)))} /></label><p className="w-full text-xs text-[var(--muted)]">Color is based on sampled pixel chroma; black-and-white pages contain mostly near-black or near-white pixels. Thresholds are configurable estimates.</p></div>}
    action={{ label: "Classify PDF pages", busy, onClick: process }} />;
}

type ActionFinding = { object: string; kind: string; keys: string };
async function inspectActionObjects(doc: PDFDocument): Promise<ActionFinding[]> {
  const { PDFRef, PDFDict, PDFArray, PDFName } = await import("pdf-lib");
  const findings: ActionFinding[] = [], seenRefs = new Set<string>(), seenObjects = new WeakSet<object>();
  let visitedObjects = 0, truncated = false;
  const actionKeys = new Set(["OpenAction", "AA", "JavaScript", "JS", "Launch", "SubmitForm", "ImportData", "GoToR"]);
  const visit = (value: any, location: string, depth: number) => {
    if (depth > 48 || findings.length > 5000 || !value) return;
    if (++visitedObjects > 100_000) { truncated = true; return; }
    if (value instanceof PDFRef) {
      const key = value.toString(); if (seenRefs.has(key)) return; seenRefs.add(key);
      try { visit(doc.context.lookup(value), key, depth + 1); } catch { /* dangling reference is not executed */ }
      return;
    }
    if (typeof value !== "object") return;
    if (seenObjects.has(value)) return; seenObjects.add(value);
    if (value instanceof PDFDict) {
      const entries = value.entries(), names = entries.map(([key]) => key.toString().replace(/^\//, ""));
      const subtype = value.get(PDFName.of("S"))?.toString().replace(/^\//, "") ?? "";
      const relevant = names.filter((name) => actionKeys.has(name));
      if (subtype === "JavaScript") relevant.push("S:JavaScript");
      if (relevant.some((name) => ["OpenAction", "AA", "JavaScript", "JS", "Launch", "SubmitForm", "ImportData", "GoToR"].some((action) => name.includes(action)))) {
        const kind = subtype === "JavaScript" || names.includes("JS") ? "JavaScript action (not executed)" : relevant.includes("Launch") ? "Launch action" : relevant.includes("SubmitForm") ? "Submit-form action" : relevant.includes("GoToR") ? "Remote-navigation action" : "Action-related dictionary";
        findings.push({ object: location, kind, keys: [...new Set(relevant)].join("; ") });
      }
      for (const [key, child] of entries) visit(child, `${location}/${key.toString()}`, depth + 1);
    } else if (value instanceof PDFArray) {
      const items = value.asArray(); for (let i = 0; i < items.length; i++) visit(items[i], `${location}[${i}]`, depth + 1);
    } else if ("dict" in value && (value as { dict?: unknown }).dict) {
      visit((value as { dict: unknown }).dict, `${location}/stream-dict`, depth + 1);
    }
  };
  visit(doc.catalog, "catalog", 0);
  const pages = doc.getPages();
  for (let i = 0; i < Math.min(pages.length, 500); i++) visit(pages[i].node, `page-${i + 1}`, 0);
  if (pages.length > 500 || truncated || findings.length > 5000) findings.push({ object: "document", kind: "Scan limit reached", keys: `Static scan capped at 500 pages and 100,000 objects; inspected ${Math.min(pages.length, 500)} pages` });
  return findings;
}

export function PdfJavascriptActionInspectorTool() {
  const [file, setFile] = useState<PdfFile | null>(null);
  const { progress, result, busy, run, reset, setResult } = useProcessor();
  const process = () => run(async (setP) => {
    if (!file) return;
    const { PDFDocument } = await import("pdf-lib");
    const doc = await takePdf(file.buf, true);
    const findings = await inspectActionObjects(doc), rows = [["object", "finding", "dictionaryKeys"], ...findings.map((finding) => [finding.object, finding.kind, finding.keys])];
    const csv = toCsv(rows);
    setResult({ blob: new Blob([csv], { type: "text/csv" }), name: `${baseName(file.name)}-pdf-actions.csv`, meta: `${findings.length} action-related dictionaries · static inspection only · no action was executed` });
    setP(100);
  });
  return <SinglePdfShell limit={undefined} file={file} onFiles={(files) => readPdfFile(files, setFile)} progress={progress} result={result} reset={reset}
    options={<p className="card p-4 text-xs text-[var(--muted)]">Static scan of parsed catalog and page dictionaries. It never executes scripts, launches files or follows remote actions; compressed/unsupported structures may not be detected.</p>}
    action={{ label: "Inspect PDF actions", busy, onClick: process }} />;
}

const PAGE_PRESETS: Record<string, [number, number]> = {
  A4: [595.28, 841.89], A3: [841.89, 1190.55], Letter: [612, 792], Legal: [612, 1008],
};

export function PdfDimensionNormalizerTool() {
  const [file, setFile] = useState<PdfFile | null>(null), [preset, setPreset] = useState("A4"), [customWidthMm, setCustomWidthMm] = useState(210), [customHeightMm, setCustomHeightMm] = useState(297), [orientation, setOrientation] = useState("portrait"), [mode, setMode] = useState("fit"), [align, setAlign] = useState("center");
  const { progress, result, busy, run, reset, setResult } = useProcessor();
  const process = () => run(async (setP) => {
    if (!file) return;
    const { PDFDocument, PDFName } = await import("pdf-lib");
    const source = await takePdf(file.buf, true);
    if (source.getPageCount() > 300) throw new Error("Dimension normalization is limited to 300 pages.");
    if (preset === "Custom" && (customWidthMm < 50 || customWidthMm > 2000 || customHeightMm < 50 || customHeightMm > 2000)) throw new Error("Custom dimensions must be between 50 and 2,000 millimeters.");
    const out = await PDFDocument.create(), pages = source.getPages();
    // pdf-lib cannot embed an otherwise valid blank page with no Contents key.
    // Add a zero-byte stream so blank pages remain present in normalized output.
    for (const page of pages) {
      if (!page.node.get(PDFName.of("Contents"))) page.node.set(PDFName.of("Contents"), source.context.register(source.context.stream(new Uint8Array())));
    }
    const embedded = await out.embedPages(pages);
    let [targetW, targetH] = preset === "Custom" ? [customWidthMm * 72 / 25.4, customHeightMm * 72 / 25.4] : PAGE_PRESETS[preset] ?? PAGE_PRESETS.A4;
    if (orientation === "landscape") [targetW, targetH] = [targetH, targetW];
    for (let i = 0; i < pages.length; i++) {
      const { width, height } = pages[i].getSize();
      const scale = mode === "fill" ? Math.max(targetW / width, targetH / height) : Math.min(targetW / width, targetH / height);
      const drawW = width * scale, drawH = height * scale;
      const [ax, ay] = align.split("-");
      const x = ax === "left" ? 0 : ax === "right" ? targetW - drawW : (targetW - drawW) / 2;
      const y = ay === "bottom" ? 0 : ay === "top" ? targetH - drawH : (targetH - drawH) / 2;
      const page = out.addPage([targetW, targetH]); page.drawPage(embedded[i], { x, y, width: drawW, height: drawH });
      setP(Math.round((i + 1) / pages.length * 90), `Normalizing page ${i + 1}/${pages.length}`); await pause();
    }
    const bytes = await out.save();
    setResult({ blob: new Blob([bytesToArrayBuffer(bytes)], { type: "application/pdf" }), name: `${baseName(file.name)}-normalized.pdf`, meta: `${pages.length} pages · ${preset} ${orientation} · ${mode} · vector content embedded` }); setP(100);
  });
  return <SinglePdfShell limit={300} file={file} onFiles={(files) => readPdfFile(files, setFile)} progress={progress} result={result} reset={reset}
    options={<div className="card flex flex-wrap items-center gap-4 p-4"><label className="text-sm">Paper<select aria-label="Paper size" className="input ml-2 py-2" value={preset} onChange={(e) => setPreset(e.target.value)}>{Object.keys(PAGE_PRESETS).map((value) => <option key={value}>{value}</option>)}<option>Custom</option></select></label>{preset === "Custom" && <><label className="text-sm">Width (mm)<input aria-label="Custom width mm" className="input ml-2 w-24" type="number" min="50" max="2000" value={customWidthMm} onChange={(e) => setCustomWidthMm(Number(e.target.value))} /></label><label className="text-sm">Height (mm)<input aria-label="Custom height mm" className="input ml-2 w-24" type="number" min="50" max="2000" value={customHeightMm} onChange={(e) => setCustomHeightMm(Number(e.target.value))} /></label></>}<label className="text-sm">Orientation<select aria-label="Orientation" className="input ml-2 py-2" value={orientation} onChange={(e) => setOrientation(e.target.value)}><option value="portrait">Portrait</option><option value="landscape">Landscape</option></select></label><label className="text-sm">Scaling<select aria-label="Scaling mode" className="input ml-2 py-2" value={mode} onChange={(e) => setMode(e.target.value)}><option value="fit">Fit (show full page)</option><option value="fill">Fill (crop overflow)</option></select></label><label className="text-sm">Alignment<select aria-label="Alignment" className="input ml-2 py-2" value={align} onChange={(e) => setAlign(e.target.value)}><option value="center">Center</option><option value="left-top">Top left</option><option value="center-top">Top center</option><option value="right-top">Top right</option><option value="left-center">Center left</option><option value="right-center">Center right</option><option value="left-bottom">Bottom left</option><option value="center-bottom">Bottom center</option><option value="right-bottom">Bottom right</option></select></label><p className="w-full text-xs text-[var(--muted)]">Fit preserves all content with margins. Fill scales to the page and may crop at the edges. Custom dimensions use millimeters; vector content is preserved where supported.</p></div>}
    action={{ label: "Normalize page dimensions", busy, onClick: process }} />;
}

export function PdfContentBoundsDetectorTool() {
  const [file, setFile] = useState<PdfFile | null>(null), [threshold, setThreshold] = useState(245), [report, setReport] = useState<Array<{ page: number; left: string; bottom: string; right: string; top: string; marginLeft: string; marginBottom: string; marginRight: string; marginTop: string; note: string }>>([]);
  const { progress, result, busy, run, reset, setResult } = useProcessor();
  const process = () => run(async (setP) => {
    if (!file) return;
    const pdf = await openPdf(file.buf);
    try {
      if (pdf.numPages > 80) throw new Error("Content-bound detection is limited to 80 pages.");
      const rows: unknown[][] = [["page", "contentLeftPt", "contentBottomPt", "contentRightPt", "contentTopPt", "leftMarginPt", "bottomMarginPt", "rightMarginPt", "topMarginPt", "method"]];
      const measurements: typeof report = [];
      for (let i = 1; i <= pdf.numPages; i++) {
        const page = await pdf.getPage(i), unit = page.getViewport({ scale: 1 }), scale = Math.min(0.65, 2400 / Math.max(unit.width, unit.height)), viewport = page.getViewport({ scale }), canvas = document.createElement("canvas");
        canvas.width = Math.ceil(viewport.width); canvas.height = Math.ceil(viewport.height);
        try {
          await page.render({ canvasContext: canvas.getContext("2d")!, viewport }).promise;
          const pixels = canvas.getContext("2d")!.getImageData(0, 0, canvas.width, canvas.height).data;
          let minX = canvas.width, minY = canvas.height, maxX = -1, maxY = -1;
          for (let y = 0; y < canvas.height; y += 2) for (let x = 0; x < canvas.width; x += 2) {
            const offset = (y * canvas.width + x) * 4, r = pixels[offset], g = pixels[offset + 1], b = pixels[offset + 2];
            if ((r + g + b) / 3 < threshold || Math.max(r, g, b) - Math.min(r, g, b) > 20) { minX = Math.min(minX, x); minY = Math.min(minY, y); maxX = Math.max(maxX, x); maxY = Math.max(maxY, y); }
          }
          if (maxX < 0) { rows.push([i, "", "", "", "", "", "", "", "", "no visible marks found"]); measurements.push({ page: i, left: "—", bottom: "—", right: "—", top: "—", marginLeft: "—", marginBottom: "—", marginRight: "—", marginTop: "—", note: "No visible marks found" }); }
          else {
            const left = minX / scale, right = (canvas.width - maxX - 1) / scale, top = minY / scale, bottom = (canvas.height - maxY - 1) / scale;
            rows.push([i, left.toFixed(1), bottom.toFixed(1), (unit.width - right).toFixed(1), (unit.height - top).toFixed(1), left.toFixed(1), bottom.toFixed(1), right.toFixed(1), top.toFixed(1), "approximate rendered-pixel bounds"]);
            measurements.push({ page: i, left: left.toFixed(1), bottom: bottom.toFixed(1), right: (unit.width - right).toFixed(1), top: (unit.height - top).toFixed(1), marginLeft: left.toFixed(1), marginBottom: bottom.toFixed(1), marginRight: right.toFixed(1), marginTop: top.toFixed(1), note: "Approximate rendered-pixel bounds" });
          }
        } finally { canvas.width = 0; canvas.height = 0; page.cleanup(); }
        setP(Math.round(i / pdf.numPages * 90), `Measuring page ${i}/${pdf.numPages}`); await pause();
      }
      setReport(measurements);
      setResult({ blob: new Blob([toCsv(rows)], { type: "text/csv" }), name: `${baseName(file.name)}-content-bounds.csv`, meta: `Approximate visible bounds · luminance threshold ${threshold} · raster sampling at up to 0.65×` }); setP(100);
    } finally { await pdf.destroy(); }
  });
  return <SinglePdfShell limit={80} file={file} onFiles={(files) => { setReport([]); readPdfFile(files, setFile); }} preview={file && report.length > 0 ? <div className="card overflow-x-auto p-4"><SectionLabel>Estimated content bounds and page margins (points)</SectionLabel><table className="mt-2 w-full text-left text-xs"><thead><tr>{["Page", "Box L", "Box B", "Box R", "Box T", "Margin L", "Margin B", "Margin R", "Margin T", "Method"].map((label) => <th className="p-2" key={label}>{label}</th>)}</tr></thead><tbody>{report.slice(0, 30).map((row) => <tr key={row.page}><td className="p-2">{row.page}</td><td className="p-2">{row.left}</td><td className="p-2">{row.bottom}</td><td className="p-2">{row.right}</td><td className="p-2">{row.top}</td><td className="p-2">{row.marginLeft}</td><td className="p-2">{row.marginBottom}</td><td className="p-2">{row.marginRight}</td><td className="p-2">{row.marginTop}</td><td className="p-2">{row.note}</td></tr>)}</tbody></table>{report.length > 30 && <p className="mt-2 text-xs text-[var(--muted)]">Showing 30 of {report.length}; download the complete report.</p>}</div> : file && <p className="text-sm">{file.name} · {fmtSize(file.size)}</p>} progress={progress} result={result} reset={reset}
    options={<div className="card p-4"><label className="text-sm">White-page threshold <input aria-label="White-page threshold" className="input ml-2 w-24" type="number" min="180" max="254" value={threshold} onChange={(e) => setThreshold(Math.max(180, Math.min(254, Number(e.target.value) || 245)))} /></label><p className="mt-2 text-xs text-[var(--muted)]">Visible bounds are estimated from rendered pixels. Light marks, full-bleed backgrounds and transparency can affect the box.</p></div>}
    action={{ label: "Detect content bounds", busy, onClick: process }} />;
}

type Matrix = [number, number, number, number, number, number];
function multiplyMatrix(current: Matrix, next: number[]): Matrix {
  const [a, b, c, d, e, f] = current, [na, nb, nc, nd, ne, nf] = next;
  return [a * na + c * nb, b * na + d * nb, a * nc + c * nd, b * nc + d * nd, a * ne + c * nf + e, b * ne + d * nf + f];
}

export function PdfImageResolutionAuditorTool() {
  const [file, setFile] = useState<PdfFile | null>(null);
  const { progress, result, busy, run, reset, setResult } = useProcessor();
  const process = () => run(async (setP) => {
    if (!file) return;
    const pdf = await openPdf(file.buf);
    const { pdfjsLib } = await import("@/lib/pdf-view");
    try {
      if (pdf.numPages > 150) throw new Error("Image resolution auditing is limited to 150 pages.");
      const rows: unknown[][] = [["page", "image", "pixelWidth", "pixelHeight", "placedWidthPt", "placedHeightPt", "estimatedDpiX", "estimatedDpiY", "note"]];
      for (let pageNo = 1; pageNo <= pdf.numPages; pageNo++) {
        const page = await pdf.getPage(pageNo), list = await page.getOperatorList();
        if (list.fnArray.length > 250_000) { page.cleanup(); throw new Error(`Page ${pageNo} exceeds the 250,000 image-operator scan limit.`); }
        let matrix: Matrix = [1, 0, 0, 1, 0, 0]; const stack: Matrix[] = []; let found = 0;
        for (let i = 0; i < list.fnArray.length; i++) {
          const fn = list.fnArray[i], args = list.argsArray[i] as any[];
          if (fn === pdfjsLib.OPS.save) stack.push([...matrix] as Matrix);
          else if (fn === pdfjsLib.OPS.restore && stack.length) matrix = stack.pop()!;
          else if (fn === pdfjsLib.OPS.transform) {
            const transform = Array.isArray(args?.[0]) ? args[0] : args;
            if (transform?.length === 6) matrix = multiplyMatrix(matrix, transform);
          }
          else if (fn === pdfjsLib.OPS.paintImageXObject || fn === pdfjsLib.OPS.paintInlineImageXObject || fn === pdfjsLib.OPS.paintInlineImageXObjectGroup) {
            let imageData: any = null;
            if (fn === pdfjsLib.OPS.paintImageXObject && typeof args?.[0] === "string") { try { imageData = page.objs.get(args[0]); } catch { imageData = null; } }
            else imageData = args?.[0];
            const pixelW = Number(imageData?.width ?? args?.[1] ?? 0), pixelH = Number(imageData?.height ?? args?.[2] ?? 0);
            const placedW = Math.hypot(matrix[0], matrix[1]), placedH = Math.hypot(matrix[2], matrix[3]);
            if (pixelW > 0 && pixelH > 0 && placedW > 0 && placedH > 0) {
              found++;
              rows.push([pageNo, found, pixelW, pixelH, placedW.toFixed(2), placedH.toFixed(2), (pixelW * 72 / placedW).toFixed(1), (pixelH * 72 / placedH).toFixed(1), "Estimated from PDF.js image operator transform; rotation/cropping may affect placement"]);
            }
          }
        }
        if (!found) rows.push([pageNo, "", "", "", "", "", "", "", "No image dimensions resolved from page image operators"]);
        page.cleanup(); setP(Math.round(pageNo / pdf.numPages * 90), `Inspecting images on page ${pageNo}/${pdf.numPages}`); await pause();
      }
      setResult({ blob: new Blob([toCsv(rows)], { type: "text/csv" }), name: `${baseName(file.name)}-image-resolution.csv`, meta: "Estimated effective DPI from parsed image operators; not a print-production guarantee" }); setP(100);
    } finally { await pdf.destroy(); }
  });
  return <SinglePdfShell limit={150} file={file} onFiles={(files) => readPdfFile(files, setFile)} progress={progress} result={result} reset={reset}
    options={<p className="card p-4 text-xs text-[var(--muted)]">This report estimates effective DPI from embedded image pixels and placement transforms. Vector artwork is not included; rotation, clipping, masks and nested forms can limit precision.</p>}
    action={{ label: "Audit embedded image resolution", busy, onClick: process }} />;
}

function pdfMetadata(doc: PDFDocument) {
  return {
    title: doc.getTitle() ?? "", author: doc.getAuthor() ?? "", subject: doc.getSubject() ?? "", keywords: doc.getKeywords() ?? "",
    creator: doc.getCreator() ?? "", producer: doc.getProducer() ?? "", creationDate: doc.getCreationDate()?.toISOString() ?? "",
    modificationDate: doc.getModificationDate()?.toISOString() ?? "", pageCount: String(doc.getPageCount()),
  };
}

export function PdfMetadataComparatorTool() {
  const [files, setFiles] = useState<Array<PdfFile | null>>([null, null]), [comparisonRows, setComparisonRows] = useState<Array<{ field: string; left: string; right: string; status: string }>>([]);
  const { progress, result, busy, run, reset, setResult } = useProcessor();
  const onFiles = (slot: number, selected: File[]) => readPdfFile(selected, (file) => setFiles((current) => current.map((item, index) => index === slot ? file : item)));
  const upload = <div className="grid gap-4 md:grid-cols-2">{files.map((file, i) => <div key={i} className="space-y-2"><SectionLabel>PDF {i + 1}</SectionLabel>{file ? <div className="card p-4"><p className="truncate text-sm font-semibold">{file.name}</p><p className="text-xs text-[var(--muted)]">{fmtSize(file.size)}</p><button className="btn btn-ghost mt-2 px-3 py-1" onClick={() => setFiles((old) => old.map((item, index) => index === i ? null : item))}>Replace PDF {i + 1}</button></div> : <UploadZone accept={PDF_ACCEPT} multiple={false} onFiles={(selected) => onFiles(i, selected)} title={`Choose PDF ${i + 1}`} subtitle="Metadata read locally" compact />}</div>)}</div>;
  const process = () => run(async (setP) => {
    if (!files[0] || !files[1]) return;
    const { PDFDocument } = await import("pdf-lib");
    const docs = await Promise.all(files.map((file) => PDFDocument.load(file!.buf.slice(0))));
    const left = pdfMetadata(docs[0]), right = pdfMetadata(docs[1]);
    const comparisons = Object.keys(left).map((field) => {
      const a = left[field as keyof typeof left], b = right[field as keyof typeof right];
      return { field, left: a, right: b, status: !a && !b ? "missing in both" : a === b ? "match" : !a ? "missing in PDF 1" : !b ? "missing in PDF 2" : "changed" };
    });
    setComparisonRows(comparisons);
    const rows = [["field", "PDF 1", "PDF 2", "comparison"], ...comparisons.map((row) => [row.field, row.left, row.right, row.status])];
    setResult({ blob: new Blob([toCsv(rows)], { type: "text/csv" }), name: "pdf-metadata-comparison.csv", meta: `${files[0]!.name} compared with ${files[1]!.name} · standard metadata fields only` }); setP(100);
  });
  const comparisonPreview = comparisonRows.length > 0 && <div className="card overflow-x-auto p-4"><SectionLabel>Metadata differences and matches</SectionLabel><table className="mt-2 w-full text-left text-xs"><thead><tr>{["Field", "PDF 1", "PDF 2", "Comparison"].map((label) => <th className="p-2" key={label}>{label}</th>)}</tr></thead><tbody>{comparisonRows.map((row) => <tr key={row.field}><td className="p-2">{row.field}</td><td className="max-w-48 break-all p-2">{row.left || "—"}</td><td className="max-w-48 break-all p-2">{row.right || "—"}</td><td className={`p-2 font-semibold ${row.status === "changed" ? "text-amber-700" : row.status === "match" ? "text-emerald-700" : "text-[var(--muted)]"}`}>{row.status}</td></tr>)}</tbody></table></div>;
  return <Shell upload={upload} preview={comparisonPreview} options={<p className="card p-4 text-xs text-[var(--muted)]">Compares standard document information fields and page count. It does not compare XMP, custom metadata, signatures or hidden object-level properties.</p>}
    previewResult={false} action={{ label: "Compare PDF metadata", disabled: !files[0] || !files[1], busy, onClick: process }} progress={progress} result={result} onReset={() => { reset(); setComparisonRows([]); }} />;
}
