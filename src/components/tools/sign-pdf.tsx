"use client";

import { useState, useCallback, useRef } from "react";
import { PenLine, Type, ImagePlus, Trash2, AlertTriangle, Stamp, FileText } from "lucide-react";
import type { PDFDocument } from "@/lib/pdf-doc";
import { UploadZone } from "@/components/upload-zone";
import { ResultCard } from "@/components/result-card";
import { toast } from "@/lib/toast";
import { cn, fmtSize, baseName } from "@/lib/utils";
import { useProcessor, SectionLabel, type PdfFile } from "./shared";
import { Shell } from "./shell";

const PDF_ACCEPT = { "application/pdf": [".pdf"] };
const PREVIEW_SCALE = 1.2;

interface PageInfo {
  num: number;
  url: string;   // dataURL preview
  wPt: number;   // page size in points
  hPt: number;
}

interface SigSource {
  type: "draw" | "type" | "image";
  dataUrl: string; // PNG
  w: number;
  h: number;
}

/** A placed signature stamp. Coords are fractions of the page (center + size). */
interface Placement {
  id: number;
  page: number;          // 0-based page index
  dataUrl: string;
  sigAspect: number;     // signature h / w
  cx: number; cy: number;
  wFrac: number;         // width as fraction of page width
  hFrac: number;         // height as fraction of page height
}

/* ---------------- signature capture ---------------- */

function SigDrawPad({ onDone }: { onDone: (s: SigSource) => void }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const drawing = useRef(false);
  const hasInk = useRef(false);

  const pos = (e: React.PointerEvent) => {
    const c = ref.current!;
    const r = c.getBoundingClientRect();
    return { x: ((e.clientX - r.left) / r.width) * c.width, y: ((e.clientY - r.top) / r.height) * c.height };
  };
  const down = (e: React.PointerEvent) => {
    const ctx = ref.current?.getContext("2d");
    if (!ctx) return;
    drawing.current = true;
    hasInk.current = true;
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
    const p = pos(e);
    ctx.beginPath();
    ctx.moveTo(p.x, p.y);
  };
  const move = (e: React.PointerEvent) => {
    if (!drawing.current) return;
    const ctx = ref.current?.getContext("2d");
    if (!ctx) return;
    const p = pos(e);
    ctx.lineWidth = 3.2;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.strokeStyle = "#1f2937";
    ctx.lineTo(p.x, p.y);
    ctx.stroke();
  };
  const up = () => { drawing.current = false; };

  const use = () => {
    const c = ref.current;
    if (!c || !hasInk.current) { toast("⚠ Draw your signature first."); return; }
    onDone({ type: "draw", dataUrl: c.toDataURL("image/png"), w: c.width, h: c.height });
  };

  return (
    <div className="space-y-2">
      <canvas
        ref={ref}
        width={560}
        height={200}
        className="w-full touch-none rounded-lg border-2 border-dashed border-[var(--line)] bg-white"
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={up}
        aria-label="Signature drawing pad"
      />
      <div className="flex gap-2">
        <button type="button" className="btn btn-ghost px-3 py-1.5 text-xs" onClick={() => {
          const c = ref.current;
          c?.getContext("2d")?.clearRect(0, 0, c.width, c.height);
          hasInk.current = false;
        }}>Clear</button>
        <button type="button" className="btn btn-primary px-4 py-1.5 text-xs" onClick={use}>
          <Stamp size={13} className="mr-1 inline" /> Use this signature
        </button>
      </div>
    </div>
  );
}

function SigTypePad({ onDone }: { onDone: (s: SigSource) => void }) {
  const [text, setText] = useState("");
  const [font, setFont] = useState("script");

  const use = () => {
    const t = text.trim();
    if (!t) { toast("⚠ Type your name first."); return; }
    const c = document.createElement("canvas");
    c.width = 640; c.height = 200;
    const ctx = c.getContext("2d")!;
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, c.width, c.height);
    const families: Record<string, string> = {
      script: "'Brush Script MT','Segoe Script',cursive",
      serif: "Georgia,'Times New Roman',serif",
      sans: "Arial,Helvetica,sans-serif",
    };
    ctx.fillStyle = "#1a3a8f";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    let size = 84;
    ctx.font = `italic ${size}px ${families[font]}`;
    while (ctx.measureText(t).width > c.width - 60 && size > 20) {
      size -= 4;
      ctx.font = `italic ${size}px ${families[font]}`;
    }
    ctx.fillText(t, c.width / 2, c.height / 2 + 6);
    onDone({ type: "type", dataUrl: c.toDataURL("image/png"), w: c.width, h: c.height });
  };

  return (
    <div className="space-y-2">
      <input
        className="input w-full"
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder="Type your full name"
        aria-label="Signature name"
      />
      <div className="flex gap-2">
        <select className="input" value={font} onChange={(e) => setFont(e.target.value)} aria-label="Signature font">
          <option value="script">Script</option>
          <option value="serif">Serif italic</option>
          <option value="sans">Sans-serif</option>
        </select>
        <button type="button" className="btn btn-primary flex-1 px-4 py-2 text-xs" onClick={use}>
          <Type size={13} className="mr-1 inline" /> Use typed signature
        </button>
      </div>
      {text.trim() && (
        <p
          className="rounded-lg border border-[var(--line)] bg-white px-4 py-3 text-center text-4xl text-[#1a3a8f]"
          style={{
            fontFamily: font === "script" ? "'Brush Script MT','Segoe Script',cursive" : font === "serif" ? "Georgia,serif" : "Arial,sans-serif",
            fontStyle: "italic",
          }}
        >
          {text}
        </p>
      )}
    </div>
  );
}

function SigImagePad({ onDone }: { onDone: (s: SigSource) => void }) {
  const pick = async (files: File[]) => {
    const f = files[0];
    if (!f || !f.type.startsWith("image/")) { toast("⚠ Please choose an image file."); return; }
    const url = URL.createObjectURL(f);
    const img = new Image();
    try {
      img.src = url;
      await img.decode();
      const scale = Math.min(1, 800 / img.naturalWidth);
      const w = Math.round(img.naturalWidth * scale);
      const h = Math.round(img.naturalHeight * scale);
      const c = document.createElement("canvas");
      c.width = w; c.height = h;
      const ctx = c.getContext("2d")!;
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, w, h);
      ctx.drawImage(img, 0, 0, w, h);
      URL.revokeObjectURL(url);
      onDone({ type: "image", dataUrl: c.toDataURL("image/png"), w, h });
    } catch {
      URL.revokeObjectURL(url);
      toast("⚠ That image couldn't be read.");
    }
  };
  return (
    <UploadZone
      accept={{ "image/png": [".png"], "image/jpeg": [".jpg", ".jpeg"], "image/webp": [".webp"] }}
      multiple={false}
      onFiles={(fs) => void pick(fs)}
      title="Upload signature image"
      subtitle="PNG with transparency works best"
      compact
    />
  );
}

/* ---------------- main tool ---------------- */

export function SignTool() {
  const [file, setFile] = useState<PdfFile | null>(null);
  const [pages, setPages] = useState<PageInfo[] | null>(null);
  const [pageIdx, setPageIdx] = useState(0);
  const [sig, setSig] = useState<SigSource | null>(null);
  const [tab, setTab] = useState<"draw" | "type" | "image">("draw");
  const [placements, setPlacements] = useState<Placement[]>([]);
  const [selId, setSelId] = useState<number | null>(null);
  const dragRef = useRef<{ id: number; mode: "move" | "resize" } | null>(null);
  const nextId = useRef(1);
  const { progress, result, setResult, busy, run, reset } = useProcessor();

  const addFile = useCallback(async (fs: File[]) => {
    const f = fs.find((x) => x.type === "application/pdf" || /\.pdf$/i.test(x.name));
    if (!f) { toast("⚠ Please drop a PDF file."); return; }
    const pf: PdfFile = { id: 1, name: f.name, size: f.size, buf: await f.arrayBuffer() };
    setFile(pf);
    setResult(null);
    setPlacements([]);
    setSelId(null);
    setSig(null);
    setPages(null);
    try {
      const { ensurePdfWorker, loadPdfDocument } = await import("@/lib/pdf-view");
      ensurePdfWorker();
      const pdf = await loadPdfDocument(new Uint8Array(pf.buf.slice(0)));
      const out: PageInfo[] = [];
      try {
      for (let i = 1; i <= pdf.numPages; i++) {
        const page = await pdf.getPage(i);
        const v1 = page.getViewport({ scale: 1 });
        const vp = page.getViewport({ scale: PREVIEW_SCALE });
        const c = document.createElement("canvas");
        c.width = vp.width; c.height = vp.height;
        await page.render({ canvasContext: c.getContext("2d")!, viewport: vp }).promise;
        out.push({ num: i, url: c.toDataURL("image/png"), wPt: v1.width, hPt: v1.height });
        page.cleanup();
      }
      } finally { await pdf.destroy(); }
      setPages(out);
      setPageIdx(0);
    } catch {
      toast("⚠ Could not read that PDF — it may be corrupted or password-protected.");
      setFile(null);
    }
  }, [setResult]);

  const pageAspect = pages?.[pageIdx] ? pages[pageIdx].hPt / pages[pageIdx].wPt : 1;

  const addPlacement = () => {
    if (!sig || !pages?.length) return;
    const aspect = sig.h / sig.w;
    const wFrac = 0.26;
    const id = nextId.current++;
    setPlacements((ps) => [...ps, {
      id,
      page: pageIdx,
      dataUrl: sig.dataUrl,
      sigAspect: aspect,
      cx: 0.5, cy: 0.85,
      wFrac,
      hFrac: wFrac * (aspect / pageAspect),
    }]);
    setSelId(id);
    toast(`📍 Signature placed on page ${pageIdx + 1} — drag it into position.`);
  };

  const pageBoxRef = useRef<HTMLDivElement>(null);

  const startDrag = (e: React.PointerEvent, p: Placement, mode: "move" | "resize") => {
    e.preventDefault();
    e.stopPropagation();
    setSelId(p.id);
    dragRef.current = { id: p.id, mode };
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  };

  const onDragMove = (e: React.PointerEvent) => {
    const d = dragRef.current;
    const box = pageBoxRef.current;
    if (!d || !box) return;
    const r = box.getBoundingClientRect();
    if (r.width === 0) return;
    const nx = (e.clientX - r.left) / r.width;
    const ny = (e.clientY - r.top) / r.height;
    const p = placements.find((x) => x.id === d.id);
    if (!p) return;
    if (d.mode === "move") {
      setPlacements((ps) => ps.map((x) =>
        x.id === d.id ? { ...x, cx: Math.min(1, Math.max(0, nx)), cy: Math.min(1, Math.max(0, ny)) } : x));
    } else {
      const wFrac = Math.min(0.9, Math.max(0.03, nx));
      setPlacements((ps) => ps.map((x) =>
        x.id === d.id ? { ...x, wFrac, hFrac: wFrac * (x.sigAspect / pageAspect) } : x));
    }
  };
  const endDrag = () => { dragRef.current = null; };

  const removePlacement = (id: number) => {
    setPlacements((ps) => ps.filter((p) => p.id !== id));
    if (selId === id) setSelId(null);
  };

  const process = () => run(async (setP) => {
    if (!file || !placements.length || !pages) return;
    const { PDFDocument } = await import("@/lib/pdf-doc");
    setP(15, "Loading PDF…");
    const doc = await PDFDocument.load(new Uint8Array(file.buf), { ignoreEncryption: true });
    // embed each unique signature once
    const sigImages = new Map<string, Awaited<ReturnType<PDFDocument["embedPng"]>>>();
    for (const p of placements) {
      if (sigImages.has(p.dataUrl)) continue;
      const bin = atob(p.dataUrl.split(",")[1]);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      sigImages.set(p.dataUrl, await doc.embedPng(bytes));
    }
    for (let i = 0; i < placements.length; i++) {
      const p = placements[i];
      const pg = pages[p.page];
      const pdfPage = doc.getPage(p.page);
      const img = sigImages.get(p.dataUrl)!;
      const w = p.wFrac * pg.wPt;
      const h = p.hFrac * pg.hPt;
      // fractions are center-based; pdf-lib origin is bottom-left
      const x = (p.cx - p.wFrac / 2) * pg.wPt;
      const y = (1 - (p.cy + p.hFrac / 2)) * pg.hPt;
      pdfPage.drawImage(img, { x, y, width: w, height: h });
      setP(15 + ((i + 1) / placements.length) * 75, `Stamping signature ${i + 1}/${placements.length}…`);
      await new Promise((r) => setTimeout(r, 10));
    }
    setP(95, "Saving…");
    const bytes = await doc.save();
    setResult({
      blob: new Blob([bytes as BlobPart], { type: "application/pdf" }),
      name: `${baseName(file.name)}_signed.pdf`,
      meta: `${placements.length} signature${placements.length === 1 ? "" : "s"} · visual electronic signature`,
    });
  });

  const clearAll = () => {
    setFile(null); setPages(null); setPlacements([]); setSelId(null); setSig(null); reset();
  };

  return (
    <Shell
      upload={
        !file ? (
          <UploadZone
            accept={PDF_ACCEPT}
            multiple={false}
            onFiles={addFile}
            title="Drop a PDF here"
            subtitle="Sign it with a drawn, typed or uploaded signature"
          />
        ) : pages ? (
          <div className="card flex flex-wrap items-center gap-3 p-4">
            <FileText size={18} className="text-[var(--primary)]" />
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold">{file.name}</p>
              <p className="text-xs text-[var(--muted)]">{fmtSize(file.size)} · {pages.length} page{pages.length === 1 ? "" : "s"} · {placements.length} signature{placements.length === 1 ? "" : "s"} placed</p>
            </div>
            <button type="button" className="btn btn-ghost px-3.5 py-2 text-xs" onClick={clearAll}>Start over</button>
          </div>
        ) : (
          <p className="text-sm text-[var(--muted)]">Rendering pages…</p>
        )
      }
      preview={pages && (
        <div className="grid gap-4 lg:grid-cols-[1fr_300px]">
          {/* page preview + placements */}
          <div className="card space-y-3 p-4">
            <div className="flex flex-wrap items-center gap-2">
              <SectionLabel>Page</SectionLabel>
              <div className="flex flex-wrap gap-1">
                {pages.slice(0, 30).map((p, i) => (
                  <button
                    key={p.num}
                    type="button"
                    onClick={() => setPageIdx(i)}
                    className={cn("btn px-2.5 py-1 text-xs", i === pageIdx ? "btn-primary" : "btn-ghost")}
                    aria-label={`Preview page ${p.num}`}
                  >
                    {p.num}
                  </button>
                ))}
                {pages.length > 30 && <span className="self-center text-xs text-[var(--muted)]">+{pages.length - 30} more</span>}
              </div>
            </div>
            <div
              ref={pageBoxRef}
              data-page-box
              className="relative mx-auto w-full max-w-[560px] select-none"
              onPointerMove={onDragMove}
              onPointerUp={endDrag}
              onPointerLeave={endDrag}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={pages[pageIdx].url} alt={`Page ${pageIdx + 1}`} className="w-full rounded-lg shadow" draggable={false} />
              {placements.filter((p) => p.page === pageIdx).map((p) => (
                <div
                  key={p.id}
                  role="button"
                  tabIndex={0}
                  aria-label={`Signature on page ${p.page + 1}`}
                  className={cn(
                    "absolute cursor-move touch-none rounded border-2",
                    selId === p.id ? "border-[var(--primary)]" : "border-transparent hover:border-[var(--primary)]/60"
                  )}
                  style={{
                    left: `${(p.cx - p.wFrac / 2) * 100}%`,
                    top: `${(p.cy - p.hFrac / 2) * 100}%`,
                    width: `${p.wFrac * 100}%`,
                    height: `${p.hFrac * 100}%`,
                  }}
                  onPointerDown={(e) => startDrag(e, p, "move")}
                  onKeyDown={(e) => { if (e.key === "Delete" || e.key === "Backspace") removePlacement(p.id); }}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={p.dataUrl} alt="" className="h-full w-full object-fill" draggable={false} />
                  {selId === p.id && (
                    <div
                      role="button"
                      aria-label="Resize signature"
                      className="absolute -bottom-1.5 -right-1.5 h-4 w-4 cursor-nwse-resize rounded-full border-2 border-white bg-[var(--primary)] shadow"
                      onPointerDown={(e) => startDrag(e, p, "resize")}
                    />
                  )}
                </div>
              ))}
            </div>
            <p className="text-xs text-[var(--muted)]">
              Drag a signature to move it · drag the corner dot to resize · Delete key removes the selected one.
            </p>
          </div>

          {/* signature creator */}
          <div className="card space-y-4 p-5">
            <SectionLabel>Your signature</SectionLabel>
            <div className="flex gap-1.5">
              {([["draw", "Draw", PenLine], ["type", "Type", Type], ["image", "Image", ImagePlus]] as const).map(([k, l, Icon]) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => setTab(k)}
                  className={cn("btn flex flex-1 items-center justify-center gap-1 px-2 py-2 text-xs", tab === k ? "btn-primary" : "btn-soft")}
                >
                  <Icon size={13} /> {l}
                </button>
              ))}
            </div>
            {tab === "draw" && <SigDrawPad onDone={setSig} />}
            {tab === "type" && <SigTypePad onDone={setSig} />}
            {tab === "image" && <SigImagePad onDone={setSig} />}

            {sig && (
              <div className="space-y-2 rounded-lg border border-[var(--line)] bg-[var(--surface)] p-3">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={sig.dataUrl} alt="Your signature" className="max-h-20 w-auto" />
                <p className="text-xs text-[var(--muted)]">
                  {sig.type === "draw" ? "Drawn" : sig.type === "type" ? "Typed" : "Image"} signature ready —
                  place it on page {pageIdx + 1}.
                </p>
                <button type="button" className="btn btn-primary w-full px-4 py-2 text-xs" onClick={addPlacement}>
                  <Stamp size={13} className="mr-1 inline" /> Place on page {pageIdx + 1}
                </button>
              </div>
            )}

            {placements.length > 0 && (
              <div>
                <SectionLabel>Placed ({placements.length})</SectionLabel>
                <ul className="space-y-1.5">
                  {placements.map((p) => (
                    <li key={p.id} className="flex items-center gap-2 rounded-lg border border-[var(--line)] px-2.5 py-1.5 text-xs">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={p.dataUrl} alt="" className="h-5 w-auto rounded-sm bg-white" />
                      <span className="text-[var(--muted)]">Page {p.page + 1}</span>
                      <button
                        type="button"
                        className="ml-auto text-[var(--muted)] hover:text-red-500"
                        onClick={() => removePlacement(p.id)}
                        aria-label={`Remove signature on page ${p.page + 1}`}
                      >
                        <Trash2 size={13} />
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            <div className="flex items-start gap-2 rounded-lg bg-[rgba(var(--primary-rgb),0.08)] p-3 text-xs text-[var(--muted)]">
              <AlertTriangle size={14} className="mt-0.5 shrink-0 text-[var(--primary)]" />
              This adds a <strong>visual electronic signature</strong> — it is not a qualified digital
              certificate and does not provide cryptographic identity verification.
            </div>
          </div>
        </div>
      )}
      action={{
        label: "Apply signatures",
        disabled: !file || !placements.length,
        busy,
        onClick: process,
      }}
      progress={progress}
      result={result}
      onReset={clearAll}
    />
  );
}
