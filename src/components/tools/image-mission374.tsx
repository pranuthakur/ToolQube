"use client";

import { ImageFacts } from "./image-guidance";

import { InputGuidance, InlineValidationMessage } from "./media-guidance";

import { useEffect, useRef, useState } from "react";
import { UploadZone } from "@/components/upload-zone";
import { ResultCard } from "@/components/result-card";
import { toast } from "@/lib/toast";
import { SectionLabel, useProcessor } from "./shared";

import { useImageInfo, takeBitmap } from "./image-guidance";

type ImageFile = { file: File; name: string };
type Output = { blob: Blob; name: string; meta: string };
const MAX_IMAGE_PIXELS = 4_000_000;
const HEADER_LENGTH = 16;
const RAW_MAGIC = "TQRGBA1";

function decodeRaw(buffer: ArrayBuffer) {
  const bytes = new Uint8Array(buffer);
  if (bytes.byteLength < HEADER_LENGTH || new TextDecoder().decode(bytes.subarray(0, 7)) !== RAW_MAGIC) throw new Error("The raw image file is not a supported TQRGBA1 export.");
  const view = new DataView(buffer);
  const representation = bytes[7] === 1 ? "premultiplied" : bytes[7] === 0 ? "straight" : null;
  const width = view.getUint32(8, true), height = view.getUint32(12, true);
  if (!representation || !width || !height || width * height > MAX_IMAGE_PIXELS || buffer.byteLength !== HEADER_LENGTH + width * height * 4) throw new Error("The raw RGBA file has invalid dimensions, representation or pixel length.");
  return { width, height, representation, data: new Uint8ClampedArray(buffer.slice(HEADER_LENGTH)) };
}

async function readImage(file: File) {
  if (/\.tqrgba$/i.test(file.name)) return decodeRaw(await file.arrayBuffer());
  const bitmap = await takeBitmap(file);
  let canvas: HTMLCanvasElement | null = null;
  try {
    if (!bitmap.width || !bitmap.height || bitmap.width * bitmap.height > MAX_IMAGE_PIXELS) throw new Error("Image processing is limited to 4 megapixels.");
    canvas = document.createElement("canvas"); canvas.width = bitmap.width; canvas.height = bitmap.height;
    const context = canvas.getContext("2d", { willReadFrequently: true });
    if (!context) throw new Error("Image canvas is unavailable.");
    context.drawImage(bitmap, 0, 0);
    const pixels = context.getImageData(0, 0, bitmap.width, bitmap.height);
    return { width: bitmap.width, height: bitmap.height, representation: "straight", data: pixels.data };
  } finally { bitmap.close(); if (canvas) { canvas.width = 0; canvas.height = 0; } }
}

function makeRawRgba(width: number, height: number, representation: string, pixels: Uint8ClampedArray): Blob {
  const header = new Uint8Array(HEADER_LENGTH), view = new DataView(header.buffer);
  header.set(new TextEncoder().encode(RAW_MAGIC), 0); header[7] = representation === "premultiplied" ? 1 : 0;
  view.setUint32(8, width, true); view.setUint32(12, height, true);
  return new Blob([header.buffer as ArrayBuffer, Uint8Array.from(pixels).buffer as ArrayBuffer], { type: "application/vnd.toolqube.rgba" });
}

function imageBlob(width: number, height: number, pixels: Uint8ClampedArray): Promise<Blob> {
  const canvas = document.createElement("canvas"); canvas.width = width; canvas.height = height;
  try {
    const context = canvas.getContext("2d", { willReadFrequently: false });
    if (!context) throw new Error("Image canvas is unavailable.");
    context.putImageData(new ImageData(new Uint8ClampedArray(pixels) as ImageDataArray, width, height), 0, 0);
    return new Promise<Blob>((resolve, reject) => canvas.toBlob((blob) => blob ? resolve(blob) : reject(new Error("The PNG preview could not be encoded.")), "image/png")).finally(() => { canvas.width = 0; canvas.height = 0; });
  } catch (error) { canvas.width = 0; canvas.height = 0; throw error; }
}

function Image374Panel({ title, operation }: { title: string; operation: "gradient" | "alpha" | "align" }) {
  const [first, setFirst] = useState<ImageFile | null>(null), [second, setSecond] = useState<ImageFile | null>(null);
  const [mode, setMode] = useState("linear"), [angle, setAngle] = useState(0), [centerX, setCenterX] = useState(50), [centerY, setCenterY] = useState(50), [transition, setTransition] = useState(100);
  const [fromAlpha, setFromAlpha] = useState("auto"), [toAlpha, setToAlpha] = useState("premultiplied");
  const [maxShift, setMaxShift] = useState(32), [shiftX, setShiftX] = useState(0), [shiftY, setShiftY] = useState(0), [manual, setManual] = useState(false);
  const [outputs, setOutputs] = useState<Output[]>([]), [previews, setPreviews] = useState<string[]>([]), [stats, setStats] = useState("");
  const worker = useRef<Worker | null>(null), urls = useRef<string[]>([]);
  const { progress, busy, run, reset } = useProcessor();

  const release = () => { worker.current?.terminate(); worker.current = null; for (const url of urls.current) URL.revokeObjectURL(url); urls.current = []; };
  useEffect(() => () => release(), []);
  const clear = () => { release(); setFirst(null); setSecond(null); setOutputs([]); setPreviews([]); setStats(""); reset(); };
  const aInfo = useImageInfo(first?.file), bInfo = useImageInfo(second?.file);
  const issue = aInfo?.error || bInfo?.error || (operation === "align" && aInfo && bInfo
    ? aInfo.w !== bInfo.w || aInfo.h !== bInfo.h ? "Both images must have the same width and height."
      : 2 * aInfo.w * aInfo.h > MAX_IMAGE_PIXELS ? "Resize each image to at most 2 megapixels for alignment." : "" : "");
  const pick = (which: "first" | "second") => (files: File[]) => {
    const file = files[0]; if (!file) return;
    if (file.size > 30 * 1024 * 1024 || (which === "second" && operation !== "align")) { toast("Choose a supported image under 30 MB."); return; }
    release(); setOutputs([]); setPreviews([]); setStats("");
    (which === "first" ? setFirst : setSecond)({ file, name: file.name }); reset();
  };

  const callWorker = <T,>(message: Record<string, unknown>, transfers: Transferable[]): Promise<T> => new Promise((resolve, reject) => {
    const current = new Worker("/mission374-image-worker.js"); worker.current = current;
    const timer = window.setTimeout(() => { current.terminate(); if (worker.current === current) worker.current = null; reject(new Error("The image worker exceeded its 20-second limit and was terminated.")); }, 20_000);
    const finish = () => { window.clearTimeout(timer); current.terminate(); if (worker.current === current) worker.current = null; };
    current.onmessage = (event: MessageEvent<any>) => { if (event.data?.id !== message.id) return; finish(); event.data.error ? reject(new Error(event.data.error)) : resolve(event.data as T); };
    current.onerror = () => { finish(); reject(new Error("The image worker failed.")); };
    try { current.postMessage(message, transfers); } catch (error) { finish(); reject(error instanceof Error ? error : new Error("Could not start the image worker.")); }
  });

  const process = () => run(async (report) => {
    if (!first) throw new Error("Choose the first image.");
    if (operation === "align" && !second) throw new Error("Choose the second image to align.");
    release(); setOutputs([]); setPreviews([]); setStats("");
    report(10, "Decoding image pixels locally…");
    const a = await readImage(first.file);
    const b = operation === "align" ? await readImage(second!.file) : null;
    if (b && (a.width !== b.width || a.height !== b.height)) throw new Error("Image Alignment Tool currently requires both images to have the same dimensions.");
    if (b && a.width * a.height + b.width * b.height > MAX_IMAGE_PIXELS) throw new Error("Image alignment is limited to 4 megapixels total across both images to bound working memory.");
    if (operation === "alpha") {
      const actualFrom = fromAlpha === "auto" ? a.representation : fromAlpha;
      if (actualFrom !== a.representation && /\.tqrgba$/i.test(first.file.name)) throw new Error("The selected source representation conflicts with the TQRGBA1 file header.");
      const id = crypto.randomUUID();
      const result = await callWorker<{ data: Uint8ClampedArray; preview: Uint8ClampedArray }>({ id, operation, width: a.width, height: a.height, data: a.data, options: { from: actualFrom, to: toAlpha } }, [a.data.buffer]);
      const raw = makeRawRgba(a.width, a.height, toAlpha, result.data);
      const png = await imageBlob(a.width, a.height, result.preview);
      setOutputs([{ blob: raw, name: `${first.name.replace(/\.[^.]+$/, "")}-${toAlpha}.tqrgba`, meta: `Exact ${toAlpha} RGBA pixel data in the ToolQube TQRGBA1 format. Header records width, height and alpha representation. Ordinary PNG/JPEG encoders cannot retain the selected premultiplication representation.` }, { blob: png, name: `${first.name.replace(/\.[^.]+$/, "")}-preview.png`, meta: `Visual preview only; the PNG stores ordinary straight-alpha pixels. Integer conversion can lose precision, and fully transparent premultiplied colors are represented as zero.` }]);
      const previewUrl = URL.createObjectURL(png); urls.current.push(previewUrl); setPreviews([previewUrl]);
    } else if (operation === "gradient") {
      const id = crypto.randomUUID();
      const result = await callWorker<{ mask: Uint8ClampedArray; masked: Uint8ClampedArray }>({ id, operation, width: a.width, height: a.height, data: a.data, options: { mode, angle, centerX: centerX / 100, centerY: centerY / 100, transition: transition / 100 } }, [a.data.buffer]);
      const [mask, masked] = await Promise.all([imageBlob(a.width, a.height, result.mask), imageBlob(a.width, a.height, result.masked)]);
      const maskUrl = URL.createObjectURL(mask), maskedUrl = URL.createObjectURL(masked); urls.current.push(maskUrl, maskedUrl); setPreviews([maskUrl, maskedUrl]);
      setOutputs([{ blob: mask, name: `${first.name.replace(/\.[^.]+$/, "")}-gradient-mask.png`, meta: `Grayscale ${mode} mask at original dimensions (${a.width} × ${a.height}). Black hides and white reveals.` }, { blob: masked, name: `${first.name.replace(/\.[^.]+$/, "")}-masked.png`, meta: "Original RGB pixels retained; source alpha is multiplied by the generated mask." }]);
    } else {
      const id = crypto.randomUUID();
      const result = await callWorker<{ aligned: Uint8ClampedArray; overlay: Uint8ClampedArray; difference: Uint8ClampedArray; stats: Record<string, unknown> }>({ id, operation, width: a.width, height: a.height, data: a.data, other: b!.data, options: { maxShift, shiftX: manual ? shiftX : undefined, shiftY: manual ? shiftY : undefined } }, [a.data.buffer, b!.data.buffer]);
      const [aligned, overlay, difference] = await Promise.all([imageBlob(a.width, a.height, result.aligned), imageBlob(a.width, a.height, result.overlay), imageBlob(a.width, a.height, result.difference)]);
      const previewUrls = [overlay, difference].map((blob) => URL.createObjectURL(blob)); urls.current.push(...previewUrls); setPreviews(previewUrls); setStats(JSON.stringify(result.stats, null, 2));
      setOutputs([{ blob: aligned, name: `${second!.name.replace(/\.[^.]+$/, "")}-aligned.png`, meta: `Image B translated ${result.stats.appliedTranslationX}px horizontally and ${result.stats.appliedTranslationY}px vertically on the original canvas.` }, { blob: overlay, name: "alignment-overlay.png", meta: "50/50 image overlay; compare doubled edges for residual misalignment." }, { blob: difference, name: "alignment-difference.png", meta: "Red difference visualization of overlapping RGB pixels." }]);
    }
    report(100, "Complete");
  });

  const upload = (which: "first" | "second", value: ImageFile | null) => <div className="space-y-2">
    <UploadZone accept={operation === "alpha" ? { "image/*": [".png", ".jpg", ".jpeg", ".webp", ".bmp"], "application/octet-stream": [".tqrgba"] } : { "image/*": [".png", ".jpg", ".jpeg", ".webp", ".bmp"] }} multiple={false} onFiles={pick(which)} title={value ? "Choose another image" : which === "first" ? "Drop an image here" : "Drop the second image here"} subtitle="Processed locally · maximum 4 megapixels" compact={!!value} />
    {value && <div className="flex items-center gap-3 text-sm"><span className="min-w-0 flex-1 truncate">{value.name}</span><button type="button" className="btn btn-ghost px-3 py-1" onClick={() => { which === "first" ? setFirst(null) : setSecond(null); release(); setOutputs([]); reset(); }}>Remove</button></div>}
  </div>;

  return <div className="space-y-5">
    <div className="card space-y-4 p-5"><SectionLabel>{title}</SectionLabel>
      <p className="text-sm text-[var(--muted)]">{operation === "gradient" ? "Generate and apply a grayscale linear or radial transparency mask without changing image dimensions." : operation === "alpha" ? "Convert explicit straight or premultiplied RGBA pixel representations locally. The TQRGBA1 file preserves exact selected pixel data." : "Align equal-sized images using a bounded translation search. Rotation, scaling, perspective and local deformation are unsupported."} Processing is capped at 4 megapixels and 20 seconds per worker.
      </p>
      {upload("first", first)}
      {aInfo && aInfo.w > 0 && <ImageFacts img={aInfo} />}
      {operation === "align" && upload("second", second)}
      {bInfo && bInfo.w > 0 && <ImageFacts img={bInfo} />}
      {operation === "align" && (!first || !second) && <InputGuidance>Select two images with matching pixel dimensions.</InputGuidance>}
      {issue && <InlineValidationMessage>{issue}</InlineValidationMessage>}
      {operation === "gradient" && <div className="grid gap-3 sm:grid-cols-2">
        <label className="block text-sm">Gradient shape<select aria-label="Gradient shape" className="input mt-1 w-full" value={mode} onChange={(event) => setMode(event.target.value)}><option value="linear">Linear</option><option value="radial">Radial</option></select></label>
        {mode === "linear" ? <label className="block text-sm">Direction angle: {angle}°<input aria-label="Direction angle" className="input mt-1 w-full" type="range" min="0" max="359" value={angle} onChange={(event) => setAngle(Number(event.target.value))} /></label> : <><label className="block text-sm">Center X: {centerX}%<input aria-label="Center X" className="input mt-1 w-full" type="range" min="0" max="100" value={centerX} onChange={(event) => setCenterX(Number(event.target.value))} /></label><label className="block text-sm">Center Y: {centerY}%<input aria-label="Center Y" className="input mt-1 w-full" type="range" min="0" max="100" value={centerY} onChange={(event) => setCenterY(Number(event.target.value))} /></label></>}
        <label className="block text-sm sm:col-span-2">Transition width: {transition}%<input aria-label="Transition width" className="input mt-1 w-full" type="range" min="1" max="100" value={transition} onChange={(event) => setTransition(Number(event.target.value))} /></label>
      </div>}
      {operation === "alpha" && <div className="grid gap-3 sm:grid-cols-2"><label className="block text-sm">Input representation<select aria-label="Input representation" className="input mt-1 w-full" value={fromAlpha} onChange={(event) => setFromAlpha(event.target.value)}><option value="auto">Use file representation (image files are straight)</option><option value="straight">Straight alpha</option><option value="premultiplied">Premultiplied alpha</option></select></label><label className="block text-sm">Output representation<select aria-label="Output representation" className="input mt-1 w-full" value={toAlpha} onChange={(event) => setToAlpha(event.target.value)}><option value="straight">Straight alpha</option><option value="premultiplied">Premultiplied alpha</option></select></label><p className="text-xs text-[var(--muted)] sm:col-span-2">Image files decode to straight-alpha pixels in the browser. TQRGBA1 exports preserve the selected representation in raw bytes; preview PNGs convert to ordinary straight alpha.</p></div>}
      {operation === "align" && <div className="grid gap-3 sm:grid-cols-2"><label className="block text-sm">Maximum automatic shift: {maxShift}px<input aria-label="Maximum automatic shift" className="input mt-1 w-full" type="range" min="0" max="128" value={maxShift} onChange={(event) => setMaxShift(Number(event.target.value))} /></label><label className="flex items-center gap-2 self-end text-sm"><input type="checkbox" checked={manual} onChange={(event) => setManual(event.target.checked)} />Set manual translation</label>{manual && <><label className="block text-sm">Horizontal translation: {shiftX}px<input aria-label="Horizontal translation" className="input mt-1 w-full" type="range" min={-maxShift} max={maxShift} value={shiftX} onChange={(event) => setShiftX(Number(event.target.value))} /></label><label className="block text-sm">Vertical translation: {shiftY}px<input aria-label="Vertical translation" className="input mt-1 w-full" type="range" min={-maxShift} max={maxShift} value={shiftY} onChange={(event) => setShiftY(Number(event.target.value))} /></label></>}</div>}
      <div className="flex flex-wrap gap-2"><button type="button" className="btn btn-primary px-5 py-2.5 text-sm" disabled={!first || busy || !!issue || (operation === "align" && !second)} onClick={process}>Process images</button><button type="button" className="btn btn-ghost px-4 py-2.5 text-sm" onClick={clear}>Reset</button></div>
    </div>
    {progress && <div className="card p-4" aria-live="polite">{progress.msg}</div>}
    {!!previews.length && <div className="card space-y-3 p-4"><SectionLabel>Preview</SectionLabel><div className="grid gap-3 sm:grid-cols-2">{previews.map((src, index) => <figure key={`${src}-${index}`} className="space-y-2"><img src={src} alt={`${title} preview ${index + 1}`} className="max-h-[28rem] max-w-full rounded-lg object-contain"/><figcaption className="text-xs text-[var(--muted)]">{operation === "gradient" ? index === 0 ? "Generated mask" : "Mask applied to image alpha" : operation === "align" ? index === 0 ? "Overlay preview" : "Difference preview" : "Appearance preview"}</figcaption></figure>)}</div>{stats && <pre className="overflow-auto whitespace-pre-wrap text-xs" aria-label="Alignment measurements">{stats}</pre>}</div>}
    {outputs.map((out) => <ResultCard key={out.name} blob={out.blob} filename={out.name} meta={out.meta} onReset={() => { for (const url of urls.current) URL.revokeObjectURL(url); urls.current = []; setPreviews([]); setOutputs([]); reset(); }} />)}
  </div>;
}

const make = (title: string, operation: "gradient" | "alpha" | "align") => function Tool() { return <Image374Panel title={title} operation={operation} />; };
export const ImageGradientMaskGeneratorTool = make("Image Gradient Mask Generator", "gradient");
export const ImageAlphaPremultiplicationConverterTool = make("Image Alpha Premultiplication Converter", "alpha");
export const ImageAlignmentTool = make("Image Alignment Tool", "align");
