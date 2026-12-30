"use client";

import { lazy, useEffect, useMemo, useState } from "react";
import { TEXT_COPY_LIMIT, TEXT_PREVIEW_LIMIT, type TextFormat } from "@/lib/result-preview";

const lineLimit = 800;
const characterLimit = 100_000;
const DelimitedTable = lazy(() => import("./result-preview-table"));
const token = /("(?:\\.|[^"\\\r\n])*"|'(?:\\.|[^'\\\r\n])*'|<\/?[\w:-]+|\b(?:true|false|null|undefined|const|let|return|function)\b|-?\b\d+(?:\.\d+)?(?:e[+-]?\d+)?\b)/gi;

async function readText(blob: Blob, limit: number) {
  const data = await blob.slice(0, limit).arrayBuffer();
  const text = new TextDecoder("utf-8", { fatal: true }).decode(data, { stream: blob.size > limit });
  if (text.includes("\0")) throw new Error("The result contains binary data.");
  return text;
}

// Preserve the spelling of numbers and strings, including integers beyond JS precision.
function formatJson(text: string) {
  try {
    JSON.parse(text);
  } catch {
    return text;
  }
  const tokens = text.match(/"(?:\\.|[^"\\])*"|[{}\[\]:,]|[^{}\[\]:,"\s]+/g) ?? [];
  let indentation = 0;
  let output = "";
  const newline = () => "\n" + "  ".repeat(Math.min(indentation, 40));
  for (let index = 0; index < tokens.length && output.length <= characterLimit; index++) {
    const value = tokens[index];
    if (value === "{" || value === "[") {
      output += value;
      if (tokens[index + 1] === (value === "{" ? "}" : "]")) {
        output += tokens[++index];
      } else {
        indentation++;
        output += newline();
      }
    } else if (value === "}" || value === "]") {
      indentation--;
      output += newline() + value;
    } else if (value === ",") {
      output += "," + newline();
    } else {
      output += value === ":" ? ": " : value;
    }
  }
  return output;
}

function highlighted(line: string) {
  if (line.length > 2048) return line;
  return line.split(token).map((part, index) => {
    if (index % 2 === 0) return part;
    const color = part.startsWith('"') || part.startsWith("'") ? "text-[var(--primary)]" : "text-[var(--accent)]";
    return <span key={index} className={color}>{part}</span>;
  });
}

export function TextPreview({ blob, format }: { blob: Blob; format: TextFormat }) {
  const [raw, setRaw] = useState<string | null>(null);
  const [error, setError] = useState(false);
  const [wrap, setWrap] = useState(true);
  const [view, setView] = useState<"source" | "formatted">("formatted");
  const [message, setMessage] = useState("");
  const [copying, setCopying] = useState(false);
  const truncated = blob.size > TEXT_PREVIEW_LIMIT;
  const delimited = format === "csv" || format === "tsv";
  const formatted = useMemo(() => format === "json" && !truncated && raw !== null ? formatJson(raw) : raw, [format, raw, truncated]);
  const display = view === "source" ? raw : formatted;

  useEffect(() => {
    let active = true;
    void readText(blob, TEXT_PREVIEW_LIMIT).then(
      (text) => { if (active) setRaw(text); },
      () => { if (active) setError(true); },
    );
    return () => { active = false; };
  }, [blob]);

  async function copy() {
    setCopying(true);
    try {
      const text = !truncated && raw !== null ? raw : await readText(blob, TEXT_COPY_LIMIT);
      await navigator.clipboard.writeText(text);
      setMessage("Result copied.");
    } catch {
      setMessage("Clipboard unavailable or the result could not be read. You can download the file.");
    } finally {
      setCopying(false);
    }
  }

  if (error) return <p role="alert">This result could not be read as UTF-8 text. The original file is available to download.</p>;
  if (raw === null || display === null) return <p role="status">Loading text preview…</p>;
  const showTable = delimited && view === "formatted";
  const lines = display.slice(0, characterLimit).split(/\r\n|\r|\n/).slice(0, lineLimit + 1);
  const clipped = truncated || lines.length > lineLimit || display.length > characterLimit;
  const lineNumbers = format !== "plain";

  return (
    <div className="min-w-0 space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className="btn btn-soft px-3 py-2 text-xs" onClick={() => void copy()}
          disabled={copying || blob.size > TEXT_COPY_LIMIT}>Copy Result</button>
        {(delimited || format === "json") && (
          <button type="button" className="btn btn-soft px-3 py-2 text-xs"
            onClick={() => setView(view === "source" ? "formatted" : "source")}>
            {view === "source" ? delimited ? "Show table" : "Format JSON" : "Show source"}
          </button>
        )}
        {!showTable && (
          <button type="button" className="btn btn-soft px-3 py-2 text-xs" aria-pressed={wrap} onClick={() => setWrap(!wrap)}>
            Word wrap
          </button>
        )}
        <span role="status" className="text-xs text-[var(--muted)]">{message || (blob.size > TEXT_COPY_LIMIT ? "Download to copy the complete result." : "")}</span>
      </div>
      {format === "html" && <p className="text-xs text-[var(--muted)]">HTML source is displayed as text.</p>}
      {showTable ? <DelimitedTable text={raw} format={format} truncated={truncated} /> : (
        <>
          {clipped && <p className="text-xs text-[var(--muted)]">Showing the beginning of this result. Download for the complete output.</p>}
          <pre tabIndex={0} aria-label="Read-only result text" className="max-h-[55dvh] overflow-auto rounded-xl border border-[var(--line)] bg-[var(--elevated)] p-3 text-xs leading-5">
            {lines.slice(0, lineLimit).map((line, index) => (
              <span key={index} className="flex">
                {lineNumbers && <span aria-hidden="true" className="mr-3 w-9 shrink-0 select-none text-right text-[var(--muted)]">{index + 1}</span>}
                <code className={wrap ? "min-w-0 whitespace-pre-wrap wrap-anywhere" : "whitespace-pre"}>
                  {lineNumbers ? highlighted(line) : line}{"\n"}
                </code>
              </span>
            ))}
          </pre>
        </>
      )}
    </div>
  );
}
