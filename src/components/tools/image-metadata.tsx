"use client";

import { useState, useCallback, useEffect, useRef } from "react";
import { Copy, Check, ScanSearch } from "lucide-react";
import { UploadZone } from "@/components/upload-zone";
import { toast } from "@/lib/toast";
import { fmtSize, IMG_ALL_ACCEPT } from "@/lib/utils";
import { SectionLabel } from "./shared";
import {
  type ImgFile, isAcceptedImage, loadImageFile, revokeImg, formatFromMime,
} from "./image-utils";

function gcd(a: number, b: number): number {
  return b === 0 ? a : gcd(b, a % b);
}

function aspectLabel(w: number, h: number): string {
  const g = gcd(w, h);
  const rw = w / g, rh = h / g;
  if (rw <= 64 && rh <= 64) return `${rw}:${rh}`;
  return `${(w / h).toFixed(2)}:1`;
}

type Transparency = "yes" | "no" | "unknown";

async function detectTransparency(img: ImgFile): Promise<Transparency> {
  if (img.type === "image/jpeg" || /\.jpe?g$/i.test(img.name)) return "no"; // JPEG has no alpha
  try {
    const el = new Image();
    el.src = img.url;
    await el.decode();
    const scale = Math.min(1, 256 / Math.max(img.w, img.h));
    const c = document.createElement("canvas");
    c.width = Math.max(1, Math.round(img.w * scale));
    c.height = Math.max(1, Math.round(img.h * scale));
    const ctx = c.getContext("2d", { willReadFrequently: true });
    if (!ctx) return "unknown";
    ctx.drawImage(el, 0, 0, c.width, c.height);
    const data = ctx.getImageData(0, 0, c.width, c.height).data;
    for (let i = 3; i < data.length; i += 4) {
      if (data[i] < 255) return "yes";
    }
    return "no";
  } catch {
    return "unknown";
  }
}

interface Row { label: string; value: string }

export function MetadataTool() {
  const [img, setImg] = useState<ImgFile | null>(null);
  const [alpha, setAlpha] = useState<Transparency>("unknown");
  const [copied, setCopied] = useState(false);
  const imgRef = useRef<ImgFile | null>(null);
  imgRef.current = img;

  const addFiles = useCallback(async (fs: File[]) => {
    const f = fs.find(isAcceptedImage);
    if (!f) { toast("⚠ Please drop a JPG, PNG or WebP image."); return; }
    const loaded = await loadImageFile(f);
    if (!loaded) { toast("⚠ That file couldn't be read as an image."); return; }
    revokeImg(imgRef.current);
    setImg(loaded);
    setAlpha("unknown");
    setCopied(false);
    detectTransparency(loaded).then(setAlpha);
  }, []);

  const clear = useCallback(() => {
    revokeImg(imgRef.current);
    setImg(null);
    setAlpha("unknown");
  }, []);

  useEffect(() => () => revokeImg(imgRef.current), []);

  const rows: Row[] = img ? [
    { label: "File name", value: img.name },
    { label: "Format", value: formatFromMime(img.type).toUpperCase() },
    { label: "MIME type", value: img.type || "unknown" },
    { label: "File size", value: fmtSize(img.size) },
    { label: "Dimensions", value: `${img.w} × ${img.h} px` },
    { label: "Megapixels", value: `${((img.w * img.h) / 1_000_000).toFixed(2)} MP` },
    { label: "Aspect ratio", value: aspectLabel(img.w, img.h) },
    {
      label: "Transparency",
      value: alpha === "yes" ? "Yes — image contains transparent pixels"
        : alpha === "no" ? "No"
        : "Couldn't determine",
    },
    {
      label: "Last modified",
      value: img.lastModified ? new Date(img.lastModified).toLocaleString() : "Not available",
    },
  ] : [];

  const copyMeta = async () => {
    if (!img) return;
    const text = rows.map((r) => `${r.label}: ${r.value}`).join("\n");
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      toast("📋 Metadata copied to clipboard.");
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast("⚠ Clipboard isn't available in this browser.");
    }
  };

  return (
    <div className="space-y-6">
      <UploadZone
        accept={IMG_ALL_ACCEPT}
        multiple={false}
        onFiles={addFiles}
        title="Drop an image here"
        subtitle="JPG, PNG or WebP — inspected locally, never uploaded"
      />
      {img && (
        <div className="card p-5">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-start">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={img.url}
              alt={img.name}
              className="mx-auto max-h-48 rounded-lg border border-[var(--line)] bg-[repeating-conic-gradient(var(--line)_0%_25%,transparent_0%_50%)_0_0/16px_16px object-contain sm:mx-0"
            />
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <ScanSearch size={16} className="text-[var(--primary)]" />
                <SectionLabel>Image properties</SectionLabel>
              </div>
              <dl className="divide-y divide-[var(--line)] text-sm">
                {rows.map((r) => (
                  <div key={r.label} className="flex items-baseline justify-between gap-4 py-2">
                    <dt className="shrink-0 text-[var(--muted)]">{r.label}</dt>
                    <dd className="min-w-0 truncate text-right font-medium" title={r.value}>{r.value}</dd>
                  </div>
                ))}
              </dl>
              <div className="mt-4 flex flex-wrap gap-2">
                <button type="button" className="btn btn-primary px-4 py-2 text-xs" onClick={copyMeta}>
                  {copied ? <Check size={14} className="mr-1 inline" /> : <Copy size={14} className="mr-1 inline" />}
                  {copied ? "Copied" : "Copy metadata"}
                </button>
                <button type="button" className="btn btn-ghost px-4 py-2 text-xs" onClick={clear}>
                  Clear
                </button>
              </div>
              <p className="mt-3 text-xs text-[var(--muted)]">
                File-level properties only — camera EXIF data (such as GPS) is not extracted.
              </p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
