"use client";

import { takeView, takePdf, PdfSummary, usePdfInfo, useLatestRead } from "./pdf-guidance";

import { useState } from "react";
import { UploadZone } from "@/components/upload-zone";
import { Shell } from "./shell";
import { useProcessor, SectionLabel, type PdfFile } from "./shared";
import { PDF_ACCEPT, baseName, fmtSize } from "@/lib/utils";
import { toast } from "@/lib/toast";

type Mode = "poster" | "mirror" | "scale" | "align" | "blank" | "sizes";
const LIMIT_BYTES = 100 * 1024 * 1024;
const MAX_RENDER_PAGES = 500;
const MAX_PDF_PAGES = 1000;
const tick = () => new Promise((r) => setTimeout(r, 0));

function usePdfInput() {
  const [file, setFile] = useState<PdfFile | null>(null);
  const begin = useLatestRead();
  const addFile = async (files: File[]) => {
    const f = files.find((x) => x.type === "application/pdf" || /\.pdf$/i.test(x.name));
    if (!f) { toast("Choose a PDF file."); return; }
    if (f.size > LIMIT_BYTES) { toast("This PDF exceeds the 100 MB browser processing limit."); return; }
    const current = begin();
    const buf = await f.arrayBuffer();
    if (!current()) return;
    setFile({ id: 1, name: f.name, size: f.size, buf });
  };
  return { file, addFile };
}

function resultBlob(bytes: Uint8Array, name: string, meta: string) {
  return { blob: new Blob([bytes as BlobPart], { type: "application/pdf" }), name, meta };
}

function PdfExpansionTool({ mode }: { mode: Mode }) {
  const { file, addFile } = usePdfInput();
  const { progress, result, setResult, busy, run, reset } = useProcessor();
  const [grid, setGrid] = useState(2);
  const [percent, setPercent] = useState(100);
  const [horizontal, setHorizontal] = useState("center");
  const [vertical, setVertical] = useState("middle");
  const [targetSize, setTargetSize] = useState("a4p");
  const [inkThreshold, setInkThreshold] = useState(0.005);
  const [rows, setRows] = useState<Array<Record<string, string | number>>>([]);
  const title = ({ poster: "PDF Poster Tiler", mirror: "PDF Mirror Pages", scale: "PDF Page Scaling", align: "PDF Page Alignment", blank: "PDF Blank Page Detector", sizes: "PDF Page Size Analyzer" } as const)[mode];

  const process = () => run(async (setP) => {
    if (!file) return;
    setP(8, "Opening PDF…");

    if (mode === "blank" || mode === "sizes") {
      const { ensurePdfWorker, loadPdfDocument } = await import("@/lib/pdf-view");
      ensurePdfWorker();
      const doc = await takeView(file.buf);
      try {
      if (doc.numPages > MAX_RENDER_PAGES && mode === "blank") throw new Error(`Blank detection is limited to ${MAX_RENDER_PAGES} pages per document.`);
      if (doc.numPages > MAX_PDF_PAGES) throw new Error(`Analysis is limited to ${MAX_PDF_PAGES} pages per document.`);
      const records: Array<Record<string, string | number>> = [];
      for (let i = 1; i <= doc.numPages; i++) {
        setP(10 + i / doc.numPages * 78, `Analyzing page ${i}/${doc.numPages}…`);
        const page = await doc.getPage(i), baseViewport = page.getViewport({ scale: 1 });
        const scale = Math.min(0.3, 1200 / Math.max(baseViewport.width, baseViewport.height), Math.sqrt(2_000_000 / (baseViewport.width * baseViewport.height)));
        const vp = page.getViewport({ scale });
        if (mode === "sizes") {
          const width = page.view[2] - page.view[0], height = page.view[3] - page.view[1];
          records.push({ page: i, widthPt: width.toFixed(2), heightPt: height.toFixed(2), orientation: Math.abs(width - height) < 1 ? "square" : width > height ? "landscape" : "portrait" });
        } else {
          const canvas = document.createElement("canvas"); canvas.width = Math.max(1, Math.ceil(vp.width)); canvas.height = Math.max(1, Math.ceil(vp.height));
          const ctx = canvas.getContext("2d", { willReadFrequently: true });
          if (!ctx) throw new Error("Canvas is not available for page analysis.");
          ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, canvas.width, canvas.height);
          await page.render({ canvasContext: ctx, viewport: vp }).promise;
          const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
          let ink = 0;
          // Count visible pixels substantially darker than white to avoid treating antialiasing noise as content.
          for (let p = 0; p < data.length; p += 4) if (255 - (0.299 * data[p] + 0.587 * data[p + 1] + 0.114 * data[p + 2]) > 32) ink++;
          const ratio = ink / (canvas.width * canvas.height);
          records.push({ page: i, inkPercent: (ratio * 100).toFixed(3), likelyBlank: ratio <= inkThreshold ? "yes" : "no" });
          canvas.width = 0; canvas.height = 0;
        }
        page.cleanup(); await tick();
      }
      setRows(records);
      const headers = Object.keys(records[0] ?? { page: 0 });
      const csv = [headers.join(","), ...records.map((r) => headers.map((h) => `"${String(r[h] ?? "").replaceAll('"', '""')}"`).join(","))].join("\r\n");
      setResult({ blob: new Blob([csv], { type: "text/csv;charset=utf-8" }), name: `${baseName(file.name)}_${mode === "blank" ? "blank-pages" : "page-sizes"}.csv`, meta: `${records.length} pages analyzed locally; ${mode === "blank" ? "blank status is a visual estimate" : "dimensions are in PDF points (1/72 inch)"}` });
      setP(100);
      } finally { await doc.destroy(); }
      return;
    }

    const { PDFDocument } = await import("@/lib/pdf-doc");
    const pdf = await takePdf(file.buf, true);
    const pages = pdf.getPages();
    if (!pages.length) throw new Error("The selected PDF has no pages.");
    if (pages.length > MAX_PDF_PAGES) throw new Error(`Processing is limited to ${MAX_PDF_PAGES} pages per document.`);
    if (mode === "poster") {
      if (pages.length * grid * grid > 2000) throw new Error("This tile grid would create more than 2,000 output pages. Choose fewer tiles or a shorter document.");
      const output = await PDFDocument.create();
      const perAxis = grid;
      let outputCount = 0;
      for (let pi = 0; pi < pages.length; pi++) {
        const source = pages[pi], width = source.getWidth(), height = source.getHeight();
        const tileW = width / perAxis, tileH = height / perAxis;
        for (let row = 0; row < perAxis; row++) for (let col = 0; col < perAxis; col++) {
          setP(8 + ((pi * perAxis * perAxis + row * perAxis + col + 1) / (pages.length * perAxis * perAxis)) * 82, `Tiling page ${pi + 1} · tile ${row * perAxis + col + 1}/${perAxis * perAxis}…`);
          const target = output.addPage([tileW, tileH]);
          // pdf-lib cannot embed a page with no /Contents entry; such a page is intentionally blank.
          if (source.node.Contents()) {
            const embedded = await output.embedPages([source], [{ left: col * tileW, bottom: height - (row + 1) * tileH, right: (col + 1) * tileW, top: height - row * tileH }]);
            target.drawPage(embedded[0], { x: 0, y: 0, width: tileW, height: tileH });
          }
          outputCount++; await tick();
        }
      }
      const bytes = await output.save();
      setResult(resultBlob(bytes, `${baseName(file.name)}_poster-tiles.pdf`, `${pages.length} source pages · ${outputCount} vector-preserving tiles · ${perAxis}×${perAxis} grid`));
    } else {
      for (let i = 0; i < pages.length; i++) {
        const page = pages[i], w = page.getWidth(), h = page.getHeight();
        if (mode === "mirror") {
          page.scaleContent(-1, 1); page.translateContent(w, 0);
        } else if (mode === "scale") {
          const factor = percent / 100;
          page.translateContent((w - w * factor) / 2, (h - h * factor) / 2);
          page.scaleContent(factor, factor);
        } else {
          const size = targetSize === "letterp" ? [612, 792] : targetSize === "a4l" ? [842, 595] : [595, 842];
          const [targetW, targetH] = size;
          const factor = Math.min(targetW / w, targetH / h);
          const remainingW = targetW - w * factor, remainingH = targetH - h * factor;
          const x = horizontal === "left" ? 0 : horizontal === "right" ? remainingW : remainingW / 2;
          const y = vertical === "bottom" ? 0 : vertical === "top" ? remainingH : remainingH / 2;
          page.scaleContent(factor, factor); page.scaleAnnotations(factor, factor);
          page.translateContent(x, y); page.setSize(targetW, targetH);
        }
        setP(10 + ((i + 1) / pages.length) * 80, `Updating page ${i + 1}/${pages.length}…`); await tick();
      }
      const bytes = await pdf.save();
      const suffix = mode === "mirror" ? "mirrored" : mode === "scale" ? `scaled-${percent}` : "aligned";
      const description = mode === "mirror" ? "content flipped horizontally; page boxes preserved (annotations stay in their original positions)" : mode === "scale" ? `${percent}% content scale; page dimensions preserved (annotations stay unchanged)` : `${horizontal}/${vertical} within ${targetSize}; content fitted and annotations scaled`;
      setResult(resultBlob(bytes, `${baseName(file.name)}_${suffix}.pdf`, `${pages.length} pages · ${description}`));
    }
    setRows([]); setP(100);
  });

  const isAnalyze = mode === "blank" || mode === "sizes";
  const options = file && <div className="card space-y-4 p-4">
    <SectionLabel>{mode === "poster" ? "Tile grid" : mode === "scale" ? "Content scale" : mode === "align" ? "Alignment" : mode === "blank" ? "Detection threshold" : mode === "sizes" ? "Report" : "Mirror direction"}</SectionLabel>
    {mode === "poster" && <label className="block max-w-xs text-sm">Tiles per direction<select className="input mt-1 w-full" aria-label="Tiles per direction" value={grid} onChange={(e) => setGrid(+e.target.value)}><option value={2}>2 × 2</option><option value={3}>3 × 3</option><option value={4}>4 × 4</option></select></label>}
    {mode === "scale" && <label className="block max-w-sm text-sm">Scale · {percent}%<input className="mt-2 w-full accent-[var(--primary)]" aria-label="Content scale" type="range" min={10} max={200} value={percent} onChange={(e) => setPercent(+e.target.value)} /></label>}
    {mode === "align" && <div className="grid max-w-md gap-3 sm:grid-cols-3"><label className="text-sm">Output page<select className="input mt-1 w-full" aria-label="Target page size" value={targetSize} onChange={(e) => setTargetSize(e.target.value)}><option value="a4p">A4 portrait</option><option value="a4l">A4 landscape</option><option value="letterp">US Letter portrait</option></select></label><label className="text-sm">Horizontal<select className="input mt-1 w-full" aria-label="Horizontal alignment" value={horizontal} onChange={(e) => setHorizontal(e.target.value)}><option>left</option><option>center</option><option>right</option></select></label><label className="text-sm">Vertical<select className="input mt-1 w-full" aria-label="Vertical alignment" value={vertical} onChange={(e) => setVertical(e.target.value)}><option>bottom</option><option>middle</option><option>top</option></select></label><p className="sm:col-span-3 text-xs text-[var(--muted)]">Content is proportionally fitted into the selected page canvas and aligned to the chosen edges. This changes page dimensions and scales content and annotations.</p></div>}
    {mode === "blank" && <label className="block max-w-sm text-sm">Maximum dark pixel ratio · {(inkThreshold * 100).toFixed(1)}%<input className="mt-2 w-full accent-[var(--primary)]" aria-label="Blank page threshold" type="range" min="0" max="500" value={Math.round(inkThreshold * 10000)} onChange={(e) => setInkThreshold(+e.target.value / 10000)} /><span className="block text-xs text-[var(--muted)]">Visual estimate only; pages with very light content can be classified as blank.</span></label>}
    {mode === "mirror" && <p className="text-sm text-[var(--muted)]">Mirrors page content from left to right. Existing page dimensions and page order are preserved.</p>}
    {mode === "sizes" && <p className="text-sm text-[var(--muted)]">Reports each page width, height, and orientation in points without modifying the PDF.</p>}
  </div>;
  const info = usePdfInfo(file?.buf, isAnalyze ? "view" : "strict");
  const limit = mode === "blank" ? MAX_RENDER_PAGES : MAX_PDF_PAGES;
  const preview = file && <div className="card space-y-3 p-4"><p className="text-sm">PDF: <strong>{file.name}</strong> · {fmtSize(file.size)}</p><PdfSummary info={info} limit={limit} />{rows.length > 0 && <div className="overflow-x-auto"><table className="w-full text-left text-sm"><thead><tr>{Object.keys(rows[0]).map((key) => <th className="border-b border-[var(--line)] p-2" key={key}>{key}</th>)}</tr></thead><tbody>{rows.slice(0, 30).map((row, i) => <tr key={i}>{Object.values(row).map((v, j) => <td className="border-b border-[var(--line)] p-2" key={j}>{v}</td>)}</tr>)}</tbody></table>{rows.length > 30 && <p className="mt-2 text-xs text-[var(--muted)]">Showing first 30 of {rows.length}; download the full CSV report.</p>}</div>}</div>;
  const sub = mode === "poster" ? "Split large page content into smaller vector PDF tiles for printing" : isAnalyze ? "Analyze page structure locally and download a CSV report" : "Update PDF page content locally while keeping the original file unchanged";
  return <Shell upload={<UploadZone accept={PDF_ACCEPT} multiple={false} onFiles={addFile} title={file ? "Drop a replacement PDF" : "Drop a PDF here"} subtitle={sub} compact={!!file} />} preview={preview} options={options} action={{ label: isAnalyze ? "Analyze pages" : mode === "poster" ? "Create poster tiles" : mode === "mirror" ? "Mirror pages" : mode === "scale" ? "Scale page content" : "Align page content", disabled: !file || info.total > limit, busy, onClick: process }} progress={progress} result={result} onReset={() => { reset(); setRows([]); }} />;
}

export const PdfPosterTilerTool = () => <PdfExpansionTool mode="poster" />;
export const PdfMirrorPagesTool = () => <PdfExpansionTool mode="mirror" />;
export const PdfPageScalingTool = () => <PdfExpansionTool mode="scale" />;
export const PdfPageAlignmentTool = () => <PdfExpansionTool mode="align" />;
export const PdfBlankPageDetectorTool = () => <PdfExpansionTool mode="blank" />;
export const PdfPageSizeAnalyzerTool = () => <PdfExpansionTool mode="sizes" />;
