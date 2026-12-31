"use client";

import { useState, useCallback, useEffect, useRef } from "react";
import {
  Copy, Check, Eraser, Download, FileText, FileCode, FileType,
  FileInput, FileOutput, Replace, Braces, AlertTriangle,
} from "lucide-react";
import { toast } from "@/lib/toast";
import { cn, fmtSize, baseName, downloadBlob } from "@/lib/utils";
import { UploadZone } from "@/components/upload-zone";
import { ResultCard } from "@/components/result-card";
import { ProcessingProgress } from "@/components/processing-progress";
import { SectionLabel, useProcessor } from "./shared";
import { Shell } from "./shell";
import {
  parseDocx, docxToHtml, docxToText, docxToPdf, txtToDocx, rtfToText,
} from "@/lib/docx";
import { htmlDocument } from "@/lib/markdown";

/* ============================== shared bits ============================== */

const DOCX_ACCEPT = {
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": [".docx"],
};
const RTF_ACCEPT = { "application/rtf": [".rtf"], "text/rtf": [".rtf"] };
const TXT_ACCEPT = { "text/plain": [".txt"] };
const MAX_DOCX_INPUT_BYTES = 50 * 1024 * 1024;

interface DocFile { name: string; size: number; buf: ArrayBuffer }

function useDocFile() {
  const [file, setFile] = useState<DocFile | null>(null);
  const onFiles = useCallback(async (files: File[]) => {
    const f = files[0];
    if (!f) return;
    if (f.size > MAX_DOCX_INPUT_BYTES) {
      toast("DOCX files are limited to 50 MB.");
      return;
    }
    try {
      setFile({ name: f.name, size: f.size, buf: await f.arrayBuffer() });
    } catch {
      toast("⚠ Could not read that file.");
    }
  }, []);
  return { file, setFile, onFiles };
}

function FileCard({ file, onReplace, onRemove }: {
  file: DocFile;
  onReplace: () => void;
  onRemove: () => void;
}) {
  return (
    <div className="card flex items-center gap-4 p-5">
      <div className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-[rgba(var(--primary-rgb),0.12)] text-[var(--primary)]">
        <FileText size={20} />
      </div>
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-semibold">{file.name}</p>
        <p className="text-xs text-[var(--muted)]">{fmtSize(file.size)} · processed locally</p>
      </div>
      <button type="button" className="btn btn-ghost px-3.5 py-2 text-xs" onClick={onReplace}>
        <Replace size={13} className="mr-1 inline" /> Choose different
      </button>
      <button
        type="button"
        className="btn btn-ghost px-3 py-2 text-xs"
        onClick={onRemove}
        aria-label={`Remove ${file.name}`}
      >
        <Eraser size={13} />
      </button>
    </div>
  );
}

function UploadOrFile({ file, accept, multiple, onFiles, onReplace, onRemove, title, subtitle }: {
  file: DocFile | null;
  accept: Parameters<typeof UploadZone>[0]["accept"];
  multiple?: boolean;
  onFiles: (f: File[]) => void;
  onReplace: () => void;
  onRemove: () => void;
  title?: string;
  subtitle?: string;
}) {
  if (file) {
    return <FileCard file={file} onReplace={onReplace} onRemove={onRemove} />;
  }
  return <UploadZone accept={accept} multiple={multiple} onFiles={onFiles} title={title} subtitle={subtitle} />;
}

async function copyText(text: string, okMsg = "📋 Copied to clipboard.") {
  try {
    await navigator.clipboard.writeText(text);
    toast(okMsg);
  } catch {
    toast("⚠ Clipboard isn't available in this browser.");
  }
}

function CopyButton({ text, label = "Copy", disabled, className }: {
  text: string;
  label?: string;
  disabled?: boolean;
  className?: string;
}) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      className={cn("btn btn-soft px-4 py-2 text-xs", className)}
      disabled={disabled || !text}
      onClick={async () => {
        await copyText(text);
        setCopied(true);
        setTimeout(() => setCopied(false), 1500);
      }}
    >
      {copied ? <Check size={14} className="mr-1 inline" /> : <Copy size={14} className="mr-1 inline" />}
      {copied ? "Copied" : label}
    </button>
  );
}

function TextStats({ text }: { text: string }) {
  const words = text.trim() ? text.trim().split(/\s+/).length : 0;
  const chars = [...text].length;
  return (
    <p className="text-xs text-[var(--muted)]">
      {words.toLocaleString()} words · {chars.toLocaleString()} characters
    </p>
  );
}

/* ============================== DOCX → PDF ============================== */

export function DocxToPdfTool() {
  const { file, setFile, onFiles } = useDocFile();
  const { progress, result, setResult, busy, run, reset } = useProcessor();
  // Conversion is async; if the file is replaced or removed while it runs, the
  // result must not be shown for the new selection.
  const fileRef = useRef(file);
  useEffect(() => { fileRef.current = file; }, [file]);

  const process = () => {
    if (!file) return;
    const buf = file.buf;
    const name = file.name;
    const size = file.size;
    void run(async (setP) => {
      const stale = () => fileRef.current?.buf !== buf;
      try {
        setP(5, "Reading DOCX…");
        const pdf = await docxToPdf(buf, (pct) => { if (!stale()) setP(pct, "Converting to PDF…"); });
        if (stale()) return;
        setResult({
          blob: new Blob([pdf as BlobPart], { type: "application/pdf" }),
          name: `${baseName(name)}.pdf`,
          meta: `${fmtSize(size)} DOCX → PDF · text-based conversion`,
        });
      } catch (e) {
        if (stale()) return;
        throw e;
      }
    });
  };

  return (
    <Shell
      upload={
        <UploadOrFile
          file={file}
          accept={DOCX_ACCEPT}
          onFiles={onFiles}
          onReplace={() => { setFile(null); reset(); }}
          onRemove={() => { setFile(null); reset(); }}
          title="Drop a DOCX file here"
          subtitle="or click to browse — .docx only, files never leave your device"
        />
      }
      options={
        <div className="card flex items-start gap-3 p-4 text-sm text-[var(--muted)]">
          <AlertTriangle size={16} className="mt-0.5 shrink-0 text-[var(--primary)]" />
          <p>
            Conversion rebuilds the document as formatted text — headings, paragraphs, lists and
            tables are preserved, but complex Word layout (columns, text boxes, images, exact
            fonts) is simplified. Non-Latin characters may be replaced in the PDF.
          </p>
        </div>
      }
      action={{ label: "Convert to PDF", disabled: !file, busy, onClick: process }}
      progress={progress}
      result={result}
      onReset={() => { setFile(null); reset(); }}
    />
  );
}

/* ============================== DOCX → HTML ============================== */

export function DocxToHtmlTool() {
  const { file, setFile, onFiles } = useDocFile();
  const { progress, result, setResult, busy, run, reset } = useProcessor();
  const [html, setHtml] = useState("");
  // Conversion is async; if the file is replaced or removed while it runs, the
  // result must not be shown for the new selection.
  const fileRef = useRef(file);
  useEffect(() => { fileRef.current = file; }, [file]);

  const pick = async (fs: File[]) => { await onFiles(fs); setHtml(""); };
  const clearAll = () => { setFile(null); setHtml(""); reset(); };

  const process = () => {
    if (!file) return;
    const buf = file.buf;
    const name = file.name;
    const size = file.size;
    void run(async (setP) => {
      const stale = () => fileRef.current?.buf !== buf;
      try {
        setP(30, "Parsing document…");
        const blocks = await parseDocx(buf);
        if (stale()) return;
        setP(80, "Building HTML…");
        const frag = docxToHtml(blocks);
        setHtml(frag);
        const full = htmlDocument(baseName(name), frag);
        setResult({
          blob: new Blob([full], { type: "text/html" }),
          name: `${baseName(name)}.html`,
          meta: `${fmtSize(size)} DOCX → sanitized HTML`,
        });
        setP(100);
      } catch (e) {
        if (stale()) return;
        throw e;
      }
    });
  };

  return (
    <div className="space-y-6">
      <UploadOrFile
        file={file}
        accept={DOCX_ACCEPT}
        onFiles={(fs) => void pick(fs)}
        onReplace={clearAll}
        onRemove={clearAll}
        title="Drop a DOCX file here"
        subtitle="or click to browse — .docx only, files never leave your device"
      />
      <ProcessingProgress pct={progress?.pct ?? null} msg={progress?.msg} />
      {html && (
        <div className="card p-5">
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <SectionLabel>HTML preview</SectionLabel>
            <span className="ml-auto" />
            <CopyButton text={html} label="Copy HTML" />
            <span className="inline-flex items-center gap-1 text-xs text-[var(--muted)]">
              <Braces size={12} /> Output is sanitized — no scripts.
            </span>
          </div>
          <div className="max-h-[480px] overflow-auto rounded-lg border border-[var(--line)] bg-[var(--surface)] p-5">
            {/* Safe: docxToHtml escapes all source text and emits only
                whitelisted tags with scheme-checked links. */}
            <div className="md-body" dangerouslySetInnerHTML={{ __html: html }} />
          </div>
        </div>
      )}
      {result && <ResultCard blob={result.blob} filename={result.name} meta={result.meta} onReset={clearAll} />}
      <div>
        <button className="btn btn-primary px-7 py-3 text-sm" disabled={!file || busy} onClick={process}>
          {busy ? "Converting…" : "Convert to HTML"}
        </button>
      </div>
    </div>
  );
}

/* ============================== DOCX → TEXT ============================== */

export function DocxToTextTool() {
  const { file, setFile, onFiles } = useDocFile();
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  // Conversion is async; if the file is replaced or removed while it runs, the
  // result must not be shown for the new selection.
  const fileRef = useRef(file);
  useEffect(() => { fileRef.current = file; }, [file]);

  const pick = async (fs: File[]) => { await onFiles(fs); setText(""); };
  const clearAll = () => { setFile(null); setText(""); };

  const convert = async () => {
    if (!file) return;
    const buf = file.buf;
    setBusy(true);
    try {
      const blocks = await parseDocx(buf);
      if (fileRef.current?.buf !== buf) return;
      setText(docxToText(blocks));
      toast("✅ Text extracted — edit it below before copying or downloading.");
    } catch (e) {
      toast("⚠ " + (e instanceof Error ? e.message : "Conversion failed"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <UploadOrFile
        file={file}
        accept={DOCX_ACCEPT}
        onFiles={(fs) => void pick(fs)}
        onReplace={clearAll}
        onRemove={clearAll}
        title="Drop a DOCX file here"
        subtitle="or click to browse — .docx only, files never leave your device"
      />
      <div>
        <button className="btn btn-primary px-7 py-3 text-sm" disabled={!file || busy} onClick={convert}>
          {busy ? "Extracting…" : "Extract text"}
        </button>
      </div>
      {text !== "" && (
        <div className="card space-y-4 p-5">
          <div className="flex flex-wrap items-center gap-3">
            <SectionLabel>Extracted text</SectionLabel>
            <span className="ml-auto" />
            <TextStats text={text} />
            <CopyButton text={text} label="Copy text" />
            <button
              type="button"
              className="btn btn-soft px-4 py-2 text-xs"
              onClick={() => {
                downloadBlob(new Blob([text], { type: "text/plain" }), `${baseName(file?.name ?? "document")}.txt`);
                toast("⬇ Downloaded .txt");
              }}
            >
              <Download size={14} className="mr-1 inline" /> Download .txt
            </button>
          </div>
          <textarea
            className="input min-h-[320px] w-full resize-y font-mono text-sm leading-relaxed"
            value={text}
            onChange={(e) => setText(e.target.value)}
            spellCheck={false}
            aria-label="Extracted text"
          />
        </div>
      )}
    </div>
  );
}

/* ============================== TXT → DOCX ============================== */

export function TxtToDocxTool() {
  const [text, setText] = useState("");
  const [title, setTitle] = useState("");
  const { progress, result, setResult, busy, run, reset } = useProcessor();

  const loadTxt = async (files: File[]) => {
    const f = files[0];
    if (!f) return;
    try {
      setText(await f.text());
      if (!title) setTitle(baseName(f.name));
      toast(`📂 Loaded “${f.name}”.`);
    } catch {
      toast("⚠ Could not read that file.");
    }
  };

  const process = () => {
    void run(async (setP) => {
      setP(40, "Building DOCX…");
      const bytes = await txtToDocx(text, title);
      setP(90, "Compressing package…");
      setResult({
        blob: new Blob([bytes as BlobPart], {
          type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        }),
        name: `${(title.trim() || "document").replace(/[^\w\- ]+/g, "").trim() || "document"}.docx`,
        meta: "Text → Word document (.docx)",
      });
    });
  };

  return (
    <Shell
      upload={
        <div className="card space-y-4 p-5">
          <div>
            <SectionLabel>Document text</SectionLabel>
            <textarea
              className="input min-h-[280px] w-full resize-y font-mono text-sm leading-relaxed"
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder={"Paste your text here, or load a .txt file below…\n\nEach line becomes a paragraph. Unicode and multilingual text are supported."}
              spellCheck={false}
              aria-label="Document text"
            />
          </div>
          <div className="flex flex-wrap items-end gap-4">
            <div className="min-w-40 flex-1">
              <SectionLabel>Document title (optional)</SectionLabel>
              <input
                className="input w-full"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="My Document"
                aria-label="Document title"
              />
            </div>
            <TextStats text={text} />
          </div>
          <UploadZone
            accept={TXT_ACCEPT}
            multiple={false}
            onFiles={(fs) => void loadTxt(fs)}
            title="Load a .txt file"
            subtitle="fills the editor above"
            compact
          />
        </div>
      }
      action={{ label: "Generate DOCX", disabled: !text.trim(), busy, onClick: process }}
      progress={progress}
      result={result}
      onReset={reset}
    />
  );
}

/* ============================== RTF → TEXT ============================== */

export function RtfToTextTool() {
  const { file, setFile, onFiles } = useDocFile();
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);

  const pick = async (fs: File[]) => { await onFiles(fs); setText(""); };
  const clearAll = () => { setFile(null); setText(""); };

  const convert = async () => {
    if (!file) return;
    setBusy(true);
    try {
      const raw = new TextDecoder("utf-8", { fatal: false }).decode(file.buf);
      setText(rtfToText(raw));
      toast("✅ Text extracted — edit it below before copying or downloading.");
    } catch (e) {
      toast("⚠ " + (e instanceof Error ? e.message : "Conversion failed"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <UploadOrFile
        file={file}
        accept={RTF_ACCEPT}
        onFiles={(fs) => void pick(fs)}
        onReplace={clearAll}
        onRemove={clearAll}
        title="Drop an RTF file here"
        subtitle="or click to browse — .rtf only, files never leave your device"
      />
      <div>
        <button className="btn btn-primary px-7 py-3 text-sm" disabled={!file || busy} onClick={convert}>
          {busy ? "Extracting…" : "Extract text"}
        </button>
      </div>
      {text !== "" && (
        <div className="card space-y-4 p-5">
          <div className="flex flex-wrap items-center gap-3">
            <SectionLabel>Extracted text</SectionLabel>
            <span className="ml-auto" />
            <TextStats text={text} />
            <CopyButton text={text} label="Copy text" />
            <button
              type="button"
              className="btn btn-soft px-4 py-2 text-xs"
              onClick={() => {
                downloadBlob(new Blob([text], { type: "text/plain" }), `${baseName(file?.name ?? "document")}.txt`);
                toast("⬇ Downloaded .txt");
              }}
            >
              <Download size={14} className="mr-1 inline" /> Download .txt
            </button>
          </div>
          <textarea
            className="input min-h-[320px] w-full resize-y font-mono text-sm leading-relaxed"
            value={text}
            onChange={(e) => setText(e.target.value)}
            spellCheck={false}
            aria-label="Extracted text"
          />
        </div>
      )}
    </div>
  );
}
