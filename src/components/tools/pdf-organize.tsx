"use client";

import { pageError, useLatestRead } from "./pdf-guidance";

import { GuidedInput, InputGuidance } from "./media-guidance";

import { useState, useCallback, useRef, useLayoutEffect } from "react";
import { loadJSZip } from "@/lib/lazy-deps";
import { usePdfThumbs } from "@/hooks/use-pdf-thumbs";
import { UploadZone } from "@/components/upload-zone";
import { ProcessingProgress } from "@/components/processing-progress";
import { ResultCard } from "@/components/result-card";
import { toast } from "@/lib/toast";
import { fmtSize, baseName, PDF_ACCEPT } from "@/lib/utils";
import { useProcessor, PdfFileList, SectionLabel, type PdfFile, type Progress } from "./shared";

// A completed job belongs only to the input snapshot that started it.
function useDocumentProcessor(input: PdfFile | PdfFile[] | null) {
  const processor = useProcessor();
  const { reset, setResult } = processor;
  const current = useRef(input);
  useLayoutEffect(() => {
    current.current = input;
    reset();
  }, [input, reset]);
  return {
    ...processor,
    setResult: (value: NonNullable<typeof processor.result>) => {
      if (current.current === input) setResult(value);
    },
  };
}

const tick = () => new Promise((r) => setTimeout(r, 25));

/* ============================================================
   MERGE PDF
   ============================================================ */
export function MergeTool() {
  const [files, setFiles] = useState<PdfFile[]>([]);
  const { progress, result, setResult, busy, run, reset } = useDocumentProcessor(files);
  const seq = useRef(0);
  const generation = useRef(0);

  const addFiles = useCallback(async (fs: File[]) => {
    const pdfs = fs.filter((f) => f.type === "application/pdf" || /\.pdf$/i.test(f.name));
    if (!pdfs.length) { toast("⚠ Please drop PDF files only."); return; }
    const id = generation.current;
    const items = await Promise.all(pdfs.map(async (f) => ({
      id: ++seq.current, name: f.name, size: f.size, buf: await f.arrayBuffer(),
    })));
    if (id === generation.current) setFiles((p) => [...p, ...items]);
  }, []);

  const move = (id: number, dir: -1 | 1) =>
    setFiles((p) => {
      const i = p.findIndex((f) => f.id === id);
      const j = i + dir;
      if (i < 0 || j < 0 || j >= p.length) return p;
      const n = [...p]; [n[i], n[j]] = [n[j], n[i]];
      return n;
    });

  const process = () => run(async (setP: (p: number, m?: string) => void) => {
    const { PDFDocument } = await import("@/lib/pdf-doc");
    const out = await PDFDocument.create();
    for (let i = 0; i < files.length; i++) {
      setP((i / files.length) * 90, `Merging ${files[i].name}…`);
      const src = await PDFDocument.load(new Uint8Array(files[i].buf), { ignoreEncryption: true }).catch(() => {
        throw new Error("Cannot read " + files[i].name + ". Remove it and choose a valid PDF.");
      });
      if (src.isEncrypted) throw new Error(files[i].name + " is protected. Replace it with an unlocked copy before merging.");
      const pages = await out.copyPages(src, src.getPageIndices());
      pages.forEach((p) => out.addPage(p));
      await tick();
    }
    setP(95, "Saving…");
    const bytes = await out.save();
    setResult({ blob: new Blob([bytes as BlobPart], { type: "application/pdf" }), name: "toolqube-merged.pdf", meta: `${files.length} files combined` });
  });

  return (
    <ToolShell
      upload={<UploadZone accept={PDF_ACCEPT} onFiles={addFiles} title="Drop PDF files here" subtitle="Add as many as you like — order matters" />}
      preview={files.length > 0 && (
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <SectionLabel>Merge order</SectionLabel>
            <button className="text-xs font-semibold text-[var(--primary)]" onClick={() => { generation.current++; setFiles([]); }}>Clear all</button>
          </div>
          <PdfFileList files={files} onRemove={(id) => setFiles((p) => p.filter((f) => f.id !== id))} onMove={move} />
        </div>
      )}
      action={{ hint: files.length < 2 ? "Select at least two PDF files to merge." : "Files merge from top to bottom. Use the arrows to change their order.", label: "Merge PDFs", disabled: files.length < 2, busy, onClick: process }}
      progress={progress}
      result={result}
      onReset={reset}
    />
  );
}

/* ============================================================
   SPLIT PDF
   ============================================================ */
export function SplitTool() {
  const [file, setFile] = useState<PdfFile | null>(null);
  const [mode, setMode] = useState<"range" | "all" | "selected">("range");
  const [first, setFrom] = useState("1");
  const [last, setTo] = useState("1");
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const { progress, result, setResult, busy, run, reset } = useDocumentProcessor(file);
  const thumbs = usePdfThumbs(file?.buf ?? null);
  const count = thumbs.count;
  const total = thumbs.total ?? count;
  const from = Number(first), to = Number(last);
  const fromError = pageError(from, total);
  const toError = pageError(to, total) || (!fromError && to < from ? "The last page must be at least the first page." : "");

  const begin = useLatestRead();
  const addFile = useCallback(async (fs: File[]) => {
    const f = fs.find((x) => x.type === "application/pdf" || /\.pdf$/i.test(x.name));
    if (!f) { toast("⚠ Please drop a PDF file."); return; }
    const active = begin();
    const buf = await f.arrayBuffer();
    if (!active()) return;
    setFile({ id: 1, name: f.name, size: f.size, buf });
    setSelected(new Set()); setMode("range"); setFrom("1"); setTo("1");
  }, [begin]);

  const toggle = (i: number) => setSelected((s) => {
    const n = new Set(s); n.has(i) ? n.delete(i) : n.add(i); return n;
  });

  const process = () => run(async (setP) => {
    const { PDFDocument } = await import("@/lib/pdf-doc");
    if (mode === "range" && (fromError || toError)) throw new Error(fromError || toError);
    const doc = await PDFDocument.load(new Uint8Array(file!.buf), { ignoreEncryption: true });
    const base = baseName(file!.name);
    if (mode === "all") {
      setP(5, "Extracting pages…");
      const { default: JSZip } = await loadJSZip();
      const zip = new JSZip();
      const n = doc.getPageCount();
      for (let i = 0; i < n; i++) {
        setP(5 + (i / n) * 80, `Page ${i + 1}/${n}…`);
        const out = await PDFDocument.create();
        const [p] = await out.copyPages(doc, [i]);
        out.addPage(p);
        zip.file(`${base}_page-${String(i + 1).padStart(3, "0")}.pdf`, await out.save());
        await tick();
      }
      setP(92, "Zipping…");
      const blob = await zip.generateAsync({ type: "blob" });
      setResult({ blob, name: `${base}_split.zip`, meta: `${n} separate PDFs` });
      return;
    }
    const idx = mode === "range"
      ? Array.from({ length: Math.max(0, Math.min(to, total) - from + 1) }, (_, k) => from - 1 + k)
      : [...selected].sort((a, b) => a - b);
    if (!idx.length) throw new Error("No pages selected");
    setP(20, "Copying pages…");
    const out = await PDFDocument.create();
    const pages = await out.copyPages(doc, idx);
    pages.forEach((p) => out.addPage(p));
    setP(90, "Saving…");
    const bytes = await out.save();
    const label = mode === "range" ? `p${idx[0] + 1}-${idx[idx.length - 1] + 1}` : `${idx.length} pages`;
    setResult({ blob: new Blob([bytes as BlobPart], { type: "application/pdf" }), name: `${base}_${label}.pdf`, meta: `${idx.length} page(s)` });
  });

  return (
    <ToolShell
      upload={<UploadZone accept={PDF_ACCEPT} multiple={false} onFiles={addFile} inputLabel="Select a PDF to split" title="Drop a PDF here" subtitle="Click thumbnails to select pages for extraction" />}
      previewError={thumbs.error}
      preview={file && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <p className="truncate text-sm font-medium">{file.name} <span className="text-[var(--muted)]">· {fmtSize(file.size)}{count ? ` · ${total} pages` : ""}</span></p>
            <button className="text-xs font-semibold text-[var(--primary)]" onClick={() => { begin(); setFile(null); setSelected(new Set()); }}>Remove</button>
          </div>
          {thumbs.loading && <p className="text-sm text-[var(--muted)]">Rendering page previews…</p>}
          {total > count && <InputGuidance>Thumbnails show the first {count} pages.</InputGuidance>}
          {count > 0 && (
            <div className="grid grid-cols-3 gap-3 sm:grid-cols-5 md:grid-cols-6">
              {Array.from({ length: count }, (_, i) => (
                <button key={i} ref={(el) => thumbs.observe(i, el)} onClick={() => toggle(i)} className={`page-thumb ${selected.has(i) ? "selected" : ""}`}>
                  {thumbs.thumbs[i] && <img src={thumbs.thumbs[i]} alt={`Page ${i + 1}`} className="w-full" />}
                  <span className="absolute left-1.5 top-1.5 rounded-full bg-[rgba(var(--ink-rgb),0.8)] px-2 py-0.5 font-mono text-[10px] font-bold text-[var(--bg)]">{i + 1}</span>
                </button>
              ))}
            </div>
          )}
        </div>
      )}
      options={file && count > 0 && (
        <div className="space-y-4">
          <SectionLabel>What to extract</SectionLabel>
          <div className="flex flex-wrap gap-2">
            {([["range", "Page range"], ["selected", `Selected (${selected.size})`], ["all", "Every page (ZIP)"]] as const).map(([v, l]) => (
              <button key={v} onClick={() => setMode(v)} className={`btn px-4 py-2 text-sm ${mode === v ? "btn-primary" : "btn-soft"}`}>{l}</button>
            ))}
          </div>
          {mode === "range" && <InputGuidance>Choose pages from 1 to {total}. Use the same number twice for a single page.</InputGuidance>}
          {mode === "range" && (
            <div className="grid grid-cols-2 items-start gap-3">
              <label className="grid min-w-0 gap-1 text-sm text-[var(--muted)]">From <GuidedInput aria-label="From" error={fromError} type="number" min={1} max={total} value={first} onChange={(e) => { reset(); setFrom(e.target.value); }} className="input w-20" /></label>
              <label className="grid min-w-0 gap-1 text-sm text-[var(--muted)]">To <GuidedInput aria-label="To" error={toError} type="number" min={1} max={total} value={last} onChange={(e) => { reset(); setTo(e.target.value); }} className="input w-20" /></label>
            </div>
          )}
        </div>
      )}
      action={{
        hint: mode === "selected" && !selected.size ? "Select at least one thumbnail to extract." : undefined,
        label: mode === "all" ? "Split all pages" : "Extract pages",
        disabled: !file || !count || (mode === "selected" && selected.size === 0) || (mode === "range" && !!(fromError || toError)),
        busy, onClick: process,
      }}
      progress={progress}
      result={result}
      onReset={reset}
    />
  );
}

/* ============================================================
   ROTATE PDF
   ============================================================ */
export function RotateTool() {
  const [file, setFile] = useState<PdfFile | null>(null);
  const [mode, setMode] = useState<"all" | "pick">("all");
  const [angle, setAngle] = useState<-90 | 90 | 180>(90);
  const [picked, setPicked] = useState<Set<number>>(new Set());
  const { progress, result, setResult, busy, run, reset } = useDocumentProcessor(file);
  const thumbs = usePdfThumbs(file?.buf ?? null);
  const count = thumbs.count;
  const total = thumbs.total ?? count;

  const begin = useLatestRead();
  const addFile = useCallback(async (fs: File[]) => {
    const f = fs.find((x) => x.type === "application/pdf" || /\.pdf$/i.test(x.name));
    if (!f) { toast("⚠ Please drop a PDF file."); return; }
    const active = begin();
    const buf = await f.arrayBuffer();
    if (!active()) return;
    setFile({ id: 1, name: f.name, size: f.size, buf });
    setPicked(new Set()); setMode("all");
  }, [begin]);

  const process = () => run(async (setP) => {
    const { PDFDocument, degrees } = await import("@/lib/pdf-doc");
    setP(10, "Loading document…");
    const src = await PDFDocument.load(new Uint8Array(file!.buf), { ignoreEncryption: true });
    const out = await PDFDocument.create();
    const pages = await out.copyPages(src, src.getPageIndices());
    const targets = mode === "all" ? pages.map((_, i) => i) : [...picked].sort((a, b) => a - b);
    for (let k = 0; k < pages.length; k++) {
      setP(10 + (k / pages.length) * 75, `Page ${k + 1}/${pages.length}…`);
      if (targets.includes(k)) {
        const cur = pages[k].getRotation().angle;
        pages[k].setRotation(degrees(((cur + angle) % 360 + 360) % 360));
      }
      out.addPage(pages[k]);
      await tick();
    }
    setP(92, "Saving…");
    const bytes = await out.save();
    setResult({ blob: new Blob([bytes as BlobPart], { type: "application/pdf" }), name: `${baseName(file!.name)}_rotated.pdf`, meta: `${targets.length} page(s) rotated ${angle}°` });
  });

  return (
    <ToolShell
      upload={<UploadZone accept={PDF_ACCEPT} multiple={false} onFiles={addFile} title="Drop a PDF here" subtitle="Fix sideways scans in seconds" />}
      previewError={thumbs.error}
      preview={file && (
        <div className="space-y-4">
          <p className="truncate text-sm font-medium">{file.name} <span className="text-[var(--muted)]">· {count ? `${total} pages` : ""}</span></p>
          {mode === "pick" && total > count && <InputGuidance>Thumbnails show the first {count} pages.</InputGuidance>}
          {mode === "pick" && count > 0 && (
            <div className="grid grid-cols-3 gap-3 sm:grid-cols-5 md:grid-cols-6">
              {Array.from({ length: count }, (_, i) => (
                <button key={i} ref={(el) => thumbs.observe(i, el)} onClick={() => setPicked((s) => { const n = new Set(s); n.has(i) ? n.delete(i) : n.add(i); return n; })} className={`page-thumb ${picked.has(i) ? "selected" : ""}`}>
                  {thumbs.thumbs[i] && <img src={thumbs.thumbs[i]} alt={`Page ${i + 1}`} className="w-full" />}
                  <span className="absolute left-1.5 top-1.5 rounded-full bg-[rgba(var(--ink-rgb),0.8)] px-2 py-0.5 font-mono text-[10px] font-bold text-[var(--bg)]">{i + 1}</span>
                </button>
              ))}
            </div>
          )}
        </div>
      )}
      options={file && count > 0 && (
        <div className="space-y-4">
          <SectionLabel>Rotation</SectionLabel>
          <div className="flex flex-wrap gap-2">
            <button onClick={() => setMode("all")} className={`btn px-4 py-2 text-sm ${mode === "all" ? "btn-primary" : "btn-soft"}`}>All pages</button>
            <button onClick={() => setMode("pick")} className={`btn px-4 py-2 text-sm ${mode === "pick" ? "btn-primary" : "btn-soft"}`}>Pick pages ({picked.size})</button>
          </div>
          <div className="flex flex-wrap gap-2">
            {([90, -90, 180] as const).map((a) => (
              <button key={a} onClick={() => setAngle(a)} className={`btn px-4 py-2 text-sm ${angle === a ? "btn-primary" : "btn-soft"}`}>{a > 0 ? "+" : ""}{a}°</button>
            ))}
          </div>
        </div>
      )}
      action={{
        label: "Rotate PDF",
        hint: mode === "pick" && !picked.size ? "Select at least one page to rotate." : undefined,
        disabled: !file || (mode === "pick" && picked.size === 0),
        busy, onClick: process,
      }}
      progress={progress}
      result={result}
      onReset={reset}
    />
  );
}

/* ============================================================
   EXTRACT PAGES
   ============================================================ */
export function ExtractTool() {
  const [file, setFile] = useState<PdfFile | null>(null);
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const { progress, result, setResult, busy, run, reset } = useDocumentProcessor(file);
  const thumbs = usePdfThumbs(file?.buf ?? null);
  const count = thumbs.count;
  const total = thumbs.total ?? count;

  const begin = useLatestRead();
  const addFile = useCallback(async (fs: File[]) => {
    const f = fs.find((x) => x.type === "application/pdf" || /\.pdf$/i.test(x.name));
    if (!f) { toast("⚠ Please drop a PDF file."); return; }
    const active = begin();
    const buf = await f.arrayBuffer();
    if (!active()) return;
    setFile({ id: 1, name: f.name, size: f.size, buf });
    setSelected(new Set());
  }, [begin]);

  const process = () => run(async (setP) => {
    const { PDFDocument } = await import("@/lib/pdf-doc");
    const doc = await PDFDocument.load(new Uint8Array(file!.buf), { ignoreEncryption: true });
    const idx = [...selected].sort((a, b) => a - b);
    setP(20, "Copying selected pages…");
    const out = await PDFDocument.create();
    const pages = await out.copyPages(doc, idx);
    pages.forEach((p) => out.addPage(p));
    setP(90, "Saving…");
    const bytes = await out.save();
    setResult({ blob: new Blob([bytes as BlobPart], { type: "application/pdf" }), name: `${baseName(file!.name)}_extract.pdf`, meta: `${idx.length} page(s) extracted` });
  });

  const removeFile = () => {
    begin(); setFile(null);
    setSelected(new Set());
    reset();
  };

  return (
    <ToolShell
      upload={<UploadZone accept={PDF_ACCEPT} multiple={false} onFiles={addFile} title="Drop a PDF here" subtitle="Click pages to select them" />}
      previewError={thumbs.error}
      preview={file && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <p className="truncate text-sm font-medium">{file.name} <span className="text-[var(--muted)]">· {count ? `${total} pages` : ""}</span></p>
            <div className="flex shrink-0 items-center gap-3">
              {count > 0 && <button className="text-xs font-semibold text-[var(--primary)]" onClick={() => setSelected(new Set())}>Clear selection</button>}
              <button type="button" aria-label="Remove PDF" className="text-xs font-semibold text-[var(--muted)] hover:text-[var(--ink)]" onClick={removeFile}>Remove</button>
            </div>
          </div>
          {total > count && <InputGuidance>Thumbnails show the first {count} pages.</InputGuidance>}
          {count > 0 && (
            <div className="grid grid-cols-3 gap-3 sm:grid-cols-5 md:grid-cols-6">
              {Array.from({ length: count }, (_, i) => (
                <button key={i} ref={(el) => thumbs.observe(i, el)} onClick={() => setSelected((s) => { const n = new Set(s); n.has(i) ? n.delete(i) : n.add(i); return n; })} className={`page-thumb ${selected.has(i) ? "selected" : ""}`}>
                  {thumbs.thumbs[i] && <img src={thumbs.thumbs[i]} alt={`Page ${i + 1}`} className="w-full" />}
                  <span className="absolute left-1.5 top-1.5 rounded-full bg-[rgba(var(--ink-rgb),0.8)] px-2 py-0.5 font-mono text-[10px] font-bold text-[var(--bg)]">{i + 1}</span>
                </button>
              ))}
            </div>
          )}
        </div>
      )}
      action={{ hint: file && !selected.size ? "Select at least one page to extract." : undefined, label: `Extract ${selected.size || ""} page(s)`, disabled: !file || selected.size === 0, busy, onClick: process }}
      progress={progress}
      result={result}
      onReset={removeFile}
    />
  );
}

/* ============================================================
   ORGANIZE PDF — reorder / rotate / delete pages
   ============================================================ */
interface OrgPage { idx: number; rot: number; deleted: boolean }

export function OrganizeTool() {
  const [file, setFile] = useState<PdfFile | null>(null);
  const [order, setOrder] = useState<number[]>([]);
  const [rots, setRots] = useState<Record<number, number>>({});
  const [deleted, setDeleted] = useState<Set<number>>(new Set());
  const [dragIdx, setDragIdx] = useState<number | null>(null);
  const { progress, result, setResult, busy, run, reset } = useDocumentProcessor(file);
  const thumbs = usePdfThumbs(file?.buf ?? null);
  const count = thumbs.count || order.length;

  const begin = useLatestRead();
  const addFile = useCallback(async (fs: File[]) => {
    const f = fs.find((x) => x.type === "application/pdf" || /\.pdf$/i.test(x.name));
    if (!f) { toast("⚠ Please drop a PDF file."); return; }
    const active = begin();
    const buf = await f.arrayBuffer();
    try {
      const { PDFDocument } = await import("@/lib/pdf-doc");
      const doc = await PDFDocument.load(new Uint8Array(buf), { ignoreEncryption: true });
      const n = doc.getPageCount();
      if (!active()) return;
      setFile({ id: 1, name: f.name, size: f.size, buf });
      setOrder(Array.from({ length: n }, (_, i) => i));
      setRots({}); setDeleted(new Set());
    } catch {
      toast("⚠ Couldn't read that PDF — the file may be corrupted or empty.");
    }
  }, [begin]);

  const move = (pos: number, dir: -1 | 1) => setOrder((o) => {
    const j = pos + dir;
    if (j < 0 || j >= o.length) return o;
    const n = [...o]; [n[pos], n[j]] = [n[j], n[pos]];
    return n;
  });

  const process = () => run(async (setP) => {
    const { PDFDocument, degrees } = await import("@/lib/pdf-doc");
    const src = await PDFDocument.load(new Uint8Array(file!.buf), { ignoreEncryption: true });
    const out = await PDFDocument.create();
    const kept = order.filter((i) => !deleted.has(i));
    for (let k = 0; k < kept.length; k++) {
      setP(10 + (k / kept.length) * 80, `Page ${k + 1}/${kept.length}…`);
      const [p] = await out.copyPages(src, [kept[k]]);
      const cur = p.getRotation().angle;
      if (rots[kept[k]]) p.setRotation(degrees(((cur + rots[kept[k]]) % 360 + 360) % 360));
      out.addPage(p);
      await tick();
    }
    setP(95, "Saving…");
    const bytes = await out.save();
    setResult({ blob: new Blob([bytes as BlobPart], { type: "application/pdf" }), name: `${baseName(file!.name)}_organized.pdf`, meta: `${kept.length} of ${order.length} pages` });
  });

  const kept = order.filter((i) => !deleted.has(i)).length;

  return (
    <ToolShell
      upload={<UploadZone accept={PDF_ACCEPT} multiple={false} onFiles={addFile} title="Drop a PDF here" subtitle="Drag pages to reorder — rotate or delete as needed" />}
      previewError={thumbs.error}
      preview={file && (
        <div className="space-y-3">
          <p className="truncate text-sm font-medium">{file.name} <span className="text-[var(--muted)]">· {kept} of {order.length} pages kept</span></p>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 md:grid-cols-5">
            {order.map((pageIdx, pos) => {
              const del = deleted.has(pageIdx);
              const rot = ((rots[pageIdx] || 0) % 360 + 360) % 360;
              return (
                <div
                  key={pageIdx}
                  ref={(el) => thumbs.observe(pageIdx, el)}
                  draggable
                  onDragStart={() => setDragIdx(pos)}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={() => {
                    if (dragIdx === null || dragIdx === pos) return;
                    setOrder((o) => {
                      const n = [...o];
                      const [m] = n.splice(dragIdx, 1);
                      n.splice(pos, 0, m);
                      return n;
                    });
                    setDragIdx(null);
                  }}
                  onDragEnd={() => setDragIdx(null)}
                  className={`card relative p-2 transition-opacity ${del ? "opacity-35" : ""} ${dragIdx === pos ? "ring-2 ring-[var(--primary)]" : ""}`}
                >
                  <div className="relative">
                    {thumbs.thumbs[pageIdx]
                      ? <img src={thumbs.thumbs[pageIdx]} alt={`Page ${pageIdx + 1}`} className="w-full rounded-md" style={{ transform: `rotate(${rot}deg)` }} />
                      : <div className="grid h-28 place-items-center rounded-md bg-[var(--elevated)] text-xs text-[var(--muted)]">P{pageIdx + 1}</div>}
                    <span className="absolute left-1 top-1 rounded-full bg-[rgba(var(--ink-rgb),0.8)] px-2 py-0.5 font-mono text-[10px] font-bold text-[var(--bg)]">{pos + 1}</span>
                  </div>
                  <div className="mt-2 flex items-center justify-between gap-1">
                    <div className="flex gap-1">
                      <button className="rounded-md border border-[var(--line)] px-1.5 py-1 text-[10px] font-bold text-[var(--muted)] hover:text-[var(--primary)]" onClick={() => move(pos, -1)} disabled={pos === 0} aria-label="Move left">←</button>
                      <button className="rounded-md border border-[var(--line)] px-1.5 py-1 text-[10px] font-bold text-[var(--muted)] hover:text-[var(--primary)]" onClick={() => move(pos, 1)} disabled={pos === order.length - 1} aria-label="Move right">→</button>
                    </div>
                    <div className="flex gap-1">
                      <button className="rounded-md border border-[var(--line)] px-1.5 py-1 text-[10px] font-bold text-[var(--muted)] hover:text-[var(--primary)]" onClick={() => setRots((r) => ({ ...r, [pageIdx]: ((r[pageIdx] || 0) + 90) % 360 }))} aria-label="Rotate page">⟳</button>
                      <button className={`rounded-md border px-1.5 py-1 text-[10px] font-bold ${del ? "border-[var(--primary)] text-[var(--primary)]" : "border-[var(--line)] text-[var(--muted)] hover:text-[var(--primary)]"}`} onClick={() => setDeleted((s) => { const n = new Set(s); n.has(pageIdx) ? n.delete(pageIdx) : n.add(pageIdx); return n; })} aria-label={del ? "Restore page" : "Delete page"}>{del ? "↩" : "✕"}</button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
      action={{ hint: file && !kept ? "Restore at least one page to save the PDF." : undefined, label: "Save organized PDF", disabled: !file || kept === 0, busy, onClick: process }}
      progress={progress}
      result={result}
      onReset={reset}
    />
  );
}

/* ============================================================
   shared shell
   ============================================================ */
function ToolShell({ upload, preview, previewError, options, action, progress, result, onReset }: {
  upload: React.ReactNode;
  preview?: React.ReactNode;
  previewError?: string | null;
  options?: React.ReactNode;
  action: { hint?: string; label: string; disabled: boolean; busy: boolean; onClick: () => void };
  progress: Progress | null;
  result: { blob: Blob; name: string; meta: string } | null;
  onReset: () => void;
}) {
  return (
    <div className="space-y-6">
      {upload}
      {preview}
      {previewError && <p role="alert" className="text-sm">Could not read the PDF preview. Check that the file is valid and not password-protected, then try again.</p>}
      {options}
      {action.hint && !previewError && <InputGuidance>{action.hint}</InputGuidance>}
      <ProcessingProgress pct={progress?.pct ?? null} msg={progress?.msg} />
      {result && <ResultCard blob={result.blob} filename={result.name} meta={result.meta} onReset={onReset} />}
      <div>
        <button className="btn btn-primary px-7 py-3 text-sm" disabled={action.disabled || action.busy} onClick={action.onClick}>
          {action.busy ? "Processing…" : action.label}
        </button>
      </div>
    </div>
  );
}
