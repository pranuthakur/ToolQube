"use client";

import { useState, useCallback } from "react";
import { UploadZone } from "@/components/upload-zone";
import { ResultCard } from "@/components/result-card";
import { toast } from "@/lib/toast";
import { fmtSize, baseName, PDF_ACCEPT } from "@/lib/utils";
import { useProcessor, SectionLabel, type PdfFile } from "./shared";
import { Shell } from "./shell";

interface Meta {
  title: string;
  author: string;
  subject: string;
  keywords: string;
  creator: string;
  producer: string;
}

const EMPTY: Meta = { title: "", author: "", subject: "", keywords: "", creator: "", producer: "" };

const FIELD_LABELS: { key: keyof Meta; label: string; hint?: string }[] = [
  { key: "title", label: "Title" },
  { key: "author", label: "Author" },
  { key: "subject", label: "Subject" },
  { key: "keywords", label: "Keywords", hint: "comma-separated" },
  { key: "creator", label: "Creator", hint: "original creating application" },
  { key: "producer", label: "Producer", hint: "application that produced the PDF" },
];

export function PdfMetadataTool() {
  const [file, setFile] = useState<PdfFile | null>(null);
  const [meta, setMeta] = useState<Meta>(EMPTY);
  const [orig, setOrig] = useState<Meta>(EMPTY);
  const [pages, setPages] = useState(0);
  const { progress, result, setResult, busy, run, reset } = useProcessor();

  const addFile = useCallback(async (fs: File[]) => {
    const f = fs.find((x) => x.type === "application/pdf" || /\.pdf$/i.test(x.name));
    if (!f) { toast("⚠ Please drop a PDF file."); return; }
    const buf = await f.arrayBuffer();
    try {
      const { PDFDocument } = await import("@/lib/pdf-doc");
      // updateMetadata:false — pdf-lib otherwise overwrites Producer/ModDate on load
      const doc = await PDFDocument.load(new Uint8Array(buf.slice(0)), { ignoreEncryption: true, updateMetadata: false });
      const m: Meta = {
        title: doc.getTitle() ?? "",
        author: doc.getAuthor() ?? "",
        subject: doc.getSubject() ?? "",
        keywords: doc.getKeywords() ?? "",
        creator: doc.getCreator() ?? "",
        producer: doc.getProducer() ?? "",
      };
      setFile({ id: 1, name: f.name, size: f.size, buf });
      setMeta(m);
      setOrig(m);
      setPages(doc.getPageCount());
      setResult(null);
    } catch {
      toast("⚠ Could not read that PDF — it may be corrupted or password-protected.");
    }
  }, [setResult]);

  const changed = FIELD_LABELS.filter(({ key }) => meta[key] !== orig[key]);

  const process = () => run(async (setP) => {
    if (!file) return;
    const { PDFDocument } = await import("@/lib/pdf-doc");
    setP(20, "Loading PDF…");
    const doc = await PDFDocument.load(new Uint8Array(file.buf.slice(0)), { ignoreEncryption: true });
    setP(50, "Updating metadata…");
    doc.setTitle(meta.title);
    doc.setAuthor(meta.author);
    doc.setSubject(meta.subject);
    doc.setKeywords(meta.keywords.split(",").map((k) => k.trim()).filter(Boolean));
    doc.setCreator(meta.creator);
    doc.setProducer(meta.producer);
    setP(80, "Saving…");
    const bytes = await doc.save();
    // verify round-trip
    const check = await PDFDocument.load(bytes);
    if ((check.getTitle() ?? "") !== meta.title) {
      toast("⚠ Warning: some metadata may not have been written.");
    }
    setResult({
      blob: new Blob([bytes as BlobPart], { type: "application/pdf" }),
      name: `${baseName(file.name)}_meta.pdf`,
      meta: changed.length ? `${changed.length} field${changed.length === 1 ? "" : "s"} updated · ${pages} pages preserved` : "No changes — metadata identical",
    });
  });

  const clearAll = () => { setFile(null); setMeta(EMPTY); setOrig(EMPTY); reset(); };

  return (
    <Shell
      upload={
        !file ? (
          <UploadZone
            accept={PDF_ACCEPT}
            multiple={false}
            onFiles={addFile}
            title="Drop a PDF here"
            subtitle="View and edit document metadata — title, author, keywords and more"
          />
        ) : (
          <div className="card flex flex-wrap items-center gap-3 p-4">
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold">{file.name}</p>
              <p className="text-xs text-[var(--muted)]">{fmtSize(file.size)} · {pages} page{pages === 1 ? "" : "s"} · pages and content are preserved</p>
            </div>
            <button type="button" className="btn btn-ghost px-3.5 py-2 text-xs" onClick={clearAll}>Start over</button>
          </div>
        )
      }
      preview={file && (
        <div className="card space-y-4 p-5">
          <div className="flex items-center justify-between">
            <SectionLabel>Document properties</SectionLabel>
            {changed.length > 0 && (
              <span className="text-xs font-medium text-[var(--primary)]">
                {changed.length} field{changed.length === 1 ? "" : "s"} changed
              </span>
            )}
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            {FIELD_LABELS.map(({ key, label, hint }) => (
              <div key={key} className={key === "subject" ? "sm:col-span-2" : ""}>
                <SectionLabel>{label}{hint ? ` · ${hint}` : ""}</SectionLabel>
                {key === "subject" ? (
                  <textarea
                    className="input min-h-[64px] w-full resize-y"
                    value={meta[key]}
                    onChange={(e) => setMeta((m) => ({ ...m, [key]: e.target.value }))}
                    aria-label={label}
                  />
                ) : (
                  <input
                    className="input w-full"
                    value={meta[key]}
                    onChange={(e) => setMeta((m) => ({ ...m, [key]: e.target.value }))}
                    aria-label={label}
                  />
                )}
                {orig[key] !== meta[key] && orig[key] !== "" && (
                  <p className="mt-1 truncate text-[11px] text-[var(--muted)]">was: {orig[key]}</p>
                )}
              </div>
            ))}
          </div>
          <p className="text-xs text-[var(--muted)]">
            Metadata is written into the PDF's document information dictionary.
            Clearing a field removes its value. Page content is untouched.
          </p>
        </div>
      )}
      action={{
        label: "Apply & download PDF",
        disabled: !file,
        busy,
        onClick: process,
      }}
      progress={progress}
      result={result}
      onReset={clearAll}
    />
  );
}
