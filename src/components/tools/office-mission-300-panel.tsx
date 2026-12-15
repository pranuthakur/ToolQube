"use client";

import { useState } from "react";
import { ResultCard } from "@/components/result-card";
import { UploadZone } from "@/components/upload-zone";
import { toast } from "@/lib/toast";
import { fmtSize } from "@/lib/utils";
import type { OfficeOutput } from "@/lib/office-expansion";
import { SectionLabel, useProcessor } from "./shared";

export type OfficeMissionExtension = "docx" | "xlsx" | "pptx";
type OfficeMissionFile = { name: string; size: number; buffer: ArrayBuffer };
type OfficeMissionOperation = (buffer: ArrayBuffer, fileName: string, progress: (percent: number, message?: string) => void, settings: unknown) => Promise<OfficeOutput>;

export function OfficeMissionPanel({ title, extension, button, operation, note, settings, controls }: {
  title: string; extension: OfficeMissionExtension; button: string; operation: OfficeMissionOperation; note: string; settings?: unknown; controls?: React.ReactNode;
}) {
  const [file, setFile] = useState<OfficeMissionFile | null>(null), [reading, setReading] = useState(false), [preview, setPreview] = useState("");
  const { progress, result, busy, run, reset, setResult } = useProcessor();
  const mimetype = extension === "docx" ? "application/vnd.openxmlformats-officedocument.wordprocessingml.document" : extension === "xlsx" ? "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" : "application/vnd.openxmlformats-officedocument.presentationml.presentation";
  const accept = { [mimetype]: [`.${extension}`], "application/zip": [`.${extension}`] };
  const selectFiles = (files: File[]) => {
    const selected = files[0]; if (!selected) return;
    if (!selected.name.toLowerCase().endsWith(`.${extension}`)) { toast(`Choose a .${extension} file.`); return; }
    if (selected.size > 50 * 1024 * 1024) { toast("Office files are limited to 50 MB."); return; }
    setReading(true);
    void selected.arrayBuffer().then((buffer) => { setFile({ name: selected.name, size: selected.size, buffer }); setPreview(""); reset(); }).catch(() => toast("Could not read that Office file.")).finally(() => setReading(false));
  };
  const clear = () => { setFile(null); setPreview(""); setReading(false); reset(); };
  const process = () => run(async (setP) => {
    if (!file) throw new Error(`Choose a .${extension} file first.`);
    setP(10, "Checking Office archive limits and package structure");
    const output = await operation(file.buffer, file.name, setP, settings);
    setPreview(output.preview ?? ""); setResult({ blob: output.blob, name: output.name, meta: output.meta });
  });
  return <div className="space-y-5">
    <div className="card space-y-4 p-5">
      <SectionLabel>{title}</SectionLabel>
      <UploadZone accept={accept} multiple={false} onFiles={selectFiles} title={file ? `Choose another .${extension.toUpperCase()}` : `Drop a .${extension.toUpperCase()} file here`} subtitle="Processed locally · maximum 50 MB" compact={!!file} />
      {file && <div className="flex flex-wrap items-center gap-3 text-sm"><span className="min-w-0 flex-1 truncate">{file.name} · {fmtSize(file.size)}</span><button className="btn btn-ghost px-3 py-1.5 text-xs" onClick={clear}>Remove file</button></div>}
      {controls}
      <p className="text-xs text-[var(--muted)]">{note} ZIP entry counts and expansion sizes are checked before Office parsing. DTDs, external XML entities, macros and embedded scripts are not executed.</p>
      <div className="flex flex-wrap gap-2"><button className="btn btn-primary px-5 py-2.5 text-sm" disabled={!file || reading || busy} onClick={process}>{button}</button><button className="btn btn-ghost px-4 py-2.5 text-sm" disabled={!file && !result} onClick={clear}>Reset</button></div>
    </div>
    {progress && <div className="card p-4" aria-live="polite">{progress.msg}</div>}
    {preview && <div className="card space-y-2 p-4"><SectionLabel>Report preview</SectionLabel><pre className="max-h-96 overflow-auto whitespace-pre-wrap break-words font-mono text-xs">{preview}</pre></div>}
    {result && <ResultCard blob={result.blob} filename={result.name} meta={result.meta} onReset={clear} />}
  </div>;
}
