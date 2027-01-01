"use client";

import { ImageFacts, JpegHint } from "./image-guidance";

import { InputGuidance } from "./media-guidance";

import { useState, useCallback, useEffect, useRef } from "react";
import { RotateCcw } from "lucide-react";
import { UploadZone } from "@/components/upload-zone";
import { toast } from "@/lib/toast";
import { fmtSize, baseName, IMG_ALL_ACCEPT } from "@/lib/utils";
import { Shell } from "./shell";
import { useProcessor, SectionLabel } from "./shared";

interface ImgFile {
  file: File;
  name: string;
  size: number;
  type: string;
  url: string;
  w: number;
  h: number;
}

type OutFormat = "original" | "jpeg" | "png" | "webp";

const FORMAT_LABELS: Record<OutFormat, string> = {
  original: "Original",
  jpeg: "JPG",
  png: "PNG",
  webp: "WebP",
};

const MIME_EXT: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};

const PRESETS = [
  { label: "High Quality", q: 90, hint: "near-original detail" },
  { label: "Balanced", q: 70, hint: "good size reduction" },
  { label: "Small Size", q: 40, hint: "maximum compression" },
] as const;

function mimeFromName(name: string): string {
  const n = name.toLowerCase();
  if (/\.jpe?g$/.test(n)) return "image/jpeg";
  if (/\.webp$/.test(n)) return "image/webp";
  return "image/png";
}

function isAcceptedImage(f: File): boolean {
  return /^image\/(jpe?g|png|webp)$/.test(f.type) || /\.(jpe?g|png|webp)$/i.test(f.name);
}

export function ImageCompressTool() {
  const [img, setImg] = useState<ImgFile | null>(null);
  const [format, setFormat] = useState<OutFormat>("original");
  const [quality, setQuality] = useState(70);
  const [resultUrl, setResultUrl] = useState<string | null>(null);
  const request = useRef(0);
  const urlRef = useRef<string | null>(null);
  const { progress, result, setResult, busy, run, reset } = useProcessor();

  useEffect(() => {
    return () => {
      request.current++;
      if (urlRef.current) URL.revokeObjectURL(urlRef.current);
      if (resultUrl) URL.revokeObjectURL(resultUrl);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Object URL for the compressed preview; revoked when result changes.
  useEffect(() => {
    if (!result) { setResultUrl(null); return; }
    const u = URL.createObjectURL(result.blob);
    setResultUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [result]);

  const addFiles = useCallback(async (fs: File[]) => {
    const f = fs.find(isAcceptedImage);
    if (!f) { toast("⚠ Please drop a JPG, PNG or WebP image."); return; }
    const id = ++request.current;
    const url = URL.createObjectURL(f);
    try {
      const el = new Image();
      el.src = url;
      await el.decode();
      if (id !== request.current) { URL.revokeObjectURL(url); return; }
      const w = el.naturalWidth, h = el.naturalHeight;
      if (!w || !h) throw new Error("undecodable image");
      if (urlRef.current) URL.revokeObjectURL(urlRef.current);
      urlRef.current = url;
      setImg({ file: f, name: f.name, size: f.size, type: f.type || mimeFromName(f.name), url, w, h });

      setResult(null);
    } catch {
      URL.revokeObjectURL(url);
      if (id !== request.current) return;
      toast("⚠ That file couldn't be read as an image.");
    }
  }, [setResult]);

  const clearAll = useCallback(() => {
    request.current++;
    if (urlRef.current) { URL.revokeObjectURL(urlRef.current); urlRef.current = null; }
    setImg(null);
    reset();
  }, [reset]);

  const outMime = !img
    ? null
    : format === "original"
      ? (img.type || "image/png")
      : `image/${format === "jpeg" ? "jpeg" : format}`;
  const outIsPng = outMime === "image/png";

  const process = () => run(async (setP) => {
    if (!img || !outMime) return;
    setP(20, "Loading image…");
    const el = new Image();
    el.src = img.url;
    await el.decode();
    setP(50, `Compressing at ${quality}% quality…`);
    const c = document.createElement("canvas");
    c.width = img.w;
    c.height = img.h;
    const ctx = c.getContext("2d");
    if (!ctx) throw new Error("Canvas is not available in this browser.");
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    if (outMime === "image/jpeg") {
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, img.w, img.h);
    }
    ctx.drawImage(el, 0, 0, img.w, img.h);
    setP(80, "Encoding image…");
    const blob = await new Promise<Blob | null>((resolve) =>
      c.toBlob(resolve, outMime, outIsPng ? undefined : quality / 100)
    );
    if (urlRef.current !== img.url) return;
    if (!blob) throw new Error("Could not encode the compressed image.");
    if (blob.type !== outMime) throw new Error("The browser encoder cannot create " + outMime + ". Choose another format.");
    const delta = blob.size - img.size;
    const pct = img.size ? Math.round((Math.abs(delta) / img.size) * 100) : 0;
    const meta = delta < 0
      ? `${fmtSize(img.size)} → ${fmtSize(blob.size)} (−${fmtSize(img.size - blob.size)}, ${pct}% smaller)`
      : delta > 0
        ? `${fmtSize(img.size)} → ${fmtSize(blob.size)} (+${fmtSize(delta)}, ${pct}% larger — already near-optimal)`
        : `${fmtSize(img.size)} → ${fmtSize(blob.size)} (same size)`;
    setResult({
      blob,
      original: img.file,
      name: `${baseName(img.name)}_compressed.${MIME_EXT[outMime]}`,
      meta,
    });
  });

  return (
    <Shell
      upload={
        <UploadZone
          accept={IMG_ALL_ACCEPT}
          multiple={false}
          onFiles={addFiles}
          title="Drop an image here"
          subtitle="JPG, PNG or WebP — compressed locally, never uploaded"
        />
      }
      preview={img && (
        <div className="card flex flex-col gap-4 p-5 sm:flex-row sm:items-start">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={img.url}
            alt={img.name}
            className="mx-auto max-h-44 max-w-full rounded-lg sm:max-w-[45%] border border-[var(--line)] bg-[repeating-conic-gradient(var(--line)_0%_25%,transparent_0%_50%)_0_0/16px_16px object-contain sm:mx-0"
          />
          <div className="min-w-0 flex-1 text-sm">
            <p className="truncate font-semibold">{img.name}</p>
            <ImageFacts img={img} />
            {result && resultUrl && (
              <div className="mt-3 flex items-center gap-3">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={resultUrl}
                  alt="Compressed preview"
                  className="h-16 w-16 rounded-lg border border-[var(--line)] bg-[repeating-conic-gradient(var(--line)_0%_25%,transparent_0%_50%)_0_0/12px_12px object-contain"
                />
                <p className="text-xs text-[var(--muted)]">Compressed preview</p>
              </div>
            )}
            <button className="btn btn-ghost mt-3 px-3 py-1.5 text-xs" onClick={clearAll}>
              <RotateCcw size={13} className="mr-1 inline" /> Choose a different image
            </button>
          </div>
        </div>
      )}
      options={img && (
        <div className="card space-y-5 p-5">
          <div>
            <SectionLabel>Compression preset</SectionLabel>
            {!outIsPng && <InputGuidance>Try Balanced (70%) first. Check the result size before reducing quality further. A specific file size cannot be guaranteed.</InputGuidance>}
            {outMime === "image/jpeg" && img.type !== outMime && <JpegHint white />}
            <div className="flex flex-wrap gap-2">
              {PRESETS.map((p) => (
                <button
                  key={p.label}
                  type="button"
                  onClick={() => setQuality(p.q)}
                  className={`btn px-4 py-2 text-xs ${quality === p.q ? "btn-primary" : "btn-ghost"}`}
                  title={p.hint}
                >
                  {p.label}
                  <span className="ml-1.5 opacity-70">{p.q}%</span>
                </button>
              ))}
            </div>
          </div>

          <div>
            <SectionLabel>Quality — {quality}%</SectionLabel>
            <input
              type="range"
              min={10}
              max={100}
              step={5}
              value={quality}
              onChange={(e) => setQuality(+e.target.value)}
              className="mt-1 w-full accent-[var(--primary)]"
              aria-label="Quality"
            />
            <p className="mt-1 text-xs text-[var(--muted)]">
              Applies to JPG and WebP output. Lower quality = smaller file, more visible loss.
            </p>
          </div>

          <div className="max-w-xs">
            <SectionLabel>Output format</SectionLabel>
            <select
              className="input mt-1.5 w-full"
              value={format}
              onChange={(e) => setFormat(e.target.value as OutFormat)}
              aria-label="Output format"
            >
              {(Object.keys(FORMAT_LABELS) as OutFormat[]).map((f) => (
                <option key={f} value={f}>{FORMAT_LABELS[f]}</option>
              ))}
            </select>
            {outIsPng && (
              <p className="mt-2 rounded-lg border border-[rgba(var(--secondary-rgb),0.4)] bg-[rgba(var(--secondary-rgb),0.1)] px-3 py-2 text-xs text-[var(--muted)]">
                PNG is a lossless format — the quality setting has no effect on it, and
                re-encoding may not shrink the file. For noticeably smaller images, choose
                <strong className="text-[var(--primary-strong)]"> WebP</strong> or
                <strong className="text-[var(--primary-strong)]"> JPG</strong> instead.
              </p>
            )}
          </div>
        </div>
      )}
      action={{ label: "Compress image", disabled: !img, busy, onClick: process }}
      progress={progress}
      result={result}
      onReset={clearAll}
    />
  );
}
