"use client";

import { useState, useCallback, useRef, useEffect } from "react";
import type { PDFDocument } from "@/lib/pdf-doc";
import { UploadZone } from "@/components/upload-zone";
import { ProcessingProgress } from "@/components/processing-progress";
import { ResultCard } from "@/components/result-card";
import { toast } from "@/lib/toast";
import { fmtSize, IMG_ALL_ACCEPT } from "@/lib/utils";
import { useProcessor, PdfFileList, SectionLabel, type PdfFile, type Progress } from "./shared";

const tick = () => new Promise((r) => setTimeout(r, 25));

interface ImgItem {
  id: number;
  name: string;
  size: number;
  type: string;
  buf: ArrayBuffer;
  url: string;
  rot: number;
  w: number;
  h: number;
}

function imgFormat(im: { type: string; name: string }): "jpg" | "png" | "webp" {
  const t = (im.type || "").toLowerCase(), n = (im.name || "").toLowerCase();
  if (t.includes("png") || n.endsWith(".png")) return "png";
  if (t.includes("webp") || n.endsWith(".webp")) return "webp";
  return "jpg";
}

// Declared pixel dimensions from PNG IHDR / JPEG SOF headers (null if unknown format)
function headerDims(buf: ArrayBuffer): { w: number; h: number } | null {
  const b = new Uint8Array(buf);
  if (b.length > 24 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) {
    const v = new DataView(buf);
    return { w: v.getUint32(16), h: v.getUint32(20) };
  }
  if (b.length > 4 && b[0] === 0xff && b[1] === 0xd8) {
    const v = new DataView(buf);
    let i = 2;
    while (i + 9 < b.length) {
      if (b[i] !== 0xff) { i++; continue; }
      const marker = b[i + 1];
      if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
        return { h: v.getUint16(i + 5), w: v.getUint16(i + 7) };
      }
      i += 2 + ((b[i + 2] << 8) | b[i + 3]);
    }
  }
  return null;
}

// File-structure integrity: PNG must end with an IEND chunk, JPEG with an EOI
// marker, WebP's RIFF header must declare a size the file actually contains.
function isTruncatedImage(buf: ArrayBuffer): boolean {
  const b = new Uint8Array(buf);
  const n = b.length;
  const isPng = n > 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47;
  const isJpg = n > 4 && b[0] === 0xff && b[1] === 0xd8;
  const isWebp = n > 12 && b[0] === 0x52 && b[1] === 0x49 && b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50;
  if (isPng) return !(b[n - 8] === 0x49 && b[n - 7] === 0x45 && b[n - 6] === 0x4e && b[n - 5] === 0x44); // 'IEND'
  if (isJpg) { for (let i = n - 2; i >= Math.max(0, n - 8); i--) if (b[i] === 0xff && b[i + 1] === 0xd9) return false; return true; }
  if (isWebp) return new DataView(buf).getUint32(4, true) + 8 > n;
  return false; // unknown format — rely on decode checks only
}

// True when decode failed, the file is truncated, or decode produced a
// degenerate image that the file header says should be larger
function isCorruptImage(dims: { w: number; h: number }, buf: ArrayBuffer): boolean {
  if (dims.w === 0 || dims.h === 0) return true;
  if (isTruncatedImage(buf)) return true;
  const hd = headerDims(buf);
  if (hd && (dims.w <= 2 || dims.h <= 2) && (hd.w > dims.w || hd.h > dims.h)) return true;
  return false;
}

async function loadDims(buf: ArrayBuffer, type: string): Promise<{ w: number; h: number }> {
  const url = URL.createObjectURL(new Blob([buf], { type: type || "application/octet-stream" }));
  try {
    const el = new Image();
    el.src = url;
    await el.decode();
    return { w: el.naturalWidth, h: el.naturalHeight };
  } finally { URL.revokeObjectURL(url); }
}

function rasterize(imgEl: HTMLImageElement, w: number, h: number, rot: number, mime: string, quality?: number) {
  return new Promise<Uint8Array>((resolve, reject) => {
    const swap = rot % 180 !== 0;
    const c = document.createElement("canvas");
    c.width = swap ? h : w; c.height = swap ? w : h;
    const ctx = c.getContext("2d")!;
    if (mime === "image/jpeg") { ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, c.width, c.height); }
    ctx.translate(c.width / 2, c.height / 2);
    ctx.rotate((rot * Math.PI) / 180);
    ctx.drawImage(imgEl, -w / 2, -h / 2, w, h);
    c.toBlob((b) => {
      if (!b) return reject(new Error("encode failed"));
      b.arrayBuffer().then((ab) => resolve(new Uint8Array(ab))).catch(reject);
    }, mime, quality);
  });
}

/* ============================================================
   JPG TO PDF (simple)
   ============================================================ */
export function JpgToPdfTool() {
  const [images, setImages] = useState<ImgItem[]>([]);
  const [margin, setMargin] = useState("36");
  const seq = useRef(0);
  const alive = useRef(false);
  const ownedUrls = useRef(new Set<string>());
  const { progress, result, setResult, busy, run, reset } = useProcessor();

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      for (const url of ownedUrls.current) URL.revokeObjectURL(url);
      ownedUrls.current.clear();
    };
  }, []);

  const addFiles = useCallback(async (fs: File[]) => {
    const imgs = fs.filter((f) => /^image\/(jpe?g|png|webp)$/.test(f.type) || /\.(jpe?g|png|webp)$/i.test(f.name));
    if (!imgs.length) { toast("⚠ Please drop JPG, PNG or WEBP images."); return; }
    const items: ImgItem[] = [];
    let bad = 0;
    for (const f of imgs) {
      const buf = await f.arrayBuffer();
      const dims = await loadDims(buf, f.type).catch(() => ({ w: 0, h: 0 }));
      if (!alive.current) return;
      if (isCorruptImage(dims, buf)) { bad++; continue; }
      const url = URL.createObjectURL(f);
      ownedUrls.current.add(url);
      items.push({ id: ++seq.current, name: f.name, size: f.size, type: f.type, buf, url, rot: 0, w: dims.w, h: dims.h });
    }
    if (bad) toast(`⚠ ${bad} image${bad > 1 ? "s" : ""} skipped — file${bad > 1 ? "s are" : " is"} corrupted or unreadable.`);
    if (items.length) setImages((p) => [...p, ...items]);
  }, []);

  const move = (id: number, dir: -1 | 1) => setImages((p) => {
    const i = p.findIndex((x) => x.id === id), j = i + dir;
    if (i < 0 || j < 0 || j >= p.length) return p;
    const n = [...p]; [n[i], n[j]] = [n[j], n[i]];
    return n;
  });

  const remove = (id: number) => setImages((p) => {
    const im = p.find((x) => x.id === id);
    if (im && ownedUrls.current.delete(im.url)) URL.revokeObjectURL(im.url);
    return p.filter((x) => x.id !== id);
  });

  const process = () => run(async (setP) => {
    const { PDFDocument } = await import("@/lib/pdf-doc");
    const doc = await PDFDocument.create();
    const m = +margin;
    for (let i = 0; i < images.length; i++) {
      setP((i / images.length) * 90, `Embedding ${images[i].name}…`);
      const im = images[i];
      let image, wPx = im.w, hPx = im.h;
      if (imgFormat(im) === "webp") {
        // pdf-lib can't embed WebP — rasterize to PNG via canvas
        const el = new Image(); el.src = im.url; await el.decode();
        wPx = wPx || el.naturalWidth; hPx = hPx || el.naturalHeight;
        const px = await rasterize(el, wPx, hPx, 0, "image/png");
        image = await doc.embedPng(px);
      } else {
        image = imgFormat(im) === "png"
          ? await doc.embedPng(new Uint8Array(im.buf))
          : await doc.embedJpg(new Uint8Array(im.buf));
      }
      const pw = Math.max(wPx * 0.75 + m * 2, 100);
      const ph = Math.max(hPx * 0.75 + m * 2, 100);
      const page = doc.addPage([pw, ph]);
      page.drawImage(image, { x: m, y: m, width: pw - 2 * m, height: ph - 2 * m });
      await tick();
    }
    setP(95, "Saving…");
    const bytes = await doc.save();
    setResult({ blob: new Blob([bytes as BlobPart], { type: "application/pdf" }), name: "toolqube-images.pdf", meta: `${images.length} image(s) → PDF` });
  });

  return (
    <ImageToolShell
      accept={IMG_ALL_ACCEPT}
      acceptNote="JPG, JPEG, PNG and WEBP"
      images={images} onFiles={addFiles} onMove={move} onRemove={remove}
      onClearAll={() => setImages((p) => { p.forEach((i) => { if (ownedUrls.current.delete(i.url)) URL.revokeObjectURL(i.url); }); return []; })}
      options={
        <div className="space-y-2">
          <SectionLabel>Page margin</SectionLabel>
          <div className="flex flex-wrap gap-2">
            {([["0", "None"], ["18", "Small"], ["36", "Medium"], ["72", "Large"]] as const).map(([v, l]) => (
              <button key={v} onClick={() => setMargin(v)} className={`btn px-4 py-2 text-sm ${margin === v ? "btn-primary" : "btn-soft"}`}>{l}</button>
            ))}
          </div>
        </div>
      }
      action={{ label: "Convert to PDF", disabled: images.length === 0, busy, onClick: process }}
      progress={progress} result={result} onReset={reset}
    />
  );
}

/* ============================================================
   IMAGE TO PDF (full)
   ============================================================ */
const PAGE_SIZES: Record<string, [number, number]> = {
  a4: [595.28, 841.89], a3: [841.89, 1190.55], letter: [612, 792], legal: [612, 1008],
};
const MARGINS: Record<string, number> = { none: 0, small: 36, medium: 72, large: 108 };
const PT = 0.75;

export function ImageToPdfTool() {
  const [images, setImages] = useState<ImgItem[]>([]);
  const [cfg, setCfg] = useState({ pageSize: "a4", orientation: "auto", scaling: "fit", margin: "medium", quality: "high", perPage: true });
  const [dragIdx, setDragIdx] = useState<number | null>(null);
  const seq = useRef(0);
  const alive = useRef(false);
  const ownedUrls = useRef(new Set<string>());
  const { progress, result, setResult, busy, run, reset } = useProcessor();

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      for (const url of ownedUrls.current) URL.revokeObjectURL(url);
      ownedUrls.current.clear();
    };
  }, []);

  const addFiles = useCallback(async (fs: File[]) => {
    const imgs = fs.filter((f) => IMG_ALL_ACCEPT[f.type as keyof typeof IMG_ALL_ACCEPT] || /\.(jpe?g|png|webp)$/i.test(f.name));
    if (!imgs.length) { toast("⚠ Supported: JPG, JPEG, PNG, WEBP."); return; }
    const items: ImgItem[] = [];
    let bad = 0;
    for (const f of imgs) {
      const buf = await f.arrayBuffer();
      const dims = await loadDims(buf, f.type).catch(() => ({ w: 0, h: 0 }));
      if (!alive.current) return;
      if (isCorruptImage(dims, buf)) { bad++; continue; }
      const url = URL.createObjectURL(f);
      ownedUrls.current.add(url);
      items.push({ id: ++seq.current, name: f.name, size: f.size, type: f.type, buf, url, rot: 0, w: dims.w, h: dims.h });
    }
    if (bad) toast(`⚠ ${bad} image${bad > 1 ? "s" : ""} skipped — file${bad > 1 ? "s are" : " is"} corrupted or unreadable.`);
    if (items.length) setImages((p) => [...p, ...items]);
  }, []);

  const remove = (id: number) => setImages((p) => {
    const im = p.find((x) => x.id === id);
    if (im && ownedUrls.current.delete(im.url)) URL.revokeObjectURL(im.url);
    return p.filter((x) => x.id !== id);
  });

  const rotate = (id: number) => setImages((p) => p.map((x) => x.id === id ? { ...x, rot: (x.rot + 90) % 360 } : x));

  const reorder = (from: number, to: number) => setImages((p) => {
    if (from === to) return p;
    const n = [...p]; const [m] = n.splice(from, 1); n.splice(to, 0, m); return n;
  });

  async function embedImage(doc: PDFDocument, im: ImgItem) {
    const fmt = imgFormat(im);
    const needRaster = fmt === "webp" || im.rot !== 0 || (fmt === "jpg" && cfg.quality === "standard");
    if (!needRaster) {
      const bytes = new Uint8Array(im.buf);
      const image = fmt === "png" ? await doc.embedPng(bytes) : await doc.embedJpg(bytes);
      return { image, wPx: im.w, hPx: im.h };
    }
    const el = new Image(); el.src = im.url; await el.decode();
    const high = cfg.quality === "high";
    let mime: string, q: number | undefined;
    if (fmt === "png") mime = "image/png";
    else if (fmt === "webp") { mime = high ? "image/png" : "image/jpeg"; q = high ? undefined : 0.85; }
    else { mime = "image/jpeg"; q = high ? 0.95 : 0.85; }
    const bytes = await rasterize(el, im.w, im.h, im.rot, mime, q);
    const image = mime === "image/png" ? await doc.embedPng(bytes) : await doc.embedJpg(bytes);
    const swap = im.rot % 180 !== 0;
    return { image, wPx: swap ? im.h : im.w, hPx: swap ? im.w : im.h };
  }

  const effDims = (im: ImgItem) => im.rot % 180 ? { w: im.h, h: im.w } : { w: im.w, h: im.h };

  const process = () => run(async (setP) => {
    const { PDFDocument } = await import("@/lib/pdf-doc");
    const doc = await PDFDocument.create();
    const entries: ({ image: import("pdf-lib").PDFImage; wPx: number; hPx: number } & { im: ImgItem })[] = [];
    for (let i = 0; i < images.length; i++) {
      setP(4 + (i / images.length) * 55, `Embedding ${images[i].name}…`);
      entries.push({ ...(await embedImage(doc, images[i])), im: images[i] });
      await tick();
    }
    const m = MARGINS[cfg.margin];
    const groups: typeof entries[] = cfg.perPage ? entries.map((e) => [e]) : [];
    if (!cfg.perPage) for (let i = 0; i < entries.length; i += 4) groups.push(entries.slice(i, i + 4));

    for (let g = 0; g < groups.length; g++) {
      setP(66 + (g / groups.length) * 26, `Laying out page ${g + 1}/${groups.length}…`);
      const grp = groups[g];
      const d0 = { w: grp[0].wPx, h: grp[0].hPx };
      let pw: number, ph: number;
      if (cfg.pageSize === "fit") { pw = d0.w * PT + m * 2; ph = d0.h * PT + m * 2; }
      else {
        [pw, ph] = PAGE_SIZES[cfg.pageSize];
        const landscape = cfg.orientation === "landscape" || (cfg.orientation === "auto" && grp.length === 1 && d0.w > d0.h);
        if (landscape && pw < ph) [pw, ph] = [ph, pw];
        if (cfg.orientation === "portrait" && pw > ph) [pw, ph] = [ph, pw];
      }
      const page = doc.addPage([pw, ph]);
      const ax = m, ay = m, aw = pw - 2 * m, ah = ph - 2 * m;
      const draw = (e: (typeof entries)[0], x: number, y: number, w: number, h: number, forceFit = false) => {
        let k: number;
        if (forceFit || cfg.scaling === "fit") k = Math.min(w / e.wPx, h / e.hPx);
        else if (cfg.scaling === "original") k = PT;
        else k = Math.max(w / e.wPx, h / e.hPx);
        const dw = e.wPx * k, dh = e.hPx * k;
        page.drawImage(e.image, { x: x + (w - dw) / 2, y: y + (h - dh) / 2, width: dw, height: dh });
      };
      if (grp.length === 1) draw(grp[0], ax, ay, aw, ah);
      else {
        const cols = Math.ceil(Math.sqrt(grp.length));
        const rows = Math.ceil(grp.length / cols);
        const cw = aw / cols, ch = ah / rows;
        grp.forEach((e, i) => {
          const cx = ax + (i % cols) * cw;
          const cy = ay + (rows - 1 - Math.floor(i / cols)) * ch;
          draw(e, cx + 6, cy + 6, cw - 12, ch - 12, true);
        });
      }
      await tick();
    }
    setP(95, "Saving PDF…");
    const bytes = await doc.save();
    setResult({ blob: new Blob([bytes as BlobPart], { type: "application/pdf" }), name: "toolqube-images-grid.pdf", meta: `${images.length} image(s) → ${groups.length} page(s)` });
  });

  const sel = <K extends keyof typeof cfg>(k: K, v: (typeof cfg)[K]) => setCfg((c) => ({ ...c, [k]: v }));

  return (
    <ImageToolShell
      accept={IMG_ALL_ACCEPT}
      acceptNote="JPG · JPEG · PNG · WEBP"
      images={images} onFiles={addFiles} onRemove={remove}
      onClearAll={() => setImages((p) => { p.forEach((i) => { if (ownedUrls.current.delete(i.url)) URL.revokeObjectURL(i.url); }); return []; })}
      renderThumb={(im, i) => (
        <div
          draggable
          onDragStart={() => setDragIdx(i)}
          onDragOver={(e) => e.preventDefault()}
          onDrop={() => { if (dragIdx !== null) reorder(dragIdx, i); setDragIdx(null); }}
          onDragEnd={() => setDragIdx(null)}
          className={`card overflow-hidden ${dragIdx === i ? "ring-2 ring-[var(--primary)]" : ""}`}
        >
          <div className="grid h-28 place-items-center bg-[repeating-conic-gradient(rgba(var(--ink-rgb),0.05)_0%_25%,transparent_0%_50%)_0_0/18px_18px,var(--elevated)] p-2">
            <img src={im.url} alt={im.name} className="max-h-full max-w-full object-contain" style={{ transform: `rotate(${im.rot}deg)` }} />
          </div>
          <div className="px-3 py-2">
            <p className="truncate text-xs font-semibold">{im.name}</p>
            <p className="text-[10px] text-[var(--muted)]">{effDims(im).w}×{effDims(im).h}px · {fmtSize(im.size)}</p>
          </div>
          <div className="flex gap-1 border-t border-[var(--line)] p-2">
            <button className="flex-1 rounded-md border border-[var(--line)] py-1 text-[10px] font-bold text-[var(--muted)] hover:text-[var(--primary)]" onClick={() => rotate(im.id)}>⟳ rotate</button>
            <button className="flex-1 rounded-md border border-[var(--line)] py-1 text-[10px] font-bold text-[var(--muted)] hover:text-[var(--primary)]" onClick={() => remove(im.id)}>✕ remove</button>
          </div>
        </div>
      )}
      options={
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {([
            ["pageSize", "Page size", [["a4","A4"],["a3","A3"],["letter","Letter"],["legal","Legal"],["fit","Fit to image"]]],
            ["orientation", "Orientation", [["auto","Auto"],["portrait","Portrait"],["landscape","Landscape"]]],
            ["scaling", "Scaling", [["fit","Fit to page"],["cover","Fill page"],["original","Original size"]]],
            ["margin", "Margin", [["none","None"],["small","Small"],["medium","Medium"],["large","Large"]]],
            ["quality", "Quality", [["high","High"],["standard","Standard"]]],
          ] as const).map(([key, label, opts]) => (
            <div key={key} className="space-y-2">
              <SectionLabel>{label}</SectionLabel>
              <select className="input" value={cfg[key]} onChange={(e) => sel(key, e.target.value as never)}>
                {opts.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
              </select>
            </div>
          ))}
          <div className="space-y-2">
            <SectionLabel>Layout</SectionLabel>
            <div className="flex gap-2">
              <button onClick={() => sel("perPage", true)} className={`btn px-3 py-2 text-xs ${cfg.perPage ? "btn-primary" : "btn-soft"}`}>Each own page</button>
              <button onClick={() => sel("perPage", false)} className={`btn px-3 py-2 text-xs ${!cfg.perPage ? "btn-primary" : "btn-soft"}`}>Pack 4/page</button>
            </div>
          </div>
        </div>
      }
      action={{ label: "Convert to PDF", disabled: images.length === 0, busy, onClick: process }}
      progress={progress} result={result} onReset={reset}
    />
  );
}

/* ============================================================
   shared image shell
   ============================================================ */
function ImageToolShell({ accept, acceptNote, images, onFiles, onMove, onRemove, onClearAll, renderThumb, options, action, progress, result, onReset }: {
  accept: Record<string, string[]>;
  acceptNote?: string;
  images: ImgItem[];
  onFiles: (fs: File[]) => void;
  onMove?: (id: number, dir: -1 | 1) => void;
  onRemove: (id: number) => void;
  onClearAll?: () => void;
  renderThumb?: (im: ImgItem, i: number) => React.ReactNode;
  options?: React.ReactNode;
  action: { label: string; disabled: boolean; busy: boolean; onClick: () => void };
  progress: Progress | null;
  result: { blob: Blob; name: string; meta: string } | null;
  onReset: () => void;
}) {
  return (
    <div className="space-y-6">
      <UploadZone accept={accept} onFiles={onFiles} title="Drop images here" subtitle={acceptNote ? `${acceptNote} — add as many as you like` : undefined} />
      {images.length > 0 && (
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <SectionLabel>{images.length} image(s)</SectionLabel>
            <button className="text-xs font-semibold text-[var(--primary)]" onClick={() => onClearAll ? onClearAll() : images.forEach((i) => URL.revokeObjectURL(i.url))}>Clear all</button>
          </div>
          {renderThumb ? (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">{images.map(renderThumb)}</div>
          ) : (
            <PdfFileList files={images.map((i) => ({ id: i.id, name: i.name, size: i.size, buf: i.buf }))} onRemove={onRemove} onMove={onMove} />
          )}
        </div>
      )}
      {options}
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
