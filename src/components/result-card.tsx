"use client";

import { useEffect, useState } from "react";
import { Download, RotateCcw, HardDrive } from "lucide-react";
import { downloadBlob } from "@/lib/utils";
import { saveOutputBlob } from "@/lib/local-files";
import { toast } from "@/lib/toast";
import { ResultPreviewAction } from "@/components/result-preview";

interface Props {
  blob: Blob | null;
  filename: string;
  meta?: string;
  onReset?: () => void;
  resetLabel?: string;
  preview?: boolean;
  original?: File;
}

export function ResultCard({ blob, filename, meta, onReset, resetLabel = "Start over", preview = true, original }: Props) {
  const [saved, setSaved] = useState(false);
  useEffect(() => setSaved(false), [blob, filename]);
  if (!blob) return null;

  const save = async () => {
    try {
      await saveOutputBlob(blob, filename);
      setSaved(true);
      toast(`💾 “${filename}” saved to Saved files on this device.`);
    } catch (e) {
      toast("⚠ " + (e instanceof Error ? e.message : "Could not save file locally"));
    }
  };
  return (
    <div className="flex flex-col gap-4 rounded-2xl border border-[rgba(var(--success-rgb),0.3)] bg-[rgba(var(--success-rgb),0.07)] p-5 sm:flex-row sm:items-center">
      <div className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-[var(--success)] text-white">
        <Download size={18} />
      </div>
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-semibold">{filename}</p>
        {meta && <p className="text-xs text-[var(--muted)]">{meta}</p>}
      </div>
      <div className="flex flex-wrap gap-2">
        {preview && <ResultPreviewAction blob={blob} filename={filename} original={original} />}
        <button type="button" data-testid="result-download" className="btn btn-primary px-5 py-2.5 text-sm" onClick={() => downloadBlob(blob, filename)}>
          <Download size={15} /> Download
        </button>
        <button
          type="button"
          className="btn btn-soft px-4 py-2.5 text-sm"
          onClick={save}
          disabled={saved}
          title="Keep a copy in Saved files on this device"
        >
          <HardDrive size={15} /> {saved ? "Saved" : "Save"}
        </button>
        {onReset && (
          <button type="button" className="btn btn-ghost px-4 py-2.5 text-sm" onClick={onReset}>
            <RotateCcw size={14} /> {resetLabel}
          </button>
        )}
      </div>
    </div>
  );
}
