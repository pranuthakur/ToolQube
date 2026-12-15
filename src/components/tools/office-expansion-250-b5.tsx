"use client";

import { useState } from "react";
import { ResultCard } from "@/components/result-card";
import { UploadZone } from "@/components/upload-zone";
import { toast } from "@/lib/toast";
import { fmtSize } from "@/lib/utils";
import { cleanXlsxWorksheet, extractXlsxColumns, inspectXlsxFormulas, inspectXlsxNames, previewXlsxCleanup, readSafeXlsx, renameWorksheet } from "@/lib/office-xlsx";
import { extractDocxHeadings, inspectDocxSections, inspectDocxStyles, extractPptxText, inspectPptx } from "@/lib/office-document-b5";
import type { OfficeOutput } from "@/lib/office-expansion";
import { SectionLabel, useProcessor } from "./shared";

const MAX_OFFICE_BYTES = 50 * 1024 * 1024;
const DOCX_ACCEPT = { "application/vnd.openxmlformats-officedocument.wordprocessingml.document": [".docx"] };
const XLSX_ACCEPT = { "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": [".xlsx"] };
const PPTX_ACCEPT = { "application/vnd.openxmlformats-officedocument.presentationml.presentation": [".pptx"] };
type OfficeFile = { name: string; size: number; buffer: ArrayBuffer };
type Progress = (percent: number, message?: string) => void;

function useOfficeUpload(extension: "docx" | "xlsx" | "pptx", parseWorkbook = false) {
  const [file, setFile] = useState<OfficeFile | null>(null), [sheets, setSheets] = useState<string[]>([]);
  const accept = extension === "docx" ? DOCX_ACCEPT : extension === "xlsx" ? XLSX_ACCEPT : PPTX_ACCEPT;
  const onFiles = (files: File[]) => {
    const chosen = files[0]; if (!chosen) return;
    if (chosen.size > MAX_OFFICE_BYTES) { toast("Office files are limited to 50 MB."); return; }
    if (!chosen.name.toLowerCase().endsWith(`.${extension}`)) { toast(`Choose a .${extension} file.`); return; }
    void chosen.arrayBuffer().then(async (buffer) => {
      const names = parseWorkbook ? (await readSafeXlsx(buffer)).SheetNames : [];
      setFile({ name: chosen.name, size: chosen.size, buffer }); setSheets(names);
    }).catch((error) => toast(error instanceof Error ? error.message : `Could not read the .${extension} file.`));
  };
  const clear = () => { setFile(null); setSheets([]); };
  return { file, sheets, accept, onFiles, clear };
}

function OfficePanel({ title, extension, button, operation, note, field, formatOptions, initialFormat = "csv", includeNotes = false, previewOperation, showSheet = true }: {
  title: string; extension: "docx" | "xlsx" | "pptx"; button: string; operation: (file: OfficeFile, sheet: string, value: string, format: string, progress: Progress, includeNotes: boolean) => Promise<OfficeOutput>;
  note: string; field?: { label: string; placeholder: string; maxLength: number }; formatOptions?: Array<{ value: string; label: string }>; initialFormat?: string; includeNotes?: boolean; previewOperation?: (file: OfficeFile, sheet: string) => Promise<string>; showSheet?: boolean;
}) {
  const upload = useOfficeUpload(extension, extension === "xlsx");
  const [sheet, setSheet] = useState(""), [value, setValue] = useState(""), [format, setFormat] = useState(initialFormat), [includeSpeakerNotes, setIncludeSpeakerNotes] = useState(false), [preview, setPreview] = useState("");
  const { progress, result, busy, run, reset, setResult } = useProcessor();
  const clear = () => { upload.clear(); setSheet(""); setValue(""); setPreview(""); reset(); };
  const process = () => run(async (setP) => {
    if (!upload.file) throw new Error(`Choose a .${extension} file first.`);
    const effectiveSheet = sheet || upload.sheets[0] || "";
    if (showSheet && !effectiveSheet) throw new Error("Choose a worksheet.");
    const output = await operation(upload.file, effectiveSheet, value, format, setP, includeSpeakerNotes);
    setPreview(output.preview ?? ""); setResult({ blob: output.blob, name: output.name, meta: output.meta });
  });
  const previewBlanks = previewOperation ? () => run(async (setP) => {
    if (!upload.file) throw new Error("Choose an XLSX workbook first.");
    const report = await previewOperation(upload.file, sheet || upload.sheets[0] || "");
    setPreview(report); setP(100, "Preview ready");
  }) : null;
  return <div className="space-y-5">
    <div className="card space-y-4 p-5">
      <SectionLabel>{title}</SectionLabel>
      <UploadZone accept={upload.accept} multiple={false} onFiles={upload.onFiles} title={upload.file ? `Choose a different .${extension.toUpperCase()}` : `Drop a .${extension.toUpperCase()} file here`} subtitle={`Processed locally · maximum 50 MB`} compact={!!upload.file} />
      {upload.file && <div className="flex flex-wrap items-center gap-3 text-sm"><span className="min-w-0 flex-1 truncate">{upload.file.name} · {fmtSize(upload.file.size)}</span><button className="btn btn-ghost px-3 py-1.5 text-xs" onClick={clear}>Remove file</button></div>}
      {showSheet && upload.sheets.length > 0 && <label className="block text-sm">Worksheet<select aria-label="Worksheet" className="input mt-1 w-full" value={sheet || upload.sheets[0]} onChange={(event) => setSheet(event.target.value)}>{upload.sheets.map((name) => <option value={name} key={name}>{name}</option>)}</select></label>}
      {field && <label className="block text-sm">{field.label}<input aria-label={field.label} className="input mt-1 w-full font-mono" maxLength={field.maxLength} value={value} onChange={(event) => setValue(event.target.value)} placeholder={field.placeholder} /></label>}
      {formatOptions && <label className="block text-sm">Output format<select aria-label="Output format" className="input mt-1 w-full" value={format} onChange={(event) => setFormat(event.target.value)}>{formatOptions.map((option) => <option value={option.value} key={option.value}>{option.label}</option>)}</select></label>}
      {includeNotes && <label className="flex items-center gap-2 text-sm"><input aria-label="Include supported speaker notes" type="checkbox" checked={includeSpeakerNotes} onChange={(event) => setIncludeSpeakerNotes(event.target.checked)} />Include supported speaker notes</label>}
      <p className="text-xs text-[var(--muted)]">{note} ZIP entry and expansion limits are checked before Office parsers run. Macros and embedded scripts are never executed.</p>
      <div className="flex flex-wrap gap-2">{previewBlanks && <button className="btn btn-soft px-4 py-2.5 text-sm" disabled={!upload.file || busy} onClick={previewBlanks}>Preview empty ranges</button>}<button className="btn btn-primary px-5 py-2.5 text-sm" disabled={!upload.file || busy || !!field && !value.trim()} onClick={process}>{button}</button><button className="btn btn-ghost px-4 py-2.5 text-sm" disabled={!upload.file && !result} onClick={clear}>Reset</button></div>
    </div>
    {progress && <div className="card p-4" aria-live="polite">{progress.msg}</div>}
    {preview && <div className="card space-y-2 p-4"><SectionLabel>Preview / report</SectionLabel><pre className="max-h-96 overflow-auto whitespace-pre-wrap break-words font-mono text-xs">{preview.slice(0, 20_000)}</pre></div>}
    {result && <ResultCard blob={result.blob} filename={result.name} meta={result.meta} onReset={clear} />}
  </div>;
}

export function DocxHeadingExtractorTool() {
  return <OfficePanel title="DOCX Heading Extractor" extension="docx" button="Extract headings" operation={(file, _sheet, _value, format) => extractDocxHeadings(file.buffer, file.name, format as "markdown" | "text" | "json")} formatOptions={[{ value: "markdown", label: "Markdown" }, { value: "text", label: "Plain text" }, { value: "json", label: "JSON" }]} initialFormat="markdown" showSheet={false} note="Extracts headings from supported Word paragraph styles and outline levels in document order; it does not infer headings from visual appearance." />;
}

export function DocxSectionBreakInspectorTool() {
  return <OfficePanel title="DOCX Section Break Inspector" extension="docx" button="Inspect sections" operation={(file) => inspectDocxSections(file.buffer, file.name)} showSheet={false} note="Reports section start type, page setup and margins from supported word/document.xml section properties." />;
}

export function DocxStyleInspectorTool() {
  return <OfficePanel title="DOCX Style Inspector" extension="docx" button="Inspect styles" operation={(file) => inspectDocxStyles(file.buffer, file.name)} showSheet={false} note="Lists stored style names, inheritance references and selected paragraph/character properties. Inherited formatting is not computed." />;
}

export function XlsxSheetRenamerTool() {
  return <OfficePanel title="XLSX Sheet Renamer" extension="xlsx" button="Rename worksheet" field={{ label: "New worksheet name", placeholder: "1–31 valid Excel characters", maxLength: 31 }} operation={async (file, sheet, name) => renameWorksheet(await readSafeXlsx(file.buffer), sheet, name, file.name)} note="Updates standard quoted and unquoted worksheet formula references, including supported 3D range endpoints. INDIRECT, external-workbook and structured reference formulas are rejected because they cannot be rewritten reliably; formulas are not evaluated." />;
}

export function XlsxEmptyRowColumnCleanerTool() {
  return <OfficePanel title="XLSX Empty Row and Column Cleaner" extension="xlsx" button="Remove empty ranges" previewOperation={async (file, sheet) => {
    const preview = await previewXlsxCleanup(file.buffer, sheet);
    return JSON.stringify({ worksheet: sheet, ...preview, note: preview.mode === "trailing-only" ? "Formulas or named ranges exist: preview counts only trailing blank rows and columns. Internal blanks are retained to avoid shifting references." : "No formulas or named ranges were found; empty interior rows and columns can be compacted." }, null, 2);
  }} operation={async (file, sheet) => cleanXlsxWorksheet(file.buffer, sheet, file.name)} note="Preview treats formulas, cached values, comments, hyperlinks, styles and merged ranges as meaningful. With formulas or defined names present, only trailing empty ranges are removed to avoid changing references; otherwise empty inner rows/columns are compacted." />;
}

export function XlsxColumnExtractorTool() {
  return <OfficePanel title="XLSX Column Extractor" extension="xlsx" button="Export selected columns" field={{ label: "Columns (comma-separated letters)", placeholder: "A,C,AA", maxLength: 400 }} operation={(file, sheet, columns, format) => extractXlsxColumns(file.buffer, sheet, columns, format as "csv" | "json", file.name)} formatOptions={[{ value: "csv", label: "CSV" }, { value: "json", label: "JSON" }]} initialFormat="csv" note="Select columns by Excel letters, including multi-letter columns. The first worksheet row is retained as data; cached cell values are exported and formulas are not recalculated." />;
}

export function XlsxNamedRangeInspectorTool() {
  return <OfficePanel title="XLSX Named Range Inspector" extension="xlsx" button="Inventory defined names" operation={(file) => inspectXlsxNames(file.buffer, file.name)} showSheet={false} note="Reports workbook and worksheet-scoped defined names, stored references, hidden state and comments. References are not evaluated." />;
}

export function XlsxFormulaInspectorTool() {
  return <OfficePanel title="XLSX Formula Inspector" extension="xlsx" button="Inventory formulas" operation={(file) => inspectXlsxFormulas(file.buffer, file.name)} showSheet={false} note="Lists formula cells and cached values. Formula text is inspected but never evaluated, and cached values may be out of date." />;
}

export function PptxTextExtractorTool() {
  return <OfficePanel title="PPTX Text Extractor" extension="pptx" button="Extract presentation text" operation={(file, _sheet, _value, format, _progress, includeNotes) => extractPptxText(file.buffer, file.name, includeNotes, format as "text" | "markdown" | "json")} formatOptions={[{ value: "json", label: "JSON" }, { value: "markdown", label: "Markdown" }, { value: "text", label: "Plain text" }]} initialFormat="json" includeNotes showSheet={false} note="Extracts DrawingML text in presentation order and linked speaker notes where supported. Decorative image text and rendered slide content are not OCR-scanned." />;
}

export function PptxPresentationInspectorTool() {
  return <OfficePanel title="PPTX Presentation Inspector" extension="pptx" button="Inspect presentation" operation={(file) => inspectPptx(file.buffer, file.name)} showSheet={false} note="Reports slide dimensions and count, package media sizes, standard metadata and speaker-note availability. Embedded content is inventoried only and never opened or executed." />;
}
