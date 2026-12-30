"use client";

import { useState, useMemo, useCallback, useEffect } from "react";
import { loadPapa } from "@/lib/lazy-deps";
import { Copy, Check, Download, Eraser, UploadCloud, AlertTriangle } from "lucide-react";
import { toast } from "@/lib/toast";
import { cn, downloadBlob } from "@/lib/utils";
import { SectionLabel } from "./shared";

const DELIMITERS = [
  { key: "auto", label: "Auto-detect" },
  { key: ",", label: "Comma ," },
  { key: ";", label: "Semicolon ;" },
  { key: "\t", label: "Tab ⇥" },
] as const;

interface Parsed {
  rows: string[][];
  fields: string[] | null;
  errors: string[];
  delimiter: string;
}

function uniqueHeaders(fields: string[]): string[] {
  const seen = new Map<string, number>();
  return fields.map((f, i) => {
    const base = f.trim() || `column_${i + 1}`;
    const n = (seen.get(base) ?? 0) + 1;
    seen.set(base, n);
    return n === 1 ? base : `${base}_${n}`;
  });
}

function parseCsv(text: string, delim: string, headers: boolean, Papa: typeof import("papaparse")): Parsed {
  const res = Papa.parse<string[]>(text, {
    delimiter: delim === "auto" ? "" : delim,
    header: false,
    skipEmptyLines: "greedy",
    transformHeader: undefined,
  });
  const raw = res.data.filter((r) => r.some((c) => String(c).trim() !== ""));
  const errors = (res.errors ?? []).slice(0, 5).map((e) => `Row ${e.row ?? "?"}: ${e.message}`);
  if (!raw.length) return { rows: [], fields: null, errors, delimiter: res.meta.delimiter ?? "," };

  const width = Math.max(...raw.map((r) => r.length));
  const rows = raw.map((r) => Array.from({ length: width }, (_, i) => String(r[i] ?? "")));

  if (headers) {
    const fields = uniqueHeaders(rows[0]);
    return { rows: rows.slice(1), fields, errors, delimiter: res.meta.delimiter ?? "," };
  }
  return { rows, fields: null, errors, delimiter: res.meta.delimiter ?? "," };
}

function toJson(parsed: Parsed, headers: boolean): string {
  if (headers && parsed.fields) {
    return JSON.stringify(
      parsed.rows.map((r) => {
        const o: Record<string, string> = {};
        parsed.fields!.forEach((f, i) => { o[f] = r[i] ?? ""; });
        return o;
      }),
      null,
      2
    );
  }
  return JSON.stringify(parsed.rows, null, 2);
}

export function CsvToJsonTool() {
  const [text, setText] = useState("");
  const [delim, setDelim] = useState<string>("auto");
  const [headers, setHeaders] = useState(true);
  const [copied, setCopied] = useState(false);
  const [fileName, setFileName] = useState("");

  const [parsed, setParsed] = useState<Parsed | null>(null);
  useEffect(() => {
    if (!text.trim()) { setParsed(null); return; }
    let cancelled = false;
    void loadPapa().then(({ default: Papa }) => {
      if (cancelled) return;
      try {
        setParsed(parseCsv(text, delim, headers, Papa));
      } catch (e) {
        setParsed({ rows: [], fields: null, errors: [e instanceof Error ? e.message : "Parse failed"], delimiter: "," });
      }
    });
    return () => { cancelled = true; };
  }, [text, delim, headers]);

  const json = useMemo(() => (parsed && parsed.rows.length ? toJson(parsed, headers) : ""), [parsed, headers]);

  const loadFile = useCallback(async (files: File[]) => {
    const f = files[0];
    if (!f) return;
    if (!/\.(csv|txt|tsv)$/i.test(f.name) && f.type !== "text/csv" && !f.type.startsWith("text/")) {
      toast("⚠ Please choose a .csv or text file.");
      return;
    }
    try {
      setText(await f.text());
      setFileName(f.name);
    } catch {
      toast("⚠ Could not read that file.");
    }
  }, []);

  const copyJson = async () => {
    try {
      await navigator.clipboard.writeText(json);
      setCopied(true);
      toast("📋 JSON copied.");
      setTimeout(() => setCopied(false), 1500);
    } catch {
      toast("⚠ Clipboard isn't available in this browser.");
    }
  };

  const download = () => {
    const name = (fileName || "data").replace(/\.[^.]+$/, "");
    downloadBlob(new Blob([json], { type: "application/json" }), `${name}.json`);
    toast("⬇ Downloaded .json");
  };

  const cols = parsed?.fields?.length ?? (parsed?.rows[0]?.length ?? 0);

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
          <label className="flex cursor-pointer items-center gap-2 pb-2 text-sm">
            <input
              type="checkbox"
              checked={headers}
              onChange={(e) => setHeaders(e.target.checked)}
              className="h-4 w-4 accent-[var(--primary)]"
            />
            First row is headers
          </label>
          <div className="ml-auto flex gap-2">
            <label className="btn btn-soft cursor-pointer px-4 py-2 text-xs">
              <UploadCloud size={14} className="mr-1 inline" /> Load .csv
              <input
                type="file"
                accept=".csv,.tsv,.txt,text/csv,text/plain"
                className="hidden"
                onChange={(e) => { const f = e.target.files?.[0]; if (f) void loadFile([f]); e.target.value = ""; }}
              />
            </label>
            <button type="button" className="btn btn-ghost px-4 py-2 text-xs" onClick={() => { setText(""); setFileName(""); }} disabled={!text}>
              <Eraser size={14} className="mr-1 inline" /> Clear
            </button>
          </div>
        </div>
        <textarea
          className="input min-h-[180px] w-full resize-y font-mono text-sm leading-relaxed"
          value={text}
          onChange={(e) => { setText(e.target.value); setFileName(""); }}
          placeholder={"Paste CSV here, or load a file…\n\nname,age,city\nAlice,30,Paris\nBob,25,\"New York, NY\""}
          spellCheck={false}
          aria-label="CSV input"
        />
      </div>

      {parsed && (
        <div className="card space-y-4 p-5">
          <div className="flex flex-wrap items-center gap-3">
            <SectionLabel>Preview</SectionLabel>
            <span className="text-xs text-[var(--muted)]">
              {parsed.rows.length.toLocaleString()} rows × {cols} columns
              {parsed.delimiter !== "," && ` · delimiter "${parsed.delimiter === "\t" ? "tab" : parsed.delimiter}"`}
            </span>
            {parsed.errors.length > 0 && (
              <span className="inline-flex items-center gap-1 text-xs text-amber-600 dark:text-amber-400">
                <AlertTriangle size={12} /> {parsed.errors.length} parse warning{parsed.errors.length === 1 ? "" : "s"}
              </span>
            )}
            <span className="ml-auto flex gap-2">
              <button type="button" className="btn btn-soft px-4 py-2 text-xs" onClick={copyJson} disabled={!json}>
                {copied ? <Check size={14} className="mr-1 inline" /> : <Copy size={14} className="mr-1 inline" />}
                {copied ? "Copied" : "Copy JSON"}
              </button>
              <button type="button" className="btn btn-primary px-4 py-2 text-xs" onClick={download} disabled={!json}>
                <Download size={14} className="mr-1 inline" /> Download .json
              </button>
            </span>
          </div>

          {parsed.errors.length > 0 && (
            <ul className="space-y-1 rounded-lg bg-amber-50 p-3 text-xs text-amber-800 dark:bg-amber-950/40 dark:text-amber-300">
              {parsed.errors.map((e, i) => <li key={i}>{e}</li>)}
            </ul>
          )}

          {/* preview table */}
          <div className="overflow-auto rounded-lg border border-[var(--line)]">
            <table className="w-full border-collapse text-xs">
              <thead>
                <tr className="bg-[var(--surface)]">
                  {(parsed.fields ?? Array.from({ length: cols }, (_, i) => `col_${i + 1}`)).map((h, i) => (
                    <th key={i} className="border-b border-[var(--line)] px-3 py-2 text-left font-semibold">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {parsed.rows.slice(0, 8).map((r, ri) => (
                  <tr key={ri} className={cn(ri % 2 === 1 && "bg-[var(--surface)]")}>
                    {r.map((c, ci) => (
                      <td key={ci} className="max-w-48 truncate border-b border-[var(--line)] px-3 py-1.5">{c}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
            {parsed.rows.length > 8 && (
              <p className="px-3 py-2 text-xs text-[var(--muted)]">…and {parsed.rows.length - 8} more rows</p>
            )}
          </div>

          {/* JSON output */}
          <div>
            <SectionLabel>JSON output</SectionLabel>
            <pre className="max-h-72 overflow-auto rounded-lg border border-[var(--line)] bg-[var(--surface)] p-4 font-mono text-xs leading-relaxed">
              {json || "—"}
            </pre>
          </div>
        </div>
      )}
    </div>
  );
}
