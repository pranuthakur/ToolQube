"use client";

import { Component, lazy, Suspense, useEffect, useId, useRef, useState, type ReactNode } from "react";
import { Download, Eye, Maximize2, Minimize2, X } from "lucide-react";
import { describeResult, PREVIEW_FILE_LIMIT, type ResultPreviewDescriptor } from "@/lib/result-preview";
import { downloadBlob } from "@/lib/utils";

const PdfPreview = lazy(() => import("./result-preview-pdf").then(({ PdfPreview }) => ({ default: PdfPreview })));
const ImagePreview = lazy(() => import("./result-preview-image").then(({ ImagePreview }) => ({ default: ImagePreview })));
const OfficePreview = lazy(() => import("./result-preview-office").then(({ OfficePreview }) => ({ default: OfficePreview })));
const TextPreview = lazy(() => import("./result-preview-text").then(({ TextPreview }) => ({ default: TextPreview })));

function PreviewProblem({ children }: { children: ReactNode }) {
  return <p role="alert" className="rounded-xl border border-[var(--line)] bg-[var(--elevated)] p-4 text-sm">{children}</p>;
}

class PreviewErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() {
    if (this.state.failed) return <PreviewProblem>The preview could not be opened. The result is available to download.</PreviewProblem>;
    return this.props.children;
  }
}

function hasMediaSignature(mime: string, bytes: Uint8Array) {
  const header = String.fromCharCode(...bytes);
  switch (mime) {
    case "audio/mpeg": return header.startsWith("ID3") || (bytes[0] === 0xff && (bytes[1] & 0xe0) === 0xe0);
    case "audio/wav": return header.startsWith("RIFF") && header.slice(8, 12) === "WAVE";
    case "audio/flac": return header.startsWith("fLaC");
    case "audio/ogg":
    case "video/ogg": return header.startsWith("OggS");
    case "audio/mp4":
    case "video/mp4": return header.slice(4, 8) === "ftyp";
    case "video/webm": return bytes[0] === 0x1a && bytes[1] === 0x45 && bytes[2] === 0xdf && bytes[3] === 0xa3;
    default: return false;
  }
}

function MediaPreview({ blob, mime, kind }: { blob: Blob; mime: string; kind: "audio" | "video" }) {
  const ref = useRef<HTMLMediaElement | null>(null);
  const [url, setUrl] = useState<string>();
  const [error, setError] = useState(false);
  useEffect(() => {
    let current = true;
    let objectUrl: string | undefined;
    const element = ref.current;
    void blob.slice(0, 12).arrayBuffer().then((header) => {
      if (!current) return;
      if (!hasMediaSignature(mime, new Uint8Array(header))) throw new Error("Invalid media");
      objectUrl = URL.createObjectURL(blob.slice(0, blob.size, mime));
      setUrl(objectUrl);
    }).catch(() => { if (current) setError(true); });
    return () => {
      current = false;
      if (element) {
        element.pause();
        element.removeAttribute("src");
        element.load();
      }
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [blob, mime]);

  if (error) return <PreviewProblem>This media file could not be played in this browser. Download to open it locally.</PreviewProblem>;
  const Player = kind;
  return (
    <div className="space-y-2">
      {!url && <p role="status">Loading media preview…</p>}
      <Player ref={(element) => { if (element) ref.current = element; }} src={url} controls preload="metadata"
        aria-label={kind === "audio" ? "Audio result" : "Video result"} onError={() => setError(true)}
        className="max-h-[65dvh] w-full rounded-xl" />
    </div>
  );
}

function PreviewContent({ result, expanded }: { result: ResultPreviewDescriptor; expanded: boolean }) {
  if (result.kind === "unsupported") {
    return <PreviewProblem>Preview is unavailable for this format. Download the result to open it in a compatible app.</PreviewProblem>;
  }
  if (result.blob.size > PREVIEW_FILE_LIMIT) {
    return <PreviewProblem>This result exceeds the 25 MiB preview limit. Download the complete result to open it locally.</PreviewProblem>;
  }
  if (!result.blob.size) return <PreviewProblem>This result is empty.</PreviewProblem>;
  switch (result.kind) {
    case "pdf": return <PdfPreview blob={result.blob} expanded={expanded} />;
    case "image": return <ImagePreview blob={result.blob} mime={result.mime} original={result.original}
      originalMime={result.originalMime} expanded={expanded} />;
    case "docx":
    case "xlsx":
    case "pptx": return <OfficePreview blob={result.blob} kind={result.kind} />;
    case "text": return <TextPreview blob={result.blob} format={result.format} />;
    case "audio":
    case "video": return <MediaPreview blob={result.blob} kind={result.kind} mime={result.mime} />;
  }
}

function PreviewDialog({ result, onClose }: { result: ResultPreviewDescriptor; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  const titleId = useId();
  const filenameId = useId();
  const [expanded, setExpanded] = useState(false);
  useEffect(() => {
    const element = dialog.current!;
    const trigger = document.activeElement;
    element.showModal();
    closeButton.current?.focus();
    return () => {
      if (element.open) element.close();
      if (trigger instanceof HTMLElement && trigger.isConnected) trigger.focus();
    };
  }, []);

  return (
    <dialog ref={dialog} aria-labelledby={titleId} aria-describedby={filenameId}
      onCancel={(event) => { event.preventDefault(); onClose(); }}
      className={`fixed inset-0 m-auto max-h-[calc(100dvh-1rem)] max-w-none overflow-auto rounded-2xl border border-[var(--line)] bg-[var(--surface)] text-[var(--ink)] shadow-2xl backdrop:bg-black/60 motion-safe:transition-[width] ${expanded ? "w-[calc(100%-1rem)]" : "w-[min(56rem,calc(100%-1rem))]"}`}>
      <div className="sticky top-0 z-10 flex min-w-0 flex-wrap items-center justify-between gap-2 border-b border-[var(--line)] bg-[var(--surface)] p-3 sm:p-4">
        <div className="min-w-0">
          <h2 id={titleId} className="text-base font-semibold">Result preview</h2>
          <p id={filenameId} className="max-w-full break-all text-xs text-[var(--muted)]">{result.filename}</p>
        </div>
        <div className="flex flex-wrap gap-1">
          <button type="button" className="btn btn-soft px-3 py-2 text-xs" onClick={() => downloadBlob(result.blob, result.filename)}>
            <Download size={14} aria-hidden="true" /> Download
          </button>
          <button type="button" className="btn btn-ghost px-3 py-2 text-xs"
            aria-label={expanded ? "Restore preview size" : "Expand Preview"} onClick={() => setExpanded(!expanded)}>
            {expanded ? <Minimize2 size={16} aria-hidden="true" /> : <Maximize2 size={16} aria-hidden="true" />}
          </button>
          <button ref={closeButton} type="button" className="btn btn-ghost px-3 py-2 text-xs"
            onClick={onClose} aria-label="Close Preview">
            <X size={18} aria-hidden="true" />
          </button>
        </div>
      </div>
      <div className="min-w-0 p-3 sm:p-4">
        <PreviewErrorBoundary>
          <Suspense fallback={<p role="status">Loading preview…</p>}>
            <PreviewContent result={result} expanded={expanded} />
          </Suspense>
        </PreviewErrorBoundary>
      </div>
    </dialog>
  );
}

export function ResultPreviewAction({ blob, filename, original }: { blob: Blob; filename: string; original?: File }) {
  const [result, setResult] = useState<ResultPreviewDescriptor | null>(null);
  useEffect(() => { setResult(null); }, [blob, filename, original]);
  return (
    <>
      <button type="button" className="btn btn-soft px-4 py-2.5 text-sm"
        aria-haspopup="dialog" onClick={() => setResult(describeResult(blob, filename, original))}>
        <Eye size={15} aria-hidden="true" /> Preview Result
      </button>
      {result && result.blob === blob && result.filename === filename && (
        <PreviewDialog result={result} onClose={() => setResult(null)} />
      )}
    </>
  );
}
