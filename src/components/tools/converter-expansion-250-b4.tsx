"use client";

import { useState } from "react";
import { ResultCard } from "@/components/result-card";
import { csvToXml, decodeHtmlEntities, encodeHtmlEntities, jsonArrayToLines, jsonLinesToArray, jsonToYaml, xmlToCsv } from "@/lib/expansion-converters";
import { SectionLabel, useProcessor } from "./shared";

type Convert = (input: string) => string | Promise<string>;

function ConverterPanel({ title, label, placeholder, outputName, button, convert, options }: {
  title: string; label: string; placeholder: string; outputName: string; button: string; convert: Convert; options?: React.ReactNode;
}) {
  const [input, setInput] = useState(""), [output, setOutput] = useState("");
  const { progress, result, busy, run, reset, setResult } = useProcessor();
  const process = () => run(async (setP) => {
    setP(10, "Validating input…");
    const converted = await convert(input);
    setOutput(converted);
    setResult({ blob: new Blob([converted], { type: "text/plain;charset=utf-8" }), name: outputName, meta: `${input.length.toLocaleString()} input characters · processed locally` });
    setP(100, "Conversion complete");
  });
  const clear = () => { setInput(""); setOutput(""); reset(); };
  return <div className="space-y-5">
    <div className="card space-y-4 p-5">
      <SectionLabel>{title}</SectionLabel>
      <label className="block text-sm"><span className="sr-only">{label}</span><textarea aria-label={label} className="input min-h-64 w-full resize-y font-mono text-sm" maxLength={1_000_000} value={input} onChange={(event) => { setInput(event.target.value); setOutput(""); reset(); }} placeholder={placeholder} spellCheck={false} /></label>
      {options}
      <p className="text-xs text-[var(--muted)]">Input is limited to 1,000,000 characters. Conversion happens locally; entity decoding uses an inert text context, and decoded markup remains plain text.</p>
      <div className="flex flex-wrap gap-2"><button className="btn btn-primary px-5 py-2.5 text-sm" disabled={!input.trim() || busy} onClick={process}>{button}</button><button className="btn btn-ghost px-4 py-2.5 text-sm" disabled={!input && !result} onClick={clear}>Clear</button></div>
    </div>
    {progress && <div className="card p-4" aria-live="polite">{progress.msg}</div>}
    {output && <div className="card space-y-2 p-4"><SectionLabel>Converted output</SectionLabel><pre className="max-h-96 overflow-auto whitespace-pre-wrap break-words font-mono text-xs">{output.slice(0, 20_000)}</pre>{output.length > 20_000 && <p className="text-xs text-[var(--muted)]">Preview limited to 20,000 characters; download the full result.</p>}</div>}
    {result && <ResultCard blob={result.blob} filename={result.name} meta={result.meta} onReset={clear} />}
  </div>;
}

export function JsonLinesToArrayTool() {
  return <ConverterPanel title="JSON Lines to JSON Array" label="JSON Lines input" placeholder={'{"id":1}\n{"id":2}'} outputName="records.json" button="Convert JSON Lines" convert={jsonLinesToArray} />;
}

export function JsonToYamlTool() {
  return <ConverterPanel title="JSON to YAML" label="JSON input" placeholder={'{"name":"Ada","roles":["admin","editor"]}'} outputName="converted.yaml" button="Convert JSON to YAML" convert={jsonToYaml} />;
}

export function JsonArrayToLinesTool() {
  return <ConverterPanel title="JSON Array to JSON Lines" label="JSON array input" placeholder={'[{"id":1},{"id":2}]}'} outputName="records.jsonl" button="Convert array to JSON Lines" convert={jsonArrayToLines} />;
}

export function CsvToXmlTool() {
  const [root, setRoot] = useState("records"), [row, setRow] = useState("record"), [header, setHeader] = useState(true);
  const options = <div className="grid gap-3 sm:grid-cols-2"><label className="block text-sm">Root element<input aria-label="Root element" className="input mt-1 w-full font-mono" maxLength={64} value={root} onChange={(event) => setRoot(event.target.value)} /></label><label className="block text-sm">Row element<input aria-label="Row element" className="input mt-1 w-full font-mono" maxLength={64} value={row} onChange={(event) => setRow(event.target.value)} /></label><label className="flex items-center gap-2 text-sm sm:col-span-2"><input type="checkbox" aria-label="First row contains headers" checked={header} onChange={(event) => setHeader(event.target.checked)} />First row contains column headers</label><p className="text-xs text-[var(--muted)] sm:col-span-2">Header values are sanitized into valid XML element names; duplicate names receive numeric suffixes.</p></div>;
  return <ConverterPanel title="CSV to XML" label="CSV input" placeholder={'name,role\nAda,Engineer'} outputName="converted.xml" button="Convert CSV to XML" options={options} convert={(input) => csvToXml(input, root, row, header)} />;
}

export function XmlToCsvTool() {
  const [fields, setFields] = useState("");
  const options = <label className="block text-sm">Fields to include (comma-separated paths)<input aria-label="Fields to include (comma-separated paths)" className="input mt-1 w-full font-mono" maxLength={4_000} value={fields} onChange={(event) => setFields(event.target.value)} placeholder="Leave blank to include all fields" /><span className="mt-1 block text-xs text-[var(--muted)]">Nested fields use slash paths; repeated values are joined with semicolons. XML DTDs and entity declarations are rejected.</span></label>;
  return <ConverterPanel title="XML to CSV" label="XML input" placeholder={'<records><record><name>Ada</name><role>Engineer</role></record></records>'} outputName="converted.csv" button="Convert XML to CSV" options={options} convert={(input) => xmlToCsv(input, fields)} />;
}

export function HtmlEntitiesTool() {
  const [mode, setMode] = useState<"encode" | "decode">("encode"), [encodeNonAscii, setEncodeNonAscii] = useState(false), [numeric, setNumeric] = useState<"decimal" | "hexadecimal">("decimal");
  const options = <div className="grid gap-3 sm:grid-cols-2"><label className="block text-sm">Operation<select aria-label="Operation" className="input mt-1 w-full" value={mode} onChange={(event) => setMode(event.target.value as "encode" | "decode")}><option value="encode">Encode</option><option value="decode">Decode</option></select></label>{mode === "encode" && <><label className="flex items-center gap-2 self-end pb-2 text-sm"><input aria-label="Encode non-ASCII characters" type="checkbox" checked={encodeNonAscii} onChange={(event) => setEncodeNonAscii(event.target.checked)} />Encode non-ASCII characters numerically</label>{encodeNonAscii && <label className="block text-sm sm:col-span-2">Numeric format<select aria-label="Numeric format" className="input mt-1 w-full" value={numeric} onChange={(event) => setNumeric(event.target.value as "decimal" | "hexadecimal")}><option value="decimal">Decimal</option><option value="hexadecimal">Hexadecimal</option></select></label>}</>}</div>;
  const convert = mode === "encode" ? (input: string) => encodeHtmlEntities(input, encodeNonAscii, numeric) : decodeHtmlEntities;
  return <ConverterPanel title="HTML Entities Encoder and Decoder" label="Text input" placeholder="Text or entities…" outputName="html-entities.txt" button={mode === "encode" ? "Encode entities" : "Decode entities"} options={options} convert={convert} />;
}
