"use client";

import { ImageFacts } from "./image-guidance";

import { InlineValidationMessage } from "./media-guidance";

import { useImageProcessor } from "./use-image-processor";

import { useCallback, useEffect, useRef, useState } from "react";
import { UploadZone } from "@/components/upload-zone";
import { ResultCard } from "@/components/result-card";
import { IMG_ALL_ACCEPT, baseName } from "@/lib/utils";
import { canvasToBlob } from "./image-utils";
import { loadSource, makeCanvas, useBlobUrl } from "./imgfx";
import { useImgState } from "./image-adjust";
import { SectionLabel } from "./shared";
import { Shell } from "./shell";

const MAX_PIXELS = 4_000_000;
type WorkerResult = { data?: Uint8ClampedArray; width?: number; height?: number; stats?: Record<string, string | number>; boundaryMean?: number; interiorMean?: number };

function useImageWorker() {
  const worker = useRef<Worker | null>(null), cancelActive = useRef<(() => void) | null>(null), timerRef = useRef<ReturnType<typeof setTimeout> | null>(null), id = useRef(0);
  const cancel = useCallback(() => cancelActive.current?.(), []);
  useEffect(() => () => { if (timerRef.current) clearTimeout(timerRef.current); worker.current?.terminate(); worker.current = null; cancelActive.current = null; }, []);
  const run = useCallback((operation: string, image: ImageData, options: Record<string, unknown> = {}) => new Promise<WorkerResult>((resolve, reject) => {
    cancelActive.current?.();
    const activeId = ++id.current, instance = new Worker("/image-mission-300-worker.js"); worker.current = instance;
    let settled = false;
    const finish = (error?: Error, result?: WorkerResult) => {
      if (settled) return; settled = true; clearTimeout(timer); timerRef.current = null; instance.terminate();
      if (worker.current === instance) worker.current = null;
      if (cancelActive.current === cancelThis) cancelActive.current = null;
      if (error) reject(error); else resolve(result!);
    };
    const cancelThis = () => finish(new Error("Processing cancelled; the worker was terminated."));
    cancelActive.current = cancelThis;
    const timer = setTimeout(() => finish(new Error("Image processing exceeded the 20-second limit and was cancelled.")), 20_000); timerRef.current = timer;
    instance.onmessage = (event: MessageEvent<WorkerResult & { id: number; error?: string }>) => {
      if (event.data?.id !== activeId) return;
      if (event.data.error) finish(new Error(event.data.error)); else finish(undefined, event.data);
    };
    instance.onerror = () => finish(new Error("The image worker failed and was terminated."));
    try { instance.postMessage({ id: activeId, operation, width: image.width, height: image.height, data: image.data, ...options }, [image.data.buffer]); }
    catch (error) { finish(error instanceof Error ? error : new Error("Could not start image worker.")); }
  }), []);
  return { run, cancel };
}

function checkImage(img: NonNullable<ReturnType<typeof useImgState>["img"]>) {
  if (img.w * img.h > MAX_PIXELS) throw new Error("This operation is limited to 4 megapixels to bound browser memory and processing time. Resize the image and try again.");
}

async function readImageData(img: NonNullable<ReturnType<typeof useImgState>["img"]>) {
  checkImage(img);
  const source = await loadSource(img.url), canvas = makeCanvas(img.w, img.h);
  try {
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) throw new Error("Canvas is unavailable in this browser.");
    ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
    return ctx.getImageData(0, 0, canvas.width, canvas.height);
  } finally { source.src = ""; canvas.width = 0; canvas.height = 0; }
}

async function encodeWorkerImage(data: Uint8ClampedArray, width: number, height: number, name: string) {
  const canvas = makeCanvas(width, height);
  try {
    const ctx = canvas.getContext("2d"); if (!ctx) throw new Error("Canvas is unavailable in this browser.");
    const copy = new Uint8ClampedArray(data.length); copy.set(data);
    ctx.putImageData(new ImageData(copy, width, height), 0, 0);
    const blob = await canvasToBlob(canvas, "image/png");
    return { blob, name, meta: `${width} × ${height} px · PNG · processed locally; source alpha retained` };
  } finally { canvas.width = 0; canvas.height = 0; }
}

function imagePreview(img: ReturnType<typeof useImgState>["img"], result: { blob: Blob; name: string; meta: string } | null, resultUrl: string) {
  if (!img) return null;
  return <div className="card grid gap-4 p-4 sm:grid-cols-2"><div><ImageFacts img={img} /><img src={img.url} alt="Original image" className="mx-auto max-h-64 max-w-full object-contain" /></div>{result?.blob.type.startsWith("image/") && resultUrl && <div><SectionLabel>Processed preview</SectionLabel><img src={resultUrl} alt="Processed preview" className="mx-auto max-h-64 max-w-full object-contain" /></div>}</div>;
}

function ImageLabPanel({ title, description, controls, onProcess, suffix }: {
  title: string; description: string; controls: React.ReactNode;
  onProcess: (img: NonNullable<ReturnType<typeof useImgState>["img"]>, runWorker: ReturnType<typeof useImageWorker>["run"], setP: (pct: number, msg?: string) => void) => Promise<{ blob: Blob; name: string; meta: string }>;
  suffix: string;
}) {
  const { img, pick } = useImgState(), { progress, result, busy, run, reset, setResult } = useImageProcessor(img), worker = useImageWorker();
  const process = () => run(async (setP) => {
    if (!img) throw new Error("Choose an image first.");
    setP(10, "Preparing local image processing…");
    const output = await onProcess(img, worker.run, setP);
    setResult(output); setP(100, "Complete");
  });
  const upload = <UploadZone accept={IMG_ALL_ACCEPT} multiple={false} onFiles={pick} title={img ? "Choose another image" : "Drop an image here"} subtitle="JPG, PNG or WebP · processed locally" compact={!!img} />;
  const resultUrl = useBlobUrl(result?.blob.type.startsWith("image/") ? result.blob : null);
  const preview = imagePreview(img, result, resultUrl);
  const options = <div className="card space-y-4 p-4"><SectionLabel>{title} settings</SectionLabel>{controls}{busy && <button className="btn btn-ghost px-3 py-2 text-sm" onClick={worker.cancel}>Cancel processing</button>}<p className="text-xs text-[var(--muted)]">{description} Processing is limited to 4 megapixels; temporary worker and canvas memory is released after each run.</p></div>;
  return <Shell upload={upload} preview={<>{img && <p className="mb-3 break-all text-sm">{img.name}</p>}{preview}{img && img.w * img.h > MAX_PIXELS && <InlineValidationMessage>Resize this image to 4 megapixels or less before processing.</InlineValidationMessage>}</>} options={options}
    action={{ label: suffix, disabled: !img || img.w * img.h > MAX_PIXELS || busy, busy, onClick: process }} progress={progress} result={result} previewResult={result?.blob.type !== "application/json"} onReset={reset} />;
}

export function ImageColorCastAnalyzerTool() {
  const [stats, setStats] = useState<Record<string, string | number> | null>(null);
  return <ImageLabPanel title="Color cast analysis" suffix="Analyze color cast" description="Uses visible-pixel channel means to suggest neutral gains. Scene content may bias this estimate; it does not modify the image." controls={stats && <pre className="max-h-48 overflow-auto whitespace-pre-wrap text-xs">{JSON.stringify(stats, null, 2)}</pre>} onProcess={async (img, run, setP) => { const pixels = await readImageData(img); setP(35, "Estimating global channel balance in a worker…"); const data = await run("cast", pixels); const report = data.stats ?? {}; setStats(report); const blob = new Blob([JSON.stringify(report, null, 2)], { type: "application/json" }); return { blob, name: `${baseName(img.name)}-color-cast-analysis.json`, meta: "Heuristic global average; review suggestions against neutral scene content" }; }} />;
}

export function ImageMedianFilterTool() {
  const [kernel, setKernel] = useState(3);
  return <ImageLabPanel title="Median filter" suffix="Apply median filter" description="Replaces each visible pixel with the channel medians from a bounded square neighborhood. Transparent pixels remain transparent." controls={<label className="block text-sm">Kernel size<select aria-label="Kernel size" className="input mt-1 w-full" value={kernel} onChange={(event) => setKernel(Number(event.target.value))}><option value={3}>3 × 3</option><option value={5}>5 × 5</option></select></label>} onProcess={async (img, run, setP) => { const pixels = await readImageData(img); setP(30, "Applying neighborhood median filter in worker…"); const output = await run("median", pixels, { kernel }); if (!output.data) throw new Error("Median filter returned no pixel data."); return encodeWorkerImage(output.data, img.w, img.h, `${baseName(img.name)}-median.png`); }} />;
}

export function ImageClaheTool() {
  const [tileSize, setTile] = useState(64), [clip, setClip] = useState(2);
  return <ImageLabPanel title="CLAHE enhancer" suffix="Enhance local contrast" description="Applies contrast-limited adaptive histogram equalization to luminance tiles with interpolated lookup tables. This differs from global histogram equalization." controls={<div className="grid gap-3 sm:grid-cols-2"><label className="text-sm">Tile size<select aria-label="CLAHE tile size" className="input mt-1 w-full" value={tileSize} onChange={(event) => setTile(Number(event.target.value))}><option value={32}>32 px</option><option value={64}>64 px</option><option value={128}>128 px</option></select></label><label className="text-sm">Clip limit: {clip.toFixed(1)}<input aria-label="CLAHE clip limit" className="mt-2 w-full" type="range" min="1" max="4" step="0.5" value={clip} onChange={(event) => setClip(Number(event.target.value))} /></label></div>} onProcess={async (img, run, setP) => { const pixels = await readImageData(img); setP(25, "Building clipped local histograms in worker…"); const output = await run("clahe", pixels, { tileSize, clipLimit: clip }); if (!output.data) throw new Error("CLAHE returned no pixel data."); return encodeWorkerImage(output.data, img.w, img.h, `${baseName(img.name)}-clahe.png`); }} />;
}

export function ImageGammaCorrectionTool() {
  const [gamma, setGamma] = useState([1, 1, 1]);
  return <ImageLabPanel title="Gamma correction" suffix="Apply gamma correction" description="Applies a 2.2-reference power curve independently to the red, green and blue channels. Alpha is preserved." controls={<div className="space-y-3">{["Red", "Green", "Blue"].map((channel, index) => <label className="block text-sm" key={channel}>{channel} gamma: {gamma[index]!.toFixed(2)}<input aria-label={`${channel} gamma`} type="range" min="0.2" max="3" step="0.05" value={gamma[index]} onChange={(event) => setGamma((current) => current.map((v, i) => i === index ? Number(event.target.value) : v))} className="mt-2 w-full" /></label>)}</div>} onProcess={async (img, _run, setP) => {
    const pixels = await readImageData(img), data = pixels.data;
    for (let p = 0; p < data.length; p += 4) for (let c = 0; c < 3; c++) data[p + c] = Math.round(255 * Math.pow(data[p + c]! / 255, 1 / gamma[c]!));
    setP(70, "Encoding corrected image…"); const output = await encodeWorkerImage(data, img.w, img.h, `${baseName(img.name)}-gamma.png`); return { ...output, meta: `${output.meta} · channel gamma ${gamma.map((v) => v.toFixed(2)).join("/")}` };
  }} />;
}

export function ImageFourierSpectrumAnalyzerTool() {
  return <ImageLabPanel title="Fourier spectrum" suffix="Analyze frequency spectrum" description="Displays a logarithmic magnitude spectrum using a bounded power-of-two grayscale sample, shifted so low frequencies appear in the center. Output may be up to 256 × 256." onProcess={async (img, run, setP) => { const pixels = await readImageData(img); setP(25, "Calculating 2D FFT in worker…"); const output = await run("fourier", pixels); if (!output.data || !output.width || !output.height) throw new Error("Frequency analysis returned no spectrum."); return encodeWorkerImage(output.data, output.width, output.height, `${baseName(img.name)}-fourier-spectrum.png`); }} controls={<p className="text-xs text-[var(--muted)]">The spectrum is a sampled visualization, not a reconstruction of the source. Transparent pixels are composited against black for luminance analysis.</p>} />;
}

export function ImageRadialBlurTool() {
  const [type, setType] = useState<"rotate" | "zoom">("rotate"), [intensity, setIntensity] = useState(0.35), [samples, setSamples] = useState(16), [center, setCenter] = useState([50, 50]);
  return <ImageLabPanel title="Radial blur" suffix="Apply radial blur" description="Samples inverse rotational or zoom transforms around the chosen center. Processing runs in a bounded worker and preserves the source dimensions and averaged alpha." controls={<div className="space-y-3"><label className="block text-sm">Blur mode<select aria-label="Radial blur mode" className="input mt-1 w-full" value={type} onChange={(event) => setType(event.target.value as typeof type)}><option value="rotate">Rotational</option><option value="zoom">Zoom</option></select></label><label className="block text-sm">Intensity: {intensity.toFixed(2)}<input aria-label="Blur intensity" className="mt-2 w-full" type="range" min="0.05" max="1" step="0.05" value={intensity} onChange={(event) => setIntensity(Number(event.target.value))} /></label><label className="block text-sm">Samples<select aria-label="Blur samples" className="input mt-1 w-full" value={samples} onChange={(event) => setSamples(Number(event.target.value))}><option value={8}>8</option><option value={16}>16</option><option value={32}>32</option></select></label><div className="grid grid-cols-2 gap-3">{["Center X", "Center Y"].map((label, i) => <label className="text-sm" key={label}>{label}: {center[i]}%<input aria-label={label} className="mt-2 w-full" type="range" min="0" max="100" value={center[i]} onChange={(event) => setCenter((current) => current.map((v, n) => n === i ? Number(event.target.value) : v))} /></label>)}</div></div>} onProcess={async (img, run, setP) => { const pixels = await readImageData(img); setP(20, "Sampling blur transforms in worker…"); const output = await run("radial", pixels, { type, intensity, samples, cx: img.w * center[0]! / 100, cy: img.h * center[1]! / 100 }); if (!output.data) throw new Error("Radial blur returned no pixel data."); return encodeWorkerImage(output.data, img.w, img.h, `${baseName(img.name)}-radial-blur.png`); }} />;
}

export function ImageLensVignetteCorrectionTool() {
  const [strength, setStrength] = useState(0.6), [center, setCenter] = useState([50, 50]);
  return <ImageLabPanel title="Lens vignette correction" suffix="Correct dark corners" description="Brightens pixels progressively with squared radial distance from the chosen optical center. This corrects estimated corner falloff; it is not a decorative vignette effect." controls={<div className="space-y-3"><label className="block text-sm">Correction strength: {strength.toFixed(2)}<input aria-label="Correction strength" className="mt-2 w-full" type="range" min="0" max="2" step="0.05" value={strength} onChange={(event) => setStrength(Number(event.target.value))} /></label><div className="grid grid-cols-2 gap-3">{["Center X", "Center Y"].map((label, i) => <label className="text-sm" key={label}>{label}: {center[i]}%<input aria-label={label} className="mt-2 w-full" type="range" min="0" max="100" value={center[i]} onChange={(event) => setCenter((current) => current.map((v, n) => n === i ? Number(event.target.value) : v))} /></label>)}</div></div>} onProcess={async (img, run, setP) => { const pixels = await readImageData(img); setP(20, "Applying radial lens correction in worker…"); const output = await run("vignette", pixels, { strength, cx: img.w * center[0]! / 100, cy: img.h * center[1]! / 100 }); if (!output.data) throw new Error("Lens correction returned no pixel data."); return encodeWorkerImage(output.data, img.w, img.h, `${baseName(img.name)}-lens-vignette-corrected.png`); }} />;
}

export function ImageJpegArtifactAnalyzerTool() {
  const [stats, setStats] = useState<{ boundaryMean?: number; interiorMean?: number } | null>(null);
  return <ImageLabPanel title="JPEG artifact analysis" suffix="Generate artifact map" description="Compares estimated color discontinuities at 8-pixel grid boundaries with other adjacent pixels. This heuristic cannot prove a JPEG's compression history." controls={stats && <p className="text-xs">Mean boundary discontinuity: {stats.boundaryMean?.toFixed(2)} · other edges: {stats.interiorMean?.toFixed(2)}</p>} onProcess={async (img, run, setP) => { const pixels = await readImageData(img); setP(20, "Mapping 8-pixel boundary discontinuities in worker…"); const output = await run("jpegmap", pixels); if (!output.data) throw new Error("Artifact map generation failed."); setStats({ boundaryMean: output.boundaryMean, interiorMean: output.interiorMean }); const encoded = await encodeWorkerImage(output.data, img.w, img.h, `${baseName(img.name)}-jpeg-artifact-map.png`); return { ...encoded, meta: `${encoded.meta} · boundary mean ${output.boundaryMean?.toFixed(2)} vs interior ${output.interiorMean?.toFixed(2)}; heuristic only` }; }} />;
}

export function ImageDefocusEstimatorTool() {
  const [stats, setStats] = useState<Record<string, string | number> | null>(null);
  return <ImageLabPanel title="Defocus estimate" suffix="Estimate sharpness" description="Measures sampled Sobel edge gradients and reports a relative sharpness indicator. Scene detail, noise, resizing and subject matter affect the score; it is not calibrated focus measurement." controls={stats && <pre className="max-h-48 overflow-auto whitespace-pre-wrap text-xs">{JSON.stringify(stats, null, 2)}</pre>} onProcess={async (img, run, setP) => { const pixels = await readImageData(img); setP(30, "Sampling edge gradients in worker…"); const output = await run("defocus", pixels); const report = output.stats ?? {}; setStats(report); return { blob: new Blob([JSON.stringify(report, null, 2)], { type: "application/json" }), name: `${baseName(img.name)}-defocus-estimate.json`, meta: "Relative edge-gradient heuristic; not a calibrated focus score" }; }} />;
}
