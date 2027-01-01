"use client";

import { useState, useMemo } from "react";
import { ArrowLeftRight, Eraser, Copy, Check } from "lucide-react";
import { toast } from "@/lib/toast";
import { cn } from "@/lib/utils";
import { SectionLabel } from "./shared";
import { Alert, EmptyState, InputGuidance } from "./guidance";
import { compareTexts, diffToText, type DiffMode } from "@/lib/diff";

const MODES: { key: DiffMode; label: string; hint: string }[] = [
  { key: "word", label: "Words", hint: "word-by-word" },
  { key: "line", label: "Lines", hint: "line-by-line" },
  { key: "char", label: "Characters", hint: "character-by-character" },
];

function Panel({ label, value, onChange, placeholder }: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  placeholder: string;
}) {
  return (
    <div className="card p-4">
      <SectionLabel>{label}</SectionLabel>
      <textarea
        className="input min-h-[220px] w-full resize-y font-mono text-sm leading-relaxed"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        spellCheck={false}
        aria-label={label}
      />
    </div>
  );
}

export function TextDiffTool() {
  const [a, setA] = useState("");
  const [b, setB] = useState("");
  const [mode, setMode] = useState<DiffMode>("word");
  const [ignoreCase, setIgnoreCase] = useState(false);
  const [ignoreWs, setIgnoreWs] = useState(false);
  const [copied, setCopied] = useState(false);

  const diff = useMemo(() => {
    if (!a && !b) return null;
    try {
      return compareTexts(a, b, mode, ignoreCase, ignoreWs);
    } catch {
      return null;
    }
  }, [a, b, mode, ignoreCase, ignoreWs]);

  const tooLarge = useMemo(() => {
    if (!a || !b) return false;
    // cheap pre-check mirroring the LCS cell cap
    const count = (t: string) =>
      mode === "word" ? (t.match(/\S+\s*|\s+/g) ?? []).length
      : mode === "line" ? t.split("\n").length
      : [...t].length;
    return (count(a) + 1) * (count(b) + 1) > 9_000_000;
  }, [a, b, mode]);

  const diffFailed = Boolean((a || b) && !diff && !tooLarge);

  const copyResult = async () => {
    if (!diff) return;
    const text = diffToText(diff.items);
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      toast("📋 Comparison copied.");
      setTimeout(() => setCopied(false), 1500);
    } catch {
      toast("⚠ Clipboard isn't available in this browser.");
    }
  };

  const pct = diff && (diff.added + diff.removed + diff.unchanged)
    ? Math.round((diff.unchanged / (diff.added + diff.removed + diff.unchanged)) * 100)
    : null;

  return (
    <div className="space-y-6">
      <InputGuidance>
        Paste the original and modified text to compare them. Use Words for prose, Lines for code or lists, and Characters for small edits.
        Leaving one panel blank compares against empty text, so every present token is reported as additions or removals.
      </InputGuidance>
      <div className="grid gap-4 md:grid-cols-2">
        <Panel label="Original" value={a} onChange={setA} placeholder="Paste the original text… e.g. The quick brown fox" />
        <Panel label="Modified" value={b} onChange={setB} placeholder="Paste the modified text… e.g. The quick red fox" />
      </div>

      <div className="card flex flex-wrap items-center gap-3 p-4">
        <div className="flex gap-1.5">
          {MODES.map((m) => (
            <button
              key={m.key}
              type="button"
              onClick={() => setMode(m.key)}
              title={m.hint}
              className={cn("btn px-3.5 py-1.5 text-xs", mode === m.key ? "btn-primary" : "btn-ghost")}
            >
              {m.label}
            </button>
          ))}
        </div>
        <label className="flex cursor-pointer items-center gap-1.5 text-xs text-[var(--muted)]">
          <input type="checkbox" checked={ignoreCase} onChange={(e) => setIgnoreCase(e.target.checked)} className="h-3.5 w-3.5 accent-[var(--primary)]" />
          Ignore case
        </label>
        <label className="flex cursor-pointer items-center gap-1.5 text-xs text-[var(--muted)]">
          <input type="checkbox" checked={ignoreWs} onChange={(e) => setIgnoreWs(e.target.checked)} className="h-3.5 w-3.5 accent-[var(--primary)]" />
          Ignore whitespace
        </label>
        <div className="ml-auto flex gap-2">
          <button
            type="button"
            className="btn btn-ghost px-3.5 py-1.5 text-xs"
            onClick={() => { const t = a; setA(b); setB(t); }}
            disabled={!a && !b}
          >
            <ArrowLeftRight size={13} className="mr-1 inline" /> Swap
          </button>
          <button
            type="button"
            className="btn btn-ghost px-3.5 py-1.5 text-xs"
            onClick={() => { setA(""); setB(""); }}
            disabled={!a && !b}
          >
            <Eraser size={13} className="mr-1 inline" /> Clear
          </button>
        </div>
      </div>

      {diffFailed ? (
          <Alert tone="error" title="The comparison could not be computed">
            The text could not be diffed in the browser. Try Line mode, shorten the inputs, or check that both panels contain valid text.
          </Alert>
        ) : tooLarge ? (
        <div className="card p-5 text-sm text-[var(--muted)]">
          These texts are too large for {mode}-level comparison. Try <strong>Line</strong> mode or shorten the inputs.
        </div>
      ) : diff ? (
        <div className="card space-y-4 p-5">
          <div className="flex flex-wrap items-center gap-4 text-sm">
            <span className="font-semibold">{mode === "word" ? "Word" : mode === "line" ? "Line" : "Character"} diff</span>
            <span className="inline-flex items-center gap-1.5">
              <span className="inline-block h-3 w-3 rounded-sm bg-emerald-500/80" />
              <span className="text-[var(--muted)]">+{diff.added} added</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="inline-block h-3 w-3 rounded-sm bg-red-500/80" />
              <span className="text-[var(--muted)]">−{diff.removed} removed</span>
            </span>
            {pct !== null && <span className="text-[var(--muted)]">{pct}% unchanged</span>}
            <button type="button" className="btn btn-soft ml-auto px-4 py-1.5 text-xs" onClick={copyResult}>
              {copied ? <Check size={13} className="mr-1 inline" /> : <Copy size={13} className="mr-1 inline" />}
              {copied ? "Copied" : "Copy result"}
            </button>
          </div>

          <div
            className="max-h-[480px] overflow-auto whitespace-pre-wrap break-words rounded-lg border border-[var(--line)] bg-[var(--surface)] p-4 font-mono text-sm leading-relaxed"
            aria-label="Diff result"
          >
            {mode === "line" ? (
              diff.items.map((it, i) => (
                <div
                  key={i}
                  className={cn(
                    "rounded px-1",
                    it.type === "add" && "bg-emerald-500/15 text-emerald-800 dark:text-emerald-300",
                    it.type === "del" && "bg-red-500/15 text-red-800 line-through dark:text-red-300",
                  )}
                >
                  {it.text.replace(/\n$/, "") || " "}
                </div>
              ))
            ) : (
              diff.items.map((it, i) => (
                <span
                  key={i}
                  className={cn(
                    "rounded-sm px-0.5",
                    it.type === "add" && "bg-emerald-500/20 text-emerald-900 dark:text-emerald-200",
                    it.type === "del" && "bg-red-500/20 text-red-900 line-through dark:text-red-200",
                  )}
                >
                  {it.text}
                </span>
              ))
            )}
          </div>
          <p className="text-xs text-[var(--muted)]">
            <span className="text-emerald-600 dark:text-emerald-400">Green</span> = added ·{" "}
            <span className="text-red-600 dark:text-red-400">red strikethrough</span> = removed · plain = unchanged.
            Comparison is token-based — verify important documents manually.
          </p>
        </div>
      ) : (
        <div className="card p-8 text-center text-sm text-[var(--muted)]">
          Paste text into both panels to see the differences.
        </div>
      )}
    </div>
  );
}
