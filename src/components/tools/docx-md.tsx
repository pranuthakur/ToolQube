"use client";

import { useState, useCallback, useEffect } from "react";
import { Copy, Check, Eraser, Download, Eye } from "lucide-react";
import { toast } from "@/lib/toast";
import { cn, fmtSize, baseName, downloadBlob } from "@/lib/utils";
import { UploadZone } from "@/components/upload-zone";
import { SectionLabel, useProcessor } from "./shared";
import { Shell } from "./pdf-edit";
import { parseDocx, htmlToDocx, type DocBlock, type DocRun, type DocPara } from "@/lib/docx";
import { markdownToHtml, safeUrl } from "@/lib/markdown";

const DOCX_ACCEPT = {
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": [".docx"],
};

interface DocFile { name: string; size: number; buf: ArrayBuffer }

function useDocFile() {
  const [file, setFile] = useState<DocFile | null>(null);
  const onFiles = useCallback(async (files: File[]) => {
    const f = files.find((x) => /\.docx$/i.test(x.name) || x.type.includes("wordprocessingml"));
    if (!f) { toast("⚠ Please drop a .docx file."); return; }
    try {
      setFile({ name: f.name, size: f.size, buf: await f.arrayBuffer() });
    } catch {
      toast("⚠ Could not read that file.");
    }
  }, []);
  return { file, setFile, onFiles };
}

async function copyText(text: string, okMsg = "📋 Copied to clipboard.") {
  try {
    await navigator.clipboard.writeText(text);
    toast(okMsg);
  } catch {
    toast("⚠ Clipboard isn't available in this browser.");
  }
}

function CopyButton({ text, label = "Copy", disabled }: { text: string; label?: string; disabled?: boolean }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      className="btn btn-soft px-4 py-2 text-xs"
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

/* ============================================================
   MARKDOWN → DOCX
   ============================================================ */
export function MarkdownToDocxTool() {
  // Server-rendered controls can precede hydration of this lazy component.
  const [ready, setReady] = useState(false);
  useEffect(() => setReady(true), []);
  const [md, setMd] = useState("");
  const [title, setTitle] = useState("");
  const [showPreview, setShowPreview] = useState(false);
  const { progress, result, setResult, busy, run, reset } = useProcessor();

  const previewHtml = md.trim() ? markdownToHtml(md) : "";

  const process = () =>
    run(async (setP) => {
      if (!md.trim()) return;
      setP(20, "Rendering Markdown…");
      const html = markdownToHtml(md);
      setP(45, "Building DOCX…");
      const bytes = await htmlToDocx(html, title.trim() || "document");
      setP(90, "Saving…");
      setResult({
        blob: new Blob([bytes as BlobPart], {
          type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        }),
        name: `${(title.trim() || "document").replace(/[^\w\- ]+/g, "").trim() || "document"}.docx`,
        meta: "Markdown → Word document (.docx) · generated locally",
      });
      setP(100);
    });

  return (
    <Shell
      upload={
        <div className="card space-y-4 p-5">
          <div>
            <SectionLabel>Markdown source</SectionLabel>
            <textarea
              className="input min-h-[280px] w-full resize-y font-mono text-sm leading-relaxed"
              value={md}
              onChange={(e) => setMd(e.target.value)}
              placeholder={"# Heading\n\nSome **bold** and *italic* text with a [link](https://example.com).\n\n- item one\n- item two\n\n| A | B |\n|---|---|\n| 1 | 2 |"}
              spellCheck={false}
              aria-label="Markdown source"
              data-tool-loading={!ready}
              disabled={!ready}
            />
          </div>
          <div className="flex flex-wrap items-end gap-4">
            <div className="min-w-48 flex-1">
              <SectionLabel>Document title (optional)</SectionLabel>
              <input className="input w-full" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="My Document" aria-label="Document title" />
            </div>
            <button
              type="button"
              className={cn("btn px-4 py-2 text-xs", showPreview ? "btn-primary" : "btn-ghost")}
              onClick={() => setShowPreview((v) => !v)}
              disabled={!md.trim()}
            >
              <Eye size={14} className="mr-1 inline" /> {showPreview ? "Hide preview" : "Preview"}
            </button>
          </div>
          {showPreview && previewHtml && (
            <div className="rounded-xl border border-[var(--line)] bg-white p-5 text-sm text-neutral-900">
              {/* Safe: markdownToHtml escapes all source text */}
              <div dangerouslySetInnerHTML={{ __html: previewHtml }} />
            </div>
          )}
        </div>
      }
      options={
        <p className="text-xs text-[var(--muted)]">
          Supports headings, bold/italic, links, lists, tables, code blocks, quotes and horizontal rules.
          Images and raw HTML are not embedded in the DOCX.
        </p>
      }
      action={{ label: "Convert to DOCX", disabled: !md.trim(), busy, onClick: process }}
      progress={progress}
      result={result}
      onReset={() => { setMd(""); setTitle(""); setShowPreview(false); reset(); }}
    />
  );
}

/* ============================================================
   DOCX → MARKDOWN
   ============================================================ */

const mdEscape = (s: string) => s.replace(/([\\`*_[\]<>|])/g, "\\$1");

function runsToMd(runs: DocRun[]): string {
  return runs
    .map((r) => {
      let t = mdEscape(r.text);
      if (!t) return "";
      if (r.bold && r.italic) t = `***${t}***`;
      else if (r.bold) t = `**${t}**`;
      else if (r.italic) t = `*${t}*`;
      if (r.link) {
        const u = safeUrl(r.link);
        if (u) t = `[${t}](${u})`;
      }
      return t;
    })
    .join("");
}

const paraText = (p: DocPara) => p.runs.map((r) => r.text).join("");

function blocksToMarkdown(blocks: DocBlock[]): string {
  const out: string[] = [];
  for (const b of blocks) {
    if (b.type === "heading") {
      out.push(`${"#".repeat(Math.min(6, Math.max(1, b.level)))} ${runsToMd(b.runs)}`);
    } else if (b.type === "para") {
      const t = runsToMd(b.runs).trim();
      if (t) out.push(t);
    } else if (b.type === "list") {
      let n = 0;
      for (const item of b.items) {
        const indent = "  ".repeat(Math.max(0, item.level));
        const marker = b.ordered ? `${++n}.` : "-";
        out.push(`${indent}${marker} ${runsToMd(item.para.runs)}`);
      }
    } else if (b.type === "table") {
      if (!b.rows.length) continue;
      const cellText = (p: DocPara) => mdEscape(paraText(p).replace(/\|/g, "\\|"));
      const header = b.rows[0];
      out.push(`| ${header.map(cellText).join(" | ")} |`);
      out.push(`| ${header.map(() => "---").join(" | ")} |`);
      for (const row of b.rows.slice(1)) {
        out.push(`| ${row.map(cellText).join(" | ")} |`);
      }
    }
    out.push("");
  }
  return out.join("\n").replace(/\n{3,}/g, "\n\n").trim() + "\n";
}

export function DocxToMarkdownTool() {
  const { file, setFile, onFiles } = useDocFile();
  const [md, setMd] = useState("");
  const [stats, setStats] = useState("");
  const { progress, result, setResult, busy, run, reset } = useProcessor();

  const process = () =>
    run(async (setP) => {
      if (!file) return;
      setP(15, "Reading DOCX…");
      const blocks = await parseDocx(file.buf);
      setP(60, "Converting to Markdown…");
      const text = blocksToMarkdown(blocks);
      setMd(text);
      const words = text.trim() ? text.trim().split(/\s+/).length : 0;
      setStats(`${blocks.length} blocks · ~${words.toLocaleString()} words`);
      setP(90, "Saving…");
      setResult({
        blob: new Blob([text], { type: "text/markdown" }),
        name: `${baseName(file.name).replace(/\.docx$/i, "")}.md`,
        meta: `DOCX → Markdown · ${stats}`,
      });
      setP(100);
    });

  const download = () => {
    if (!md) return;
    downloadBlob(new Blob([md], { type: "text/markdown" }), `${baseName(file!.name).replace(/\.docx$/i, "")}.md`);
  };

  return (
    <Shell
      upload={
        <div className="space-y-4">
          {!file ? (
            <UploadZone accept={DOCX_ACCEPT} multiple={false} onFiles={onFiles} title="Drop a DOCX file here" subtitle="or click to browse — .docx only, files never leave your device" />
          ) : (
            <div className="card flex items-center gap-4 p-5">
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold">{file.name}</p>
                <p className="text-xs text-[var(--muted)]">{fmtSize(file.size)} · processed locally</p>
              </div>
              <button type="button" className="btn btn-ghost px-3.5 py-2 text-xs" onClick={() => document.getElementById("docx-md-input")?.click()}>
                Replace
              </button>
              <button type="button" className="btn btn-ghost px-3 py-2 text-xs" onClick={() => { setFile(null); setMd(""); setStats(""); reset(); }} aria-label="Remove file">
                <Eraser size={13} />
              </button>
              <input
                id="docx-md-input"
                type="file"
                accept=".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                className="hidden"
                onChange={(e) => { const f = e.target.files?.[0]; if (f) void onFiles([f]); e.target.value = ""; }}
              />
            </div>
          )}
        </div>
      }
      preview={
        md ? (
          <div className="card p-5">
            <div className="flex items-center justify-between">
              <SectionLabel>Markdown output{stats ? ` · ${stats}` : ""}</SectionLabel>
              <div className="flex gap-2">
                <CopyButton text={md} label="Copy Markdown" />
                <button type="button" className="btn btn-soft px-4 py-2 text-xs" onClick={download}>
                  <Download size={14} className="mr-1 inline" /> .md
                </button>
              </div>
            </div>
            <textarea
              className="input mt-3 min-h-[280px] w-full resize-y bg-[var(--surface)] font-mono text-sm leading-relaxed"
              value={md}
              onChange={(e) => setMd(e.target.value)}
              spellCheck={false}
              aria-label="Markdown output"
            />
            <p className="mt-2 text-xs text-[var(--muted)]">
              Headings, bold/italic, links, lists and tables are preserved as Markdown. Images, text boxes and complex layout are flattened to their text content.
            </p>
          </div>
        ) : undefined
      }
      previewResult={false} action={{ label: "Convert to Markdown", disabled: !file, busy, onClick: process }}
      progress={progress}
      result={result}
      onReset={() => { setFile(null); setMd(""); setStats(""); reset(); }}
    />
  );
}
