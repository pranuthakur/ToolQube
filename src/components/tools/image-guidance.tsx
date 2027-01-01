"use client";

import { useEffect, useState } from "react";
﻿import { fmtSize } from "@/lib/utils";
import { formatFromMime } from "./image-utils";
import { InputGuidance } from "./media-guidance";

export function ImageFacts({ img }: { img: { w: number; h: number; size: number; type: string } }) {
  return <p className="min-w-0 break-words text-sm tabular-nums text-[var(--muted)]">
    Original image: {img.w}×{img.h} px · {formatFromMime(img.type)} · {fmtSize(img.size)}
  </p>;
}

export function JpegHint({ white = false }: { white?: boolean }) {
  return <InputGuidance>JPEG does not support transparency. {white
    ? "Transparent areas will be white."
    : "Choose PNG to keep transparent areas."}</InputGuidance>;
}

const bitmaps = new WeakMap<File, Promise<ImageBitmap>>();

// Keep at most one in-budget bitmap per picker until processing takes ownership.
export function takeBitmap(file: File) {
  const bitmap = bitmaps.get(file);
  bitmaps.delete(file);
  return bitmap ?? createImageBitmap(file);
}

export function useImageInfo(file?: File) {
  const [info, setInfo] = useState<{ file: File; w: number; h: number; error: string }>();
  useEffect(() => {
    if (!file || /\.tqrgba$/i.test(file.name)) { setInfo(undefined); return; }
    let active = true;
    if (typeof createImageBitmap !== "function") {
      setInfo({file, w: 0, h: 0, error: "This browser cannot decode images locally. Try a browser with ImageBitmap support."});
      return;
    }
    const task = createImageBitmap(file);
    bitmaps.set(file, task);
    void task.then(bitmap => {
      if (!active) return;
      const w = bitmap.width, h = bitmap.height;
      const error = w * h > 4_000_000 ? "Resize to 4 megapixels or less first." : "";
      setInfo({file, w, h, error});
      if (error && bitmaps.get(file) === task) { bitmap.close(); bitmaps.delete(file); }
    }).catch(() => {
      if (active) setInfo({file, w: 0, h: 0, error: "Cannot decode the image. Try a fresh PNG or JPEG."});
    });
    return () => {
      active = false;
      if (bitmaps.get(file) === task) {
        bitmaps.delete(file);
        void task.then(bitmap => bitmap.close()).catch(() => {});
      }
    };
  }, [file]);
  return info && info.file === file ? { ...info, type: info.file.type, size: info.file.size } : null;
}
