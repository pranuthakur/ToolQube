"use client";

import { PdfSummary, usePdfInfo, useLatestRead } from "./pdf-guidance";

import { GuidedInput, InputGuidance } from "./media-guidance";

import { useState } from "react";
import { UploadZone } from "@/components/upload-zone";
import { ResultCard } from "@/components/result-card";
import { toast } from "@/lib/toast";
import { PDF_ACCEPT, fmtSize } from "@/lib/utils";
import { SectionLabel, useProcessor, type PdfFile } from "./shared";
import { Shell } from "./shell";
import { parsePdfPageRange } from "@/lib/pdf-mission-utils";

const MAX_PDF = 50 * 1024 * 1024;
function useSinglePdf() {
  const [file, setFile] = useState<PdfFile | null>(null);
  const begin = useLatestRead();
  const onFiles = (files: File[], inspect?: (buffer: ArrayBuffer, current: () => boolean) => void) => {
    const source = files.find((candidate) => candidate.type === "application/pdf" || /\.pdf$/i.test(candidate.name));
    if (!source) { toast("Choose a PDF file."); return; }
    if (source.size > MAX_PDF) { toast("PDF input is limited to 50 MB."); return; }
    const current = begin();
    void source.arrayBuffer().then((buf) => { if (current()) { setFile({ id: Date.now(), name: source.name, size: source.size, buf }); inspect?.(buf, current); } }).catch(() => toast("Could not read that PDF."));
  };
  const reset = () => { begin(); setFile(null); };
  return { file, onFiles, reset };
}

function PdfPanel({ file, onFiles, resetFile, title, button, process, options, preview, disabled = false }: {
  file: PdfFile | null; onFiles: (files: File[]) => void; resetFile: () => void; title: string; button: string;
  process: (file: PdfFile) => Promise<{ blob: Blob; name: string; meta: string; preview?: string }>;
  options?: React.ReactNode; preview?: React.ReactNode; disabled?: boolean;
}) {
  const { progress, result, busy, run, reset, setResult } = useProcessor();
  const action = () => run(async (setP) => {
    if (!file) throw new Error("Choose a PDF file first.");
    setP(15, "Reading PDF locally…");
    const output = await process(file);
    setP(90, "Preparing download…"); setResult(output); setP(100, "Complete");
  });
  return <Shell
    upload={<UploadZone accept={PDF_ACCEPT} multiple={false} onFiles={onFiles} title={file ? "Choose another PDF" : "Drop a PDF file here"} subtitle="PDF stays on this device · maximum 50 MB" />}
    preview={<>{file && <div className="card p-4 text-sm"><p className="truncate font-medium">{file.name}</p><p className="mt-1 text-xs text-[var(--muted)]">{fmtSize(file.size)}</p></div>}{preview}</>}
    options={<>{options}{file && disabled && title.includes("Form Field") && <InputGuidance>Select a supported form field and complete the required options.</InputGuidance>}</>}
    action={{ label: button, disabled: !file || disabled, busy, onClick: action }}
    progress={progress} result={result} onReset={() => { reset(); resetFile(); }}
  />;
}

function PdfReportTool({ title, button, operation, note }: { title: string; button: string; operation: (file: PdfFile) => Promise<{ blob: Blob; name: string; meta: string; preview?: string }>; note: string }) {
  const upload = useSinglePdf();
  return <PdfPanel file={upload.file} onFiles={upload.onFiles} resetFile={upload.reset} title={title} button={button} process={(file) => operation(file)} options={<p className="card p-4 text-xs text-[var(--muted)]">{note}</p>} />;
}

export function PdfBrokenLinkCheckerTool() {
  return <PdfReportTool title="PDF Broken Link Checker" button="Check PDF links" operation={async (file) => (await import("@/lib/pdf-mission-300")).inspectPdfLinks(file.buf, file.name)} note="Checks link annotation syntax and internal page references. External URL availability is never inferred because links are not fetched." />;
}
export function PdfAccessibilityInspectorTool() {
  return <PdfReportTool title="PDF Accessibility Inspector" button="Inspect accessibility indicators" operation={async (file) => (await import("@/lib/pdf-mission-300")).inspectPdfAccessibility(file.buf, file.name)} note="Checks language, title, tagging and structure-tree indicators. This is a detectable-issues report, not PDF/UA certification or a substitute for manual review." />;
}
export function PdfOcgInspectorTool() {
  return <PdfReportTool title="PDF Optional Content Group Inspector" button="Inspect PDF layers" operation={async (file) => (await import("@/lib/pdf-mission-300")).inspectPdfOcg(file.buf, file.name)} note="Lists supported optional content groups and default visibility without executing actions or changing layer content." />;
}

export function PdfPageRangeRepeaterTool() {
  const upload = useSinglePdf();
  const [range, setRange] = useState("1");
  const [repeat, setRepeatCount] = useState("2");
  const repeatCount = Number(repeat);
  const [mode, setMode] = useState<"sequential" | "grouped">("grouped");
  const info = usePdfInfo(upload.file?.buf);
  const countError = !Number.isInteger(repeatCount) || repeatCount < 2 || repeatCount > 100 ? "Enter a whole number from 2 to 100." : "";
  let rangeError = "", orderPreview = "Enter pages and a repeat count to preview.";
  if (info.total) {
    try {
      const pages = parsePdfPageRange(range, info.total).map(page => page + 1);
      if (!countError && pages.length * repeatCount > 2000) rangeError = "Reduce the selection or repetitions to produce at most 2,000 pages.";
      else if (!countError) orderPreview = (mode === "grouped" ? Array.from({ length: repeatCount }, () => pages).flat() : pages.flatMap(page => Array(repeatCount).fill(page))).join(" → ");
    } catch (e) { rangeError = e instanceof Error ? e.message : "Check the page range."; }
  }
  return <PdfPanel file={upload.file} onFiles={upload.onFiles} resetFile={upload.reset} title="PDF Page Range Repeater" button="Repeat selected pages" process={async (file) => (await import("@/lib/pdf-mission-300")).repeatPdfPages(file.buf, file.name, range, repeatCount, mode)}
    options={<div className="card grid gap-4 p-4 sm:grid-cols-3"><label className="text-sm">Pages or ranges<GuidedInput error={rangeError} aria-label="Pages or ranges" className="input mt-1 w-full" value={range} onChange={(event) => setRange(event.target.value)} placeholder="1,3-5" /></label><label className="text-sm">Repeat count<GuidedInput error={countError} aria-label="Repeat count" type="number" min="2" max="100" className="input mt-1 w-full" value={repeat} onChange={(event) => setRepeatCount(event.target.value)} /></label><label className="text-sm">Order<select aria-label="Repeat order" className="input mt-1 w-full" value={mode} onChange={(event) => setMode(event.target.value as typeof mode)}><option value="grouped">Repeat range as a group</option><option value="sequential">Repeat each page sequentially</option></select></label></div>}
    preview={<div className="card p-4"><SectionLabel>Expected page order</SectionLabel>{upload.file && <PdfSummary info={info} />}<InputGuidance>Use increasing ranges separated by commas. Repeated page numbers are kept in the order entered.</InputGuidance><p className="break-words font-mono text-xs">{orderPreview}</p></div>} disabled={!info.total || !!countError || !!rangeError} />;
}

export function PdfPageInterleaverTool() {
  const [files, setFiles] = useState<Array<{ id: number; name: string; size: number; buf: ArrayBuffer }>>([]), [groupText, setGroupSize] = useState("1");
  const groupSize = Number(groupText);
  const groupError = !Number.isInteger(groupSize) || groupSize < 1 || groupSize > 50 ? "Choose a whole group size from 1 to 50." : "";
  const { progress, result, busy, run, reset, setResult } = useProcessor();
  const onFiles = (selected: File[]) => {
    const valid = selected.filter((file) => file.type === "application/pdf" || /\.pdf$/i.test(file.name));
    if (valid.length !== selected.length) toast("Only PDF files were added.");
    if (valid.length + files.length > 10) { toast("Choose up to 10 PDF files."); return; }
    for (const file of valid) if (file.size > MAX_PDF) { toast(`${file.name} exceeds the 50 MB limit.`); return; }
    void Promise.all(valid.map(async (file) => ({ id: Date.now() + Math.random(), name: file.name, size: file.size, buf: await file.arrayBuffer() }))).then((added) => setFiles((current) => [...current, ...added]));
  };
  const process = () => run(async (setP) => { if (files.length < 2) throw new Error("Choose at least two PDFs."); setP(15, "Reading PDF documents…"); const output = await (await import("@/lib/pdf-mission-300")).interleavePdfs(files.map((file) => ({ name: file.name, input: file.buf })), groupSize); setResult(output); setP(100, "Complete"); });
  const clear = () => { setFiles([]); reset(); };
  const upload = <div className="space-y-3"><UploadZone accept={PDF_ACCEPT} multiple onFiles={onFiles} title="Drop 2 to 10 PDF files" subtitle="Pages are interleaved locally; unequal lengths are supported" /><InputGuidance>{files.length < 2 ? "Select at least two PDFs to interleave." : "Documents alternate in the order shown. The combined limit is 2,000 pages."}</InputGuidance><ul className="space-y-2">{files.map((file) => <li key={file.id} className="card flex items-center gap-3 p-3 text-sm"><span className="min-w-0 flex-1 truncate">{file.name} · {fmtSize(file.size)}</span><button className="btn btn-ghost px-3 py-1" onClick={() => setFiles((current) => current.filter((item) => item.id !== file.id))} aria-label={`Remove ${file.name}`}>Remove</button></li>)}</ul></div>;
  return <Shell upload={upload} options={<label className="card block p-4 text-sm">Pages per document turn<GuidedInput error={groupError} aria-label="Pages per document turn" className="input ml-3 w-24" type="number" min="1" max="50" value={groupText} onChange={(event) => setGroupSize(event.target.value)} /><span className="mt-2 block text-xs text-[var(--muted)]">A group size of 1 alternates single pages; larger values interleave page groups. Remaining pages are appended as other documents run out.</span></label>} action={{ label: "Interleave PDF pages", disabled: files.length < 2 || !!groupError || busy, busy, onClick: process }} progress={progress} result={result} onReset={clear} />;
}

export function PdfTextLayerInspectorTool() {
  return <PdfReportTool title="PDF Text Layer Inspector" button="Inspect text coverage" operation={async (file) => (await import("@/lib/pdf-mission-300")).inspectPdfTextLayer(file.buf, file.name)} note="Counts selectable text per page. Empty text is an image-only or text-less candidate, not an OCR result; blank pages are possible." />;
}

export function PdfFormFieldRenamerTool() {
  const upload = useSinglePdf(), [names, setNames] = useState<string[]>([]), [oldName, setOld] = useState(""), [newName, setNew] = useState("");
  const onFiles = (files: File[]) => { upload.onFiles(files, async (buf, current) => (await import("@/lib/pdf-mission-300")).listPdfAcroFields(buf).then(({ fields }) => { if (!current()) return; const next = fields.map((field) => field.getName()); setNames(next); setOld(next[0] ?? ""); }).catch((error) => { if (!current()) return; setNames([]); toast(error instanceof Error ? error.message : "Could not inspect PDF fields."); })); };
  return <PdfPanel file={upload.file} onFiles={onFiles} resetFile={upload.reset} title="PDF Form Field Renamer" button="Rename field" process={async (file) => (await import("@/lib/pdf-mission-300")).renamePdfFormField(file.buf, file.name, oldName, newName)} options={<div className="card grid gap-3 p-4 sm:grid-cols-2"><label className="text-sm">Field<select aria-label="Field to rename" className="input mt-1 w-full" value={oldName} onChange={(event) => setOld(event.target.value)}>{names.map((name) => <option key={name} value={name}>{name}</option>)}</select></label><label className="text-sm">New unique field name<input aria-label="New field name" className="input mt-1 w-full" maxLength={128} value={newName} onChange={(event) => setNew(event.target.value)} /></label><p className="text-xs text-[var(--muted)] sm:col-span-2">Supports simple top-level AcroForm fields. Hierarchical names and XFA forms are rejected.</p></div>} disabled={!oldName || !newName.trim()} />;
}

export function PdfFormFieldRemoverTool() {
  const upload = useSinglePdf(), [names, setNames] = useState<string[]>([]), [selected, setSelected] = useState<string[]>([]);
  const onFiles = (files: File[]) => { upload.onFiles(files, async (buf, current) => (await import("@/lib/pdf-mission-300")).listPdfAcroFields(buf).then(({ fields }) => { if (!current()) return; const next = fields.map((field) => field.getName()); setNames(next); setSelected([]); }).catch((error) => { if (!current()) return; setNames([]); toast(error instanceof Error ? error.message : "Could not inspect PDF fields."); })); };
  return <PdfPanel file={upload.file} onFiles={onFiles} resetFile={upload.reset} title="PDF Form Field Remover" button="Remove selected fields" process={async (file) => (await import("@/lib/pdf-mission-300")).removePdfFormField(file.buf, file.name, selected)} options={<div className="card p-4"><SectionLabel>AcroForm fields to remove</SectionLabel>{names.length ? <div className="grid gap-2 sm:grid-cols-2">{names.map((name) => <label className="flex items-center gap-2 break-all text-sm" key={name}><input type="checkbox" checked={selected.includes(name)} onChange={(event) => setSelected((current) => event.target.checked ? [...current, name] : current.filter((entry) => entry !== name))} />{name}</label>)}</div> : <p className="text-sm text-[var(--muted)]">Choose a PDF with supported AcroForm fields.</p>}</div>} disabled={!selected.length} />;
}

export function PdfRevisionHistoryInspectorTool() {
  return <PdfReportTool title="PDF Revision History Inspector" button="Inspect revision markers" operation={async (file) => (await import("@/lib/pdf-mission-300")).inspectPdfRevisions(file.buf, file.name)} note="Scans raw PDF markers such as %%EOF, startxref and /Prev. Counts are heuristic and do not prove tampering or provide a complete forensic history." />;
}

export function PdfPageRotationAuditorTool() {
  return <PdfReportTool title="PDF Page Rotation Auditor" button="Audit page rotations" operation={async (file) => (await import("@/lib/pdf-mission-300")).auditPdfRotation(file.buf, file.name)} note="Reports page rotation metadata and compares successive pages. Rotated artwork and inherited page transforms may affect how pages appear." />;
}
