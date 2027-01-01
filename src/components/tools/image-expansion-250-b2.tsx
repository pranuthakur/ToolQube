"use client";

import { ImageFacts } from "./image-guidance";

import { InlineValidationMessage } from "./media-guidance";

import { useImageProcessor } from "./use-image-processor";

import { useEffect, useRef, useState } from "react";
import { loadJSZip } from "@/lib/lazy-deps";
import { UploadZone } from "@/components/upload-zone";
import { toast } from "@/lib/toast";
import { IMG_ALL_ACCEPT, baseName } from "@/lib/utils";
import { Shell } from "./shell";
import { SectionLabel } from "./shared";
import { useImgState, previewNode } from "./image-adjust";
import { canvasToBlob } from "./image-utils";
import { loadSource, makeCanvas, pixels, putPixels, hexToRgb } from "./imgfx";

const MAX_PIXELS = 20_000_000;
const MAX_MORPH_PIXELS = 2_000_000;
const ensurePixelBudget = (width: number, height: number, limit = MAX_PIXELS) => {
  if (width < 1 || height < 1 || width * height > limit) throw new Error(`This operation is limited to ${limit.toLocaleString()} pixels to keep browser memory bounded.`);
};

function ImageShell({ limit, img, pick, preview, options, action, progress, result, onReset }: {
  limit?: number;
  img: ReturnType<typeof useImgState>["img"];
  pick: ReturnType<typeof useImgState>["pick"];
  preview?: React.ReactNode;
  options?: React.ReactNode;
  action: { label: string; disabled: boolean; busy: boolean; onClick: () => void };
  progress: { pct: number; msg: string } | null;
  result: { blob: Blob; name: string; meta: string } | null;
  onReset: () => void;
}) {
  const tooLarge = !!(img && limit && img.w * img.h > limit);
  return <Shell
    upload={<UploadZone accept={IMG_ALL_ACCEPT} multiple={false} onFiles={pick} title={img ? "Drop a new image" : "Drop an image here"} subtitle={img ? "Replaces the current image" : "JPG, PNG or WebP · processed locally"} compact={!!img} />}
    preview={<>{img && <div className="card p-4"><ImageFacts img={img} />{tooLarge && <InlineValidationMessage>Resize the image to at most {limit?.toLocaleString("en-US")} pixels before processing.</InlineValidationMessage>}<img src={img.url} alt="Selected image preview" className="mx-auto max-h-72 max-w-full object-contain" />{preview}</div>}</>}
    options={options}
    action={{...action, disabled: action.disabled || tooLarge}}
    progress={progress}
    result={result}
    onReset={onReset}
  />;
}

async function withCanvas(img: NonNullable<ReturnType<typeof useImgState>["img"]>, transform: (source: HTMLImageElement, canvas: HTMLCanvasElement) => void, name: string) {
  ensurePixelBudget(img.w, img.h);
  const source = await loadSource(img.url), canvas = makeCanvas(img.w, img.h);
  try {
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) throw new Error("Canvas is not available in this browser.");
    transform(source, canvas);
    const blob = await canvasToBlob(canvas, "image/png");
    return { blob, name: `${baseName(img.name)}-${name}.png`, meta: `${canvas.width} × ${canvas.height} px · PNG · processed locally` };
  } finally {
    source.src = "";
    canvas.width = 0; canvas.height = 0;
  }
}

const PALETTES: Record<string, Array<[number, string]>> = {
  thermal: [[0, "#13007c"], [0.32, "#0066ff"], [0.58, "#00d8ad"], [0.78, "#ffff00"], [1, "#ff1600"]],
  ocean: [[0, "#071d49"], [0.35, "#075e9e"], [0.68, "#35c6bd"], [1, "#f4efb0"]],
  sunset: [[0, "#250458"], [0.36, "#aa168a"], [0.68, "#f54c46"], [1, "#ffe36d"]],
};

function parseColor(hex: string) { return hexToRgb(hex); }
type RgbRamp = Array<[number, [number, number, number]]>;
function compileRamp(stops: Array<[number, string]>): RgbRamp { return stops.map(([at, color]) => [at, parseColor(color)]); }
function ramp(stops: RgbRamp, amount: number): [number, number, number] {
  const index = Math.max(0, stops.findIndex(([at]) => at >= amount));
  if (index === 0) return stops[0][1];
  if (index < 0) return stops.at(-1)![1];
  const [leftAt, left] = stops[index - 1], [rightAt, right] = stops[index], t = (amount - leftAt) / (rightAt - leftAt);
  return [
    Math.round(left[0] + (right[0] - left[0]) * t),
    Math.round(left[1] + (right[1] - left[1]) * t),
    Math.round(left[2] + (right[2] - left[2]) * t),
  ];
}

export function ImageChannelClippingAnalyzerTool() {
  const { img, pick } = useImgState(), [cutoff, setCutoff] = useState(1), [summary, setSummary] = useState<Array<{ channel: string; dark: string; bright: string; mean: string }>>([]);
  const { progress, result, busy, run, reset, setResult } = useImageProcessor(img);
  const process = () => run(async (setP) => {
    if (!img) return;
    const source = await loadSource(img.url), canvas = makeCanvas(img.w, img.h);
    try {
      ensurePixelBudget(canvas.width, canvas.height);
      const ctx = canvas.getContext("2d", { willReadFrequently: true }); if (!ctx) throw new Error("Canvas is unavailable.");
      ctx.drawImage(source, 0, 0);
      const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
      const names = ["red", "green", "blue", "luminance"], sums = [0, 0, 0, 0], dark = [0, 0, 0, 0], bright = [0, 0, 0, 0];
      let visible = 0, sumSquares = 0;
      for (let p = 0; p < data.length; p += 4) {
        if (data[p + 3] === 0) continue;
        visible++;
        const values = [data[p], data[p + 1], data[p + 2], data[p] * 0.2126 + data[p + 1] * 0.7152 + data[p + 2] * 0.0722];
        for (let c = 0; c < values.length; c++) { sums[c] += values[c]; if (values[c] <= cutoff) dark[c]++; if (values[c] >= 255 - cutoff) bright[c]++; }
        sumSquares += values[3] * values[3];
      }
      const meanLum = visible ? sums[3] / visible : 0;
      const variance = Math.max(0, visible ? sumSquares / visible - meanLum * meanLum : 0);
      const reports = names.map((channel, c) => ({ channel, dark: `${visible ? dark[c] * 100 / visible : 0}`, bright: `${visible ? bright[c] * 100 / visible : 0}`, mean: `${visible ? sums[c] / visible : 0}` }));
      setSummary(reports);
      const rows = [["channel", "nearBlackPercent", "nearWhitePercent", "mean8Bit", "visiblePixels", "clippingCutoff", "luminanceStdDev"], ...reports.map((r) => [r.channel, Number(r.dark).toFixed(4), Number(r.bright).toFixed(4), Number(r.mean).toFixed(2), visible, cutoff, Math.sqrt(variance).toFixed(2)])];
      const text = rows.map((row) => row.map((v) => `"${String(v).replaceAll('"', '""')}"`).join(",")).join("\r\n");
      setResult({ blob: new Blob([text], { type: "text/csv" }), name: `${baseName(img.name)}-channel-clipping.csv`, meta: `${visible.toLocaleString()} visible pixels · alpha-zero pixels excluded · clipping cutoff ${cutoff}/255` }); setP(100);
    } finally { source.src = ""; canvas.width = 0; canvas.height = 0; }
  });
  return <ImageShell limit={MAX_PIXELS} img={img} pick={pick} options={<div className="card space-y-3 p-4"><label className="block text-sm">Clipping cutoff (0–8)<input aria-label="Clipping cutoff" type="number" min="0" max="8" className="input ml-2 w-24" value={cutoff} onChange={(e) => setCutoff(Math.max(0, Math.min(8, Number(e.target.value) || 0)))} /></label><p className="text-xs text-[var(--muted)]">Counts channel samples at or below the cutoff and at or above 255 minus the cutoff. This is a clipping diagnostic, not a histogram.</p>{result && summary.length > 0 && <div className="overflow-x-auto"><table className="w-full text-left text-sm"><thead><tr><th className="p-2">Channel</th><th className="p-2">Near black</th><th className="p-2">Near white</th><th className="p-2">Mean</th></tr></thead><tbody>{summary.map((r) => <tr key={r.channel}><td className="p-2">{r.channel}</td><td className="p-2">{Number(r.dark).toFixed(2)}%</td><td className="p-2">{Number(r.bright).toFixed(2)}%</td><td className="p-2">{Number(r.mean).toFixed(2)}</td></tr>)}</tbody></table></div>}</div>} action={{ label: "Analyze channel clipping", disabled: !img, busy, onClick: process }} progress={progress} result={result} onReset={reset} />;
}

export function ImagePrintSizeCalculatorTool() {
  const { img, pick } = useImgState(), [dpi, setDpi] = useState(300);
  const { progress, result, busy, run, reset, setResult } = useImageProcessor(img);
  const process = () => run(async (setP) => {
    if (!img) return;
    const safeDpi = Math.max(30, Math.min(1200, Math.round(dpi)));
    const report = { filename: img.name, pixelWidth: img.w, pixelHeight: img.h, aspectRatio: `${img.w / gcd(img.w, img.h)}:${img.h / gcd(img.w, img.h)}`, dpi: safeDpi, widthInches: +(img.w / safeDpi).toFixed(3), heightInches: +(img.h / safeDpi).toFixed(3), widthCentimeters: +(img.w / safeDpi * 2.54).toFixed(2), heightCentimeters: +(img.h / safeDpi * 2.54).toFixed(2), note: "Calculated physical size; pixel data is unchanged" };
    const output = `measure,value\r\npixelWidth,${report.pixelWidth}\r\npixelHeight,${report.pixelHeight}\r\naspectRatio,${report.aspectRatio}\r\nresolutionDpi,${report.dpi}\r\nwidthInches,${report.widthInches}\r\nheightInches,${report.heightInches}\r\nwidthCentimeters,${report.widthCentimeters}\r\nheightCentimeters,${report.heightCentimeters}\r\nnote,${report.note}`;
    setResult({ blob: new Blob([output], { type: "text/csv" }), name: `${baseName(img.name)}-print-size.csv`, meta: `At ${safeDpi} DPI · no image resampling or metadata changes` }); setP(100);
  });
  return <ImageShell img={img} pick={pick} options={<div className="card p-4"><label className="text-sm">Print resolution (DPI)<input aria-label="Print resolution DPI" type="number" min="30" max="1200" step="1" className="input ml-2 w-28" value={dpi} onChange={(e) => setDpi(Math.max(30, Math.min(1200, Number(e.target.value) || 300)))} /></label><p className="mt-2 text-xs text-[var(--muted)]">Physical dimensions are computed as pixels ÷ DPI; no resampling is applied.</p></div>} action={{ label: "Calculate print dimensions", disabled: !img, busy, onClick: process }} progress={progress} result={result} onReset={reset} />;
}

function gray(data: Uint8ClampedArray, index: number) { return (data[index] * 0.2126 + data[index + 1] * 0.7152 + data[index + 2] * 0.0722) / 255; }

export function ImageFalseColorGeneratorTool() {
  const { img, pick } = useImgState(), [palette, setPalette] = useState("thermal");
  const { progress, result, busy, run, reset, setResult } = useImageProcessor(img);
  const render = (source: HTMLImageElement, canvas: HTMLCanvasElement) => {
    ensurePixelBudget(canvas.width, canvas.height);
    const ctx = canvas.getContext("2d", { willReadFrequently: true })!; ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
    const data = pixels(canvas), stops = compileRamp(PALETTES[palette] ?? PALETTES.thermal);
    for (let i = 0; i < data.data.length; i += 4) {
      if (!data.data[i + 3]) continue;
      const [r, g, b] = ramp(stops, gray(data.data, i));
      data.data[i] = r; data.data[i + 1] = g; data.data[i + 2] = b;
    }
    putPixels(canvas, data);
  };
  const preview = previewNode(img, render, [palette], false);
  const process = () => run(async (setP) => {
    if (!img) return; setP(15, "Mapping luminance to palette…");
    const output = await withCanvas(img, render, "false-color");
    setResult(output); setP(100);
  });
  return <ImageShell limit={MAX_PIXELS} img={img} pick={pick} preview={preview} options={<div className="card p-4"><label className="text-sm">Palette<select aria-label="False color palette" className="input ml-2 py-2" value={palette} onChange={(e) => setPalette(e.target.value)}><option value="thermal">Thermal</option><option value="ocean">Ocean</option><option value="sunset">Sunset</option></select></label><p className="mt-2 text-xs text-[var(--muted)]">Maps linear luminance through the selected multistop palette; source transparency is retained.</p></div>} action={{ label: "Generate false color", disabled: !img, busy, onClick: process }} progress={progress} result={result} onReset={reset} />;
}

export function ImageGradientMapEditorTool() {
  const { img, pick } = useImgState(), [shadow, setShadow] = useState("#14264d"), [mid, setMid] = useState("#b98758"), [highlight, setHighlight] = useState("#f6e9c8");
  const { progress, result, busy, run, reset, setResult } = useImageProcessor(img);
  const render = (source: HTMLImageElement, canvas: HTMLCanvasElement) => {
    ensurePixelBudget(canvas.width, canvas.height);
    const ctx = canvas.getContext("2d", { willReadFrequently: true })!; ctx.drawImage(source, 0, 0, canvas.width, canvas.height); const data = pixels(canvas);
    const stops = compileRamp([[0, shadow], [0.5, mid], [1, highlight]]);
    for (let i = 0; i < data.data.length; i += 4) { if (!data.data[i + 3]) continue; const [r, g, b] = ramp(stops, gray(data.data, i)); data.data[i] = r; data.data[i + 1] = g; data.data[i + 2] = b; }
    putPixels(canvas, data);
  };
  const preview = previewNode(img, render, [shadow, mid, highlight], false);
  const process = () => run(async (setP) => { if (!img) return; setP(15, "Applying luminance map…"); const out = await withCanvas(img, render, "gradient-map"); setResult(out); setP(100); });
  return <ImageShell limit={MAX_PIXELS} img={img} pick={pick} preview={preview} options={<div className="card flex flex-wrap gap-5 p-4"><ColorPicker label="Shadow color" value={shadow} onChange={setShadow} /><ColorPicker label="Midtone color" value={mid} onChange={setMid} /><ColorPicker label="Highlight color" value={highlight} onChange={setHighlight} /><p className="w-full text-xs text-[var(--muted)]">Three colors are mapped to shadow, middle and highlight luminance. Source alpha is retained.</p></div>} action={{ label: "Apply gradient map", disabled: !img, busy, onClick: process }} progress={progress} result={result} onReset={reset} />;
}

function ColorPicker({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) {
  return <label className="flex items-center gap-2 text-sm"><input type="color" aria-label={label} value={value} onChange={(e) => onChange(e.target.value)} className="h-9 w-12 rounded border border-[var(--line)] p-1" />{label}</label>;
}

export function ImageExposureBracketingGeneratorTool() {
  const { img, pick } = useImgState(), [variants, setVariants] = useState(5), [range, setRange] = useState(2);
  const { progress, result, busy, run, reset, setResult } = useImageProcessor(img);
  const renderPreview = (source: HTMLImageElement, canvas: HTMLCanvasElement) => {
    ensurePixelBudget(canvas.width, canvas.height);
    const ctx = canvas.getContext("2d", { willReadFrequently: true })!; ctx.drawImage(source, 0, 0, canvas.width, canvas.height); const data = pixels(canvas);
    const ev = 0.5;
    for (let i = 0; i < data.data.length; i += 4) for (let c = 0; c < 3; c++) data.data[i + c] = exposeSrgb(data.data[i + c], 2 ** ev);
    putPixels(canvas, data);
  };
  const preview = previewNode(img, renderPreview, [variants, range], false);
  const process = () => run(async (setP) => {
    if (!img) return; ensurePixelBudget(img.w, img.h); const source = await loadSource(img.url); const { default: JSZip } = await loadJSZip(); const zip = new JSZip();
    try {
      for (let variant = 0; variant < variants; variant++) {
        const ev = -range + 2 * range * variant / (variants - 1), canvas = makeCanvas(img.w, img.h);
        try {
          const ctx = canvas.getContext("2d", { willReadFrequently: true })!; ctx.drawImage(source, 0, 0); const data = pixels(canvas);
          const multiplier = 2 ** ev;
          for (let i = 0; i < data.data.length; i += 4) for (let c = 0; c < 3; c++) data.data[i + c] = exposeSrgb(data.data[i + c], multiplier);
          putPixels(canvas, data);
          const blob = await canvasToBlob(canvas, "image/png"), label = ev > 0 ? `+${ev.toFixed(2)}` : ev.toFixed(2);
          zip.file(`${baseName(img.name)}_EV${label}.png`, blob);
        } finally { canvas.width = 0; canvas.height = 0; }
        setP(Math.round((variant + 1) / variants * 80), `Rendering EV ${(-range + 2 * range * variant / (variants - 1)).toFixed(2)}`); await new Promise<void>((resolve) => setTimeout(resolve, 0));
      }
      const blob = await zip.generateAsync({ type: "blob", compression: "DEFLATE", compressionOptions: { level: 2 } });
      setResult({ blob, name: `${baseName(img.name)}-exposure-bracket.zip`, meta: `${variants} PNG exposures · ${(-range).toFixed(2)} to +${range.toFixed(2)} EV · source alpha retained` }); setP(100);
    } finally { source.src = ""; }
  });
  return <ImageShell limit={MAX_PIXELS} img={img} pick={pick} preview={preview} options={<div className="card grid gap-4 p-4 sm:grid-cols-2"><label className="text-sm">Variant count<select aria-label="Variant count" className="input ml-2 py-2" value={variants} onChange={(e) => setVariants(Number(e.target.value))}>{[3, 5, 7].map((value) => <option key={value}>{value}</option>)}</select></label><label className="text-sm">Range (EV)<input aria-label="Exposure range EV" type="number" min="0.5" max="3" step="0.5" className="input ml-2 w-24" value={range} onChange={(e) => setRange(Math.max(0.5, Math.min(3, Number(e.target.value) || 2)))} /></label><p className="text-xs text-[var(--muted)] sm:col-span-2">Each PNG uses linear-light exposure scaling, preserving input alpha. Files are packaged in one ZIP.</p></div>} action={{ label: "Generate exposure bracket", disabled: !img, busy, onClick: process }} progress={progress} result={result} onReset={reset} />;
}

function exposeSrgb(value: number, multiplier: number) { const srgb = value / 255, linear = srgb <= 0.04045 ? srgb / 12.92 : ((srgb + 0.055) / 1.055) ** 2.4, exposed = Math.min(1, Math.max(0, linear * multiplier)); return Math.round(255 * (exposed <= 0.0031308 ? 12.92 * exposed : 1.055 * exposed ** (1 / 2.4) - 0.055)); }

export function ImageMorphologyEditorTool() {
  const { img, pick } = useImgState(), [operation, setOperation] = useState("dilate"), [threshold, setThreshold] = useState(128), [kernel, setKernel] = useState(3), [iterations, setIterations] = useState(1);
  const workerRef = useRef<Worker | null>(null);
  const { progress, result, busy, run, reset, setResult } = useImageProcessor(img);
  useEffect(() => () => { workerRef.current?.terminate(); workerRef.current = null; }, []);
  const process = () => run(async (setP) => {
    if (!img) return; ensurePixelBudget(img.w, img.h, MAX_MORPH_PIXELS); setP(10, "Preparing morphology worker…");
    const source = await loadSource(img.url), canvas = makeCanvas(img.w, img.h);
    try {
      const ctx = canvas.getContext("2d", { willReadFrequently: true }); if (!ctx) throw new Error("Canvas is unavailable.");
      ctx.drawImage(source, 0, 0); const image = ctx.getImageData(0, 0, canvas.width, canvas.height), copy = new Uint8ClampedArray(image.data);
      const worker = new Worker("/morphology-worker.js"); workerRef.current = worker;
      const processed = await new Promise<ArrayBuffer>((resolve, reject) => {
        const timeout = window.setTimeout(() => { worker.terminate(); workerRef.current = null; reject(new Error("Morphology worker exceeded 20 seconds and was stopped.")); }, 20_000);
        const clean = () => { window.clearTimeout(timeout); worker.terminate(); if (workerRef.current === worker) workerRef.current = null; };
        worker.onmessage = (event: MessageEvent<{ buffer?: ArrayBuffer; error?: string }>) => { clean(); event.data.error ? reject(new Error(event.data.error)) : event.data.buffer ? resolve(event.data.buffer) : reject(new Error("Morphology worker returned no output.")); };
        worker.onerror = () => { clean(); reject(new Error("Morphology worker failed.")); };
        worker.postMessage({ buffer: copy.buffer, width: canvas.width, height: canvas.height, threshold, kernel, operation, iterations }, [copy.buffer]);
      });
      image.data.set(new Uint8ClampedArray(processed)); ctx.putImageData(image, 0, 0); setP(80, "Encoding output…");
      const blob = await canvasToBlob(canvas, "image/png"); setResult({ blob, name: `${baseName(img.name)}-${operation}-morphology.png`, meta: `${img.w} × ${img.h} px · binary luminance at threshold ${threshold} · ${kernel} × ${kernel} kernel · ${iterations} iteration(s)` }); setP(100);
    } finally { source.src = ""; canvas.width = 0; canvas.height = 0; }
  });
  return <ImageShell limit={MAX_MORPH_PIXELS} img={img} pick={pick} options={<div className="card grid gap-4 p-4 sm:grid-cols-2"><label className="text-sm">Operation<select aria-label="Morphology operation" className="input ml-2 py-2" value={operation} onChange={(e) => setOperation(e.target.value)}><option value="erode">Erosion</option><option value="dilate">Dilation</option><option value="open">Opening</option><option value="close">Closing</option></select></label><label className="text-sm">Kernel<select aria-label="Kernel size" className="input ml-2 py-2" value={kernel} onChange={(e) => setKernel(Number(e.target.value))}><option value="3">3 × 3</option><option value="5">5 × 5</option><option value="7">7 × 7</option></select></label><label className="text-sm">Binary threshold<input aria-label="Binary threshold" className="input ml-2 w-24" type="number" min="1" max="254" value={threshold} onChange={(e) => setThreshold(Math.max(1, Math.min(254, Number(e.target.value) || 128)))} /></label><label className="text-sm">Iterations<input aria-label="Morphology iterations" className="input ml-2 w-20" type="number" min="1" max="3" value={iterations} onChange={(e) => setIterations(Math.max(1, Math.min(3, Number(e.target.value) || 1)))} /></label><p className="text-xs text-[var(--muted)] sm:col-span-2">Applies a square structuring element to a black/white luminance mask in a dedicated worker. Input is limited to 2 megapixels; transparent pixels count as background.</p></div>} action={{ label: "Apply morphology", disabled: !img, busy, onClick: process }} progress={progress} result={result} onReset={reset} />;
}

export function ImageChromaKeyTool() {
  const { img, pick } = useImgState(), [keyColor, setKeyColor] = useState("#00ff00"), [tolerance, setTolerance] = useState(70), [softness, setSoftness] = useState(40), [spill, setSpill] = useState(35);
  const { progress, result, busy, run, reset, setResult } = useImageProcessor(img);
  const render = (source: HTMLImageElement, canvas: HTMLCanvasElement) => {
    ensurePixelBudget(canvas.width, canvas.height);
    const ctx = canvas.getContext("2d", { willReadFrequently: true })!; ctx.drawImage(source, 0, 0, canvas.width, canvas.height); const data = pixels(canvas), [kr, kg, kb] = parseColor(keyColor);
    const dominant = kr >= kg && kr >= kb ? 0 : kg >= kb ? 1 : 2;
    for (let i = 0; i < data.data.length; i += 4) {
      const r = data.data[i], g = data.data[i + 1], b = data.data[i + 2], distance = Math.hypot(r - kr, g - kg, b - kb);
      const retain = softness ? Math.max(0, Math.min(1, (distance - tolerance) / softness)) : distance >= tolerance ? 1 : 0;
      if (retain < 1) {
        data.data[i + 3] = Math.round(data.data[i + 3] * retain);
        const selected = dominant === 0 ? r : dominant === 1 ? g : b;
        const otherMax = dominant === 0 ? Math.max(g, b) : dominant === 1 ? Math.max(r, b) : Math.max(r, g);
        const chromaExcess = Math.max(0, selected - otherMax);
        data.data[i + dominant] = Math.max(0, Math.round(selected - chromaExcess * (1 - retain) * spill / 100));
      }
    }
    putPixels(canvas, data);
  };
  const preview = previewNode(img, render, [keyColor, tolerance, softness, spill], false);
  const process = () => run(async (setP) => { if (!img) return; setP(10, "Removing selected background color…"); const out = await withCanvas(img, render, "chroma-key"); setResult(out); setP(100); });
  return <ImageShell limit={MAX_PIXELS} img={img} pick={pick} preview={preview} options={<div className="card space-y-4 p-4"><ColorPicker label="Background color to remove" value={keyColor} onChange={setKeyColor} /><label className="block text-sm">Color tolerance<input aria-label="Color tolerance" type="range" min="0" max="300" value={tolerance} onChange={(e) => setTolerance(Number(e.target.value))} className="mt-2 w-full accent-[var(--primary)]" /></label><label className="block text-sm">Edge softness<input aria-label="Edge softness" type="range" min="0" max="150" value={softness} onChange={(e) => setSoftness(Number(e.target.value))} className="mt-2 w-full accent-[var(--primary)]" /></label><label className="block text-sm">Spill reduction<input aria-label="Spill reduction" type="range" min="0" max="100" value={spill} onChange={(e) => setSpill(Number(e.target.value))} className="mt-2 w-full accent-[var(--primary)]" /></label><p className="text-xs text-[var(--muted)]">Soft edges use a linear alpha falloff around the selected RGB color. Output is PNG so transparency is retained.</p></div>} action={{ label: "Remove background color", disabled: !img, busy, onClick: process }} progress={progress} result={result} onReset={reset} />;
}

const FORMATS = [{ name: "16:9 video", w: 16, h: 9 }, { name: "4:3 display", w: 4, h: 3 }, { name: "1:1 square", w: 1, h: 1 }, { name: "3:2 photo", w: 3, h: 2 }, { name: "4:5 portrait", w: 4, h: 5 }, { name: "9:16 story", w: 9, h: 16 }, { name: "A4 portrait", w: 210, h: 297 }];
function gcd(a: number, b: number): number { return b ? gcd(b, a % b) : a || 1; }

export function ImageAspectRatioAnalyzerTool() {
  const { img, pick } = useImgState();
  const { progress, result, busy, run, reset, setResult } = useImageProcessor(img);
  const process = () => run(async (setP) => {
    if (!img) return;
    const common = gcd(img.w, img.h), ratio = `${img.w / common}:${img.h / common}`, rows: unknown[][] = [["format", "targetRatio", "ratioDifferencePercent", "fitWidthPx", "fitHeightPx"]];
    for (const format of FORMATS) {
      const scale = Math.min(img.w / format.w, img.h / format.h), fitW = Math.floor(format.w * scale), fitH = Math.floor(format.h * scale);
      rows.push([format.name, `${format.w}:${format.h}`, (Math.abs(img.w / img.h - format.w / format.h) / (format.w / format.h) * 100).toFixed(2), fitW, fitH]);
    }
    const output = rows.map((row) => row.map((value) => `"${String(value).replaceAll('"', '""')}"`).join(",")).join("\r\n");
    setResult({ blob: new Blob([output], { type: "text/csv" }), name: `${baseName(img.name)}-aspect-ratios.csv`, meta: `${img.w} × ${img.h} px · simplified ratio ${ratio} · fit dimensions preserve the complete image` }); setP(100);
  });
  return <ImageShell img={img} pick={pick} options={<div className="card space-y-2 p-4"><SectionLabel>Common target ratios</SectionLabel><p className="text-sm text-[var(--muted)]">Export includes ratio difference and largest compatible dimensions that fit inside the source without cropping.</p></div>} action={{ label: "Analyze aspect ratios", disabled: !img, busy, onClick: process }} progress={progress} result={result} onReset={reset} />;
}
