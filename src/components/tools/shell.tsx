"use client";

import type { ReactNode } from "react";
import { ProcessingProgress } from "@/components/processing-progress";
import { ResultCard } from "@/components/result-card";

/** Shared tool layout shell — intentionally free of any processing-library
 *  imports so non-PDF tools don't pull the PDF stack. */
export function Shell({ upload, preview, options, action, progress, result, onReset, previewResult }: {
  upload: ReactNode;
  preview?: ReactNode;
  options?: ReactNode;
  action: { label: string; disabled: boolean; busy: boolean; onClick: () => void };
  progress: { pct: number; msg: string } | null;
  result: { blob: Blob; name: string; meta: string; original?: File } | null;
  onReset: () => void;
  previewResult?: boolean;
}) {
  return (
    <div className="space-y-6">
      {upload}
      {preview}
      {options}
      <ProcessingProgress pct={progress?.pct ?? null} msg={progress?.msg} />
      {result && <ResultCard blob={result.blob} filename={result.name} meta={result.meta} onReset={onReset}
        preview={previewResult} original={result.original} />}
      <div>
        <button className="btn btn-primary px-7 py-3 text-sm" disabled={action.disabled || action.busy} onClick={action.onClick}>
          {action.busy ? "Processing…" : action.label}
        </button>
      </div>
    </div>
  );
}
