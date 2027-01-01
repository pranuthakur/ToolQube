"use client";

import { ImageFacts } from "./image-guidance";

import { InputGuidance } from "./media-guidance";

import { useImageProcessor } from "./use-image-processor";

import { useEffect, useState } from "react";
import { UploadZone } from "@/components/upload-zone";
import { toast } from "@/lib/toast";
import { IMG_ALL_ACCEPT, baseName } from "@/lib/utils";
import { Shell } from "./shell";
import { SectionLabel } from "./shared";
import { previewNode, useImgState } from "./image-adjust";
import { useSingleImage, loadSource, makeCanvas, pixels, putPixels, SliderField, ColorField } from "./imgfx";
import { canvasToBlob } from "./image-utils";

const MAX_PIXELS = 20_000_000;
function ensurePixels(width: number, height: number) { if (width * height > MAX_PIXELS) throw new Error("This operation is limited to 20 megapixels."); }

export function ImageWatermarkTilerTool() {
  const { img: base, pick: pickBase } = useSingleImage();
  const { img: watermarkImage, pick: pickWatermark, clear: clearWatermark } = useSingleImage();
  const [mode, setMode] = useState<"text" | "image">("text"), [text, setText] = useState("ToolQube"), [fontSize, setFontSize] = useState(32), [color, setColor] = useState("#ffffff"), [opacity, setOpacity] = useState(28), [rotation, setRotation] = useState(-30), [scale, setScale] = useState(18), [gapX, setGapX] = useState(220), [gapY, setGapY] = useState(150), [stamp, setStamp] = useState<HTMLImageElement | null>(null);
  const { progress, result, busy, run, reset, setResult } = useImageProcessor(base);
  useEffect(() => {
    if (watermarkImage && watermarkImage.w * watermarkImage.h > 5_000_000) {
      clearWatermark(); toast("Watermark images are limited to 5 megapixels.");
    }
  }, [watermarkImage, clearWatermark]);
  useEffect(() => {
    let alive = true, loaded: HTMLImageElement | null = null;
    if (!watermarkImage) { setStamp(null); return; }
    void loadSource(watermarkImage.url).then((image) => {
      if (!alive) { image.src = ""; return; }
      loaded = image; setStamp(image);
    }).catch(() => { if (alive) toast("Could not load the watermark image."); });
    return () => { alive = false; if (loaded) loaded.src = ""; };
  }, [watermarkImage]);
  const draw = (source: HTMLImageElement, canvas: HTMLCanvasElement, stampImage = stamp) => {
    ensurePixels(canvas.width, canvas.height);
    const ctx = canvas.getContext("2d", { willReadFrequently: true }); if (!ctx) throw new Error("Canvas is unavailable.");
    ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
    const tileImage = mode === "image" && stampImage, label = text.trim();
    if (!tileImage && (mode === "text" && !label)) return;
    ctx.save(); ctx.globalAlpha = opacity / 100; ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.font = `600 ${fontSize}px Arial, sans-serif`; ctx.fillStyle = color;
    const tileW = tileImage ? canvas.width * scale / 100 : Math.max(40, ctx.measureText(label).width + 20);
    const tileH = tileImage ? tileW * stampImage!.naturalHeight / stampImage!.naturalWidth : fontSize + 16;
    const stepX = Math.max(60, gapX), stepY = Math.max(60, gapY);
    const tileCount = Math.ceil((canvas.width + tileW * 2) / stepX) * Math.ceil((canvas.height + tileH * 2) / stepY);
    if (tileCount > 10_000) { ctx.restore(); throw new Error("Watermark spacing would create more than 10,000 tiles."); }
    const radians = rotation * Math.PI / 180;
    for (let y = -tileH; y < canvas.height + tileH; y += stepY) for (let x = -tileW; x < canvas.width + tileW; x += stepX) {
      ctx.save(); ctx.translate(x + tileW / 2, y + tileH / 2); ctx.rotate(radians);
      if (tileImage) ctx.drawImage(stampImage!, -tileW / 2, -tileH / 2, tileW, tileH);
      else ctx.fillText(label, 0, 0, tileW);
      ctx.restore();
    }
    ctx.restore();
  };
  const preview = previewNode(base, (source, canvas) => draw(source, canvas), [mode, text, fontSize, color, opacity, rotation, scale, gapX, gapY, stamp]);
  const process = () => run(async (setP) => {
    if (!base) return;
    if (mode === "text" && !text.trim()) throw new Error("Enter watermark text.");
    if (mode === "image" && !stamp) throw new Error("Choose a watermark image.");
    ensurePixels(base.w, base.h); setP(10, "Rendering watermark tiles…");
    const source = await loadSource(base.url), canvas = makeCanvas(base.w, base.h);
    try {
      draw(source, canvas);
      const blob = await canvasToBlob(canvas, "image/png");
      setResult({ blob, name: `${baseName(base.name)}-tiled-watermark.png`, meta: `${base.w} × ${base.h} px · repeated ${mode} watermark · opacity ${opacity}% · local PNG` }); setP(100);
    } finally { source.src = ""; canvas.width = 0; canvas.height = 0; }
  });
  const upload = <div className="grid gap-4 md:grid-cols-2"><div><SectionLabel>Base image</SectionLabel><UploadZone accept={IMG_ALL_ACCEPT} multiple={false} onFiles={pickBase} title={base ? "Choose a different base image" : "Drop a base image"} subtitle="JPG, PNG or WebP · processed locally" compact={!!base} /></div>{mode === "image" && <div><SectionLabel>Watermark image</SectionLabel>{watermarkImage && <div className="mb-2 flex items-center gap-2 text-xs"><img src={watermarkImage.url} alt="Watermark preview" className="h-10 w-10 object-contain" /><span>{watermarkImage.name}</span><button className="btn btn-ghost px-2 py-1" onClick={clearWatermark}>Remove</button></div>}<UploadZone accept={IMG_ALL_ACCEPT} multiple={false} onFiles={(files) => { if (files[0]?.size > 20 * 1024 * 1024) toast("Watermark files are limited to 20 MB."); else void pickWatermark(files); }} title={watermarkImage ? "Replace watermark image" : "Choose watermark image"} subtitle="Transparent PNG recommended" compact /></div>}</div>;
  return <Shell upload={upload} preview={<>{preview}{base && (mode === "text" ? !text.trim() : !stamp) && <InputGuidance>{mode === "text" ? "Enter watermark text." : "Select a watermark image."}</InputGuidance>}</>} options={<div className="card space-y-4 p-4"><div className="flex flex-wrap items-center gap-4"><label className="text-sm">Watermark type<select aria-label="Watermark type" className="input ml-2 py-2" value={mode} onChange={(e) => setMode(e.target.value as "text" | "image")}><option value="text">Text</option><option value="image">Image</option></select></label><ColorField label="Text color" value={color} onChange={setColor} /></div>{mode === "text" && <label className="block text-sm">Watermark text<input aria-label="Watermark text" className="input mt-1 w-full" maxLength={80} value={text} onChange={(e) => setText(e.target.value)} /></label>}<div className="grid gap-4 sm:grid-cols-2"><SliderField label="Text size" value={fontSize} min={10} max={96} onChange={setFontSize} display={`${fontSize}px`} /><SliderField label="Image scale" value={scale} min={5} max={50} onChange={setScale} display={`${scale}% of image width`} /><SliderField label="Opacity" value={opacity} min={1} max={100} onChange={setOpacity} display={`${opacity}%`} /><SliderField label="Rotation" value={rotation} min={-45} max={45} onChange={setRotation} display={`${rotation}°`} /></div><div className="grid gap-3 sm:grid-cols-2"><label className="text-sm">Horizontal spacing (px)<input aria-label="Horizontal spacing" type="number" className="input ml-2 w-28" min="60" max="2000" value={gapX} onChange={(e) => setGapX(Math.max(60, Math.min(2000, Number(e.target.value) || 60)))} /></label><label className="text-sm">Vertical spacing (px)<input aria-label="Vertical spacing" type="number" className="input ml-2 w-28" min="60" max="2000" value={gapY} onChange={(e) => setGapY(Math.max(60, Math.min(2000, Number(e.target.value) || 60)))} /></label></div><p className="text-xs text-[var(--muted)]">Tile count is capped at 10,000. Image watermarks retain source transparency; output remains PNG.</p></div>} action={{ label: "Apply tiled watermark", disabled: !base || (mode === "text" ? !text.trim() : !stamp), busy, onClick: process }} progress={progress} result={result} onReset={reset} />;
}

export function ImageTextureAnalyzerTool() {
  const { img, pick } = useImgState(), [threshold, setThreshold] = useState(24), [summary, setSummary] = useState<{ entropy: string; contrast: string; edge: string; samples: number } | null>(null);
  const { progress, result, busy, run, reset, setResult } = useImageProcessor(img);
  const process = () => run(async (setP) => {
    if (!img) return;
    const scale = Math.min(1, 512 / Math.max(img.w, img.h)), width = Math.max(1, Math.round(img.w * scale)), height = Math.max(1, Math.round(img.h * scale));
    const source = await loadSource(img.url), canvas = makeCanvas(width, height);
    try {
      const ctx = canvas.getContext("2d", { willReadFrequently: true }); if (!ctx) throw new Error("Canvas is unavailable.");
      ctx.drawImage(source, 0, 0, width, height); const data = ctx.getImageData(0, 0, width, height).data, gray = new Uint8Array(width * height), histogram = new Uint32Array(256);
      let total = 0, sum = 0, sumSq = 0;
      for (let p = 0, i = 0; p < data.length; p += 4, i++) {
        const lum = data[p + 3] === 0 ? 0 : Math.round(data[p] * 0.2126 + data[p + 1] * 0.7152 + data[p + 2] * 0.0722);
        gray[i] = lum; histogram[lum]++; total++; sum += lum; sumSq += lum * lum;
        if (i % 50_000 === 0) { setP(15 + 35 * i / (width * height), "Sampling image texture…"); await new Promise<void>((resolve) => setTimeout(resolve, 0)); }
      }
      const entropy = histogram.reduce((value, count) => count ? value - (count / total) * Math.log2(count / total) : value, 0);
      let difference = 0, edges = 0, comparisons = 0;
      for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
        const index = y * width + x, current = gray[index];
        if (x + 1 < width) { const delta = Math.abs(current - gray[index + 1]); difference += delta; if (delta >= threshold) edges++; comparisons++; }
        if (y + 1 < height) { const delta = Math.abs(current - gray[index + width]); difference += delta; if (delta >= threshold) edges++; comparisons++; }
      }
      const report = { sampledWidth: width, sampledHeight: height, pixels: total, entropyBitsPerPixel: entropy.toFixed(4), luminanceMean: (sum / total).toFixed(2), luminanceStdDev: Math.sqrt(Math.max(0, sumSq / total - (sum / total) ** 2)).toFixed(2), meanLocalContrast8Bit: (difference / Math.max(1, comparisons)).toFixed(2), edgeDensityPercent: (100 * edges / Math.max(1, comparisons)).toFixed(2), edgeThreshold: threshold, method: "sRGB luminance sampled on a maximum-512-pixel-side grid; fully transparent samples are treated as black; entropy from 256-bin histogram; local contrast is mean absolute horizontal/vertical neighbor difference; edge density uses differences at or above threshold" };
      setSummary({ entropy: report.entropyBitsPerPixel, contrast: report.meanLocalContrast8Bit, edge: report.edgeDensityPercent, samples: total });
      const csv = Object.entries(report).map(([name, value]) => `"${name}","${String(value).replaceAll('"', '""')}"`).join("\r\n");
      setResult({ blob: new Blob([`metric,value\r\n${csv}`], { type: "text/csv" }), name: `${baseName(img.name)}-texture-analysis.csv`, meta: `${total.toLocaleString()} raster samples · entropy and edge measures are estimates at the stated sampling scale` }); setP(100);
    } finally { source.src = ""; canvas.width = 0; canvas.height = 0; }
  });
  return <div className="space-y-5"><Shell upload={<UploadZone accept={IMG_ALL_ACCEPT} multiple={false} onFiles={pick} title={img ? "Drop a new image" : "Drop an image here"} subtitle="JPG, PNG or WebP · processed locally" compact={!!img} />} preview={img && <div className="card p-4"><ImageFacts img={img} /><img src={img.url} alt="Selected image preview" className="mx-auto max-h-72 max-w-full object-contain" /></div>} options={<div className="card space-y-3 p-4"><label className="block text-sm">Edge threshold<input aria-label="Edge threshold" className="input ml-2 w-24" type="number" min="1" max="255" value={threshold} onChange={(e) => setThreshold(Math.max(1, Math.min(255, Number(e.target.value) || 24)))} /></label><p className="text-xs text-[var(--muted)]">Entropy uses a 256-bin sRGB luminance histogram. Fully transparent pixels count as black. Local contrast is mean absolute neighbor difference. Edge density is the percentage of horizontal/vertical differences at or above the threshold. Sampling is downscaled to a maximum 512-pixel side.</p>{result && summary && <p className="text-sm">Entropy {summary.entropy} bits/pixel · local contrast {summary.contrast}/255 · edge density {summary.edge}% · {summary.samples.toLocaleString()} samples</p>}</div>} action={{ label: "Analyze image texture", disabled: !img, busy, onClick: process }} progress={progress} result={result} onReset={reset} /></div>;
}
