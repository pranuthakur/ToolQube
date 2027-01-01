"use client";

import { PdfSummary, usePdfInfo, takePdf, useLatestRead } from "./pdf-guidance";

import { GuidedInput, InputGuidance } from "./media-guidance";

import { useState, useCallback, useEffect } from "react";
import { loadJSZip } from "@/lib/lazy-deps";
import { UploadZone } from "@/components/upload-zone";
import { toast } from "@/lib/toast";
import { fmtSize, baseName, PDF_ACCEPT, IMG_ACCEPT, downloadBlob } from "@/lib/utils";
import { useProcessor, SectionLabel, type PdfFile } from "./shared";
import { Shell } from "./shell";

const tick = () => new Promise((r) => setTimeout(r, 25));

/* ============================================================
   COMPRESS PDF
   ============================================================ */
export function CompressTool() {
  const [file, setFile] = useState<PdfFile | null>(null);
  const begin = useLatestRead();
  const info = usePdfInfo(file?.buf, true);
  const { progress, result, setResult, busy, run, reset } = useProcessor();

  const addFile = useCallback(async (fs: File[]) => {
    const f = fs.find((x) => x.type === "application/pdf" || /\.pdf$/i.test(x.name));
    if (!f) { toast("⚠ Please drop a PDF file."); return; }
    const current = begin();
    const buf = await f.arrayBuffer();
    if (!current()) return;
    setFile({ id: 1, name: f.name, size: f.size, buf });
    setResult(null);
  }, [setResult]);

  const process = () => run(async (setP) => {
    setP(15, "Parsing PDF…");
    const doc = await takePdf(file!.buf);
    setP(55, "Rebuilding object streams…");
    await tick();
    const bytes = await doc.save({ useObjectStreams: true });
    setP(92, "Saving…");
    const saved = file!.size - bytes.length;
    const pct = file!.size ? Math.round((saved / file!.size) * 100) : 0;
    setResult({
      blob: new Blob([bytes as BlobPart], { type: "application/pdf" }),
      name: `${baseName(file!.name)}_optimized.pdf`,
      meta: `${fmtSize(file!.size)} → ${fmtSize(bytes.length)} (${pct > 0 ? "−" + pct + "%" : "no reduction — already optimal"})`,
    });
  });

  return (
    <Shell
      upload={<UploadZone accept={PDF_ACCEPT} multiple={false} onFiles={addFile} title="Drop a PDF here" subtitle="Lossless rebuild with optimized object streams — may not shrink the file" />}
      preview={file && (
        <><PdfSummary info={info} /><InputGuidance>For scanned documents, reducing image size before creating the PDF can save more space. This tool preserves image quality.</InputGuidance><p className="break-all text-sm">Input: <span className="font-semibold">{file.name}</span> · {fmtSize(file.size)}</p></>
      )}
      action={{ label: "Optimize PDF", disabled: !file, busy, onClick: process }}
      progress={progress} result={result} onReset={reset}
    />
  );
}

/* ============================================================
   PDF TO JPG
   ============================================================ */
interface JpgPage { name: string; url: string }

export function PdfToJpgTool() {
  const [file, setFile] = useState<PdfFile | null>(null);
  const begin = useLatestRead();
  const [scale, setScale] = useState("1.5");
  const [gallery, setGallery] = useState<{ pages: JpgPage[]; zip: Blob; name: string } | null>(null);
  const pages = gallery?.pages;
  const [rendering, setRendering] = useState(false);
  const { progress, busy, run } = useProcessor();

  const addFile = useCallback(async (fs: File[]) => {
    const f = fs.find((x) => x.type === "application/pdf" || /\.pdf$/i.test(x.name));
    if (!f) { toast("⚠ Please drop a PDF file."); return; }
    setGallery(null);
    const current = begin();
    const buf = await f.arrayBuffer();
    if (!current()) return;
    setFile({ id: 1, name: f.name, size: f.size, buf });
  }, []);

  useEffect(() => () => { pages?.forEach((p) => URL.revokeObjectURL(p.url)); }, [pages]);

  const process = () => run(async (setP) => {
    // A previous gallery must not offer stale downloads during re-conversion.
    setGallery(null);
    setRendering(true);
    try {
      const { ensurePdfWorker, loadPdfDocument } = await import("@/lib/pdf-view");
      ensurePdfWorker();
      setP(8, "Opening PDF…");
      const pdf = await loadPdfDocument(new Uint8Array(file!.buf.slice(0)));
      const canvas = document.createElement("canvas");
      const sc = parseFloat(scale);
      const base = baseName(file!.name);
      const out: { name: string; blob: Blob }[] = [];
      try {
        for (let i = 1; i <= pdf.numPages; i++) {
          setP(8 + (i / pdf.numPages) * 85, `Rendering page ${i}/${pdf.numPages}…`);
          const page = await pdf.getPage(i);
          try {
            const vp = page.getViewport({ scale: sc });
            if (canvas.width !== Math.trunc(vp.width)) canvas.width = vp.width;
            if (canvas.height !== Math.trunc(vp.height)) canvas.height = vp.height;
            await page.render({ canvasContext: canvas.getContext("2d")!, viewport: vp }).promise;
            // Async encoding yields to the browser before the next page reuses the canvas.
            const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob(
              (b) => b ? resolve(b) : reject(new Error("render failed")), "image/jpeg", 0.92
            ));
            out.push({ name: `${base}_page-${String(i).padStart(3, "0")}.jpg`, blob });
          } finally { page.cleanup(); }
        }
      } finally {
        canvas.width = canvas.height = 0;
        await pdf.destroy();
      }
      setP(96, "Packaging…");
      const { default: JSZip } = await loadJSZip();
      const zip = new JSZip();
      out.forEach((p) => zip.file(p.name, p.blob));
      const zipBlob = await zip.generateAsync({ type: "blob" });
      setGallery({
        pages: out.map(({ name, blob }) => ({ name, url: URL.createObjectURL(blob) })),
        zip: zipBlob,
        name: `${base}_jpg.zip`,
      });
    } finally { setRendering(false); }
  });

  return (
    <Shell
      upload={<UploadZone accept={PDF_ACCEPT} multiple={false} onFiles={addFile} title="Drop a PDF here" subtitle="Every page becomes a JPG image" />}
      options={file && (
        <div className="space-y-2">
          <SectionLabel>Resolution</SectionLabel>
          <div className="flex flex-wrap gap-2">
            {([["1", "Standard"], ["1.5", "High"], ["2", "Ultra"]] as const).map(([v, l]) => (
              <button key={v} onClick={() => setScale(v)} className={`btn px-4 py-2 text-sm ${scale === v ? "btn-primary" : "btn-soft"}`}>{l}</button>
            ))}
          </div>
        </div>
      )}
      preview={gallery && pages && pages.length > 0 && (
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <SectionLabel>{pages.length} images rendered</SectionLabel>
            <button data-testid="result-download" className="btn btn-soft px-4 py-2 text-xs" onClick={() => downloadBlob(gallery.zip, gallery.name)}>Download all as ZIP</button>
          </div>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
            {pages.map((p, i) => (
              <a key={i} href={p.url} download={p.name} className="card group overflow-hidden">
                <img src={p.url} alt={p.name} className="h-36 w-full object-cover object-top transition-transform duration-300 group-hover:scale-[1.03]" />
                <p className="truncate px-3 py-2 font-mono text-[11px] text-[var(--muted)]">{p.name}</p>
              </a>
            ))}
          </div>
        </div>
      )}
      action={{ label: rendering ? "Rendering…" : "Convert to JPG", disabled: !file || rendering, busy, onClick: process }}
      progress={progress}
      result={null}
      onReset={() => setGallery(null)}
    />
  );
}

/* ============================================================
   WATERMARK PDF
   ============================================================ */
const WM_POSITIONS: Record<string, [number, number]> = {
  "top-left": [0.08, 0.9], "top-center": [0.5, 0.9], "top-right": [0.92, 0.9],
  "center-left": [0.08, 0.5], "center": [0.5, 0.5], "center-right": [0.92, 0.5],
  "bottom-left": [0.08, 0.1], "bottom-center": [0.5, 0.1], "bottom-right": [0.92, 0.1],
};

export function WatermarkTool() {
  const [file, setFile] = useState<PdfFile | null>(null);
  const begin = useLatestRead();
  const info = usePdfInfo(file?.buf, true);
  const [text, setText] = useState("CONFIDENTIAL");
  const [pos, setPos] = useState("center");
  const [opacity, setOpacity] = useState(0.25);
  const [rot, setRot] = useState(-30);
  const [size, setSize] = useState("48");
  const { progress, result, setResult, busy, run, reset } = useProcessor();

  const addFile = useCallback(async (fs: File[]) => {
    const f = fs.find((x) => x.type === "application/pdf" || /\.pdf$/i.test(x.name));
    if (!f) { toast("⚠ Please drop a PDF file."); return; }
    const current = begin();
    const buf = await f.arrayBuffer();
    if (!current()) return;
    setFile({ id: 1, name: f.name, size: f.size, buf });
  }, []);

  const process = () => run(async (setP) => {
    if (!text.trim()) throw new Error("Enter watermark text");
    const { StandardFonts, rgb, degrees } = await import("@/lib/pdf-doc");
    setP(15, "Loading document…");
    const doc = await takePdf(file!.buf);
    const font = await doc.embedFont(StandardFonts.HelveticaBold);
    const [fx, fy] = WM_POSITIONS[pos];
    const pages = doc.getPages();
    for (let i = 0; i < pages.length; i++) {
      setP(15 + (i / pages.length) * 75, `Stamping page ${i + 1}/${pages.length}…`);
      const { width, height } = pages[i].getSize();
      const t = text.trim();
      const w = font.widthOfTextAtSize(t, +size);
      pages[i].drawText(t, {
        x: fx * width - (fx === 0.5 ? w / 2 : fx === 0.08 ? 0 : w),
        y: fy * height - +size / 3,
        size: +size,
        font,
        color: rgb(0.36, 0.29, 0.23),
        opacity,
        rotate: degrees(rot),
      });
      await tick();
    }
    setP(95, "Saving…");
    const bytes = await doc.save();
    setResult({ blob: new Blob([bytes as BlobPart], { type: "application/pdf" }), name: `${baseName(file!.name)}_watermarked.pdf`, meta: `${pages.length} pages stamped` });
  });

  return (
    <Shell
      upload={<UploadZone accept={PDF_ACCEPT} multiple={false} onFiles={addFile} title="Drop a PDF here" subtitle="Your text is stamped locally — nothing uploaded" />}
      preview={file && <><p className="break-all text-sm">Document: <span className="font-semibold">{file.name}</span></p><PdfSummary info={info} /></>}
      options={file && (
        <div className="space-y-5">
          <div className="space-y-2">
            <SectionLabel>Watermark text</SectionLabel>
            <GuidedInput aria-label="Watermark text" error={!text.trim() ? "Enter watermark text." : ""} className="input max-w-sm" value={text} onChange={(e) => setText(e.target.value)} placeholder="e.g. CONFIDENTIAL" />
          </div>
          <div className="space-y-2">
            <SectionLabel>Position</SectionLabel>
            <div className="grid max-w-xs grid-cols-3 gap-1.5">
              {Object.keys(WM_POSITIONS).map((p) => (
                <button key={p} onClick={() => setPos(p)} className={`rounded-lg border px-2 py-1.5 text-[11px] font-semibold ${pos === p ? "border-[var(--primary)] bg-[rgba(var(--primary-rgb),0.12)] text-[var(--primary)]" : "border-[var(--line)] text-[var(--muted)]"}`}>
                  {p.replace("-", " ")}
                </button>
              ))}
            </div>
          </div>
          <div className="grid gap-5 sm:grid-cols-3">
            <label className="space-y-1.5 text-sm">
              <span className="text-[var(--muted)]">Opacity · {Math.round(opacity * 100)}%</span>
              <input type="range" min={0.05} max={0.8} step={0.05} value={opacity} onChange={(e) => setOpacity(+e.target.value)} className="w-full accent-[var(--primary)]" />
            </label>
            <label className="space-y-1.5 text-sm">
              <span className="text-[var(--muted)]">Rotation · {rot}°</span>
              <input type="range" min={-90} max={90} step={5} value={rot} onChange={(e) => setRot(+e.target.value)} className="w-full accent-[var(--primary)]" />
            </label>
            <label className="space-y-1.5 text-sm">
              <span className="text-[var(--muted)]">Size</span>
              <select className="input" value={size} onChange={(e) => setSize(e.target.value)}>
                <option value="28">Small</option><option value="48">Medium</option><option value="72">Large</option><option value="110">XL</option>
              </select>
            </label>
          </div>
        </div>
      )}
      action={{ label: "Add watermark", disabled: !file || !text.trim(), busy, onClick: process }}
      progress={progress} result={result} onReset={reset}
    />
  );
}

/* ============================================================
   PAGE NUMBERS
   ============================================================ */
function fmtNum(n: number, format: string): string {
  if (n <= 0) return String(n);
  if (format === "decimal") return String(n);
  if (format === "lower-alpha" || format === "upper-alpha") {
    // Excel-style bijective base-26: 1→a … 26→z, 27→aa, 52→az, 53→ba, 702→zz, 703→aaa
    let s = "", v = n;
    while (v > 0) { s = String.fromCharCode((v - 1) % 26 + 97) + s; v = Math.floor((v - 1) / 26); }
    return format === "upper-alpha" ? s.toUpperCase() : s;
  }
  const roman = (v: number): string => {
    const t: [number, string][] = [[1000, "M"], [900, "CM"], [500, "D"], [400, "CD"], [100, "C"], [90, "XC"], [50, "L"], [40, "XL"], [10, "X"], [9, "IX"], [5, "V"], [4, "IV"], [1, "I"]];
    let s = "", r = v;
    for (const [k, sym] of t) while (r >= k) { s += sym; r -= k; }
    return s;
  };
  const rv = roman(n);
  return format === "lower-roman" ? rv.toLowerCase() : rv;
}

const PN_POSITIONS: Record<string, [number, number, "left" | "center" | "right"]> = {
  "bottom-left": [0.06, 0.05, "left"], "bottom-center": [0.5, 0.05, "center"], "bottom-right": [0.94, 0.05, "right"],
  "top-left": [0.06, 0.95, "left"], "top-center": [0.5, 0.95, "center"], "top-right": [0.94, 0.95, "right"],
};

export function PageNumbersTool() {
  const [file, setFile] = useState<PdfFile | null>(null);
  const begin = useLatestRead();
  const info = usePdfInfo(file?.buf, true);
  const [pos, setPos] = useState("bottom-center");
  const [format, setFormat] = useState("decimal");
  const [startValue, setStart] = useState("1");
  const start = Number(startValue);
  const startError = !startValue || !Number.isInteger(start) || start < 0 ? "Enter a whole starting number of 0 or more." : "";
  const { progress, result, setResult, busy, run, reset } = useProcessor();

  const addFile = useCallback(async (fs: File[]) => {
    const f = fs.find((x) => x.type === "application/pdf" || /\.pdf$/i.test(x.name));
    if (!f) { toast("⚠ Please drop a PDF file."); return; }
    const current = begin();
    const buf = await f.arrayBuffer();
    if (!current()) return;
    setFile({ id: 1, name: f.name, size: f.size, buf });
  }, []);

  const process = () => run(async (setP) => {
    const { StandardFonts, rgb } = await import("@/lib/pdf-doc");
    setP(15, "Loading document…");
    const doc = await takePdf(file!.buf);
    const font = await doc.embedFont(StandardFonts.Helvetica);
    const [fx, fy, align] = PN_POSITIONS[pos];
    const pages = doc.getPages();
    for (let i = 0; i < pages.length; i++) {
      setP(15 + (i / pages.length) * 75, `Numbering page ${i + 1}/${pages.length}…`);
      const { width, height } = pages[i].getSize();
      const label = fmtNum(start + i, format);
      const size = 11;
      const w = font.widthOfTextAtSize(label, size);
      const x = align === "center" ? fx * width - w / 2 : align === "right" ? fx * width - w : fx * width;
      const y = fy * height;
      pages[i].drawText(label, { x, y, size, font, color: rgb(0.38, 0.33, 0.29) });
      await tick();
    }
    setP(95, "Saving…");
    const bytes = await doc.save();
    setResult({ blob: new Blob([bytes as BlobPart], { type: "application/pdf" }), name: `${baseName(file!.name)}_numbered.pdf`, meta: `${pages.length} pages numbered` });
  });

  return (
    <Shell
      upload={<UploadZone accept={PDF_ACCEPT} multiple={false} onFiles={addFile} title="Drop a PDF here" subtitle="Clean, automatic page numbering" />}
      preview={file && <><p className="break-all text-sm">Document: <span className="font-semibold">{file.name}</span></p><PdfSummary info={info} /></>}
      options={file && (
        <div className="grid gap-5 sm:grid-cols-3">
          <div className="space-y-2">
            <SectionLabel>Position</SectionLabel>
            <select className="input" value={pos} onChange={(e) => setPos(e.target.value)}>
              {Object.keys(PN_POSITIONS).map((p) => <option key={p} value={p}>{p.replace("-", " ")}</option>)}
            </select>
          </div>
          <div className="space-y-2">
            <SectionLabel>Number format</SectionLabel>
            <select className="input" value={format} onChange={(e) => setFormat(e.target.value)}>
              <option value="decimal">1, 2, 3…</option>
              <option value="lower-roman">i, ii, iii…</option>
              <option value="upper-roman">I, II, III…</option>
              <option value="lower-alpha">a, b, c…</option>
              <option value="upper-alpha">A, B, C…</option>
            </select>
          </div>
          <div className="space-y-2">
            <SectionLabel>Start at</SectionLabel>
            <GuidedInput aria-label="Start at" error={startError} type="number" min={0} step={1} className="input" value={startValue} onChange={(e) => setStart(e.target.value)} />
          </div>
        </div>
      )}
      action={{ label: "Add page numbers", disabled: !file || !!startError, busy, onClick: process }}
      progress={progress} result={result} onReset={reset}
    />
  );
}

/* ============================================================
   ADD IMAGES TO PDF
   ============================================================ */
/* anchor fractions: fx/fy in {0, .5, 1}; fy=1 is top of page (PDF y is bottom-up) */
const AI_POSITIONS: Record<string, [number, number]> = {
  "top-left": [0, 1], "top-center": [0.5, 1], "top-right": [1, 1],
  "center-left": [0, 0.5], "center": [0.5, 0.5], "center-right": [1, 0.5],
  "bottom-left": [0, 0], "bottom-center": [0.5, 0], "bottom-right": [1, 0],
};

export function AddImagesTool() {
  const [file, setFile] = useState<PdfFile | null>(null);
  const begin = useLatestRead();
  const info = usePdfInfo(file?.buf, true);
  const [img, setImg] = useState<{ name: string; buf: ArrayBuffer; type: string; w: number; h: number } | null>(null);
  const [pos, setPos] = useState("bottom-right");
  const [sizePct, setSizePct] = useState("20");
  const { progress, result, setResult, busy, run, reset } = useProcessor();

  const addPdf = useCallback(async (fs: File[]) => {
    const f = fs.find((x) => x.type === "application/pdf" || /\.pdf$/i.test(x.name));
    if (!f) { toast("⚠ Please drop a PDF file."); return; }
    const current = begin();
    const buf = await f.arrayBuffer();
    if (!current()) return;
    setFile({ id: 1, name: f.name, size: f.size, buf });
  }, []);

  const addImg = useCallback(async (fs: File[]) => {
    const f = fs[0];
    if (!f || (f.type !== "image/jpeg" && f.type !== "image/png" && !/\.(jpe?g|png)$/i.test(f.name))) {
      toast("⚠ Please drop a JPG or PNG image."); return;
    }
    try {
      const buf = await f.arrayBuffer();
      const el = new Image();
      const url = URL.createObjectURL(f);
      try {
        await new Promise<void>((res, rej) => { el.onload = () => res(); el.onerror = () => rej(new Error("decode failed")); el.src = url; });
      } finally { URL.revokeObjectURL(url); }
      setImg({ name: f.name, buf, type: f.type, w: el.naturalWidth, h: el.naturalHeight });
    } catch {
      toast("⚠ Couldn't read that image — the file may be corrupted.");
    }
  }, []);

  const process = () => run(async (setP) => {
    setP(15, "Loading document…");
    const doc = await takePdf(file!.buf);
    const image = img!.type === "image/png"
      ? await doc.embedPng(new Uint8Array(img!.buf))
      : await doc.embedJpg(new Uint8Array(img!.buf));
    const [fx, fy] = AI_POSITIONS[pos];
    const pct = +sizePct / 100;
    const pages = doc.getPages();
    for (let i = 0; i < pages.length; i++) {
      setP(15 + (i / pages.length) * 75, `Placing image on page ${i + 1}/${pages.length}…`);
      const { width, height } = pages[i].getSize();
      const scale = Math.min(width, height) * pct / Math.max(image.width, image.height);
      const w = image.width * scale, h = image.height * scale;
      const margin = 36;
      const x = fx === 0 ? margin : fx === 1 ? width - margin - w : width / 2 - w / 2;
      const y = fy === 0 ? margin : fy === 1 ? height - margin - h : height / 2 - h / 2;
      pages[i].drawImage(image, { x, y, width: w, height: h });
      await tick();
    }
    setP(95, "Saving…");
    const bytes = await doc.save();
    setResult({ blob: new Blob([bytes as BlobPart], { type: "application/pdf" }), name: `${baseName(file!.name)}_with-image.pdf`, meta: `Image placed on ${pages.length} pages` });
  });

  return (
    <Shell
      upload={
        <div className="grid gap-4 md:grid-cols-2">
          <div>
            <SectionLabel>1 · Your PDF</SectionLabel>
            <UploadZone accept={PDF_ACCEPT} multiple={false} onFiles={addPdf} title="Drop PDF here" compact />
            {file && <PdfSummary info={info} />}
            {file && <p className="mt-2 truncate text-xs text-[var(--muted)]">{file.name}</p>}
          </div>
          <div>
            <SectionLabel>2 · Image to insert (JPG/PNG)</SectionLabel>
            <UploadZone accept={{ "image/jpeg": [".jpg", ".jpeg"], "image/png": [".png"] }} multiple={false} onFiles={addImg} title="Drop image here" compact />
            {file && !img && <InputGuidance>Select a JPG or PNG to insert.</InputGuidance>}
            {img && <p className="mt-2 truncate text-xs text-[var(--muted)]">{img.name} · {img.w}×{img.h}</p>}
          </div>
        </div>
      }
      options={(file && img) && (
        <div className="grid gap-5 sm:grid-cols-2">
          <div className="space-y-2">
            <SectionLabel>Position</SectionLabel>
            <div className="grid max-w-xs grid-cols-3 gap-1.5">
              {Object.keys(AI_POSITIONS).map((p) => (
                <button key={p} onClick={() => setPos(p)} className={`rounded-lg border px-2 py-1.5 text-[11px] font-semibold ${pos === p ? "border-[var(--primary)] bg-[rgba(var(--primary-rgb),0.12)] text-[var(--primary)]" : "border-[var(--line)] text-[var(--muted)]"}`}>{p.replace("-", " ")}</button>
              ))}
            </div>
          </div>
          <div className="space-y-2">
            <SectionLabel>Size · {sizePct}% of page</SectionLabel>
            <input type="range" min={5} max={60} value={sizePct} onChange={(e) => setSizePct(e.target.value)} className="w-full accent-[var(--primary)]" />
          </div>
        </div>
      )}
      action={{ label: "Insert image", disabled: !file || !img, busy, onClick: process }}
      progress={progress} result={result} onReset={reset}
    />
  );
}

/* Shell moved to ./shell so non-PDF tools don't pull this module's
   pdf-lib/pdfjs/jszip imports. */
