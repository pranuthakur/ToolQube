"use client";

export interface ImgFile {
  name: string;
  size: number;
  type: string;
  lastModified: number;
  url: string;
  w: number;
  h: number;
}

export type OutFormat = "original" | "jpeg" | "png" | "webp";

export const FORMAT_LABELS: Record<OutFormat, string> = {
  original: "Original",
  jpeg: "JPG",
  png: "PNG",
  webp: "WebP",
};

export const MIME_EXT: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};

export function mimeFromName(name: string): string {
  const n = name.toLowerCase();
  if (/\.jpe?g$/.test(n)) return "image/jpeg";
  if (/\.webp$/.test(n)) return "image/webp";
  return "image/png";
}

export function formatFromMime(mime: string): string {
  if (mime.includes("jpeg") || mime.includes("jpg")) return "JPG";
  if (mime.includes("png")) return "PNG";
  if (mime.includes("webp")) return "WebP";
  return mime || "unknown";
}

export function isAcceptedImage(f: File): boolean {
  return /^image\/(jpe?g|png|webp)$/.test(f.type) || /\.(jpe?g|png|webp)$/i.test(f.name);
}

export function outMimeFor(format: OutFormat, srcType: string): string {
  return format === "original" ? (srcType || "image/png") : `image/${format}`;
}

/** Decode an image File; returns null when it can't be read as an image. */
export async function loadImageFile(f: File): Promise<ImgFile | null> {
  const url = URL.createObjectURL(f);
  try {
    const el = new Image();
    el.src = url;
    await el.decode();
    const w = el.naturalWidth, h = el.naturalHeight;
    if (!w || !h) { URL.revokeObjectURL(url); return null; }
    return {
      name: f.name,
      size: f.size,
      type: f.type || mimeFromName(f.name),
      lastModified: f.lastModified,
      url,
      w,
      h,
    };
  } catch {
    URL.revokeObjectURL(url);
    return null;
  }
}

/** Revoke a loaded image's object URL (safe to call with null). */
export function revokeImg(img: ImgFile | null) {
  if (img) URL.revokeObjectURL(img.url);
}

/** Draw `img` onto a canvas at `w`×`h`, flattening alpha for JPEG. */
export function drawToCanvas(
  img: HTMLImageElement,
  w: number,
  h: number,
  mime: string,
  transform?: (ctx: CanvasRenderingContext2D) => void
): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  const ctx = c.getContext("2d");
  if (!ctx) throw new Error("Canvas is not available in this browser.");
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  if (mime === "image/jpeg") {
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, c.width, c.height);
  }
  transform?.(ctx);
  return c;
}

export function canvasToBlob(c: HTMLCanvasElement, mime: string, quality?: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    c.toBlob((blob) => {
      if (!blob || blob.type !== mime) reject(new Error("The browser encoder cannot create " + mime + ". Choose another format."));
      else resolve(blob);
    }, mime, quality);
  });
}
