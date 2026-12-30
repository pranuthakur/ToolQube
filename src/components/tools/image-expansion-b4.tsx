"use client";

import { useImageProcessor } from "./use-image-processor";

import { useState } from "react";
import { UploadZone } from "@/components/upload-zone";
import { Shell } from "./shell";
import { SectionLabel } from "./shared";
import { useImgState, previewNode, useCanvasTool } from "./image-adjust";
import { IMG_ALL_ACCEPT, baseName } from "@/lib/utils";
import { toast } from "@/lib/toast";
import { loadSource, pixels, putPixels, SliderField, FormatSelect, usePreview } from "./imgfx";
import type { OutFormat } from "./image-utils";

const MAX_PIXELS = 8_000_000;
const MAX_KERNEL_PIXELS = 2_000_000;
function normalMap(amount: number, src: HTMLImageElement, canvas: HTMLCanvasElement) {
  if (canvas.width * canvas.height > MAX_PIXELS) throw new Error("Normal map generation is limited to 8 megapixels to keep browser processing responsive.");
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!; ctx.drawImage(src, 0, 0, canvas.width, canvas.height);
  const image = pixels(canvas), d = image.data, copy = new Uint8ClampedArray(d), w = canvas.width, h = canvas.height;
  const lum = (x: number, y: number) => { x = Math.max(0, Math.min(w - 1, x)); y = Math.max(0, Math.min(h - 1, y)); const i = (y * w + x) * 4; return .299 * copy[i] + .587 * copy[i + 1] + .114 * copy[i + 2]; };
  const strength = amount / 100;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const gx = -lum(x - 1, y - 1) + lum(x + 1, y - 1) - 2 * lum(x - 1, y) + 2 * lum(x + 1, y) - lum(x - 1, y + 1) + lum(x + 1, y + 1);
    const gy = -lum(x - 1, y - 1) - 2 * lum(x, y - 1) - lum(x + 1, y - 1) + lum(x - 1, y + 1) + 2 * lum(x, y + 1) + lum(x + 1, y + 1);
    let nx = -gx * strength / 255, ny = gy * strength / 255, nz = 1; const mag = Math.hypot(nx, ny, nz); nx /= mag; ny /= mag; nz /= mag;
    const i = (y * w + x) * 4; d[i] = (nx * .5 + .5) * 255; d[i + 1] = (ny * .5 + .5) * 255; d[i + 2] = (nz * .5 + .5) * 255;
  }
  putPixels(canvas, image);
}

export function ImageNormalMapTool() {
  const { img, pick, format, setFormat } = useImgState(); const [strength, setStrength] = useState(100);
  const draw = (src: HTMLImageElement, canvas: HTMLCanvasElement) => normalMap(strength, src, canvas);
  const preview = previewNode(img, draw, [strength]);
  const { progress, result, busy, process, reset } = useCanvasTool(img, format, "normal-map", draw, `strength ${strength}%`);
  if (!img) return <UploadZone accept={IMG_ALL_ACCEPT} multiple={false} onFiles={pick} title="Choose a height or grayscale image" subtitle="Generate a tangent-space RGB normal map locally" />;
  return <Shell upload={<UploadZone accept={IMG_ALL_ACCEPT} multiple={false} onFiles={pick} title="Replace source image" compact />} preview={preview} options={<div className="card space-y-4 p-4"><SectionLabel>Normal map strength</SectionLabel><SliderField label="Strength" value={strength} min={10} max={300} onChange={(v) => { setStrength(v); reset(); }} display={`${strength}%`} /><p className="text-xs text-[var(--muted)]">Sobel gradients become tangent-space normals. Red and green encode horizontal and vertical direction; blue encodes the surface-facing component. Full-resolution processing is limited to 8 megapixels.</p><FormatSelect value={format} onChange={(v) => setFormat(v as OutFormat)} /></div>} action={{ label: "Generate normal map", disabled: !img, busy, onClick: process }} progress={progress} result={result} onReset={reset} />;
}

export function ImageLuminanceMaskTool() {
  const { img, pick } = useImgState(); const [invert, setInvert] = useState(false);
  const draw = (src: HTMLImageElement, canvas: HTMLCanvasElement) => {
    if (canvas.width * canvas.height > MAX_PIXELS) throw new Error("Mask generation is limited to 8 megapixels to keep browser processing responsive.");
    const ctx = canvas.getContext("2d", { willReadFrequently: true })!; ctx.drawImage(src, 0, 0, canvas.width, canvas.height);
    const image = pixels(canvas), d = image.data;
    for (let i = 0; i < d.length; i += 4) { const lum = Math.round(.2126 * d[i] + .7152 * d[i + 1] + .0722 * d[i + 2]), v = invert ? 255 - lum : lum; d[i] = d[i + 1] = d[i + 2] = v; d[i + 3] = 255; }
    putPixels(canvas, image);
  };
  const preview = previewNode(img, draw, [invert]);
  const { progress, result, busy, process, reset } = useCanvasTool(img, "png", "luminance-mask", draw, invert ? "inverted" : "standard luminance");
  if (!img) return <UploadZone accept={IMG_ALL_ACCEPT} multiple={false} onFiles={pick} title="Choose an image to make a mask" subtitle="Converts luminance to a grayscale mask" />;
  return <Shell upload={<UploadZone accept={IMG_ALL_ACCEPT} multiple={false} onFiles={pick} title="Replace source image" compact />} preview={preview} options={<div className="card space-y-3 p-4"><SectionLabel>Mask options</SectionLabel><label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={invert} onChange={(e) => { setInvert(e.target.checked); reset(); }} />Invert luminance (white becomes black)</label><p className="text-xs text-[var(--muted)]">Produces an opaque PNG mask where white represents brighter source pixels. Full-resolution processing is limited to 8 megapixels.</p></div>} action={{ label: "Generate luminance mask", disabled: !img, busy, onClick: process }} progress={progress} result={result} onReset={reset} />;
}

export function ImageKernelEditorTool() {
  const { img, pick, format, setFormat } = useImgState();
  const [kernel, setKernel] = useState([0, -1, 0, -1, 5, -1, 0, -1, 0]), [bias, setBias] = useState(0);
  const draw = (src: HTMLImageElement, canvas: HTMLCanvasElement) => {
    if (canvas.width * canvas.height > MAX_KERNEL_PIXELS) throw new Error("Kernel filtering is limited to 2 megapixels to keep browser processing responsive.");
    const ctx = canvas.getContext("2d", { willReadFrequently: true })!; ctx.drawImage(src, 0, 0, canvas.width, canvas.height);
    const image = pixels(canvas), input = new Uint8ClampedArray(image.data), w = canvas.width, h = canvas.height, sum = kernel.reduce((a, b) => a + b, 0), divisor = Math.abs(sum) > 0.0001 ? sum : 1;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const out = (y * w + x) * 4; if (input[out + 3] === 0) continue;
      for (let channel = 0; channel < 3; channel++) {
        let value = 0;
        for (let ky = -1; ky <= 1; ky++) for (let kx = -1; kx <= 1; kx++) {
          const sx = Math.max(0, Math.min(w - 1, x + kx)), sy = Math.max(0, Math.min(h - 1, y + ky));
          value += input[(sy * w + sx) * 4 + channel] * kernel[(ky + 1) * 3 + kx + 1];
        }
        image.data[out + channel] = Math.max(0, Math.min(255, value / divisor + bias));
      }
    }
    putPixels(canvas, image);
  };
  const preview = previewNode(img, draw, [kernel, bias]);
  const { progress, result, busy, process, reset } = useCanvasTool(img, format, "kernel", draw, `kernel sum ${kernel.reduce((a, b) => a + b, 0)} · bias ${bias}`);
  if (!img) return <UploadZone accept={IMG_ALL_ACCEPT} multiple={false} onFiles={pick} title="Choose an image for a 3×3 convolution" subtitle="Set kernel values to create custom image filters" />;
  return <Shell upload={<UploadZone accept={IMG_ALL_ACCEPT} multiple={false} onFiles={pick} title="Replace source image" compact />} preview={preview} options={<div className="card space-y-4 p-4"><SectionLabel>3×3 filter kernel</SectionLabel><div className="grid max-w-xs grid-cols-3 gap-2">{kernel.map((value, i) => <input key={i} className="input min-w-0 text-center" type="number" step="0.1" aria-label={`Kernel cell ${i + 1}`} value={value} onChange={(e) => { const next = [...kernel]; next[i] = Number(e.target.value) || 0; setKernel(next); reset(); }} />)}</div><div className="flex flex-wrap gap-2">{[[0,-1,0,-1,5,-1,0,-1,0], [1,1,1,1,1,1,1,1,1], [0,0,0,0,1,0,0,0,0]].map((preset, i) => <button key={i} className="btn btn-soft px-3 py-1.5 text-xs" onClick={() => { setKernel(preset); reset(); }}>{["Sharpen", "Box blur", "Identity"][i]}</button>)}</div><SliderField label="Bias" value={bias} min={-100} max={100} onChange={(v) => { setBias(v); reset(); }} /><FormatSelect value={format} onChange={(v) => setFormat(v as OutFormat)} /><p className="text-xs text-[var(--muted)]">The kernel sum is used as divisor when non-zero; a zero-sum kernel uses divisor 1. Alpha is preserved. Full-resolution filtering is limited to 2 megapixels for browser responsiveness.</p></div>} action={{ label: "Apply 3×3 kernel", disabled: !img, busy, onClick: process }} progress={progress} result={result} onReset={reset} />;
}

export function ImagePaletteContrastTool() {
  const { img, pick } = useImgState(); const [colors, setColors] = useState(8);
  const { progress, result, setResult, busy, run, reset } = useImageProcessor(img);
  const report = () => run(async (setP) => {
    if (!img) return; setP(10, "Sampling image colors…");
    const src = await loadSource(img.url), w = src.naturalWidth, h = src.naturalHeight;
    if (w * h > MAX_PIXELS) throw new Error("Palette analysis is limited to 8 megapixels to keep browser processing responsive.");
    const canvas = document.createElement("canvas"); canvas.width = w; canvas.height = h; const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
    ctx.drawImage(src, 0, 0); const data = ctx.getImageData(0, 0, w, h).data; const hist = new Map<number, number>();
    for (let i = 0; i < data.length; i += 4) { if (data[i + 3] < 128) continue; const r = data[i] >> 4, g = data[i + 1] >> 4, b = data[i + 2] >> 4, key = (r << 8) | (g << 4) | b; hist.set(key, (hist.get(key) ?? 0) + 1); }
    const palette = [...hist].sort((a, b) => b[1] - a[1]).slice(0, colors).map(([key, count]) => ({ hex: `#${((key >> 8) * 17).toString(16).padStart(2, "0")}${(((key >> 4) & 15) * 17).toString(16).padStart(2, "0")}${((key & 15) * 17).toString(16).padStart(2, "0")}`.toUpperCase(), count }));
    const luminance = (hex: string) => { const rgb = hex.match(/[0-9A-F]{2}/g)!.map((x) => parseInt(x, 16) / 255).map((v) => v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4); return .2126 * rgb[0] + .7152 * rgb[1] + .0722 * rgb[2]; };
    const lines = ["foreground,background,contrastRatio,WCAG_AA_normal_text"]; const pairs: { fg: string; bg: string; ratio: string }[] = [];
    for (let i = 0; i < palette.length; i++) for (let j = i + 1; j < palette.length; j++) {
      const a = luminance(palette[i].hex), b = luminance(palette[j].hex), ratio = (Math.max(a, b) + .05) / (Math.min(a, b) + .05);
      pairs.push({ fg: palette[i].hex, bg: palette[j].hex, ratio: ratio.toFixed(2) }); lines.push(`${palette[i].hex},${palette[j].hex},${ratio.toFixed(2)},${ratio >= 4.5 ? "pass" : "fail"}`);
    }
    setResult({ blob: new Blob([lines.join("\r\n")], { type: "text/csv;charset=utf-8" }), name: `${baseName(img.name)}_palette-contrast.csv`, meta: `${palette.length} frequent color bins · ${pairs.length} pair ratios · WCAG 2.2 contrast math; sampled bins are approximate palette colors` }); setP(100);
  });
  const ref = usePreview(img, (src, canvas) => { canvas.width = Math.min(720, src.naturalWidth); canvas.height = Math.max(1, Math.round(src.naturalHeight * canvas.width / src.naturalWidth)); canvas.getContext("2d")!.drawImage(src, 0, 0, canvas.width, canvas.height); }, []);
  if (!img) return <UploadZone accept={IMG_ALL_ACCEPT} multiple={false} onFiles={pick} title="Choose an image to analyze" subtitle="Extract frequent colors and compare pairwise WCAG contrast" />;
  return <Shell upload={<UploadZone accept={IMG_ALL_ACCEPT} multiple={false} onFiles={pick} title="Replace source image" compact />} preview={<div className="card space-y-3 p-4"><SectionLabel>Source preview</SectionLabel><canvas ref={ref} aria-label="Image being analyzed" className="mx-auto max-h-80 max-w-full object-contain" /></div>} options={<div className="card space-y-3 p-4"><SectionLabel>Palette sampling</SectionLabel><SliderField label="Frequent colors" value={colors} min={2} max={16} onChange={(v) => { setColors(v); reset(); }} display={`${colors}`} /><p className="text-xs text-[var(--muted)]">Contrast is computed for the most frequent 4-bit RGB bins, not a semantic foreground/background pairing. It is an estimate, not a full accessibility audit. Analysis is limited to 8 megapixels.</p></div>} action={{ label: "Analyze palette contrast", disabled: !img, busy, onClick: report }} progress={progress} result={result} onReset={reset} />;
}
