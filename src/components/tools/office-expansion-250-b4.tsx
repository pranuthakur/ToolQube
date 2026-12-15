"use client";

import { useState } from "react";
import { ResultCard } from "@/components/result-card";
import { UploadZone } from "@/components/upload-zone";
import { toast } from "@/lib/toast";
import { fmtSize } from "@/lib/utils";
import { extractDocxComments, inspectDocxRevisions, removeDocxComments, replaceDocxText, type OfficeOutput } from "@/lib/office-expansion";
import { SectionLabel, useProcessor } from "./shared";

const DOCX_ACCEPT = { "application/vnd.openxmlformats-officedocument.wordprocessingml.document": [".docx"] };
const MAX_DOCX_BYTES = 50 * 1024 * 1024;
type OfficeAction = (buffer: ArrayBuffer, fileName: string, progress: (percent: number, message?: string) => void, ...args: string[]) => Promise<OfficeOutput>;

function DocxToolPanel({ title, button, action, fields = [], note }: {
  title: string; button: string; action: OfficeAction; fields?: Array<{ label: string; placeholder: string; maxLength: number }>; note: string;
}) {
  const [file, setFile] = useState<{ name: string; size: number; buffer: ArrayBuffer } | null>(null);
  const [values, setValues] = useState<string[]>(fields.map(() => ""));
  const [preview, setPreview] = useState("");
  const { progress, result, busy, run, reset, setResult } = useProcessor();
  const selectFiles = (files: File[]) => {
    const selected = files[0];
    if (!selected) return;
    if (selected.size > MAX_DOCX_BYTES) { toast("DOCX files are limited to 50 MB."); return; }
    if (!selected.name.toLowerCase().endsWith(".docx")) { toast("Choose a .docx file."); return; }
    void selected.arrayBuffer().then((buffer) => { setFile({ name: selected.name, size: selected.size, buffer }); setPreview(""); reset(); }).catch(() => toast("Could not read that DOCX file."));
  };
  const clear = () => { setFile(null); setValues(fields.map(() => "")); setPreview(""); reset(); };
  const process = () => run(async (setP) => {
    if (!file) throw new Error("Choose a DOCX file first.");
    const output = await action(file.buffer, file.name, setP, ...values);
    setPreview(output.preview ?? "");
    setResult({ blob: output.blob, name: output.name, meta: output.meta });
  });
  return <div className="space-y-5">
    <div className="card space-y-4 p-5">
      <SectionLabel>{title}</SectionLabel>
      <UploadZone accept={DOCX_ACCEPT} multiple={false} onFiles={selectFiles} title={file ? "Choose a different DOCX" : "Drop a DOCX file here"} subtitle="DOCX stays on this device · maximum 50 MB" compact={!!file} />
      {file && <div className="flex flex-wrap items-center gap-3 text-sm"><span className="min-w-0 flex-1 truncate">{file.name} · {fmtSize(file.size)}</span><button className="btn btn-ghost px-3 py-1.5 text-xs" onClick={clear}>Remove file</button></div>}
      {fields.map((field, index) => <label className="block text-sm" key={field.label}>{field.label}<input aria-label={field.label} className="input mt-1 w-full font-mono" maxLength={field.maxLength} value={values[index]} onChange={(event) => setValues((current) => current.map((value, slot) => slot === index ? event.target.value : value))} placeholder={field.placeholder} /></label>)}
      <p className="text-xs text-[var(--muted)]">{note} Office ZIP limits and safe XML checks are applied before parsing. No macros or embedded scripts are run.</p>
      <div className="flex flex-wrap gap-2"><button className="btn btn-primary px-5 py-2.5 text-sm" disabled={!file || busy || values.some((value) => !value.trim())} onClick={process}>{button}</button><button className="btn btn-ghost px-4 py-2.5 text-sm" disabled={!file && !result} onClick={clear}>Reset</button></div>
    </div>
    {progress && <div className="card p-4" aria-live="polite">{progress.msg}</div>}
    {preview && <div className="card space-y-2 p-4"><SectionLabel>Report preview</SectionLabel><pre className="max-h-96 overflow-auto whitespace-pre-wrap break-words font-mono text-xs">{preview.slice(0, 20_000)}</pre></div>}
    {result && <ResultCard blob={result.blob} filename={result.name} meta={result.meta} onReset={clear} />}
  </div>;
}

export function DocxTextReplacerTool() {
  const action: OfficeAction = (buffer, name, progress, find = "", replacement = "") => replaceDocxText(buffer, name, find, replacement, progress);
  return <DocxToolPanel title="DOCX Text Replacer" button="Replace document text" action={action} fields={[{ label: "Find text", placeholder: "Exact text to find", maxLength: 2_000 }, { label: "Replacement text", placeholder: "Replacement", maxLength: 10_000 }]} note="Literal matching covers document, header, footer, footnote and endnote text. Replacements spanning split runs keep the first run's formatting; field instructions, drawing text and other unsupported parts are left unchanged." />;
}

export function DocxCommentExtractorTool() {
  return <DocxToolPanel title="DOCX Comment Extractor" button="Extract comments" action={extractDocxComments} note="Exports comment text, author, initials and timestamps from word/comments.xml. Associated text is reported only for explicit range markers in the main document part." />;
}

export function DocxCommentRemoverTool() {
  return <DocxToolPanel title="DOCX Comment Remover" button="Remove comments" action={removeDocxComments} note="Removes comment records, comment range/reference markers, matching relationships and content-type declarations while retaining the rest of the package." />;
}

export function DocxTrackedChangesInspectorTool() {
  return <DocxToolPanel title="DOCX Tracked Changes Inspector" button="Inspect tracked changes" action={inspectDocxRevisions} note="Inventories supported insertions, deletions and move markers in word/document.xml. This is a partial OOXML inspection and does not claim full Word revision compatibility." />;
}
