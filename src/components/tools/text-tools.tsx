"use client";

import { useState, useMemo, useCallback } from "react";
import { Copy, Check, Eraser } from "lucide-react";
import { toast } from "@/lib/toast";
import { cn } from "@/lib/utils";
import { SectionLabel } from "./shared";

/* ---------- shared bits ---------- */

async function copyText(text: string, okMsg = "📋 Copied to clipboard.") {
  try {
    await navigator.clipboard.writeText(text);
    toast(okMsg);
  } catch {
    toast("⚠ Clipboard isn't available in this browser.");
  }
}

function useCopied(): [boolean, (t: string, msg?: string) => void] {
  const [copied, setCopied] = useState(false);
  const copy = useCallback(async (t: string, msg?: string) => {
    await copyText(t, msg);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  }, []);
  return [copied, copy];
}

function TextArea({ value, onChange, placeholder, label }: {
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  label?: string;
}) {
  return (
    <div>
      {label && <SectionLabel>{label}</SectionLabel>}
      <textarea
        className="input min-h-[280px] w-full resize-y font-mono text-sm leading-relaxed"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder ?? "Paste or type your text here…"}
        spellCheck={false}
      />
    </div>
  );
}

function ActionRow({ onClear, onCopy, copyText, copied, clearDisabled }: {
  onClear: () => void;
  onCopy: () => void;
  copyText?: string;
  copied: boolean;
  clearDisabled?: boolean;
}) {
  return (
    <div className="flex flex-wrap gap-2">
      <button type="button" className="btn btn-primary px-4 py-2 text-xs" onClick={onCopy}>
        {copied ? <Check size={14} className="mr-1 inline" /> : <Copy size={14} className="mr-1 inline" />}
        {copied ? "Copied" : copyText ?? "Copy"}
      </button>
      <button type="button" className="btn btn-ghost px-4 py-2 text-xs" onClick={onClear} disabled={clearDisabled}>
        <Eraser size={14} className="mr-1 inline" /> Clear
      </button>
    </div>
  );
}

function StatCard({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="card p-4">
      <p className="label-mono text-[10px]">{label}</p>
      <p className="mt-1 font-display text-2xl font-semibold tabular-nums">{value}</p>
      {hint && <p className="mt-0.5 text-xs text-[var(--muted)]">{hint}</p>}
    </div>
  );
}

/* ---------- WORD COUNTER ---------- */

function countWords(t: string): number {
  const w = t.trim();
  return w ? w.split(/\s+/u).length : 0;
}
function countSentences(t: string): number {
  return t.split(/[.!?…]+/u).filter((s) => s.trim()).length;
}
function countParagraphs(t: string): number {
  const n = t.split(/\n\s*\n/u).filter((p) => p.trim()).length;
  return n || (t.trim() ? 1 : 0);
}
function fmtDuration(min: number): string {
  if (min <= 0) return "—";
  if (min < 1) return `${Math.round(min * 60)} sec`;
  const m = Math.floor(min), s = Math.round((min - m) * 60);
  return s ? `${m}m ${s}s` : `${m} min`;
}

export function WordCounterTool() {
  const [text, setText] = useState("");
  const [copied, copy] = useCopied();

  const stats = useMemo(() => {
    const words = countWords(text);
    const letters = (text.match(/\p{L}/gu) ?? []).length;
    return {
      words,
      chars: [...text].length,
      charsNoSpace: [...text.replace(/\s/gu, "")].length,
      sentences: countSentences(text),
      paragraphs: countParagraphs(text),
      avgWordLen: words ? (letters / words).toFixed(1) : "—",
      reading: fmtDuration(words / 200),
      speaking: fmtDuration(words / 130),
    };
  }, [text]);

  const summary = [
    `Words: ${stats.words}`,
    `Characters: ${stats.chars}`,
    `Sentences: ${stats.sentences}`,
    `Paragraphs: ${stats.paragraphs}`,
    `Avg word length: ${stats.avgWordLen}`,
    `Reading time: ${stats.reading}`,
    `Speaking time: ${stats.speaking}`,
  ].join("\n");

  return (
    <div className="space-y-6">
      <div className="card p-5">
        <TextArea value={text} onChange={setText} placeholder="Start typing or paste your text…" />
        <div className="mt-4">
          <ActionRow
            onClear={() => setText("")}
            onCopy={() => copy(summary, "📊 Counts copied.")}
            copyText="Copy counts"
            copied={copied}
            clearDisabled={!text}
          />
        </div>
      </div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
        <StatCard label="Words" value={String(stats.words)} />
        <StatCard label="Characters" value={String(stats.chars)} hint="Unicode code points" />
        <StatCard label="Characters (no spaces)" value={String(stats.charsNoSpace)} />
        <StatCard label="Sentences" value={String(stats.sentences)} />
        <StatCard label="Paragraphs" value={String(stats.paragraphs)} />
        <StatCard label="Avg word length" value={stats.avgWordLen} />
        <StatCard label="Reading time" value={stats.reading} hint="~200 wpm" />
        <StatCard label="Speaking time" value={stats.speaking} hint="~130 wpm" />
      </div>
    </div>
  );
}

/* ---------- CHARACTER COUNTER ---------- */

export function CharacterCounterTool() {
  const [text, setText] = useState("");
  const [limit, setLimit] = useState("280");
  const [copied, copy] = useCopied();

  const stats = useMemo(() => {
    const cps = [...text].length;
    const lim = parseInt(limit, 10);
    return {
      cps,
      utf16: text.length,
      withSpaces: cps,
      withoutSpaces: [...text.replace(/\s/gu, "")].length,
      letters: (text.match(/\p{L}/gu) ?? []).length,
      numbers: (text.match(/\p{N}/gu) ?? []).length,
      whitespace: (text.match(/\s/gu) ?? []).length,
      lines: text.length ? text.split("\n").length : 0,
      limit: Number.isFinite(lim) && lim > 0 ? lim : null,
    };
  }, [text, limit]);

  const remaining = stats.limit !== null ? stats.limit - stats.cps : null;
  const pct = stats.limit !== null ? Math.min(100, (stats.cps / stats.limit) * 100) : 0;
  const over = remaining !== null && remaining < 0;

  return (
    <div className="space-y-6">
      <div className="card space-y-5 p-5">
        <TextArea value={text} onChange={setText} placeholder="Type or paste text to count characters…" />
        <div className="flex flex-wrap items-end gap-4">
          <div>
            <SectionLabel>Character limit</SectionLabel>
            <input
              className="input w-28"
              type="number"
              min={1}
              value={limit}
              onChange={(e) => setLimit(e.target.value)}
              aria-label="Character limit"
            />
          </div>
          {remaining !== null && (
            <p className={cn("text-sm font-semibold", over ? "text-red-600 dark:text-red-400" : "text-[var(--muted)]")}>
              {over ? `${Math.abs(remaining)} over limit` : `${remaining} characters remaining`}
            </p>
          )}
          <div className="ml-auto">
            <ActionRow
              onClear={() => setText("")}
              onCopy={() => copy(text)}
              copied={copied}
              clearDisabled={!text}
            />
          </div>
        </div>
        {stats.limit !== null && (
          <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--line)]" role="progressbar" aria-valuenow={stats.cps} aria-valuemax={stats.limit}>
            <div
              className={cn("h-full rounded-full transition-all", over ? "bg-red-500" : "bg-[var(--primary)]")}
              style={{ width: `${pct}%` }}
            />
          </div>
        )}
      </div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <StatCard label="Characters" value={String(stats.cps)} hint="Unicode code points" />
        <StatCard label="UTF-16 units" value={String(stats.utf16)} hint="JS string length" />
        <StatCard label="With spaces" value={String(stats.withSpaces)} />
        <StatCard label="Without spaces" value={String(stats.withoutSpaces)} />
        <StatCard label="Letters" value={String(stats.letters)} />
        <StatCard label="Numbers" value={String(stats.numbers)} />
        <StatCard label="Whitespace" value={String(stats.whitespace)} />
        <StatCard label="Lines" value={String(stats.lines)} />
      </div>
      <p className="text-xs text-[var(--muted)]">
        Counts use Unicode code points — an emoji like 😀 counts as 1 character (2 UTF-16 units).
      </p>
    </div>
  );
}

/* ---------- CASE CONVERTER ---------- */

const WORD_RE = /[\p{L}\p{N}]+/gu;

function wordsOf(t: string): string[] {
  return t.match(WORD_RE) ?? [];
}
function cap(s: string): string {
  return s ? s[0].toUpperCase() + s.slice(1).toLowerCase() : s;
}
function lower(s: string): string { return s.toLowerCase(); }

const CASES: { key: string; label: string; fn: (t: string) => string }[] = [
  { key: "upper", label: "UPPERCASE", fn: (t) => t.toUpperCase() },
  { key: "lower", label: "lowercase", fn: (t) => t.toLowerCase() },
  {
    key: "title", label: "Title Case",
    fn: (t) => t.replace(WORD_RE, (w) => cap(w)),
  },
  {
    key: "sentence", label: "Sentence case",
    fn: (t) => t.split(/([.!?…]+\s+)/u).map((chunk, i) => {
      if (i % 2 === 1) return chunk; // punctuation+space delimiter
      const m = /\p{L}/u.exec(chunk);
      if (!m) return chunk;
      const idx = m.index;
      return chunk.slice(0, idx) + chunk[idx].toUpperCase() + chunk.slice(idx + 1).toLowerCase();
    }).join(""),
  },
  {
    key: "camel", label: "camelCase",
    fn: (t) => {
      const ws = wordsOf(t);
      return ws.map((w, i) => i === 0 ? lower(w) : cap(w)).join("");
    },
  },
  {
    key: "pascal", label: "PascalCase",
    fn: (t) => wordsOf(t).map(cap).join(""),
  },
  {
    key: "snake", label: "snake_case",
    fn: (t) => wordsOf(t).map(lower).join("_"),
  },
  {
    key: "kebab", label: "kebab-case",
    fn: (t) => wordsOf(t).map(lower).join("-"),
  },
  {
    key: "constant", label: "CONSTANT_CASE",
    fn: (t) => wordsOf(t).map((w) => w.toUpperCase()).join("_"),
  },
  {
    key: "alternate", label: "aLtErNaTe CaSe",
    fn: (t) => [...t].map((c, i) => (/\p{L}/u.test(c) ? (i % 2 ? c.toUpperCase() : c.toLowerCase()) : c)).join(""),
  },
];

export function CaseConverterTool() {
  const [text, setText] = useState("");
  const [mode, setMode] = useState("upper");
  const [copied, copy] = useCopied();

  const output = useMemo(() => {
    const c = CASES.find((x) => x.key === mode);
    return c ? c.fn(text) : text;
  }, [text, mode]);

  return (
    <div className="space-y-6">
      <div className="card p-5">
        <TextArea value={text} onChange={setText} placeholder="Type or paste text to convert…" label="Input" />
        <div className="mt-4 flex flex-wrap gap-2">
          <ActionRow onClear={() => setText("")} onCopy={() => copy(text)} copied={copied} clearDisabled={!text} />
        </div>
      </div>
      <div className="card p-5">
        <SectionLabel>Convert to</SectionLabel>
        <div className="flex flex-wrap gap-2">
          {CASES.map((c) => (
            <button
              key={c.key}
              type="button"
              onClick={() => setMode(c.key)}
              className={cn("btn px-3.5 py-1.5 text-xs", mode === c.key ? "btn-primary" : "btn-ghost")}
            >
              {c.label}
            </button>
          ))}
        </div>
        <div className="mt-4">
          <SectionLabel>Output</SectionLabel>
          <textarea
            className="input min-h-[200px] w-full resize-y bg-[var(--surface)] font-mono text-sm leading-relaxed"
            value={output}
            readOnly
            spellCheck={false}
            aria-label="Converted output"
          />
          <div className="mt-3">
            <button
              type="button"
              className="btn btn-primary px-4 py-2 text-xs"
              onClick={() => copy(output, "📋 Output copied.")}
              disabled={!output}
            >
              {copied ? <Check size={14} className="mr-1 inline" /> : <Copy size={14} className="mr-1 inline" />}
              {copied ? "Copied" : "Copy output"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

/* ---------- TEXT REVERSER ---------- */

function graphemes(s: string): string[] {
  try {
    const seg = new Intl.Segmenter(undefined, { granularity: "grapheme" });
    return [...seg.segment(s)].map((x) => x.segment);
  } catch {
    return [...s];
  }
}
const rev = (s: string) => graphemes(s).reverse().join("");

const REVERSE_MODES: { key: string; label: string; fn: (t: string) => string }[] = [
  { key: "all", label: "Entire text", fn: (t) => rev(t) },
  {
    key: "words", label: "Each word",
    fn: (t) => t.replace(/[\p{L}\p{N}]+/gu, (w) => rev(w)),
  },
  {
    key: "wordorder", label: "Word order",
    fn: (t) => {
      const tokens = t.match(/[\p{L}\p{N}]+|[^\p{L}\p{N}]+/gu) ?? [];
      const words = tokens.filter((x) => /[\p{L}\p{N}]/u.test(x));
      const reversed = [...words].reverse();
      let wi = 0;
      return tokens.map((x) => /[\p{L}\p{N}]/u.test(x) ? reversed[wi++] : x).join("");
    },
  },
  {
    key: "lines", label: "Each line",
    fn: (t) => t.split("\n").map((l) => rev(l)).join("\n"),
  },
  {
    key: "lineorder", label: "Line order",
    fn: (t) => t.split("\n").reverse().join("\n"),
  },
];

export function TextReverserTool() {
  const [text, setText] = useState("");
  const [mode, setMode] = useState("all");
  const [copied, copy] = useCopied();

  const output = useMemo(() => {
    const m = REVERSE_MODES.find((x) => x.key === mode);
    return m ? m.fn(text) : text;
  }, [text, mode]);

  return (
    <div className="space-y-6">
      <div className="card p-5">
        <TextArea value={text} onChange={setText} placeholder="Type or paste text to reverse…" label="Input" />
        <div className="mt-4">
          <ActionRow onClear={() => setText("")} onCopy={() => copy(text)} copied={copied} clearDisabled={!text} />
        </div>
      </div>
      <div className="card p-5">
        <SectionLabel>Reverse</SectionLabel>
        <div className="flex flex-wrap gap-2">
          {REVERSE_MODES.map((m) => (
            <button
              key={m.key}
              type="button"
              onClick={() => setMode(m.key)}
              className={cn("btn px-3.5 py-1.5 text-xs", mode === m.key ? "btn-primary" : "btn-ghost")}
            >
              {m.label}
            </button>
          ))}
        </div>
        <div className="mt-4">
          <SectionLabel>Output</SectionLabel>
          <div className="input min-h-[200px] w-full resize-y overflow-auto whitespace-pre-wrap break-words bg-[var(--surface)] p-3 font-mono text-sm leading-relaxed">
            {output || <span className="text-[var(--muted)]">Reversed text appears here…</span>}
          </div>
          <div className="mt-3">
            <button
              type="button"
              className="btn btn-primary px-4 py-2 text-xs"
              onClick={() => copy(output, "📋 Output copied.")}
              disabled={!output}
            >
              {copied ? <Check size={14} className="mr-1 inline" /> : <Copy size={14} className="mr-1 inline" />}
              {copied ? "Copied" : "Copy output"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
