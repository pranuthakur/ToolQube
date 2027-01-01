"use client";

import { ImageFacts } from "./image-guidance";

import { InputGuidance } from "./media-guidance";

import { useImageProcessor } from "./use-image-processor";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { loadJSZip } from "@/lib/lazy-deps";
import { UploadZone } from "@/components/upload-zone";
import { ResultCard } from "@/components/result-card";
import { Shell } from "./shell";
import { SectionLabel } from "./shared";
import { useImgState, previewNode, useCanvasTool } from "./image-adjust";
import { IMG_ALL_ACCEPT, baseName } from "@/lib/utils";
import { toast } from "@/lib/toast";
import { useSingleImage, loadSource, makeCanvas, pixels, putPixels, SliderField, FormatSelect, useBlobUrl } from "./imgfx";
import type { OutFormat } from "./image-utils";

type Effect = "selective" | "quantize" | "focus" | "colorblind" | "motion";
const LIMIT_PIXELS = 25_000_000;
const safePixelLimit = (w: number, h: number) => { if (w * h > LIMIT_PIXELS) throw new Error("This operation is limited to 25 megapixels to keep browser processing responsive."); };

function quantizePixels(data: ImageData, colors: number) {
  type Bin = { sum: [number, number, number]; count: number; key: number };
  const bins = new Map<number, Bin>();
  for (let i = 0; i < data.data.length; i += 4) {
    if (data.data[i + 3] === 0) continue;
    const r = data.data[i] >> 3, g = data.data[i + 1] >> 3, b = data.data[i + 2] >> 3, key = (r << 10) | (g << 5) | b;
    const bin = bins.get(key) ?? { sum: [0, 0, 0], count: 0, key };
    bin.sum[0] += data.data[i]; bin.sum[1] += data.data[i + 1]; bin.sum[2] += data.data[i + 2]; bin.count++;
    bins.set(key, bin);
  }
  let boxes: Bin[][] = [Array.from(bins.values())];
  const range = (box: Bin[], c: number) => {
    let min = Infinity, max = -Infinity;
    for (const bin of box) { const value = bin.sum[c] / bin.count; min = Math.min(min, value); max = Math.max(max, value); }
    return max - min;
  };
  while (boxes.length < colors) {
    let index = -1, channel = 0, score = 0;
    boxes.forEach((box, i) => {
      if (box.length < 2) return;
      const ranges = [0, 1, 2].map((c) => range(box, c));
      const ch = ranges.indexOf(Math.max(...ranges)), candidate = ranges[ch] * Math.log2(box.length + 1);
      if (candidate > score) { score = candidate; index = i; channel = ch; }
    });
    if (index < 0) break;
    const box = boxes.splice(index, 1)[0].sort((a, b) => a.sum[channel] / a.count - b.sum[channel] / b.count);
    const total = box.reduce((n, b) => n + b.count, 0); let running = 0, split = 1;
    for (; split < box.length; split++) { running += box[split - 1].count; if (running >= total / 2) break; }
    boxes.push(box.slice(0, split), box.slice(split));
  }
  const palette = boxes.map((box) => {
    const count = box.reduce((n, b) => n + b.count, 0);
    return [0, 1, 2].map((c) => Math.round(box.reduce((n, b) => n + b.sum[c], 0) / count));
  });
  const cache = new Map<number, number>();
  for (let i = 0; i < data.data.length; i += 4) {
    if (data.data[i + 3] === 0) continue;
    const key = ((data.data[i] >> 3) << 10) | ((data.data[i + 1] >> 3) << 5) | (data.data[i + 2] >> 3);
    let best = cache.get(key);
    if (best === undefined) {
      let distance = Infinity; best = 0;
      for (let p = 0; p < palette.length; p++) {
        const dr = data.data[i] - palette[p][0], dg = data.data[i + 1] - palette[p][1], db = data.data[i + 2] - palette[p][2], d = dr * dr + dg * dg + db * db;
        if (d < distance) { distance = d; best = p; }
      }
      cache.set(key, best);
    }
    data.data[i] = palette[best][0]; data.data[i + 1] = palette[best][1]; data.data[i + 2] = palette[best][2];
  }
  return palette.length;
}

const VISION_MATRICES: Record<string, number[][]> = {
  protanopia: [[0.1523, 1.0526, -0.2049], [0.1145, 0.7863, 0.0992], [-0.0039, -0.0481, 1.0520]],
  deuteranopia: [[0.3673, 0.8606, -0.2279], [0.2801, 0.6725, 0.0474], [-0.0118, 0.0429, 0.9689]],
  tritanopia: [[1.2555, -0.0767, -0.1788], [-0.0784, 0.9308, 0.1476], [0.0047, 0.6914, 0.3039]],
};
const toLinear = (v: number) => v <= 10 ? v / 3294.6 : ((v / 255 + 0.055) / 1.055) ** 2.4;
const toSrgb = (v: number) => 255 * (v <= 0.0031308 ? 12.92 * Math.max(0, v) : 1.055 * Math.max(0, v) ** (1 / 2.4) - 0.055);

function renderEffect(effect: Effect, amount: number, extra: string, source: HTMLImageElement, canvas: HTMLCanvasElement) {
  safePixelLimit(canvas.width, canvas.height);
  const ctx = canvas.getContext("2d", { willReadFrequently: true }); if (!ctx) throw new Error("Canvas is not available in this browser.");
  ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
  if (effect === "motion") {
    const w = canvas.width, h = canvas.height;
    const sourcePixels = pixels(canvas).data, output = ctx.createImageData(w, h);
    const rad = amount * Math.PI / 180, distance = Math.max(1, +extra || 12);
    const count = Math.max(3, Math.min(25, Math.ceil(distance * 1.5)));
    const offsets = Array.from({ length: count }, (_, i) => {
      const t = (i / (count - 1) - 0.5) * distance;
      return [Math.round(Math.cos(rad) * t), Math.round(Math.sin(rad) * t)];
    });
    // Average premultiplied samples. Repeated source-over draws lose opacity
    // even when every sample is the same opaque color.
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      let red = 0, green = 0, blue = 0, alpha = 0;
      for (const [dx, dy] of offsets) {
        const sx = Math.min(w - 1, Math.max(0, x + dx));
        const sy = Math.min(h - 1, Math.max(0, y + dy));
        const pos = (sy * w + sx) * 4, a = sourcePixels[pos + 3];
        red += sourcePixels[pos] * a;
        green += sourcePixels[pos + 1] * a;
        blue += sourcePixels[pos + 2] * a;
        alpha += a;
      }
      const pos = (y * w + x) * 4;
      if (alpha) {
        output.data[pos] = red / alpha;
        output.data[pos + 1] = green / alpha;
        output.data[pos + 2] = blue / alpha;
        output.data[pos + 3] = alpha / count;
      }
    }
    ctx.putImageData(output, 0, 0);
    return;
  }
  const image = pixels(canvas), d = image.data;
  if (effect === "selective") {
    const target = amount / 360, tolerance = Math.max(0.02, (+extra || 35) / 360);
    for (let i = 0; i < d.length; i += 4) {
      if (d[i + 3] === 0) continue;
      const mx = Math.max(d[i], d[i + 1], d[i + 2]), mn = Math.min(d[i], d[i + 1], d[i + 2]);
      if (mx === mn) continue;
      const delta = mx - mn, h = (mx === d[i] ? (d[i + 1] - d[i + 2]) / delta + (d[i + 1] < d[i + 2] ? 6 : 0) : mx === d[i + 1] ? (d[i + 2] - d[i]) / delta + 2 : (d[i] - d[i + 1]) / delta + 4) / 6;
      const dist = Math.min(Math.abs(h - target), 1 - Math.abs(h - target));
      if (dist > tolerance) { const l = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]; d[i] = d[i + 1] = d[i + 2] = l; }
    }
  } else if (effect === "quantize") {
    quantizePixels(image, amount); // Adaptive median-cut palette, preserving alpha.
  } else if (effect === "focus") {
    const src = new Uint8ClampedArray(d), w = canvas.width, h = canvas.height, threshold = amount;
    const lum = (x: number, y: number) => { x = Math.max(0, Math.min(w - 1, x)); y = Math.max(0, Math.min(h - 1, y)); const i = (y * w + x) * 4; return .299 * src[i] + .587 * src[i + 1] + .114 * src[i + 2]; };
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      const gx = -lum(x - 1, y - 1) + lum(x + 1, y - 1) - 2 * lum(x - 1, y) + 2 * lum(x + 1, y) - lum(x - 1, y + 1) + lum(x + 1, y + 1);
      const gy = -lum(x - 1, y - 1) - 2 * lum(x, y - 1) - lum(x + 1, y - 1) + lum(x - 1, y + 1) + 2 * lum(x, y + 1) + lum(x + 1, y + 1);
      if (Math.hypot(gx, gy) >= threshold) { d[i] = Math.min(255, d[i] * .45 + 140); d[i + 1] = Math.min(255, d[i + 1] * .45 + 22); d[i + 2] *= .45; }
    }
  } else {
    const matrix = VISION_MATRICES[extra] ?? VISION_MATRICES.protanopia;
    for (let i = 0; i < d.length; i += 4) {
      const v = [toLinear(d[i]), toLinear(d[i + 1]), toLinear(d[i + 2])];
      for (let c = 0; c < 3; c++) d[i + c] = toSrgb(matrix[c][0] * v[0] + matrix[c][1] * v[1] + matrix[c][2] * v[2]);
    }
  }
  putPixels(canvas, image);
}

function ImageEffect({ effect }: { effect: Effect }) {
  const { img, pick, format, setFormat } = useImgState();
  const [amount, setAmount] = useState(effect === "selective" ? 0 : effect === "quantize" ? 16 : effect === "focus" ? 100 : 0);
  const [extra, setExtra] = useState(effect === "selective" ? "40" : effect === "colorblind" ? "protanopia" : "12");
  const config = ({ selective: ["Image Selective Color Editor", "Keep a chosen hue range in color", "Hue", 0, 359], quantize: ["Image Palette Quantizer", "Reduce image colors using an adaptive palette", "Palette colors", 2, 64], focus: ["Image Focus Peaking Analyzer", "Highlight high-frequency edges to assess sharpness", "Edge threshold", 20, 400], colorblind: ["Image Color Blindness Simulator", "Preview a common color-vision deficiency simulation", "Simulation", 0, 0], motion: ["Image Motion Blur Effect", "Apply a directional motion blur", "Angle", 0, 359] } as const)[effect];
  const draw = (src: HTMLImageElement, canvas: HTMLCanvasElement) => renderEffect(effect, amount, extra, src, canvas);
  const preview = previewNode(img, draw, [effect, amount, extra]);
  const { progress, result, busy, process, reset } = useCanvasTool(img, format, effect, draw, `${config[2]} ${effect === "selective" ? amount + "° ± " + extra + "°" : effect === "motion" ? amount + "° · " + extra + " px" : amount}`);
  if (!img) return <UploadZone accept={IMG_ALL_ACCEPT} multiple={false} onFiles={pick} title="Drop an image here" subtitle="JPG, PNG or WebP — processed locally in your browser" />;
  const choices = effect === "selective" ? <SliderField label="Hue tolerance" value={+extra} min={5} max={120} onChange={(v) => { setExtra(String(v)); reset(); }} display={`${extra}°`} /> : effect === "motion" ? <SliderField label="Blur distance" value={+extra} min={2} max={40} onChange={(v) => { setExtra(String(v)); reset(); }} display={`${extra}px`} /> : effect === "colorblind" ? <label className="block text-sm">Type<select aria-label="Color vision type" className="input mt-1 w-full" value={extra} onChange={(e) => { setExtra(e.target.value); reset(); }}><option value="protanopia">Protanopia</option><option value="deuteranopia">Deuteranopia</option><option value="tritanopia">Tritanopia</option></select></label> : null;
  return <Shell upload={<UploadZone accept={IMG_ALL_ACCEPT} multiple={false} onFiles={pick} title="Drop a new image" subtitle="Replaces the current image" compact />} preview={preview} options={<div className="card space-y-4 p-4"><SectionLabel>Controls</SectionLabel>{effect === "selective" && <SliderField label="Target hue" value={amount} min={0} max={359} onChange={(v) => { setAmount(v); reset(); }} display={`${amount}°`} />}{effect === "motion" && <SliderField label="Direction" value={amount} min={0} max={359} onChange={(v) => { setAmount(v); reset(); }} display={`${amount}°`} />}{effect === "quantize" && <SliderField label="Palette colors" value={amount} min={2} max={64} onChange={(v) => { setAmount(v); reset(); }} display={`${amount} colors`} />}{effect === "focus" && <SliderField label="Edge threshold" value={amount} min={20} max={400} onChange={(v) => { setAmount(v); reset(); }} display={String(amount)} />}{choices}<p className="text-xs text-[var(--muted)]">{effect === "quantize" ? "Uses adaptive median-cut palette selection; transparent pixels are kept transparent." : effect === "focus" ? "Focus peaking is a visual edge guide, not a calibrated sharpness score." : effect === "colorblind" ? "Simulation is an approximation intended for visual review, not a clinical assessment." : "Processed locally in your browser."}</p><FormatSelect value={format} onChange={(v) => { setFormat(v as OutFormat); reset(); }} /></div>} action={{ label: effect === "focus" ? "Create focus peaking preview" : effect === "colorblind" ? "Simulate color vision" : effect === "quantize" ? "Quantize palette" : effect === "motion" ? "Apply motion blur" : "Apply selective color", disabled: !img, busy, onClick: process }} progress={progress} result={result} onReset={reset} />;
}

export const ImageSelectiveColorTool = () => <ImageEffect effect="selective" />;
export const ImagePaletteQuantizerTool = () => <ImageEffect effect="quantize" />;
export const ImageFocusPeakingTool = () => <ImageEffect effect="focus" />;
export const ImageColorBlindnessTool = () => <ImageEffect effect="colorblind" />;
export const ImageMotionBlurTool = () => <ImageEffect effect="motion" />;

function ZipCanvasTool({ mode }: { mode: "mipmap" | "nine-slice" }) {
  const { img, pick } = useImgState();
  const [slicePct, setSlicePct] = useState(20);
  const { progress, result, setResult, busy, run, reset } = useImageProcessor(img);
  const [previews, setPreviews] = useState<string[]>([]);
  useEffect(() => () => previews.forEach((url) => URL.revokeObjectURL(url)), [previews]);
  const process = () => run(async (setP) => {
    if (!img) return;
    const src = await loadSource(img.url); safePixelLimit(src.naturalWidth, src.naturalHeight);
    const { default: JSZip } = await loadJSZip();
    const zip = new JSZip(), made: { name: string; blob: Blob }[] = [];
    if (mode === "mipmap") {
      let w = src.naturalWidth, h = src.naturalHeight, level = 0;
      while (w >= 1 && h >= 1 && level < 16) {
        setP(10 + level * 5, `Creating mip level ${level + 1} (${w}×${h})…`);
        const c = makeCanvas(w, h); c.getContext("2d")!.drawImage(src, 0, 0, w, h);
        const blob = await new Promise<Blob>((resolve, reject) => c.toBlob((b) => b ? resolve(b) : reject(new Error("Could not encode mip level.")), "image/png"));
        made.push({ name: `level-${String(level).padStart(2, "0")}_${w}x${h}.png`, blob });
        if (w === 1 && h === 1) break;
        w = Math.max(1, Math.floor(w / 2)); h = Math.max(1, Math.floor(h / 2)); level++; await new Promise((r) => setTimeout(r, 0));
      }
    } else {
      const w = src.naturalWidth, h = src.naturalHeight, bx = Math.max(1, Math.floor(Math.min(w, h) * slicePct / 100));
      const xs = [0, bx, Math.max(bx, w - bx), w], ys = [0, bx, Math.max(bx, h - bx), h];
      const names = ["top-left", "top", "top-right", "left", "center", "right", "bottom-left", "bottom", "bottom-right"];
      for (let row = 0; row < 3; row++) for (let col = 0; col < 3; col++) {
        setP(10 + (row * 3 + col) * 9, `Extracting ${names[row * 3 + col]} slice…`);
        const sw = Math.max(1, xs[col + 1] - xs[col]), sh = Math.max(1, ys[row + 1] - ys[row]), c = makeCanvas(sw, sh);
        c.getContext("2d")!.drawImage(src, xs[col], ys[row], sw, sh, 0, 0, sw, sh);
        const blob = await new Promise<Blob>((resolve, reject) => c.toBlob((b) => b ? resolve(b) : reject(new Error("Could not encode slice.")), "image/png"));
        made.push({ name: `${names[row * 3 + col]}.png`, blob });
      }
    }
    made.forEach((item) => zip.file(item.name, item.blob));
    const output = await zip.generateAsync({ type: "blob" });
    setPreviews((old) => { old.forEach(URL.revokeObjectURL); return made.slice(0, mode === "nine-slice" ? 9 : 4).map((x) => URL.createObjectURL(x.blob)); });
    setResult({ blob: output, name: `${baseName(img.name)}_${mode === "mipmap" ? "mipmaps" : "nine-slice"}.zip`, meta: mode === "mipmap" ? `${made.length} PNG levels · dimensions halve at each step` : `9 PNG slices · ${slicePct}% corner inset` });
    setP(100);
  });
  if (!img) return <UploadZone accept={IMG_ALL_ACCEPT} multiple={false} onFiles={pick} title="Drop an image here" subtitle="Create local image assets in PNG format" />;
  return <div className="space-y-5"><div className="card p-4"><SectionLabel>{mode === "mipmap" ? "Source image" : "Nine-slice guide preview"}</SectionLabel><ImageFacts img={img} /><div className="relative mx-auto w-fit max-w-full"><img src={img.url} alt="Source image" className="max-h-80 max-w-full object-contain" />{mode === "nine-slice" && <div className="pointer-events-none absolute inset-0" style={{ backgroundImage: `linear-gradient(to right, transparent ${100 - slicePct}%, var(--primary) ${100 - slicePct}%, var(--primary) calc(${100 - slicePct}% + 1px), transparent calc(${100 - slicePct}% + 1px)), linear-gradient(to bottom, transparent ${100 - slicePct}%, var(--primary) ${100 - slicePct}%, var(--primary) calc(${100 - slicePct}% + 1px), transparent calc(${100 - slicePct}% + 1px))` }} />}</div></div>{mode === "nine-slice" && <div className="card p-4"><SectionLabel>Corner inset · {slicePct}% of the shortest side</SectionLabel><input className="w-full accent-[var(--primary)]" type="range" min={5} max={45} value={slicePct} aria-label="Corner inset" onChange={(e) => setSlicePct(+e.target.value)} /></div>}{previews.length > 0 && <div className="card p-4"><SectionLabel>Generated asset previews</SectionLabel><div className="grid grid-cols-3 gap-2 sm:grid-cols-4">{previews.map((url, i) => <img key={url} src={url} alt={`${mode === "nine-slice" ? "Slice" : "Mipmap level"} ${i + 1}`} className="max-h-28 w-full object-contain" />)}</div></div>}<Shell upload={<UploadZone accept={IMG_ALL_ACCEPT} multiple={false} onFiles={pick} title="Drop a new image" subtitle="Replaces the current image" compact />} action={{ label: mode === "mipmap" ? "Generate mipmaps" : "Generate nine slices", disabled: !img, busy, onClick: process }} progress={progress} result={result} onReset={reset} /></div>;
}
export const ImageMipmapTool = () => <ZipCanvasTool mode="mipmap" />;
export const ImageNineSliceTool = () => <ZipCanvasTool mode="nine-slice" />;

export function ImageAlphaMaskApplicatorTool() {
  const original = useSingleImage(), mask = useSingleImage();
  const [result, setResult] = useState<Blob | null>(null), [busy, setBusy] = useState(false);
  const [url, setUrl] = useState(""); const previewRef = useRef<HTMLCanvasElement>(null);
  useEffect(() => { const next = result ? URL.createObjectURL(result) : ""; setUrl(next); return () => { if (next) URL.revokeObjectURL(next); }; }, [result]);
  const create = useCallback(async (source: HTMLImageElement, maskSource: HTMLImageElement, canvas: HTMLCanvasElement) => {
    const w = source.naturalWidth, h = source.naturalHeight; safePixelLimit(w, h); canvas.width = w; canvas.height = h;
    const ctx = canvas.getContext("2d", { willReadFrequently: true })!; ctx.drawImage(source, 0, 0);
    const originalData = ctx.getImageData(0, 0, w, h), m = makeCanvas(w, h), mctx = m.getContext("2d", { willReadFrequently: true })!;
    mctx.drawImage(maskSource, 0, 0, w, h); const maskData = mctx.getImageData(0, 0, w, h).data;
    for (let i = 0; i < originalData.data.length; i += 4) {
      const lum = (0.2126 * maskData[i] + 0.7152 * maskData[i + 1] + 0.0722 * maskData[i + 2]) / 255;
      originalData.data[i + 3] = Math.round(originalData.data[i + 3] * lum * (maskData[i + 3] / 255));
    }
    ctx.putImageData(originalData, 0, 0);
  }, []);
  useEffect(() => {
    if (!original.img || !mask.img || !previewRef.current) return;
    let live = true;
    void Promise.all([loadSource(original.img.url), loadSource(mask.img.url)]).then(([src, m]) => { if (live && previewRef.current) { try { create(src, m, previewRef.current); } catch (e) { toast(e instanceof Error ? e.message : "Could not build mask preview."); } } });
    return () => { live = false; };
  }, [original.img, mask.img, create]);
  const process = async () => {
    if (!original.img || !mask.img) return;
    setBusy(true); setResult(null);
    try {
      const [src, m] = await Promise.all([loadSource(original.img.url), loadSource(mask.img.url)]), canvas = makeCanvas(src.naturalWidth, src.naturalHeight);
      create(src, m, canvas);
      const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob((b) => b ? resolve(b) : reject(new Error("Could not encode the masked PNG.")), "image/png")); setResult(blob);
    } catch (e) { toast(e instanceof Error ? e.message : "Could not apply the alpha mask."); }
    finally { setBusy(false); }
  };
  return <div className="space-y-5">{(!original.img || !mask.img) && <InputGuidance>Choose a base image and a mask to apply transparency.</InputGuidance>}{!original.img ? <UploadZone accept={IMG_ALL_ACCEPT} multiple={false} onFiles={(files) => { setResult(null); void original.pick(files); }} title="Choose the base image" subtitle="Its colors are kept; transparency is replaced by the mask" /> : <p className="text-sm">Base: <strong>{original.img.name}</strong> · {original.img.w}×{original.img.h}</p>}{!mask.img ? <UploadZone accept={IMG_ALL_ACCEPT} multiple={false} onFiles={(files) => { setResult(null); void mask.pick(files); }} title="Choose a mask image" subtitle="White reveals, black hides, and gray partially reveals" /> : <p className="text-sm">Mask: <strong>{mask.img.name}</strong> · scaled to fit base image</p>}{original.img && mask.img && <div className="card p-4"><SectionLabel>Masked preview · white reveals</SectionLabel><canvas ref={previewRef} className="mx-auto max-h-80 max-w-full object-contain" aria-label="Alpha mask preview" /></div>}{url && result && <ResultCard blob={result} filename={`${baseName(original.img?.name ?? "image")}_masked.png`} onReset={() => { original.clear(); mask.clear(); setResult(null); }} meta="PNG · source dimensions · mask processed locally" />}{original.img && mask.img && <button className="btn btn-primary px-6 py-3" disabled={busy} onClick={() => void process()}>{busy ? "Applying mask…" : "Apply alpha mask"}</button>}</div>;
}

export function ImageTrimTransparentTool() {
  const { img, pick, clear } = useSingleImage();
  const [threshold, setThreshold] = useState(1), [result, setResult] = useState<{ blob: Blob; name: string; w: number; h: number } | null>(null), [busy, setBusy] = useState(false);
  const resultUrl = useBlobUrl(result?.blob ?? null);
  const process = async () => {
    if (!img) return;
    setBusy(true); setResult(null);
    try {
      const src = await loadSource(img.url); safePixelLimit(src.naturalWidth, src.naturalHeight);
      const c = makeCanvas(src.naturalWidth, src.naturalHeight), ctx = c.getContext("2d", { willReadFrequently: true })!; ctx.drawImage(src, 0, 0);
      const d = ctx.getImageData(0, 0, c.width, c.height).data; let l = c.width, t = c.height, r = -1, b = -1;
      for (let y = 0; y < c.height; y++) for (let x = 0; x < c.width; x++) if (d[(y * c.width + x) * 4 + 3] >= threshold) { l = Math.min(l, x); r = Math.max(r, x); t = Math.min(t, y); b = Math.max(b, y); }
      if (r < l || b < t) throw new Error("The image is fully transparent at this alpha threshold.");
      const w = r - l + 1, h = b - t + 1, out = makeCanvas(w, h); out.getContext("2d")!.drawImage(src, l, t, w, h, 0, 0, w, h);
      const blob = await new Promise<Blob>((resolve, reject) => out.toBlob((b) => b ? resolve(b) : reject(new Error("Could not encode trimmed image.")), "image/png"));
      setResult({ blob, name: `${baseName(img.name)}_trimmed.png`, w, h });
    } catch (e) { toast(e instanceof Error ? e.message : "Could not trim transparency."); }
    finally { setBusy(false); }
  };
  if (!img) return <UploadZone accept={IMG_ALL_ACCEPT} multiple={false} onFiles={pick} title="Drop a transparent image here" subtitle="Automatically trims fully transparent margins" />;
  return <div className="space-y-5"><div className="card grid gap-4 p-4 sm:grid-cols-2"><div><SectionLabel>Before</SectionLabel><ImageFacts img={img} /><img src={img.url} alt="Original transparent image" className="mx-auto max-h-72 max-w-full object-contain" /></div><div><SectionLabel>After</SectionLabel>{resultUrl ? <img src={resultUrl} alt="Trimmed image preview" className="mx-auto max-h-72 max-w-full object-contain" /> : <p className="grid min-h-40 place-items-center text-sm text-[var(--muted)]">Trim transparent margins to preview.</p>}</div></div><label className="block max-w-sm text-sm">Alpha cutoff · {threshold}<input className="mt-2 w-full accent-[var(--primary)]" aria-label="Alpha cutoff" type="range" min={1} max={64} value={threshold} onChange={(e) => setThreshold(+e.target.value)} /></label><button className="btn btn-primary px-6 py-3" disabled={busy} onClick={() => void process()}>{busy ? "Trimming…" : "Trim transparent margins"}</button>{result && <ResultCard blob={result.blob} filename={result.name} onReset={() => { clear(); setResult(null); }} meta={`${result.w}×${result.h} px · transparent margins removed`} />}</div>;
}

export function SvgToPngTool() {
  const [source, setSource] = useState<{ file: File; text: string; url: string; width: number; height: number } | null>(null);
  const [result, setResult] = useState<Blob | null>(null); const [busy, setBusy] = useState(false);
  const resultUrl = useBlobUrl(result);
  useEffect(() => () => { if (source?.url) URL.revokeObjectURL(source.url); }, [source]);
  const choose = async (files: File[]) => {
    const f = files[0]; if (!f) return;
    if (f.size > 5 * 1024 * 1024) { toast("SVG input is limited to 5 MB."); return; }
    try {
      const text = await f.text(), doc = new DOMParser().parseFromString(text, "image/svg+xml"), root = doc.documentElement;
      if (doc.querySelector("parsererror") || root.localName !== "svg") throw new Error("The file is not a valid SVG document.");
      root.querySelectorAll("script,foreignObject,iframe,object,embed,audio,video,style,link").forEach((n) => n.remove());
      for (const el of [root, ...Array.from(root.querySelectorAll("*"))]) for (const attr of Array.from(el.attributes)) {
        const name = attr.name.toLowerCase(), value = attr.value.trim();
        const unsafeUrl = /url\s*\(\s*['"]?(?!#)[^)]+\)/i.test(value);
        if (name.startsWith("on") || name === "style" && /(url\s*\(|expression\s*\()/i.test(value) || unsafeUrl || (name === "href" || name.endsWith(":href")) && value && !value.startsWith("#")) el.removeAttribute(attr.name);
      }
      const viewBox = (root.getAttribute("viewBox") ?? "").split(/[ ,]+/).map(Number), attrSize = (n: string) => Number.parseFloat(root.getAttribute(n) ?? "");
      const width = Math.floor(attrSize("width") || viewBox[2] || 512), height = Math.floor(attrSize("height") || viewBox[3] || 512);
      if (!(width > 0 && height > 0) || width > 8192 || height > 8192 || width * height > LIMIT_PIXELS) throw new Error("SVG output dimensions must be positive and no larger than 25 megapixels or 8192 px per side.");
      const safe = new Blob([new XMLSerializer().serializeToString(root)], { type: "image/svg+xml" }), url = URL.createObjectURL(safe);
      setSource({ file: f, text, url, width, height }); setResult(null);
    } catch (e) { toast(e instanceof Error ? e.message : "Could not read the SVG."); }
  };
  const convert = async () => {
    if (!source) return; setBusy(true); setResult(null);
    try {
      const image = new Image(); image.src = source.url; await image.decode();
      const canvas = makeCanvas(source.width, source.height), ctx = canvas.getContext("2d"); if (!ctx) throw new Error("Canvas is not available.");
      ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
      const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob((b) => b ? resolve(b) : reject(new Error("Could not export PNG.")), "image/png")); setResult(blob);
    } catch (e) { toast(e instanceof Error ? e.message : "Could not convert this SVG."); }
    finally { setBusy(false); }
  };
  return <div className="space-y-5">{!source ? <UploadZone accept={{ "image/svg+xml": [".svg"] }} multiple={false} onFiles={choose} title="Drop an SVG file here" subtitle="Local SVG sanitizer · scripts and external links are removed" /> : <><div className="card grid gap-4 p-4 sm:grid-cols-2"><div><SectionLabel>Sanitized SVG preview</SectionLabel><img src={source.url} alt="Sanitized SVG preview" className="mx-auto max-h-80 max-w-full object-contain" /></div><div><SectionLabel>Output PNG</SectionLabel>{resultUrl ? <img src={resultUrl} alt="Converted PNG preview" className="mx-auto max-h-80 max-w-full object-contain" /> : <p className="grid min-h-40 place-items-center text-sm text-[var(--muted)]">Convert to preview the PNG.</p>}</div></div><p className="text-sm">{source.file.name} · {source.width}×{source.height} px · scripts, embedded documents and non-local references removed.</p><button className="btn btn-primary px-6 py-3" disabled={busy} onClick={() => void convert()}>{busy ? "Converting…" : "Convert to PNG"}</button>{result && <ResultCard blob={result} filename={`${baseName(source.file.name)}.png`} onReset={() => { setSource(null); setResult(null); }} meta={`${source.width}×${source.height} px · sanitized SVG rasterized locally`} />}</>}</div>;
}
