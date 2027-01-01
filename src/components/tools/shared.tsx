"use client";

import { useState, useCallback } from "react";
import { FileText, X, ArrowUp, ArrowDown } from "lucide-react";
import { toast } from "@/lib/toast";
import { fmtSize } from "@/lib/utils";

export interface PdfFile {
  id: number;
  name: string;
  size: number;
  buf: ArrayBuffer;
}

export interface Progress { pct: number; msg: string }
export interface Result { blob: Blob; name: string; meta: string; original?: File }
export function useProcessor() {
  const [progress, setProgressState] = useState<Progress | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const setProgress = useCallback((pct: number, msg?: string) => {
    setProgressState((p) => ({ pct, msg: msg ?? p?.msg ?? "Working…" }));
  }, []);

  const run = useCallback(async (fn: (setP: (pct: number, msg?: string) => void) => Promise<void>) => {
    setBusy(true);
    setResult(null);
    setError("");
    setProgressState({ pct: 0, msg: "Starting…" });
    try {
      await fn(setProgress);
    } catch (e) {
      const message = e instanceof Error ? e.message : "Something went wrong";
      setError(message);
      toast("⚠ " + message);
    } finally {
      setBusy(false);
      setProgressState(null);
    }
  }, [setProgress]);

  const reset = useCallback(() => { setResult(null); setError(""); }, []);

  return { progress, result, setResult, busy, run, reset, setProgress, error };
}

export function PdfFileList({ files, onRemove, onMove }: {
  files: PdfFile[];
  onRemove: (id: number) => void;
  onMove?: (id: number, dir: -1 | 1) => void;
}) {
  return (
    <ul className="space-y-2">
      {files.map((f, i) => (
        <li key={f.id} className="flex items-center gap-3 rounded-xl border border-[var(--line)] bg-[var(--elevated)] px-4 py-3">
          <FileText size={18} className="shrink-0 text-[var(--primary)]" />
          <span className="min-w-0 flex-1 truncate text-sm font-medium">{f.name}</span>
          <span className="shrink-0 font-mono text-xs text-[var(--muted)]">{fmtSize(f.size)}</span>
          {onMove && (
            <span className="flex shrink-0 gap-1">
              <button
                className="grid h-7 w-7 place-items-center rounded-lg border border-[var(--line)] text-[var(--muted)] transition-colors hover:text-[var(--primary)] disabled:opacity-30"
                disabled={i === 0}
                onClick={() => onMove(f.id, -1)}
                aria-label="Move up"
              ><ArrowUp size={13} /></button>
              <button
                className="grid h-7 w-7 place-items-center rounded-lg border border-[var(--line)] text-[var(--muted)] transition-colors hover:text-[var(--primary)] disabled:opacity-30"
                disabled={i === files.length - 1}
                onClick={() => onMove(f.id, 1)}
                aria-label="Move down"
              ><ArrowDown size={13} /></button>
            </span>
          )}
          <button
            className="grid h-7 w-7 shrink-0 place-items-center rounded-lg text-[var(--muted)] transition-colors hover:bg-[rgba(var(--primary-rgb),0.1)] hover:text-[var(--primary)]"
            onClick={() => onRemove(f.id)}
            aria-label={`Remove ${f.name}`}
          ><X size={15} /></button>
        </li>
      ))}
    </ul>
  );
}

export function SectionLabel({ children }: { children: React.ReactNode }) {
  return <p className="label-mono mb-3">{children}</p>;
}
