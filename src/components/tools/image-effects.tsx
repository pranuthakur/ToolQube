"use client";

import { JpegHint } from "./image-guidance";

import { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { RotateCcw } from "lucide-react";
import { ResultCard } from "@/components/result-card";
import { UploadZone } from "@/components/upload-zone";
import { toast } from "@/lib/toast";
import { IMG_ALL_ACCEPT, baseName } from "@/lib/utils";
import { canvasToBlob, loadImageFile, type ImgFile, type OutFormat } from "./image-utils";
import { SectionLabel } from "./shared";

const FORMATS: OutFormat[] = ["png", "jpeg", "webp"];
const mimeFor = (format: OutFormat) => `image/${format}`;
const fileExtension = (format: OutFormat) => format === "jpeg" ? "jpg" : format;
type Output = { blob: Blob; name: string; meta: string };

function useImageInput() {
  const [image, setImage] = useState<ImgFile | null>(null);
  const active = useRef<ImgFile | null>(null);
  const owned = useRef(new Set<string>());
  const request = useRef(0);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      request.current++;
      for (const url of owned.current) URL.revokeObjectURL(url);
      owned.current.clear();
      active.current = null;
    };
  }, []);

  const release = useCallback((url: string) => {
    if (owned.current.delete(url)) URL.revokeObjectURL(url);
  }, []);

  const pick = useCallback(async (files: File[]): Promise<boolean> => {
    const file = files[0];
    if (!file) return false;
    if (file.size > 100 * 1024 * 1024) { toast("Choose an image smaller than 100 MB."); return false; }
    if (!/^image\/(jpeg|png|webp)$/i.test(file.type) && !/\.(jpe?g|png|webp)$/i.test(file.name)) {
      toast("Choose a JPG, PNG or WebP image."); return false;
    }
    const id = ++request.current;
    const next = await loadImageFile(file);
    if (!next) { toast("This image could not be decoded. Try another JPG, PNG or WebP file."); return false; }
    if (next.w > 32767 || next.h > 32767 || next.w * next.h > 80_000_000) {
      URL.revokeObjectURL(next.url); toast("This image is too large to edit safely in the browser."); return false;
    }
    if (!mounted.current || id !== request.current) { URL.revokeObjectURL(next.url); return false; }
    const previous = active.current;
    owned.current.add(next.url);
    active.current = next;
    setImage(next);
    if (previous) release(previous.url);
    return true;
  }, [release]);

  return { image, pick };
}

function ReplaceImage({ onFiles }: { onFiles: (files: File[]) => void }) {
  return <label className="btn btn-soft cursor-pointer px-3 py-2 text-xs">Replace image<input className="sr-only" type="file" accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp" onChange={(event) => { if (event.currentTarget.files) onFiles(Array.from(event.currentTarget.files)); event.currentTarget.value = ""; }} /></label>;
}

function loadSource(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const source = new Image();
    source.onload = () => resolve(source);
    source.onerror = () => reject(new Error("Could not decode the selected image."));
    source.src = url;
  });
}

function createCanvas(width: number, height: number): HTMLCanvasElement {
  if (width < 1 || height < 1 || width > 32767 || height > 32767 || width * height > 80_000_000) {
    throw new Error("The output dimensions are too large to render safely in this browser.");
  }
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(width); canvas.height = Math.round(height);
  if (!canvas.getContext("2d")) throw new Error("Canvas is not available in this browser.");
  return canvas;
}

async function encode(canvas: HTMLCanvasElement, format: OutFormat, source: ImgFile, suffix: string): Promise<Output> {
  const mime = mimeFor(format);
  const blob = await canvasToBlob(canvas, mime, format === "jpeg" ? 0.94 : undefined);
  return { blob, name: `${baseName(source.name)}_${suffix}.${fileExtension(format)}`, meta: `${canvas.width} × ${canvas.height} px · ${format.toUpperCase()}` };
}

function useBlobUrl(blob: Blob | null) {
  const [url, setUrl] = useState("");
  useEffect(() => {
    if (!blob) { setUrl(""); return; }
    const ownedUrl = URL.createObjectURL(blob);
    setUrl(ownedUrl);
    return () => { URL.revokeObjectURL(ownedUrl); };
  }, [blob]);
  return url;
}

function FormatSelect({ value, onChange, label = "Output format" }: { value: OutFormat; onChange: (value: OutFormat) => void; label?: string }) {
  return <div className="grid min-w-0 gap-1"><label className="label-mono">{label}<select aria-label={label} className="input mt-1 block w-full" value={value} onChange={(event) => onChange(event.target.value as OutFormat)}>{FORMATS.map((format) => <option key={format} value={format}>{format === "jpeg" ? "JPG" : format.toUpperCase()}</option>)}</select></label>{value === "jpeg" && <JpegHint />}</div>;
}

type Point = { x: number; y: number };
type Quad = [Point, Point, Point, Point];
const initialQuad = (): Quad => [{ x: 0.08, y: 0.08 }, { x: 0.92, y: 0.08 }, { x: 0.92, y: 0.92 }, { x: 0.08, y: 0.92 }];

function solveLinear(matrix: number[][], rhs: number[]): number[] {
  const n = rhs.length;
  const a = matrix.map((row, i) => [...row, rhs[i]]);
  for (let column = 0; column < n; column++) {
    let pivot = column;
    for (let row = column + 1; row < n; row++) if (Math.abs(a[row][column]) > Math.abs(a[pivot][column])) pivot = row;
    if (Math.abs(a[pivot][column]) < 1e-10) throw new Error("Those corners do not form a usable perspective shape.");
    [a[pivot], a[column]] = [a[column], a[pivot]];
    const divisor = a[column][column];
    for (let c = column; c <= n; c++) a[column][c] /= divisor;
    for (let row = 0; row < n; row++) if (row !== column) {
      const factor = a[row][column];
      for (let c = column; c <= n; c++) a[row][c] -= factor * a[column][c];
    }
  }
  return a.map((row) => row[n]);
}

function homography(from: Point[], to: Point[]): number[] {
  const matrix: number[][] = [], rhs: number[] = [];
  from.forEach((point, index) => {
    const { x, y } = point, target = to[index];
    matrix.push([x, y, 1, 0, 0, 0, -x * target.x, -y * target.x]); rhs.push(target.x);
    matrix.push([0, 0, 0, x, y, 1, -x * target.y, -y * target.y]); rhs.push(target.y);
  });
  return [...solveLinear(matrix, rhs), 1];
}

function project(matrix: number[], point: Point): Point {
  const denominator = matrix[6] * point.x + matrix[7] * point.y + 1;
  if (Math.abs(denominator) < 1e-9) throw new Error("The perspective shape crosses an invalid projection.");
  return { x: (matrix[0] * point.x + matrix[1] * point.y + matrix[2]) / denominator, y: (matrix[3] * point.x + matrix[4] * point.y + matrix[5]) / denominator };
}

function affine(source: Point[], target: Point[]): [number, number, number, number, number, number] {
  const [p0, p1, p2] = source, [q0, q1, q2] = target;
  const dx1 = p1.x - p0.x, dy1 = p1.y - p0.y, dx2 = p2.x - p0.x, dy2 = p2.y - p0.y;
  const determinant = dx1 * dy2 - dx2 * dy1;
  if (Math.abs(determinant) < 1e-8) throw new Error("A corner adjustment made a collapsed triangle.");
  const du1 = q1.x - q0.x, dv1 = q1.y - q0.y, du2 = q2.x - q0.x, dv2 = q2.y - q0.y;
  const a = (du1 * dy2 - du2 * dy1) / determinant, c = (dx1 * du2 - dx2 * du1) / determinant;
  const b = (dv1 * dy2 - dv2 * dy1) / determinant, d = (dx1 * dv2 - dx2 * dv1) / determinant;
  return [a, b, c, d, q0.x - a * p0.x - c * p0.y, q0.y - b * p0.x - d * p0.y];
}

function isValidQuad(points: Quad): boolean {
  const signs = points.map((point, index) => {
    const next = points[(index + 1) % 4], after = points[(index + 2) % 4];
    return (next.x - point.x) * (after.y - next.y) - (next.y - point.y) * (after.x - next.x);
  });
  const area = Math.abs(points.reduce((sum, point, index) => { const next = points[(index + 1) % 4]; return sum + point.x * next.y - next.x * point.y; }, 0)) / 2;
  return area > 0.025 && (signs.every((value) => value > 0.0001) || signs.every((value) => value < -0.0001));
}

function warpPerspective(source: HTMLImageElement, sourceSize: ImgFile, points: Quad, format: OutFormat): HTMLCanvasElement {
  if (!isValidQuad(points)) throw new Error("Adjust the four corners so they form a convex area with a little space inside the image.");
  const src = points.map((point) => ({ x: point.x * sourceSize.w, y: point.y * sourceSize.h }));
  const distance = (a: Point, b: Point) => Math.hypot(b.x - a.x, b.y - a.y);
  const width = Math.ceil(Math.max(distance(src[0], src[1]), distance(src[3], src[2])) - 1e-6);
  const height = Math.ceil(Math.max(distance(src[0], src[3]), distance(src[1], src[2])) - 1e-6);
  const canvas = createCanvas(width, height), ctx = canvas.getContext("2d")!;
  if (format === "jpeg") { ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, width, height); }
  const destination: Point[] = [{ x: 0, y: 0 }, { x: width, y: 0 }, { x: width, y: height }, { x: 0, y: height }];
  const inverse = homography(destination, src);
  const columns = 18, rows = 18;
  const at = (column: number, row: number) => ({ x: width * column / columns, y: height * row / rows });
  const drawTriangle = (dest: Point[]) => {
    const sourcePoints = dest.map((point) => project(inverse, point));
    const transform = affine(sourcePoints, dest);
    const center = { x: (dest[0].x + dest[1].x + dest[2].x) / 3, y: (dest[0].y + dest[1].y + dest[2].y) / 3 };
    const clipPoints = dest.map((point) => {
      const dx = point.x - center.x, dy = point.y - center.y, length = Math.hypot(dx, dy) || 1;
      return { x: point.x + dx / length * 2, y: point.y + dy / length * 2 };
    });
    ctx.save(); ctx.beginPath(); ctx.moveTo(clipPoints[0].x, clipPoints[0].y); ctx.lineTo(clipPoints[1].x, clipPoints[1].y); ctx.lineTo(clipPoints[2].x, clipPoints[2].y); ctx.closePath(); ctx.clip();
    ctx.setTransform(...transform); ctx.drawImage(source, 0, 0); ctx.restore();
  };
  for (let row = 0; row < rows; row++) for (let column = 0; column < columns; column++) {
    const p00 = at(column, row), p10 = at(column + 1, row), p11 = at(column + 1, row + 1), p01 = at(column, row + 1);
    drawTriangle([p00, p10, p11]); drawTriangle([p00, p11, p01]);
  }
  return canvas;
}

export function ImagePerspectiveTransformTool() {
  const { image, pick } = useImageInput();
  const [points, setPoints] = useState<Quad>(initialQuad);
  const [format, setFormat] = useState<OutFormat>("png");
  const [result, setResult] = useState<Output | null>(null);
  const resultUrl = useBlobUrl(result?.blob ?? null);
  const [busy, setBusy] = useState(false);
  const drag = useRef<number | null>(null);
  const choose = async (files: File[]) => { if (await pick(files)) { setPoints(initialQuad()); setResult(null); } };
  const setPoint = (index: number, axis: keyof Point, value: number) => setPoints((old) => old.map((point, i) => i === index ? { ...point, [axis]: Math.max(0.01, Math.min(0.99, value)) } as Point : point) as Quad);
  const moveCorner = (event: ReactPointerEvent<SVGSVGElement>) => {
    if (drag.current === null || !image) return;
    const rect = event.currentTarget.getBoundingClientRect();
    setPoint(drag.current, "x", (event.clientX - rect.left) / rect.width);
    setPoint(drag.current, "y", (event.clientY - rect.top) / rect.height);
  };
  const exportImage = async () => {
    if (!image) return;
    setBusy(true);
    try { const source = await loadSource(image.url); const canvas = warpPerspective(source, image, points, format); setResult(await encode(canvas, format, image, "perspective")); }
    catch (error) { toast(error instanceof Error ? error.message : "Could not correct the perspective."); }
    finally { setBusy(false); }
  };
  if (!image) return <UploadZone accept={IMG_ALL_ACCEPT} multiple={false} onFiles={choose} title="Choose an image to correct" subtitle="Drag the four corners around the area to flatten" />;
  const valid = isValidQuad(points);
  return <div className="space-y-5"><div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_300px]"><div className="card space-y-3 p-4"><SectionLabel>Perspective area · drag the corner handles</SectionLabel><div className="relative mx-auto w-fit max-w-full touch-none"><img src={image.url} alt="Image before perspective correction" className="block max-h-[55vh] max-w-full object-contain" /><svg aria-label="Perspective corner controls" className="absolute inset-0 h-full w-full overflow-visible" viewBox={`0 0 ${image.w} ${image.h}`} preserveAspectRatio="none" onPointerMove={moveCorner} onPointerUp={() => { drag.current = null; }} onPointerCancel={() => { drag.current = null; }}><polygon points={points.map((point) => `${point.x * image.w},${point.y * image.h}`).join(" ")} fill="rgba(184,84,50,.12)" stroke="#b85432" strokeWidth={Math.max(2, image.w / 250)} />{points.map((point, index) => <circle key={index} cx={point.x * image.w} cy={point.y * image.h} r={Math.max(8, image.w / 45)} fill="#fff9f0" stroke="#b85432" strokeWidth={Math.max(2, image.w / 250)} role="slider" aria-label={`Corner ${index + 1}`} tabIndex={0} onPointerDown={(event) => { drag.current = index; event.currentTarget.setPointerCapture(event.pointerId); }} />)}</svg></div><p className="text-xs text-[var(--muted)]">The selected quadrilateral is projectively warped to a rectangle. Pixels outside it are excluded.</p></div>
    <div className="card space-y-4 p-4"><div className="flex items-center justify-between"><SectionLabel>Corner positions</SectionLabel><button className="btn btn-ghost px-2 py-1 text-xs" onClick={() => { setPoints(initialQuad()); setResult(null); }}><RotateCcw size={13} /> Reset</button></div>{points.map((point, index) => <fieldset className="grid grid-cols-2 gap-2" key={index}><legend className="label-mono mb-1">Corner {index + 1}</legend>{(["x", "y"] as const).map((axis) => <label className="label-mono" key={axis}>{axis.toUpperCase()} (%)<input className="input mt-1 w-full" aria-label={`Corner ${index + 1} ${axis.toUpperCase()}`} type="number" min="1" max="99" value={Math.round(point[axis] * 100)} onChange={(event) => setPoint(index, axis, (+event.target.value || 1) / 100)} /></label>)}</fieldset>)}<div className="flex flex-wrap gap-2"><button className="btn btn-soft px-3 py-2 text-xs" onClick={() => { setPoints([{ x: .12, y: .08 }, { x: .88, y: .12 }, { x: .95, y: .9 }, { x: .05, y: .84 }]); setResult(null); }}>Subtle keystone</button><button className="btn btn-soft px-3 py-2 text-xs" onClick={() => { setPoints([{ x: .2, y: .1 }, { x: .8, y: .1 }, { x: .95, y: .9 }, { x: .05, y: .9 }]); setResult(null); }}>Strong keystone</button></div><FormatSelect value={format} onChange={(value) => { setFormat(value); setResult(null); }} /><button className="btn btn-primary w-full px-4 py-2.5" disabled={!valid || busy} onClick={() => void exportImage()}>{busy ? "Correcting…" : "Correct perspective"}</button>{!valid && <p role="status" className="text-xs text-[var(--primary)]">Corners must make a non-crossing convex shape.</p>}</div></div>
    <div className="card grid gap-4 p-4 md:grid-cols-2"><div><SectionLabel>Before</SectionLabel><img className="mx-auto max-h-72 max-w-full object-contain" src={image.url} alt="Before perspective correction" /></div><div><SectionLabel>After</SectionLabel>{resultUrl ? <img className="mx-auto max-h-72 max-w-full object-contain" src={resultUrl} alt="Perspective corrected preview" /> : <p className="grid min-h-40 place-items-center rounded-xl border border-dashed border-[var(--line)] text-sm text-[var(--muted)]">Apply the correction to preview the result.</p>}</div></div>
    <ReplaceImage onFiles={(files) => void choose(files)} />{result && <ResultCard blob={result.blob} filename={result.name} meta={result.meta} />}</div>;
}

function useCanvasPreview(image: ImgFile | null, draw: (source: HTMLImageElement, canvas: HTMLCanvasElement) => void, deps: unknown[]) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const sequence = useRef(0);
  useEffect(() => {
    const id = ++sequence.current; let live = true;
    if (!image || !canvasRef.current) return () => { live = false; };
    void loadSource(image.url).then((source) => {
      if (!live || sequence.current !== id || !canvasRef.current) return;
      try { draw(source, canvasRef.current); } catch (error) { toast(error instanceof Error ? error.message : "Could not render this preview."); }
    }).catch((error) => { if (live) toast(error instanceof Error ? error.message : "Could not preview this image."); });
    return () => { live = false; };
    // Callers provide their changing render options in deps.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [image, ...deps]);
  return canvasRef;
}

export function ImageBackgroundColorTool() {
  const { image, pick } = useImageInput();
  const [color, setColor] = useState("#ffffff"), [second, setSecond] = useState("#f1d8bf"), [gradient, setGradient] = useState(false);
  const [format, setFormat] = useState<OutFormat>("png"), [result, setResult] = useState<Output | null>(null);
  const draw = useCallback((source: HTMLImageElement, canvas: HTMLCanvasElement) => {
    canvas.width = source.naturalWidth; canvas.height = source.naturalHeight;
    const ctx = canvas.getContext("2d")!;
    if (gradient) { const fill = ctx.createLinearGradient(0, 0, canvas.width, canvas.height); fill.addColorStop(0, color); fill.addColorStop(1, second); ctx.fillStyle = fill; }
    else ctx.fillStyle = color;
    ctx.fillRect(0, 0, canvas.width, canvas.height); ctx.drawImage(source, 0, 0);
  }, [color, second, gradient]);
  const preview = useCanvasPreview(image, draw, [color, second, gradient]);
  const choose = async (files: File[]) => { if (await pick(files)) setResult(null); };
  const exportImage = async () => { if (!image) return; try { const source = await loadSource(image.url), canvas = createCanvas(source.naturalWidth, source.naturalHeight); draw(source, canvas); setResult(await encode(canvas, format, image, "background")); } catch (error) { toast(error instanceof Error ? error.message : "Could not apply the background color."); } };
  if (!image) return <UploadZone accept={IMG_ALL_ACCEPT} multiple={false} onFiles={choose} title="Choose an image with transparency" subtitle="Transparent pixels will be replaced with a color or gradient" />;
  return <div className="space-y-5"><p className="rounded-xl border border-[var(--line)] bg-[var(--surface)] p-4 text-sm text-[var(--muted)]">This replaces transparent pixels. It does not automatically remove backgrounds from ordinary photographs.</p><div className="grid gap-4 lg:grid-cols-2"><div className="card p-4"><SectionLabel>Before</SectionLabel><div className="grid min-h-48 place-items-center rounded-lg bg-[linear-gradient(45deg,#eee_25%,transparent_25%),linear-gradient(-45deg,#eee_25%,transparent_25%),linear-gradient(45deg,transparent_75%,#eee_75%),linear-gradient(-45deg,transparent_75%,#eee_75%)] bg-[length:20px_20px] bg-[position:0_0,0_10px,10px_-10px,-10px_0] p-2"><img src={image.url} alt="Original image with transparency" className="max-h-[55vh] max-w-full object-contain" /></div></div><div className="card p-4"><SectionLabel>After</SectionLabel><canvas ref={preview} aria-label="Background replacement preview" className="mx-auto max-h-[55vh] max-w-full object-contain" style={{ width: "100%", height: "auto" }} /></div></div><div className="card grid gap-4 p-4 sm:grid-cols-2"><label className="label-mono">Background color<input aria-label="Background color" type="color" className="mt-1 block h-11 w-full" value={color} onChange={(event) => { setColor(event.target.value); setResult(null); }} /></label><label className="label-mono">Second gradient color<input aria-label="Second gradient color" type="color" className="mt-1 block h-11 w-full" value={second} onChange={(event) => { setSecond(event.target.value); setResult(null); }} /></label><label className="flex items-center gap-2 text-sm"><input type="checkbox" aria-label="Use gradient background" checked={gradient} onChange={(event) => { setGradient(event.target.checked); setResult(null); }} />Use gradient background</label><div className="flex flex-wrap gap-2">{["#ffffff", "#f5ebdd", "#000000", "#b85432", "#74866a"].map((value) => <button key={value} aria-label={`Use ${value}`} className="h-9 w-9 rounded-full border border-[var(--line)]" style={{ background: value }} onClick={() => { setColor(value); setResult(null); }} />)}</div><div className="sm:col-span-2"><FormatSelect value={format} onChange={(value) => { setFormat(value); setResult(null); }} /><button className="btn btn-primary mt-4 px-5 py-2.5" onClick={() => void exportImage()}>Export background image</button></div></div><ReplaceImage onFiles={(files) => void choose(files)} />{result && <ResultCard blob={result.blob} filename={result.name} meta={result.meta} />}</div>;
}

export function ImageShadowGeneratorTool() {
  const { image, pick } = useImageInput();
  const [shadow, setShadow] = useState("#302b27"), [background, setBackground] = useState("#ffffff");
  const [opacity, setOpacity] = useState(35), [blur, setBlur] = useState(18), [spread, setSpread] = useState(4), [offsetX, setOffsetX] = useState(10), [offsetY, setOffsetY] = useState(12);
  const [transparent, setTransparent] = useState(true), [format, setFormat] = useState<OutFormat>("png"), [result, setResult] = useState<Output | null>(null);
  const draw = useCallback((source: HTMLImageElement, canvas: HTMLCanvasElement) => {
    const pad = Math.ceil(blur * 2 + spread + Math.max(Math.abs(offsetX), Math.abs(offsetY)) + 8);
    canvas.width = source.naturalWidth + pad * 2; canvas.height = source.naturalHeight + pad * 2;
    const ctx = canvas.getContext("2d")!;
    if (!transparent || format === "jpeg") { ctx.fillStyle = background; ctx.fillRect(0, 0, canvas.width, canvas.height); }
    ctx.save(); ctx.globalAlpha = opacity / 100; ctx.shadowColor = shadow; ctx.shadowBlur = blur; ctx.shadowOffsetX = offsetX; ctx.shadowOffsetY = offsetY;
    ctx.drawImage(source, pad - spread, pad - spread, source.naturalWidth + spread * 2, source.naturalHeight + spread * 2); ctx.restore();
    ctx.drawImage(source, pad, pad);
  }, [blur, spread, offsetX, offsetY, opacity, shadow, transparent, background, format]);
  const preview = useCanvasPreview(image, draw, [blur, spread, offsetX, offsetY, opacity, shadow, transparent, background, format]);
  const choose = async (files: File[]) => { if (await pick(files)) setResult(null); };
  const exportImage = async () => { if (!image) return; try { const source = await loadSource(image.url), canvas = createCanvas(source.naturalWidth + Math.ceil(blur * 2 + spread + Math.max(Math.abs(offsetX), Math.abs(offsetY)) + 8) * 2, source.naturalHeight + Math.ceil(blur * 2 + spread + Math.max(Math.abs(offsetX), Math.abs(offsetY)) + 8) * 2); draw(source, canvas); setResult(await encode(canvas, format, image, "shadow")); } catch (error) { toast(error instanceof Error ? error.message : "Could not generate the shadow."); } };
  if (!image) return <UploadZone accept={IMG_ALL_ACCEPT} multiple={false} onFiles={choose} title="Choose an image for a drop shadow" subtitle="Transparent images work best for clean object shadows" />;
  const slider = (label: string, value: number, min: number, max: number, set: (value: number) => void) => <label className="label-mono block">{label}: {value}<input aria-label={label} className="mt-1 block w-full" type="range" min={min} max={max} value={value} onChange={(event) => { set(+event.target.value); setResult(null); }} /></label>;
  return <div className="space-y-5"><div className="grid gap-4 lg:grid-cols-2"><div className="card p-4"><SectionLabel>Before</SectionLabel><img src={image.url} alt="Original image" className="mx-auto max-h-[55vh] max-w-full object-contain" /></div><div className="card grid min-h-48 place-items-center overflow-auto p-4"><div className="w-full"><SectionLabel>Shadow preview</SectionLabel><canvas ref={preview} aria-label="Drop shadow preview" className="mx-auto max-h-[55vh] max-w-full object-contain" style={{ width: "100%", height: "auto" }} /></div></div></div><div className="card grid gap-4 sm:grid-cols-2 lg:grid-cols-3 p-4"><label className="label-mono">Shadow color<input aria-label="Shadow color" type="color" className="mt-1 block h-10 w-full" value={shadow} onChange={(event) => { setShadow(event.target.value); setResult(null); }} /></label><label className="label-mono">Canvas background<input aria-label="Canvas background" type="color" className="mt-1 block h-10 w-full" value={background} onChange={(event) => { setBackground(event.target.value); setResult(null); }} /></label>{slider("Opacity", opacity, 0, 100, setOpacity)}{slider("Blur", blur, 0, 60, setBlur)}{slider("Spread", spread, 0, 40, setSpread)}{slider("Horizontal offset", offsetX, -80, 80, setOffsetX)}{slider("Vertical offset", offsetY, -80, 80, setOffsetY)}<label className="flex items-center gap-2 text-sm"><input aria-label="Transparent canvas" type="checkbox" checked={transparent} onChange={(event) => { setTransparent(event.target.checked); setResult(null); }} />Transparent canvas</label><div className="sm:col-span-2 lg:col-span-3"><FormatSelect value={format} onChange={(value) => { setFormat(value); setResult(null); }} /><button className="btn btn-primary mt-4 px-5 py-2.5" onClick={() => void exportImage()}>Export shadow image</button></div></div><ReplaceImage onFiles={(files) => void choose(files)} />{result && <ResultCard blob={result.blob} filename={result.name} meta={result.meta} />}</div>;
}

const DUOTONE_PRESETS = [
  { name: "Terracotta", shadow: "#302b27", highlight: "#d99a58" },
  { name: "Ocean", shadow: "#102a43", highlight: "#74d3e7" },
  { name: "Violet", shadow: "#25103d", highlight: "#f3a6d7" },
  { name: "Forest", shadow: "#142b20", highlight: "#c8df8a" },
];

export function ImageDuotoneTool() {
  const { image, pick } = useImageInput();
  const [shadow, setShadow] = useState(DUOTONE_PRESETS[0].shadow), [highlight, setHighlight] = useState(DUOTONE_PRESETS[0].highlight);
  const [intensity, setIntensity] = useState(100), [contrast, setContrast] = useState(100), [format, setFormat] = useState<OutFormat>("png"), [result, setResult] = useState<Output | null>(null);
  const render = useCallback((source: HTMLImageElement, canvas: HTMLCanvasElement) => {
    canvas.width = source.naturalWidth; canvas.height = source.naturalHeight;
    const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
    if (format === "jpeg") { ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, canvas.width, canvas.height); }
    ctx.drawImage(source, 0, 0);
    const frame = ctx.getImageData(0, 0, canvas.width, canvas.height), data = frame.data;
    const parse = (hex: string) => [1, 3, 5].map((offset) => Number.parseInt(hex.slice(offset, offset + 2), 16));
    const low = parse(shadow), high = parse(highlight), mix = intensity / 100, contrastFactor = contrast / 100;
    for (let index = 0; index < data.length; index += 4) {
      if (data[index + 3] === 0) continue;
      const luminance = (0.2126 * data[index] + 0.7152 * data[index + 1] + 0.0722 * data[index + 2]) / 255;
      const t = Math.max(0, Math.min(1, (luminance - 0.5) * contrastFactor + 0.5));
      for (let channel = 0; channel < 3; channel++) { const mapped = low[channel] * (1 - t) + high[channel] * t; data[index + channel] = Math.round(data[index + channel] * (1 - mix) + mapped * mix); }
    }
    ctx.putImageData(frame, 0, 0);
  }, [shadow, highlight, intensity, contrast, format]);
  const preview = useCanvasPreview(image, render, [shadow, highlight, intensity, contrast, format]);
  const choose = async (files: File[]) => { if (await pick(files)) setResult(null); };
  const exportImage = async () => { if (!image) return; try { const source = await loadSource(image.url), canvas = createCanvas(source.naturalWidth, source.naturalHeight); render(source, canvas); setResult(await encode(canvas, format, image, "duotone")); } catch (error) { toast(error instanceof Error ? error.message : "Could not apply the duotone effect."); } };
  if (!image) return <UploadZone accept={IMG_ALL_ACCEPT} multiple={false} onFiles={choose} title="Choose an image for duotone" subtitle="Map dark and light tones to two custom colors" />;
  return <div className="space-y-5"><div className="grid gap-4 lg:grid-cols-2"><div className="card p-4"><SectionLabel>Before</SectionLabel><img src={image.url} alt="Original image" className="mx-auto max-h-[55vh] max-w-full object-contain" /></div><div className="card p-4"><SectionLabel>Duotone preview</SectionLabel><canvas ref={preview} aria-label="Duotone image preview" className="mx-auto max-h-[55vh] max-w-full object-contain" style={{ width: "100%", height: "auto" }} /></div></div><div className="card space-y-4 p-4"><div><SectionLabel>Presets</SectionLabel><div className="flex flex-wrap gap-2">{DUOTONE_PRESETS.map((preset) => <button className="btn btn-soft px-3 py-2 text-xs" key={preset.name} onClick={() => { setShadow(preset.shadow); setHighlight(preset.highlight); setResult(null); }}>{preset.name}</button>)}</div></div><div className="grid gap-3 sm:grid-cols-2"><label className="label-mono">Shadow color<input aria-label="Shadow tone color" className="mt-1 block h-10 w-full" type="color" value={shadow} onChange={(event) => { setShadow(event.target.value); setResult(null); }} /></label><label className="label-mono">Highlight color<input aria-label="Highlight tone color" className="mt-1 block h-10 w-full" type="color" value={highlight} onChange={(event) => { setHighlight(event.target.value); setResult(null); }} /></label></div><label className="label-mono block">Intensity: {intensity}%<input aria-label="Duotone intensity" className="mt-1 block w-full" type="range" min="0" max="100" value={intensity} onChange={(event) => { setIntensity(+event.target.value); setResult(null); }} /></label><label className="label-mono block">Contrast: {contrast}%<input aria-label="Duotone contrast" className="mt-1 block w-full" type="range" min="50" max="200" value={contrast} onChange={(event) => { setContrast(+event.target.value); setResult(null); }} /></label><div className="flex flex-wrap items-end gap-3"><FormatSelect value={format} onChange={(value) => { setFormat(value); setResult(null); }} /><button className="btn btn-ghost px-4 py-2.5" onClick={() => { setIntensity(0); setContrast(100); setResult(null); }}>Reset to original image</button><button className="btn btn-primary px-5 py-2.5" onClick={() => void exportImage()}>Export duotone</button></div></div><ReplaceImage onFiles={(files) => void choose(files)} />{result && <ResultCard blob={result.blob} filename={result.name} meta={result.meta} />}</div>;
}
