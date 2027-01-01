"use client";

import { takeView, takePdf, PdfSummary, usePdfInfo, useLatestRead } from "./pdf-guidance";

import { InputGuidance, InlineValidationMessage } from "./media-guidance";

import { useCallback, useState, type ChangeEvent } from "react";
import { loadJSZip } from "@/lib/lazy-deps";
import type { PDFField } from "pdf-lib";
import { UploadZone } from "@/components/upload-zone";
import { Shell } from "./shell";
import { useProcessor, SectionLabel, type PdfFile } from "./shared";
import { PDF_ACCEPT, baseName, fmtSize } from "@/lib/utils";
import { toast } from "@/lib/toast";

const MAX_PDF_BYTES = 100 * 1024 * 1024;
const MAX_ANALYSIS_PAGES = 200;
const MAX_ATTACHMENTS = 100;
const MAX_ATTACHMENT_BYTES = 50 * 1024 * 1024;
const tick = () => new Promise<void>((resolve) => setTimeout(resolve, 0));
type Row = Record<string, string | number>;

function usePdfSource(onChange?: () => void) {
  const [file, setFile] = useState<PdfFile | null>(null);
  const begin = useLatestRead();
  const add = useCallback(async (files: File[]) => {
    const chosen = files.find((f) => f.type === "application/pdf" || /\.pdf$/i.test(f.name));
    if (!chosen) { toast("Choose a PDF file."); return; }
    if (chosen.size > MAX_PDF_BYTES) { toast("PDF processing is limited to 100 MB per file."); return; }
    try {
      const current = begin();
      const buf = await chosen.arrayBuffer();
      if (!current()) return;
      setFile({ id: 1, name: chosen.name, size: chosen.size, buf });
      onChange?.();
    } catch { toast("Could not read the selected PDF."); }
  }, [onChange, begin]);
  return { file, setFile, add };
}

function csvCell(value: string | number) { return `"${String(value).replaceAll('"', '""')}"`; }
function toCsv(rows: Row[], emptyHeaders: string[] = []) {
  const headers = rows.length ? Object.keys(rows[0]) : emptyHeaders;
  return [headers.map(csvCell).join(","), ...rows.map((r) => headers.map((h) => csvCell(r[h] ?? "")).join(","))].join("\r\n");
}
function rowsView(rows: Row[], result: boolean) {
  if (!rows.length) return null;
  return <div className="overflow-x-auto"><table className="w-full text-left text-xs"><thead><tr>{Object.keys(rows[0]).map((h) => <th className="border-b border-[var(--line)] p-2" key={h}>{h}</th>)}</tr></thead><tbody>{rows.slice(0, 20).map((row, i) => <tr key={i}>{Object.values(row).map((v, j) => <td className="border-b border-[var(--line)] p-2" key={j}>{v}</td>)}</tr>)}</tbody></table>{result && rows.length > 20 && <p className="mt-2 text-xs text-[var(--muted)]">Showing 20 rows. Download the report for all {rows.length} records.</p>}</div>;
}
function numberInput(label: string, value: number, onChange: (n: number) => void, min = 0, max = 5000, step = 1) {
  return <label className="block min-w-0 text-sm">{label}<input className="input mt-1 w-full" aria-label={label} type="number" min={min} max={max} step={step} value={value} onChange={(e) => onChange(e.target.value === "" ? 0 : Number(e.target.value))} /></label>;
}
function filePreview(file: PdfFile | null, rows: Row[], result: boolean) {
  if (!file) return null;
  return <div className="card space-y-3 p-4"><p className="text-sm">PDF: <strong>{file.name}</strong> · {fmtSize(file.size)}</p>{rowsView(rows, result)}</div>;
}
function pdfBlob(bytes: Uint8Array, name: string, meta: string) {
  return { blob: new Blob([bytes as BlobPart], { type: "application/pdf" }), name, meta };
}
function safeFilename(name: string, fallback: string) {
  const base = name.replace(/^.*[\\/]/, "").normalize("NFKC").replace(/[\u0000-\u001f\u007f]/g, "").replace(/[<>:"/\\|?*]/g, "_").replace(/^\.+/, "").trim();
  return (base || fallback).slice(0, 180);
}
function uniqueFilename(name: string, used: Set<string>, index: number) {
  const safe = safeFilename(name, `attachment-${index + 1}.bin`);
  const dot = safe.lastIndexOf("."), stem = dot > 0 ? safe.slice(0, dot) : safe, ext = dot > 0 ? safe.slice(dot) : "";
  let candidate = safe, suffix = 2;
  while (used.has(candidate.toLowerCase())) candidate = `${stem} (${suffix++})${ext}`;
  used.add(candidate.toLowerCase()); return candidate;
}

function PdfPageBoxEditor() {
  const { progress, result, setResult, busy, run, reset } = useProcessor();
  const [box, setBox] = useState("CropBox");
  const [left, setLeft] = useState(12), [right, setRight] = useState(12), [top, setTop] = useState(12), [bottom, setBottom] = useState(12);
  const [rows, setRows] = useState<Row[]>([]);
  const clearOnUpload = useCallback(() => { setRows([]); setResult(null); }, [setResult]);
  const { file, setFile, add } = usePdfSource(clearOnUpload);
  const info = usePdfInfo(file?.buf, "strict");
  const limit = 1000;
  const process = () => run(async (setP) => {
    if (!file) return;
    const values = [left, right, top, bottom];
    if (values.some((v) => !Number.isFinite(v) || v < 0 || v > 5000)) throw new Error("Enter margins from 0 to 5,000 PDF points.");
    const { PDFDocument } = await import("@/lib/pdf-doc");
    const pdf = await takePdf(file.buf, true);
    const pages = pdf.getPages();
    if (!pages.length || pages.length > 1000) throw new Error("Box editing supports PDFs with 1–1,000 pages.");
    const report: Row[] = [];
    for (let i = 0; i < pages.length; i++) {
      const page = pages[i], media = page.getMediaBox(), x = media.x + left, y = media.y + bottom;
      const width = media.width - left - right, height = media.height - top - bottom;
      if (width <= 0 || height <= 0) throw new Error(`Margins leave no usable area on page ${i + 1}. Reduce the margins.`);
      if (box === "MediaBox") page.setMediaBox(x, y, width, height);
      else if (box === "CropBox") page.setCropBox(x, y, width, height);
      else if (box === "TrimBox") page.setTrimBox(x, y, width, height);
      else if (box === "BleedBox") page.setBleedBox(x, y, width, height);
      else page.setArtBox(x, y, width, height);
      report.push({ page: i + 1, box, x: x.toFixed(2), y: y.toFixed(2), width: width.toFixed(2), height: height.toFixed(2) });
      setP(10 + 75 * (i + 1) / pages.length, `Editing page box ${i + 1}/${pages.length}…`); await tick();
    }
    const bytes = await pdf.save(); setRows(report);
    setResult(pdfBlob(bytes, `${baseName(file.name)}_${box.toLowerCase()}-edited.pdf`, `${pages.length} pages · ${box} reset relative to each MediaBox · page content is not moved or scaled`)); setP(100);
  });
  const options = file && <div className="card space-y-4 p-4"><SectionLabel>Page box margins</SectionLabel><label className="block max-w-sm text-sm">Box to edit<select className="input mt-1 w-full" aria-label="Box to edit" value={box} onChange={(e) => { setBox(e.target.value); reset(); }}><option>CropBox</option><option>MediaBox</option><option>TrimBox</option><option>BleedBox</option><option>ArtBox</option></select></label><div className="grid grid-cols-2 gap-3">{numberInput("Left margin (pt)", left, setLeft)}{numberInput("Right margin (pt)", right, setRight)}{numberInput("Top margin (pt)", top, setTop)}{numberInput("Bottom margin (pt)", bottom, setBottom)}</div><p className="text-xs text-[var(--muted)]">The selected box is set relative to each page’s MediaBox. Editing MediaBox can change the visible page area; content and annotations are not transformed.</p></div>;
  return <Shell upload={<UploadZone accept={PDF_ACCEPT} multiple={false} onFiles={add} title={file ? "Replace PDF" : "Drop a PDF here"} subtitle="Adjust a supported page box without rasterizing content" compact={!!file} />} preview={<>{filePreview(file, rows, !!result)}{file && <PdfSummary info={info} limit={limit} />}</>} options={options} action={{ label: "Edit page boxes", disabled: !file || info.total > limit, busy, onClick: process }} progress={progress} result={result} onReset={() => { setFile(null); setRows([]); reset(); }} />;
}

interface PageMetrics extends Row {
  page: number;
  pixels: number;
  colorPercent: number;
  grayPercent: number;
  meanLuminance: number;
  cyan: number;
  magenta: number;
  yellow: number;
  black: number;
  dominant: string;
}

async function renderedPageMetrics(file: PdfFile, setP: (pct: number, msg?: string) => void): Promise<PageMetrics[]> {
  let doc: Awaited<ReturnType<(typeof import("pdfjs-dist"))["getDocument"]>["promise"]> | null = null;
  try {
    doc = await takeView(file.buf);
    if (!doc.numPages || doc.numPages > MAX_ANALYSIS_PAGES) throw new Error(`Rendered analysis is limited to 1–${MAX_ANALYSIS_PAGES} pages per PDF.`);
    const rows: PageMetrics[] = [];
    for (let n = 1; n <= doc.numPages; n++) {
      setP(8 + 78 * n / doc.numPages, `Rendering page ${n}/${doc.numPages}…`);
      const page = await doc.getPage(n), initial = page.getViewport({ scale: 1 });
      const scale = Math.min(1, 512 / Math.max(initial.width, initial.height), Math.sqrt(262_144 / (initial.width * initial.height)));
      const view = page.getViewport({ scale }), canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.ceil(view.width)); canvas.height = Math.max(1, Math.ceil(view.height));
      const ctx = canvas.getContext("2d", { willReadFrequently: true });
      if (!ctx) throw new Error("Canvas is unavailable for local PDF rendering.");
      ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, canvas.width, canvas.height);
      await page.render({ canvasContext: ctx, viewport: view }).promise;
      const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data, total = canvas.width * canvas.height;
      let colored = 0, gray = 0, lumSum = 0, cSum = 0, mSum = 0, ySum = 0, kSum = 0;
      const histogram = new Map<number, number>();
      for (let i = 0; i < data.length; i += 4) {
        const r = data[i], g = data[i + 1], b = data[i + 2], max = Math.max(r, g, b), min = Math.min(r, g, b);
        if (max - min > 12) colored++; else gray++;
        lumSum += (.2126 * r + .7152 * g + .0722 * b) / 255;
        const rn = r / 255, gn = g / 255, bn = b / 255, k = 1 - Math.max(rn, gn, bn), denom = Math.max(1e-8, 1 - k);
        cSum += (1 - rn - k) / denom; mSum += (1 - gn - k) / denom; ySum += (1 - bn - k) / denom; kSum += k;
        const key = ((r >> 5) << 6) | ((g >> 5) << 3) | (b >> 5); histogram.set(key, (histogram.get(key) ?? 0) + 1);
      }
      const dominant = [...histogram.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([key]) => `#${(((key >> 6) & 7) * 36).toString(16).padStart(2, "0")}${(((key >> 3) & 7) * 36).toString(16).padStart(2, "0")}${((key & 7) * 36).toString(16).padStart(2, "0")}`.toUpperCase()).join(" ");
      rows.push({ page: n, pixels: total, colorPercent: colored * 100 / total, grayPercent: gray * 100 / total, meanLuminance: lumSum * 100 / total, cyan: cSum * 100 / total, magenta: mSum * 100 / total, yellow: ySum * 100 / total, black: kSum * 100 / total, dominant });
      page.cleanup(); canvas.width = 0; canvas.height = 0; await tick();
    }
    return rows;
  } finally {
    if (doc) await doc.destroy();
  }
}

function PdfRenderReport({ mode }: { mode: "color" | "ink" | "cost" }) {
  const { progress, result, setResult, busy, run, reset } = useProcessor();
  const [rows, setRows] = useState<Row[]>([]);
  const [monoRate, setMonoRate] = useState(0.1), [colorRate, setColorRate] = useState(0.5);
  const clearOnUpload = useCallback(() => { setRows([]); setResult(null); }, [setResult]);
  const { file, setFile, add } = usePdfSource(clearOnUpload);
  const info = usePdfInfo(file?.buf, "view");
  const limit = MAX_ANALYSIS_PAGES;
  const titles = { color: "PDF Color Usage Analyzer", ink: "PDF Ink Coverage Estimator", cost: "PDF Print Cost Calculator" };
  const labels = { color: "Analyze color usage", ink: "Estimate ink coverage", cost: "Estimate print cost" };
  const process = () => run(async (setP) => {
    if (!file) return;
    const metrics = await renderedPageMetrics(file, setP);
    let report: Row[], meta: string, suffix: string;
    if (mode === "color") {
      report = metrics.map((r) => ({ page: r.page, pixelsSampled: r.pixels, estimatedColorPixelsPercent: r.colorPercent.toFixed(2), estimatedGrayscalePixelsPercent: r.grayPercent.toFixed(2), meanLuminancePercent: r.meanLuminance.toFixed(2), dominantQuantizedColors: r.dominant }));
      meta = `${report.length} pages · locally rendered at up to 512 px per side · sampled color ratios are approximate`; suffix = "color-usage";
    } else if (mode === "ink") {
      report = metrics.map((r) => ({ page: r.page, approximateCyanPercent: r.cyan.toFixed(2), approximateMagentaPercent: r.magenta.toFixed(2), approximateYellowPercent: r.yellow.toFixed(2), approximateBlackPercent: r.black.toFixed(2), approximateTotalInkPercent: (r.cyan + r.magenta + r.yellow + r.black).toFixed(2) }));
      meta = `${report.length} pages · approximate RGB-to-CMYK coverage from low-resolution renders; not a press-ready ink limit`; suffix = "ink-coverage-estimate";
    } else {
      if (![monoRate, colorRate].every((v) => Number.isFinite(v) && v >= 0 && v <= 10000)) throw new Error("Enter non-negative per-page costs up to 10,000.");
      const colorPages = metrics.filter((r) => r.colorPercent >= 0.5).length, monoPages = metrics.length - colorPages;
      const total = monoPages * monoRate + colorPages * colorRate;
      report = metrics.map((r) => { const type = r.colorPercent >= 0.5 ? "color" : "monochrome", rate = type === "color" ? colorRate : monoRate; return { page: r.page, estimatedType: type, estimatedColorPixelsPercent: r.colorPercent.toFixed(2), costPerPage: rate.toFixed(2), estimatedCost: rate.toFixed(2) }; });
      meta = `${metrics.length} pages · ${monoPages} estimated monochrome + ${colorPages} color · estimated total ${total.toFixed(2)} (currency units) · classification is approximate`; suffix = "print-cost-estimate";
    }
    setRows(report);
    const csv = toCsv(report, ["page"]);
    setResult({ blob: new Blob([csv], { type: "text/csv;charset=utf-8" }), name: `${baseName(file.name)}_${suffix}.csv`, meta }); setP(100);
  });
  const options = file && <div className="card space-y-4 p-4"><SectionLabel>{mode === "cost" ? "Per-page printing cost" : "Report details"}</SectionLabel>{mode === "cost" ? <div className="grid gap-3 sm:grid-cols-2">{numberInput("Monochrome cost per page", monoRate, setMonoRate, 0, 10000, 0.01)}{numberInput("Color cost per page", colorRate, setColorRate, 0, 10000, 0.01)}<p className="sm:col-span-2 text-xs text-[var(--muted)]">A page is estimated as color when at least 0.5% of sampled pixels contain visible chroma. The estimate is approximate; rates are in user-defined currency units.</p></div> : <p className="text-sm text-[var(--muted)]">{mode === "color" ? "Pages are rendered locally at low resolution. A color pixel has a channel spread above 12/255; dominant colors are quantized estimates." : "Coverage is estimated from rendered RGB pixels and an approximate CMYK conversion. This is not a printer-specific profile or exact ink measurement."} Up to 200 pages are analyzed.</p>}</div>;
  return <Shell upload={<UploadZone accept={PDF_ACCEPT} multiple={false} onFiles={add} title={file ? "Replace PDF" : "Drop a PDF here"} subtitle="Analyzes local page renders and exports a CSV report" compact={!!file} />} preview={<>{filePreview(file, rows, !!result)}{file && <PdfSummary info={info} limit={limit} />}</>} options={options} action={{ label: labels[mode], disabled: !file || info.total > limit, busy, onClick: process }} progress={progress} result={result} onReset={() => { setFile(null); setRows([]); reset(); }} />;
}

function PdfAttachmentExtractor() {
  const { progress, result, setResult, busy, run, reset } = useProcessor();
  const [rows, setRows] = useState<Row[]>([]);
  const clearOnUpload = useCallback(() => { setRows([]); setResult(null); }, [setResult]);
  const { file, setFile, add } = usePdfSource(clearOnUpload);
  const process = () => run(async (setP) => {
    if (!file) return;
    const { ensurePdfWorker, pdfjsLib } = await import("@/lib/pdf-view");
    ensurePdfWorker(); const task = pdfjsLib.getDocument({ data: new Uint8Array(file.buf.slice(0)) });
    let doc: Awaited<ReturnType<(typeof import("pdfjs-dist"))["getDocument"]>["promise"]> | null = null;
    try {
      doc = await task.promise; const raw = await doc.getAttachments() as Record<string, { filename?: string; content: Uint8Array; description?: string }> | null;
      const attachments = Object.entries(raw ?? {}).map(([key, item]) => ({ key, ...item }));
      if (!attachments.length) throw new Error("No supported embedded files were found in this PDF.");
      if (attachments.length > MAX_ATTACHMENTS) throw new Error(`Extraction is limited to ${MAX_ATTACHMENTS} attachments.`);
      const total = attachments.reduce((sum, a) => sum + a.content.byteLength, 0);
      if (total > MAX_ATTACHMENT_BYTES) throw new Error("Extracted attachments exceed the 50 MB total safety limit.");
      const { default: JSZip } = await loadJSZip();
      const zip = new JSZip(), used = new Set<string>(), report: Row[] = [];
      attachments.forEach((a, i) => {
        const name = uniqueFilename(a.filename || a.key, used, i); zip.file(name, a.content, { createFolders: false });
        report.push({ file: name, sizeBytes: a.content.byteLength, description: a.description ?? "" });
      });
      setP(70, "Packaging attachments…");
      const blob = await zip.generateAsync({ type: "blob", compression: "DEFLATE", compressionOptions: { level: 4 } }, (meta) => setP(70 + meta.percent * 0.28, "Packaging attachments…"));
      setRows(report); setResult({ blob, name: `${baseName(file.name)}_attachments.zip`, meta: `${attachments.length} embedded files · ${fmtSize(total)} total · files are extracted but never opened or executed` }); setP(100);
    } finally { if (doc) await doc.destroy(); else await task.destroy(); }
  });
  return <Shell upload={<UploadZone accept={PDF_ACCEPT} multiple={false} onFiles={add} title={file ? "Replace PDF" : "Drop a PDF here"} subtitle="Extract supported embedded files into a ZIP archive" compact={!!file} />} preview={filePreview(file, rows, !!result)} options={file && <div className="card p-4"><SectionLabel>Attachment safety</SectionLabel><p className="text-sm text-[var(--muted)]">Processes locally. Up to 100 attachments and 50 MB of extracted data are supported. Embedded files are never executed.</p></div>} action={{ label: "Extract attachments", disabled: !file, busy, onClick: process }} progress={progress} result={result} onReset={() => { setFile(null); setRows([]); reset(); }} />;
}

function PdfAttachmentEmbedder() {
  const { progress, result, setResult, busy, run, reset } = useProcessor();
  const [attachments, setAttachments] = useState<File[]>([]);
  const clearOnUpload = useCallback(() => { setAttachments([]); setResult(null); }, [setResult]);
  const { file, setFile, add } = usePdfSource(clearOnUpload);
  const process = () => run(async (setP) => {
    if (!file || !attachments.length) throw new Error("Choose a PDF and at least one attachment file.");
    if (attachments.length > MAX_ATTACHMENTS) throw new Error(`Embedding is limited to ${MAX_ATTACHMENTS} files.`);
    const total = attachments.reduce((sum, f) => sum + f.size, 0);
    if (total > MAX_ATTACHMENT_BYTES) throw new Error("Attachments are limited to 50 MB total.");
    const { PDFDocument } = await import("@/lib/pdf-doc");
    const pdf = await takePdf(file.buf, true);
    const used = new Set<string>();
    for (let i = 0; i < attachments.length; i++) {
      const f = attachments[i], name = uniqueFilename(f.name, used, i);
      setP(10 + 70 * (i + 1) / attachments.length, `Embedding ${i + 1}/${attachments.length}…`);
      await pdf.attach(await f.arrayBuffer(), name, { mimeType: f.type || "application/octet-stream", description: `Attached by ToolQube from ${name}` }); await tick();
    }
    const bytes = await pdf.save();
    setResult(pdfBlob(bytes, `${baseName(file.name)}_with-attachments.pdf`, `${pdf.getPageCount()} pages · ${attachments.length} embedded files · original page content preserved`)); setP(100);
  });
  const attachmentError = attachments.length > MAX_ATTACHMENTS ? "Choose up to 100 attachments." :
    attachments.reduce((sum, item) => sum + item.size, 0) > MAX_ATTACHMENT_BYTES ? "Choose attachments totaling 50 MiB or less." : "";
  const onAttachments = (e: ChangeEvent<HTMLInputElement>) => { const files = Array.from(e.target.files ?? []); if (files.some((f) => f.size > MAX_ATTACHMENT_BYTES)) { toast("Each attachment must be 50 MB or smaller."); return; } setAttachments(files); setResult(null); };
  const preview = file && <div className="card space-y-3 p-4"><p className="text-sm">PDF: <strong>{file.name}</strong> · {fmtSize(file.size)}</p>{!attachments.length && <InputGuidance>Choose at least one attachment to embed.</InputGuidance>}{attachmentError && <InlineValidationMessage>{attachmentError}</InlineValidationMessage>}{attachments.length > 0 && <ul className="space-y-1 text-sm">{attachments.map((f, i) => <li key={`${f.name}-${i}`} className="flex justify-between gap-3"><span className="truncate">{safeFilename(f.name, `file-${i + 1}`)}</span><span className="shrink-0 text-[var(--muted)]">{fmtSize(f.size)}</span></li>)}</ul>}</div>;
  return <Shell upload={<><UploadZone accept={PDF_ACCEPT} multiple={false} onFiles={add} title={file ? "Replace PDF" : "Drop a PDF here"} subtitle="Choose the PDF that will contain your embedded files" compact={!!file} />{file && <div className="card space-y-3 p-4"><SectionLabel>Files to embed</SectionLabel><input className="input block w-full" type="file" multiple aria-label="Files to embed" onChange={onAttachments} /><p className="text-xs text-[var(--muted)]">Up to 100 files and 50 MB total. Embedded files are inert attachments; this tool never runs them.</p></div>}</>} preview={preview} action={{ label: "Embed attachments", disabled: !file || !!attachmentError || !attachments.length, busy, onClick: process }} progress={progress} result={result} onReset={() => { setFile(null); setAttachments([]); reset(); }} />;
}

type FieldValue = string | string[] | boolean | null;
function readFieldValue(field: PDFField): FieldValue {
  const value = field as unknown as { getText?: () => string | undefined; getSelected?: () => string | string[] | undefined; isChecked?: () => boolean };
  try {
    if (value.getText) return value.getText() ?? "";
    if (value.isChecked) return value.isChecked();
    if (value.getSelected) return value.getSelected() ?? [];
  } catch { return null; }
  return null;
}
function getFieldType(field: PDFField, lib: typeof import("pdf-lib")): string {
  if (field instanceof lib.PDFTextField) return "Text";
  if (field instanceof lib.PDFCheckBox) return "CheckBox";
  if (field instanceof lib.PDFRadioGroup) return "RadioGroup";
  if (field instanceof lib.PDFDropdown) return "Dropdown";
  if (field instanceof lib.PDFOptionList) return "OptionList";
  if (field instanceof lib.PDFButton) return "Button";
  if (field instanceof lib.PDFSignature) return "Signature";
  return "Other";
}
function PdfFormReport({ mode }: { mode: "inspect" | "export" }) {
  const { progress, result, setResult, busy, run, reset } = useProcessor();
  const [rows, setRows] = useState<Row[]>([]), [format, setFormat] = useState<"json" | "csv">("json");
  const clearOnUpload = useCallback(() => { setRows([]); setResult(null); }, [setResult]);
  const { file, setFile, add } = usePdfSource(clearOnUpload);
  const process = () => run(async (setP) => {
    if (!file) return;
    const pdfLib = await import("pdf-lib");
    const { PDFDocument } = pdfLib;
    const pdf = await takePdf(file.buf, true);
    const fields = pdf.getForm().getFields();
    const values = fields.map((field) => ({ name: field.getName(), type: getFieldType(field, pdfLib), value: readFieldValue(field) }));
    const report: Row[] = mode === "inspect" ? values.map((f) => ({ fieldName: f.name, fieldType: f.type, currentValue: Array.isArray(f.value) ? f.value.join("; ") : f.value === null ? "unavailable" : String(f.value) })) : values.map((f) => ({ fieldName: f.name, value: f.value === null ? "" : Array.isArray(f.value) ? f.value.join("; ") : String(f.value) }));
    const body = mode === "export" && format === "json" ? JSON.stringify(values.map(({ name, value }) => ({ name, value })), null, 2) : toCsv(report, mode === "inspect" ? ["fieldName", "fieldType", "currentValue"] : ["fieldName", "value"]);
    const ext = mode === "export" && format === "json" ? "json" : "csv", mime = ext === "json" ? "application/json" : "text/csv;charset=utf-8";
    setRows(report); setResult({ blob: new Blob([body], { type: mime }), name: `${baseName(file.name)}_form-${mode}.${ext}`, meta: `${fields.length} supported AcroForm fields · values are read locally; XFA-only forms are not interpreted` }); setP(100);
  });
  const options = file && <div className="card space-y-3 p-4"><SectionLabel>{mode === "inspect" ? "Supported field types" : "Export format"}</SectionLabel>{mode === "inspect" ? <p className="text-sm text-[var(--muted)]">Lists supported AcroForm field names, field classes and current values. XFA-only forms and unsupported custom fields are not interpreted.</p> : <label className="block max-w-sm text-sm">Format<select className="input mt-1 w-full" aria-label="Export format" value={format} onChange={(e) => setFormat(e.target.value as "json" | "csv")}><option value="json">JSON</option><option value="csv">CSV</option></select></label>}</div>;
  return <Shell upload={<UploadZone accept={PDF_ACCEPT} multiple={false} onFiles={add} title={file ? "Replace PDF" : "Drop a PDF here"} subtitle="Read supported AcroForm fields without changing the PDF" compact={!!file} />} preview={filePreview(file, rows, !!result)} options={options} action={{ label: mode === "inspect" ? "Inspect form fields" : "Export form data", disabled: !file, busy, onClick: process }} progress={progress} result={result} onReset={() => { setFile(null); setRows([]); reset(); }} />;
}

export const PdfPageBoxEditorTool = PdfPageBoxEditor;
export const PdfColorUsageAnalyzerTool = () => <PdfRenderReport mode="color" />;
export const PdfInkCoverageEstimatorTool = () => <PdfRenderReport mode="ink" />;
export const PdfPrintCostCalculatorTool = () => <PdfRenderReport mode="cost" />;
export const PdfAttachmentExtractorTool = PdfAttachmentExtractor;
export const PdfAttachmentEmbedderTool = PdfAttachmentEmbedder;
export const PdfFormFieldInspectorTool = () => <PdfFormReport mode="inspect" />;
export const PdfFormDataExporterTool = () => <PdfFormReport mode="export" />;
