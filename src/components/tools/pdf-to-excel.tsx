"use client";

import { useState, useCallback } from "react";
import { UploadZone } from "@/components/upload-zone";
import { pdfToExcelSheets, buildXlsx } from "@/lib/pdf-excel";
import { toast } from "@/lib/toast";
import { fmtSize, baseName, PDF_ACCEPT } from "@/lib/utils";
import { useProcessor, type PdfFile } from "./shared";
import { Shell } from "./pdf-edit";

export function PdfToExcelTool() {
  const [file, setFile] = useState<PdfFile | null>(null);
  const [stats, setStats] = useState<{ sheets: number; rows: number } | null>(null);
  const { progress, result, setResult, busy, run, reset } = useProcessor();

  const addFile = useCallback(async (fs: File[]) => {
    const f = fs.find((x) => x.type === "application/pdf" || /\.pdf$/i.test(x.name));
    if (!f) { toast("⚠ Please drop a PDF file."); return; }
    setStats(null);
    setFile({ id: 1, name: f.name, size: f.size, buf: await f.arrayBuffer() });
    setResult(null);
  }, [setResult]);

  const process = () => run(async (setP) => {
    setP(5, "Opening PDF…");
    const { sheets, pagesTotal, pagesWithText } = await pdfToExcelSheets(file!.buf, setP);
    if (!sheets.length) {
      throw new Error(
        `No tables or text rows could be extracted (${pagesWithText}/${pagesTotal} pages had text). The PDF may be image-only — OCR is not supported yet.`
      );
    }
    const rows = sheets.reduce((n, s) => n + s.rows.length, 0);
    const bytes = await buildXlsx(sheets);
    setStats({ sheets: sheets.length, rows });
    setResult({
      blob: new Blob([bytes as BlobPart], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }),
      name: `${baseName(file!.name)}.xlsx`,
      meta: `${sheets.length} sheet${sheets.length > 1 ? "s" : ""} · ${rows} row${rows === 1 ? "" : "s"} extracted from ${pagesWithText}/${pagesTotal} pages`,
    });
  });

  return (
    <Shell
      upload={<UploadZone accept={PDF_ACCEPT} multiple={false} onFiles={addFile} title="Drop a PDF here" subtitle="Tables and text are extracted locally — scanned PDFs need OCR (not supported yet)" />}
      preview={file && (
        <p className="text-sm">Document: <span className="font-semibold">{file.name}</span> · {fmtSize(file.size)}</p>
      )}
      options={file && stats && (
        <p className="text-sm text-[var(--muted)]">
          Extracted <span className="font-semibold text-[var(--ink)]">{stats.sheets}</span> sheet{stats.sheets > 1 ? "s" : ""},{" "}
          <span className="font-semibold text-[var(--ink)]">{stats.rows}</span> row{stats.rows === 1 ? "" : "s"}.
        </p>
      )}
      action={{ label: "Convert to Excel", disabled: !file, busy, onClick: process }}
      progress={progress}
      result={result}
      onReset={() => { reset(); setStats(null); }}
    />
  );
}
