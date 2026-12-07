"use client";

import { Download, RotateCcw } from "lucide-react";
import { downloadBlob } from "@/lib/utils";

interface Props {
  blob: Blob | null;
  filename: string;
  meta?: string;
  onReset?: () => void;
  resetLabel?: string;
}

export function ResultCard({ blob, filename, meta, onReset, resetLabel = "Start over" }: Props) {
  if (!blob) return null;
  return (
    <div className="flex flex-col gap-4 rounded-2xl border border-[rgba(var(--accent-rgb),0.35)] bg-[rgba(var(--accent-rgb),0.1)] p-5 sm:flex-row sm:items-center">
      <div className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-[var(--accent-fill)] text-white">
        <Download size={18} />
      </div>
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-semibold">{filename}</p>
        {meta && <p className="text-xs text-[var(--muted)]">{meta}</p>}
      </div>
      <div className="flex gap-2">
        <button className="btn btn-primary px-5 py-2.5 text-sm" onClick={() => downloadBlob(blob, filename)}>
          <Download size={15} /> Download
        </button>
        {onReset && (
          <button className="btn btn-ghost px-4 py-2.5 text-sm" onClick={onReset}>
            <RotateCcw size={14} /> {resetLabel}
          </button>
        )}
      </div>
    </div>
  );
}
