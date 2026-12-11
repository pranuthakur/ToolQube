"use client";

import { useMemo, useState } from "react";
import { Copy, Check, Eraser, Download } from "lucide-react";
import { toast } from "@/lib/toast";
import { SectionLabel } from "./shared";
import { cn } from "@/lib/utils";

async function copyText(text: string, okMsg = "📋 Copied to clipboard.") {
  try {
    await navigator.clipboard.writeText(text);
    toast(okMsg);
  } catch {
    toast("⚠ Clipboard isn't available in this browser.");
  }
}

function useCopied(): [boolean, (t: string, msg?: string) => void] {
  const [copied, setCopied] = useState(false);
  const copy = async (t: string, msg?: string) => {
    await copyText(t, msg);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };
  return [copied, copy];
}

function SourceArea({ value, onChange, label, placeholder }: {
  value: string; onChange: (v: string) => void; label: string; placeholder?: string;
}) {
  return (
    <div>
      <SectionLabel>{label}</SectionLabel>
      <textarea
        className="input min-h-[220px] w-full resize-y font-mono text-sm leading-relaxed"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        spellCheck={false}
        aria-label={label}
      />
    </div>
  );
}

function downloadText(name: string, text: string, type = "application/json") {
  const blob = new Blob([text], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  URL.revokeObjectURL(url);
}

/* ============================================================
   XML → JSON
   ============================================================ */
function xmlToJsonValue(el: Element): unknown {
  const attrs: Record<string, string> = {};
  for (const a of Array.from(el.attributes)) attrs[`@${a.name}`] = a.value;
  const childEls = Array.from(el.children);
  const meaningfulText = (el.textContent ?? "").trim();

  if (childEls.length === 0) {
    const text = (el.textContent ?? "").trim();
    if (Object.keys(attrs).length === 0) return text;
    return { ...attrs, ...(text ? { "#text": text } : {}) };
  }

  const out: Record<string, unknown> = { ...attrs };
  // preserve non-whitespace text mixed with children
  const ownText = Array.from(el.childNodes)
    .filter((n) => n.nodeType === Node.TEXT_NODE)
    .map((n) => n.textContent ?? "")
    .join("")
    .trim();
  if (ownText) out["#text"] = ownText;

  const groups = new Map<string, Element[]>();
  for (const c of childEls) {
    const arr = groups.get(c.localName) ?? [];
    arr.push(c);
    groups.set(c.localName, arr);
  }
  for (const [name, els] of groups) {
    out[name] = els.length === 1 ? xmlToJsonValue(els[0]) : els.map(xmlToJsonValue);
  }
  return out;
}

export function XmlToJsonTool() {
  const [src, setSrc] = useState("");
  const [indent, setIndent] = useState(2);
  const [error, setError] = useState("");
  const [copied, copy] = useCopied();

  const result = useMemo(() => {
    setError("");
    const t = src.trim();
    if (!t) return { json: "", error: "" };
    try {
      const doc = new DOMParser().parseFromString(t, "text/xml");
      const perr = doc.querySelector("parsererror");
      if (perr) {
        const msg = (perr.textContent ?? "Malformed XML").replace(/\s+/g, " ").slice(0, 300);
        setError(`XML parse error: ${msg}`);
        return { json: "", error: msg };
      }
      const root = doc.documentElement;
      if (!root || root.localName === "parsererror") {
        setError("No root element found.");
        return { json: "", error: "empty" };
      }
      const json = JSON.stringify({ [root.localName]: xmlToJsonValue(root) }, null, indent);
      return { json, error: "" };
    } catch (e) {
      const msg = e instanceof Error ? e.message : "Parse failed";
      setError(msg);
      return { json: "", error: msg };
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [src, indent]);

  return (
    <div className="space-y-6">
      <div className="card p-5">
        <SourceArea value={src} onChange={setSrc} label="XML input" placeholder={'<?xml version="1.0"?>\n<root>\n  <item id="1">Hello</item>\n</root>'} />
        <div className="mt-4 flex items-center gap-4">
          <div>
            <SectionLabel>Indent</SectionLabel>
            <select className="input" value={indent} onChange={(e) => setIndent(+e.target.value)} aria-label="JSON indent">
              <option value={0}>Compact</option><option value={2}>2 spaces</option><option value={4}>4 spaces</option>
            </select>
          </div>
          {error && <p className="text-sm text-red-600 dark:text-red-400">⚠ {error}</p>}
        </div>
      </div>
      <div className="card p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <SectionLabel>JSON output</SectionLabel>
          <div className="flex gap-2">
            <button className="btn btn-primary px-4 py-2 text-xs" onClick={() => copy(result.json)} disabled={!result.json}>
              {copied ? <Check size={14} className="mr-1 inline" /> : <Copy size={14} className="mr-1 inline" />}
              {copied ? "Copied" : "Copy JSON"}
            </button>
            <button className="btn btn-ghost px-4 py-2 text-xs" onClick={() => downloadText("output.json", result.json)} disabled={!result.json}>
              <Download size={14} className="mr-1 inline" /> .json
            </button>
            <button className="btn btn-ghost px-4 py-2 text-xs" onClick={() => { setSrc(""); setError(""); }} disabled={!src}>
              <Eraser size={14} className="mr-1 inline" /> Clear
            </button>
          </div>
        </div>
        <pre className="input mt-3 min-h-[220px] max-h-[480px] overflow-auto whitespace-pre-wrap break-words bg-[var(--surface)] p-3 font-mono text-sm leading-relaxed">
          {result.json || <span className="text-[var(--muted)]">JSON appears here…</span>}
        </pre>
        {result.json && (
          <p className="mt-2 text-xs text-[var(--muted)]">
            Attributes become <code className="font-mono">@name</code> keys, repeated elements become arrays, text becomes <code className="font-mono">#text</code> when mixed with attributes/children.
          </p>
        )}
      </div>
    </div>
  );
}

/* ============================================================
   YAML → JSON  (real block-style YAML subset parser)
   ============================================================ */

class YamlError extends Error {
  constructor(msg: string, public line: number) { super(`Line ${line}: ${msg}`); }
}

interface YamlLine { indent: number; content: string; num: number; }

function yamlLines(src: string): YamlLine[] {
  const out: YamlLine[] = [];
  const raw = src.replace(/\r\n?/g, "\n").split("\n");
  for (let i = 0; i < raw.length; i++) {
    const line = raw[i];
    if (/\t/.test(line.slice(0, line.search(/\S/)))) throw new YamlError("Tabs are not allowed for indentation", i + 1);
    // strip comment outside quotes
    let s = line;
    let inS = false, inD = false;
    for (let j = 0; j < s.length; j++) {
      const c = s[j];
      if (c === "'" && !inD) inS = !inS;
      else if (c === '"' && !inS) inD = !inD;
      else if (c === "#" && !inS && !inD && (j === 0 || s[j - 1] === " " || s[j - 1] === "\t")) { s = s.slice(0, j); break; }
    }
    s = s.replace(/\s+$/, "");
    if (!s.trim()) continue;
    if (/^(---|\.\.\.)\s*$/.test(s.trim())) continue;
    const indent = s.length - s.trimStart().length;
    out.push({ indent, content: s.trim(), num: i + 1 });
  }
  return out;
}

function parseScalar(raw: string, line: number): unknown {
  const s = raw.trim();
  if (s === "" ) return null;
  if (s === "~" || s === "null" || s === "Null" || s === "NULL") return null;
  if (s === "true" || s === "True" || s === "TRUE") return true;
  if (s === "false" || s === "False" || s === "FALSE") return false;
  if (/^'.*'$/.test(s) && s.length >= 2) return s.slice(1, -1).replace(/''/g, "'");
  if (/^".*"$/.test(s) && s.length >= 2) {
    try { return JSON.parse(s); } catch { throw new YamlError("Invalid double-quoted string", line); }
  }
  if (/^[-+]?\d+$/.test(s)) return parseInt(s, 10);
  if (/^[-+]?(\d+\.\d*|\.\d+)([eE][-+]?\d+)?$/.test(s)) return parseFloat(s);
  if (/^\[.*\]$/.test(s)) return parseFlow(s.slice(1, -1), line);
  if (/^\{.*\}$/.test(s)) return parseFlowObj(s.slice(1, -1), line);
  return s;
}

function splitFlow(s: string): string[] {
  const out: string[] = [];
  let cur = "", depth = 0, inS = false, inD = false;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === "'" && !inD) inS = !inS;
    else if (c === '"' && !inS) inD = !inD;
    else if (!inS && !inD) {
      if (c === "[" || c === "{") depth++;
      else if (c === "]" || c === "}") depth--;
      else if (c === "," && depth === 0) { out.push(cur); cur = ""; continue; }
    }
    cur += c;
  }
  if (cur.trim()) out.push(cur);
  return out;
}

function parseFlow(inner: string, line: number): unknown[] {
  if (!inner.trim()) return [];
  return splitFlow(inner).map((p) => parseScalar(p, line));
}

function parseFlowObj(inner: string, line: number): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  if (!inner.trim()) return out;
  for (const part of splitFlow(inner)) {
    const idx = part.indexOf(":");
    if (idx < 0) throw new YamlError(`Expected "key: value" in flow mapping`, line);
    out[part.slice(0, idx).trim()] = parseScalar(part.slice(idx + 1), line);
  }
  return out;
}

/** Find ": " key boundary outside quotes/brackets. */
function keyColon(s: string): number {
  let inS = false, inD = false, depth = 0;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === "'" && !inD) inS = !inS;
    else if (c === '"' && !inS) inD = !inD;
    else if (!inS && !inD) {
      if (c === "[" || c === "{") depth++;
      else if (c === "]" || c === "}") depth--;
      else if (c === ":" && depth === 0 && (i === s.length - 1 || s[i + 1] === " ")) return i;
    }
  }
  return -1;
}

function parseYamlBlock(lines: YamlLine[], pos: { i: number }, indent: number, line: number): unknown {
  // decide map vs seq by first content
  const first = lines[pos.i];
  if (first.content.startsWith("- ") || first.content === "-") {
    const arr: unknown[] = [];
    while (pos.i < lines.length && lines[pos.i].indent === indent && (lines[pos.i].content.startsWith("- ") || lines[pos.i].content === "-")) {
      const item = lines[pos.i];
      const rest = item.content === "-" ? "" : item.content.slice(1).trim();
      pos.i++;
      if (rest === "") {
        if (pos.i < lines.length && lines[pos.i].indent > indent) arr.push(parseYamlBlock(lines, pos, lines[pos.i].indent, lines[pos.i].num));
        else arr.push(null);
      } else {
        // inline map entry? "- key: value" possibly with nested block
        const ci = keyColon(rest);
        if (ci > 0) {
          const obj: Record<string, unknown> = {};
          const k = rest.slice(0, ci).trim();
          const v = rest.slice(ci + 1).trim();
          if (v === "") {
            if (pos.i < lines.length && lines[pos.i].indent > indent) obj[k] = parseYamlBlock(lines, pos, lines[pos.i].indent, lines[pos.i].num);
            else obj[k] = null;
          } else {
            obj[k] = parseScalar(v, item.num);
          }
          // additional keys of same map at deeper indent belonging to this item
          while (pos.i < lines.length && lines[pos.i].indent > indent && !lines[pos.i].content.startsWith("- ")) {
            // parse as map continuation at its indent
            const sub = parseYamlBlock(lines, pos, lines[pos.i].indent, lines[pos.i].num);
            if (sub && typeof sub === "object" && !Array.isArray(sub)) Object.assign(obj, sub);
            else break;
          }
          arr.push(obj);
        } else {
          arr.push(parseScalar(rest, item.num));
        }
      }
    }
    return arr;
  }
  // mapping
  const obj: Record<string, unknown> = {};
  while (pos.i < lines.length && lines[pos.i].indent === indent && !lines[pos.i].content.startsWith("- ")) {
    const l = lines[pos.i];
    const ci = keyColon(l.content);
    if (ci <= 0) throw new YamlError(`Expected "key: value"`, l.num);
    const key = l.content.slice(0, ci).trim();
    const keyUnq = /^'(.*)'$/.test(key) ? key.slice(1, -1).replace(/''/g, "'") : /^"(.*)"$/.test(key) ? key.slice(1, -1) : key;
    const v = l.content.slice(ci + 1).trim();
    pos.i++;
    if (v === "") {
      // block scalar | or >
      if (pos.i < lines.length && /^[|>][+-]?\d*$/.test(lines[pos.i].content) && lines[pos.i].indent === indent) {
        const style = lines[pos.i].content[0];
        const headerIndent = lines[pos.i].indent;
        pos.i++;
        const buf: string[] = [];
        const baseIndent = pos.i < lines.length ? lines[pos.i].indent : indent + 1;
        while (pos.i < lines.length && lines[pos.i].indent >= baseIndent && lines[pos.i].indent > headerIndent) {
          buf.push(lines[pos.i].content);
          pos.i++;
        }
        obj[keyUnq] = style === "|" ? buf.join("\n") : buf.join(" ").replace(/\s+/g, " ").trim();
      } else if (pos.i < lines.length && lines[pos.i].indent > indent) {
        obj[keyUnq] = parseYamlBlock(lines, pos, lines[pos.i].indent, lines[pos.i].num);
      } else {
        obj[keyUnq] = null;
      }
    } else {
      obj[keyUnq] = parseScalar(v, l.num);
    }
  }
  return obj;
}

export function parseYaml(src: string): unknown {
  const lines = yamlLines(src);
  if (!lines.length) throw new YamlError("Empty document", 1);
  const pos = { i: 0 };
  const result = parseYamlBlock(lines, pos, lines[0].indent, lines[0].num);
  if (pos.i < lines.length) {
    // trailing content at shallower indent than expected — try wrapping in array of docs? treat as error
    throw new YamlError("Unexpected indentation", lines[pos.i].num);
  }
  return result;
}

export function YamlToJsonTool() {
  const [src, setSrc] = useState("");
  const [indent, setIndent] = useState(2);
  const [copied, copy] = useCopied();

  const { json, error } = useMemo(() => {
    const t = src.trim();
    if (!t) return { json: "", error: "" };
    try {
      const data = parseYaml(t);
      return { json: JSON.stringify(data, null, indent), error: "" };
    } catch (e) {
      return { json: "", error: e instanceof YamlError || e instanceof Error ? e.message : "Parse failed" };
    }
  }, [src, indent]);

  return (
    <div className="space-y-6">
      <div className="card p-5">
        <SourceArea value={src} onChange={setSrc} label="YAML input" placeholder={"name: ToolQube\nversion: 1\ntags:\n  - pdf\n  - tools\nmeta:\n  stable: true\n  score: 4.5"} />
        <div className="mt-4 flex items-center gap-4">
          <div>
            <SectionLabel>Indent</SectionLabel>
            <select className="input" value={indent} onChange={(e) => setIndent(+e.target.value)} aria-label="JSON indent">
              <option value={0}>Compact</option><option value={2}>2 spaces</option><option value={4}>4 spaces</option>
            </select>
          </div>
          {error && <p className="text-sm text-red-600 dark:text-red-400">⚠ {error}</p>}
        </div>
        <p className="mt-3 text-xs text-[var(--muted)]">
          Supports block mappings, sequences, nested indentation, quoted strings, numbers, booleans, nulls, flow <code className="font-mono">[a, b]</code>/<code className="font-mono">{"{k: v}"}</code> collections and <code className="font-mono">|</code>/<code className="font-mono">&gt;</code> block scalars.
        </p>
      </div>
      <div className="card p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <SectionLabel>JSON output</SectionLabel>
          <div className="flex gap-2">
            <button className={cn("btn px-4 py-2 text-xs", "btn-primary")} onClick={() => copy(json)} disabled={!json}>
              {copied ? <Check size={14} className="mr-1 inline" /> : <Copy size={14} className="mr-1 inline" />}
              {copied ? "Copied" : "Copy JSON"}
            </button>
            <button className="btn btn-ghost px-4 py-2 text-xs" onClick={() => downloadText("output.json", json)} disabled={!json}>
              <Download size={14} className="mr-1 inline" /> .json
            </button>
            <button className="btn btn-ghost px-4 py-2 text-xs" onClick={() => setSrc("")} disabled={!src}>
              <Eraser size={14} className="mr-1 inline" /> Clear
            </button>
          </div>
        </div>
        <pre className="input mt-3 min-h-[220px] max-h-[480px] overflow-auto whitespace-pre-wrap break-words bg-[var(--surface)] p-3 font-mono text-sm leading-relaxed">
          {json || <span className="text-[var(--muted)]">JSON appears here…</span>}
        </pre>
      </div>
    </div>
  );
}
