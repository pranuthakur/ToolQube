"use client";

import { useState } from "react";
import { UploadZone } from "@/components/upload-zone";
import { toast } from "@/lib/toast";
import { PDF_ACCEPT, fmtSize } from "@/lib/utils";
import { inspectPdfSignatures } from "@/lib/pdf-mission-300";
import { Shell } from "./pdf-edit";
import { useProcessor, type PdfFile } from "./shared";

const MAX_PDF_BYTES = 50 * 1024 * 1024;

export function PdfDigitalSignatureInspectorTool() {
  const [file, setFile] = useState<PdfFile | null>(null);
  const { progress, result, busy, run, reset, setResult } = useProcessor();
  const onFiles = (selected: File[]) => {
    const candidate = selected.find((item) => item.type === "application/pdf" || /\.pdf$/i.test(item.name));
    if (!candidate) { toast("Choose a PDF file."); return; }
    if (candidate.size > MAX_PDF_BYTES) { toast("PDF input is limited to 50 MB."); return; }
    void candidate.arrayBuffer().then((buf) => setFile({ id: Date.now(), name: candidate.name, size: candidate.size, buf })).catch(() => toast("Could not read that PDF."));
  };
  const process = () => run(async (setP) => {
    if (!file) throw new Error("Choose a PDF first.");
    setP(20, "Inspecting signature fields without validating trustâ€¦");
    setResult(await inspectPdfSignatures(file.buf, file.name)); setP(100, "Complete");
  });
  const clear = () => { setFile(null); reset(); };
  return <Shell
    upload={<UploadZone accept={PDF_ACCEPT} multiple={false} onFiles={onFiles} title={file ? "Choose another PDF" : "Drop a PDF file here"} subtitle="Signature metadata is inspected locally; 50 MB maximum" />}
    preview={file && <p className="card p-4 text-sm">{file.name} Â· {fmtSize(file.size)}</p>}
    options={<p className="card p-4 text-xs text-[var(--muted)]">Reports supported signature fields, byte ranges and stored contents size. It does not verify cryptographic integrity, certificate chains or certificate trust.</p>}
    action={{ label: "Inspect PDF signatures", disabled: !file || busy, busy, onClick: process }} progress={progress} result={result} onReset={clear} />;
}
