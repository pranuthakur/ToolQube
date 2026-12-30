"use client";

import { useState } from "react";
import { ResultCard } from "@/components/result-card";
import { toast } from "@/lib/toast";
import { SectionLabel, useProcessor } from "./shared";
import { convertCmykToRgb, convertRoman, csvToSqlInsert, fractionToDecimal, xmlToYaml } from "@/lib/mission374-text-converter";

type Action = "cmyk" | "fraction" | "roman" | "csvSql" | "xmlYaml";
function ConverterPanel({ title, action }: { title: string; action: Action }) {
  const [input, setInput] = useState(action === "cmyk" ? "0, 100, 100, 0\n0, 0, 0, 100" : action === "fraction" ? "1/3" : action === "roman" ? "1994" : action === "csvSql" ? "id,name\n1,Ada\n2,Grace" : "<root id=\"1\"><item>one</item><item>two</item></root>");
  const [table, setTable] = useState("records"), [emptyAsNull, setEmptyAsNull] = useState(false), [precision, setPrecision] = useState(12), [direction, setDirection] = useState<"integerToRoman" | "romanToInteger">("integerToRoman");
  const [preview, setPreview] = useState("");
  const { progress, result, busy, run, reset, setResult } = useProcessor();
  const clear = () => { setPreview(""); setInput(""); reset(); };
  const process = () => run(async (report) => {
    let output: { text: string; meta: string; filename: string };
    if (action === "cmyk") output = convertCmykToRgb(input);
    else if (action === "fraction") output = fractionToDecimal(input, precision);
    else if (action === "roman") output = convertRoman(input, direction);
    else if (action === "csvSql") output = await csvToSqlInsert(input, table, emptyAsNull);
    else output = xmlToYaml(input);
    setPreview(output.text);
    const mime = action === "roman" ? "text/plain;charset=utf-8" : action === "csvSql" ? "text/sql;charset=utf-8" : action === "xmlYaml" ? "text/yaml;charset=utf-8" : "application/json;charset=utf-8";
    setResult({ blob: new Blob([output.text], { type: mime }), name: output.filename, meta: output.meta });
    report(100, "Complete");
  });
  const upload = async (file?: File) => { if (!file) return; if (file.size > 2 * 1024 * 1024) { toast("Input file is limited to 2 MB."); return; } try { setInput(await file.text()); reset(); setPreview(""); } catch { toast("Could not read the local file."); } };

  return <div className="space-y-5"><div className="card space-y-4 p-5">
    <SectionLabel>{title}</SectionLabel>
    <p className="text-sm text-[var(--muted)]">All processing stays in this browser. Validate the output before using it in another system.</p>
    {(action === "csvSql" || action === "xmlYaml") && <label className="block text-sm">Optional local input file<input className="input mt-1 w-full" type="file" accept={action === "csvSql" ? ".csv,text/csv" : ".xml,application/xml,text/xml"} onChange={(event) => void upload(event.target.files?.[0])} /><span className="text-xs text-[var(--muted)]">Maximum 2 MB; files are not uploaded.</span></label>}
    <label className="block text-sm">{action === "csvSql" ? "CSV input with header row" : action === "xmlYaml" ? "XML input" : action === "cmyk" ? "CMYK colors — one C,M,Y,K percentage row per line, or a JSON array" : action === "fraction" ? "Fraction or mixed fraction" : "Integer or Roman numeral"}<textarea aria-label="Converter input" className="input mt-1 min-h-40 w-full font-mono text-sm" maxLength={action === "csvSql" ? 2_000_000 : 1_000_000} value={input} onChange={(event) => setInput(event.target.value)} /></label>
    {action === "csvSql" && <div className="grid gap-3 sm:grid-cols-2"><label className="block text-sm">Table identifier<input aria-label="Table identifier" className="input mt-1 w-full" value={table} onChange={(event) => setTable(event.target.value)} /></label><label className="flex items-center gap-2 self-end pb-2 text-sm"><input type="checkbox" checked={emptyAsNull} onChange={(event) => setEmptyAsNull(event.target.checked)} />Treat empty cells as SQL NULL</label><p className="text-xs text-[var(--muted)] sm:col-span-2">Header names and table components are restricted to simple ASCII SQL identifiers. Values are escaped as text. Explicit NULL values are emitted as SQL NULL. SQL is generated but never executed.</p></div>}
    {action === "fraction" && <label className="block text-sm">Decimal places<input aria-label="Decimal places" className="input mt-1 w-full" type="number" min="0" max="100" value={precision} onChange={(event) => setPrecision(Number(event.target.value))} /><span className="text-xs text-[var(--muted)]">Rounded half-up. Repeating cycle detection is limited to 1,000 digits.</span></label>}
    {action === "roman" && <label className="block text-sm">Conversion direction<select aria-label="Conversion direction" className="input mt-1 w-full" value={direction} onChange={(event) => setDirection(event.target.value as "integerToRoman" | "romanToInteger")}><option value="integerToRoman">Integer to Roman numeral</option><option value="romanToInteger">Roman numeral to integer</option></select><span className="text-xs text-[var(--muted)]">Canonical values from I (1) to MMMCMXCIX (3,999); there is no standard zero or negative form.</span></label>}
    {action === "cmyk" && <p className="text-xs text-[var(--muted)]">Uses R=255(1−C)(1−K), G=255(1−M)(1−K), B=255(1−Y)(1−K). This mathematical conversion is not ICC-profile-managed.</p>}
    {action === "xmlYaml" && <p className="text-xs text-[var(--muted)]">Mapping: attributes use @name, repeated child elements become arrays, and text maps to a scalar or #text. Mixed text and element content is rejected. DTD and entity declarations are blocked.</p>}
    <div className="flex flex-wrap gap-2"><button type="button" className="btn btn-primary px-5 py-2.5 text-sm" disabled={!input || busy} onClick={process}>Convert</button><button type="button" className="btn btn-ghost px-4 py-2.5 text-sm" onClick={clear}>Reset</button></div>
  </div>
  {progress && <div className="card p-4" aria-live="polite">{progress.msg}</div>}
  {preview && <div className="card space-y-3 p-4"><SectionLabel>Conversion preview</SectionLabel><textarea aria-label="Conversion preview" className="input min-h-40 w-full font-mono text-xs" readOnly value={preview} /><button type="button" className="btn btn-secondary px-4 py-2 text-sm" onClick={() => void navigator.clipboard.writeText(preview).then(() => toast("Copied result to clipboard.")).catch(() => toast("Clipboard access is unavailable; download the result instead."))}>Copy result</button></div>}
  {result && <ResultCard preview={false} blob={result.blob} filename={result.name} meta={result.meta} onReset={clear} />}
  </div>;
}

const make = (title: string, action: Action) => function Tool() { return <ConverterPanel title={title} action={action} />; };
export const CmykToRgbConverterTool = make("CMYK to RGB Converter", "cmyk");
export const FractionToDecimalConverterTool = make("Fraction to Decimal Converter", "fraction");
export const RomanNumeralConverterTool = make("Roman Numeral Converter", "roman");
export const CsvToSqlInsertConverterTool = make("CSV to SQL INSERT Converter", "csvSql");
export const XmlToYamlConverterTool = make("XML to YAML Converter", "xmlYaml");
