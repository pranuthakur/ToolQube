"use client";

import { useState } from "react";
import { ResultCard } from "@/components/result-card";
import { toast } from "@/lib/toast";
import { SectionLabel, useProcessor } from "./shared";
import { Alert, DisabledHint, EmptyState, InputGuidance } from "./guidance";
import type { TextArtifact } from "@/lib/text-mission-300";
import { analyzeSentenceLength, compareCharacterSets, convertIndentation, convertLineEndings, extractAcronyms, extractMarkdownLinks, jsonToTsv, organizeParagraphs, transformDelimiters, tsvToJson } from "@/lib/text-mission-300";

type Operation = (input: string, second: string) => TextArtifact | Promise<TextArtifact>;
function TextMissionPanel({ title, description, guidance, guidanceExample, primaryLabel = "Input text", initial = "", secondLabel, controls, operation }: {
  title: string; description: string; guidance?: string; guidanceExample?: string; primaryLabel?: string; initial?: string; secondLabel?: string; controls?: React.ReactNode; operation: Operation;
}) {
  const [input, setInput] = useState(initial), [second, setSecond] = useState(""), [preview, setPreview] = useState(""), [fullOutput, setFullOutput] = useState("");
  const { progress, result, busy, run, reset, setResult, error } = useProcessor();
  const lineEnding = title === "Text Line Ending Converter";
  const process = () => run(async (setP) => {
    if (!input && !lineEnding) throw new Error("Enter text to process.");
    if (secondLabel && !second) throw new Error("Enter both text inputs.");
    setP(20, "Validating bounded text input…");
    const output = await operation(input, second);
    setPreview(output.text.slice(0, 20_000));
    setFullOutput(output.text);
    setResult({ blob: new Blob([output.text], { type: output.mime }), name: output.filename, meta: output.meta });
    setP(100, "Complete");
  });
  const clear = () => { setInput(""); setSecond(""); setPreview(""); setFullOutput(""); reset(); };
  const copy = async () => { try { await navigator.clipboard.writeText(fullOutput); toast("Full output copied."); } catch { toast("Could not copy output; use the download instead."); } };
  return <div className="space-y-5">
    <div className="card space-y-4 p-5">
      <SectionLabel>{title}</SectionLabel><p className="text-sm text-[var(--muted)]">{description}</p>
      <InputGuidance>{guidance ?? description}{guidanceExample ? ` Example: ${guidanceExample}` : ""}</InputGuidance>
      {controls}
      <label className="block text-sm">{primaryLabel}<textarea aria-label={primaryLabel} className="input mt-1 min-h-40 w-full resize-y font-mono text-xs" maxLength={500_000} value={input} onChange={(event) => setInput(event.target.value)} placeholder="Enter text here…" /></label>
      {secondLabel && <label className="block text-sm">{secondLabel}<textarea aria-label={secondLabel} className="input mt-1 min-h-32 w-full resize-y font-mono text-xs" maxLength={500_000} value={second} onChange={(event) => setSecond(event.target.value)} placeholder="Enter the second input…" /></label>}
      {!input && !lineEnding && <EmptyState title="Enter text to process" text="The input is empty. Add text before running the transformation; line-ending conversion accepts empty input." />}
      {secondLabel && !second && <Alert tone="error" title="Enter the second input">This comparison needs both texts. Provide the second value, or remove the second field if the tool does not require it.</Alert>}
      {error && <Alert tone="error" title="Text processing failed">{error} Your input is preserved; correct the issue and run again.</Alert>}
      <div className="flex flex-wrap gap-2"><button className="btn btn-primary px-5 py-2.5 text-sm" disabled={busy || (secondLabel && !second) || (!input && !lineEnding)} onClick={process}>{busy ? "Processing…" : (!input && !lineEnding ? "Enter text first" : "Process text")}</button><button className="btn btn-ghost px-4 py-2.5 text-sm" disabled={!input && !second && !result} onClick={clear}>Reset</button></div>
      {(secondLabel && !second) && <DisabledHint>Enter the second input to enable Process.</DisabledHint>}
      {!input && !lineEnding && <DisabledHint>Enter text to enable Process.</DisabledHint>}
    </div>
    {progress && <div className="card p-4" aria-live="polite">{progress.msg}</div>}
    {preview && <div className="card space-y-3 p-4"><div className="flex items-center justify-between gap-2"><SectionLabel>Output preview{fullOutput.length > preview.length ? " · first 20,000 characters" : ""}</SectionLabel><button className="btn btn-soft px-3 py-1.5 text-xs" onClick={copy}>Copy full output</button></div><textarea aria-label="Output preview" className="input max-h-96 min-h-32 w-full resize-y whitespace-pre-wrap font-mono text-xs" readOnly value={preview} /></div>}
    {result && <ResultCard blob={result.blob} filename={result.name} meta={result.meta} onReset={clear} />}
  </div>;
}

function Select({ label, value, options, onChange }: { label: string; value: string; options: Array<[string, string]>; onChange: (value: string) => void }) {
  return <label className="block text-sm">{label}<select aria-label={label} className="input mt-1 w-full" value={value} onChange={(event) => onChange(event.target.value)}>{options.map(([key, name]) => <option key={key} value={key}>{name}</option>)}</select></label>;
}

export function TextLineEndingConverterTool() {
  const [ending, setEnding] = useState<"LF" | "CRLF" | "CR">("LF");
  return <TextMissionPanel title="Text Line Ending Converter" description="Detects mixed LF, CRLF and CR sequences, converts only line breaks and preserves all other characters." guidance="Select the target line ending. The conversion changes line breaks only; tabs, spaces and other characters are preserved. Empty input is allowed and produces empty output." guidanceExample="first\r\nsecond\nthird" initial={"first\r\nsecond\nthird\rfourth"} controls={<Select label="Target line ending" value={ending} options={[["LF", "LF (Unix)"], ["CRLF", "CRLF (Windows)"], ["CR", "CR (classic Mac)"]]} onChange={(value) => setEnding(value as typeof ending)} />} operation={(input) => convertLineEndings(input, ending)} />;
}

export function TextIndentationConverterTool() {
  const [direction, setDirection] = useState<"tabs-to-spaces" | "spaces-to-tabs">("tabs-to-spaces"), [width, setWidth] = useState(4), [leading, setLeading] = useState(true);
  return <TextMissionPanel title="Text Indentation Converter" description="Converts indentation with tab stops and can restrict conversion to leading whitespace." guidance="Choose tabs-to-spaces or spaces-to-tabs, set a tab width from 1–16, and decide whether only leading indentation is converted. Spaces after the first non-whitespace character are preserved." guidanceExample="    first\n\tsecond" initial={"    first\n\tsecond"} controls={<div className="grid gap-3 sm:grid-cols-2"><Select label="Conversion" value={direction} options={[["tabs-to-spaces", "Tabs to spaces"], ["spaces-to-tabs", "Spaces to tabs"]]} onChange={(value) => setDirection(value as typeof direction)} /><label className="block text-sm">Tab width<input aria-label="Tab width" className="input mt-1 w-full" type="number" min="1" max="16" value={width} onChange={(event) => setWidth(Math.max(1, Math.min(16, Number(event.target.value) || 1)))} /></label><label className="flex items-center gap-2 text-sm sm:col-span-2"><input aria-label="Leading indentation only" type="checkbox" checked={leading} onChange={(event) => setLeading(event.target.checked)} />Leading indentation only</label></div>} operation={(input) => convertIndentation(input, direction, width, leading)} />;
}

const DELIMITERS: Array<[string, string]> = [[",", "Comma"], ["tab", "Tab"], [";", "Semicolon"], ["|", "Pipe"]];
export function TextDelimiterTransformerTool() {
  const [from, setFrom] = useState(","), [to, setTo] = useState("tab");
  return <TextMissionPanel title="Text Delimiter Transformer" description="Uses a quote-aware delimited parser. Embedded separators and escaped quotes remain within their original field." guidance="Choose the input delimiter (comma, tab, semicolon or pipe) and the output delimiter. The parser is quote-aware: quoted fields may contain the delimiter, and escaped quotes are handled. Use a tab delimiter for TSV data and comma for CSV." guidanceExample='name,note\nAda,"hello, world"\nLin,"line 1' initial={'name,note\r\nAda,"hello, world"\r\nLin,"line 1'} controls={<div className="grid gap-3 sm:grid-cols-2"><Select label="Input delimiter" value={from} options={DELIMITERS} onChange={setFrom} /><Select label="Output delimiter" value={to} options={DELIMITERS} onChange={setTo} /></div>} operation={(input) => transformDelimiters(input, from === "tab" ? "\t" : from, to === "tab" ? "\t" : to)} />;
}

export function TextCharacterSetComparatorTool() {
  const [normalization, setNormalization] = useState<"none" | "NFC" | "NFD">("none");
  return <TextMissionPanel title="Text Character Set Comparator" description="Compares unique Unicode code points and reports shared and exclusive characters. Normalization is optional and explicit." guidance="Enter two texts. Choose no normalization, NFC or NFD to compare canonically equivalent characters consistently. Both fields are required; the result reports shared and exclusive code points." guidanceExample="café vs cafe" primaryLabel="First text" secondLabel="Second text" controls={<Select label="Unicode normalization" value={normalization} options={[["none", "No normalization"], ["NFC", "NFC"], ["NFD", "NFD"]]} onChange={(value) => setNormalization(value as typeof normalization)} />} operation={(left, right) => compareCharacterSets(left, right, normalization)} />;
}

export function TextSentenceLengthAnalyzerTool() {
  const [locale, setLocale] = useState(""), [threshold, setThreshold] = useState(30);
  return <TextMissionPanel title="Text Sentence Length Analyzer" description="Reports locale-aware sentence word counts and flags sentences above a configurable threshold. Uses a punctuation fallback when Intl.Segmenter is unavailable." guidance="Enter text and optionally set a locale and a long-sentence threshold in words (1–10,000). Sentences are split with Intl.Segmenter when available, with a punctuation fallback otherwise." guidanceExample="One short sentence. This second sentence contains several more words for a useful distribution." initial="One short sentence. This second sentence contains several more words for a useful distribution." controls={<div className="grid gap-3 sm:grid-cols-2"><label className="block text-sm">Locale (optional)<input aria-label="Analysis locale" className="input mt-1 w-full" maxLength={35} value={locale} onChange={(event) => setLocale(event.target.value)} placeholder="en-US" /></label><label className="block text-sm">Long sentence threshold (words)<input aria-label="Long sentence threshold" className="input mt-1 w-full" type="number" min="1" max="10000" value={threshold} onChange={(event) => setThreshold(Math.max(1, Math.min(10_000, Number(event.target.value) || 1)))} /></label></div>} operation={(input) => analyzeSentenceLength(input, locale, threshold)} />;
}

export function TextParagraphOrganizerTool() {
  const [order, setOrder] = useState(""), [separator, setSeparator] = useState<"blank" | "line" | "none">("blank");
  return <TextMissionPanel title="Text Paragraph Organizer" description="Split paragraphs on blank lines, enter a complete one-based order to reorder them, then combine with a selected separator. Every paragraph must appear exactly once." guidance="Enter paragraphs separated by blank lines. Provide a complete one-based order such as 2,1,3 using every paragraph exactly once; duplicates or omissions are rejected. Choose the output separator (blank line, single line or none)." guidanceExample="2,1,3" initial={"First paragraph.\n\nSecond paragraph.\n\nThird paragraph."} controls={<div className="grid gap-3 sm:grid-cols-2"><label className="block text-sm">Paragraph order<input aria-label="Paragraph order" className="input mt-1 w-full" value={order} onChange={(event) => setOrder(event.target.value)} placeholder="2,1,3" /></label><Select label="Output separator" value={separator} options={[["blank", "Blank line"], ["line", "Single line"], ["none", "No separator"]]} onChange={(value) => setSeparator(value as typeof separator)} /></div>} operation={(input) => organizeParagraphs(input, order, separator)} />;
}

export function TextAcronymExtractorTool() {
  return <TextMissionPanel title="Text Acronym Extractor" description="Finds uppercase candidates, counts occurrences and shows context. Definitions are reported only for supported patterns such as Application Programming Interface (API) or API — Application Programming Interface." guidance="Enter text to find acronym-like uppercase candidates and their context. Definitions are reported only for supported patterns; unknown acronyms are listed as candidates, not confirmed expansions." guidanceExample="Application Programming Interface (API) is used in this API guide." initial="Application Programming Interface (API) is used in this API guide. API — Application Programming Interface." operation={(input) => extractAcronyms(input)} />;
}

const markdownInitial = "Inline [ToolQube](https://example.com) and [guide][ref].\n\n[ref]: <https://example.org/docs>\n\n" + String.fromCharCode(96) + "[ignored](https://hidden.test)" + String.fromCharCode(96);
export function TextMarkdownLinkExtractorTool() {
  return <TextMissionPanel title="Text Markdown Link Extractor" description="Extracts inline, reference and shortcut-reference destinations from Markdown. Fenced and inline code are ignored; link targets are never opened." guidance="Enter Markdown text. The extractor reports inline links, reference definitions and shortcut references, ignoring links inside fenced or inline code. It does not fetch any URL." guidanceExample="Inline [ToolQube](https://example.com) and [guide][ref].\n\n[ref]: <https://example.org/docs>" initial={markdownInitial} operation={(input) => extractMarkdownLinks(input)} />;
}

export function JsonToTsvTool() {
  const [columns, setColumns] = useState(""), [flatten, setFlatten] = useState(true);
  const initial = '[{"name":"Ada","profile":{"city":"Paris"},"note":"line 1\\nline 2"},{"name":"Lin","profile":{"city":"Oslo"},"note":"tab\\tvalue"}]';
  return <TextMissionPanel title="JSON to TSV Converter" description="Converts an object or array of objects to quote-aware tab-separated rows. Nested properties can be flattened with dot paths; unsafe property names are rejected." guidance="Provide a JSON object or array of objects. Optionally list output columns as comma-separated paths; nested properties can use dot paths. Unsafe property names are rejected. Values containing tabs, quotes or newlines are quoted according to TSV rules." guidanceExample='[{"name":"Ada","profile":{"city":"Paris"}}]' initial='[{"name":"Ada","profile":{"city":"Paris"},"note":"line 1\\nline 2"},{"name":"Lin","profile":{"city":"Oslo"},"note":"tab\\tvalue"}]' controls={<div className="space-y-3"><label className="block text-sm">Columns (optional, comma-separated)<input aria-label="Selected columns" className="input mt-1 w-full" maxLength={2000} value={columns} onChange={(event) => setColumns(event.target.value)} placeholder="name,profile.city" /></label><label className="flex items-center gap-2 text-sm"><input aria-label="Flatten nested objects" type="checkbox" checked={flatten} onChange={(event) => setFlatten(event.target.checked)} />Flatten nested objects with dot paths</label></div>} operation={(input) => jsonToTsv(input, columns, flatten)} />;
}

export function TsvToJsonTool() {
  const [header, setHeader] = useState(true), [infer, setInfer] = useState(false);
  return <TextMissionPanel title="TSV to JSON Converter" description="Parses quoted tab-separated fields, validates consistent row widths and can infer safe scalar numbers, booleans and null values. Prototype-sensitive headers are rejected." guidance="Provide tab-separated text. Optionally treat the first row as headers and enable safe scalar inference. All rows must have the same number of fields; quoted fields may contain tabs, quotes and newlines. Prototype-sensitive headers are rejected." guidanceExample="name\tage\tactive\nAda\t36\ttrue" initial={"name\tage\tactive\nAda\t36\ttrue\nLin\t29\tfalse"} controls={<div className="space-y-3"><label className="flex items-center gap-2 text-sm"><input aria-label="First row contains headers" type="checkbox" checked={header} onChange={(event) => setHeader(event.target.checked)} />First row contains headers</label><label className="flex items-center gap-2 text-sm"><input aria-label="Infer scalar types" type="checkbox" checked={infer} onChange={(event) => setInfer(event.target.checked)} />Infer safe scalar types</label></div>} operation={(input) => tsvToJson(input, header, infer)} />;
}
