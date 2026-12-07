"use client";

import { useCallback } from "react";
import { useDropzone, type Accept, type FileRejection } from "react-dropzone";
import { UploadCloud } from "lucide-react";
import { toast } from "@/lib/toast";
import { cn } from "@/lib/utils";

interface Props {
  accept: Accept;
  multiple?: boolean;
  onFiles: (files: File[]) => void;
  title?: string;
  subtitle?: string;
  className?: string;
  compact?: boolean;
}

export function UploadZone({ accept, multiple = true, onFiles, title, subtitle, className, compact }: Props) {
  const onDrop = useCallback((files: File[]) => {
    if (files.length) onFiles(files);
  }, [onFiles]);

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
      <input {...getInputProps()} />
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
