"use client";

import { useMemo, useState } from "react";
import { Copy, Check, Eraser } from "lucide-react";
import { toast } from "@/lib/toast";
import { cn } from "@/lib/utils";
import { SectionLabel } from "./shared";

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
  const copy = async (t: string, msg?: string) => {
    await copyText(t, msg);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };
  return [copied, copy];
}

function TextArea({ value, onChange, placeholder, label, minH = "min-h-[200px]" }: {
  value: string; onChange: (v: string) => void; placeholder?: string; label?: string; minH?: string;
}) {
  return (
    <div>
      {label && <SectionLabel>{label}</SectionLabel>}
      <textarea
        className={`input ${minH} w-full resize-y font-mono text-sm leading-relaxed`}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder ?? "Paste or type your text here…"}
        spellCheck={false}
      />
    </div>
  );
}

function CopyBtn({ text, label, disabled }: { text: string; label?: string; disabled?: boolean }) {
  const [copied, copy] = useCopied();
  return (
    <button
      type="button"
      className="btn btn-primary px-4 py-2 text-xs"
      onClick={() => copy(text, "📋 Copied.")}
      disabled={disabled ?? !text}
    >
      {copied ? <Check size={14} className="mr-1 inline" /> : <Copy size={14} className="mr-1 inline" />}
      {copied ? "Copied" : label ?? "Copy"}
    </button>
  );
}

/* ============================================================
   1 · URL SLUG GENERATOR
   ============================================================ */
export function UrlSlugTool() {
  const [text, setText] = useState("");
  const [sep, setSep] = useState("-");
  const [maxLen, setMaxLen] = useState(0);
  const [stripAccents, setStripAccents] = useState(true);

  const slugify = (input: string): string => {
    let s = input.normalize("NFKC");
    if (stripAccents) s = s.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
    s = s.toLowerCase().replace(/[^\p{L}\p{N}\s_-]/gu, " ").trim();
    s = s.replace(/[\s_-]+/g, sep);
    if (sep) {
      const esc = sep.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      s = s.replace(new RegExp(`${esc}+`, "g"), sep);
      s = s.replace(new RegExp(`^${esc}+|${esc}+$`, "g"), "");
    }
    if (maxLen > 0 && s.length > maxLen) {
      s = s.slice(0, maxLen);
      if (sep) s = s.replace(new RegExp(`${sep.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}+$`), "");
    }
    return s;
  };

  const slug = useMemo(() => slugify(text.replace(/\n/g, " ")), [text, sep, maxLen, stripAccents]);
  const batch = useMemo(
    () => text.split("\n").map((l) => l.trim()).filter(Boolean).map(slugify).join("\n"),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [text, sep, maxLen, stripAccents]
  );

  return (
    <div className="space-y-6">
      <div className="card space-y-4 p-5">
        <TextArea value={text} onChange={setText} label="Input text" placeholder="Type a title or paste lines (one slug per line)…" minH="min-h-[160px]" />
        <div className="flex flex-wrap items-end gap-4">
          <div>
            <SectionLabel>Separator</SectionLabel>
            <select className="input" value={sep} onChange={(e) => setSep(e.target.value)} aria-label="Separator">
              <option value="-">hyphen (-)</option>
              <option value="_">underscore (_)</option>
              <option value="">none</option>
            </select>
          </div>
          <div>
            <SectionLabel>Max length (0 = no limit)</SectionLabel>
            <input type="number" min={0} max={200} className="input w-28" value={maxLen} onChange={(e) => setMaxLen(Math.max(0, +e.target.value || 0))} aria-label="Max length" />
          </div>
          <label className="flex items-center gap-2 pb-2 text-sm">
            <input type="checkbox" checked={stripAccents} onChange={(e) => setStripAccents(e.target.checked)} className="h-4 w-4 accent-[var(--primary)]" />
            Strip accents
          </label>
        </div>
      </div>
      <div className="card p-5">
        <SectionLabel>{text.includes("\n") ? "Slugs (one per line)" : "Slug"}</SectionLabel>
        <div className="input min-h-[80px] w-full whitespace-pre-wrap break-all bg-[var(--surface)] p-3 font-mono text-sm">
          {text.includes("\n") ? batch || "—" : slug || "—"}
        </div>
        <div className="mt-3 flex gap-2">
          <CopyBtn text={text.includes("\n") ? batch : slug} label="Copy slug(s)" disabled={!(text.includes("\n") ? batch : slug)} />
          <button className="btn btn-ghost px-4 py-2 text-xs" onClick={() => setText("")} disabled={!text}>
            <Eraser size={14} className="mr-1 inline" /> Clear
          </button>
        </div>
      </div>
    </div>
  );
}

/* ============================================================
   2 · REGULAR EXPRESSION TESTER
   ============================================================ */
const RX_FLAGS = ["g", "i", "m", "s", "u", "y"] as const;

export function RegexTesterTool() {
  const [pattern, setPattern] = useState("");
  const [flags, setFlags] = useState<Set<string>>(new Set(["g"]));
  const [text, setText] = useState("");
  const [replaceWith, setReplaceWith] = useState("");
  const [error, setError] = useState("");

  const result = useMemo(() => {
    setError("");
    if (!pattern) return { matches: [] as { index: number; text: string; groups: string[] }[], replaced: "", count: 0 };
    let re: RegExp;
    try {
      re = new RegExp(pattern, [...flags].join(""));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Invalid pattern");
      return { matches: [] as { index: number; text: string; groups: string[] }[], replaced: "", count: 0 };
    }
    const matches: { index: number; text: string; groups: string[] }[] = [];
    const g = new RegExp(pattern, [...flags].filter((f) => f !== "y").join(""));
    g.lastIndex = 0;
    let m: RegExpExecArray | null;
    let guard = 0;
    const global = flags.has("g") || flags.has("y");
    while ((m = global ? g.exec(text) : g.exec(text)) !== null && guard++ < 500) {
      matches.push({
        index: m.index,
        text: m[0],
        groups: m.slice(1).map((x) => x ?? "∅"),
      });
      if (!global) break;
      if (m[0] === "") g.lastIndex++;
      if (guard >= 500) break;
    }
    let replaced = text;
    try {
      replaced = text.replace(new RegExp(pattern, [...flags].join("")), replaceWith);
    } catch { /* keep original */ }
    return { matches, replaced, count: matches.length };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pattern, flags, text, replaceWith]);

  const toggleFlag = (f: string) => {
    setFlags((prev) => {
      const n = new Set(prev);
      if (n.has(f)) n.delete(f); else n.add(f);
      return n;
    });
  };

  return (
    <div className="space-y-6">
      <div className="card space-y-4 p-5">
        <div className="grid gap-4 sm:grid-cols-[1fr_auto]">
          <div>
            <SectionLabel>Pattern</SectionLabel>
            <div className="flex items-center gap-2">
              <span className="font-mono text-[var(--muted)]">/</span>
              <input
                className="input w-full font-mono"
                value={pattern}
                onChange={(e) => setPattern(e.target.value)}
                placeholder="e.g. \b\w+@\w+\.\w+\b"
                spellCheck={false}
                aria-label="Regex pattern"
              />
              <span className="font-mono text-[var(--muted)]">/</span>
            </div>
          </div>
          <div>
            <SectionLabel>Flags</SectionLabel>
            <div className="flex gap-1.5">
              {RX_FLAGS.map((f) => (
                <button
                  key={f}
                  type="button"
                  onClick={() => toggleFlag(f)}
                  className={cn("btn px-2.5 py-1.5 font-mono text-xs", flags.has(f) ? "btn-primary" : "btn-ghost")}
                  aria-pressed={flags.has(f)}
                >
                  {f}
                </button>
              ))}
            </div>
          </div>
        </div>
        {error && <p className="text-sm text-red-600 dark:text-red-400">⚠ {error}</p>}
        <TextArea value={text} onChange={setText} label="Test string" placeholder="Paste text to test against…" minH="min-h-[160px]" />
      </div>
      <div className="card p-5">
        <div className="flex items-center justify-between">
          <SectionLabel>{result.count} match{result.count === 1 ? "" : "es"}</SectionLabel>
          <CopyBtn text={result.replaced} label="Copy replaced text" disabled={!text} />
        </div>
        {result.matches.length > 0 && (
          <div className="mt-3 max-h-64 space-y-1.5 overflow-auto">
            {result.matches.slice(0, 200).map((m, i) => (
              <div key={i} className="flex items-baseline gap-3 rounded-lg border border-[var(--line)] px-3 py-1.5 text-xs">
                <span className="shrink-0 font-mono text-[var(--muted)]">@{m.index}</span>
                <code className="min-w-0 flex-1 truncate rounded bg-[rgba(var(--primary-rgb),0.1)] px-1.5 py-0.5 text-[var(--primary)]">{m.text}</code>
                {m.groups.length > 0 && (
                  <span className="shrink-0 font-mono text-[var(--muted)]">{m.groups.join(" · ")}</span>
                )}
              </div>
            ))}
            {result.count > 200 && <p className="text-xs text-[var(--muted)]">…and {result.count - 200} more (first 200 shown)</p>}
          </div>
        )}
        {pattern && text && result.count === 0 && !error && (
          <p className="mt-3 text-sm text-[var(--muted)]">No matches.</p>
        )}
      </div>
      <div className="card p-5">
        <SectionLabel>Replace with (preview)</SectionLabel>
        <input className="input w-full font-mono" value={replaceWith} onChange={(e) => setReplaceWith(e.target.value)} placeholder="$1, $&, $` etc. — blank = delete matches" aria-label="Replacement" />
        <div className="mt-3">
          <SectionLabel>Replaced output</SectionLabel>
          <div className="input min-h-[120px] w-full whitespace-pre-wrap break-words bg-[var(--surface)] p-3 font-mono text-sm">
            {result.replaced || <span className="text-[var(--muted)]">Output appears here…</span>}
          </div>
        </div>
      </div>
    </div>
  );
}

/* ============================================================
   3 · TEXT LINE SORTER
   ============================================================ */
export function LineSorterTool() {
  const [text, setText] = useState("");
  const [dir, setDir] = useState<"asc" | "desc">("asc");
  const [numeric, setNumeric] = useState(false);
  const [ignoreCase, setIgnoreCase] = useState(true);
  const [unique, setUnique] = useState(false);
  const [keepBlanks, setKeepBlanks] = useState(true);

  const output = useMemo(() => {
    let lines = text.split("\n");
    if (!keepBlanks) lines = lines.filter((l) => l.trim() !== "");
    const norm = (l: string) => {
      let s = ignoreCase ? l.toLowerCase() : l;
      if (numeric) {
        const m = /-?\d+(\.\d+)?/.exec(s);
        return m ? parseFloat(m[0]) : Number.POSITIVE_INFINITY;
      }
      return s;
    };
    const decorated = lines.map((l, i) => ({ l, i, k: norm(l) }));
    decorated.sort((a, b) => {
      const c = typeof a.k === "number" && typeof b.k === "number" ? a.k - b.k : String(a.k).localeCompare(String(b.k), undefined, { numeric, sensitivity: ignoreCase ? "base" : "variant" });
      return dir === "asc" ? c || a.i - b.i : -c || a.i - b.i;
    });
    let out = decorated.map((d) => d.l);
    if (unique) {
      const seen = new Set<string>();
      out = out.filter((l) => {
        const k = ignoreCase ? l.toLowerCase() : l;
        if (seen.has(k)) return false;
        seen.add(k);
        return true;
      });
    }
    return out.join("\n");
  }, [text, dir, numeric, ignoreCase, unique, keepBlanks]);

  return (
    <div className="space-y-6">
      <div className="card space-y-4 p-5">
        <TextArea value={text} onChange={setText} label="Input lines" placeholder="Paste lines to sort — one item per line…" minH="min-h-[200px]" />
        <div className="flex flex-wrap items-center gap-4">
          <div className="flex gap-1.5">
            {([["asc", "A → Z"], ["desc", "Z → A"]] as const).map(([k, l]) => (
              <button key={k} type="button" onClick={() => setDir(k)} className={cn("btn px-3.5 py-1.5 text-xs", dir === k ? "btn-primary" : "btn-ghost")}>{l}</button>
            ))}
          </div>
          {([["numeric", "Numeric", numeric, setNumeric], ["ignoreCase", "Ignore case", ignoreCase, setIgnoreCase], ["unique", "Unique only", unique, setUnique], ["keepBlanks", "Keep blank lines", keepBlanks, setKeepBlanks]] as const).map(([key, label, val, set]) => (
            <label key={key} className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={val} onChange={(e) => (set as (v: boolean) => void)(e.target.checked)} className="h-4 w-4 accent-[var(--primary)]" />
              {label}
            </label>
          ))}
        </div>
      </div>
      <div className="card p-5">
        <div className="flex items-center justify-between">
          <SectionLabel>Sorted output · {output ? output.split("\n").length : 0} lines</SectionLabel>
          <CopyBtn text={output} label="Copy sorted" disabled={!output} />
        </div>
        <div className="input mt-3 min-h-[200px] w-full overflow-auto whitespace-pre-wrap break-words bg-[var(--surface)] p-3 font-mono text-sm leading-relaxed">
          {output || <span className="text-[var(--muted)]">Sorted lines appear here…</span>}
        </div>
        <button className="btn btn-ghost mt-3 px-4 py-2 text-xs" onClick={() => setText("")} disabled={!text}>
          <Eraser size={14} className="mr-1 inline" /> Clear
        </button>
      </div>
    </div>
  );
}

/* ============================================================
   4 · TEXT FIND & REPLACE  (replaces duplicate "Duplicate Line Remover")
   ============================================================ */
export function TextFindReplaceTool() {
  const [text, setText] = useState("");
  const [find, setFind] = useState("");
  const [replace, setReplace] = useState("");
  const [regex, setRegex] = useState(false);
  const [ignoreCase, setIgnoreCase] = useState(false);
  const [wholeWord, setWholeWord] = useState(false);
  const [all, setAll] = useState(true);

  const { output, count, error } = useMemo(() => {
    if (!find) return { output: text, count: 0, error: "" };
    try {
      let re: RegExp;
      if (regex) {
        re = new RegExp(find, `${ignoreCase ? "i" : ""}g`);
      } else {
        const esc = find.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
        const body = wholeWord ? `\\b${esc}\\b` : esc;
        re = new RegExp(body, `${ignoreCase ? "i" : ""}g`);
      }
      let n = 0;
      const out = text.replace(re, (...args) => {
        n++;
        if (!all && n > 1) return args[0];
        return replace;
      });
      return { output: out, count: n, error: "" };
    } catch (e) {
      return { output: text, count: 0, error: e instanceof Error ? e.message : "Invalid pattern" };
    }
  }, [text, find, replace, regex, ignoreCase, wholeWord, all]);

  return (
    <div className="space-y-6">
      <div className="card space-y-4 p-5">
        <TextArea value={text} onChange={setText} label="Input text" minH="min-h-[200px]" />
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <SectionLabel>Find</SectionLabel>
            <input className="input w-full font-mono" value={find} onChange={(e) => setFind(e.target.value)} placeholder="Text or pattern to find" aria-label="Find" />
          </div>
          <div>
            <SectionLabel>Replace with</SectionLabel>
            <input className="input w-full font-mono" value={replace} onChange={(e) => setReplace(e.target.value)} placeholder="Replacement (blank = delete)" aria-label="Replace with" />
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-4">
          {([
            ["regex", "Regular expression"],
            ["ignoreCase", "Ignore case"],
            ["wholeWord", "Whole word only"],
            ["all", "Replace all (else first only)"],
          ] as const).map(([key, label]) => {
            const val = { regex, ignoreCase, wholeWord, all }[key];
            const set = { regex: setRegex, ignoreCase: setIgnoreCase, wholeWord: setWholeWord, all: setAll }[key];
            return (
              <label key={key} className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={val} onChange={(e) => set(e.target.checked)} className="h-4 w-4 accent-[var(--primary)]" />
                {label}
              </label>
            );
          })}
        </div>
        {error && <p className="text-sm text-red-600 dark:text-red-400">⚠ {error}</p>}
        {find && !error && <p className="text-sm text-[var(--muted)]">{count} replacement{count === 1 ? "" : "s"} made.</p>}
      </div>
      <div className="card p-5">
        <div className="flex items-center justify-between">
          <SectionLabel>Output</SectionLabel>
          <CopyBtn text={output} label="Copy output" disabled={!text || !find} />
        </div>
        <div className="input mt-3 min-h-[200px] w-full whitespace-pre-wrap break-words bg-[var(--surface)] p-3 font-mono text-sm leading-relaxed">
          {output || <span className="text-[var(--muted)]">Result appears here…</span>}
        </div>
        <button className="btn btn-ghost mt-3 px-4 py-2 text-xs" onClick={() => { setText(""); setFind(""); setReplace(""); }} disabled={!text && !find}>
          <Eraser size={14} className="mr-1 inline" /> Clear
        </button>
      </div>
    </div>
  );
}
