"use client";

import { useState } from "react";
import { ResultCard } from "@/components/result-card";
import { SectionLabel, useProcessor } from "./shared";
import { csvToMarkdownTable, iniToJson, jsonToIni, markdownTableToCsv, srtToWebVtt, type ConverterArtifact } from "@/lib/converter-mission-300";

type Operation = (input: string) => ConverterArtifact | Promise<ConverterArtifact>;
function ConverterMissionPanel({ title, description, initial = "", controls, operation, button }: {
  title: string; description: string; initial?: string; controls?: React.ReactNode; operation: Operation; button: string;
}) {
  const [input, setInput] = useState(initial), [preview, setPreview] = useState("");
  const { progress, result, busy, run, reset, setResult } = useProcessor();
  const process = () => run(async (setP) => {
    if (!input.trim()) throw new Error("Enter content to convert.");
    setP(20, "Validating bounded input");
    const converted = await operation(input); setPreview(converted.text.slice(0, 20_000));
    setResult({ blob: new Blob([converted.text], { type: converted.mime }), name: converted.filename, meta: converted.meta });
    setP(100, "Conversion complete");
  });
  const clear = () => { setInput(""); setPreview(""); reset(); };
  return <div className="space-y-5">
    <div className="card space-y-4 p-5">
      <SectionLabel>{title}</SectionLabel><p className="text-sm text-[var(--muted)]">{description}</p>{controls}
      <label className="block text-sm">Input<textarea aria-label={`${title} input`} className="input mt-1 min-h-56 w-full resize-y font-mono text-xs" maxLength={1_000_000} value={input} onChange={(event) => setInput(event.target.value)} placeholder="Enter content to convert" spellCheck={false} /></label>
      <p className="text-xs text-[var(--muted)]">Processed locally. Input limit: 1,000,000 characters; generated output limit: 5 MB.</p>
      <div className="flex flex-wrap gap-2"><button className="btn btn-primary px-5 py-2.5 text-sm" disabled={!input.trim() || busy} onClick={process}>{button}</button><button className="btn btn-ghost px-4 py-2.5 text-sm" disabled={!input && !result} onClick={clear}>Reset</button></div>
    </div>
    {progress && <div className="card p-4" aria-live="polite">{progress.msg}</div>}
    {preview && <div className="card space-y-2 p-4"><SectionLabel>Output preview{result && result.blob.size > 20_000 ? " · first 20,000 characters" : ""}</SectionLabel><pre className="max-h-96 overflow-auto whitespace-pre-wrap break-words font-mono text-xs">{preview}</pre></div>}
    {result && <ResultCard blob={result.blob} filename={result.name} meta={result.meta} onReset={clear} />}
  </div>;
}

export function CsvToMarkdownTableTool() {
  const [alignment, setAlignment] = useState<"left" | "center" | "right">("left");
  const controls = <label className="block text-sm">Column alignment<select aria-label="Column alignment" className="input mt-1 w-full" value={alignment} onChange={(event) => setAlignment(event.target.value as typeof alignment)}><option value="left">Left</option><option value="center">Center</option><option value="right">Right</option></select></label>;
  return <ConverterMissionPanel title="CSV to Markdown Table" description="Parse quoted CSV rows and convert them to a Markdown table. Literal pipes and backslashes are escaped; line breaks inside cells become br elements." initial={'name,note\nAda,"a | b"\nLin,"quoted, field"'} controls={controls} operation={(input) => csvToMarkdownTable(input, alignment)} button="Convert to Markdown" />;
}

export function MarkdownTableToCsvTool() {
  return <ConverterMissionPanel title="Markdown Table to CSV" description="Find a supported Markdown table with an alignment row, parse escaped pipes, and export RFC-style quoted CSV. Inconsistent row widths are rejected." initial={'| name | note |\n| :--- | ---: |\n| Ada | a \\| b |\n| Lin | quoted "value" |'} operation={markdownTableToCsv} button="Convert to CSV" />;
}

export function JsonToIniTool() {
  return <ConverterMissionPanel title="JSON to INI Converter" description="Supported convention: a top-level object, scalar values in a [root] section, nested objects as dot-path sections, and JSON-quoted string values. Arrays and ambiguous keys are rejected." initial={'{"app":{"name":"ToolQube","enabled":true},"port":3000}'} operation={jsonToIni} button="Convert to INI" />;
}

export function IniToJsonTool() {
  const [infer, setInfer] = useState(false);
  const controls = <label className="flex items-center gap-2 text-sm"><input type="checkbox" aria-label="Infer INI scalar types" checked={infer} onChange={(event) => setInfer(event.target.checked)} />Infer unquoted booleans, null and numbers</label>;
  return <ConverterMissionPanel title="INI to JSON Converter" description="Parse comments, sections and key/value pairs. Repeated sections, duplicate keys, malformed lines and prototype-sensitive names are rejected. Quoted strings follow JSON string escaping." initial={'[app]\nname = "ToolQube"\nenabled = true\n\n[database.cache]\nport = 3000'} controls={controls} operation={(input) => iniToJson(input, infer)} button="Convert to JSON" />;
}

export function SrtToWebVttTool() {
  return <ConverterMissionPanel title="SRT to WebVTT Converter" description="Convert subtitle timestamps and cue blocks, keep cue text and formatting, preserve numeric cue identifiers, and reject invalid or out-of-order timestamps." initial={'1\n00:00:01,000 --> 00:00:02,500\n<i>Hello</i>\n\n2\n00:00:03,000 --> 00:00:04,000\nWorld'} operation={srtToWebVtt} button="Convert to WebVTT" />;
}
