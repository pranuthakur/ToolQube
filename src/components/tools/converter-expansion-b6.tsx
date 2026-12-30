"use client";

import { useState } from "react";
import { loadToml } from "@/lib/lazy-deps";
import { ResultCard } from "@/components/result-card";
import { toast } from "@/lib/toast";
import { SectionLabel, useProcessor } from "./shared";

const MAX_CONVERTER_INPUT = 1_000_000;
function csvCell(value: string | number) { return `"${String(value).replaceAll('"', '""')}"`; }
function csv(headers: string[], rows: Array<Array<string | number>>) { return [headers.map(csvCell).join(","), ...rows.map((row) => row.map(csvCell).join(","))].join("\r\n"); }
async function copyText(text: string) {
  try { await navigator.clipboard.writeText(text); toast("Copied output to the clipboard."); }
  catch { toast("Clipboard access is unavailable in this browser."); }
}
function ConverterArea({ value, onChange, label = "Input data", placeholder, type = "text" }: { value: string; onChange: (v: string) => void; label?: string; placeholder: string; type?: string }) {
  return <div><SectionLabel>{label}</SectionLabel>{type === "text" ? <textarea aria-label={label} maxLength={MAX_CONVERTER_INPUT} className="input min-h-[220px] w-full resize-y font-mono text-sm leading-relaxed" value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} spellCheck={false} /> : <input aria-label={label} className="input w-full font-mono" value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} />}</div>;
}
function OutputActions({ result, onReset }: { result: { blob: Blob; name: string; meta: string } | null; onReset: () => void }) {
  return result ? <ResultCard preview={false} blob={result.blob} filename={result.name} meta={result.meta} onReset={onReset} /> : null;
}
function validXmlCodePoint(point: number) { return point === 0x9 || point === 0xa || point === 0xd || point >= 0x20 && point <= 0xd7ff || point >= 0xe000 && point <= 0xfffd || point >= 0x10000 && point <= 0x10ffff; }
function assertXmlCharacters(value: string) { for (const char of value) if (!validXmlCodePoint(char.codePointAt(0)!)) throw new Error("The JSON contains a control character that XML 1.0 cannot represent."); }
function escapeXml(value: string) { assertXmlCharacters(value); return value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;").replaceAll("'", "&apos;"); }
function xmlName(value: string) { return /^[A-Za-z_][A-Za-z0-9._-]*$/.test(value) && !/^xml/i.test(value); }
function jsonToXml(value: unknown, root: string, indexedArrays: boolean) {
  if (!xmlName(root)) throw new Error("Root element must be an ASCII XML name, such as root or catalog.");
  let nodes = 0;
  const emit = (tag: string, item: unknown, depth: number, extra = ""): string => {
    if (depth > 64) throw new Error("JSON nesting deeper than 64 levels is not supported.");
    if (++nodes > 100_000) throw new Error("Conversion is limited to 100,000 JSON values.");
    const indent = "  ".repeat(depth), attrs = extra ? ` ${extra}` : "";
    if (item === null) return `${indent}<${tag} type="null"${attrs} />`;
    if (Array.isArray(item)) {
      if (!item.length) return `${indent}<${tag} type="array"${attrs} />`;
      const children = item.map((child, i) => emit("item", child, depth + 1, indexedArrays ? `index="${i}"` : "")).join("\n");
      return `${indent}<${tag} type="array"${attrs}>\n${children}\n${indent}</${tag}>`;
    }
    if (typeof item === "object") {
      const entries = Object.entries(item as Record<string, unknown>);
      if (!entries.length) return `${indent}<${tag} type="object"${attrs} />`;
      const children = entries.map(([key, child]) => {
        const safeKey = xmlName(key), childTag = safeKey ? key : "item", keyAttr = safeKey ? "" : ` key="${escapeXml(key)}"`;
        return emit(childTag, child, depth + 1, keyAttr);
      }).join("\n");
      return `${indent}<${tag} type="object"${attrs}>\n${children}\n${indent}</${tag}>`;
    }
    const kind = typeof item, text = escapeXml(String(item));
    return `${indent}<${tag} type="${kind}"${attrs}>${text}</${tag}>`;
  };
  return `<?xml version="1.0" encoding="UTF-8"?>\n${emit(root, value, 0)}`;
}

export function JsonToXmlTool() {
  const [text, setText] = useState(""), [root, setRoot] = useState("root"), [indexed, setIndexed] = useState(false), [output, setOutput] = useState("");
  const { progress, result, setResult, busy, run, reset } = useProcessor();
  const process = () => run(async (setP) => {
    if (!text.trim()) throw new Error("Enter JSON to convert.");
    if (text.length > MAX_CONVERTER_INPUT) throw new Error("JSON input is limited to 1,000,000 characters.");
    let data: unknown; try { data = JSON.parse(text); } catch (e) { throw new Error(e instanceof Error ? `Invalid JSON: ${e.message}` : "Invalid JSON syntax."); }
    const xml = jsonToXml(data, root.trim(), indexed); setOutput(xml);
    setResult({ blob: new Blob([xml], { type: "application/xml;charset=utf-8" }), name: "converted.xml", meta: `${root.trim()} root element · JSON primitive types and arrays are marked explicitly` }); setP(100);
  });
  const clear = () => { setText(""); setOutput(""); reset(); };
  return <div className="space-y-5"><div className="card space-y-4 p-5"><ConverterArea value={text} onChange={(v) => { setText(v); setOutput(""); reset(); }} placeholder={'Paste JSON…\n{"name":"Ada","items":[1,2]}'} /><div className="grid gap-3 sm:grid-cols-2"><label className="block text-sm">XML root element<input aria-label="XML root element" className="input mt-1 w-full" maxLength={80} value={root} onChange={(e) => setRoot(e.target.value)} /></label><label className="flex items-center gap-2 self-end pb-2 text-sm"><input type="checkbox" checked={indexed} onChange={(e) => setIndexed(e.target.checked)} className="h-4 w-4 accent-[var(--primary)]" />Add zero-based indexes to array items</label></div><p className="text-xs text-[var(--muted)]">Object keys that are not ASCII XML names are stored on an <code>item</code> element as an escaped <code>key</code> attribute. JSON types are identified with <code>type</code> attributes; output is XML 1.0.</p><div className="flex flex-wrap gap-2"><button className="btn btn-primary px-5 py-2.5 text-sm" disabled={!text.trim() || busy} onClick={process}>Convert JSON to XML</button><button className="btn btn-ghost px-4 py-2.5 text-sm" disabled={!text && !result} onClick={clear}>Clear</button></div></div>{progress && <div className="card p-4" aria-live="polite"><p className="text-sm">{progress.msg}</p></div>}{output && <div className="card space-y-3 p-4" aria-live="polite"><div className="flex items-center justify-between gap-3"><SectionLabel>XML preview</SectionLabel><button className="btn btn-soft px-3 py-1.5 text-xs" onClick={() => copyText(output)}>Copy output</button></div><pre className="max-h-96 overflow-auto whitespace-pre-wrap break-words rounded-lg border border-[var(--line)] bg-[var(--elevated)] p-3 font-mono text-xs">{output}</pre></div>}<OutputActions result={result} onReset={clear} /></div>;
}

export function TomlToJsonTool() {
  const [text, setText] = useState(""), [output, setOutput] = useState("");
  const { progress, result, setResult, busy, run, reset } = useProcessor();
  const process = () => run(async (setP) => {
    if (!text.trim()) throw new Error("Enter TOML to convert.");
    if (text.length > MAX_CONVERTER_INPUT) throw new Error("TOML input is limited to 1,000,000 characters.");
    const { parse: parseToml } = await loadToml();
    let parsed: unknown;
    try { parsed = parseToml(text, { unsafeKeyBehaviour: "throw", integersAsBigInt: "asNeeded" }); }
    catch (e) { throw new Error(e instanceof Error ? `Invalid TOML: ${e.message}` : "Invalid TOML syntax."); }
    const json = JSON.stringify(parsed, (_key, value: unknown) => typeof value === "bigint" ? value.toString() : value, 2);
    setOutput(json); setResult({ blob: new Blob([json], { type: "application/json;charset=utf-8" }), name: "converted.json", meta: "TOML 1.1 parsed with unsafe-key rejection · integers beyond JavaScript’s safe range become decimal strings in JSON" }); setP(100);
  });
  const clear = () => { setText(""); setOutput(""); reset(); };
  return <div className="space-y-5"><div className="card space-y-4 p-5"><ConverterArea value={text} onChange={(v) => { setText(v); setOutput(""); reset(); }} placeholder={'Paste TOML…\ntitle = "Example"\n[owner]\nname = "Ada"'} /><p className="text-xs text-[var(--muted)]">Uses a TOML 1.1 parser. Potential prototype-sensitive keys are rejected. Large TOML integers are preserved as decimal strings because JSON has no BigInt type; TOML date/time values serialize as ISO strings.</p><div className="flex flex-wrap gap-2"><button className="btn btn-primary px-5 py-2.5 text-sm" disabled={!text.trim() || busy} onClick={process}>Convert TOML to JSON</button><button className="btn btn-ghost px-4 py-2.5 text-sm" disabled={!text && !result} onClick={clear}>Clear</button></div></div>{progress && <div className="card p-4" aria-live="polite"><p className="text-sm">{progress.msg}</p></div>}{output && <div className="card space-y-3 p-4" aria-live="polite"><div className="flex items-center justify-between gap-3"><SectionLabel>JSON preview</SectionLabel><button className="btn btn-soft px-3 py-1.5 text-xs" onClick={() => copyText(output)}>Copy output</button></div><pre className="max-h-96 overflow-auto whitespace-pre-wrap break-words rounded-lg border border-[var(--line)] bg-[var(--elevated)] p-3 font-mono text-xs">{output}</pre></div>}<OutputActions result={result} onReset={clear} /></div>;
}

function timezoneString(date: Date, zone: string) {
  const timeZone = zone === "local" ? undefined : zone === "UTC" ? "UTC" : zone;
  return new Intl.DateTimeFormat("en-US", { year: "numeric", month: "short", day: "numeric", hour: "numeric", minute: "2-digit", second: "2-digit", timeZone, timeZoneName: "short" }).format(date);
}
export function UnixTimestampConverterTool() {
  const [value, setValue] = useState("0"), [unit, setUnit] = useState<"seconds" | "milliseconds">("seconds"), [zone, setZone] = useState("UTC"), [customZone, setCustomZone] = useState("America/New_York"), [output, setOutput] = useState("");
  const { progress, result, setResult, busy, run, reset } = useProcessor();
  const process = () => run(async (setP) => {
    const number = Number(value.trim());
    if (!value.trim() || !Number.isFinite(number)) throw new Error("Enter a finite Unix timestamp.");
    const ms = unit === "seconds" ? number * 1000 : number;
    if (!Number.isFinite(ms) || Math.abs(ms) > 8.64e15) throw new Error("Timestamp is outside the supported JavaScript Date range.");
    const date = new Date(ms); if (Number.isNaN(date.getTime())) throw new Error("Timestamp could not be converted to a date.");
    const timeZone = zone === "custom" ? customZone.trim() : zone;
    let readable: string; try { readable = timezoneString(date, timeZone); } catch { throw new Error("Enter a valid IANA timezone, such as Europe/Paris."); }
    const unix = { input: value.trim(), inputUnit: unit, unixSeconds: ms / 1000, unixMilliseconds: ms, isoUtc: date.toISOString(), readable, timezone: zone === "local" ? Intl.DateTimeFormat().resolvedOptions().timeZone : timeZone };
    const json = JSON.stringify(unix, null, 2); setOutput(json);
    setResult({ blob: new Blob([json], { type: "application/json;charset=utf-8" }), name: "unix-timestamp-conversion.json", meta: `${unix.isoUtc} · displayed in ${unix.timezone}` }); setP(100);
  });
  const clear = () => { setValue(""); setOutput(""); reset(); };
  return <div className="space-y-5"><div className="card space-y-4 p-5"><div className="grid gap-3 sm:grid-cols-2"><ConverterArea value={value} onChange={(v) => { setValue(v); setOutput(""); reset(); }} label="Unix timestamp" placeholder="e.g. 1735689600" type="input" /><label className="block text-sm">Timestamp unit<select aria-label="Timestamp unit" className="input mt-1 w-full" value={unit} onChange={(e) => setUnit(e.target.value as typeof unit)}><option value="seconds">Seconds</option><option value="milliseconds">Milliseconds</option></select></label><label className="block text-sm">Display timezone<select aria-label="Display timezone" className="input mt-1 w-full" value={zone} onChange={(e) => setZone(e.target.value)}><option value="UTC">UTC</option><option value="local">Local device timezone</option><option value="custom">IANA timezone</option></select></label>{zone === "custom" && <label className="block text-sm">IANA timezone<input aria-label="IANA timezone" className="input mt-1 w-full" value={customZone} onChange={(e) => setCustomZone(e.target.value)} placeholder="Europe/Paris" /></label>}</div><p className="text-xs text-[var(--muted)]">Converts using JavaScript Date range limits (±8.64×10¹⁵ milliseconds). Readable dates use your selected timezone; ISO output is always UTC.</p><div className="flex flex-wrap gap-2"><button className="btn btn-primary px-5 py-2.5 text-sm" disabled={!value.trim() || busy} onClick={process}>Convert timestamp</button><button className="btn btn-ghost px-4 py-2.5 text-sm" disabled={!value && !result} onClick={clear}>Clear</button></div></div>{progress && <div className="card p-4" aria-live="polite"><p className="text-sm">{progress.msg}</p></div>}{output && <div className="card space-y-3 p-4" aria-live="polite"><div className="flex items-center justify-between gap-3"><SectionLabel>Date and timestamp values</SectionLabel><button className="btn btn-soft px-3 py-1.5 text-xs" onClick={() => copyText(output)}>Copy output</button></div><pre className="overflow-auto whitespace-pre-wrap rounded-lg border border-[var(--line)] bg-[var(--elevated)] p-3 font-mono text-sm">{output}</pre></div>}<OutputActions result={result} onReset={clear} /></div>;
}

function parseBaseInteger(input: string, base: number) {
  if (!Number.isInteger(base) || base < 2 || base > 36) throw new Error("Base must be a whole number from 2 to 36.");
  const raw = input.trim();
  if (!raw || raw.length > 4096) throw new Error("Enter an integer with 1–4,096 digits.");
  if (!/^[+-]?[0-9a-z]+(?:_[0-9a-z]+)*$/i.test(raw)) throw new Error("Use digits and optional single underscores between digits.");
  let digits = raw.replaceAll("_", ""), sign = BigInt(1);
  if (digits[0] === "-" || digits[0] === "+") { if (digits[0] === "-") sign = BigInt(-1); digits = digits.slice(1); }
  const prefix = base === 16 ? /^0x/i : base === 8 ? /^0o/i : base === 2 ? /^0b/i : null;
  if (prefix?.test(digits)) digits = digits.slice(2);
  if (!digits) throw new Error("Enter at least one digit.");
  let result = BigInt(0);
  for (const char of digits.toUpperCase()) {
    const point = char.codePointAt(0)!; const digit = point >= 48 && point <= 57 ? point - 48 : point - 65 + 10;
    if (digit < 0 || digit >= base) throw new Error(`Digit ${char} is not valid in base ${base}.`);
    result = result * BigInt(base) + BigInt(digit);
  }
  return result * sign;
}
export function NumberBaseConverterTool() {
  const [value, setValue] = useState("255"), [inputBase, setInputBase] = useState(10), [customBase, setCustomBase] = useState(36), [output, setOutput] = useState<Array<[string, string]>>([]);
  const { progress, result, setResult, busy, run, reset } = useProcessor();
  const process = () => run(async (setP) => {
    const integer = parseBaseInteger(value, inputBase);
    if (!Number.isInteger(customBase) || customBase < 2 || customBase > 36) throw new Error("Custom output base must be a whole number from 2 to 36.");
    const bases: Array<[string, number]> = [["Binary", 2], ["Octal", 8], ["Decimal", 10], ["Hexadecimal", 16], [`Base ${customBase}`, customBase]];
    const entries = bases.map(([label, base]) => [label, integer.toString(base).toUpperCase()] as [string, string]);
    const body = csv(["representation", "value"], entries); setOutput(entries); setResult({ blob: new Blob([body], { type: "text/csv;charset=utf-8" }), name: "number-base-conversions.csv", meta: `Exact BigInt conversion · output shown for bases 2, 8, 10, 16 and ${customBase}` }); setP(100);
  });
  const clear = () => { setValue(""); setOutput([]); reset(); };
  const body = csv(["representation", "value"], output);
  return <div className="space-y-5"><div className="card space-y-4 p-5"><ConverterArea value={value} onChange={(v) => { setValue(v); setOutput([]); reset(); }} label="Integer to convert" placeholder="e.g. -255 or 0xFF" type="input" /><div className="grid gap-3 sm:grid-cols-2"><label className="block text-sm">Input base<input aria-label="Input base" className="input mt-1 w-full" type="number" min={2} max={36} step={1} value={inputBase} onChange={(e) => setInputBase(Number(e.target.value))} /></label><label className="block text-sm">Custom output base<input aria-label="Custom output base" className="input mt-1 w-full" type="number" min={2} max={36} step={1} value={customBase} onChange={(e) => setCustomBase(Number(e.target.value))} /></label></div><p className="text-xs text-[var(--muted)]">Supports binary, octal, decimal, hexadecimal and custom bases 2–36 using BigInt, including negative values. Up to 4,096 digits are accepted.</p><div className="flex flex-wrap gap-2"><button className="btn btn-primary px-5 py-2.5 text-sm" disabled={!value.trim() || busy} onClick={process}>Convert number bases</button><button className="btn btn-ghost px-4 py-2.5 text-sm" disabled={!value && !result} onClick={clear}>Clear</button></div></div>{progress && <div className="card p-4" aria-live="polite"><p className="text-sm">{progress.msg}</p></div>}{output.length > 0 && <div className="card space-y-3 p-4" aria-live="polite"><div className="flex items-center justify-between gap-3"><SectionLabel>Base conversions</SectionLabel><button className="btn btn-soft px-3 py-1.5 text-xs" onClick={() => copyText(body)}>Copy results</button></div><table className="w-full text-left text-sm"><tbody>{output.map(([label, digits]) => <tr key={label}><th className="border-b border-[var(--line)] p-2">{label}</th><td className="break-all border-b border-[var(--line)] p-2 font-mono">{digits}</td></tr>)}</tbody></table></div>}<OutputActions result={result} onReset={clear} /></div>;
}
