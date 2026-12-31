"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useDropzone, type Accept, type DropEvent, type FileRejection } from "react-dropzone";
import { UploadCloud } from "lucide-react";
import { toast } from "@/lib/toast";
import { clsx } from "clsx";
import { autoSaveUpload, peekPendingFile, clearPendingFile, storedFileToFile } from "@/lib/local-files";
import { drainPreReadyDrops } from "@/lib/pre-ready-drops";

interface Props {
  accept: Accept;
  multiple?: boolean;
  onFiles: (files: File[]) => void;
  inputLabel?: string;
  title?: string;
  subtitle?: string;
  className?: string;
  compact?: boolean;
  autoSavePdf?: boolean;
}

export function UploadZone({ accept, multiple = true, onFiles, inputLabel, title, subtitle, className, compact, autoSavePdf = true }: Props) {
  const [handlersReady, setHandlersReady] = useState(false);
  const onDrop = useCallback((files: File[], _rejected: FileRejection[], event: DropEvent) => {
    // Dropzone has extracted the files. Allow a subsequent selection of the same path.
    if (event && "target" in event && event.target instanceof HTMLInputElement && event.target.type === "file") {
      event.target.value = "";
    }
    if (!files.length) return;
    onFiles(files);
    if (!autoSavePdf) return;
    // Persist PDFs to on-device storage (fire-and-forget; errors toast inside).
    files.forEach((f) => {
      autoSaveUpload(f).catch((e) =>
        toast("⚠ " + (e instanceof Error ? e.message : "Could not save file locally"))
      );
    });
  }, [onFiles, autoSavePdf]);

  // If a saved file was staged from the Saved Files list, load it automatically —
  // but ONLY if this zone accepts its type. Zones that don't match (e.g. the image
  // zone on AddImagesTool when a PDF is staged) must leave the pending file
  // untouched so the correct zone can consume it.
  const onFilesRef = useRef(onFiles);
  onFilesRef.current = onFiles;
  const acceptRef = useRef(accept);
  acceptRef.current = accept;
  useEffect(() => {
    let live = true;
    setHandlersReady(true);
    const matchesAccept = (name: string, type: string) => {
      const acc = acceptRef.current;
      const mimes = Object.keys(acc);
      const exts = mimes.flatMap((m) => acc[m] ?? []);
      return mimes.includes(type) || exts.some((e) => name.toLowerCase().endsWith(e.toLowerCase()));
    };
    // Files dropped before this zone's handlers existed were stashed by the
    // pre-hydration guard script; claim the ones this zone accepts. Single-file
    // zones claim at most one file so sibling zones can take the rest.
    const early = drainPreReadyDrops(matchesAccept, multiple ? Number.POSITIVE_INFINITY : 1);
    if (early.length) {
      onFilesRef.current(early);
      if (autoSavePdf) {
        early.forEach((f) => {
          autoSaveUpload(f).catch((e) =>
            toast("⚠ " + (e instanceof Error ? e.message : "Could not save file locally"))
          );
        });
      }
      toast(`📂 Recovered ${early.length} dropped file${early.length > 1 ? "s" : ""} from before the tool finished loading.`);
    }
    peekPendingFile()
      .then((rec) => {
        if (!live || !rec) return;
        if (!matchesAccept(rec.name, rec.type || "")) return; // leave pending for a matching zone
        clearPendingFile();
        const f = storedFileToFile(rec);
        onFilesRef.current([f]);
        toast(`📂 Loaded saved file “${f.name}”.`);
      })
      .catch(() => {});
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const onDropRejected = useCallback((rejections: FileRejection[]) => {
    if (!rejections.length) return;
    toast(rejections.length === 1
      ? `⚠ "${rejections[0].file.name}" skipped — unsupported file type.`
      : `⚠ ${rejections.length} files skipped — unsupported file type.`);
  }, []);

  const { getRootProps, getInputProps, isDragActive } = useDropzone({
    onDrop,
    onDropRejected,
    accept,
    multiple,
    noClick: false,
  });

  // Human-readable format list derived from the accept map (e.g. ".pdf" → "PDF").
  const formats = useMemo(() => {
    const exts = [...new Set(Object.values(accept).flat().map((e) => e.replace(/^\./, "").toUpperCase()))];
    return exts.length > 0 && exts.length <= 8 ? exts.join(", ") : "";
  }, [accept]);

  return (
    <div
      {...getRootProps()}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          e.currentTarget.click();
        }
      }}
      className={clsx("dropzone cursor-pointer text-center", compact ? "px-6 py-8" : "px-8 py-10", className)}
      role="button"
      aria-label="Upload files"
      tabIndex={0}
      data-upload-ready={handlersReady ? "true" : "false"}
    >
      <input {...getInputProps()} aria-label={inputLabel} data-upload-ready={handlersReady ? "true" : "false"} />
      <div className={clsx("mx-auto mb-4 grid place-items-center rounded-2xl bg-[var(--elevated)] text-[var(--primary)] ring-1 ring-[var(--line)]", compact ? "h-12 w-12" : "h-14 w-14")}>
        <UploadCloud size={compact ? 22 : 26} />
      {autoSavePdf && (
        <p className={clsx("mt-2 text-[var(--muted)]", compact ? "text-[11px]" : "text-[13px]")}>
          Eligible PDFs are automatically saved to your browser's local storage. Manage or delete them in Saved Files.
        </p>
      )}
    </div>
      <p className={clsx("font-semibold", compact ? "text-base" : "text-xl")}>
        {isDragActive ? "Drop it right here" : title ?? "Drag & drop your files here"}
      </p>
      <p className={clsx("mt-1 text-[var(--desc)]", compact ? "text-[13px]" : "text-[15px]")}>
        {subtitle ?? "or click to browse — files never leave your device"}
      </p>
      <span className={clsx("btn btn-primary mt-4", compact ? "px-4 py-2 text-xs" : "px-5 py-2.5 text-sm")}>
        Select files
      </span>
      {formats && (
        <p className={clsx("mt-3 text-[var(--muted)]", compact ? "text-[11px]" : "text-[13px]")}>
          Supported: {formats} · Files stay on your device
        </p>
      )}
    </div>
  );
}
