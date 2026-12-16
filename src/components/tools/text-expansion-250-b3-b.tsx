"use client";

import { useRef, useState } from "react";
import { ResultCard } from "@/components/result-card";
import { toast } from "@/lib/toast";
import { runRegexWorkerRequest } from "@/lib/use-regex-worker";
import { SectionLabel, useProcessor } from "./shared";

const MAX_TEXT = 500_000;
const MAX_REPLACE_INPUT = 200_000;
function csv(rows: unknown[][]) { return rows.map((row) => row.map((v) => `"${String(v ?? "").replaceAll('"', '""')}"`).join(",")).join("\r\n"); }
async function copy(value: string) { try { await navigator.clipboard.writeText(value); toast("Copied output to the clipboard."); } catch { toast("Clipboard access is unavailable in this browser."); } }
function TextArea({ label, value, onChange, maxLength = MAX_TEXT, placeholder, rows = 8 }: { label: string; value: string; onChange: (value: string) => void; maxLength?: number; placeholder: string; rows?: number }) {
  return <label className="block text-sm"><SectionLabel>{label}</SectionLabel><textarea aria-label={label} maxLength={maxLength} rows={rows} className="input mt-1 min-h-36 w-full resize-y font-mono text-sm" value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} spellCheck={false} /></label>;
}
function Actions({ disabled, busy, process, clear, label }: { disabled: boolean; busy: boolean; process: () => void; clear: () => void; label: string }) {
  return <div className="flex flex-wrap gap-2"><button className="btn btn-primary px-5 py-2.5 text-sm" disabled={disabled || busy} onClick={process}>{label}</button><button className="btn btn-ghost px-4 py-2.5 text-sm" disabled={disabled && !busy} onClick={clear}>Clear</button></div>;
}

type PlaceholderKind = "double" | "dollar" | "single" | "custom";
function escapePattern(value: string) { return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"); }

export function TextPlaceholderExtractorTool() {
  const [text, setText] = useState(""), [formats, setFormats] = useState<Set<PlaceholderKind>>(new Set(["double", "dollar", "single"])), [prefix, setPrefix] = useState("[["), [suffix, setSuffix] = useState("]]"), [rows, setRows] = useState<Array<[string, number]>>([]);
  const { progress, result, busy, run, reset, setResult } = useProcessor();
  const process = () => run(async (setP) => {
    if (!text) throw new Error("Enter text to scan.");
    if (!formats.size) throw new Error("Enable at least one placeholder format.");
    if (formats.has("custom") && (!prefix || !suffix || prefix.length > 10 || suffix.length > 10)) throw new Error("Custom delimiters must each contain 1 to 10 characters.");
    const found = new Map<string, number>(), spans = new Set<string>(), patterns: RegExp[] = [];
    if (formats.has("double")) patterns.push(/\{\{\s*([^{}\r\n]{1,100}?)\s*\}\}/g);
    if (formats.has("dollar")) patterns.push(/\$\{\s*([^{}\r\n]{1,100}?)\s*\}/g);
    if (formats.has("single")) patterns.push(/(?<![{$])\{([A-Za-z_][\w.-]{0,99})\}(?!\})/g);
    if (formats.has("custom")) patterns.push(new RegExp(`${escapePattern(prefix)}\\s*([^\\r\\n]{1,100}?)\\s*${escapePattern(suffix)}`, "g"));
    for (const pattern of patterns) { let match: RegExpExecArray | null; while ((match = pattern.exec(text))) { const span = `${match.index}:${match[0].length}`; if (!spans.has(span)) { spans.add(span); const key = match[1].trim(); if (key) found.set(key, (found.get(key) ?? 0) + 1); } if (!match[0].length) pattern.lastIndex++; } }
    if (!found.size) throw new Error("No placeholders matched the enabled formats.");
    const report = [...found.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
    setRows(report); setResult({ blob: new Blob([csv([["placeholder", "occurrences"], ...report])], { type: "text/csv;charset=utf-8" }), name: "text-placeholders.csv", meta: `${report.length} unique placeholders · ${spans.size} total occurrences` }); setP(100);
  });
  const toggle = (kind: PlaceholderKind) => setFormats((current) => { const next = new Set(current); if (next.has(kind)) next.delete(kind); else next.add(kind); return next; });
  const clear = () => { setText(""); setRows([]); reset(); };
  return <div className="space-y-5"><div className="card space-y-4 p-5"><TextArea label="Input text" value={text} onChange={(v) => { setText(v); setRows([]); reset(); }} placeholder={'Hello {{name}}, ${accountId}, {field}, [[custom]]'} /><fieldset className="card flex flex-wrap gap-4 p-4"><legend className="px-1 text-sm font-semibold">Placeholder formats</legend>{([["double", "{{name}}"], ["dollar", "${variable}"], ["single", "{field}"], ["custom", "Custom delimiters"]] as Array<[PlaceholderKind, string]>).map(([kind, label]) => <label key={kind} className="flex items-center gap-2 text-sm"><input type="checkbox" checked={formats.has(kind)} onChange={() => toggle(kind)} />{label}</label>)}</fieldset>{formats.has("custom") && <div className="grid gap-3 sm:grid-cols-2"><label className="block text-sm">Custom prefix<input aria-label="Custom prefix" className="input mt-1 w-full" maxLength={10} value={prefix} onChange={(e) => setPrefix(e.target.value)} /></label><label className="block text-sm">Custom suffix<input aria-label="Custom suffix" className="input mt-1 w-full" maxLength={10} value={suffix} onChange={(e) => setSuffix(e.target.value)} /></label></div>}<p className="text-xs text-[var(--muted)]">Placeholder values are collected as literal text and never evaluated.</p><Actions disabled={!text} busy={busy} process={process} clear={clear} label="Extract placeholders" /></div>{progress && <div className="card p-4" aria-live="polite">{progress.msg}</div>}{rows.length > 0 && <div className="card overflow-x-auto p-4"><SectionLabel>Unique placeholders and counts</SectionLabel><table className="mt-2 w-full text-left text-sm"><thead><tr><th className="p-2">Placeholder</th><th className="p-2">Occurrences</th></tr></thead><tbody>{rows.slice(0, 100).map(([name, count]) => <tr key={name}><td className="break-all p-2 font-mono">{name}</td><td className="p-2">{count}</td></tr>)}</tbody></table></div>}{result && <ResultCard blob={result.blob} filename={result.name} meta={result.meta} onReset={clear} />}</div>;
}

function splitRow(line: string) {
  const cells: string[] = []; let current = "", code = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === "\\" && line[i + 1] === "|") { current += "|"; i++; continue; }
    if (ch === "`") { code = !code; current += ch; continue; }
    if (ch === "|" && !code) { cells.push(current.trim()); current = ""; } else current += ch;
  }
  cells.push(current.trim());
  if (line.trimStart().startsWith("|") && cells[0] === "") cells.shift();
  if (line.trimEnd().endsWith("|") && cells.at(-1) === "") cells.pop();
  return cells;
}
type Align = "left" | "center" | "right";
function parsedAlignment(cell: string): Align | null { if (!/^:?-{3,}:?$/.test(cell.trim())) return null; return cell.startsWith(":") && cell.endsWith(":") ? "center" : cell.endsWith(":") ? "right" : "left"; }
function aligned(value: string, width: number, mode: Align) {
  const missing = Math.max(0, width - Array.from(value).length);
  if (mode === "right") return " ".repeat(missing) + value;
  if (mode === "center") { const left = Math.floor(missing / 2); return " ".repeat(left) + value + " ".repeat(missing - left); }
  return value + " ".repeat(missing);
}

export function TextMarkdownTableFormatterTool() {
  const [text, setText] = useState(""), [alignMode, setAlignMode] = useState("preserve"), [output, setOutput] = useState("");
  const { progress, result, busy, run, reset, setResult } = useProcessor();
  const process = () => run(async (setP) => {
    if (!text.trim()) throw new Error("Paste a Markdown table to format.");
    if (text.length > 200_000) throw new Error("Table input is limited to 200,000 characters.");
    const lines = text.split(/\r?\n/).filter((line) => line.includes("|")); if (!lines.length) throw new Error("No pipe-separated rows found.");
    let data = lines.map(splitRow), alignments: Align[] = [];
    if (data.length > 1 && data[1].length && data[1].every((cell) => parsedAlignment(cell))) alignments = data.splice(1, 1)[0].map((cell) => parsedAlignment(cell)!);
    const columns = Math.max(...data.map((row) => row.length)); if (columns > 50) throw new Error("Tables are limited to 50 columns.");
    data = data.map((row) => Array.from({ length: columns }, (_, i) => row[i] ?? ""));
    alignments = alignMode === "preserve" ? Array.from({ length: columns }, (_, i) => alignments[i] ?? "left") : Array.from({ length: columns }, () => alignMode as Align);
    const widths = Array.from({ length: columns }, (_, col) => Math.max(3, ...data.map((row) => Array.from(row[col]).length)));
    const formatted = data.map((row) => `| ${row.map((cell, i) => aligned(cell.replaceAll("|", "\\|"), widths[i], alignments[i])).join(" | ")} |`);
    const separator = `| ${widths.map((width, i) => alignments[i] === "center" ? `:${"-".repeat(Math.max(1, width - 2))}:` : alignments[i] === "right" ? `${"-".repeat(Math.max(2, width - 1))}:` : `:${"-".repeat(Math.max(2, width - 1))}`).join(" | ")} |`;
    formatted.splice(1, 0, separator); const body = formatted.join("\n"); setOutput(body); setResult({ blob: new Blob([body], { type: "text/markdown;charset=utf-8" }), name: "formatted-table.md", meta: `${data.length} rows · ${columns} columns · escaped and code-span pipes preserved` }); setP(100);
  });
  const clear = () => { setText(""); setOutput(""); reset(); };
  return <div className="space-y-5"><div className="card space-y-4 p-5"><TextArea label="Markdown table" value={text} onChange={(v) => { setText(v); setOutput(""); reset(); }} placeholder={'| Name | Notes |\n| --- | --- |\n| Ada | uses \\| in a cell |'} /><label className="block text-sm">Column alignment<select aria-label="Column alignment" className="input mt-1 w-full" value={alignMode} onChange={(e) => setAlignMode(e.target.value)}><option value="preserve">Preserve separator alignment</option><option value="left">Left</option><option value="center">Center</option><option value="right">Right</option></select></label><p className="text-xs text-[var(--muted)]">Formats one pipe-separated Markdown table. Backslash-escaped pipes and pipes inside single-backtick spans remain cell text.</p><Actions disabled={!text.trim()} busy={busy} process={process} clear={clear} label="Format Markdown table" /></div>{progress && <div className="card p-4" aria-live="polite">{progress.msg}</div>}{output && <div className="card space-y-2 p-4"><div className="flex justify-between"><SectionLabel>Formatted table</SectionLabel><button className="btn btn-soft px-3 py-1 text-xs" onClick={() => void copy(output)}>Copy</button></div><pre className="overflow-auto whitespace-pre font-mono text-xs">{output}</pre></div>}{result && <ResultCard preview={false} blob={result.blob} filename={result.name} meta={result.meta} onReset={clear} />}</div>;
}

type CompareRow = { item: string; kind: string; a: number; b: number };
function listCounts(text: string, caseSensitive: boolean, cleanSpaces: boolean) {
  const result = new Map<string, { item: string; count: number }>();
  for (const line of text.split(/\r?\n/)) { const item = cleanSpaces ? line.trim().replace(/\s+/gu, " ") : line.trim(); if (!item) continue; const key = caseSensitive ? item : item.toLocaleLowerCase(), entry = result.get(key); result.set(key, { item: entry?.item ?? item, count: (entry?.count ?? 0) + 1 }); }
  return result;
}

export function TextListComparatorTool() {
  const [left, setLeft] = useState(""), [right, setRight] = useState(""), [caseSensitive, setCaseSensitive] = useState(false), [cleanSpaces, setCleanSpaces] = useState(true), [rows, setRows] = useState<CompareRow[]>([]);
  const { progress, result, busy, run, reset, setResult } = useProcessor();
  const process = () => run(async (setP) => {
    if (!left.trim() || !right.trim()) throw new Error("Enter both lists to compare.");
    if (left.length + right.length > MAX_TEXT) throw new Error("Combined list input is limited to 500,000 characters.");
    const a = listCounts(left, caseSensitive, cleanSpaces), b = listCounts(right, caseSensitive, cleanSpaces), keys = new Set([...a.keys(), ...b.keys()]);
    const report = [...keys].map((key) => { const itemA = a.get(key), itemB = b.get(key); return { item: itemA?.item ?? itemB!.item, kind: itemA && itemB ? "common" : itemA ? "unique to list A" : "unique to list B", a: itemA?.count ?? 0, b: itemB?.count ?? 0 }; }).sort((x, y) => x.kind.localeCompare(y.kind) || x.item.localeCompare(y.item));
    setRows(report); setResult({ blob: new Blob([csv([["item", "classification", "countA", "countB"], ...report.map((row) => [row.item, row.kind, row.a, row.b])])], { type: "text/csv;charset=utf-8" }), name: "list-comparison.csv", meta: `${report.filter((row) => row.kind === "common").length} common values · ${report.filter((row) => row.a > 1 || row.b > 1).length} duplicated values` }); setP(100);
  });
  const clear = () => { setLeft(""); setRight(""); setRows([]); reset(); };
  return <div className="space-y-5"><div className="card space-y-4 p-5"><div className="grid gap-4 md:grid-cols-2"><TextArea label="List A" value={left} onChange={(v) => { setLeft(v); setRows([]); reset(); }} placeholder="One item per line" /><TextArea label="List B" value={right} onChange={(v) => { setRight(v); setRows([]); reset(); }} placeholder="One item per line" /></div><div className="flex flex-wrap gap-5"><label className="flex items-center gap-2 text-sm"><input type="checkbox" aria-label="Case sensitive comparison" checked={caseSensitive} onChange={(e) => setCaseSensitive(e.target.checked)} />Case-sensitive</label><label className="flex items-center gap-2 text-sm"><input type="checkbox" aria-label="Normalize whitespace" checked={cleanSpaces} onChange={(e) => setCleanSpaces(e.target.checked)} />Trim and collapse whitespace</label></div><p className="text-xs text-[var(--muted)]">Blank rows are ignored. Counts show duplicates within each list.</p><Actions disabled={!left.trim() || !right.trim()} busy={busy} process={process} clear={clear} label="Compare lists" /></div>{progress && <div className="card p-4" aria-live="polite">{progress.msg}</div>}{rows.length > 0 && <div className="card overflow-x-auto p-4"><SectionLabel>Common and unique entries</SectionLabel><table className="mt-2 w-full text-left text-sm"><thead><tr>{["Item", "Classification", "A count", "B count"].map((h) => <th className="p-2" key={h}>{h}</th>)}</tr></thead><tbody>{rows.slice(0, 100).map((row, i) => <tr key={`${row.item}-${i}`}><td className="break-all p-2">{row.item}</td><td className="p-2">{row.kind}{row.a > 1 || row.b > 1 ? " · duplicate" : ""}</td><td className="p-2">{row.a}</td><td className="p-2">{row.b}</td></tr>)}</tbody></table></div>}{result && <ResultCard blob={result.blob} filename={result.name} meta={result.meta} onReset={clear} />}</div>;
}

type Rule = { id: number; pattern: string; replacement: string; literal: boolean; wholeWord: boolean; ignoreCase: boolean; all: boolean };
let nextRuleId = 0;

export function TextFindReplaceBatchTool() {
  const [text, setText] = useState(""), [rules, setRules] = useState<Rule[]>([{ id: ++nextRuleId, pattern: "old", replacement: "new", literal: true, wholeWord: false, ignoreCase: false, all: true }]), [output, setOutput] = useState(""), [counts, setCounts] = useState<number[]>([]);
  const abortRef = useRef<AbortController | null>(null);
  const { progress, result, busy, run, reset, setResult } = useProcessor();
  const update = (id: number, patch: Partial<Rule>) => { setRules((old) => old.map((rule) => rule.id === id ? { ...rule, ...patch } : rule)); setOutput(""); setCounts([]); reset(); };
  const process = () => run(async (setP) => {
    if (!text) throw new Error("Enter input text.");
    if (text.length > MAX_REPLACE_INPUT || rules.length < 1 || rules.length > 20) throw new Error("Input is limited to 200,000 characters and 1–20 rules.");
    if (rules.some((rule) => !rule.pattern)) throw new Error("Every rule needs a pattern.");
    const controller = new AbortController(); abortRef.current = controller;
    try {
      setP(10, "Applying ordered rules in a bounded worker…");
      const response = await runRegexWorkerRequest({ kind: "batch-replace", text, rules: rules.map(({ pattern, replacement, literal, wholeWord, ignoreCase, all }) => ({ pattern, replacement, literal, wholeWord, ignoreCase, all })) }, controller.signal);
      if (!response.ok) throw new Error(response.error ?? "Replacement failed.");
      if (typeof response.output !== "string") throw new Error("The worker returned no output.");
      const ruleCounts = response.ruleCounts ?? []; setOutput(response.output); setCounts(ruleCounts); setResult({ blob: new Blob([response.output], { type: "text/plain;charset=utf-8" }), name: "batch-replaced.txt", meta: `${rules.length} ordered rules · ${ruleCounts.reduce((sum, count) => sum + count, 0)} matches · bounded regex worker` }); setP(100);
    } finally { if (abortRef.current === controller) abortRef.current = null; }
  });
  const clear = () => { abortRef.current?.abort(); setText(""); setOutput(""); setCounts([]); reset(); };
  const add = () => { if (rules.length < 20) setRules((old) => [...old, { id: ++nextRuleId, pattern: "", replacement: "", literal: true, wholeWord: false, ignoreCase: false, all: true }]); };
  return <div className="space-y-5"><div className="card space-y-4 p-5"><TextArea label="Input text" value={text} maxLength={MAX_REPLACE_INPUT} onChange={(v) => { setText(v); setOutput(""); setCounts([]); reset(); }} placeholder="Paste source text…" /><div className="space-y-3"><div className="flex items-center justify-between"><SectionLabel>Ordered rules · {rules.length}/20</SectionLabel><button className="btn btn-soft px-3 py-1.5 text-xs" disabled={rules.length >= 20} onClick={add}>Add rule</button></div>{rules.map((rule, index) => <div className="card space-y-3 p-4" key={rule.id}><div className="flex items-center justify-between"><p className="text-sm font-semibold">Rule {index + 1}</p><button className="btn btn-ghost px-2 py-1 text-xs" disabled={rules.length === 1} onClick={() => { setRules((old) => old.filter((item) => item.id !== rule.id)); setOutput(""); setCounts([]); reset(); }}>Remove</button></div><div className="grid gap-3 md:grid-cols-2"><label className="block text-sm">Find<input aria-label={`Rule ${index + 1} pattern`} className="input mt-1 w-full font-mono" maxLength={2048} value={rule.pattern} onChange={(e) => update(rule.id, { pattern: e.target.value })} /></label><label className="block text-sm">Replace with<input aria-label={`Rule ${index + 1} replacement`} className="input mt-1 w-full font-mono" maxLength={200_000} value={rule.replacement} onChange={(e) => update(rule.id, { replacement: e.target.value })} /></label></div><div className="flex flex-wrap gap-x-5 gap-y-2">{([["literal", "Literal"], ["wholeWord", "Whole word"], ["ignoreCase", "Ignore case"], ["all", "Replace all"]] as Array<[keyof Omit<Rule, "id" | "pattern" | "replacement">, string]>).map(([key, label]) => <label className="flex items-center gap-2 text-xs" key={key}><input type="checkbox" aria-label={`Rule ${index + 1} ${label}`} checked={rule[key]} disabled={key === "wholeWord" && !rule.literal} onChange={(e) => update(rule.id, { [key]: e.target.checked })} />{label}</label>)}</div>{counts[index] !== undefined && <p className="text-xs text-[var(--muted)]">{counts[index]} matches</p>}</div>)}</div><p className="text-xs text-[var(--muted)]">Regex rules run in an isolated local worker. Input, output, pattern length and execution time are bounded; timeout terminates the worker.</p><div className="flex flex-wrap gap-2"><button className="btn btn-primary px-5 py-2.5 text-sm" disabled={!text || busy} onClick={process}>Apply ordered replacements</button><button className="btn btn-ghost px-4 py-2.5 text-sm" disabled={!busy} onClick={() => abortRef.current?.abort()}>Cancel processing</button><button className="btn btn-ghost px-4 py-2.5 text-sm" disabled={!text && !result} onClick={clear}>Clear</button></div></div>{progress && <div className="card p-4" aria-live="polite">{progress.msg}</div>}{output && <div className="card space-y-2 p-4"><div className="flex justify-between"><SectionLabel>Replacement preview</SectionLabel><button className="btn btn-soft px-3 py-1 text-xs" onClick={() => void copy(output)}>Copy</button></div><pre className="max-h-96 overflow-auto whitespace-pre-wrap break-words font-mono text-xs">{output.slice(0, 20_000)}</pre></div>}{result && <ResultCard blob={result.blob} filename={result.name} meta={result.meta} onReset={clear} />}</div>;
}
