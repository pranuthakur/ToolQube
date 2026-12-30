"use client";

import { useState, useCallback, useEffect, useRef } from "react";
import { Link2, Link2Off, RotateCcw } from "lucide-react";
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

const MAX_DIM = 16384;
const MAX_PIXELS = 100_000_000;

function mimeFromName(name: string): string {
  const n = name.toLowerCase();
  if (/\.jpe?g$/.test(n)) return "image/jpeg";
  if (/\.png$/.test(n)) return "image/png";
  if (/\.webp$/.test(n)) return "image/webp";
  return "image/png";
}

function isAcceptedImage(f: File): boolean {
  return /^image\/(jpe?g|png|webp)$/.test(f.type) || /\.(jpe?g|png|webp)$/i.test(f.name);
}

export function ImageResizeTool() {
  const [img, setImg] = useState<ImgFile | null>(null);
  const [outW, setOutW] = useState("");
  const [outH, setOutH] = useState("");
  const [lock, setLock] = useState(true);
  const [format, setFormat] = useState<OutFormat>("original");
  const [quality, setQuality] = useState(90);
  const urlRef = useRef<string | null>(null);
  const { progress, result, setResult, busy, run, reset } = useProcessor();

  // Revoke the object URL whenever the loaded image changes or the tool unmounts.
  useEffect(() => {
    return () => {
      if (urlRef.current) URL.revokeObjectURL(urlRef.current);
      urlRef.current = null;
    };
  }, []);

  const addFiles = useCallback(async (fs: File[]) => {
    const f = fs.find(isAcceptedImage);
    if (!f) { toast("⚠ Please drop a JPG, PNG or WebP image."); return; }
    const url = URL.createObjectURL(f);
    try {
      const el = new Image();
      el.src = url;
      await el.decode();
      const w = el.naturalWidth, h = el.naturalHeight;
      if (!w || !h) throw new Error("undecodable image");
      if (urlRef.current) URL.revokeObjectURL(urlRef.current);
      urlRef.current = url;
      setImg({ file: f, name: f.name, size: f.size, type: f.type || mimeFromName(f.name), url, w, h });
      setOutW(String(w));
      setOutH(String(h));
      setFormat("original");
      setResult(null);
    } catch {
      URL.revokeObjectURL(url);
      toast("⚠ That file couldn't be read as an image.");
    }
  }, [setResult]);

  const clearAll = useCallback(() => {
    if (urlRef.current) { URL.revokeObjectURL(urlRef.current); urlRef.current = null; }
    setImg(null);
    setOutW("");
    setOutH("");
    reset();
  }, [reset]);

  const applyWidth = (v: string) => {
    setOutW(v);
    const w = parseInt(v, 10);
    if (lock && img && w > 0) setOutH(String(Math.max(1, Math.round((w * img.h) / img.w))));
  };

  const applyHeight = (v: string) => {
    setOutH(v);
    const h = parseInt(v, 10);
    if (lock && img && h > 0) setOutW(String(Math.max(1, Math.round((h * img.w) / img.h))));
  };

  const resetDims = () => {
    if (!img) return;
    setOutW(String(img.w));
    setOutH(String(img.h));
  };

  const process = () => run(async (setP) => {
    if (!img) return;
    const w = parseInt(outW, 10), h = parseInt(outH, 10);
    if (!Number.isFinite(w) || !Number.isFinite(h) || w < 1 || h < 1 || w > MAX_DIM || h > MAX_DIM) {
      throw new Error(`Dimensions must be between 1 and ${MAX_DIM} pixels.`);
    }
    if (w * h > MAX_PIXELS) {
      throw new Error("Output is too large — reduce the dimensions and try again.");
    }
    setP(20, "Loading image…");
    const el = new Image();
    el.src = img.url;
    await el.decode();
    setP(55, `Resizing to ${w}×${h}…`);
    const c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    const ctx = c.getContext("2d");
    if (!ctx) throw new Error("Canvas is not available in this browser.");
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    const mime = format === "original"
      ? (img.type || "image/png")
      : `image/${format === "jpeg" ? "jpeg" : format}`;
    if (!MIME_EXT[mime]) throw new Error("Unsupported output format.");
    // JPEG has no alpha channel — flatten transparency onto white.
    if (mime === "image/jpeg") {
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, w, h);
    }
    ctx.drawImage(el, 0, 0, w, h);
    setP(85, "Encoding image…");
    const blob = await new Promise<Blob | null>((resolve) =>
      c.toBlob(resolve, mime, mime === "image/png" ? undefined : quality / 100)
    );
    if (!blob) throw new Error("Could not encode the resized image.");
    if (blob.type !== mime) throw new Error("The browser encoder cannot create " + mime + ". Choose another format.");
    setResult({
      blob,
      original: img.file,
      name: `${baseName(img.name)}_${w}x${h}.${MIME_EXT[mime]}`,
      meta: `${img.w}×${img.h} → ${w}×${h} · ${fmtSize(img.size)} → ${fmtSize(blob.size)}`,
    });
  });

  const disabled = !img || !outW || !outH;

  return (
    <Shell
      upload={
        <UploadZone
          accept={IMG_ALL_ACCEPT}
          multiple={false}
          onFiles={addFiles}
          title="Drop an image here"
          subtitle="JPG, PNG or WebP — processed locally, never uploaded"
        />
      }
      preview={img && (
        <div className="card flex flex-col gap-4 p-5 sm:flex-row sm:items-center">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={img.url}
            alt={img.name}
            className="mx-auto max-h-44 rounded-lg border border-[var(--line)] object-contain sm:mx-0"
          />
          <div className="min-w-0 flex-1 text-sm">
            <p className="truncate font-semibold">{img.name}</p>
            <p className="mt-1 text-[var(--muted)]">
              {img.w}×{img.h} px · {fmtSize(img.size)}
            </p>
            <button className="btn btn-ghost mt-3 px-3 py-1.5 text-xs" onClick={clearAll}>
              <RotateCcw size={13} className="mr-1 inline" /> Choose a different image
            </button>
          </div>
        </div>
      )}
      options={img && (
        <div className="card space-y-5 p-5">
          <SectionLabel>Output size</SectionLabel>
          <div className="flex flex-wrap items-end gap-4">
            <div>
              <label className="label-mono mb-1.5 block" htmlFor="resize-w">Width (px)</label>
              <input
                id="resize-w"
                className="input w-28"
                type="number"
                min={1}
                max={MAX_DIM}
                value={outW}
                onChange={(e) => applyWidth(e.target.value)}
              />
            </div>
            <span className="pb-2.5 text-[var(--muted)]">×</span>
            <div>
              <label className="label-mono mb-1.5 block" htmlFor="resize-h">Height (px)</label>
              <input
                id="resize-h"
                className="input w-28"
                type="number"
                min={1}
                max={MAX_DIM}
                value={outH}
                onChange={(e) => applyHeight(e.target.value)}
              />
            </div>
            <button
              type="button"
              className={`btn px-3 py-2 text-xs ${lock ? "btn-primary" : "btn-ghost"}`}
              onClick={() => setLock((v) => !v)}
              aria-pressed={lock}
              title={lock ? "Aspect ratio locked" : "Aspect ratio unlocked"}
            >
              {lock ? <Link2 size={14} className="mr-1 inline" /> : <Link2Off size={14} className="mr-1 inline" />}
              Aspect ratio
            </button>
            <button type="button" className="btn btn-ghost px-3 py-2 text-xs" onClick={resetDims}>
              <RotateCcw size={13} className="mr-1 inline" /> Reset
            </button>
          </div>

          <div className="grid gap-5 sm:grid-cols-2">
            <div>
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
                className="mt-3 w-full accent-[var(--primary)]"
                aria-label="Quality"
              />
              <p className="mt-1 text-xs text-[var(--muted)]">Applies to JPG and WebP output</p>
            </div>
          </div>
        </div>
      )}
      action={{ label: "Resize image", disabled, busy, onClick: process }}
      progress={progress}
      result={result}
      onReset={clearAll}
    />
  );
}
