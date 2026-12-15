"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useDropzone, type Accept, type FileRejection } from "react-dropzone";
import { UploadCloud } from "lucide-react";
import { toast } from "@/lib/toast";
import { cn } from "@/lib/utils";
import { autoSaveUpload, peekPendingFile, clearPendingFile, storedFileToFile } from "@/lib/local-files";

interface Props {
  accept: Accept;
  multiple?: boolean;
  onFiles: (files: File[]) => void;
  inputLabel?: string;
  title?: string;
  subtitle?: string;
  className?: string;
  compact?: boolean;
}

export function UploadZone({ accept, multiple = true, onFiles, inputLabel, title, subtitle, className, compact }: Props) {
  const [handlersReady, setHandlersReady] = useState(false);
  const onDrop = useCallback((files: File[]) => {
    if (!files.length) return;
    onFiles(files);
    // Persist PDFs to on-device storage (fire-and-forget; errors toast inside).
    files.forEach((f) => {
      autoSaveUpload(f).catch((e) =>
        toast("⚠ " + (e instanceof Error ? e.message : "Could not save file locally"))
      );
    });
  }, [onFiles]);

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

  return (
    <div
      {...getRootProps()}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          e.currentTarget.click();
        }
      }}
      className={cn("dropzone cursor-pointer text-center", compact ? "px-6 py-8" : "px-8 py-14", className)}
      role="button"
      aria-label="Upload files"
      tabIndex={0}
    >
      <input {...getInputProps()} aria-label={inputLabel} data-upload-ready={handlersReady ? "true" : "false"} />
      <div className={cn("mx-auto mb-4 grid place-items-center rounded-2xl bg-[rgba(var(--secondary-rgb),0.15)] text-[var(--primary)]", compact ? "h-12 w-12" : "h-16 w-16")}>
        <UploadCloud size={compact ? 22 : 30} />
      </div>
      <p className={cn("font-semibold", compact ? "text-base" : "text-lg")}>
        {isDragActive ? "Drop it right here" : title ?? "Drag & drop files here"}
      </p>
      <p className={cn("mt-1 text-sm text-[var(--muted)]", compact && "text-xs")}>
        {subtitle ?? "or click to browse — files never leave your device"}
      </p>
    </div>
  );
}
