"use client";

import { useState } from "react";
import { ResultCard } from "@/components/result-card";
import { toast } from "@/lib/toast";
import { SectionLabel, useProcessor } from "./shared";

const MAX = 500_000;
const tick = () => new Promise<void>((resolve) => setTimeout(resolve, 0));
function csv(rows: unknown[][]) { return rows.map((row) => row.map((v) => `"${String(v ?? "").replaceAll('"', '""')}"`).join(",")).join("\r\n"); }
async function copy(value: string) { try { await navigator.clipboard.writeText(value); toast("Copied output to the clipboard."); } catch { toast("Clipboard access is unavailable in this browser."); } }
function Input({ label, value, onChange, maxLength = MAX, placeholder, rows = 8 }: { label: string; value: string; onChange: (value: string) => void; maxLength?: number; placeholder: string; rows?: number }) {
  return <label className="block text-sm"><SectionLabel>{label}</SectionLabel><textarea aria-label={label} className="input mt-1 min-h-36 w-full resize-y font-mono text-sm" maxLength={maxLength} rows={rows} value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} spellCheck={false} /></label>;
}
function Actions({ disabled, busy, run, clear, label }: { disabled: boolean; busy: boolean; run: () => void; clear: () => void; label: string }) {
  return <div className="flex flex-wrap gap-2"><button className="btn btn-primary px-5 py-2.5 text-sm" disabled={disabled || busy} onClick={run}>{label}</button><button className="btn btn-ghost px-4 py-2.5 text-sm" disabled={disabled && !busy} onClick={clear}>Clear</button></div>;
}

export function TextColumnFormatterTool() {
  const [text, setText] = useState(""), [separator, setSeparator] = useState("|"), [spaces, setSpaces] = useState(2), [output, setOutput] = useState("");
  const { progress, result, busy, run, reset, setResult } = useProcessor();
  const process = () => run(async (setP) => {
    if (!text.trim() || !separator) throw new Error("Enter text and a non-empty separator.");
    const lines = text.split(/\r?\n/); if (lines.length > 10_000) throw new Error("Formatting is limited to 10,000 rows.");
    const grid = lines.map((line) => line.split(separator).map((cell) => cell.trim()));
    const columns = Math.max(...grid.map((row) => row.length)); if (columns > 20) throw new Error("Formatting is limited to 20 columns.");
    const widths = Array.from({ length: columns }, (_, col) => Math.max(1, ...grid.map((row) => Array.from(row[col] ?? "").length)));
    const formatted = grid.map((row) => row.map((cell, col) => cell + " ".repeat(Math.max(0, widths[col] - Array.from(cell).length))).join(" ".repeat(spaces))).join("\n");
    setOutput(formatted); setResult({ blob: new Blob([formatted], { type: "text/plain;charset=utf-8" }), name: "formatted-columns.txt", meta: `${lines.length} rows · ${columns} columns · aligned by Unicode code-point count` }); setP(100);
  });
  const clear = () => { setText(""); setOutput(""); reset(); };
  return <div className="space-y-5"><div className="card space-y-4 p-5"><Input label="Input text" value={text} onChange={(v) => { setText(v); setOutput(""); reset(); }} placeholder={'Name|Role|City\nAda|Engineer|London\nGrace|Mathematician|New York'} /><div className="grid gap-3 sm:grid-cols-2"><label className="block text-sm">Column separator<input aria-label="Column separator" className="input mt-1 w-full" maxLength={10} value={separator} onChange={(e) => setSeparator(e.target.value)} /></label><label className="block text-sm">Padding spaces<input aria-label="Padding spaces" className="input mt-1 w-full" type="number" min="1" max="8" value={spaces} onChange={(e) => setSpaces(Math.max(1, Math.min(8, Number(e.target.value) || 1)))} /></label></div><p className="text-xs text-[var(--muted)]">Uses a monospace output; some terminals render wide Unicode characters differently.</p><Actions disabled={!text.trim()} busy={busy} run={process} clear={clear} label="Format columns" /></div>{progress && <div className="card p-4" aria-live="polite">{progress.msg}</div>}{output && <div className="card space-y-3 p-4"><div className="flex justify-between"><SectionLabel>Aligned columns</SectionLabel><button className="btn btn-soft px-3 py-1 text-xs" onClick={() => void copy(output)}>Copy</button></div><pre className="overflow-auto whitespace-pre-wrap font-mono text-sm">{output.slice(0, 20_000)}</pre></div>}{result && <ResultCard blob={result.blob} filename={result.name} meta={result.meta} onReset={clear} />}</div>;
}

type OutlineMode = "markdown" | "indentation" | "numbered";
function headings(text: string, mode: OutlineMode) {
  const entries: Array<{ depth: number; title: string }> = [];
  for (const line of text.split(/\r?\n/)) {
    if (!line.trim()) continue;
    let depth = 0, title = "";
    if (mode === "markdown") { const match = /^\s{0,3}(#{1,6})\s+(.+?)\s*#*\s*$/.exec(line); if (!match) continue; depth = match[1].length - 1; title = match[2]; }
    else if (mode === "indentation") { const indent = /^([\t ]*)/.exec(line)?.[1] ?? ""; depth = Math.min(8, Math.floor(indent.replaceAll("\t", "  ").length / 2)); title = line.trim(); }
    else { const match = /^(\d+(?:\.\d+)*)(?:[.)])?\s+(.+)$/.exec(line.trim()); if (!match) continue; depth = Math.min(8, match[1].split(".").length - 1); title = match[2]; }
    entries.push({ depth, title: title.trim().slice(0, 300) }); if (entries.length > 10_000) throw new Error("Outline output is limited to 10,000 headings.");
  }
  return entries;
}

export function TextOutlineGeneratorTool() {
  const [text, setText] = useState(""), [mode, setMode] = useState<OutlineMode>("markdown"), [output, setOutput] = useState("");
  const { progress, result, busy, run, reset, setResult } = useProcessor();
  const process = () => run(async (setP) => {
    if (!text.trim()) throw new Error("Enter headings or structured lines.");
    const entries = headings(text, mode); if (!entries.length) throw new Error(`No ${mode} headings were found.`);
    const formatted = entries.map(({ depth, title }) => `${"  ".repeat(depth)}- ${title}`).join("\n");
    setOutput(formatted); setResult({ blob: new Blob([formatted], { type: "text/markdown;charset=utf-8" }), name: "text-outline.md", meta: `${entries.length} explicit headings · no summarization or AI inference` }); setP(100);
  });
  const clear = () => { setText(""); setOutput(""); reset(); };
  return <div className="space-y-5"><div className="card space-y-4 p-5"><Input label="Input text" value={text} onChange={(v) => { setText(v); setOutput(""); reset(); }} placeholder={'# Guide\n## Setup\n### Requirements\n## Usage'} /><label className="block text-sm">Structure source<select aria-label="Structure source" className="input mt-1 w-full" value={mode} onChange={(e) => setMode(e.target.value as OutlineMode)}><option value="markdown">Markdown headings</option><option value="indentation">Indented lines (two spaces per level)</option><option value="numbered">Numbered headings (1, 1.1, 1.1.1)</option></select></label><p className="text-xs text-[var(--muted)]">Only explicit Markdown, indentation or numeric structure is used. Ordinary prose is not summarized.</p><Actions disabled={!text.trim()} busy={busy} run={process} clear={clear} label="Generate outline" /></div>{progress && <div className="card p-4" aria-live="polite">{progress.msg}</div>}{output && <pre className="card overflow-auto whitespace-pre-wrap p-4 font-mono text-sm">{output}</pre>}{result && <ResultCard preview={false} blob={result.blob} filename={result.name} meta={result.meta} onReset={clear} />}</div>;
}

export function TextSentenceSplitterTool() {
  const [text, setText] = useState(""), [locale, setLocale] = useState("en"), [numbered, setNumbered] = useState(false), [output, setOutput] = useState("");
  const { progress, result, busy, run, reset, setResult } = useProcessor();
  const process = () => run(async (setP) => {
    if (!text.trim()) throw new Error("Enter text to split.");
    let sentences: string[];
    if (typeof Intl.Segmenter === "function") sentences = Array.from(new Intl.Segmenter(locale, { granularity: "sentence" }).segment(text), (part) => part.segment.trim()).filter(Boolean);
    else sentences = text.split(/(?<=[.!?])\s+(?=[\p{L}\p{N}"“‘])/u).map((part) => part.trim()).filter(Boolean);
    if (!sentences.length) throw new Error("No sentences were detected.");
    if (sentences.length > 100_000) throw new Error("Output is limited to 100,000 sentences.");
    const formatted = sentences.map((sentence, index) => numbered ? `${index + 1}. ${sentence}` : sentence).join("\n");
    setOutput(formatted); setResult({ blob: new Blob([formatted], { type: "text/plain;charset=utf-8" }), name: "split-sentences.txt", meta: `${sentences.length} sentences · ${typeof Intl.Segmenter === "function" ? `Intl.Segmenter (${locale})` : "punctuation fallback"}` }); setP(100);
  });
  const clear = () => { setText(""); setOutput(""); reset(); };
  return <div className="space-y-5"><div className="card space-y-4 p-5"><Input label="Input text" value={text} onChange={(v) => { setText(v); setOutput(""); reset(); }} placeholder="Paste paragraphs to split into sentences…" /><div className="grid gap-3 sm:grid-cols-2"><label className="block text-sm">Segmentation locale<select aria-label="Segmentation locale" className="input mt-1 w-full" value={locale} onChange={(e) => setLocale(e.target.value)}>{[["en", "English"], ["fr", "French"], ["de", "German"], ["es", "Spanish"], ["ja", "Japanese"], ["zh", "Chinese"]].map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label><label className="flex items-center gap-2 self-end pb-2 text-sm"><input aria-label="Number sentences" type="checkbox" checked={numbered} onChange={(e) => setNumbered(e.target.checked)} />Number sentences</label></div><p className="text-xs text-[var(--muted)]">Uses browser locale-aware segmentation when available; abbreviations and unusual punctuation can be ambiguous.</p><Actions disabled={!text.trim()} busy={busy} run={process} clear={clear} label="Split sentences" /></div>{progress && <div className="card p-4" aria-live="polite">{progress.msg}</div>}{output && <pre className="card max-h-96 overflow-auto whitespace-pre-wrap p-4 font-mono text-sm">{output.slice(0, 20_000)}</pre>}{result && <ResultCard blob={result.blob} filename={result.name} meta={result.meta} onReset={clear} />}</div>;
}

function words(text: string) { return text.match(/[\p{L}\p{N}]+(?:['’][\p{L}\p{N}]+)*/gu) ?? []; }
type DensityRow = [string, number, string];

export function TextKeywordDensityAnalyzerTool() {
  const [text, setText] = useState(""), [length, setLength] = useState(1), [stopWords, setStopWords] = useState("the\nand\nof\nto\na"), [caseSensitive, setCaseSensitive] = useState(false), [rows, setRows] = useState<DensityRow[]>([]);
  const { progress, result, busy, run, reset, setResult } = useProcessor();
  const process = () => run(async (setP) => {
    if (!text.trim()) throw new Error("Enter text to analyze.");
    if (text.length > MAX) throw new Error("Keyword analysis is limited to 500,000 characters.");
    const tokens = words(text).map((token) => caseSensitive ? token : token.toLocaleLowerCase());
    if (tokens.length < length) throw new Error(`Input has fewer than ${length} words.`);
    const blocked = new Set(words(stopWords).map((word) => word.toLocaleLowerCase())), counts = new Map<string, number>(), total = tokens.length - length + 1;
    for (let i = 0; i < total; i++) {
      const phrase = tokens.slice(i, i + length);
      if (!phrase.some((word) => blocked.has(word.toLocaleLowerCase()))) { const key = phrase.join(" "); counts.set(key, (counts.get(key) ?? 0) + 1); }
      if (i > 0 && i % 20_000 === 0) { setP(Math.round(80 * i / total), "Counting keyword phrases…"); await tick(); }
    }
    const report = [...counts.entries()].map(([phrase, count]) => [phrase, count, `${(100 * count / tokens.length).toFixed(4)}%`] as DensityRow).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 500);
    if (!report.length) throw new Error("No phrases remain after applying stop words.");
    setRows(report); setResult({ blob: new Blob([csv([["keywordOrPhrase", "frequency", "densityPercentOfAllWords"], ...report])], { type: "text/csv;charset=utf-8" }), name: "keyword-density.csv", meta: `${tokens.length} words · phrase length ${length} · frequency divided by all input words` }); setP(100);
  });
  const clear = () => { setText(""); setRows([]); reset(); };
  return <div className="space-y-5"><div className="card space-y-4 p-5"><Input label="Input text" value={text} onChange={(v) => { setText(v); setRows([]); reset(); }} placeholder="Paste text to analyze phrase frequency…" /><div className="grid gap-3 sm:grid-cols-2"><label className="block text-sm">Phrase length<select aria-label="Phrase length" className="input mt-1 w-full" value={length} onChange={(e) => setLength(Number(e.target.value))}>{[1, 2, 3, 4, 5].map((value) => <option key={value}>{value}</option>)}</select></label><label className="flex items-center gap-2 self-end pb-2 text-sm"><input aria-label="Case sensitive" type="checkbox" checked={caseSensitive} onChange={(e) => setCaseSensitive(e.target.checked)} />Case-sensitive counts</label></div><Input label="Stop words (one per line)" value={stopWords} onChange={setStopWords} maxLength={10_000} rows={4} placeholder="Words to exclude" /><p className="text-xs text-[var(--muted)]">Unicode word tokens are counted. Density is frequency divided by all input words; up to 500 phrases are exported.</p><Actions disabled={!text.trim()} busy={busy} run={process} clear={clear} label="Analyze keyword density" /></div>{progress && <div className="card p-4" aria-live="polite">{progress.msg}</div>}{rows.length > 0 && <div className="card overflow-x-auto p-4"><SectionLabel>Keyword density preview</SectionLabel><table className="mt-2 w-full text-left text-sm"><thead><tr>{["Phrase", "Count", "Density"].map((h) => <th className="p-2" key={h}>{h}</th>)}</tr></thead><tbody>{rows.slice(0, 30).map(([phrase, count, density]) => <tr key={phrase}><td className="break-all p-2">{phrase}</td><td className="p-2">{count}</td><td className="p-2">{density}</td></tr>)}</tbody></table></div>}{result && <ResultCard blob={result.blob} filename={result.name} meta={result.meta} onReset={clear} />}</div>;
}
