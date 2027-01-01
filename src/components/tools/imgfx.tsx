"use client";

import { JpegHint } from "./image-guidance";

import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "@/lib/toast";
import { baseName } from "@/lib/utils";
import { loadImageFile, canvasToBlob, type ImgFile, type OutFormat } from "./image-utils";

/* Shared helpers for the image tool batches. All processing is canvas/pixel
   based and runs fully in the browser. */

export const IMG_FORMATS: OutFormat[] = ["png", "jpeg", "webp"];
export const mimeFor = (f: OutFormat) => `image/${f}`;
export const extFor = (f: OutFormat) => (f === "jpeg" ? "jpg" : f);

export function loadSource(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Could not decode the selected image."));
    img.src = url;
  });
}

export function makeCanvas(w: number, h: number): HTMLCanvasElement {
  const W = Math.max(1, Math.round(w));
  const H = Math.max(1, Math.round(h));
  if (W > 32767 || H > 32767 || W * H > 80_000_000) {
    throw new Error("The output dimensions are too large to render safely in this browser.");
  }
  const c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  return c;
}

export function drawSource(
  img: HTMLImageElement,
  w: number,
  h: number,
  flatten = false
): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } {
  const canvas = makeCanvas(w, h);
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new Error("Canvas is not available in this browser.");
  if (flatten) {
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  return { canvas, ctx };
}

export function pixels(canvas: HTMLCanvasElement): ImageData {
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new Error("Canvas is not available in this browser.");
  return ctx.getImageData(0, 0, canvas.width, canvas.height);
}

export function putPixels(canvas: HTMLCanvasElement, data: ImageData) {
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas is not available in this browser.");
  ctx.putImageData(data, 0, 0);
}

export interface ImgOutput {
  blob: Blob;
  name: string;
  meta: string;
}

export async function encodeImg(
  canvas: HTMLCanvasElement,
  format: OutFormat,
  source: ImgFile,
  suffix: string
): Promise<ImgOutput> {
  const blob = await canvasToBlob(canvas, mimeFor(format), format === "jpeg" ? 0.94 : undefined);
  return {
    blob,
    name: `${baseName(source.name)}_${suffix}.${extFor(format)}`,
    meta: `${canvas.width} × ${canvas.height} px · ${format === "jpeg" ? "JPG" : format.toUpperCase()}`,
  };
}

/** Load an image File into an object-URL-backed ImgFile; null on failure. */
export function useSingleImage() {
  const [img, setImg] = useState<ImgFile | null>(null);
  const active = useRef<ImgFile | null>(null);
  const mounted = useRef(true);
  const request = useRef(0);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      request.current++;
      if (active.current) URL.revokeObjectURL(active.current.url);
      active.current = null;
    };
  }, []);

  const pick = useCallback(async (files: File[]): Promise<boolean> => {
    const file = files[0];
    if (!file) return false;
    if (file.size > 100 * 1024 * 1024) {
      toast("Choose an image smaller than 100 MB.");
      return false;
    }
    if (!/^image\/(jpeg|png|webp)$/i.test(file.type) && !/\.(jpe?g|png|webp)$/i.test(file.name)) {
      toast("Choose a JPG, PNG or WebP image.");
      return false;
    }
    const id = ++request.current;
    const next = await loadImageFile(file);
    if (!next) {
      toast("This image could not be decoded. Try another JPG, PNG or WebP file.");
      return false;
    }
    if (next.w > 32767 || next.h > 32767 || next.w * next.h > 80_000_000) {
      URL.revokeObjectURL(next.url);
      toast("This image is too large to edit safely in the browser.");
      return false;
    }
    if (!mounted.current || id !== request.current) {
      URL.revokeObjectURL(next.url);
      return false;
    }
    const prev = active.current;
    active.current = next;
    setImg(next);
    if (prev) URL.revokeObjectURL(prev.url);
    return true;
  }, []);

  const clear = useCallback(() => {
    request.current++;
    if (active.current) URL.revokeObjectURL(active.current.url);
    active.current = null;
    setImg(null);
  }, []);

  return { img, pick, clear, setImg };
}

export function useBlobUrl(blob: Blob | null): string {
  const [url, setUrl] = useState("");
  useEffect(() => {
    if (!blob) {
      setUrl("");
      return;
    }
    const u = URL.createObjectURL(blob);
    setUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [blob]);
  return url;
}

/* ---------- colour helpers ---------- */

export function hexToRgb(hex: string): [number, number, number] {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) throw new Error("Enter a hex color like #b85432.");
  const v = parseInt(m[1], 16);
  return [(v >> 16) & 255, (v >> 8) & 255, v & 255];
}

export function rgbToHsl(r: number, g: number, b: number): [number, number, number] {
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h: number;
  if (max === r) h = ((g - b) / d + (g < b ? 6 : 0));
  else if (max === g) h = (b - r) / d + 2;
  else h = (r - g) / d + 4;
  return [h / 6, s, l];
}

export function hslToRgb(h: number, s: number, l: number): [number, number, number] {
  if (s === 0) {
    const v = Math.round(l * 255);
    return [v, v, v];
  }
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  const hue = (t: number) => {
    if (t < 0) t += 1;
    if (t > 1) t -= 1;
    if (t < 1 / 6) return p + (q - p) * 6 * t;
    if (t < 1 / 2) return q;
    if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
    return p;
  };
  return [Math.round(hue(h + 1 / 3) * 255), Math.round(hue(h) * 255), Math.round(hue(h - 1 / 3) * 255)];
}

export function clamp255(v: number): number {
  return v < 0 ? 0 : v > 255 ? 255 : v;
}

export function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

/* ---------- small UI atoms ---------- */

export function SliderField({
  label, value, min, max, step = 1, onChange, display,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  onChange: (v: number) => void;
  display?: string;
}) {
  return (
    <label className="block space-y-1.5 text-sm">
      <span className="text-[var(--muted)]">
        {label} · {display ?? value}
      </span>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(+e.target.value)}
        className="w-full accent-[var(--primary)]"
        aria-label={label}
      />
    </label>
  );
}

export function FormatSelect({
  value, onChange, allowOriginal = false,
}: {
  value: OutFormat | "original";
  onChange: (v: OutFormat | "original") => void;
  allowOriginal?: boolean;
}) {
  return (
    <div className="grid min-w-0 gap-1"><label className="label-mono block">
      Output format
      <select
        aria-label="Output format"
        className="input mt-1 block w-full"
        value={value}
        onChange={(e) => onChange(e.target.value as OutFormat | "original")}
      >
        {allowOriginal && <option value="original">Original</option>}
        <option value="png">PNG</option>
        <option value="jpeg">JPG</option>
        <option value="webp">WebP</option>
      </select>
    </label>{value === "jpeg" && <JpegHint />}</div>
  );
}

export function ColorField({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  return (
    <label className="flex items-center gap-2 text-sm">
      <input
        type="color"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="h-9 w-12 cursor-pointer rounded-lg border border-[var(--line)] bg-transparent p-1"
        aria-label={label}
      />
      <span className="text-[var(--muted)]">{label}</span>
      <span className="font-mono text-xs text-[var(--muted)]">{value}</span>
    </label>
  );
}

/**
 * Live preview: renders `draw(src, canvas)` into a <canvas ref> at a capped
 * resolution whenever `image` or `deps` change. `draw` receives the decoded
 * source image and the (already sized) destination canvas.
 */
export function usePreview(
  image: ImgFile | null,
  draw: (src: HTMLImageElement, canvas: HTMLCanvasElement) => void,
  deps: unknown[]
) {
  const ref = useRef<HTMLCanvasElement>(null);
  const seq = useRef(0);
  useEffect(() => {
    const id = ++seq.current;
    let live = true;
    const cv = ref.current;
    if (!image || !cv) return () => { live = false; };
    loadSource(image.url)
      .then((src) => {
        if (!live || seq.current !== id || !ref.current) return;
        const scale = Math.min(1, 720 / Math.max(src.naturalWidth, src.naturalHeight));
        ref.current.width = Math.max(1, Math.round(src.naturalWidth * scale));
        ref.current.height = Math.max(1, Math.round(src.naturalHeight * scale));
        const ctx = ref.current.getContext("2d");
        if (!ctx) return;
        ctx.clearRect(0, 0, ref.current.width, ref.current.height);
        try {
          draw(src, ref.current);
        } catch (e) {
          toast(e instanceof Error ? e.message : "Could not render this preview.");
        }
      })
      .catch(() => {});
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [image, ...deps]);
  return ref;
}

/** Draw `src` onto `canvas` covering it fully (letterboxed by caller if needed). */
export function coverDraw(
  ctx: CanvasRenderingContext2D,
  src: HTMLImageElement,
  w: number,
  h: number
) {
  ctx.drawImage(src, 0, 0, w, h);
}

export function outMime(format: OutFormat | "original", srcType: string): string {
  return format === "original" ? srcType || "image/png" : mimeFor(format);
}
