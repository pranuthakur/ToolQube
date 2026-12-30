"use client";

import { useState, useMemo, useCallback, useEffect } from "react";
import { loadPapa } from "@/lib/lazy-deps";
import { Copy, Check, Download, Eraser, UploadCloud, AlertTriangle } from "lucide-react";
import { toast } from "@/lib/toast";
import { cn, downloadBlob } from "@/lib/utils";
import { SectionLabel } from "./shared";

const DELIMITERS = [
  { key: ",", label: "Comma ," },
  { key: ";", label: "Semicolon ;" },
  { key: "\t", label: "Tab ⇥" },
] as const;

/** Flatten a JSON value for CSV: primitives pass through, objects/arrays → compact JSON. */
function cellValue(v: unknown): string {
  if (v === null || v === undefined) return "";
  if (typeof v === "object") return JSON.stringify(v);
  return String(v);
}

interface Parsed {
  rows: Record<string, string>[];
  columns: string[];
  primitive: boolean; // array of non-objects → single "value" column
}

function parseJson(text: string): Parsed {
  const data: unknown = JSON.parse(text);
  let arr: unknown[];
  if (Array.isArray(data)) arr = data;
  else if (data && typeof data === "object") arr = [data];
  else throw new Error("Expected a JSON array of objects (or a single object).");

  const isObj = arr.every((r) => r && typeof r === "object" && !Array.isArray(r));
  if (!isObj) {
    // primitives / mixed → single "value" column
    return {
      rows: arr.map((v) => ({ value: cellValue(v) })),
      columns: ["value"],
      primitive: true,
    };
  }
  // union of keys in first-seen order
  const cols: string[] = [];
  const seen = new Set<string>();
  for (const r of arr as Record<string, unknown>[]) {
    for (const k of Object.keys(r)) {
      if (!seen.has(k)) { seen.add(k); cols.push(k); }
    }
  }
  return {
    rows: (arr as Record<string, unknown>[]).map((r) => {
      const o: Record<string, string> = {};
      for (const c of cols) o[c] = cellValue(r[c]);
      return o;
    }),
    columns: cols,
    primitive: false,
  };
}

export function JsonToCsvTool() {
  const [text, setText] = useState("");
  const [delim, setDelim] = useState<string>(",");
  const [selected, setSelected] = useState<Set<string> | null>(null); // null = all
  const [copied, setCopied] = useState(false);
  const [fileName, setFileName] = useState("");

  const { parsed, error } = useMemo(() => {
    if (!text.trim()) return { parsed: null, error: null };
    try {
      return { parsed: parseJson(text), error: null };
    } catch (e) {
      return {
        parsed: null,
        error: e instanceof SyntaxError ? `Invalid JSON: ${e.message}` : e instanceof Error ? e.message : "Parse failed",
      };
    }
  }, [text]);

  const columns = parsed?.columns ?? [];
  const activeCols = useMemo(() => {
    if (!parsed) return [];
    return selected ? columns.filter((c) => selected.has(c)) : columns;
  }, [parsed, columns, selected]);

  const [csv, setCsv] = useState("");
  useEffect(() => {
    if (!parsed || !parsed.rows.length || !activeCols.length) { setCsv(""); return; }
    let cancelled = false;
    void loadPapa().then(({ default: Papa }) => {
      if (!cancelled) setCsv(Papa.unparse(parsed.rows, { columns: activeCols, delimiter: delim, header: true }));
    });
    return () => { cancelled = true; };
  }, [parsed, activeCols, delim]);

  // reset column selection when data changes
  const onText = useCallback((v: string) => {
    setText(v);
    setFileName("");
    setSelected(null);
  }, []);

  const loadFile = useCallback(async (files: File[]) => {
    const f = files[0];
    if (!f) return;
    if (!/\.json$/i.test(f.name) && f.type !== "application/json") {
      toast("⚠ Please choose a .json file.");
      return;
    }
    try {
      onText(await f.text());
      setFileName(f.name);
    } catch {
      toast("⚠ Could not read that file.");
    }
  }, [onText]);

  const toggleCol = (c: string) => {
    setSelected((s) => {
      const base = s ?? new Set(columns);
      const next = new Set(base);
      if (next.has(c)) next.delete(c); else next.add(c);
      return next.size === columns.length ? null : next;
    });
  };

  const copyCsv = async () => {
    try {
      await navigator.clipboard.writeText(csv);
      setCopied(true);
      toast("📋 CSV copied.");
      setTimeout(() => setCopied(false), 1500);
    } catch {
      toast("⚠ Clipboard isn't available in this browser.");
    }
  };

  const download = () => {
    const name = (fileName || "data").replace(/\.json$/i, "");
    downloadBlob(new Blob([csv], { type: "text/csv" }), `${name}.csv`);
    toast("⬇ Downloaded .csv");
  };

  return (
    <div className="space-y-6">
      <div className="card space-y-4 p-5">
        <div className="flex flex-wrap items-end gap-4">
          <div>
            <SectionLabel>Delimiter</SectionLabel>
            <select className="input" value={delim} onChange={(e) => setDelim(e.target.value)} aria-label="Delimiter">
              {DELIMITERS.map((d) => <option key={d.key} value={d.key}>{d.label}</option>)}
            </select>
          </div>
          <div className="ml-auto flex gap-2">
            <label className="btn btn-soft cursor-pointer px-4 py-2 text-xs">
              <UploadCloud size={14} className="mr-1 inline" /> Load .json
              <input
                type="file"
                accept=".json,application/json"
                className="hidden"
                onChange={(e) => { const f = e.target.files?.[0]; if (f) void loadFile([f]); e.target.value = ""; }}
              />
            </label>
            <button type="button" className="btn btn-ghost px-4 py-2 text-xs" onClick={() => onText("")} disabled={!text}>
              <Eraser size={14} className="mr-1 inline" /> Clear
            </button>
          </div>
        </div>
        <textarea
          className="input min-h-[160px] w-full resize-y font-mono text-sm leading-relaxed"
          value={text}
          onChange={(e) => onText(e.target.value)}
          placeholder={'Paste a JSON array of objects…\n\n[{"name":"Alice","age":30},{"name":"Bob","city":"Paris"}]'}
          spellCheck={false}
          aria-label="JSON input"
        />
        {error && (
          <p className="flex items-center gap-1.5 text-xs text-red-600 dark:text-red-400">
            <AlertTriangle size={13} /> {error}
          </p>
        )}
      </div>

      {parsed && (
        <div className="card space-y-4 p-5">
          <div className="flex flex-wrap items-center gap-3">
            <SectionLabel>CSV output</SectionLabel>
            <span className="text-xs text-[var(--muted)]">
              {parsed.rows.length.toLocaleString()} rows × {activeCols.length} columns
              {parsed.primitive && " · primitive array (single column)"}
            </span>
            <span className="ml-auto flex gap-2">
              <button type="button" className="btn btn-soft px-4 py-2 text-xs" onClick={copyCsv} disabled={!csv}>
                {copied ? <Check size={14} className="mr-1 inline" /> : <Copy size={14} className="mr-1 inline" />}
                {copied ? "Copied" : "Copy CSV"}
              </button>
              <button type="button" className="btn btn-primary px-4 py-2 text-xs" onClick={download} disabled={!csv}>
                <Download size={14} className="mr-1 inline" /> Download .csv
              </button>
            </span>
          </div>

          {/* column selection */}
          <div>
            <SectionLabel>Columns</SectionLabel>
            <div className="flex flex-wrap gap-1.5">
              {columns.map((c) => {
                const on = selected ? selected.has(c) : true;
                return (
                  <button
                    key={c}
                    type="button"
                    onClick={() => toggleCol(c)}
                    aria-pressed={on}
                    className={cn("btn px-2.5 py-1 font-mono text-[11px]", on ? "btn-primary" : "btn-soft opacity-50")}
                  >
                    {c}
                  </button>
                );
              })}
            </div>
          </div>

          {/* preview table */}
          <div className="overflow-auto rounded-lg border border-[var(--line)]">
            <table className="w-full border-collapse text-xs">
              <thead>
                <tr className="bg-[var(--surface)]">
                  {activeCols.map((c) => (
                    <th key={c} className="border-b border-[var(--line)] px-3 py-2 text-left font-semibold">{c}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {parsed.rows.slice(0, 8).map((r, ri) => (
                  <tr key={ri} className={cn(ri % 2 === 1 && "bg-[var(--surface)]")}>
                    {activeCols.map((c) => (
                      <td key={c} className="max-w-56 truncate border-b border-[var(--line)] px-3 py-1.5">{r[c]}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
            {parsed.rows.length > 8 && (
              <p className="px-3 py-2 text-xs text-[var(--muted)]">…and {parsed.rows.length - 8} more rows</p>
            )}
          </div>

          <div>
            <SectionLabel>Generated CSV</SectionLabel>
            <textarea
              readOnly
              className="input min-h-[160px] w-full resize-y bg-[var(--surface)] font-mono text-xs leading-relaxed"
              value={csv}
              aria-label="CSV output"
            />
          </div>
          <p className="text-xs text-[var(--muted)]">
            Nested objects and arrays are serialized as compact JSON inside the cell
            (e.g. <code>{"{\"a\":1}"}</code>); PapaParse handles quoting, so commas,
            quotes and newlines inside values stay safe. Missing keys become empty cells.
          </p>
        </div>
      )}
    </div>
  );
}
