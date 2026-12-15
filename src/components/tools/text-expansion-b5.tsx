"use client";

import { useState } from "react";
import { ResultCard } from "@/components/result-card";
import { toast } from "@/lib/toast";
import { SectionLabel, useProcessor } from "./shared";

const MAX_NGRAM_TEXT = 200_000;
const MAX_CONCORDANCE_TEXT = 500_000;
const tick = () => new Promise<void>((resolve) => setTimeout(resolve, 0));
type TextRow = { term: string; frequency: number };
function quoteCsv(value: string | number) { return `"${String(value).replaceAll('"', '""')}"`; }
function textCsv(headers: string[], rows: Array<Array<string | number>>) {
  return [headers.map(quoteCsv).join(","), ...rows.map((row) => row.map(quoteCsv).join(","))].join("\r\n");
}
async function copyText(value: string) {
  try { await navigator.clipboard.writeText(value); toast("Copied results to the clipboard."); }
  catch { toast("Clipboard access is unavailable in this browser."); }
}

export function TextNgramAnalyzerTool() {
  const [text, setText] = useState(""), [size, setSize] = useState(2), [kind, setKind] = useState<"word" | "character">("word"), [caseSensitive, setCaseSensitive] = useState(false), [rows, setRows] = useState<TextRow[]>([]);
  const { progress, result, setResult, busy, run, reset } = useProcessor();
  const process = () => run(async (setP) => {
    if (!text.trim()) throw new Error("Enter text to analyze.");
    if (text.length > MAX_NGRAM_TEXT) throw new Error(`Analysis is limited to ${MAX_NGRAM_TEXT.toLocaleString()} UTF-16 code units.`);
    const tokens = kind === "word"
      ? (text.match(/[\p{L}\p{N}]+(?:['’][\p{L}\p{N}]+)*/gu) ?? []).map((t) => caseSensitive ? t : t.toLocaleLowerCase())
      : Array.from(text).map((t) => caseSensitive ? t : t.toLocaleLowerCase());
    const count = tokens.length - size + 1;
    if (count <= 0) throw new Error(`This text has fewer than ${size} ${kind === "word" ? "words" : "Unicode code points"}.`);
    const frequencies = new Map<string, number>();
    for (let i = 0; i < count; i++) {
      const gram = tokens.slice(i, i + size).join(kind === "word" ? " " : "");
      frequencies.set(gram, (frequencies.get(gram) ?? 0) + 1);
      if (i > 0 && i % 10_000 === 0) { setP(10 + 80 * i / count, `Counting ${kind} n-grams…`); await tick(); }
    }
    const report = [...frequencies.entries()].map(([term, frequency]) => ({ term, frequency })).sort((a, b) => b.frequency - a.frequency || a.term.localeCompare(b.term)).slice(0, 200);
    const csv = textCsv([`${kind}Ngram`, "frequency"], report.map((r) => [r.term, r.frequency]));
    setRows(report); setResult({ blob: new Blob([csv], { type: "text/csv;charset=utf-8" }), name: `text-${kind}-${size}-grams.csv`, meta: `${count.toLocaleString()} windows · ${frequencies.size.toLocaleString()} unique n-grams · top ${report.length} exported` }); setP(100);
  });
  const clear = () => { setText(""); setRows([]); reset(); };
  return <div className="space-y-5">
    <div className="card space-y-4 p-5">
      <div><SectionLabel>Text to analyze</SectionLabel><textarea aria-label="Input text" maxLength={MAX_NGRAM_TEXT} className="input min-h-[220px] w-full resize-y font-mono text-sm leading-relaxed" value={text} onChange={(e) => { setText(e.target.value); setRows([]); reset(); }} placeholder="Paste text here to count repeated sequences…" spellCheck={false} /></div>
      <div className="grid gap-3 sm:grid-cols-3">
        <label className="block text-sm">N-gram type<select className="input mt-1 w-full" aria-label="N-gram type" value={kind} onChange={(e) => { setKind(e.target.value as "word" | "character"); setRows([]); reset(); }}><option value="word">Words</option><option value="character">Unicode characters</option></select></label>
        <label className="block text-sm">N-gram size<input className="input mt-1 w-full" aria-label="N-gram size" type="number" min={1} max={5} step={1} value={size} onChange={(e) => { setSize(Math.floor(Math.max(1, Math.min(5, Number(e.target.value) || 1)))); setRows([]); reset(); }} /></label>
        <label className="flex items-center gap-2 self-end pb-2 text-sm"><input type="checkbox" checked={caseSensitive} onChange={(e) => { setCaseSensitive(e.target.checked); setRows([]); reset(); }} className="h-4 w-4 accent-[var(--primary)]" />Case-sensitive</label>
      </div>
      <p className="text-xs text-[var(--muted)]">Word mode keeps Unicode letters and numbers and joins apostrophes inside words. Character mode counts Unicode code points. Up to 200,000 UTF-16 code units are accepted.</p>
      <div className="flex flex-wrap gap-2"><button className="btn btn-primary px-5 py-2.5 text-sm" onClick={process} disabled={!text.trim() || busy}>Analyze n-grams</button><button className="btn btn-ghost px-4 py-2.5 text-sm" onClick={clear} disabled={!text && !result}>Clear</button></div>
    </div>
    {progress && <div className="card p-4" aria-live="polite"><p className="text-sm">{progress.msg}</p><progress className="mt-2 w-full" max={100} value={progress.pct} /></div>}
    {rows.length > 0 && <div className="card space-y-3 p-4" aria-live="polite"><div className="flex items-center justify-between gap-3"><SectionLabel>Most frequent n-grams</SectionLabel><button className="btn btn-soft px-3 py-1.5 text-xs" onClick={() => copyText(textCsv([`${kind}Ngram`, "frequency"], rows.map((r) => [r.term, r.frequency])))}>Copy results</button></div><div className="overflow-x-auto"><table className="w-full text-left text-sm"><thead><tr><th className="border-b border-[var(--line)] p-2">{kind === "word" ? "Word sequence" : "Character sequence"}</th><th className="border-b border-[var(--line)] p-2">Frequency</th></tr></thead><tbody>{rows.slice(0, 30).map((r, i) => <tr key={`${r.term}-${i}`}><td className="max-w-[60vw] break-all border-b border-[var(--line)] p-2 font-mono">{r.term || "(empty characters)"}</td><td className="border-b border-[var(--line)] p-2 tabular-nums">{r.frequency}</td></tr>)}</tbody></table>{rows.length > 30 && <p className="mt-2 text-xs text-[var(--muted)]">Previewing the top 30 of {rows.length}; the download includes up to 200.</p>}</div></div>}
    {result && <ResultCard blob={result.blob} filename={result.name} meta={result.meta} onReset={clear} />}
  </div>;
}

type ConcordanceRow = { position: number; match: string; context: string };
function foldWithOffsets(text: string, caseSensitive: boolean) {
  let folded = ""; const starts: number[] = [], ends: number[] = [];
  for (let i = 0; i < text.length;) {
    const point = text.codePointAt(i)!; const char = String.fromCodePoint(point), end = i + char.length;
    const part = caseSensitive ? char : char.toLocaleLowerCase(); folded += part;
    for (let j = 0; j < part.length; j++) { starts.push(i); ends.push(end); }
    i = end;
  }
  return { folded, starts, ends };
}
const wordCharacter = (value: string) => /^[\p{L}\p{N}_]$/u.test(value);
function codePointBefore(text: string, position: number) {
  if (position <= 0) return "";
  const low = text.charCodeAt(position - 1);
  if (low >= 0xdc00 && low <= 0xdfff && position > 1) { const high = text.charCodeAt(position - 2); if (high >= 0xd800 && high <= 0xdbff) return text.slice(position - 2, position); }
  return text.slice(position - 1, position);
}
function codePointAt(text: string, position: number) {
  if (position >= text.length) return "";
  const high = text.charCodeAt(position);
  return high >= 0xd800 && high <= 0xdbff && position + 1 < text.length ? text.slice(position, position + 2) : text.slice(position, position + 1);
}
function safeSliceStart(text: string, position: number) { return position > 0 && position < text.length && text.charCodeAt(position) >= 0xdc00 && text.charCodeAt(position) <= 0xdfff ? position - 1 : position; }
function safeSliceEnd(text: string, position: number) { return position > 0 && position < text.length && text.charCodeAt(position - 1) >= 0xd800 && text.charCodeAt(position - 1) <= 0xdbff ? position + 1 : position; }
function findConcordance(text: string, keyword: string, caseSensitive: boolean, wholeWord: boolean, contextLength: number, limit: number) {
  const { folded, starts, ends } = foldWithOffsets(text, caseSensitive);
  const query = Array.from(keyword).map((c) => caseSensitive ? c : c.toLocaleLowerCase()).join("");
  const rows: ConcordanceRow[] = []; let from = 0, total = 0;
  while (from <= folded.length - query.length) {
    const found = folded.indexOf(query, from); if (found < 0) break;
    const start = starts[found] ?? found, end = ends[found + query.length - 1] ?? start + query.length;
    const left = codePointBefore(text, start), right = codePointAt(text, end);
    const boundaryOk = !wholeWord || (!wordCharacter(left) && !wordCharacter(right));
    if (boundaryOk) {
      total++;
      if (rows.length < limit) {
        let a = safeSliceStart(text, Math.max(0, start - contextLength)), b = safeSliceEnd(text, Math.min(text.length, end + contextLength));
        rows.push({ position: start, match: text.slice(start, end), context: text.slice(a, start) + `⟦${text.slice(start, end)}⟧` + text.slice(end, b) });
      }
    }
    from = found + Math.max(1, query.length);
  }
  return { rows, total };
}

export function TextConcordanceTool() {
  const [text, setText] = useState(""), [keyword, setKeyword] = useState(""), [contextLength, setContextLength] = useState(60), [caseSensitive, setCaseSensitive] = useState(false), [wholeWord, setWholeWord] = useState(false), [rows, setRows] = useState<ConcordanceRow[]>([]), [total, setTotal] = useState(0);
  const { progress, result, setResult, busy, run, reset } = useProcessor();
  const process = () => run(async (setP) => {
    if (!text) throw new Error("Enter text to search.");
    if (!keyword) throw new Error("Enter a keyword or phrase.");
    if (text.length > MAX_CONCORDANCE_TEXT) throw new Error(`Search is limited to ${MAX_CONCORDANCE_TEXT.toLocaleString()} UTF-16 code units.`);
    if (keyword.length > 200) throw new Error("The search phrase is limited to 200 characters.");
    setP(20, "Finding keyword occurrences…"); await tick();
    const found = findConcordance(text, keyword, caseSensitive, wholeWord, contextLength, 2000);
    const csv = textCsv(["positionUtf16", "matchedText", "context"], found.rows.map((r) => [r.position, r.match, r.context]));
    setRows(found.rows); setTotal(found.total); setResult({ blob: new Blob([csv], { type: "text/csv;charset=utf-8" }), name: "text-concordance.csv", meta: `${found.total.toLocaleString()} matches · showing and exporting up to ${found.rows.length.toLocaleString()} · positions are UTF-16 offsets` }); setP(100);
  });
  const clear = () => { setText(""); setKeyword(""); setRows([]); setTotal(0); reset(); };
  return <div className="space-y-5">
    <div className="card space-y-4 p-5"><div><SectionLabel>Text to search</SectionLabel><textarea aria-label="Input text" maxLength={MAX_CONCORDANCE_TEXT} className="input min-h-[220px] w-full resize-y font-mono text-sm leading-relaxed" value={text} onChange={(e) => { setText(e.target.value); setRows([]); setTotal(0); reset(); }} placeholder="Paste text to inspect keyword context…" spellCheck={false} /></div>
      <div className="grid gap-3 sm:grid-cols-2"><label className="block text-sm">Keyword or phrase<input aria-label="Keyword or phrase" className="input mt-1 w-full" maxLength={200} value={keyword} onChange={(e) => { setKeyword(e.target.value); setRows([]); reset(); }} placeholder="Enter a word or phrase" /></label><label className="block text-sm">Context characters per side<input aria-label="Context characters" className="input mt-1 w-full" type="number" min={0} max={200} value={contextLength} onChange={(e) => setContextLength(Math.max(0, Math.min(200, Number(e.target.value) || 0)))} /></label></div>
      <div className="flex flex-wrap gap-x-5 gap-y-2"><label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={caseSensitive} onChange={(e) => setCaseSensitive(e.target.checked)} className="h-4 w-4 accent-[var(--primary)]" />Case-sensitive</label><label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={wholeWord} onChange={(e) => setWholeWord(e.target.checked)} className="h-4 w-4 accent-[var(--primary)]" />Whole word</label></div>
      <p className="text-xs text-[var(--muted)]">Matches literal text, not regular expressions. Search is local and supports up to 500,000 UTF-16 code units; at most 2,000 contexts are exported.</p>
      <div className="flex flex-wrap gap-2"><button className="btn btn-primary px-5 py-2.5 text-sm" onClick={process} disabled={!text || !keyword || busy}>Generate concordance</button><button className="btn btn-ghost px-4 py-2.5 text-sm" onClick={clear} disabled={!text && !keyword && !result}>Clear</button></div>
    </div>
    {progress && <div className="card p-4" aria-live="polite"><p className="text-sm">{progress.msg}</p><progress className="mt-2 w-full" max={100} value={progress.pct} /></div>}
    {rows.length > 0 && <div className="card space-y-3 p-4" aria-live="polite"><div className="flex items-center justify-between gap-3"><SectionLabel>Keyword in context · {total.toLocaleString()} matches</SectionLabel><button className="btn btn-soft px-3 py-1.5 text-xs" onClick={() => copyText(textCsv(["positionUtf16", "matchedText", "context"], rows.map((r) => [r.position, r.match, r.context])))}>Copy results</button></div><div className="space-y-2">{rows.slice(0, 50).map((r, i) => <div key={`${r.position}-${i}`} className="rounded-lg border border-[var(--line)] p-3"><p className="text-xs text-[var(--muted)]">Position {r.position}</p><p className="mt-1 break-words font-mono text-sm">{r.context}</p></div>)}</div>{rows.length > 50 && <p className="text-xs text-[var(--muted)]">Previewing 50 of {rows.length} exported contexts.</p>}</div>}
    {result && <ResultCard blob={result.blob} filename={result.name} meta={result.meta} onReset={clear} />}
  </div>;
}
