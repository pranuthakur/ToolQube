"use client";

import { useState } from "react";
import { ResultCard } from "@/components/result-card";
import { toast } from "@/lib/toast";
import { SectionLabel, useProcessor } from "./shared";

const MAX_ANALYSIS = 500_000;
const tick = () => new Promise<void>((resolve) => setTimeout(resolve, 0));
function csvCell(value: string | number) { return `"${String(value).replaceAll('"', '""')}"`; }
function csv(headers: string[], rows: Array<Array<string | number>>) { return [headers.map(csvCell).join(","), ...rows.map((r) => r.map(csvCell).join(","))].join("\r\n"); }
async function copyText(value: string) {
  try { await navigator.clipboard.writeText(value); toast("Copied results to the clipboard."); }
  catch { toast("Clipboard access is unavailable in this browser."); }
}
function WorkArea({ label = "Input text", value, onChange, maxLength = MAX_ANALYSIS, placeholder }: { label?: string; value: string; onChange: (v: string) => void; maxLength?: number; placeholder: string }) {
  return <div><SectionLabel>{label}</SectionLabel><textarea aria-label={label} maxLength={maxLength} className="input min-h-[200px] w-full resize-y font-mono text-sm leading-relaxed" value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} spellCheck={false} /></div>;
}
function WorkActions({ onProcess, onClear, disabled, label }: { onProcess: () => void; onClear: () => void; disabled: boolean; label: string }) {
  return <div className="flex flex-wrap gap-2"><button className="btn btn-primary px-5 py-2.5 text-sm" onClick={onProcess} disabled={disabled}>{label}</button><button className="btn btn-ghost px-4 py-2.5 text-sm" onClick={onClear} disabled={disabled}>Clear</button></div>;
}
function Feedback({ progress }: { progress: { pct: number; msg: string } | null }) {
  return progress ? <div className="card p-4" aria-live="polite"><p className="text-sm">{progress.msg}</p><progress className="mt-2 w-full" max={100} value={progress.pct} /></div> : null;
}
function CodeTable({ headers, rows, preview = 30 }: { headers: string[]; rows: Array<Array<string | number>>; preview?: number }) {
  return <div className="overflow-x-auto"><table className="w-full text-left text-xs"><thead><tr>{headers.map((h) => <th className="border-b border-[var(--line)] p-2" key={h}>{h}</th>)}</tr></thead><tbody>{rows.slice(0, preview).map((row, i) => <tr key={i}>{row.map((v, j) => <td className="max-w-[55vw] break-all border-b border-[var(--line)] p-2" key={j}>{String(v)}</td>)}</tr>)}</tbody></table>{rows.length > preview && <p className="mt-2 text-xs text-[var(--muted)]">Previewing {preview} of {rows.length}; download the full report.</p>}</div>;
}

function syllableCount(word: string) {
  const w = word.toLowerCase().replace(/[^a-z]/g, "");
  if (!w) return 0;
  if (w.length <= 3) return 1;
  const groups = w.match(/[aeiouy]+/g)?.length ?? 1;
  const silentE = w.endsWith("e") && !w.endsWith("le") && groups > 1;
  return Math.max(1, groups - (silentE ? 1 : 0));
}

export function TextReadabilityAnalyzerTool() {
  const [text, setText] = useState(""), [report, setReport] = useState<Array<[string, string | number]>>([]);
  const { progress, result, setResult, busy, run, reset } = useProcessor();
  const process = () => run(async (setP) => {
    if (!text.trim()) throw new Error("Enter English text to analyze.");
    if (text.length > MAX_ANALYSIS) throw new Error("Analysis is limited to 500,000 UTF-16 code units.");
    const words = text.match(/[A-Za-z]+(?:['’][A-Za-z]+)*/g) ?? [];
    const sentences = text.match(/[.!?]+(?=\s|$)/g)?.length ?? (words.length ? 1 : 0);
    const syllables = words.reduce((sum, word) => sum + syllableCount(word), 0);
    const complex = words.filter((word) => syllableCount(word) >= 3).length;
    if (!words.length) throw new Error("No English alphabetic words were found. These metrics are intended for English text.");
    const sentenceCount = Math.max(1, sentences), wordsPerSentence = words.length / sentenceCount, syllablesPerWord = syllables / words.length;
    const values: Array<[string, string | number]> = [
      ["English words", words.length], ["Sentences", sentences], ["Estimated syllables", syllables],
      ["Flesch reading ease", (206.835 - 1.015 * wordsPerSentence - 84.6 * syllablesPerWord).toFixed(2)],
      ["Flesch-Kincaid grade estimate", (0.39 * wordsPerSentence + 11.8 * syllablesPerWord - 15.59).toFixed(2)],
      ["Gunning Fog estimate", (0.4 * (wordsPerSentence + 100 * complex / words.length)).toFixed(2)],
    ];
    setReport(values); const output = csv(["metric", "value"], values); setResult({ blob: new Blob([output], { type: "text/csv;charset=utf-8" }), name: "text-readability.csv", meta: "English-only heuristic estimates; sentence and syllable counts can be imperfect" }); setP(100);
  });
  const clear = () => { setText(""); setReport([]); reset(); };
  const resultCsv = csv(["metric", "value"], report);
  return <div className="space-y-5"><div className="card space-y-4 p-5"><WorkArea value={text} onChange={(v) => { setText(v); setReport([]); reset(); }} placeholder="Paste English prose to estimate readability…" /><p className="text-xs text-[var(--muted)]">Flesch, Flesch-Kincaid and Gunning Fog values use English sentence and syllable heuristics. Results are estimates and do not reliably apply to other languages, poetry or abbreviations.</p><WorkActions onProcess={process} onClear={clear} disabled={!text.trim() || busy} label="Analyze readability" /></div><Feedback progress={progress} />{report.length > 0 && <div className="card space-y-3 p-4" aria-live="polite"><div className="flex items-center justify-between gap-3"><SectionLabel>Readability metrics</SectionLabel><button className="btn btn-soft px-3 py-1.5 text-xs" onClick={() => copyText(resultCsv)}>Copy results</button></div><CodeTable headers={["Metric", "Estimate"]} rows={report} /><p className="text-xs text-[var(--muted)]">Syllable counts are approximate; review the prose in context.</p></div>}{result && <ResultCard preview={false} blob={result.blob} filename={result.name} meta={result.meta} onReset={clear} />}</div>;
}

function codePointString(point: number) { return `U+${point.toString(16).toUpperCase().padStart(point <= 0xffff ? 4 : 5, "0")}`; }
function unicodeCategory(char: string) {
  if (/\p{L}/u.test(char)) return "Letter";
  if (/\p{M}/u.test(char)) return "Mark";
  if (/\p{N}/u.test(char)) return "Number";
  if (/\p{Z}/u.test(char)) return "Separator";
  if (/\p{P}/u.test(char)) return "Punctuation";
  if (/\p{S}/u.test(char)) return "Symbol";
  if (/\p{Cc}/u.test(char)) return "Control";
  if (/\p{Cf}/u.test(char)) return "Format";
  return "Other";
}
function visibleChar(char: string) { return char === " " ? "␠" : char === "\n" ? "␊" : char === "\r" ? "␍" : char === "\t" ? "␉" : char === "\u0000" ? "␀" : /\p{Cf}/u.test(char) ? "(format character)" : char; }

export function TextUnicodeInspectorTool() {
  const [text, setText] = useState(""), [rows, setRows] = useState<Array<Array<string | number>>>([]);
  const { progress, result, setResult, busy, run, reset } = useProcessor();
  const process = () => run(async (setP) => {
    if (!text) throw new Error("Enter text to inspect.");
    const output: Array<Array<string | number>> = []; let offset = 0;
    for (const char of text) {
      const point = char.codePointAt(0)!;
      output.push([offset, codePointString(point), visibleChar(char), char.length, unicodeCategory(char)]);
      offset += char.length;
      if (output.length % 1000 === 0) { setP(10 + 80 * offset / text.length, "Inspecting Unicode code points…"); await tick(); }
    }
    const report = output.slice(0, 5000), body = csv(["utf16Offset", "codePoint", "character", "utf16Length", "generalCategory"], report);
    setRows(report); setResult({ blob: new Blob([body], { type: "text/csv;charset=utf-8" }), name: "text-unicode-inspection.csv", meta: `${output.length} Unicode code points · CSV contains UTF-16 offsets · official Unicode character names are not resolved` }); setP(100);
  });
  const clear = () => { setText(""); setRows([]); reset(); };
  return <div className="space-y-5"><div className="card space-y-4 p-5"><WorkArea value={text} onChange={(v) => { setText(v); setRows([]); reset(); }} maxLength={5000} placeholder="Type or paste up to 5,000 Unicode code points…" /><p className="text-xs text-[var(--muted)]">Reports code points, visible UTF-16 offsets, code-unit lengths and broad Unicode general categories. Unicode names are not looked up.</p><WorkActions onProcess={process} onClear={clear} disabled={!text || busy} label="Inspect Unicode" /></div><Feedback progress={progress} />{rows.length > 0 && <div className="card space-y-3 p-4" aria-live="polite"><div className="flex items-center justify-between gap-3"><SectionLabel>Code point details</SectionLabel><button className="btn btn-soft px-3 py-1.5 text-xs" onClick={() => copyText(csv(["utf16Offset", "codePoint", "character", "utf16Length", "generalCategory"], rows))}>Copy results</button></div><CodeTable headers={["UTF-16 offset", "Code point", "Character", "Units", "Category"]} rows={rows} preview={100} /></div>}{result && <ResultCard blob={result.blob} filename={result.name} meta={result.meta} onReset={clear} />}</div>;
}

const invisibleNames: Record<number, string> = {
  0x00ad: "soft hyphen", 0x034f: "combining grapheme joiner", 0x061c: "Arabic letter mark", 0x115f: "Hangul choseong filler", 0x1160: "Hangul jungseong filler", 0x17b4: "Khmer vowel inherent AQ", 0x17b5: "Khmer vowel inherent AA", 0x180e: "Mongolian vowel separator", 0x200b: "zero-width space", 0x200c: "zero-width non-joiner", 0x200d: "zero-width joiner", 0x200e: "left-to-right mark", 0x200f: "right-to-left mark", 0x202a: "left-to-right embedding", 0x202b: "right-to-left embedding", 0x202c: "pop directional formatting", 0x202d: "left-to-right override", 0x202e: "right-to-left override", 0x2060: "word joiner", 0x2066: "left-to-right isolate", 0x2067: "right-to-left isolate", 0x2068: "first strong isolate", 0x2069: "pop directional isolate", 0xfeff: "zero-width no-break space / BOM", 0x00a0: "no-break space", 0x202f: "narrow no-break space", 0x3000: "ideographic space",
};
function invisibleLabel(point: number, char: string) {
  if (invisibleNames[point]) return invisibleNames[point];
  if (point >= 0xfe00 && point <= 0xfe0f || point >= 0xe0100 && point <= 0xe01ef) return "variation selector";
  if (point === 0x09) return "tab"; if (point === 0x0a) return "line feed"; if (point === 0x0d) return "carriage return";
  if (/\p{Cc}/u.test(char)) return "control character";
  if (/\p{Cf}/u.test(char)) return "format character";
  return "non-standard space";
}
function isInvisible(point: number, char: string) {
  if ([0x20, 0x09, 0x0a, 0x0d].includes(point)) return false;
  return /\p{Cf}|\p{Cc}|\p{Zs}/u.test(char) || point >= 0xfe00 && point <= 0xfe0f || point >= 0xe0100 && point <= 0xe01ef || point === 0x034f || point === 0x17b4 || point === 0x17b5;
}

export function TextInvisibleDetectorTool() {
  const [text, setText] = useState(""), [rows, setRows] = useState<Array<Array<string | number>>>([]);
  const { progress, result, setResult, busy, run, reset } = useProcessor();
  const process = () => run(async (setP) => {
    if (!text) throw new Error("Enter text to scan.");
    const found = new Map<string, { point: number; label: string; count: number; first: number }>(); let offset = 0, scanned = 0;
    for (const char of text) {
      const point = char.codePointAt(0)!;
      if (isInvisible(point, char)) { const key = codePointString(point), previous = found.get(key); if (previous) previous.count++; else found.set(key, { point, label: invisibleLabel(point, char), count: 1, first: offset }); }
      offset += char.length; scanned++;
      if (scanned % 10_000 === 0) { setP(10 + 80 * offset / text.length, "Scanning invisible characters…"); await tick(); }
    }
    const report = [...found.entries()].sort((a, b) => a[1].first - b[1].first).map(([code, info]) => [code, info.label, info.count, info.first] as Array<string | number>);
    const body = csv(["codePoint", "description", "occurrences", "firstUtf16Offset"], report);
    setRows(report); setResult({ blob: new Blob([body], { type: "text/csv;charset=utf-8" }), name: "text-invisible-characters.csv", meta: `${found.size} distinct invisible/control/spacing characters · ${report.reduce((sum, row) => sum + Number(row[2]), 0)} total occurrences` }); setP(100);
  });
  const clear = () => { setText(""); setRows([]); reset(); };
  return <div className="space-y-5"><div className="card space-y-4 p-5"><WorkArea value={text} onChange={(v) => { setText(v); setRows([]); reset(); }} placeholder="Paste text to check for zero-width, bidi and non-breaking characters…" /><p className="text-xs text-[var(--muted)]">Detects format and control code points, non-standard spaces, combining grapheme joiners and variation selectors. Ordinary spaces, tabs and line breaks are not reported.</p><WorkActions onProcess={process} onClear={clear} disabled={!text || busy} label="Find invisible characters" /></div><Feedback progress={progress} />{rows.length > 0 && <div className="card space-y-3 p-4" aria-live="polite"><div className="flex items-center justify-between gap-3"><SectionLabel>Detected characters · {rows.reduce((n, r) => n + Number(r[2]), 0)} total occurrences</SectionLabel><button className="btn btn-soft px-3 py-1.5 text-xs" onClick={() => copyText(csv(["codePoint", "description", "occurrences", "firstUtf16Offset"], rows))}>Copy results</button></div><CodeTable headers={["Code point", "Description", "Count", "First offset"]} rows={rows} /></div>}{result && <ResultCard blob={result.blob} filename={result.name} meta={result.meta} onReset={clear} />}</div>;
}

export function TextUnicodeNormalizerTool() {
  const [text, setText] = useState(""), [form, setForm] = useState<"NFC" | "NFD" | "NFKC" | "NFKD">("NFC"), [output, setOutput] = useState("");
  const { progress, result, setResult, busy, run, reset } = useProcessor();
  const process = () => run(async (setP) => {
    if (!text) throw new Error("Enter text to normalize.");
    const normalized = text.normalize(form); setOutput(normalized);
    const changed = normalized === text ? "input is already normalized" : `${[...text].length} → ${[...normalized].length} code points`;
    setResult({ blob: new Blob([normalized], { type: "text/plain;charset=utf-8" }), name: `text-normalized-${form.toLowerCase()}.txt`, meta: `${form} · ${changed}` }); setP(100);
  });
  const clear = () => { setText(""); setOutput(""); reset(); };
  return <div className="space-y-5"><div className="card space-y-4 p-5"><WorkArea value={text} onChange={(v) => { setText(v); setOutput(""); reset(); }} placeholder="Paste text to normalize its Unicode representation…" /><label className="block max-w-sm text-sm">Normalization form<select aria-label="Normalization form" className="input mt-1 w-full" value={form} onChange={(e) => setForm(e.target.value as typeof form)}><option>NFC</option><option>NFD</option><option>NFKC</option><option>NFKD</option></select></label><p className="text-xs text-[var(--muted)]">NFKC and NFKD apply compatibility mappings and may change distinctions such as presentation forms. The original input remains available until you reset.</p><WorkActions onProcess={process} onClear={clear} disabled={!text || busy} label="Normalize Unicode" /></div><Feedback progress={progress} />{output !== "" && <div className="card space-y-3 p-4" aria-live="polite"><div className="flex items-center justify-between gap-3"><SectionLabel>Normalized output</SectionLabel><button className="btn btn-soft px-3 py-1.5 text-xs" onClick={() => copyText(output)}>Copy output</button></div><textarea aria-label="Normalized output" className="input min-h-[160px] w-full font-mono text-sm" readOnly value={output} /></div>}{result && <ResultCard preview={false} blob={result.blob} filename={result.name} meta={result.meta} onReset={clear} />}</div>;
}

function parseDelimited(text: string, delimiter: string) {
  const rows: string[][] = []; let row: string[] = [], field = "", quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') { field += '"'; i++; }
      else if (ch === '"') quoted = false;
      else field += ch;
    } else if (ch === '"' && field.length === 0) quoted = true;
    else if (ch === delimiter) { row.push(field); field = ""; }
    else if (ch === "\n" || ch === "\r") {
      row.push(field); field = ""; rows.push(row); row = [];
      if (ch === "\r" && text[i + 1] === "\n") i++;
      if (rows.length > 100_000) throw new Error("The input contains more than 100,000 rows.");
    } else field += ch;
  }
  if (quoted) throw new Error("A quoted field is missing its closing quote.");
  if (field.length || row.length || text.length && !/[\r\n]$/.test(text)) { row.push(field); rows.push(row); }
  if (rows.some((r) => r.length > 1000)) throw new Error("Rows are limited to 1,000 columns.");
  return rows;
}
function serializeDelimited(rows: string[][], delimiter: string) {
  return rows.map((row) => row.map((value) => value.includes(delimiter) || /["\r\n]/.test(value) || /^\s|\s$/u.test(value) ? `"${value.replaceAll('"', '""')}"` : value).join(delimiter)).join("\r\n");
}

export function TextColumnExtractorTool() {
  const [text, setText] = useState(""), [delimiter, setDelimiter] = useState(","), [customDelimiter, setCustomDelimiter] = useState("|"), [columns, setColumns] = useState("1,3"), [outputTab, setOutputTab] = useState(true), [rows, setRows] = useState<string[][]>([]);
  const { progress, result, setResult, busy, run, reset } = useProcessor();
  const actualDelimiter = delimiter === "custom" ? customDelimiter : delimiter;
  const process = () => run(async (setP) => {
    if (!text) throw new Error("Enter delimited text.");
    if (text.length > MAX_ANALYSIS) throw new Error("Column extraction is limited to 500,000 UTF-16 code units.");
    if (actualDelimiter.length !== 1 || /[\r\n"]/.test(actualDelimiter)) throw new Error("Choose a single delimiter character other than a quote or line break.");
    if (!/^\s*\d+(?:\s*,\s*\d+)*\s*$/.test(columns)) throw new Error("Enter one or more 1-based column numbers, such as 1,3.");
    const selected = [...new Set(columns.split(",").map((v) => Number(v.trim())))];
    if (selected.some((v) => !Number.isInteger(v) || v < 1 || v > 1000)) throw new Error("Column numbers must be whole numbers from 1 to 1,000.");
    const sourceRows = parseDelimited(text, actualDelimiter), extracted: string[][] = [];
    for (let i = 0; i < sourceRows.length; i++) { extracted.push(selected.map((c) => sourceRows[i][c - 1] ?? "")); if (i > 0 && i % 10_000 === 0) { setP(10 + 80 * i / sourceRows.length, `Extracting row ${i}/${sourceRows.length}…`); await tick(); } }
    const outDelimiter = outputTab ? "\t" : actualDelimiter, body = serializeDelimited(extracted, outDelimiter);
    setRows(extracted); setResult({ blob: new Blob([body], { type: "text/tab-separated-values;charset=utf-8" }), name: "extracted-columns.tsv", meta: `${sourceRows.length} rows · columns ${selected.join(", ")} · quoted fields and embedded line breaks are supported` }); setP(100);
  });
  const clear = () => { setText(""); setRows([]); reset(); };
  return <div className="space-y-5"><div className="card space-y-4 p-5"><WorkArea value={text} onChange={(v) => { setText(v); setRows([]); reset(); }} placeholder={'Paste delimited text…\nid,name,city\n1,"Ada, Byron",London'} /><div className="grid gap-3 sm:grid-cols-3"><label className="block text-sm">Input delimiter<select aria-label="Input delimiter" className="input mt-1 w-full" value={delimiter} onChange={(e) => setDelimiter(e.target.value)}><option value=",">Comma (,)</option><option value="\t">Tab</option><option value="|">Pipe (|)</option><option value=";">Semicolon (;)</option><option value="custom">Custom</option></select></label>{delimiter === "custom" && <label className="block text-sm">Custom delimiter<input aria-label="Custom delimiter" className="input mt-1 w-full" maxLength={1} value={customDelimiter} onChange={(e) => setCustomDelimiter(e.target.value)} /></label>}<label className="block text-sm">Columns (1-based)<input aria-label="Columns to extract" className="input mt-1 w-full" value={columns} onChange={(e) => setColumns(e.target.value)} placeholder="1,3" /></label><label className="flex items-center gap-2 self-end pb-2 text-sm"><input type="checkbox" checked={outputTab} onChange={(e) => setOutputTab(e.target.checked)} className="h-4 w-4 accent-[var(--primary)]" />Tab-separated output</label></div><p className="text-xs text-[var(--muted)]">Quoted fields, escaped quotes and line breaks inside quoted fields are preserved. Output uses TSV by default or the selected input delimiter.</p><WorkActions onProcess={process} onClear={clear} disabled={!text || busy} label="Extract columns" /></div><Feedback progress={progress} />{rows.length > 0 && <div className="card space-y-3 p-4" aria-live="polite"><div className="flex items-center justify-between gap-3"><SectionLabel>Extracted columns</SectionLabel><button className="btn btn-soft px-3 py-1.5 text-xs" onClick={() => copyText(serializeDelimited(rows, outputTab ? "\t" : actualDelimiter))}>Copy results</button></div><CodeTable headers={rows[0].map((_, i) => `Output ${i + 1}`)} rows={rows} /></div>}{result && <ResultCard blob={result.blob} filename={result.name} meta={result.meta} onReset={clear} />}</div>;
}

export function TextLineFrequencyTool() {
  const [text, setText] = useState(""), [trimLines, setTrimLines] = useState(true), [ignoreCase, setIgnoreCase] = useState(false), [ignoreBlank, setIgnoreBlank] = useState(true), [repeatedOnly, setRepeatedOnly] = useState(true), [rows, setRows] = useState<Array<[string, number]>>([]);
  const { progress, result, setResult, busy, run, reset } = useProcessor();
  const process = () => run(async (setP) => {
    if (!text) throw new Error("Enter text with one record per line.");
    if (text.length > MAX_ANALYSIS) throw new Error("Line analysis is limited to 500,000 UTF-16 code units.");
    const frequency = new Map<string, { line: string; count: number; first: number }>(), lines = text.split(/\r\n|\n|\r/u);
    for (let i = 0; i < lines.length; i++) {
      const line = trimLines ? lines[i].trim() : lines[i]; if (ignoreBlank && !line.trim()) continue;
      const key = ignoreCase ? line.toLocaleLowerCase() : line, existing = frequency.get(key);
      if (existing) existing.count++; else frequency.set(key, { line, count: 1, first: i + 1 });
      if (i > 0 && i % 10_000 === 0) { setP(10 + 80 * i / lines.length, `Counting line ${i}/${lines.length}…`); await tick(); }
    }
    const report = [...frequency.values()].filter((v) => !repeatedOnly || v.count > 1).sort((a, b) => b.count - a.count || a.first - b.first).slice(0, 5000).map((v) => [v.line, v.count] as [string, number]);
    const body = csv(["line", "frequency"], report); setRows(report); setResult({ blob: new Blob([body], { type: "text/csv;charset=utf-8" }), name: "text-line-frequency.csv", meta: `${lines.length.toLocaleString()} input lines · ${report.length.toLocaleString()} ${repeatedOnly ? "repeated " : "distinct "}lines exported` }); setP(100);
  });
  const clear = () => { setText(""); setRows([]); reset(); };
  const body = csv(["line", "frequency"], rows);
  return <div className="space-y-5"><div className="card space-y-4 p-5"><WorkArea value={text} onChange={(v) => { setText(v); setRows([]); reset(); }} placeholder={'Paste one line per record…\napple\npear\napple'} /><div className="flex flex-wrap gap-x-5 gap-y-2"><label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={trimLines} onChange={(e) => setTrimLines(e.target.checked)} className="h-4 w-4 accent-[var(--primary)]" />Trim line edges</label><label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={ignoreCase} onChange={(e) => setIgnoreCase(e.target.checked)} className="h-4 w-4 accent-[var(--primary)]" />Ignore case</label><label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={ignoreBlank} onChange={(e) => setIgnoreBlank(e.target.checked)} className="h-4 w-4 accent-[var(--primary)]" />Ignore blank lines</label><label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={repeatedOnly} onChange={(e) => setRepeatedOnly(e.target.checked)} className="h-4 w-4 accent-[var(--primary)]" />Show repeated lines only</label></div><p className="text-xs text-[var(--muted)]">Exact line text is preserved in the report; normalization options only affect comparison and display of line edges.</p><WorkActions onProcess={process} onClear={clear} disabled={!text || busy} label="Count line frequency" /></div><Feedback progress={progress} />{rows.length > 0 && <div className="card space-y-3 p-4" aria-live="polite"><div className="flex items-center justify-between gap-3"><SectionLabel>Line frequencies</SectionLabel><button className="btn btn-soft px-3 py-1.5 text-xs" onClick={() => copyText(body)}>Copy results</button></div><CodeTable headers={["Line", "Frequency"]} rows={rows} /></div>}{result && <ResultCard blob={result.blob} filename={result.name} meta={result.meta} onReset={clear} />}</div>;
}
