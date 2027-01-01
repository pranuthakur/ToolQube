"use client";

import { takeView, takePdf, PdfSummary, usePdfInfo, useLatestRead } from "./pdf-guidance";

import { useState } from "react";
import type { PDFDocument } from "pdf-lib";
import { UploadZone } from "@/components/upload-zone";
import { Shell } from "./shell";
import { useProcessor, SectionLabel, type PdfFile } from "./shared";
import { SliderField } from "./imgfx";
import { PDF_ACCEPT, baseName, fmtSize } from "@/lib/utils";
import { toast } from "@/lib/toast";

type PdfMode = "margin" | "boxes" | "duplicates" | "fonts" | "links" | "annotations";
const MAX_BYTES = 100 * 1024 * 1024, MAX_PAGES = 500;
const yieldUi = () => new Promise((resolve) => setTimeout(resolve, 0));

function usePdfUpload() {
  const [file, setFile] = useState<PdfFile | null>(null);
  const begin = useLatestRead();
  const add = async (files: File[]) => {
    const f = files.find((x) => x.type === "application/pdf" || /\.pdf$/i.test(x.name));
    if (!f) { toast("Choose a PDF file."); return; }
    if (f.size > MAX_BYTES) { toast("PDF processing is limited to 100 MB per file."); return; }
    const current = begin();
    const buf = await f.arrayBuffer();
    if (!current()) return;
    setFile({ id: 1, name: f.name, size: f.size, buf });
  };
  return { file, add };
}
type Row = Record<string, string | number>;

function CsvTool({ mode }: { mode: PdfMode }) {
  const { file, add } = usePdfUpload(); const [margin, setMargin] = useState(24), [threshold, setThreshold] = useState(0.5), [rows, setRows] = useState<Row[]>([]);
  const { progress, result, setResult, busy, run, reset } = useProcessor();
  const labels: Record<PdfMode, string> = { margin: "PDF Margin Adjuster", boxes: "PDF Page Box Inspector", duplicates: "PDF Duplicate Page Detector", fonts: "PDF Font Inspector", links: "PDF Link Extractor", annotations: "PDF Annotation Inspector" };
  const process = () => run(async (setP) => {
    if (!file) return;
    if (mode === "margin") {
      const { PDFDocument } = await import("pdf-lib");
      const pdf = await takePdf(file.buf, true), pages = pdf.getPages();
      if (!pages.length || pages.length > MAX_PAGES) throw new Error(`Margin adjustment supports 1–${MAX_PAGES} pages.`);
      for (let i = 0; i < pages.length; i++) {
        setP(12 + 75 * (i + 1) / pages.length, `Adding margin to page ${i + 1}/${pages.length}…`);
        const p = pages[i], media = p.getMediaBox(); p.setSize(media.width + margin * 2, media.height + margin * 2); p.translateContent(margin, margin); await yieldUi();
      }
      const bytes = await pdf.save(); setResult({ blob: new Blob([bytes as BlobPart], { type: "application/pdf" }), name: `${baseName(file.name)}_margins.pdf`, meta: `${pages.length} pages · ${margin} pt border on every side · existing annotations are not shifted` }); setP(100); return;
    }
    const { PDFDocument, PDFName, PDFDict, PDFArray, PDFHexString, PDFString } = await import("pdf-lib");
    let doc: Awaited<ReturnType<(typeof import("pdfjs-dist"))["getDocument"]>["promise"]> | null = null;
    let sourcePdf: PDFDocument | null = null;
    let pageCount = 0;
    if (mode === "duplicates") {
      const { ensurePdfWorker, loadPdfDocument } = await import("@/lib/pdf-view");
      ensurePdfWorker();
      doc = await takeView(file.buf);
      pageCount = doc.numPages;
    } else {
      sourcePdf = await takePdf(file.buf, true);
      pageCount = sourcePdf.getPageCount();
    }
    if (pageCount > MAX_PAGES) { await doc?.destroy(); throw new Error(`Analysis is limited to ${MAX_PAGES} pages per PDF.`); }
    const output: Row[] = [];
    try {
    if (mode === "boxes") {
      const names = ["MediaBox", "CropBox", "BleedBox", "TrimBox", "ArtBox"] as const;
      for (let i = 0; i < pageCount; i++) {
        const p = sourcePdf!.getPage(i), methods = [p.getMediaBox(), p.getCropBox(), p.getBleedBox(), p.getTrimBox(), p.getArtBox()];
        const row: Row = { page: i + 1 };
        names.forEach((name, index) => { const b = methods[index]; row[`${name} x`] = b.x.toFixed(2); row[`${name} y`] = b.y.toFixed(2); row[`${name} width`] = b.width.toFixed(2); row[`${name} height`] = b.height.toFixed(2); });
        output.push(row); setP(10 + 75 * (i + 1) / pageCount, `Inspecting page boxes ${i + 1}/${pageCount}…`); await yieldUi();
      }
    } else if (mode === "duplicates") {
      if (pageCount > 300) throw new Error("Visual duplicate detection is limited to 300 pages to control processing time.");
      const signatures: Uint8Array[] = [];
      for (let i = 1; i <= pageCount; i++) {
        setP(8 + 55 * i / pageCount, `Rendering page ${i}/${pageCount}…`);
        const page = await doc!.getPage(i), vp0 = page.getViewport({ scale: 1 }), scale = Math.min(0.35, 900 / Math.max(vp0.width, vp0.height)), vp = page.getViewport({ scale });
        const c = document.createElement("canvas"); c.width = Math.max(1, Math.ceil(vp.width)); c.height = Math.max(1, Math.ceil(vp.height));
        const ctx = c.getContext("2d", { willReadFrequently: true })!; ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, c.width, c.height);
        await page.render({ canvasContext: ctx, viewport: vp }).promise;
        const thumb = document.createElement("canvas"); thumb.width = 24; thumb.height = 24; const tctx = thumb.getContext("2d", { willReadFrequently: true })!;
        const factor = Math.min(24 / c.width, 24 / c.height), tw = c.width * factor, th = c.height * factor;
        tctx.fillStyle = "#fff"; tctx.fillRect(0, 0, 24, 24); tctx.drawImage(c, (24 - tw) / 2, (24 - th) / 2, tw, th);
        const rgb = tctx.getImageData(0, 0, 24, 24).data, sig = new Uint8Array(24 * 24);
        for (let p = 0; p < sig.length; p++) sig[p] = Math.round(.299 * rgb[p * 4] + .587 * rgb[p * 4 + 1] + .114 * rgb[p * 4 + 2]);
        signatures.push(sig); page.cleanup(); c.width = c.height = thumb.width = thumb.height = 0; await yieldUi();
      }
      for (let a = 0; a < signatures.length; a++) for (let b = a + 1; b < signatures.length; b++) {
        let diff = 0; for (let p = 0; p < signatures[a].length; p++) diff += Math.abs(signatures[a][p] - signatures[b][p]);
        const percent = diff / (255 * signatures[a].length) * 100;
        if (percent <= threshold) output.push({ pageA: a + 1, pageB: b + 1, meanPixelDifferencePercent: percent.toFixed(3), likelyDuplicate: "yes" });
      }
    } else {
      for (let i = 1; i <= pageCount; i++) {
        if (mode === "fonts") {
          const sourcePage = sourcePdf!.getPage(i - 1);
          const resources = sourcePage.node.Resources(), fontDict = resources?.lookupMaybe(PDFName.of("Font"), PDFDict);
          if (fontDict) for (const [resourceName, ref] of fontDict.entries()) {
            const font = sourcePdf!.context.lookupMaybe(ref, PDFDict); if (!font) continue;
            let details = font;
            const descendants = font.lookupMaybe(PDFName.of("DescendantFonts"), PDFArray);
            if (descendants?.size()) details = sourcePdf!.context.lookupMaybe(descendants.lookup(0), PDFDict) ?? font;
            const baseFont = details.lookupMaybe(PDFName.of("BaseFont"), PDFName)?.toString().replace(/^\//, "") ?? resourceName.toString().replace(/^\//, "");
            const descriptor = details.lookupMaybe(PDFName.of("FontDescriptor"), PDFDict);
            const embedded = !!descriptor && ["FontFile", "FontFile2", "FontFile3"].some((key) => descriptor.has(PDFName.of(key)));
            output.push({ page: i, fontResource: resourceName.toString(), family: baseFont, embeddingStatus: embedded ? "embedded" : descriptor ? "not embedded" : "standard or descriptor unavailable" });
          }
        } else {
          const sourcePage = sourcePdf!.getPage(i - 1), annots = sourcePage.node.Annots();
          if (annots) for (let ai = 0; ai < annots.size(); ai++) {
            const annot = sourcePdf!.context.lookupMaybe(annots.lookup(ai), PDFDict); if (!annot) continue;
            const subtype = annot.lookupMaybe(PDFName.of("Subtype"), PDFName)?.toString().replace(/^\//, "") ?? "unknown";
            if (mode === "links" && subtype !== "Link") continue;
            const rawAction = annot.get(PDFName.of("A")), act = rawAction ? sourcePdf!.context.lookupMaybe(rawAction, PDFDict) : undefined;
            const uri = act?.get(PDFName.of("URI"));
            const url = uri instanceof PDFHexString || uri instanceof PDFString ? uri.decodeText() : uri?.toString() ?? "";
            const dest = annot.get(PDFName.of("Dest"));
            const stringValue = (key: string) => { const v = annot.lookup(PDFName.of(key)); return v instanceof PDFHexString || v instanceof PDFString ? v.decodeText() : v?.toString() ?? ""; };
            output.push({ page: i, subtype, title: stringValue("T"), contents: stringValue("Contents"), url, destination: dest?.toString() ?? "", fieldName: stringValue("T") });
          }
        }
        await yieldUi();
      }
    }
    } finally {
      await doc?.destroy();
    }
    setRows(output.slice(0, 20));
    let headers: string[];
    if (output.length) headers = Object.keys(output[0]);
    else if (mode === "duplicates") headers = ["pageA", "pageB", "meanPixelDifferencePercent", "likelyDuplicate"];
    else if (mode === "fonts") headers = ["page", "fontResource", "family", "embeddingStatus"];
    else if (mode === "links") headers = ["page", "subtype", "url", "destination", "contents"];
    else if (mode === "annotations") headers = ["page", "subtype", "type", "title", "contents", "url", "destination", "fieldName"];
    else headers = [];
    const csv = [headers.join(","), ...output.map((r) => headers.map((h) => `"${String(r[h] ?? "").replaceAll('"', '""')}"`).join(","))].join("\r\n");
    const suffix = ({ boxes: "page-boxes", duplicates: "duplicate-pages", fonts: "fonts", links: "links", annotations: "annotations" } as const)[mode as "boxes" | "duplicates" | "fonts" | "links" | "annotations"];
    const note = mode === "duplicates" ? `visual estimate, threshold ${threshold}%` : mode === "fonts" ? "font resources and detectable embedding status; font subset names may be abbreviated" : `${output.length} records`;
    setResult({ blob: new Blob([csv], { type: "text/csv;charset=utf-8" }), name: `${baseName(file.name)}_${suffix}.csv`, meta: `${note} · ${pageCount} pages scanned` }); setP(100);
  });
  const headings: Record<PdfMode, string> = { margin: "Margin size", boxes: "Page boxes", duplicates: "Similarity threshold", fonts: "Font report", links: "Link report", annotations: "Annotation report" };
  const action: Record<PdfMode, string> = { margin: "Add margins", boxes: "Inspect page boxes", duplicates: "Find duplicate pages", fonts: "Inspect fonts", links: "Extract links", annotations: "Inspect annotations" };
  const info = usePdfInfo(file?.buf, mode === "duplicates" ? "view" : "strict");
  const limit = MAX_PAGES;
  const preview = file && <div className="card space-y-3 p-4"><p className="text-sm">PDF: <strong>{file.name}</strong> · {fmtSize(file.size)}</p><PdfSummary info={info} limit={limit} />{rows.length > 0 && <div className="overflow-x-auto"><table className="w-full text-left text-xs"><thead><tr>{Object.keys(rows[0]).map((h) => <th className="border-b border-[var(--line)] p-2" key={h}>{h}</th>)}</tr></thead><tbody>{rows.map((row, i) => <tr key={i}>{Object.values(row).map((v, j) => <td className="border-b border-[var(--line)] p-2" key={j}>{v}</td>)}</tr>)}</tbody></table>{result && <p className="text-xs text-[var(--muted)]">Previewing up to 20 rows; download the CSV for the complete report.</p>}</div>}</div>;
  return <Shell upload={<UploadZone accept={PDF_ACCEPT} multiple={false} onFiles={add} title={file ? "Replace PDF" : "Drop a PDF here"} subtitle={mode === "margin" ? "Adds equal space around page content while retaining vector content" : "Analyzes the PDF locally and exports a CSV report"} compact={!!file} />} preview={preview} options={file && <div className="card space-y-3 p-4"><SectionLabel>{headings[mode]}</SectionLabel>{mode === "margin" ? <SliderField label="Margin" value={margin} min={0} max={100} onChange={setMargin} display={`${margin} pt`} /> : mode === "duplicates" ? <SliderField label="Maximum thumbnail difference" value={threshold * 10} min={0} max={100} onChange={(v) => setThreshold(v / 10)} display={`${threshold.toFixed(1)}%`} /> : <p className="text-sm text-[var(--muted)]">{mode === "fonts" ? "Reports font resources referenced by extractable page text. PDF.js may not resolve every font family; embedded status is not inferred." : mode === "boxes" ? "Reports MediaBox, CropBox, BleedBox, TrimBox and ArtBox in PDF points." : mode === "links" ? "Extracts supported link annotations, URL actions and page destinations." : mode === "annotations" ? "Lists supported PDF.js annotations, including page, type and available text." : ""}</p>}</div>} action={{ label: action[mode], disabled: !file || info.total > limit, busy, onClick: process }} progress={progress} result={result} onReset={() => { reset(); setRows([]); }} />;
}

export const PdfMarginAdjusterTool = () => <CsvTool mode="margin" />;
export const PdfPageBoxInspectorTool = () => <CsvTool mode="boxes" />;
export const PdfDuplicatePageDetectorTool = () => <CsvTool mode="duplicates" />;
export const PdfFontInspectorTool = () => <CsvTool mode="fonts" />;
export const PdfLinkExtractorTool = () => <CsvTool mode="links" />;
export const PdfAnnotationInspectorTool = () => <CsvTool mode="annotations" />;
