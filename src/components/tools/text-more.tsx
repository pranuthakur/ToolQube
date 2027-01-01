"use client";

import { useId, useMemo, useState } from "react";
import { Copy, Check, Eraser } from "lucide-react";
import { toast } from "@/lib/toast";
import { cn } from "@/lib/utils";
import { useRegexWorker, type RegexWorkerRequest } from "@/lib/use-regex-worker";
import { SectionLabel } from "./shared";
import { Alert, EmptyState, InputGuidance, InlineValidationMessage, validateRegexPattern } from "./guidance";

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

function TextArea({ value, onChange, placeholder, label, minH = "min-h-[200px]", maxLength, id }: {
  value: string; onChange: (v: string) => void; placeholder?: string; label?: string; minH?: string; maxLength?: number; id?: string;
}) {
  const generated = useId();
  const inputId = id ?? generated;
  return (
    <div>
      {label && <label htmlFor={inputId} className="text-sm font-semibold">{label}</label>}
      <textarea
        id={inputId}
        aria-label={label}
        className={`input ${minH} w-full resize-y font-mono text-sm leading-relaxed`}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder ?? "Paste or type your text here…"}
        spellCheck={false}
        maxLength={maxLength}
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
  const flagText = RX_FLAGS.filter((flag) => flags.has(flag)).join("");
  const request = useMemo<RegexWorkerRequest | null>(() => pattern ? {
    kind: "tester", pattern, flags: flagText, text, replacement: replaceWith,
  } : null, [pattern, flagText, text, replaceWith]);
  const { response, pending, cancel } = useRegexWorker(request);
  const workerError = response && !response.ok ? response.error ?? "The regular expression could not be evaluated." : "";
  const patternError = validateRegexPattern(pattern, flagText);
  const error = patternError || workerError;
  const result = response?.ok && response.kind === "tester"
    ? { matches: response.matches ?? [], replaced: response.replaced ?? "", count: response.count ?? 0 }
    : { matches: [] as { index: number; text: string; groups: string[] }[], replaced: "", count: 0 };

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
        <InputGuidance>
          Enter a JavaScript regular expression and optional flags. Start with an example such as \b\w+@\w+\.\w+\b for email addresses.
          The pattern is compiled locally and is not sent to a server.
        </InputGuidance>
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
                aria-invalid={patternError ? true : undefined}
                maxLength={2048}
              />
              <span className="font-mono text-[var(--muted)]">/</span>
            </div>
            {pattern && (
              <p className="mt-1 text-xs text-[var(--muted)]">
                Flags: g global · i case-insensitive · m multiline · s dotAll · u unicode · y sticky. You can toggle them below.
              </p>
            )}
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
        {!pattern ? (
          <EmptyState
            title="Enter a regular expression"
            text="A pattern is required before matches or replacement text can be evaluated. Try \d{4}-\d{2}-\d{2} for ISO dates."
          />
        ) : error ? (
          <>
            <Alert tone="error" title="The regular expression is invalid">{error}</Alert>
            <div role="status" className="sr-only">{error}</div>
          </>
        ) : (
          <InputGuidance>Matches are counted and highlighted locally. Replacement tokens such as $1 and $& are supported by the selected flags.</InputGuidance>
        )}
        <TextArea value={text} onChange={setText} label="Test string" placeholder="Paste text to test against…" minH="min-h-[160px]" maxLength={200_000} />
      </div>
      <div className="card p-5">
        <div className="flex items-center justify-between">
          <SectionLabel>{pending ? "Checking pattern…" : pattern ? `${result.count} match${result.count === 1 ? "" : "es"}` : "Waiting for a pattern"}</SectionLabel>
          {pending && <button type="button" className="btn btn-ghost px-3 py-1.5 text-xs" onClick={cancel}>Cancel analysis</button>}
          <CopyBtn text={result.replaced} label="Copy replaced text" disabled={!pattern || !text || Boolean(error)} />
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
        <input className="input w-full font-mono" value={replaceWith} onChange={(e) => setReplaceWith(e.target.value)} placeholder="$1, $&, $` etc. — blank = delete matches" aria-label="Replacement" aria-invalid={patternError ? true : undefined} maxLength={200_000} />
        <p className="mt-1 text-xs text-[var(--muted)]">Use $1, $2 for capture groups, $& for the whole match and $$ for a literal dollar sign. Blank removes the matches.</p>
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

  const request = useMemo<RegexWorkerRequest | null>(() => find ? {
    kind: "replace", pattern: find, text, replacement: replace, literal: !regex,
    wholeWord, ignoreCase, all,
  } : null, [text, find, replace, regex, ignoreCase, wholeWord, all]);
  const { response, pending, cancel } = useRegexWorker(request);
  const patternError = regex ? validateRegexPattern(find, "g") : "";
  const error = response && !response.ok ? response.error ?? "Invalid regular expression." : "";
  const missingFind = Boolean(text) && !find.trim();
  const blocked = Boolean(patternError) || missingFind;
  const output = response?.ok && response.kind === "replace" ? response.output ?? text : text;
  const count = response?.ok && response.kind === "replace" ? response.count ?? 0 : 0;

  return (
    <div className="space-y-6">
      <div className="card space-y-4 p-5">
        <InputGuidance>
          Paste the text you want to change. Enter the text or pattern to find, then the replacement. By default the search is literal;
          enable Regular expression to use pattern syntax such as \d+ or \w+.
        </InputGuidance>
        <TextArea value={text} onChange={setText} label="Input text" minH="min-h-[200px]" maxLength={200_000}
          placeholder="Paste or type the text to search…" />
        {!text ? (
          <EmptyState
            title="Paste or type text to search"
            text="The input is empty, so there is nothing to replace. Example: replace “old” with “new” in a sentence."
          />
        ) : missingFind ? (
          <Alert tone="error" title="Enter the text or pattern to find">
            The input contains text but the Find field is blank. Example: find “old” and replace it with “new”.
          </Alert>
        ) : patternError ? (
          <Alert tone="error" title="Invalid regular expression">{patternError}</Alert>
        ) : error ? (
          <Alert tone="error" title="The replacement could not be applied">{error}</Alert>
        ) : null}
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <SectionLabel>Find</SectionLabel>
            <input className="input w-full font-mono" value={find} onChange={(e) => setFind(e.target.value)} placeholder="Text or pattern to find" aria-label="Find" aria-invalid={missingFind || Boolean(patternError) ? true : undefined} maxLength={2048} />
            <p className="mt-1 text-xs text-[var(--muted)]">{regex ? "Regular expression pattern." : "Literal text. Turn on Regular expression for patterns."}</p>
          </div>
          <div>
            <SectionLabel>Replace with</SectionLabel>
            <input className="input w-full font-mono" value={replace} onChange={(e) => setReplace(e.target.value)} placeholder="Replacement (blank = delete)" aria-label="Replace with" maxLength={200_000} />
            <p className="mt-1 text-xs text-[var(--muted)]">A blank replacement deletes every match. Capture-group tokens such as $1 work in regular-expression mode.</p>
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
        {(error || patternError || missingFind) ? (
          <>
            <Alert tone="error" title={patternError ? "Invalid regular expression" : missingFind ? "Enter the text or pattern to find" : "Processing failed"}>
              {error || patternError || "Enter the text or pattern to find."}
            </Alert>
            <div role="status" className="sr-only">{error || patternError || "Enter the text or pattern to find."}</div>
          </>
        ) : pending ? (
          <div className="flex items-center gap-3 text-sm text-[var(--muted)]" role="status"><span>Finding and replacing…</span><button type="button" className="btn btn-ghost px-3 py-1.5 text-xs" onClick={cancel}>Cancel operation</button></div>
        ) : find ? (
          <p className="text-sm text-[var(--muted)]" role="status">{count} replacement{count === 1 ? "" : "s"} made.</p>
        ) : null}
      </div>
      <div className="card p-5">
        <div className="flex items-center justify-between">
          <SectionLabel>{blocked ? "Output unchanged — fix the request" : "Output"}</SectionLabel>
          <CopyBtn text={output} label="Copy output" disabled={blocked || !text} />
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
