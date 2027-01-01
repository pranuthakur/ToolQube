"use client";

import { takeView as openPdf, PdfSummary, usePdfInfo } from "./pdf-guidance";

import { GuidedInput } from "./media-guidance";

import { useState } from "react";
import { UploadZone } from "@/components/upload-zone";
import { toast } from "@/lib/toast";
import { PDF_ACCEPT, baseName, fmtSize } from "@/lib/utils";
import { Shell } from "./shell";
import { SectionLabel, useProcessor, type PdfFile } from "./shared";

const MAX_PDF_BYTES = 50 * 1024 * 1024;
const MAX_REPORT_PAGES = 500;
const csv = (value: unknown) => `"${String(value ?? "").replaceAll('"', '""')}"`;
const rowsCsv = (rows: unknown[][]) => rows.map((row) => row.map(csv).join(",")).join("\r\n");

const latest = new WeakMap<(file: PdfFile) => void, File>();
function selectPdf(files: File[], accept: (file: PdfFile) => void) {
  const file = files.find((f) => f.type === "application/pdf" || /\.pdf$/i.test(f.name));
  if (!file) { toast("Choose a PDF file."); return; }
  if (file.size > MAX_PDF_BYTES) { toast("PDF input is limited to 50 MB."); return; }
  latest.set(accept, file);
  void file.arrayBuffer().then((buf) => { if (latest.get(accept) === file) accept({ id: 1, name: file.name, size: file.size, buf }); }).catch(() => toast("Could not read that PDF."));
}



function PdfUpload({ file, onFiles }: { file: PdfFile | null; onFiles: (files: File[]) => void }) {
  return <UploadZone accept={PDF_ACCEPT} multiple={false} onFiles={onFiles} title={file ? "Choose a different PDF" : "Drop a PDF file"} subtitle="PDF stays on this device · maximum 50 MB" />;
}

type SearchMatch = { page: number; snippet: string; match: string; x: number; y: number };

function markText(snippet: string, query: string) {
  const index = snippet.toLocaleLowerCase().indexOf(query.toLocaleLowerCase());
  if (index < 0 || !query) return snippet;
  return <>{snippet.slice(0, index)}<mark className="rounded bg-amber-200 px-0.5 text-amber-950">{snippet.slice(index, index + query.length)}</mark>{snippet.slice(index + query.length)}</>;
}

export function PdfTextSearchLocatorTool() {
  const [file, setFile] = useState<PdfFile | null>(null), [query, setQuery] = useState(""), [caseSensitive, setCaseSensitive] = useState(false), [wholeWord, setWholeWord] = useState(false), [matches, setMatches] = useState<SearchMatch[]>([]);
  const info = usePdfInfo(file?.buf, "view");
  const { progress, result, busy, run, reset, setResult } = useProcessor();
  const process = () => run(async (setP) => {
    if (!file) return;
    const needle = query.trim();
    if (!needle) throw new Error("Enter a word or phrase to find.");
    if (needle.length > 200) throw new Error("Search terms are limited to 200 characters.");
    const pdf = await openPdf(file.buf);
    try {
      if (pdf.numPages > MAX_REPORT_PAGES) throw new Error(`Text search is limited to ${MAX_REPORT_PAGES} pages.`);
      const found: SearchMatch[] = [];
      const rows: unknown[][] = [["page", "match", "context", "xPt", "yPt", "note"]];
      const escaped = needle.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const matcher = wholeWord ? new RegExp(`(?<![\\p{L}\\p{M}\\p{N}_])${escaped}(?![\\p{L}\\p{M}\\p{N}_])`, caseSensitive ? "gu" : "giu") : new RegExp(escaped, caseSensitive ? "gu" : "giu");
      for (let pageNo = 1; pageNo <= pdf.numPages; pageNo++) {
        const page = await pdf.getPage(pageNo), viewport = page.getViewport({ scale: 1 });
        const { selectableItems } = await import("@/lib/pdf-selectable");
        const { runs } = await selectableItems(page);
        const searchable: typeof runs = [];
        for (const item of runs) {
          const prev = searchable[searchable.length - 1];
          if (prev && !prev.hasEOL && /[\u0900-\u097f]$/u.test(prev.str) && /^[\u0900-\u097f]/u.test(item.str)) {
            prev.str += item.str;
            prev.hasEOL = item.hasEOL;
          } else if (item.str || item.hasEOL) searchable.push({ ...item });
        }
        for (const item of searchable) {
          if (!("str" in item) || !item.str) continue;
          matcher.lastIndex = 0;
          let match: RegExpExecArray | null;
          while ((match = matcher.exec(item.str)) && found.length < 5000) {
            const start = Math.max(0, match.index - 48), end = Math.min(item.str.length, match.index + match[0].length + 48);
            const [x, y] = viewport.convertToViewportPoint(item.transform[4], item.transform[5]);
            const snippet = `${start ? "…" : ""}${item.str.slice(start, end)}${end < item.str.length ? "…" : ""}`;
            const record = { page: pageNo, match: match[0], snippet, x: Math.round(x * 10) / 10, y: Math.round((viewport.height - y) * 10) / 10 };
            found.push(record); rows.push([pageNo, match[0], snippet, record.x, record.y, "Selectable text item; coordinates are approximate"]);
            if (!match[0].length) matcher.lastIndex++;
          }
          if (found.length >= 5000) break;
        }
        page.cleanup(); setP(Math.round(pageNo / pdf.numPages * 90), `Searching page ${pageNo}/${pdf.numPages}`); await new Promise<void>((resolve) => setTimeout(resolve, 0));
        if (found.length >= 5000) break;
      }
      setMatches(found);
      setResult({ blob: new Blob([rowsCsv(rows)], { type: "text/csv" }), name: `${baseName(file.name)}-text-search.csv`, meta: `${found.length} matches · up to 5,000 exported · selectable text only; coordinates are approximate` });
      setP(100);
    } finally { await pdf.destroy(); }
  });
  const preview = matches.length > 0 && <div className="card space-y-3 p-4" aria-live="polite"><SectionLabel>Matches · {matches.length}</SectionLabel><div className="max-h-80 space-y-2 overflow-auto">{matches.slice(0, 40).map((item, i) => <div className="rounded-lg border border-[var(--line)] p-3" key={`${item.page}-${i}`}><p className="text-xs text-[var(--muted)]">Page {item.page} · approx. {item.x}, {item.y} pt</p><p className="mt-1 break-words font-mono text-sm">{markText(item.snippet, item.match)}</p></div>)}</div>{matches.length > 40 && <p className="text-xs text-[var(--muted)]">Showing the first 40 matches; the CSV contains up to 5,000.</p>}</div>;
  return <Shell upload={<><PdfUpload file={file} onFiles={(files) => selectPdf(files, setFile)} />{file && <PdfSummary info={info} limit={MAX_REPORT_PAGES} />}</>} preview={<>{file && <p className="text-sm">{file.name} · {fmtSize(file.size)}</p>}{preview}</>} options={<div className="card space-y-3 p-4"><label className="block text-sm">Search text<GuidedInput error={file && !query.trim() ? "Enter a word or phrase to search for." : ""} aria-label="Search text" className="input mt-1 w-full" maxLength={200} value={query} onChange={(e) => { setQuery(e.target.value); setMatches([]); reset(); }} placeholder="Enter a word or phrase" /></label><div className="flex flex-wrap gap-5"><label className="flex items-center gap-2 text-sm"><input aria-label="Case sensitive" type="checkbox" checked={caseSensitive} onChange={(e) => setCaseSensitive(e.target.checked)} />Case sensitive</label><label className="flex items-center gap-2 text-sm"><input aria-label="Whole word" type="checkbox" checked={wholeWord} onChange={(e) => setWholeWord(e.target.checked)} />Whole word</label></div><p className="text-xs text-[var(--muted)]">Matches are highlighted in the selectable-text result snippets. Scanned images need OCR; ligatures and text split across PDF spans may not match.</p></div>} action={{ label: "Search PDF text", disabled: !file || info.total > MAX_REPORT_PAGES || !query.trim(), busy, onClick: process }} progress={progress} result={result} onReset={() => { reset(); setMatches([]); }} />;
}

export function PdfPageInventoryTool() {
  const [file, setFile] = useState<PdfFile | null>(null), [format, setFormat] = useState<"csv" | "json">("csv");
  const info = usePdfInfo(file?.buf, "view");
  const { progress, result, busy, run, reset, setResult } = useProcessor();
  const process = () => run(async (setP) => {
    if (!file) return;
    const pdf = await openPdf(file.buf);
    try {
      if (pdf.numPages > MAX_REPORT_PAGES) throw new Error(`Page inventory is limited to ${MAX_REPORT_PAGES} pages.`);
      const inventory: Array<{ page: number; widthPt: number; heightPt: number; orientation: string; rotation: number; textAvailable: boolean; characters: number; annotations: number }> = [];
      for (let pageNo = 1; pageNo <= pdf.numPages; pageNo++) {
        const page = await pdf.getPage(pageNo), viewport = page.getViewport({ scale: 1 }), text = await page.getTextContent(), annotations = await page.getAnnotations();
        const characters = text.items.reduce((sum, item) => sum + ("str" in item ? [...item.str].length : 0), 0);
        inventory.push({ page: pageNo, widthPt: Math.round(viewport.width * 100) / 100, heightPt: Math.round(viewport.height * 100) / 100, orientation: viewport.width > viewport.height ? "landscape" : viewport.width < viewport.height ? "portrait" : "square", rotation: page.rotate, textAvailable: characters > 0, characters, annotations: annotations.length });
        page.cleanup(); setP(Math.round(pageNo / pdf.numPages * 90), `Inspecting page ${pageNo}/${pdf.numPages}`); await new Promise<void>((resolve) => setTimeout(resolve, 0));
      }
      const output = format === "json" ? JSON.stringify(inventory, null, 2) : rowsCsv([["page", "widthPt", "heightPt", "orientation", "rotation", "textAvailable", "characters", "annotations"], ...inventory.map((page) => Object.values(page))]);
      setResult({ blob: new Blob([output], { type: format === "json" ? "application/json" : "text/csv" }), name: `${baseName(file.name)}-page-inventory.${format}`, meta: `${inventory.length} pages · PDF point dimensions and annotation count` }); setP(100);
    } finally { await pdf.destroy(); }
  });
  return <Shell upload={<><PdfUpload file={file} onFiles={(files) => selectPdf(files, setFile)} />{file && <PdfSummary info={info} limit={MAX_REPORT_PAGES} />}</>} preview={file && <p className="text-sm">{file.name} · {fmtSize(file.size)}</p>} options={<div className="card space-y-2 p-4"><label className="text-sm">Report format<select aria-label="Report format" className="input ml-2 py-2" value={format} onChange={(e) => setFormat(e.target.value as "csv" | "json")}><option value="csv">CSV</option><option value="json">JSON</option></select></label><p className="text-xs text-[var(--muted)]">Dimensions follow each page’s visible rotation. Text availability means extractable PDF text, not OCR.</p></div>} action={{ label: "Create page inventory", disabled: !file || info.total > MAX_REPORT_PAGES, busy, onClick: process }} progress={progress} result={result} onReset={reset} />;
}
