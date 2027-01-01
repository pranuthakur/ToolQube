"use client";

import { ImageFacts, JpegHint } from "./image-guidance";

import { GuidedInput, InputGuidance, InlineValidationMessage } from "./media-guidance";

import type * as React from "react";
import { useState, useCallback, useEffect, useRef } from "react";
import { UploadZone } from "@/components/upload-zone";
import { toast } from "@/lib/toast";
import { fmtSize, baseName, IMG_ALL_ACCEPT, cn } from "@/lib/utils";
import { Shell } from "./shell";
import { useProcessor, SectionLabel } from "./shared";
import {
  type ImgFile, type OutFormat, FORMAT_LABELS, MIME_EXT,
  isAcceptedImage, loadImageFile, revokeImg, outMimeFor,
  drawToCanvas, canvasToBlob,
} from "./image-utils";

function useImageUpload(setResult: (r: { blob: Blob; name: string; meta: string } | null) => void) {
  const [img, setImg] = useState<(ImgFile & { file: File }) | null>(null);
  const request = useRef(0);
  const imgRef = useRef<ImgFile | null>(null);
  imgRef.current = img;

  const addFiles = useCallback(async (fs: File[]) => {
    const f = fs.find(isAcceptedImage);
    if (!f) { toast("⚠ Please drop a JPG, PNG or WebP image."); return; }
    const id = ++request.current;
    const loaded = await loadImageFile(f);
    if (id !== request.current) { revokeImg(loaded); return; }
    if (!loaded) { toast("⚠ That file couldn't be read as an image."); return; }
    revokeImg(imgRef.current);
    setImg({ ...loaded, file: f });
    setResult(null);
    return true;
  }, [setResult]);

  const clear = useCallback(() => {
    request.current++;
    revokeImg(imgRef.current);
    setImg(null);
  }, []);

  // Revoke on unmount.
  useEffect(() => () => { request.current++; revokeImg(imgRef.current); }, []);

  return { img, addFiles, clear };
}

function useResultUrl(result: { blob: Blob } | null) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!result) { setUrl(null); return; }
    const u = URL.createObjectURL(result.blob);
    setUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [result]);
  return url;
}

function ResultThumb({ url }: { url: string | null }) {
  if (!url) return null;
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={url}
      alt="Result preview"
      className="h-16 w-16 rounded-lg border border-[var(--line)] bg-[repeating-conic-gradient(var(--line)_0%_25%,transparent_0%_50%)_0_0/12px_12px object-contain"
    />
  );
}

function FormatQualityOptions({
  img, format, setFormat, quality, setQuality, showPngNote = true,
}: {
  img: ImgFile;
  format: OutFormat;
  setFormat: (f: OutFormat) => void;
  quality: number;
  setQuality: (q: number) => void;
  showPngNote?: boolean;
}) {
  const outMime = outMimeFor(format, img.type);
  const outIsPng = outMime === "image/png";
  return (
    <div className="grid gap-5 sm:grid-cols-2">
      <div>
        <SectionLabel>Output format</SectionLabel>
        {outMime === "image/jpeg" && img.type !== outMime && <JpegHint white />}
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
        {showPngNote && outIsPng && (
          <p className="mt-2 rounded-lg border border-[rgba(var(--secondary-rgb),0.4)] bg-[rgba(var(--secondary-rgb),0.1)] px-3 py-2 text-xs text-[var(--muted)]">
            PNG is lossless — quality has no effect. For smaller files choose
            <strong className="text-[var(--primary-strong)]"> WebP</strong> or
            <strong className="text-[var(--primary-strong)]"> JPG</strong>.
          </p>
        )}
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
  );
}

function ImagePreviewCard({ img, children, resultUrl }: {
  img: ImgFile;
  children?: React.ReactNode;
  resultUrl?: string | null;
}) {
  return (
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
        {children}
        {resultUrl && (
          <div className="mt-3 flex items-center gap-3">
            <ResultThumb url={resultUrl} />
            <p className="text-xs text-[var(--muted)]">Result preview</p>
          </div>
        )}
      </div>
    </div>
  );
}

/* ============================================================
   IMAGE CROPPER
   ============================================================ */
type AspectKey = "free" | "1:1" | "4:3" | "16:9" | "3:2" | "custom";
const ASPECTS: { key: AspectKey; label: string; ratio: number | null }[] = [
  { key: "free", label: "Free", ratio: null },
  { key: "1:1", label: "1:1", ratio: 1 },
  { key: "4:3", label: "4:3", ratio: 4 / 3 },
  { key: "16:9", label: "16:9", ratio: 16 / 9 },
  { key: "3:2", label: "3:2", ratio: 3 / 2 },
  { key: "custom", label: "Custom", ratio: -1 },
];

interface CropRect { x: number; y: number; w: number; h: number } // fractions of image

const FULL_CROP: CropRect = { x: 0, y: 0, w: 1, h: 1 };
const MIN_FRAC = 0.03;

export function CropTool() {
  const { progress, result, setResult, busy, run, reset } = useProcessor();
  const { img, addFiles, clear } = useImageUpload(setResult);
  const [crop, setCrop] = useState<CropRect>(FULL_CROP);
  const [aspectKey, setAspectKey] = useState<AspectKey>("free");
  const [customW, setCustomW] = useState("1");
  const [customH, setCustomH] = useState("1");
  const [format, setFormat] = useState<OutFormat>("original");
  const [quality, setQuality] = useState(90);
  const resultUrl = useResultUrl(result);

  const frameRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<{
    mode: "move" | "nw" | "ne" | "sw" | "se";
    startX: number; startY: number;
    startCrop: CropRect;
    ratio: number | null;
  } | null>(null);

  const lockedRatio = aspectKey === "custom"
    ? (parseFloat(customW) > 0 && parseFloat(customH) > 0 ? parseFloat(customW) / parseFloat(customH) : null)
    : ASPECTS.find((a) => a.key === aspectKey)?.ratio ?? null;

  // Display size of the image inside the frame (letterbox-free: frame hugs image).
  const disp = img ? (() => {
    const maxW = 560, maxH = 380;
    const s = Math.min(maxW / img.w, maxH / img.h);
    return { w: img.w * s, h: img.h * s };
  })() : null;

  const fracFromEvent = (e: React.PointerEvent) => {
    const r = frameRef.current!.getBoundingClientRect();
    return { fx: (e.clientX - r.left) / r.width, fy: (e.clientY - r.top) / r.height };
  };

  const clamp01 = (v: number, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v));

  const beginDrag = (mode: "move" | "nw" | "ne" | "sw" | "se") => (e: React.PointerEvent) => {
    e.preventDefault();
    (e.target as HTMLElement).setPointerCapture?.(e.pointerId);
    // store the fraction-space ratio so corner drags keep the pixel aspect
    const fr = lockedRatio && img ? lockedRatio * (img.h / img.w) : null;
    dragRef.current = { mode, startX: e.clientX, startY: e.clientY, startCrop: { ...crop }, ratio: fr };
  };

  const onMove = (e: React.PointerEvent) => {
    const d = dragRef.current;
    if (!d || !disp) return;
    const dx = (e.clientX - d.startX) / disp.w;
    const dy = (e.clientY - d.startY) / disp.h;
    const s = d.startCrop;
    let { x, y, w, h } = s;
    if (d.mode === "move") {
      x = clamp01(s.x + dx, 0, 1 - s.w);
      y = clamp01(s.y + dy, 0, 1 - s.h);
    } else {
      // resize: anchor is the corner opposite the dragged one
      const anchorX = d.mode.includes("e") ? s.x : s.x + s.w;
      const anchorY = d.mode.includes("s") ? s.y : s.y + s.h;
      let cx = clamp01(fracFromEvent(e).fx, 0, 1), cy = clamp01(fracFromEvent(e).fy, 0, 1);
      w = Math.abs(cx - anchorX); h = Math.abs(cy - anchorY);
      if (d.ratio && w > 0) {
        h = w / d.ratio;
        // if height overflows, scale width down to fit
        if (h > 1 || (d.mode.includes("s") ? anchorY + h > 1 : anchorY - h < 0)) {
          h = d.mode.includes("s") ? 1 - anchorY : anchorY;
          w = h * d.ratio;
        }
      }
      w = Math.max(MIN_FRAC, Math.min(w, 1));
      h = Math.max(MIN_FRAC, Math.min(h, 1));
      x = Math.min(anchorX, d.mode.includes("e") ? anchorX + w : anchorX - w);
      y = Math.min(anchorY, d.mode.includes("s") ? anchorY + h : anchorY - h);
      x = clamp01(x, 0, 1 - w); y = clamp01(y, 0, 1 - h);
    }
    setCrop({ x, y, w, h });
  };

  const endDrag = () => { dragRef.current = null; };

  const pickAspect = (key: AspectKey) => {
    setAspectKey(key);
    if (!img || key === "free" || key === "custom") return;
    const r = ASPECTS.find((a) => a.key === key)!.ratio!;
    // crop fractions live in displayed-box space; convert pixel ratio to
    // fraction ratio: wf/hf = r * (img.h / img.w)
    const fr = r * (img.h / img.w);
    let w = 1, h = 1 / fr;
    if (h > 1) { h = 1; w = fr; }
    setCrop({ x: (1 - w) / 2, y: (1 - h) / 2, w, h });
  };

  const croppedWidth = img ? Math.max(1, Math.round(crop.w * img.w)) : 0;
  const croppedHeight = img ? Math.max(1, Math.round(crop.h * img.h)) : 0;
  const cropError = img && (Math.round(crop.x * img.w) + croppedWidth > img.w || Math.round(crop.y * img.h) + croppedHeight > img.h)
    ? "Move the crop slightly inward so all pixels fit inside the image." : "";
  const resetCrop = () => setCrop(FULL_CROP);

  const process = () => run(async (setP) => {
    if (!img) return;
    const mime = outMimeFor(format, img.type);
    if (!MIME_EXT[mime]) throw new Error("Unsupported output format.");
    const sx = Math.round(crop.x * img.w), sy = Math.round(crop.y * img.h);
    const sw = Math.max(1, Math.round(crop.w * img.w)), sh = Math.max(1, Math.round(crop.h * img.h));
    setP(30, "Cropping image…");
    const el = new Image(); el.src = img.url; await el.decode();
    const c = drawToCanvas(el, sw, sh, mime, (ctx) => {
      ctx.drawImage(el, sx, sy, sw, sh, 0, 0, sw, sh);
    });
    setP(80, "Encoding image…");
    const blob = await canvasToBlob(c, mime, mime === "image/png" ? undefined : quality / 100);
    setResult({
      blob,
      name: `${baseName(img.name)}_cropped.${MIME_EXT[mime]}`,
      original: img.file,
      meta: `${sw}×${sh} px · ${fmtSize(img.size)} → ${fmtSize(blob.size)}`,
    });
  });

  // wrap addFiles to reset crop on new image
  const addAndReset = useCallback(async (fs: File[]) => {
    if (!await addFiles(fs)) return;
    // addFiles sets img asynchronously; reset crop state optimistically
    setCrop(FULL_CROP);
    setAspectKey("free");
  }, [addFiles]);

  return (
    <Shell
      upload={
        <UploadZone accept={IMG_ALL_ACCEPT} multiple={false} onFiles={addAndReset}
          title="Drop an image here" subtitle="JPG, PNG or WebP — cropped locally, never uploaded" />
      }
      preview={img && (
        <div className="space-y-4">
          <ImagePreviewCard img={img} resultUrl={resultUrl} />
          {disp && (
            <div className="card p-4">
              <SectionLabel>Crop area — drag to move, drag corners to resize</SectionLabel>
              <div
                ref={frameRef}
                className="relative mx-auto touch-none select-none overflow-hidden rounded-lg border border-[var(--line)]"
                style={{ width: disp.w, height: disp.h, maxWidth: "100%" }}
                onPointerMove={onMove}
                onPointerUp={endDrag}
                onPointerCancel={endDrag}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={img.url} alt={img.name} draggable={false} className="pointer-events-none absolute inset-0 h-full w-full" />
                <div
                  className="absolute border-2 border-[var(--primary)]"
                  style={{
                    left: `${crop.x * 100}%`, top: `${crop.y * 100}%`,
                    width: `${crop.w * 100}%`, height: `${crop.h * 100}%`,
                    boxShadow: "0 0 0 9999px rgba(20,16,12,0.45)",
                    cursor: "move",
                    touchAction: "none",
                  }}
                  onPointerDown={beginDrag("move")}
                >
                  {(["nw", "ne", "sw", "se"] as const).map((c) => (
                    <div
                      key={c}
                      onPointerDown={beginDrag(c)}
                      className={cn(
                        "absolute h-4 w-4 rounded-full border-2 border-white bg-[var(--primary)]",
                        c.includes("n") ? "-top-2" : "-bottom-2",
                        c.includes("w") ? "-left-2" : "-right-2",
                        c === "nw" || c === "se" ? "cursor-nwse-resize" : "cursor-nesw-resize"
                      )}
                    />
                  ))}
                </div>
              </div>
            </div>
          )}
          <div className="card space-y-4 p-5">
            <div>
              <SectionLabel>Aspect ratio</SectionLabel>
              <InputGuidance>Selected area: {croppedWidth} × {croppedHeight} pixels. Drag the corners to resize.</InputGuidance>
              {cropError && <InlineValidationMessage>{cropError}</InlineValidationMessage>}
              <div className="flex flex-wrap gap-2">
                {ASPECTS.map((a) => (
                  <button
                    key={a.key}
                    type="button"
                    onClick={() => pickAspect(a.key)}
                    className={cn("btn px-3.5 py-1.5 text-xs", aspectKey === a.key ? "btn-primary" : "btn-ghost")}
                  >
                    {a.label}
                  </button>
                ))}
              </div>
              {aspectKey === "custom" && (
                <div className="mt-3 flex flex-wrap items-center gap-2 text-sm">
                  <GuidedInput className="input w-20" type="number" step="any" min={1} value={customW} onChange={(e) => setCustomW(e.target.value)} aria-label="Custom ratio width" />
                  <span className="text-[var(--muted)]">:</span>
                  <GuidedInput className="input w-20" type="number" step="any" min={1} value={customH} onChange={(e) => setCustomH(e.target.value)} aria-label="Custom ratio height" />
                  <button type="button" disabled={!lockedRatio || Number(customW) < 1 || Number(customH) < 1} className="btn btn-ghost px-3 py-1.5 text-xs" onClick={() => {
                    const r = lockedRatio;
                    if (img && r) {
                      const fr = r * (img.h / img.w);
                      let w = 1, h = 1 / fr;
                      if (h > 1) { h = 1; w = fr; }
                      setCrop({ x: (1 - w) / 2, y: (1 - h) / 2, w, h });
                    }
                  }}>Apply</button>
                </div>
              )}
            </div>
            <div className="flex flex-wrap gap-2">
              <button type="button" className="btn btn-ghost px-3.5 py-1.5 text-xs" onClick={resetCrop}>Reset crop</button>
            </div>
            <FormatQualityOptions img={img} format={format} setFormat={setFormat} quality={quality} setQuality={setQuality} />
          </div>
        </div>
      )}
      action={{ label: "Crop image", disabled: !img || !!cropError, busy, onClick: process }}
      progress={progress}
      result={result}
      onReset={() => { clear(); reset(); }}
    />
  );
}

/* ============================================================
   IMAGE ROTATOR
   ============================================================ */
export function RotateImgTool() {
  const { progress, result, setResult, busy, run, reset } = useProcessor();
  const { img, addFiles, clear } = useImageUpload(setResult);
  const [angle, setAngle] = useState(0);
  const [format, setFormat] = useState<OutFormat>("original");
  const [quality, setQuality] = useState(90);
  const resultUrl = useResultUrl(result);

  const norm = ((angle % 360) + 360) % 360;
  const rad = (norm * Math.PI) / 180;
  // bounding-box dims for arbitrary angles
  const cos = Math.abs(Math.cos(rad)), sin = Math.abs(Math.sin(rad));
  const outW = img ? Math.max(1, Math.round(img.w * cos + img.h * sin)) : 0;
  const outH = img ? Math.max(1, Math.round(img.h * cos + img.w * sin)) : 0;

  const step = (d: number) => setAngle((a) => a + d);

  const process = () => run(async (setP) => {
    if (!img) return;
    const mime = outMimeFor(format, img.type);
    if (!MIME_EXT[mime]) throw new Error("Unsupported output format.");
    setP(30, "Rotating image…");
    const el = new Image(); el.src = img.url; await el.decode();
    const c = drawToCanvas(el, outW, outH, mime, (ctx) => {
      ctx.translate(outW / 2, outH / 2);
      ctx.rotate(rad);
      ctx.drawImage(el, -img.w / 2, -img.h / 2, img.w, img.h);
    });
    setP(80, "Encoding image…");
    const blob = await canvasToBlob(c, mime, mime === "image/png" ? undefined : quality / 100);
    setResult({
      blob,
      name: `${baseName(img.name)}_rotated.${MIME_EXT[mime]}`,
      original: img.file,
      meta: `${img.w}×${img.h} → ${outW}×${outH} · ${fmtSize(img.size)} → ${fmtSize(blob.size)}`,
    });
  });

  return (
    <Shell
      upload={
        <UploadZone accept={IMG_ALL_ACCEPT} multiple={false} onFiles={addFiles}
          title="Drop an image here" subtitle="JPG, PNG or WebP — rotated locally, never uploaded" />
      }
      preview={img && (
        <div className="space-y-4">
          <ImagePreviewCard img={img} resultUrl={resultUrl}>
            <div className="mt-3 inline-block overflow-hidden rounded-lg border border-[var(--line)] bg-[repeating-conic-gradient(var(--line)_0%_25%,transparent_0%_50%)_0_0/16px_16px p-3">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={img.url}
                alt="Rotation preview"
                draggable={false}
                className="max-h-40 max-w-56 object-contain transition-transform duration-200"
                style={{ transform: `rotate(${norm}deg)` }}
              />
            </div>
          </ImagePreviewCard>
          <div className="card space-y-4 p-5">
            <div>
              <SectionLabel>Rotate</SectionLabel>
              <div className="flex flex-wrap items-center gap-2">
                <button type="button" className="btn btn-ghost px-4 py-2 text-xs" onClick={() => step(-90)}>⟲ 90°</button>
                <button type="button" className="btn btn-ghost px-4 py-2 text-xs" onClick={() => step(90)}>⟳ 90°</button>
                <button type="button" className="btn btn-ghost px-4 py-2 text-xs" onClick={() => setAngle((a) => a + 180)}>180°</button>
                <div className="flex items-center gap-2">
                  <input
                    className="input w-24"
                    type="number"
                    value={angle}
                    onChange={(e) => setAngle(+e.target.value || 0)}
                    aria-label="Custom angle in degrees"
                  />
                  <span className="text-sm text-[var(--muted)]">°</span>
                </div>
                <button type="button" className="btn btn-ghost px-3 py-2 text-xs" onClick={() => setAngle(0)}>Reset</button>
              </div>
            </div>
            <FormatQualityOptions img={img} format={format} setFormat={setFormat} quality={quality} setQuality={setQuality} />
          </div>
        </div>
      )}
      action={{ label: "Rotate image", disabled: !img, busy, onClick: process }}
      progress={progress}
      result={result}
      onReset={() => { clear(); reset(); setAngle(0); }}
    />
  );
}

/* ============================================================
   IMAGE FLIPPER
   ============================================================ */
export function FlipTool() {
  const { progress, result, setResult, busy, run, reset } = useProcessor();
  const { img, addFiles, clear } = useImageUpload(setResult);
  const [flipH, setFlipH] = useState(false);
  const [flipV, setFlipV] = useState(false);
  const [format, setFormat] = useState<OutFormat>("original");
  const [quality, setQuality] = useState(90);
  const resultUrl = useResultUrl(result);

  const previewTransform = `scale(${flipH ? -1 : 1}, ${flipV ? -1 : 1})`;

  const process = () => run(async (setP) => {
    if (!img) return;
    const mime = outMimeFor(format, img.type);
    if (!MIME_EXT[mime]) throw new Error("Unsupported output format.");
    setP(30, "Flipping image…");
    const el = new Image(); el.src = img.url; await el.decode();
    const c = drawToCanvas(el, img.w, img.h, mime, (ctx) => {
      ctx.translate(img.w / 2, img.h / 2);
      ctx.scale(flipH ? -1 : 1, flipV ? -1 : 1);
      ctx.drawImage(el, -img.w / 2, -img.h / 2, img.w, img.h);
    });
    setP(80, "Encoding image…");
    const blob = await canvasToBlob(c, mime, mime === "image/png" ? undefined : quality / 100);
    const mode = flipH && flipV ? "flipped" : flipH ? "h-flipped" : flipV ? "v-flipped" : "flipped";
    setResult({
      blob,
      name: `${baseName(img.name)}_${mode}.${MIME_EXT[mime]}`,
      original: img.file,
      meta: `${img.w}×${img.h} · ${fmtSize(img.size)} → ${fmtSize(blob.size)}`,
    });
  });

  return (
    <Shell
      upload={
        <UploadZone accept={IMG_ALL_ACCEPT} multiple={false} onFiles={addFiles}
          title="Drop an image here" subtitle="JPG, PNG or WebP — flipped locally, never uploaded" />
      }
      preview={img && (
        <div className="space-y-4">
          <ImagePreviewCard img={img} resultUrl={resultUrl}>
            <div className="mt-3 inline-block overflow-hidden rounded-lg border border-[var(--line)] bg-[repeating-conic-gradient(var(--line)_0%_25%,transparent_0%_50%)_0_0/16px_16px p-3">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={img.url}
                alt="Flip preview"
                draggable={false}
                className="max-h-40 max-w-56 object-contain transition-transform duration-200"
                style={{ transform: previewTransform }}
              />
            </div>
          </ImagePreviewCard>
          <div className="card space-y-4 p-5">
            <div>
              <SectionLabel>Flip</SectionLabel>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  className={cn("btn px-4 py-2 text-xs", flipH ? "btn-primary" : "btn-ghost")}
                  onClick={() => setFlipH((v) => !v)}
                  aria-pressed={flipH}
                >
                  ⇋ Horizontal
                </button>
                <button
                  type="button"
                  className={cn("btn px-4 py-2 text-xs", flipV ? "btn-primary" : "btn-ghost")}
                  onClick={() => setFlipV((v) => !v)}
                  aria-pressed={flipV}
                >
                  ⇅ Vertical
                </button>
                <button
                  type="button"
                  className="btn btn-ghost px-4 py-2 text-xs"
                  onClick={() => { setFlipH(false); setFlipV(false); }}
                >
                  Reset
                </button>
              </div>
            </div>
            <FormatQualityOptions img={img} format={format} setFormat={setFormat} quality={quality} setQuality={setQuality} />
          </div>
        </div>
      )}
      action={{ label: "Flip image", disabled: !img, busy, onClick: process }}
      progress={progress}
      result={result}
      onReset={() => { clear(); reset(); setFlipH(false); setFlipV(false); }}
    />
  );
}

/* ============================================================
   IMAGE CONVERTER
   ============================================================ */
export function ConvertImgTool() {
  const { progress, result, setResult, busy, run, reset } = useProcessor();
  const { img, addFiles, clear } = useImageUpload(setResult);
  const [format, setFormat] = useState<OutFormat>("png");
  const [quality, setQuality] = useState(90);
  const resultUrl = useResultUrl(result);

  const process = () => run(async (setP) => {
    if (!img) return;
    const mime = outMimeFor(format, img.type);
    if (!MIME_EXT[mime]) throw new Error("Unsupported output format.");
    setP(30, "Converting image…");
    const el = new Image(); el.src = img.url; await el.decode();
    const c = drawToCanvas(el, img.w, img.h, mime, (ctx) => {
      ctx.drawImage(el, 0, 0, img.w, img.h);
    });
    setP(80, "Encoding image…");
    const blob = await canvasToBlob(c, mime, mime === "image/png" ? undefined : quality / 100);
    const delta = blob.size - img.size;
    const pct = img.size ? Math.round((Math.abs(delta) / img.size) * 100) : 0;
    const meta = delta < 0
      ? `${fmtSize(img.size)} → ${fmtSize(blob.size)} (−${fmtSize(img.size - blob.size)}, ${pct}% smaller)`
      : delta > 0
        ? `${fmtSize(img.size)} → ${fmtSize(blob.size)} (+${fmtSize(delta)}, ${pct}% larger — already near-optimal)`
        : `${fmtSize(img.size)} → ${fmtSize(blob.size)} (same size)`;
    setResult({
      blob,
      name: `${baseName(img.name)}.${MIME_EXT[mime]}`,
      original: img.file,
      meta,
    });
  });

  return (
    <Shell
      upload={
        <UploadZone accept={IMG_ALL_ACCEPT} multiple={false} onFiles={addFiles}
          title="Drop an image here" subtitle="JPG, PNG or WebP — converted locally, never uploaded" />
      }
      preview={img && (
        <div className="space-y-4">
          <ImagePreviewCard img={img} resultUrl={resultUrl} />
          <div className="card p-5">
            <FormatQualityOptions img={img} format={format} setFormat={setFormat} quality={quality} setQuality={setQuality} />
          </div>
        </div>
      )}
      action={{ label: "Convert image", disabled: !img, busy, onClick: process }}
      progress={progress}
      result={result}
      onReset={() => { clear(); reset(); }}
    />
  );
}
