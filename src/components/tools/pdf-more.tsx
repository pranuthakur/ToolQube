"use client";

import { useState } from "react";
import { UploadZone } from "@/components/upload-zone";
import { Shell } from "./shell";
import { useProcessor, SectionLabel, type PdfFile } from "./shared";
import { PDF_ACCEPT, baseName, fmtSize } from "@/lib/utils";
import { toast } from "@/lib/toast";

const tick = () => new Promise((r) => setTimeout(r, 20));

async function extractPdfText(buf: ArrayBuffer): Promise<string> {
  const { ensurePdfWorker, loadPdfDocument } = await import("@/lib/pdf-view");
  ensurePdfWorker();
  const pdf = await loadPdfDocument(new Uint8Array(buf.slice(0)));
  try {
    const pages: string[] = [];
    for (let n = 1; n <= pdf.numPages; n++) {
      const content = await (await pdf.getPage(n)).getTextContent();
      pages.push(content.items.map((item: any) => ("str" in item ? item.str : "")).join(" "));
    }
    return pages.join("\n");
  } finally {
    await pdf.destroy();
  }
}

function normalizeText(value: string): string {
  return value.replace(/\s+/g, " ").trim();
}

function usePdfFile() {
  const [file, setFile] = useState<PdfFile | null>(null);
  const addFile = async (fs: File[]) => {
    const f = fs.find((x) => x.type === "application/pdf" || /\.pdf$/i.test(x.name));
    if (!f) { toast("⚠ Please drop a PDF file."); return; }
    setFile({ id: 1, name: f.name, size: f.size, buf: await f.arrayBuffer() });
  };
  return { file, addFile };
}

/* ---------- shared raster helpers (pdfjs render → canvas → pdf-lib embed) ---------- */

async function renderPageToCanvas(page: import("pdfjs-dist").PDFPageProxy, scale: number): Promise<HTMLCanvasElement> {
  const vp = page.getViewport({ scale });
  const c = document.createElement("canvas");
  c.width = Math.ceil(vp.width);
  c.height = Math.ceil(vp.height);
  await page.render({ canvasContext: c.getContext("2d")!, viewport: vp }).promise;
  return c;
}

async function openPdfjs(buf: ArrayBuffer) {
  const { ensurePdfWorker, loadPdfDocument } = await import("@/lib/pdf-view");
  ensurePdfWorker();
  return loadPdfDocument(new Uint8Array(buf.slice(0)));
}

/* ============================================================
   8 · PDF N-UP (multiple pages per sheet)
   ============================================================ */
const NUP_SHEETS = [
  { id: "a4l", label: "A4 landscape", w: 842, h: 595 },
  { id: "a4p", label: "A4 portrait", w: 595, h: 842 },
  { id: "letter", label: "US Letter", w: 792, h: 612 },
  { id: "a3l", label: "A3 landscape", w: 1191, h: 842 },
] as const;

export function PdfNUpTool() {
  const { file, addFile } = usePdfFile();
  const [sheet, setSheet] = useState<string>("a4l");
  const [cols, setCols] = useState(2);
  const [margin, setMargin] = useState(24);
  const { progress, result, setResult, busy, run, reset } = useProcessor();

  const process = () =>
    run(async (setP) => {
      if (!file) return;
      const { PDFDocument } = await import("@/lib/pdf-doc");
      const preset = NUP_SHEETS.find((s) => s.id === sheet)!;
      const pdf = await openPdfjs(file.buf);
      const n = pdf.numPages;
      let totalSheets = 0;
      try {
      const rows = cols;
      const perSheet = cols * rows;
      const sheetW = preset.w, sheetH = preset.h;
      const PX = 2; // render scale factor for quality
      const cellWPx = ((sheetW - margin * 2) / cols) * PX;
      const cellHPx = ((sheetH - margin * 2) / rows) * PX;
      const out = await PDFDocument.create();
      totalSheets = Math.ceil(n / perSheet);
      for (let s = 0; s < totalSheets; s++) {
        setP(8 + (s / totalSheets) * 80, `Sheet ${s + 1}/${totalSheets}…`);
        const canvas = document.createElement("canvas");
        canvas.width = sheetW * PX;
        canvas.height = sheetH * PX;
        const ctx = canvas.getContext("2d")!;
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        for (let k = 0; k < perSheet; k++) {
          const pno = s * perSheet + k + 1;
          if (pno > n) break;
          const page = await pdf.getPage(pno);
          const baseVp = page.getViewport({ scale: 1 });
          const scale = Math.min(cellWPx / baseVp.width, cellHPx / baseVp.height);
          const cell = await renderPageToCanvas(page, scale);
          page.cleanup();
          const col = k % cols, row = Math.floor(k / cols);
          const cellX = margin * PX + col * ((sheetW - margin * 2) / cols) * PX;
          const cellY = margin * PX + row * ((sheetH - margin * 2) / rows) * PX;
          const cw = ((sheetW - margin * 2) / cols) * PX, ch = ((sheetH - margin * 2) / rows) * PX;
          ctx.drawImage(cell, cellX + (cw - cell.width) / 2, cellY + (ch - cell.height) / 2);
          await tick();
        }
        const blob = await new Promise<Blob>((res, rej) => canvas.toBlob((b) => (b ? res(b) : rej(new Error("encode failed"))), "image/jpeg", 0.9));
        const img = await out.embedJpg(await blob.arrayBuffer());
        const p = out.addPage([sheetW, sheetH]);
        p.drawImage(img, { x: 0, y: 0, width: sheetW, height: sheetH });
      }
      setP(93, "Saving…");
      const bytes = await out.save();
      setResult({
        blob: new Blob([bytes as BlobPart], { type: "application/pdf" }),
        name: `${baseName(file.name)}_${cols}up.pdf`,
        meta: `${n} pages → ${totalSheets} sheet${totalSheets > 1 ? "s" : ""} (${cols}×${rows}) · rasterized`,
      });
      setP(100);
      } finally { await pdf.destroy(); }
    });

  return (
    <Shell
      upload={<UploadZone accept={PDF_ACCEPT} multiple={false} onFiles={addFile} title="Drop a PDF here" subtitle="Packs multiple pages onto each sheet — pages are rasterized" />}
      preview={file && <p className="text-sm">Document: <span className="font-semibold">{file.name}</span></p>}
      options={file && (
        <div className="card grid gap-4 p-4 sm:grid-cols-3">
          <div className="space-y-2">
            <SectionLabel>Sheet size</SectionLabel>
            <select className="input w-full" value={sheet} onChange={(e) => setSheet(e.target.value)} aria-label="Sheet size">
              {NUP_SHEETS.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
            </select>
          </div>
          <div className="space-y-2">
            <SectionLabel>Columns × rows</SectionLabel>
            <select className="input w-full" value={cols} onChange={(e) => setCols(Math.max(1, Math.min(4, +e.target.value)))} aria-label="Grid">
              <option value={1}>1×1</option><option value={2}>2×2</option><option value={3}>3×3</option><option value={4}>4×4</option>
            </select>
          </div>
          <div className="space-y-2">
            <SectionLabel>Margin · {margin}pt</SectionLabel>
            <input type="range" min={0} max={72} value={margin} onChange={(e) => setMargin(+e.target.value)} className="mt-2 w-full accent-[var(--primary)]" aria-label="Margin" />
          </div>
        </div>
      )}
      action={{ label: "Impose pages", disabled: !file, busy, onClick: process }}
      progress={progress} result={result} onReset={reset}
    />
  );
}

/* ============================================================
   9 · PDF TO GRAYSCALE
   ============================================================ */
export function PdfGrayscaleTool() {
  const { file, addFile } = usePdfFile();
  const [contrast, setContrast] = useState(100);
  const { progress, result, setResult, busy, run, reset } = useProcessor();

  const process = () =>
    run(async (setP) => {
      if (!file) return;
      const { PDFDocument } = await import("@/lib/pdf-doc");
      const pdf = await openPdfjs(file.buf);
      const n = pdf.numPages;
      try {
      const out = await PDFDocument.create();
      for (let i = 1; i <= n; i++) {
        setP(5 + (i / n) * 80, `Converting page ${i}/${n}…`);
        const page = await pdf.getPage(i);
        const baseVp = page.getViewport({ scale: 1 });
        const pxPerPt = 144 / 72; // 144 dpi
        const canvas = await renderPageToCanvas(page, pxPerPt);
        page.cleanup();
        const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
        const d = ctx.getImageData(0, 0, canvas.width, canvas.height);
        const cf = contrast / 100;
        for (let p = 0; p < d.data.length; p += 4) {
          const lum = 0.299 * d.data[p] + 0.587 * d.data[p + 1] + 0.114 * d.data[p + 2];
          const v = Math.max(0, Math.min(255, (lum - 128) * cf + 128));
          d.data[p] = v; d.data[p + 1] = v; d.data[p + 2] = v;
        }
        ctx.putImageData(d, 0, 0);
        const blob = await new Promise<Blob>((res, rej) => canvas.toBlob((b) => (b ? res(b) : rej(new Error("encode failed"))), "image/jpeg", 0.92));
        const img = await out.embedJpg(await blob.arrayBuffer());
        const np = out.addPage([baseVp.width, baseVp.height]);
        np.drawImage(img, { x: 0, y: 0, width: baseVp.width, height: baseVp.height });
        await tick();
      }
      setP(93, "Saving…");
      const bytes = await out.save();
      setResult({
        blob: new Blob([bytes as BlobPart], { type: "application/pdf" }),
        name: `${baseName(file.name)}_grayscale.pdf`,
        meta: `${n} pages · grayscale · rasterized at 144 dpi`,
      });
      setP(100);
      } finally { await pdf.destroy(); }
    });

  if (!file) {
    return (
      <Shell
        upload={<UploadZone accept={PDF_ACCEPT} multiple={false} onFiles={addFile} title="Drop a PDF here" subtitle="Converts every page to black & white — pages are rasterized" />}
        action={{ label: "Convert to grayscale", disabled: true, busy: false, onClick: () => {} }}
        progress={null} result={null} onReset={() => {}}
      />
    );
  }
  return (
    <Shell
      upload={<UploadZone accept={PDF_ACCEPT} multiple={false} onFiles={addFile} title="Drop a new PDF" subtitle="Replaces the current file" compact />}
      preview={<p className="text-sm">Document: <span className="font-semibold">{file.name}</span> · {fmtSize(file.size)}</p>}
      options={
        <div className="card space-y-3 p-4">
          <SectionLabel>Contrast · {contrast}%</SectionLabel>
          <input type="range" min={50} max={200} value={contrast} onChange={(e) => setContrast(+e.target.value)} className="w-full max-w-sm accent-[var(--primary)]" aria-label="Contrast" />
        </div>
      }
      action={{ label: "Convert to grayscale", disabled: !file, busy, onClick: process }}
      progress={progress} result={result} onReset={reset}
    />
  );
}

/* ============================================================
   13 · PDF REPAIR
   ============================================================ */
export function PdfRepairTool() {
  const { file, addFile } = usePdfFile();
  const { progress, result, setResult, busy, run, reset } = useProcessor();

  const process = () =>
    run(async (setP) => {
      if (!file) return;
      const { PDFDocument } = await import("@/lib/pdf-doc");
      const header = new Uint8Array(file.buf, 0, Math.min(5, file.buf.byteLength));
      if (file.buf.byteLength === 0) throw new Error("This file is empty. Choose a PDF file.");
      if (String.fromCharCode(...header) !== "%PDF-") throw new Error("This file is not a PDF. Choose a PDF file.");
      let method = "";
      let bytes: Uint8Array | null = null;
      let inputPages = 0;
      // Attempt 1: strict-ish pdf-lib reload + resave (fixes xref/trailer damage)
      try {
        setP(15, "Trying structure rebuild…");
        const doc = await PDFDocument.load(new Uint8Array(file.buf), { ignoreEncryption: true });
        if (doc.isEncrypted) throw new Error("This PDF is protected. Use an unlocked copy.");
        inputPages = doc.getPageCount();
        if (inputPages < 1) throw new Error("This PDF has no pages.");
        const inputText = await extractPdfText(file.buf);
        method = "structure rebuild";
        bytes = await doc.save();
        // Verify the rebuilt output is readable and preserves content.
        const verifyDoc = await PDFDocument.load(bytes, { ignoreEncryption: true });
        if (verifyDoc.getPageCount() !== inputPages) throw new Error("Repair did not preserve the page count.");
        if (verifyDoc.isEncrypted) throw new Error("Repair produced a protected PDF.");
        const outputText = await extractPdfText(bytes.buffer as ArrayBuffer);
        if (normalizeText(inputText) !== normalizeText(outputText)) throw new Error("Repair did not preserve the document text.");
      } catch (e1) {
        if (e1 instanceof Error && e1.message.includes("protected")) throw e1;
        // Attempt 2: pdf.js is more tolerant — if it opens, rasterize pages into a fresh PDF
        setP(40, "Structure rebuild failed — trying browser renderer…");
        try {
          const pdf = await openPdfjs(file.buf);
          try {
            const n = pdf.numPages;
            if (n < 1) throw new Error("This PDF has no recoverable pages.");
            inputPages = n;
            const out = await PDFDocument.create();
            for (let i = 1; i <= n; i++) {
              setP(40 + (i / n) * 50, `Recovering page ${i}/${n}…`);
              const page = await pdf.getPage(i);
              const baseVp = page.getViewport({ scale: 1 });
              const canvas = await renderPageToCanvas(page, 144 / 72);
              page.cleanup();
              const blob = await new Promise<Blob>((res, rej) => canvas.toBlob((b) => (b ? res(b) : rej(new Error("encode failed"))), "image/jpeg", 0.92));
              const img = await out.embedJpg(await blob.arrayBuffer());
              const np = out.addPage([baseVp.width, baseVp.height]);
              np.drawImage(img, { x: 0, y: 0, width: baseVp.width, height: baseVp.height });
              await tick();
            }
            bytes = await out.save();
            method = "rasterized rebuild (page images)";
            // Verify the rasterized output is readable.
            const verifyDoc = await PDFDocument.load(bytes, { ignoreEncryption: true });
            if (verifyDoc.getPageCount() !== n) throw new Error("Repair did not preserve the page count.");
          } finally { await pdf.destroy(); }
        } catch {
          throw new Error(`Could not repair this file: ${e1 instanceof Error ? e1.message : "unreadable PDF"}. The file may be too damaged or not a valid PDF.`);
        }
      }
      setP(95, "Saving…");
      setResult({
        blob: new Blob([bytes! as BlobPart], { type: "application/pdf" }),
        name: `${baseName(file.name)}_repaired.pdf`,
        meta: method === "structure rebuild"
          ? `Repaired via ${method} — ${inputPages} pages, text and vector content preserved`
          : `Repaired via ${method} — ${inputPages} pages recovered as images; text and links are not preserved`,
      });
      setP(100);
    });
  return (
    <Shell
      upload={<UploadZone accept={PDF_ACCEPT} multiple={false} onFiles={addFile} title="Drop a damaged PDF" subtitle="Rebuilds the file structure — falls back to page-image recovery" />}
      preview={file && <p className="text-sm">Document: <span className="font-semibold">{file.name}</span> · {fmtSize(file.size)}</p>}
      options={file && (
        <p className="text-xs text-[var-muted] text-[var(--muted)]">
          First tries a lossless structure rebuild. If the file is too damaged, pages are recovered as images (vector text/links are lost in that case).
        </p>
      )}
      action={{ label: "Repair PDF", disabled: !file, busy, onClick: process }}
      progress={progress} result={result} onReset={reset}
    />
  );
}

/* ============================================================
   14 · PDF PAGE BACKGROUND CHANGER
   ============================================================ */
export function PdfPageBackgroundTool() {
  const { file, addFile } = usePdfFile();
  const [color, setColor] = useState("#ffffff");
  const [margin, setMargin] = useState(0); // % shrink of page content area (0 = full bleed)
  const { progress, result, setResult, busy, run, reset } = useProcessor();

  const process = () =>
    run(async (setP) => {
      if (!file) return;
      const { PDFDocument } = await import("@/lib/pdf-doc");
      const pdf = await openPdfjs(file.buf);
      const n = pdf.numPages;
      try {
      const out = await PDFDocument.create();
      const m = /^#?([0-9a-f]{6})$/i.exec(color.trim());
      if (!m) throw new Error("Enter a hex color like #ffffff.");
      const v = parseInt(m[1], 16);
      const cr = ((v >> 16) & 255) / 255, cg = ((v >> 8) & 255) / 255, cb = (v & 255) / 255;
      for (let i = 1; i <= n; i++) {
        setP(5 + (i / n) * 80, `Painting page ${i}/${n}…`);
        const page = await pdf.getPage(i);
        const baseVp = page.getViewport({ scale: 1 });
        const canvas = await renderPageToCanvas(page, 144 / 72);
        page.cleanup();
        const ctx = canvas.getContext("2d")!;
        // paint background first, then redraw page on top — achieved by
        // compositing: fill bg, then draw original canvas via temp canvas
        const orig = document.createElement("canvas");
        orig.width = canvas.width; orig.height = canvas.height;
        orig.getContext("2d")!.drawImage(canvas, 0, 0);
        ctx.fillStyle = color;
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        const inset = (canvas.width * margin) / 100;
        ctx.drawImage(orig, inset, inset, canvas.width - inset * 2, canvas.height - inset * 2);
        const blob = await new Promise<Blob>((res, rej) => canvas.toBlob((b) => (b ? res(b) : rej(new Error("encode failed"))), "image/jpeg", 0.92));
        const img = await out.embedJpg(await blob.arrayBuffer());
        const np = out.addPage([baseVp.width, baseVp.height]);
        np.drawImage(img, { x: 0, y: 0, width: baseVp.width, height: baseVp.height });
        await tick();
      }
      setP(93, "Saving…");
      const bytes = await out.save();
      setResult({
        blob: new Blob([bytes as BlobPart], { type: "application/pdf" }),
        name: `${baseName(file.name)}_background.pdf`,
        meta: `${n} pages · background ${color}${margin ? ` · ${margin}% inset` : ""} · rasterized`,
      });
      setP(100);
      } finally { await pdf.destroy(); }
    });

  return (
    <Shell
      upload={<UploadZone accept={PDF_ACCEPT} multiple={false} onFiles={addFile} title="Drop a PDF here" subtitle="Paints every page onto a solid background — pages are rasterized" />}
      preview={file && <p className="text-sm">Document: <span className="font-semibold">{file.name}</span></p>}
      options={file && (
        <div className="card space-y-4 p-4">
          <div className="flex flex-wrap items-center gap-4">
            <label className="flex items-center gap-2 text-sm">
              <input type="color" value={color} onChange={(e) => setColor(e.target.value)} className="h-9 w-12 cursor-pointer rounded-lg border border-[var(--line)]" aria-label="Background color" />
              <span className="text-[var(--muted)]">Background · {color}</span>
            </label>
            <label className="min-w-48 flex-1 space-y-1.5 text-sm">
              <span className="text-[var(--muted)]">Content inset · {margin}%</span>
              <input type="range" min={0} max={20} value={margin} onChange={(e) => setMargin(+e.target.value)} className="w-full accent-[var(--primary)]" aria-label="Inset" />
            </label>
          </div>
        </div>
      )}
      action={{ label: "Change background", disabled: !file, busy, onClick: process }}
      progress={progress} result={result} onReset={reset}
    />
  );
}

/* ============================================================
   PDF → PDF/A (structural tagging — best effort, not certified)
   ============================================================ */
const XMP_PDF_A = `<?xpacket begin="﻿" id="W5M0MpCehiHzreSzNTczkc9d"?>
<x:xmpmeta xmlns:x="adobe:ns:meta/">
 <rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">
  <rdf:Description rdf:about=""
    xmlns:pdfaid="http://www.aiim.org/pdfa/ns/id/"
    xmlns:pdf="http://ns.adobe.com/pdf/1.3/"
    xmlns:dc="http://purl.org/dc/elements/1.1/"
    xmlns:xmp="http://ns.adobe.com/xap/1.0/">
   <pdfaid:part>1</pdfaid:part>
   <pdfaid:conformance>B</pdfaid:conformance>
   <pdf:Producer>ToolQube PDF/A converter</pdf:Producer>
  </rdf:Description>
 </rdf:RDF>
</x:xmpmeta>
<?xpacket end="w"?>`;

export function PdfAConverterTool() {
  const { file, addFile } = usePdfFile();
  const { progress, result, setResult, busy, run, reset } = useProcessor();

  const process = () =>
    run(async (setP) => {
      if (!file) return;
      const { PDFDocument } = await import("@/lib/pdf-doc");
      const { PDFName } = await import("pdf-lib");
      setP(15, "Loading document…");
      const doc = await PDFDocument.load(new Uint8Array(file.buf), { ignoreEncryption: true });
      const n = doc.getPageCount();
      setP(40, "Tagging document structure…");
      // MarkInfo → Marked true (PDF/A requires tagged PDF claim)
      const markInfo = doc.context.obj({ Marked: true });
      doc.catalog.set(PDFName.of("MarkInfo"), doc.context.register(markInfo));
      // XMP metadata stream declaring pdfaid:part=1 / conformance=B
      const meta = doc.context.flateStream(XMP_PDF_A, {
        Type: "Metadata",
        Subtype: "XML",
      });
      doc.catalog.set(PDFName.of("Metadata"), doc.context.register(meta));
      // PDF/A-1 requires PDF 1.4 — header already 1.7-compatible readers accept;
      // keep version as produced by pdf-lib.
      doc.setProducer("ToolQube");
      setP(85, "Saving…");
      const bytes = await doc.save();
      setResult({
        blob: new Blob([bytes as BlobPart], { type: "application/pdf" }),
        name: `${baseName(file.name)}_pdfa.pdf`,
        meta: `${n} pages · PDF/A-1b metadata and tagging added — not verified as PDF/A-1b`,
      });
      setP(100);
    });

  return (
    <Shell
      upload={<UploadZone accept={PDF_ACCEPT} multiple={false} onFiles={addFile} title="Drop a PDF here" subtitle="Adds PDF/A metadata and marking — best-effort structural tagging" />}
      preview={file && <p className="text-sm">Document: <span className="font-semibold">{file.name}</span></p>}
      options={file && (
        <p className="text-xs text-[var(--muted)]">
          Writes PDF/A-1b identification metadata (pdfaid part/conformance) and marks the document as tagged.
          This does not embed fonts or output intents and does not guarantee PDF/A-1b conformance.
          Verify the result with veraPDF or Acrobat preflight before claiming compliance.
        </p>
      )}
      action={{ label: "Prepare for PDF/A", disabled: !file, busy, onClick: process }}
      progress={progress} result={result} onReset={reset}
    />
  );
}
