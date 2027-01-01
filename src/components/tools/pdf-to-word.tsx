"use client";

import { useState, useCallback } from "react";
import { docxFromRuns, type DocRun } from "@/lib/docx";
import { UploadZone } from "@/components/upload-zone";
import { ResultCard } from "@/components/result-card";
import { toast } from "@/lib/toast";
import { fmtSize, baseName, PDF_ACCEPT } from "@/lib/utils";
import { useProcessor, SectionLabel, type PdfFile } from "./shared";
import { Shell } from "./shell";

interface RawItem {
  str: string;
  x: number; y: number; w: number; h: number;
  bold: boolean; italic: boolean; eol: boolean;
}

const BOLD_RE = /bold|black|heavy/i;
const ITALIC_RE = /italic|oblique/i;

/** Group a page's text items into styled lines (paragraphs). */
function pageToLines(items: RawItem[]): DocRun[][] {
  if (!items.length) return [];
  // PDF.js has already arranged shaped runs in logical order. Sorting mark
  // offsets by x or guessing spaces from their advances splits conjuncts.
  if (items.some(it => /[\u0900-\u097f]/u.test(it.str))) {
    const lines: DocRun[][] = [[]];
    for (const item of items) {
      const line = lines[lines.length - 1];
      const last = line[line.length - 1];
      if (last && !!last.bold === item.bold && !!last.italic === item.italic) last.text += item.str;
      else if (item.str) line.push({text:item.str, bold:item.bold, italic:item.italic});
      if (item.eol) lines.push([]);
    }
    return lines.filter(line => line.some(r => r.text.trim()));
  }
  items = items.filter(it => it.str.trim());
  if (!items.length) return [];
  // PDF user space: y grows upward → sort top-to-bottom, then left-to-right
  const sorted = [...items].sort((a, b) => (Math.abs(b.y - a.y) > 2 ? b.y - a.y : a.x - b.x));
  const lines: RawItem[][] = [];
  let cur: RawItem[] = [];
  let curY = sorted[0].y;
  let tol = Math.max(2, sorted[0].h * 0.45);
  for (const it of sorted) {
    const sameLine = Math.abs(it.y - curY) <= tol;
    const prevEol = cur.length > 0 && cur[cur.length - 1].eol;
    if (!sameLine || prevEol) {
      if (cur.length) lines.push(cur);
      cur = [it];
      curY = it.y;
      tol = Math.max(2, it.h * 0.45);
    } else {
      cur.push(it);
    }
  }
  if (cur.length) lines.push(cur);

  return lines.map((line) => {
    line.sort((a, b) => a.x - b.x);
    const runs: DocRun[] = [];
    let prev: RawItem | null = null;
    for (const it of line) {
      let text = it.str;
      if (prev) {
        const gap = it.x - (prev.x + prev.w);
        const needsSpace = gap > Math.max(1.5, prev.h * 0.22)
          && !prev.str.endsWith(" ") && !text.startsWith(" ");
        if (needsSpace) text = " " + text;
      }
      const last = runs[runs.length - 1];
      if (last && last.bold === it.bold && last.italic === it.italic) {
        last.text += text;
      } else {
        runs.push({ text, bold: it.bold || undefined, italic: it.italic || undefined });
      }
      prev = it;
    }
    // trim run edges
    return runs
      .map((r, i) => ({ ...r, text: i === 0 ? r.text.replace(/^\s+/, "") : r.text }))
      .map((r, i, arr) => ({ ...r, text: i === arr.length - 1 ? r.text.replace(/\s+$/, "") : r.text }))
      .filter((r) => r.text.length > 0);
  }).filter((runs) => runs.length > 0);
}

export function PdfToWordTool() {
  const [file, setFile] = useState<PdfFile | null>(null);
  const [pages, setPages] = useState<{ num: number; lines: DocRun[][] }[] | null>(null);
  const [preview, setPreview] = useState("");
  const [stats, setStats] = useState({ pages: 0, lines: 0, chars: 0 });
  const { progress, result, setResult, busy, run, reset } = useProcessor();

  const addFile = useCallback(async (fs: File[]) => {
    const f = fs.find((x) => x.type === "application/pdf" || /\.pdf$/i.test(x.name));
    if (!f) { toast("⚠ Please drop a PDF file."); return; }
    const pf: PdfFile = { id: 1, name: f.name, size: f.size, buf: await f.arrayBuffer() };
    setFile(pf);
    setResult(null);
    setPages(null);
    setPreview("");
    try {
      const { ensurePdfWorker, loadPdfDocument } = await import("@/lib/pdf-view");
      ensurePdfWorker();
      const pdf = await loadPdfDocument(new Uint8Array(pf.buf.slice(0)));
      try {
      const nPages = pdf.numPages;
      const out: { num: number; lines: DocRun[][] }[] = [];
      let lineCount = 0, charCount = 0;
      for (let i = 1; i <= pdf.numPages; i++) {
        const page = await pdf.getPage(i);
        const { selectableItems } = await import("@/lib/pdf-selectable");
        const tc = await selectableItems(page);
        const items: RawItem[] = [];
        for (const it of tc.runs) {
          if (!it.str && !it.hasEOL) continue;
          const t = it.transform as number[];
          const fam = (tc.styles?.[it.fontName]?.fontFamily ?? it.fontName ?? "") as string;
          items.push({
            str: it.str,
            x: t[4], y: t[5],
            w: typeof it.width === "number" ? it.width : 0,
            h: typeof it.height === "number" && it.height > 0 ? it.height : Math.abs(t[3]) || 10,
            bold: BOLD_RE.test(fam),
            italic: ITALIC_RE.test(fam),
            eol: it.hasEOL,
          });
        }
        const lines = pageToLines(items);
        lineCount += lines.length;
        charCount += lines.reduce((n, l) => n + l.reduce((m, r) => m + r.text.length, 0), 0);
        out.push({ num: i, lines });
        page.cleanup();
      }
      setPages(out);
      setStats({ pages: nPages, lines: lineCount, chars: charCount });
      const text = out
        .map((p, i) => (i > 0 ? "\n" : "") + p.lines.map((l) => l.map((r) => r.text).join("")).join("\n"))
        .join("\n\n");
      setPreview(text.slice(0, 20000));
      if (!charCount) toast("⚠ No extractable text found — this PDF may be scanned images.");
      } finally { await pdf.destroy(); }
    } catch {
      toast("⚠ Could not read that PDF — it may be corrupted or password-protected.");
      setFile(null);
    }
  }, [setResult]);

  const process = () => run(async (setP) => {
    if (!file || !pages) return;
    setP(20, "Building document…");
    // paragraph per extracted line; blank paragraph between pages
    const paras: DocRun[][] = [];
    pages.forEach((p, i) => {
      if (i > 0) paras.push([]);
      paras.push(...p.lines);
    });
    setP(70, "Compressing DOCX…");
    const bytes = await docxFromRuns(paras, baseName(file.name));
    setResult({
      blob: new Blob([bytes as BlobPart], { type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" }),
      name: `${baseName(file.name)}.docx`,
      meta: `${stats.pages} pages · ${stats.lines.toLocaleString()} paragraphs extracted — layout is approximated`,
    });
  });

  const clearAll = () => { setFile(null); setPages(null); setPreview(""); reset(); };

  return (
    <Shell
      upload={
        !file ? (
          <UploadZone
            accept={PDF_ACCEPT}
            multiple={false}
            onFiles={addFile}
            title="Drop a PDF here"
            subtitle="Extract the text into an editable Word document"
          />
        ) : (
          <div className="card flex flex-wrap items-center gap-3 p-4">
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold">{file.name}</p>
              <p className="text-xs text-[var(--muted)]">{fmtSize(file.size)} · {stats.pages} page{stats.pages === 1 ? "" : "s"} · {stats.lines.toLocaleString()} lines · {stats.chars.toLocaleString()} chars</p>
            </div>
            <button type="button" className="btn btn-ghost px-3.5 py-2 text-xs" onClick={clearAll}>Start over</button>
          </div>
        )
      }
      preview={pages && (
        <div className="card space-y-3 p-5">
          <SectionLabel>Extracted text preview</SectionLabel>
          <pre className="max-h-80 overflow-auto whitespace-pre-wrap rounded-lg border border-[var(--line)] bg-[var(--surface)] p-4 font-mono text-xs leading-relaxed">
            {preview || "(no text extracted)"}
          </pre>
          <p className="text-xs text-[var(--muted)]">
            Text is extracted in reading order with best-effort bold/italic detection.
            Complex layouts (columns, tables, images, fonts) are approximated — this is
            not a layout-faithful conversion. Scanned PDFs without a text layer yield no text.
          </p>
        </div>
      )}
      action={{
        label: "Convert to DOCX",
        disabled: !file || !pages || !stats.chars,
        busy,
        onClick: process,
      }}
      progress={progress}
      result={result}
      onReset={clearAll}
    />
  );
}
