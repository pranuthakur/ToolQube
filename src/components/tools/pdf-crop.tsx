"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Crop } from "lucide-react";
import { ResultCard } from "@/components/result-card";
import { UploadZone } from "@/components/upload-zone";
import { toast } from "@/lib/toast";
import { PDF_ACCEPT, fmtSize } from "@/lib/utils";
import { SectionLabel } from "./shared";

type Margins = { top: number; right: number; bottom: number; left: number };
type PdfInput = { name: string; size: number; bytes: Uint8Array; pages: number; boxes: { width: number; height: number }[] };

async function renderPdfPage(bytes: Uint8Array, number: number): Promise<string> {
  const { ensurePdfWorker, loadPdfDocument } = await import("@/lib/pdf-view");
  ensurePdfWorker();
  const doc = await loadPdfDocument(bytes.slice());
  try {
    const page = await doc.getPage(number);
    const viewport = page.getViewport({ scale: 0.8 });
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.ceil(viewport.width));
    canvas.height = Math.max(1, Math.ceil(viewport.height));
    await page.render({ canvasContext: canvas.getContext("2d")!, viewport }).promise;
    page.cleanup();
    return canvas.toDataURL("image/png");
  } finally { await doc.destroy(); }
}

async function cropPdf(input: PdfInput, pageNumber: number, allPages: boolean, margins: Margins): Promise<Uint8Array> {
  const { PDFDocument } = await import("@/lib/pdf-doc");
  const doc = await PDFDocument.load(input.bytes.slice(), { ignoreEncryption: true });
  const pages = doc.getPages();
  const targets = allPages ? pages : [pages[pageNumber - 1]];
  if (!targets.length || targets.some((page) => !page)) throw new Error("The selected page is not available.");
  for (const page of targets) {
    const box = page.getMediaBox();
    const values = Object.values(margins);
    if (values.some((value) => !Number.isFinite(value) || value < 0)) throw new Error("Margins must be zero or greater.");
    if (margins.left + margins.right >= box.width || margins.top + margins.bottom >= box.height) {
      throw new Error(`Margins leave no printable area on a ${Math.round(box.width)} × ${Math.round(box.height)} pt page.`);
    }
    page.setCropBox(box.x + margins.left, box.y + margins.bottom, box.width - margins.left - margins.right, box.height - margins.top - margins.bottom);
  }
  return doc.save();
}

export function PdfCropTool() {
  const [session, setSession] = useState(0);
  return <Editor key={session} onReset={() => setSession((value) => value + 1)} />;
}

function Editor({ onReset }: { onReset: () => void }) {
  const [input, setInput] = useState<PdfInput | null>(null);
  const [page, setPage] = useState(1);
  const [allPages, setAllPages] = useState(false);
  const [margins, setMargins] = useState<Margins>({ top: 36, right: 36, bottom: 36, left: 36 });
  const [before, setBefore] = useState("");
  const [after, setAfter] = useState("");
  const [cropped, setCropped] = useState<Uint8Array | null>(null);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ blob: Blob; name: string; meta: string } | null>(null);
  const loadRequest = useRef(0);

  useEffect(() => () => { loadRequest.current++; }, []);

  const addFile = useCallback(async (files: File[]) => {
    const file = files[0];
    if (!file || (file.type !== "application/pdf" && !/\.pdf$/i.test(file.name))) { toast("Choose a PDF file."); return; }
    if (file.size > 200 * 1024 * 1024) { toast("This PDF is larger than the 200 MB limit."); return; }
    const id = ++loadRequest.current; setBusy(true);
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      const { ensurePdfWorker, loadPdfDocument } = await import("@/lib/pdf-view");
      const { PDFDocument } = await import("@/lib/pdf-doc");
      ensurePdfWorker();
      const pdf = await loadPdfDocument(bytes.slice());
      let next: PdfInput;
      try {
        const pdfLibDoc = await PDFDocument.load(bytes.slice(), { ignoreEncryption: true });
        const boxes = pdfLibDoc.getPages().map((p) => { const box = p.getMediaBox(); return { width: box.width, height: box.height }; });
        next = { name: file.name, size: file.size, bytes, pages: pdf.numPages, boxes };
      } finally { await pdf.destroy(); }
      if (id !== loadRequest.current) return;
      setInput(next); setPage(1); setAllPages(false); setCropped(null); setAfter(""); setResult(null);
    } catch (error) { if (id === loadRequest.current) toast(error instanceof Error ? `Could not read this PDF: ${error.message}` : "Could not read this PDF. It may be damaged or password-protected."); }
    finally { if (id === loadRequest.current) setBusy(false); }
  }, []);

  useEffect(() => {
    let live = true;
    if (input) void renderPdfPage(input.bytes, page).then((image) => { if (live) setBefore(image); }).catch(() => { if (live) setBefore(""); });
    return () => { live = false; };
  }, [input, page]);

  const setMargin = (name: keyof Margins, value: number) => {
    setMargins((old) => ({ ...old, [name]: Math.max(0, Math.min(2000, Number.isFinite(value) ? value : 0)) }));
    setAfter(""); setCropped(null); setResult(null);
  };

  const prepareCrop = async () => {
    if (!input || busy) return;
    const id = ++loadRequest.current;
    setBusy(true); setAfter(""); setCropped(null); setResult(null);
    try {
      const bytes = await cropPdf(input, page, allPages, margins);
      const image = await renderPdfPage(bytes, page);
      if (id !== loadRequest.current) return;
      setCropped(bytes); setAfter(image);
    } catch (error) { if (id === loadRequest.current) toast(error instanceof Error ? error.message : "Could not preview the crop."); }
    finally { if (id === loadRequest.current) setBusy(false); }
  };

  const exportPdf = () => {
    if (!input || !cropped) return;
    const buffer = cropped.slice().buffer as ArrayBuffer;
    const blob = new Blob([buffer], { type: "application/pdf" });
    const name = `${input.name.replace(/\.pdf$/i, "")}_cropped.pdf`;
    setResult({ blob, name, meta: `${allPages ? input.pages : 1} page(s) cropped · margins top/right/bottom/left ${margins.top}/${margins.right}/${margins.bottom}/${margins.left} pt` });
  };

  if (!input) return <UploadZone accept={PDF_ACCEPT} multiple={false} onFiles={addFile} title="Drop a PDF to crop" subtitle="Choose page margins and preview the crop locally" />;

  const box = input.boxes[page - 1];
  const cropStyle = box ? { left: `${margins.left / box.width * 100}%`, right: `${margins.right / box.width * 100}%`, top: `${margins.top / box.height * 100}%`, bottom: `${margins.bottom / box.height * 100}%` } : undefined;
  return <div className="space-y-5">
    <button type="button" className="btn btn-ghost" onClick={onReset}>Start over</button>
    <fieldset disabled={busy} className="min-w-0 space-y-5">
    <div className="card flex flex-wrap items-center gap-3 p-4">
      <Crop size={19} className="text-[var(--primary)]" />
      <div className="min-w-0 flex-1"><p className="truncate text-sm font-semibold">{input.name}</p><p className="text-xs text-[var(--muted)]">{input.pages} pages · {fmtSize(input.size)}</p></div>
      <button type="button" className="btn btn-ghost p-2" aria-label="Previous page" disabled={page <= 1} onClick={() => { setPage((n) => n - 1); setAfter(""); setCropped(null); setResult(null); }}><ChevronLeft /></button>
      <label className="label-mono">Page<input aria-label="Page number" className="input ml-2 w-20" type="number" min="1" max={input.pages} value={page} onChange={(e) => { const n = Math.max(1, Math.min(input.pages, +e.target.value || 1)); setPage(n); setAfter(""); setCropped(null); setResult(null); }} /></label>
      <button type="button" className="btn btn-ghost p-2" aria-label="Next page" disabled={page >= input.pages} onClick={() => { setPage((n) => n + 1); setAfter(""); setCropped(null); setResult(null); }}><ChevronRight /></button>
    </div>
    <div className="card grid gap-4 p-4 md:grid-cols-2">
      <div><SectionLabel>Original · page {page}</SectionLabel><div className="relative mx-auto w-fit max-w-full overflow-hidden bg-white shadow-sm">{before ? <img src={before} alt={`Original PDF page ${page}`} className="block max-h-[65vh] max-w-full object-contain" /> : <p className="p-8 text-sm text-[var(--muted)]">Rendering page…</p>}{before && cropStyle && <div aria-label="Selected crop area" className="pointer-events-none absolute border-2 border-dashed border-[var(--primary)] bg-[rgba(184,84,50,0.12)]" style={cropStyle} />}</div></div>
      <div><SectionLabel>Crop preview · page {page}</SectionLabel>{after ? <img src={after} alt={`Cropped PDF page ${page}`} className="mx-auto block max-h-[65vh] max-w-full bg-white object-contain shadow-sm" /> : <div className="grid min-h-48 place-items-center rounded-xl border border-dashed border-[var(--line)] p-6 text-center text-sm text-[var(--muted)]">Adjust margins, then preview the resulting page here.</div>}</div>
    </div>
    <div className="card space-y-4 p-5">
      <div className="flex flex-wrap gap-4">{([ ["Top", "top"], ["Right", "right"], ["Bottom", "bottom"], ["Left", "left"] ] as const).map(([label, key]) => <label className="label-mono" key={key}>{label} (pt)<input aria-label={`${label} margin`} className="input mt-1 w-28" type="number" min="0" max="2000" step="1" value={margins[key]} onChange={(e) => setMargin(key, +e.target.value)} /></label>)}</div>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={allPages} onChange={(e) => { setAllPages(e.target.checked); setAfter(""); setCropped(null); setResult(null); }} /> Apply these margins to all {input.pages} pages</label>
      {box && <p className="text-xs text-[var(--muted)]">Page size: {box.width.toFixed(1)} × {box.height.toFixed(1)} pt. Crop is applied by setting the PDF page crop box; content outside it remains embedded in the source document.</p>}
      <div className="flex flex-wrap gap-2"><button className="btn btn-soft px-5 py-2.5" disabled={busy} onClick={() => void prepareCrop()}>{busy ? "Preparing…" : "Preview crop"}</button><button className="btn btn-primary px-5 py-2.5" disabled={!cropped || busy} onClick={exportPdf}>Export cropped PDF</button></div>
    </div>
    </fieldset>
    {result && <ResultCard blob={result.blob} filename={result.name} meta={result.meta} />}
  </div>;
}
