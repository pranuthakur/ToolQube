"use client";

import { useState, useMemo, useCallback } from "react";
import { Copy, Check, Download, Eraser } from "lucide-react";
import { toast } from "@/lib/toast";
import { cn, downloadBlob } from "@/lib/utils";
import { SectionLabel } from "./shared";

type Occurrence = "first" | "last";

interface DedupResult {
  output: string;
  original: number;
  kept: number;
  removed: number;
}

function dedupe(text: string, occurrence: Occurrence, ignoreCase: boolean, ignoreWs: boolean): DedupResult {
  const lines = text.replace(/\r\n?/g, "\n").split("\n");
  const key = (l: string) => {
    let k = ignoreWs ? l.trim() : l;
    return ignoreCase ? k.toLowerCase() : k;
  };
  const seen = new Set<string>();
  const keep = new Array<boolean>(lines.length).fill(false);

  if (occurrence === "first") {
    for (let i = 0; i < lines.length; i++) {
      const l = lines[i];
      if (l.trim() === "") { keep[i] = true; continue; } // never dedupe blank lines
      const k = key(l);
      if (!seen.has(k)) { seen.add(k); keep[i] = true; }
    }
  } else {
    for (let i = lines.length - 1; i >= 0; i--) {
      const l = lines[i];
      if (l.trim() === "") { keep[i] = true; continue; }
      const k = key(l);
      if (!seen.has(k)) { seen.add(k); keep[i] = true; }
    }
  }

  const out = lines.filter((_, i) => keep[i]).join("\n");
  const kept = keep.filter(Boolean).length;
  return { output: out, original: lines.length, kept, removed: lines.length - kept };
}

export function DedupLinesTool() {
  const [text, setText] = useState("");
  const [occurrence, setOccurrence] = useState<Occurrence>("first");
  const [ignoreCase, setIgnoreCase] = useState(false);
  const [ignoreWs, setIgnoreWs] = useState(false);
  const [copied, setCopied] = useState(false);

  const result = useMemo(() => {
    if (!text) return null;
    try {
      return dedupe(text, occurrence, ignoreCase, ignoreWs);
    } catch {
      return null;
    }
  }, [text, occurrence, ignoreCase, ignoreWs]);

  const copy = async () => {
    if (!result) return;
    try {
      await navigator.clipboard.writeText(result.output);
      setCopied(true);
      toast("📋 Copied cleaned text.");
      setTimeout(() => setCopied(false), 1500);
    } catch {
      toast("⚠ Clipboard isn't available in this browser.");
    }
  };

  const download = useCallback(() => {
    if (!result) return;
    downloadBlob(new Blob([result.output], { type: "text/plain" }), "deduplicated.txt");
    toast("⬇ Downloaded .txt");
  }, [result]);

  const opts: { key: Occurrence; label: string }[] = [
    { key: "first", label: "Keep first occurrence" },
    { key: "last", label: "Keep last occurrence" },
  ];

  return (
    <div className="space-y-6">
      <div className="card flex flex-wrap items-center gap-x-5 gap-y-3 p-4">
        <div className="flex gap-1.5">
          {opts.map((o) => (
            <button
              key={o.key}
              type="button"
              onClick={() => setOccurrence(o.key)}
              className={cn("btn px-3.5 py-1.5 text-xs", occurrence === o.key ? "btn-primary" : "btn-soft")}
            >
              {o.label}
            </button>
          ))}
        </div>
        <label className="flex cursor-pointer items-center gap-1.5 text-xs text-[var(--muted)]">
          <input type="checkbox" checked={ignoreCase} onChange={(e) => setIgnoreCase(e.target.checked)} className="h-3.5 w-3.5 accent-[var(--primary)]" />
          Ignore case
        </label>
        <label className="flex cursor-pointer items-center gap-1.5 text-xs text-[var(--muted)]">
          <input type="checkbox" checked={ignoreWs} onChange={(e) => setIgnoreWs(e.target.checked)} className="h-3.5 w-3.5 accent-[var(--primary)]" />
          Ignore surrounding whitespace
        </label>
        <button
          type="button"
          className="btn btn-ghost ml-auto px-3.5 py-1.5 text-xs"
          onClick={() => setText("")}
          disabled={!text}
        >
          <Eraser size={13} className="mr-1 inline" /> Clear
        </button>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <div className="card p-4">
          <SectionLabel>Input</SectionLabel>
          <textarea
            className="input min-h-[320px] w-full resize-y font-mono text-sm leading-relaxed"
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder={"Paste text with duplicate lines…\napple\nBanana\napple\ncherry\nBanana"}
            spellCheck={false}
            aria-label="Text input"
          />
        </div>
        <div className="card p-4">
          <div className="mb-3 flex flex-wrap items-center gap-3">
            <SectionLabel>Output</SectionLabel>
            {result && (
              <span className="text-xs text-[var(--muted)]">
                {result.original.toLocaleString()} → {result.kept.toLocaleString()} lines
                {result.removed > 0 && <span className="text-[var(--primary)]"> ({result.removed.toLocaleString()} removed)</span>}
              </span>
            )}
            <span className="ml-auto flex gap-2">
              <button type="button" className="btn btn-soft px-3.5 py-1.5 text-xs" onClick={copy} disabled={!result}>
                {copied ? <Check size={13} className="mr-1 inline" /> : <Copy size={13} className="mr-1 inline" />}
                {copied ? "Copied" : "Copy"}
              </button>
              <button type="button" className="btn btn-soft px-3.5 py-1.5 text-xs" onClick={download} disabled={!result}>
                <Download size={13} className="mr-1 inline" /> .txt
              </button>
            </span>
          </div>
          <textarea
            readOnly
            className="input min-h-[320px] w-full resize-y bg-[var(--surface)] font-mono text-sm leading-relaxed"
            value={result?.output ?? ""}
            placeholder="Cleaned text appears here…"
            aria-label="Deduplicated output"
          />
        </div>
      </div>
      <p className="text-xs text-[var(--muted)]">
        Comparison is line-by-line and exact — similar but distinct lines are kept.
        Blank lines are always preserved. Kept lines retain their original text
        (leading/trailing whitespace included) unless you trim input yourself.
      </p>
    </div>
  );
}
