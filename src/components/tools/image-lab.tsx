"use client";

import { useMemo, useState } from "react";
import { UploadZone } from "@/components/upload-zone";
import { Shell } from "./pdf-edit";
import { useProcessor, SectionLabel } from "./shared";
import { IMG_ALL_ACCEPT } from "@/lib/utils";
import { useImgState, previewNode, useCanvasTool } from "./image-adjust";
import { pixels, putPixels, SliderField, FormatSelect } from "./imgfx";
import type { OutFormat } from "./image-utils";

type LabKind = "lens" | "grain" | "solarize" | "emboss" | "edges" | "dither" | "whitebalance" | "exposure" | "levels" | "alpha";
type LabConfig = { title: string; slug: string; suffix: string; label: string; min: number; max: number; initial: number; hint: string };

const CONFIG: Record<LabKind, LabConfig> = {
  lens: { title: "Image Lens Distortion Correction", slug: "lens-corrected", suffix: "lens-corrected", label: "Distortion", min: -100, max: 100, initial: 25, hint: "Positive values correct barrel distortion; negative values correct pincushion distortion." },
  grain: { title: "Image Film Grain Generator", slug: "film-grain", suffix: "film-grain", label: "Grain strength", min: 0, max: 100, initial: 24, hint: "Adds deterministic fine luminance grain. Repeating the same settings produces the same result." },
  solarize: { title: "Image Solarization", slug: "solarized", suffix: "solarized", label: "Threshold", min: 0, max: 255, initial: 128, hint: "Color channels above this threshold are inverted." },
  emboss: { title: "Image Emboss Effect", slug: "embossed", suffix: "embossed", label: "Direction", min: 0, max: 359, initial: 135, hint: "Sets the direction of the embossed relief. Original alpha is retained." },
  edges: { title: "Image Edge Detection", slug: "edges", suffix: "edges", label: "Edge strength", min: 1, max: 400, initial: 100, hint: "Sobel luminance edge map; higher values increase contrast." },
  dither: { title: "Image Dithering", slug: "dithered", suffix: "dithered", label: "Color levels", min: 2, max: 16, initial: 2, hint: "Floyd–Steinberg error diffusion for a reduced color palette." },
  whitebalance: { title: "Image White Balance Correction", slug: "white-balanced", suffix: "white-balanced", label: "Temperature", min: -100, max: 100, initial: 0, hint: "Warms or cools the image with a simple RGB channel balance. This is a visual correction, not a camera raw calibration." },
  exposure: { title: "Image Exposure Correction", slug: "exposure-corrected", suffix: "exposure-corrected", label: "Exposure (EV)", min: -4, max: 4, initial: 0, hint: "Applies an exposure multiplier of 2^EV to RGB values while preserving alpha." },
  levels: { title: "Image Levels Editor", slug: "levels-adjusted", suffix: "levels-adjusted", label: "Gamma", min: 20, max: 300, initial: 100, hint: "Adjusts midtone gamma. Black and white input points remain at 0 and 255." },
  alpha: { title: "Image Alpha Channel Extractor", slug: "alpha-channel", suffix: "alpha-channel", label: "Invert mask", min: 0, max: 1, initial: 0, hint: "Exports transparency as grayscale (opaque = white, transparent = black). Output is PNG." },
};

function renderLab(kind: LabKind, amount: number, source: HTMLImageElement, canvas: HTMLCanvasElement) {
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new Error("Canvas is not available in this browser.");
  const w = canvas.width, h = canvas.height;
  ctx.drawImage(source, 0, 0, w, h);
  let image = pixels(canvas);
  const d = image.data;

  if (kind === "lens") {
    const input = new Uint8ClampedArray(d);
    const k = amount / 180;
    const cx = (w - 1) / 2, cy = (h - 1) / 2, scale = Math.max(w, h) / 2;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const nx = (x - cx) / scale, ny = (y - cy) / scale, r2 = nx * nx + ny * ny;
      const factor = 1 + k * r2;
      const sx = Math.round(cx + nx * factor * scale), sy = Math.round(cy + ny * factor * scale);
      const out = (y * w + x) * 4;
      if (sx >= 0 && sx < w && sy >= 0 && sy < h) {
        const src = (sy * w + sx) * 4;
        d[out] = input[src]; d[out + 1] = input[src + 1]; d[out + 2] = input[src + 2]; d[out + 3] = input[src + 3];
      } else { d[out] = d[out + 1] = d[out + 2] = d[out + 3] = 0; }
    }
  } else if (kind === "grain") {
    // Seeded hash noise avoids flickering previews and ensures reproducible exports.
    for (let i = 0; i < d.length; i += 4) {
      let n = Math.imul((i / 4 + 1) ^ 0x9e3779b9, 0x85ebca6b); n ^= n >>> 13; n = Math.imul(n, 0xc2b2ae35); n ^= n >>> 16;
      const delta = (((n >>> 0) / 4294967295) * 2 - 1) * amount * 0.55;
      d[i] += delta; d[i + 1] += delta; d[i + 2] += delta;
    }
  } else if (kind === "solarize") {
    for (let i = 0; i < d.length; i += 4) for (let c = 0; c < 3; c++) if (d[i + c] > amount) d[i + c] = 255 - d[i + c];
  } else if (kind === "emboss" || kind === "edges") {
    const input = new Uint8ClampedArray(d);
    const lum = (x: number, y: number) => {
      x = Math.max(0, Math.min(w - 1, x)); y = Math.max(0, Math.min(h - 1, y));
      const i = (y * w + x) * 4; return 0.299 * input[i] + 0.587 * input[i + 1] + 0.114 * input[i + 2];
    };
    const rad = (amount * Math.PI) / 180;
    const ox = kind === "edges" ? 1 : Math.round(Math.cos(rad));
    const oy = kind === "edges" ? 1 : Math.round(Math.sin(rad));
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      if (kind === "emboss") {
        const v = Math.max(0, Math.min(255, 128 + lum(x - ox, y - oy) - lum(x + ox, y + oy)));
        d[i] = v; d[i + 1] = v; d[i + 2] = v;
      } else {
        const gx = -lum(x - 1, y - 1) + lum(x + 1, y - 1) - 2 * lum(x - 1, y) + 2 * lum(x + 1, y) - lum(x - 1, y + 1) + lum(x + 1, y + 1);
        const gy = -lum(x - 1, y - 1) - 2 * lum(x, y - 1) - lum(x + 1, y - 1) + lum(x - 1, y + 1) + 2 * lum(x, y + 1) + lum(x + 1, y + 1);
        const v = Math.max(0, Math.min(255, Math.hypot(gx, gy) * amount / 100));
        d[i] = d[i + 1] = d[i + 2] = v;
      }
    }
  } else if (kind === "dither") {
    const levels = amount;
    const work = new Float32Array(d.length);
    for (let i = 0; i < d.length; i++) work[i] = d[i];
    const step = 255 / (levels - 1);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      for (let c = 0; c < 3; c++) {
        const old = work[i + c], next = Math.round(old / step) * step, err = old - next;
        d[i + c] = next;
        if (x + 1 < w) work[i + 4 + c] += err * 7 / 16;
        if (y + 1 < h) { if (x > 0) work[i + 4 * w - 4 + c] += err * 3 / 16; work[i + 4 * w + c] += err * 5 / 16; if (x + 1 < w) work[i + 4 * w + 4 + c] += err / 16; }
      }
    }
  } else if (kind === "whitebalance") {
    const warm = amount / 100;
    for (let i = 0; i < d.length; i += 4) { d[i] += warm * 40; d[i + 2] -= warm * 40; d[i + 1] += warm * 7; }
  } else if (kind === "exposure") {
    const factor = 2 ** amount;
    for (let i = 0; i < d.length; i += 4) { d[i] *= factor; d[i + 1] *= factor; d[i + 2] *= factor; }
  } else if (kind === "levels") {
    const gamma = amount / 100;
    for (let i = 0; i < d.length; i += 4) for (let c = 0; c < 3; c++) d[i + c] = 255 * (d[i + c] / 255) ** (1 / gamma);
  } else if (kind === "alpha") {
    for (let i = 0; i < d.length; i += 4) { const a = amount ? 255 - d[i + 3] : d[i + 3]; d[i] = d[i + 1] = d[i + 2] = a; d[i + 3] = 255; }
  }
  putPixels(canvas, image);
}

function ImageLabTool({ kind }: { kind: LabKind }) {
  const config = CONFIG[kind];
  const { img, pick, format, setFormat } = useImgState();
  const [amount, setAmount] = useState(config.initial);
  const effectiveFormat: OutFormat | "original" = kind === "alpha" ? "png" : format;
  const draw = (src: HTMLImageElement, canvas: HTMLCanvasElement) => renderLab(kind, amount, src, canvas);
  const preview = previewNode(img, draw, [kind, amount]);
  const { progress, result, busy, process, reset } = useCanvasTool(img, effectiveFormat, config.suffix, draw, config.label.toLowerCase() + " " + amount);
  const options = useMemo(() => <div className="card space-y-4 p-4">
    <SectionLabel>Adjustments</SectionLabel>
    <SliderField label={config.label} value={amount} min={config.min} max={config.max} onChange={setAmount} display={kind === "exposure" ? `${amount > 0 ? "+" : ""}${amount} EV` : String(amount)} />
    <p className="text-xs leading-relaxed text-[var(--muted)]">{config.hint}</p>
    {kind !== "alpha" && <FormatSelect value={format} onChange={(v) => setFormat(v as OutFormat)} />}
  </div>, [amount, config, format, kind, setFormat]);
  if (!img) return <UploadZone accept={IMG_ALL_ACCEPT} multiple={false} onFiles={pick} title="Drop an image here" subtitle="JPG, PNG or WebP — processed locally in your browser" />;
  return <Shell upload={<UploadZone accept={IMG_ALL_ACCEPT} multiple={false} onFiles={pick} title="Drop a new image" subtitle="Replaces the current image" compact />} preview={preview} options={options} action={{ label: kind === "alpha" ? "Extract alpha channel" : "Apply effect", disabled: !img, busy, onClick: process }} progress={progress} result={result} onReset={reset} />;
}

export const ImageLensDistortionTool = () => <ImageLabTool kind="lens" />;
export const ImageFilmGrainTool = () => <ImageLabTool kind="grain" />;
export const ImageSolarizationTool = () => <ImageLabTool kind="solarize" />;
export const ImageEmbossTool = () => <ImageLabTool kind="emboss" />;
export const ImageEdgeDetectionTool = () => <ImageLabTool kind="edges" />;
export const ImageDitheringTool = () => <ImageLabTool kind="dither" />;
export const ImageWhiteBalanceTool = () => <ImageLabTool kind="whitebalance" />;
export const ImageExposureTool = () => <ImageLabTool kind="exposure" />;
export const ImageLevelsTool = () => <ImageLabTool kind="levels" />;
export const ImageAlphaExtractorTool = () => <ImageLabTool kind="alpha" />;

type AddedKind = "chromatic" | "curves" | "clean-alpha" | "safe-area";
function AddedImageTool({ kind }: { kind: AddedKind }) {
  const { img, pick, format, setFormat } = useImgState();
  const [amount, setAmount] = useState(kind === "chromatic" ? 4 : kind === "curves" ? 128 : kind === "clean-alpha" ? 12 : 10);
  const [color, setColor] = useState("#e64040");
  const config = {
    chromatic: { title: "Image Chromatic Aberration Effect", action: "Apply RGB separation", label: "Channel offset", min: 0, max: 24, hint: "Red and blue channels shift in opposite directions; green and alpha stay anchored." },
    curves: { title: "Image Curves Editor", action: "Apply tone curve", label: "Curve midpoint", min: 0, max: 255, hint: "Drag the curve midpoint slider to raise or lower tones. The endpoints stay fixed at black and white." },
    "clean-alpha": { title: "Image Transparency Cleaner", action: "Clean transparent pixels", label: "Alpha cutoff", min: 0, max: 254, hint: "Pixels at or below this alpha value become fully transparent and their hidden RGB values are cleared." },
    "safe-area": { title: "Image Safe Area Overlay", action: "Export safe area guides", label: "Inset", min: 2, max: 30, hint: "Draws a centered safe-area rectangle at the selected inset from each edge." },
  }[kind];
  const draw = (source: HTMLImageElement, canvas: HTMLCanvasElement) => {
    const w = canvas.width, h = canvas.height;
    if (w * h > 30_000_000) throw new Error("This effect is limited to 30 megapixels to keep browser processing responsive.");
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) throw new Error("Canvas is not available in this browser.");
    ctx.drawImage(source, 0, 0, w, h);
    if (kind === "safe-area") {
      const inset = Math.min(w, h) * amount / 100;
      ctx.save(); ctx.strokeStyle = color; ctx.lineWidth = Math.max(1, Math.min(w, h) / 500); ctx.setLineDash([ctx.lineWidth * 5, ctx.lineWidth * 3]);
      ctx.strokeRect(inset, inset, Math.max(0, w - inset * 2), Math.max(0, h - inset * 2)); ctx.restore(); return;
    }
    const image = ctx.getImageData(0, 0, w, h), d = image.data;
    if (kind === "chromatic") {
      const src = new Uint8ClampedArray(d), shift = amount;
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const i = (y * w + x) * 4, rx = Math.min(w - 1, x + shift), bx = Math.max(0, x - shift);
        d[i] = src[(y * w + rx) * 4]; d[i + 2] = src[(y * w + bx) * 4 + 2];
      }
    } else if (kind === "curves") {
      const midpoint = amount / 255;
      const lut = new Uint8ClampedArray(256);
      for (let x = 0; x < 256; x++) { const t = x / 255; lut[x] = 255 * (2 * t * (1 - t) * midpoint + t * t); }
      for (let i = 0; i < d.length; i += 4) { d[i] = lut[d[i]]; d[i + 1] = lut[d[i + 1]]; d[i + 2] = lut[d[i + 2]]; }
    } else {
      for (let i = 0; i < d.length; i += 4) if (d[i + 3] <= amount) { d[i] = d[i + 1] = d[i + 2] = 0; d[i + 3] = 0; }
    }
    ctx.putImageData(image, 0, 0);
  };
  const preview = previewNode(img, draw, [kind, amount, color]);
  const { progress, result, busy, process, reset } = useCanvasTool(img, kind === "clean-alpha" ? "png" : format, kind === "safe-area" ? "safe-area" : kind, draw, `${config.label.toLowerCase()} ${amount}${kind === "safe-area" ? "%" : ""}`);
  if (!img) return <UploadZone accept={IMG_ALL_ACCEPT} multiple={false} onFiles={pick} title="Drop an image here" subtitle="JPG, PNG or WebP — processed locally in your browser" />;
  return <Shell upload={<UploadZone accept={IMG_ALL_ACCEPT} multiple={false} onFiles={(files) => { reset(); void pick(files); }} title="Drop a new image" subtitle="Replaces the current image" compact />} preview={preview} options={<div className="card space-y-4 p-4"><SectionLabel>Controls</SectionLabel><SliderField label={config.label} value={amount} min={config.min} max={config.max} onChange={(v) => { setAmount(v); reset(); }} display={`${amount}${kind === "safe-area" ? "%" : kind === "curves" ? " / 255" : " px"}`} /><p className="text-xs text-[var(--muted)]">{config.hint}</p>{kind === "curves" && <svg viewBox="0 0 255 255" role="img" aria-label="Tone curve preview" className="h-32 w-32 rounded border border-[var(--line)] bg-[var(--surface)]"><path d={`M 0 255 Q 127.5 ${255 - amount} 255 0`} fill="none" stroke="var(--primary)" strokeWidth="4"/><path d="M 0 255 L 255 0" stroke="var(--line)" strokeWidth="1" strokeDasharray="4 4"/></svg>}{kind === "safe-area" && <label className="label-mono">Guide color<input className="mt-1 block h-10 w-full" type="color" aria-label="Guide color" value={color} onChange={(e) => { setColor(e.target.value); reset(); }} /></label>}{kind !== "clean-alpha" && <FormatSelect value={format} onChange={(v) => { setFormat(v as OutFormat); reset(); }} />}</div>} action={{ label: config.action, disabled: !img, busy, onClick: process }} progress={progress} result={result} onReset={reset} />;
}

export const ImageChromaticAberrationTool = () => <AddedImageTool kind="chromatic" />;
export const ImageCurvesEditorTool = () => <AddedImageTool kind="curves" />;
export const ImageTransparencyCleanerTool = () => <AddedImageTool kind="clean-alpha" />;
export const ImageSafeAreaTool = () => <AddedImageTool kind="safe-area" />;
