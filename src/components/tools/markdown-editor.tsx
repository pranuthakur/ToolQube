"use client";

import { useState, useMemo, useRef, useCallback } from "react";
import { Copy, Check, Eraser, Download, FileText, Braces, FileCode } from "lucide-react";
import { toast } from "@/lib/toast";
import { downloadBlob } from "@/lib/utils";
import { SectionLabel } from "./shared";
import { markdownToHtml, htmlDocument } from "@/lib/markdown";

const SAMPLE = `# Welcome to ToolQube Markdown

Write **bold**, *italic*, \`inline code\`, and [links](https://example.com).

## Lists

- First item
- Second item with \`code\`
- Third item

1. Ordered one
2. Ordered two

> A blockquote for emphasis.

\`\`\`
// fenced code block
const x = 42;
\`\`\`

| Feature | Status |
| ------- | ------ |
| Headings | ✓ |
| Tables   | ✓ |
| Sanitized | ✓ |

---

That's it — everything renders live on the right.
`;

function ToolbarButton({ label, title, onClick }: { label: string; title?: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={title ?? label}
      className="btn btn-ghost px-2.5 py-1.5 text-xs"
    >
      {label}
    </button>
  );
}

export function MarkdownTool() {
  const [md, setMd] = useState("");
  const [copied, setCopied] = useState(false);
  const taRef = useRef<HTMLTextAreaElement>(null);

  const html = useMemo(() => markdownToHtml(md), [md]);

  /** Insert/replace text at the current selection (or append). */
  const insert = useCallback((before: string, after = "", placeholder = "text") => {
    const ta = taRef.current;
    if (!ta) { setMd((m) => m + before + placeholder + after); return; }
    const s = ta.selectionStart, e = ta.selectionEnd;
    const sel = md.slice(s, e) || placeholder;
    const next = md.slice(0, s) + before + sel + after + md.slice(e);
    setMd(next);
    requestAnimationFrame(() => {
      ta.focus();
      ta.setSelectionRange(s + before.length, s + before.length + sel.length);
    });
  }, [md]);

  /** Prefix every selected line (or current line). */
  const prefixLines = useCallback((prefix: string) => {
    const ta = taRef.current;
    if (!ta) return;
    const s = ta.selectionStart, e = ta.selectionEnd;
    const ls = md.lastIndexOf("\n", s - 1) + 1;
    const le = md.indexOf("\n", e) === -1 ? md.length : md.indexOf("\n", e);
    const block = md.slice(ls, le);
    const next = block.split("\n").map((l) => prefix + l).join("\n");
    setMd(md.slice(0, ls) + next + md.slice(le));
  }, [md]);

  const copyMd = async () => {
    try {
      await navigator.clipboard.writeText(md);
      setCopied(true);
      toast("📋 Markdown copied.");
      setTimeout(() => setCopied(false), 1500);
    } catch {
      toast("⚠ Clipboard isn't available in this browser.");
    }
  };

  const downloadMd = () => {
    downloadBlob(new Blob([md], { type: "text/markdown" }), "document.md");
    toast("⬇ Downloaded document.md");
  };

  const downloadHtml = () => {
    downloadBlob(
      new Blob([htmlDocument("Markdown export", html)], { type: "text/html" }),
      "document.html"
    );
    toast("⬇ Downloaded document.html");
  };

  return (
    <div className="space-y-4">
      {/* toolbar */}
      <div className="card flex flex-wrap items-center gap-1.5 p-3">
        <ToolbarButton label="B" title="Bold" onClick={() => insert("**", "**")} />
        <ToolbarButton label="I" title="Italic" onClick={() => insert("*", "*")} />
        <ToolbarButton label="</>" title="Inline code" onClick={() => insert("`", "`")} />
        <ToolbarButton label="H" title="Heading" onClick={() => insert("## ", "", "Heading")} />
        <ToolbarButton label="🔗" title="Link" onClick={() => insert("[", "](https://)", "link text")} />
        <ToolbarButton label="• List" title="Bullet list" onClick={() => prefixLines("- ")} />
        <ToolbarButton label="1. List" title="Numbered list" onClick={() => prefixLines("1. ")} />
        <ToolbarButton label="❝" title="Blockquote" onClick={() => prefixLines("> ")} />
        <div className="mx-1 h-5 w-px bg-[var(--line)]" />
        <ToolbarButton label="Sample" title="Insert sample Markdown" onClick={() => setMd(SAMPLE)} />
        <button type="button" className="btn btn-ghost ml-auto px-3 py-1.5 text-xs" onClick={() => { setMd(""); toast("Editor cleared."); }}>
          <Eraser size={13} className="mr-1 inline" /> Clear
        </button>
      </div>

      {/* editor + preview */}
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="card p-4">
          <SectionLabel>Markdown</SectionLabel>
          <textarea
            ref={taRef}
            className="input min-h-[420px] w-full resize-y font-mono text-sm leading-relaxed"
            value={md}
            onChange={(e) => setMd(e.target.value)}
            placeholder={"Write Markdown here…\n\n# Heading\n**bold** *italic* `code`\n- list item\n\n[link](https://example.com)"}
            spellCheck={false}
            aria-label="Markdown editor"
          />
        </div>
        <div className="card p-4">
          <SectionLabel>Preview</SectionLabel>
          <div className="min-h-[420px] rounded-lg border border-[var(--line)] bg-[var(--surface)] p-4">
            {md.trim() ? (
              // Safe: markdownToHtml escapes all source text and emits only
              // whitelisted tags with scheme-checked URLs.
              <div className="md-body" dangerouslySetInnerHTML={{ __html: html }} />
            ) : (
              <p className="text-sm text-[var(--muted)]">Preview appears here as you type…</p>
            )}
          </div>
        </div>
      </div>

      {/* actions */}
      <div className="flex flex-wrap gap-2">
        <button type="button" className="btn btn-primary px-4 py-2 text-xs" onClick={copyMd} disabled={!md}>
          {copied ? <Check size={14} className="mr-1 inline" /> : <Copy size={14} className="mr-1 inline" />}
          {copied ? "Copied" : "Copy Markdown"}
        </button>
        <button type="button" className="btn btn-soft px-4 py-2 text-xs" onClick={downloadMd} disabled={!md}>
          <FileText size={14} className="mr-1 inline" /> Download .md
        </button>
        <button type="button" className="btn btn-soft px-4 py-2 text-xs" onClick={downloadHtml} disabled={!md}>
          <FileCode size={14} className="mr-1 inline" /> Download HTML
        </button>
        <span className="ml-auto self-center text-xs text-[var(--muted)]">
          <Braces size={12} className="mr-1 inline" />
          Rendered output is sanitized — no scripts or unsafe HTML.
        </span>
      </div>
    </div>
  );
}
