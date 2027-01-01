"use client";

import { useLatestRead } from "./pdf-guidance";
import { InputGuidance } from "./media-guidance";

import { useState, useCallback, useEffect } from "react";
import { loadJSZip } from "@/lib/lazy-deps";
import { UploadZone } from "@/components/upload-zone";
import { ResultCard } from "@/components/result-card";
import { toast } from "@/lib/toast";
import { fmtSize, baseName, PDF_ACCEPT, downloadBlob } from "@/lib/utils";
import { useProcessor, SectionLabel, type PdfFile } from "./shared";
import { Shell } from "./shell";

const tick = () => new Promise((r) => setTimeout(r, 25));

interface PngPage { name: string; blob: Blob; url: string; num: number }

export function PdfToPngTool() {
  const [file, setFile] = useState<PdfFile | null>(null);
  const [scale, setScale] = useState("2");
  const [numPages, setNumPages] = useState(0);
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [pages, setPages] = useState<PngPage[] | null>(null);
  const [rendering, setRendering] = useState(false);
  const { progress, result, setResult, busy, run, reset } = useProcessor();

  const begin = useLatestRead();
  const addFile = useCallback(async (fs: File[]) => {
    const f = fs.find((x) => x.type === "application/pdf" || /\.pdf$/i.test(x.name));
    if (!f) { toast("⚠ Please drop a PDF file."); return; }
    setPages((p) => { p?.forEach((x) => URL.revokeObjectURL(x.url)); return null; });
    setResult(null);
    setNumPages(0);
    setSelected(new Set());
    const current = begin();
    const pf: PdfFile = { id: 1, name: f.name, size: f.size, buf: await f.arrayBuffer() };
    if (!current()) return;
    setFile(pf);
    // read page count up-front so the picker is ready
    try {
      const { ensurePdfWorker, loadPdfDocument } = await import("@/lib/pdf-view");
      ensurePdfWorker();
      const pdf = await loadPdfDocument(new Uint8Array(pf.buf.slice(0)));
      try {
        if (!current()) return;
        setNumPages(pdf.numPages);
        setSelected(new Set(Array.from({ length: pdf.numPages }, (_, i) => i + 1)));
      } finally { await pdf.destroy(); }
    } catch {
      if (!current()) return;
      toast("⚠ Could not read that PDF — it may be corrupted or password-protected.");
      setFile(null);
    }
  }, [begin, setResult]);

  useEffect(() => () => { pages?.forEach((p) => URL.revokeObjectURL(p.url)); }, [pages]);

  const toggle = (n: number) => {
    setSelected((s) => {
      const next = new Set(s);
      if (next.has(n)) next.delete(n); else next.add(n);
      return next;
    });
  };

  const allSelected = numPages > 0 && selected.size === numPages;

  const process = () => run(async (setP) => {
    if (!file || !selected.size) return;
    setRendering(true);
    try {
      const { ensurePdfWorker, loadPdfDocument } = await import("@/lib/pdf-view");
      ensurePdfWorker();
      setP(5, "Opening PDF…");
      const pdf = await loadPdfDocument(new Uint8Array(file.buf.slice(0)));
      try {
      const sc = parseFloat(scale);
      const base = baseName(file.name);
      const nums = [...selected].sort((a, b) => a - b);
      const out: PngPage[] = [];
      let done = 0;
      for (const n of nums) {
        done++;
        setP(5 + (done / nums.length) * 85, `Rendering page ${n} (${done}/${nums.length})…`);
        const page = await pdf.getPage(n);
        const vp = page.getViewport({ scale: sc });
        const c = document.createElement("canvas");
        c.width = vp.width; c.height = vp.height;
        await page.render({ canvasContext: c.getContext("2d")!, viewport: vp }).promise;
        const blob: Blob = await new Promise((res, rej) =>
          c.toBlob((b) => (b ? res(b) : rej(new Error("render failed"))), "image/png")
        );
        out.push({
          name: `${base}_page-${String(n).padStart(3, "0")}.png`,
          blob, url: URL.createObjectURL(blob), num: n,
        });
        page.cleanup();
        await tick();
      }
      setP(94, "Packaging…");
      const { default: JSZip } = await loadJSZip();
      const zip = new JSZip();
      out.forEach((p) => zip.file(p.name, p.blob));
      const zipBlob = await zip.generateAsync({ type: "blob" });
      setPages(out);
      setResult({ blob: zipBlob, name: `${base}_png.zip`, meta: `${out.length} PNG images` });
      } finally { await pdf.destroy(); }
    } finally { setRendering(false); }
  });

  const downloadAll = async () => {
    if (!pages?.length) return;
    const { default: JSZip } = await loadJSZip();
    const zip = new JSZip();
    pages.forEach((p) => zip.file(p.name, p.blob));
    downloadBlob(await zip.generateAsync({ type: "blob" }), `${baseName(file!.name)}_png.zip`);
  };

  return (
    <Shell
      upload={
        <UploadZone
          accept={PDF_ACCEPT}
          multiple={false}
          onFiles={addFile}
          title="Drop a PDF here"
          subtitle="Render pages to lossless PNG images"
        />
      }
      options={file && numPages > 0 && (
        <div className="card space-y-4 p-5">
          <p className="text-sm">Document: <span className="font-semibold">{file.name}</span> · {fmtSize(file.size)}</p>
          <div className="flex flex-wrap items-center gap-3">
            <p className="text-sm font-semibold">{numPages} page{numPages === 1 ? "" : "s"} detected</p>
            <button
              type="button"
              className="btn btn-ghost px-3 py-1.5 text-xs"
              onClick={() => setSelected(allSelected ? new Set() : new Set(Array.from({ length: numPages }, (_, i) => i + 1)))}
            >
              {allSelected ? "Select none" : "Select all"}
            </button>
            <span className="ml-auto text-xs text-[var(--muted)]">{selected.size} selected</span>
          </div>
          <div className="flex flex-wrap gap-2">
            {Array.from({ length: numPages }, (_, i) => i + 1).map((n) => (
              <button
                key={n}
                type="button"
                onClick={() => toggle(n)}
                aria-pressed={selected.has(n)}
                aria-label={`Page ${n}`}
                className={`btn px-3.5 py-2 text-xs tabular-nums ${selected.has(n) ? "btn-primary" : "btn-soft opacity-60"}`}
              >
                {n}
              </button>
            ))}
          </div>
          <div className="space-y-2">
            <SectionLabel>Resolution</SectionLabel>
            <div className="flex flex-wrap gap-2">
              {([["1", "Standard (72 dpi)"], ["2", "High (144 dpi)"], ["3", "Ultra (216 dpi)"]] as const).map(([v, l]) => (
                <button
                  key={v}
                  type="button"
                  onClick={() => setScale(v)}
                  className={`btn px-4 py-2 text-sm ${scale === v ? "btn-primary" : "btn-soft"}`}
                >
                  {l}
                </button>
              ))}
            </div>
            {!selected.size && <InputGuidance>Select at least one page to convert.</InputGuidance>}
            <InputGuidance>At this scale, a standard PDF inch renders as {Number(scale) * 72} pixels. Lower the scale to use less memory.</InputGuidance>
            <p className="text-xs text-[var(--muted)]">Larger PDFs take longer — pages are rendered one at a time.</p>
          </div>
        </div>
      )}
      preview={pages && pages.length > 0 && (
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <SectionLabel>{pages.length} images rendered</SectionLabel>
            <button type="button" className="btn btn-soft px-4 py-2 text-xs" onClick={downloadAll}>
              Download all as ZIP
            </button>
          </div>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
            {pages.map((p) => (
              <a key={p.num} href={p.url} download={p.name} className="card group overflow-hidden">
                <img src={p.url} alt={p.name} className="h-36 w-full object-cover object-top transition-transform duration-300 group-hover:scale-[1.03]" />
                <p className="truncate px-3 py-2 font-mono text-[11px] text-[var(--muted)]">{p.name}</p>
              </a>
            ))}
          </div>
        </div>
      )}
      action={{
        label: rendering ? "Rendering…" : `Convert to PNG${selected.size && numPages ? ` (${selected.size} page${selected.size === 1 ? "" : "s"})` : ""}`,
        disabled: !file || !selected.size || rendering,
        busy,
        onClick: process,
      }}
      progress={progress}
      result={result && !pages ? result : null}
      onReset={() => { setResult(null); setPages(null); setSelected(new Set()); }}
    />
  );
}
