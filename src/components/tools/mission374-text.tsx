"use client";

import { useState } from "react";
import { ResultCard } from "@/components/result-card";
import { toast } from "@/lib/toast";
import { SectionLabel, useProcessor } from "./shared";
import { findDuplicateParagraphs, validateBracketPairs, validateMarkdownReferences, wrapText } from "@/lib/mission374-text-converter";

type Action = "wrap" | "brackets" | "paragraphs" | "markdownRefs";
const descriptions: Record<Action, string> = {
  wrap: "Wrap plain text at a chosen grapheme width. Existing line breaks stay in place; hard-wrap mode can divide long words without splitting Unicode grapheme clusters.",
  brackets: "Check (), [] and {} pairs and optionally ignore content inside single, double or backtick quotes. This is a delimiter heuristic, not a programming-language parser.",
  paragraphs: "Find repeated paragraphs by exact text or normalized whitespace/case. Select the repeated groups to clean; the first copy of each selected group is preserved.",
  markdownRefs: "Check Markdown reference-style labels, definitions and duplicate/unused definitions. Destinations are never opened or verified.",
};

function Mission374TextPanel({ title, action }: { title: string; action: Action }) {
  const [input, setInput] = useState("");
  const [width, setWidth] = useState(80), [wrapMode, setWrapMode] = useState<"words" | "hard">("words");
  const [ignoreQuotes, setIgnoreQuotes] = useState(true);
  const [matchMode, setMatchMode] = useState<"exact" | "normalized">("normalized");
  const [duplicateGroups, setDuplicateGroups] = useState<{ text: string; count: number; paragraphs: { index: number; start: number }[] }[]>([]);
  const [selectedGroups, setSelectedGroups] = useState<string[]>([]);
  const [preview, setPreview] = useState(""), [stats, setStats] = useState("");
  const { progress, result, busy, run, reset, setResult } = useProcessor();
  const clear = () => { setInput(""); setPreview(""); setStats(""); setDuplicateGroups([]); setSelectedGroups([]); reset(); };

  const process = (removeSelected = false) => run(async (report) => {
    let output: { text: string; meta: string; filename: string };
    if (action === "wrap") output = wrapText(input, width, wrapMode);
    else if (action === "brackets") output = validateBracketPairs(input, ignoreQuotes);
    else if (action === "paragraphs") output = findDuplicateParagraphs(input, matchMode, removeSelected, selectedGroups);
    else output = validateMarkdownReferences(input);
    let content = output.text, filename = output.filename, mime = "application/json;charset=utf-8";
    if (action === "paragraphs" && removeSelected) {
      const data = JSON.parse(output.text);
      content = String(data.cleanedText ?? "");
      filename = "paragraphs-without-duplicates.txt";
      mime = "text/plain;charset=utf-8";
      const { cleanedText: _cleanedText, ...summary } = data;
      setStats(JSON.stringify(summary, null, 2));
    } else if (action === "paragraphs") {
      const data = JSON.parse(output.text);
      setDuplicateGroups(data.duplicates);
      setSelectedGroups([]);
      setStats(`${data.duplicates.length} repeated paragraph group(s) found. Select the groups to remove, then choose “Remove selected duplicates.”`);
    } else if (action === "wrap") mime = "text/plain;charset=utf-8";
    setPreview(content);
    setResult({ blob: new Blob([content], { type: mime }), name: filename, meta: output.meta });
    report(100, "Complete");
  });

  return <div className="space-y-5"><div className="card space-y-4 p-5">
    <SectionLabel>{title}</SectionLabel><p className="text-sm text-[var(--muted)]">{descriptions[action]} Input is bounded to 1 MB.</p>
    <label className="block text-sm">Text input<textarea aria-label="Text input" className="input mt-1 min-h-48 w-full font-mono text-sm" maxLength={1_000_000} value={input} onChange={(event) => { setInput(event.target.value); setDuplicateGroups([]); setSelectedGroups([]); setPreview(""); setStats(""); reset(); }} placeholder={action === "markdownRefs" ? "[label][id]\n\n[id]: https://example.com" : "Paste or type text here…"} /></label>
    {action === "wrap" && <div className="grid gap-3 sm:grid-cols-2"><label className="block text-sm">Maximum line width<input aria-label="Maximum line width" className="input mt-1 w-full" type="number" min="1" max="10000" value={width} onChange={(event) => setWidth(Number(event.target.value))} /></label><label className="block text-sm">Wrap mode<select aria-label="Wrap mode" className="input mt-1 w-full" value={wrapMode} onChange={(event) => setWrapMode(event.target.value as "words" | "hard")}><option value="words">At word boundaries</option><option value="hard">Hard-wrap long words</option></select></label></div>}
    {action === "brackets" && <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={ignoreQuotes} onChange={(event) => setIgnoreQuotes(event.target.checked)} />Ignore bracket characters inside quoted strings</label>}
    {action === "paragraphs" && <div className="space-y-3"><label className="block text-sm">Matching mode<select aria-label="Matching mode" className="input mt-1 w-full" value={matchMode} onChange={(event) => { setMatchMode(event.target.value as "exact" | "normalized"); setDuplicateGroups([]); setSelectedGroups([]); setPreview(""); setStats(""); }}><option value="normalized">Normalized: ignore case and repeated whitespace</option><option value="exact">Exact paragraph text</option></select></label></div>}
    <div className="flex flex-wrap gap-2"><button type="button" className="btn btn-primary px-5 py-2.5 text-sm" disabled={!input || busy} onClick={() => process(false)}>{action === "wrap" ? "Wrap text" : action === "paragraphs" ? "Find duplicate paragraphs" : "Analyze text"}</button>{action === "paragraphs" && <button type="button" className="btn btn-secondary px-4 py-2.5 text-sm" disabled={!selectedGroups.length || busy} onClick={() => process(true)}>Remove selected duplicates</button>}<button type="button" className="btn btn-ghost px-4 py-2.5 text-sm" onClick={clear}>Reset</button></div>
  </div>
  {progress && <div className="card p-4" aria-live="polite">{progress.msg}</div>}
  {action === "paragraphs" && duplicateGroups.length > 0 && <section className="card space-y-3 p-4" aria-label="Repeated paragraph groups"><SectionLabel>Select repeated paragraph groups</SectionLabel>{duplicateGroups.map((group) => <label key={`${group.paragraphs[0]?.start}-${group.count}`} className="flex items-start gap-3 rounded-lg border border-[var(--border)] p-3 text-sm"><input className="mt-1" type="checkbox" checked={selectedGroups.includes(group.text)} onChange={(event) => setSelectedGroups((current) => event.target.checked ? [...current, group.text] : current.filter((text) => text !== group.text))} /><span className="min-w-0 flex-1"><span className="font-medium">{group.count} occurrences</span><span className="ml-2 text-xs text-[var(--muted)]">Paragraphs {group.paragraphs.map((item) => item.index).join(", ")}</span><span className="mt-1 block break-words text-xs text-[var(--muted)]">{group.text.slice(0, 300) || "(empty)"}</span></span></label>)}</section>}
  {preview && <div className="card space-y-3 p-4"><SectionLabel>Result preview</SectionLabel>{stats && <pre className="overflow-auto whitespace-pre-wrap text-xs" aria-label="Duplicate paragraph report">{stats}</pre>}{!(action === "paragraphs" && preview.startsWith("{")) && <textarea aria-label="Result preview" className="input min-h-48 w-full font-mono text-xs" readOnly value={preview} />}<button type="button" className="btn btn-secondary px-4 py-2 text-sm" onClick={() => void navigator.clipboard.writeText(preview).then(() => toast("Copied result to clipboard.")).catch(() => toast("Clipboard access is unavailable; download the result instead."))}>Copy result</button></div>}
  {result && <ResultCard preview={action === "paragraphs" && result.name.endsWith(".json") ? undefined : false} blob={result.blob} filename={result.name} meta={result.meta} onReset={clear} />}
  </div>;
}

const make = (title: string, action: Action) => function Tool() { return <Mission374TextPanel title={title} action={action} />; };
export const TextWordWrapFormatterTool = make("Text Word Wrap Formatter", "wrap");
export const TextBracketPairValidatorTool = make("Text Bracket Pair Validator", "brackets");
export const TextDuplicateParagraphFinderTool = make("Text Duplicate Paragraph Finder", "paragraphs");
export const TextMarkdownReferenceValidatorTool = make("Text Markdown Reference Validator", "markdownRefs");
