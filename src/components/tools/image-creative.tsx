"use client";

import { ImageFacts, JpegHint } from "./image-guidance";

import { InputGuidance } from "./media-guidance";

import { useCallback, useEffect, useRef, useState, type PointerEvent } from "react";
import { Eraser, Redo2, Undo2 } from "lucide-react";
import { ResultCard } from "@/components/result-card";
import { UploadZone } from "@/components/upload-zone";
import { toast } from "@/lib/toast";
import { baseName, IMG_ALL_ACCEPT } from "@/lib/utils";
import { canvasToBlob, loadImageFile, outMimeFor, type ImgFile, type OutFormat } from "./image-utils";
import { SectionLabel } from "./shared";

const formats: OutFormat[] = ["png", "jpeg", "webp"];
const extension = (mime: string) => mime === "image/jpeg" ? "jpg" : mime.split("/")[1] ?? "png";

function useImageInput() {
  const [image, setImage] = useState<ImgFile | null>(null);
  const current = useRef<ImgFile | null>(null);
  const owned = useRef(new Set<string>());
  // A file picker can dispatch immediately after hydration, before passive effects run.
  const mounted = useRef(true);
  const request = useRef(0);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      request.current++;
      for (const url of owned.current) URL.revokeObjectURL(url);
      owned.current.clear();
      current.current = null;
    };
  }, []);

  const release = useCallback((url: string) => {
    if (owned.current.delete(url)) URL.revokeObjectURL(url);
  }, []);

  const pick = useCallback(async (files: File[]): Promise<ImgFile | null> => {
    const file = files[0];
    if (!file) return null;
    if (!/^image\/(jpeg|png|webp)$/i.test(file.type) && !/\.(jpe?g|png|webp)$/i.test(file.name)) {
      toast("Choose a JPG, PNG or WebP image.");
      return null;
    }
    const id = ++request.current;
    const next = await loadImageFile(file);
    if (!next) { toast("This image could not be decoded. Try another JPG, PNG or WebP file."); return null; }
    if (next.w > 32767 || next.h > 32767 || next.w * next.h > 100_000_000) {
      URL.revokeObjectURL(next.url);
      toast("This image is too large to edit safely in the browser.");
      return null;
    }
    if (!mounted.current || id !== request.current) { URL.revokeObjectURL(next.url); return null; }
    const previous = current.current;
    owned.current.add(next.url);
    current.current = next;
    setImage(next);
    if (previous) release(previous.url);
    return next;
  }, [release]);

  return { image, pick };
}

function ReplaceImage({ onFiles }: { onFiles: (files: File[]) => void }) {
  return <label className="btn btn-soft cursor-pointer px-3 py-2 text-xs">Replace image
    <input className="sr-only" type="file" accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp" onChange={(e) => { if (e.currentTarget.files) onFiles(Array.from(e.currentTarget.files)); e.currentTarget.value = ""; }} />
  </label>;
}

function sourceImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error("Could not render this image."));
    image.src = src;
  });
}

function assertCanvasSize(width: number, height: number) {
  if (width < 1 || height < 1 || width > 32767 || height > 32767 || width * height > 100_000_000) {
    throw new Error("The output dimensions are too large for this browser to render safely.");
  }
}

function makeCanvas(width: number, height: number): HTMLCanvasElement {
  assertCanvasSize(width, height);
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  if (!canvas.getContext("2d")) throw new Error("Canvas is not available in this browser.");
  return canvas;
}

type MarkKind = "freehand" | "line" | "arrow" | "rectangle" | "ellipse" | "text";
type Mark = { kind: MarkKind; points: { x: number; y: number }[]; color: string; width: number; text?: string; size?: number };
type AnnotatorTool = MarkKind | "select";

function paintMark(ctx: CanvasRenderingContext2D, mark: Mark) {
  const first = mark.points[0];
  const last = mark.points[mark.points.length - 1];
  if (!first || !last) return;
  ctx.lineWidth = mark.width;
  ctx.strokeStyle = mark.color;
  ctx.fillStyle = mark.color;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  if (mark.kind === "text") {
    ctx.font = `bold ${mark.size ?? 28}px Arial`;
    ctx.textBaseline = "top";
    ctx.fillText(mark.text ?? "", first.x, first.y);
  } else if (mark.kind === "rectangle") {
    ctx.strokeRect(first.x, first.y, last.x - first.x, last.y - first.y);
  } else if (mark.kind === "ellipse") {
    ctx.beginPath();
    ctx.ellipse((first.x + last.x) / 2, (first.y + last.y) / 2, Math.abs(last.x - first.x) / 2, Math.abs(last.y - first.y) / 2, 0, 0, Math.PI * 2);
    ctx.stroke();
  } else {
    ctx.beginPath();
    ctx.moveTo(first.x, first.y);
    for (const point of mark.points.slice(1)) ctx.lineTo(point.x, point.y);
    ctx.stroke();
    if (mark.kind === "arrow") {
      const angle = Math.atan2(last.y - first.y, last.x - first.x);
      const size = Math.max(10, mark.width * 3);
      ctx.beginPath();
      ctx.moveTo(last.x, last.y);
      ctx.lineTo(last.x - size * Math.cos(angle - 0.5), last.y - size * Math.sin(angle - 0.5));
      ctx.lineTo(last.x - size * Math.cos(angle + 0.5), last.y - size * Math.sin(angle + 0.5));
      ctx.closePath();
      ctx.fill();
    }
  }
}

export function ImageAnnotatorTool() {
  const { image, pick } = useImageInput();
  const [tool, setTool] = useState<AnnotatorTool>("freehand");
  const [color, setColor] = useState("#b85432");
  const [width, setWidth] = useState(5);
  const [text, setText] = useState("");
  const [textSize, setTextSize] = useState(32);
  const [marks, setMarks] = useState<Mark[]>([]);
  const [redo, setRedo] = useState<Mark[]>([]);
  const active = useRef<Mark | null>(null);
  const moving = useRef<{ index: number; origin: { x: number; y: number }; mark: Mark } | null>(null);
  const [selected, setSelected] = useState<number | null>(null);
  const sourceRef = useRef<HTMLImageElement | null>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [result, setResult] = useState<{ blob: Blob; name: string; meta: string } | null>(null);
  const [format, setFormat] = useState<OutFormat>("png");
  const choose = async (files: File[]) => {
    if (await pick(files)) { setMarks([]); setRedo([]); setSelected(null); setResult(null); }
  };

  useEffect(() => {
    let live = true;
    if (!image || !canvas.current) return;
    void sourceImage(image.url).then((source) => {
      if (!live || !canvas.current) return;
      sourceRef.current = source;
      const target = canvas.current;
      target.width = image.w; target.height = image.h;
      const ctx = target.getContext("2d")!;
      ctx.clearRect(0, 0, image.w, image.h);
      ctx.drawImage(source, 0, 0);
      [...marks, ...(active.current ? [active.current] : [])].forEach((mark) => paintMark(ctx, mark));
    }).catch(() => { if (live) toast("Could not preview this image."); });
    return () => { live = false; };
  }, [image, marks]);

  const point = (event: PointerEvent<HTMLCanvasElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    return { x: (event.clientX - box.left) * image!.w / box.width, y: (event.clientY - box.top) * image!.h / box.height };
  };
  const pointerDown = (event: PointerEvent<HTMLCanvasElement>) => {
    if (!image) return;
    const p = point(event);
    if (tool === "select") {
      let index = -1;
      for (let i = marks.length - 1; i >= 0; i--) {
        const mark = marks[i];
        const xs = mark.points.map((point) => point.x), ys = mark.points.map((point) => point.y);
        const pad = Math.max(14, mark.width * 2);
        if (p.x >= Math.min(...xs) - pad && p.x <= Math.max(...xs) + pad && p.y >= Math.min(...ys) - pad && p.y <= Math.max(...ys) + pad) { index = i; break; }
      }
      setSelected(index >= 0 ? index : null);
      if (index >= 0) { moving.current = { index, origin: p, mark: marks[index] }; event.currentTarget.setPointerCapture(event.pointerId); }
      return;
    }
    if (tool === "text") {
      if (!text.trim()) { toast("Enter annotation text first."); return; }
      setMarks((items) => [...items, { kind: "text", points: [p], color, width, text: text.trim(), size: textSize }]);
      setRedo([]);
      return;
    }
    active.current = { kind: tool, points: [p, p], color, width };
    event.currentTarget.setPointerCapture(event.pointerId);
    const ctx = event.currentTarget.getContext("2d");
    if (ctx && sourceRef.current) { ctx.drawImage(sourceRef.current, 0, 0); marks.forEach((mark) => paintMark(ctx, mark)); }
  };
  const pointerMove = (event: PointerEvent<HTMLCanvasElement>) => {
    if (moving.current) {
      const { index, origin, mark } = moving.current, p = point(event), dx = p.x - origin.x, dy = p.y - origin.y;
      const moved = { ...mark, points: mark.points.map((point) => ({ x: point.x + dx, y: point.y + dy })) };
      setMarks((items) => items.map((item, i) => i === index ? moved : item));
      moving.current = { index, origin: p, mark: moved };
      return;
    }
    const mark = active.current;
    if (!mark) return;
    const p = point(event);
    if (mark.kind === "freehand") mark.points.push(p);
    else mark.points[1] = p;
    const ctx = event.currentTarget.getContext("2d");
    if (ctx && sourceRef.current && image) {
      ctx.clearRect(0, 0, image.w, image.h); ctx.drawImage(sourceRef.current, 0, 0);
      marks.forEach((saved) => paintMark(ctx, saved));
      paintMark(ctx, mark);
    }
  };
  const pointerUp = () => {
    if (moving.current) { moving.current = null; return; }
    const completed = active.current;
    if (!completed) return;
    active.current = null;
    setMarks((items) => [...items, completed]);
    setRedo([]);
  };
  const exportImage = async () => {
    if (!image || !canvas.current) return;
    try {
      const mime = outMimeFor(format, image.type);
      const output = makeCanvas(image.w, image.h);
      const ctx = output.getContext("2d")!;
      if (mime === "image/jpeg") { ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, image.w, image.h); }
      ctx.drawImage(await sourceImage(image.url), 0, 0);
      marks.forEach((mark) => paintMark(ctx, mark));
      const blob = await canvasToBlob(output, mime, 0.94);
      setResult({ blob, name: `${baseName(image.name)}_annotated.${extension(mime)}`, meta: `${image.w} × ${image.h} · ${marks.length} annotation(s)` });
    } catch (error) { toast(error instanceof Error ? error.message : "Could not export the image."); }
  };

  if (!image) return <UploadZone accept={IMG_ALL_ACCEPT} multiple={false} onFiles={choose} title="Choose an image to annotate" subtitle="Draw, add shapes and captions locally" />;
  return <div className="space-y-5"><ImageFacts img={image} />{format === "jpeg" && image.type !== "image/jpeg" && <JpegHint />}
    <div className="card space-y-4 p-4">
      <div className="flex flex-wrap items-end gap-3">
        <label className="label-mono">Tool<select aria-label="Annotation tool" className="input mt-1" value={tool} onChange={(e) => setTool(e.target.value as AnnotatorTool)}>{([["freehand", "Freehand"], ["line", "Line"], ["arrow", "Arrow"], ["rectangle", "Rectangle"], ["ellipse", "Ellipse"], ["text", "Text"], ["select", "Select / move"]] as const).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
        <label className="label-mono">Color<input aria-label="Annotation color" className="input mt-1 h-10 w-16 p-1" type="color" value={color} onChange={(e) => setColor(e.target.value)} /></label>
        <label className="label-mono">Stroke<input aria-label="Stroke thickness" className="input mt-1 w-20" type="number" min="1" max="40" value={width} onChange={(e) => setWidth(Math.max(1, Math.min(40, +e.target.value || 1)))} /></label>
        {tool === "text" && <><input aria-label="Annotation text" className="input min-w-32" value={text} onChange={(e) => setText(e.target.value)} placeholder="Text to place" /><label className="label-mono">Text size<input aria-label="Text size" className="input mt-1 w-20" type="number" min="8" max="200" value={textSize} onChange={(e) => setTextSize(Math.max(8, Math.min(200, +e.target.value || 8)))} /></label></>}
        <button className="btn btn-ghost p-2" aria-label="Undo" disabled={!marks.length} onClick={() => { setRedo((items) => [...items, marks[marks.length - 1]]); setMarks((items) => items.slice(0, -1)); setSelected(null); }}><Undo2 /></button>
        <button className="btn btn-ghost p-2" aria-label="Redo" disabled={!redo.length} onClick={() => { setMarks((items) => [...items, redo[redo.length - 1]]); setRedo((items) => items.slice(0, -1)); }}><Redo2 /></button>
        <button className="btn btn-ghost px-3 py-2 text-xs" disabled={selected === null} onClick={() => { if (selected !== null) { setMarks((items) => items.filter((_, index) => index !== selected)); setSelected(null); } }}>Remove selected</button>
        <label className="label-mono">Export<select aria-label="Export format" className="input mt-1" value={format} onChange={(e) => setFormat(e.target.value as OutFormat)}>{formats.map((value) => <option key={value} value={value}>{value.toUpperCase()}</option>)}</select></label>
        <ReplaceImage onFiles={choose} />
      </div>
      <canvas ref={canvas} aria-label="Image annotation canvas" className="h-auto max-h-[65vh] max-w-full touch-none cursor-crosshair object-contain" style={{ width: "100%" }} onPointerDown={pointerDown} onPointerMove={pointerMove} onPointerUp={pointerUp} onPointerCancel={pointerUp} />
    </div>
    <div className="flex flex-wrap gap-2"><button className="btn btn-primary px-5 py-2.5" onClick={() => void exportImage()}>Export annotated image</button><button className="btn btn-ghost px-4" onClick={() => { setMarks([]); setRedo([]); setSelected(null); setText(""); }}><Eraser size={14} /> Clear annotations</button></div>
    {result && <ResultCard blob={result.blob} filename={result.name} meta={result.meta} />}
  </div>;
}

export function ImageBorderTool() {
  const { image, pick } = useImageInput();
  const [sides, setSides] = useState({ top: 24, right: 24, bottom: 24, left: 24 });
  const [radius, setRadius] = useState(0);
  const [frame, setFrame] = useState("#b85432");
  const [background, setBackground] = useState("#fff9f0");
  const [transparent, setTransparent] = useState(false);
  const [format, setFormat] = useState<OutFormat>("png");
  const canvas = useRef<HTMLCanvasElement>(null);
  const [result, setResult] = useState<{ blob: Blob; name: string; meta: string } | null>(null);
  const choose = async (files: File[]) => { if (await pick(files)) setResult(null); };

  const render = useCallback(async (target: HTMLCanvasElement, source: ImgFile) => {
    const width = source.w + sides.left + sides.right, height = source.h + sides.top + sides.bottom;
    assertCanvasSize(width, height);
    target.width = width; target.height = height;
    const ctx = target.getContext("2d")!;
    ctx.clearRect(0, 0, width, height);
    if (!transparent || format === "jpeg") { ctx.fillStyle = transparent ? "#ffffff" : background; ctx.fillRect(0, 0, width, height); }
    const imageEl = await sourceImage(source.url);
    ctx.save(); ctx.beginPath(); ctx.roundRect(0, 0, width, height, radius); ctx.clip();
    ctx.fillStyle = frame; ctx.fillRect(0, 0, width, height);
    const innerRadius = Math.max(0, radius - Math.min(sides.top, sides.right, sides.bottom, sides.left));
    ctx.beginPath(); ctx.roundRect(sides.left, sides.top, source.w, source.h, innerRadius); ctx.clip();
    ctx.clearRect(sides.left, sides.top, source.w, source.h);
    if (!transparent || format === "jpeg") { ctx.fillStyle = transparent ? "#ffffff" : background; ctx.fillRect(sides.left, sides.top, source.w, source.h); }
    ctx.drawImage(imageEl, sides.left, sides.top);
    ctx.restore();
  }, [sides, radius, frame, background, transparent, format]);

  useEffect(() => {
    let live = true;
    if (image && canvas.current) void render(canvas.current, image).catch((error) => { if (live) toast(error instanceof Error ? error.message : "Could not render the frame."); });
    return () => { live = false; };
  }, [image, render]);

  const exportImage = async () => {
    if (!image || !canvas.current) return;
    try { const mime = outMimeFor(format, image.type); const output = makeCanvas(canvas.current.width, canvas.current.height); await render(output, image); const blob = await canvasToBlob(output, mime, 0.94); setResult({ blob, name: `${baseName(image.name)}_framed.${extension(mime)}`, meta: `${output.width} × ${output.height} · border T/R/B/L ${sides.top}/${sides.right}/${sides.bottom}/${sides.left}px` }); }
    catch (error) { toast(error instanceof Error ? error.message : "Could not export the framed image."); }
  };

  if (!image) return <UploadZone accept={IMG_ALL_ACCEPT} multiple={false} onFiles={choose} title="Choose an image to frame" subtitle="Set each border, rounded corners and frame colors" />;
  return <div className="space-y-5"><ImageFacts img={image} />{format === "jpeg" && image.type !== "image/jpeg" && <JpegHint />}<div className="card grid gap-4 p-5 md:grid-cols-[1fr_260px]">
    <div className="grid min-h-64 place-items-center overflow-auto rounded-xl bg-[var(--surface)] p-3"><canvas ref={canvas} aria-label="Framed image preview" className="h-auto max-h-[60vh] max-w-full object-contain" /></div>
    <div className="space-y-3"><SectionLabel>Frame controls</SectionLabel>
      {([ ["Top", "top"], ["Right", "right"], ["Bottom", "bottom"], ["Left", "left"] ] as const).map(([label, side]) => <label className="label-mono block" key={side}>{label} border (px)<input aria-label={`${label} border`} className="input mt-1 w-full" type="number" min="0" max="500" value={sides[side]} onChange={(e) => setSides((old) => ({ ...old, [side]: Math.max(0, Math.min(500, +e.target.value || 0)) }))} /></label>)}
      <div className="w-full"><SectionLabel>Frame presets</SectionLabel><div className="flex flex-wrap gap-2"><button className="btn btn-soft px-3 py-2 text-xs" onClick={() => setSides({ top: 16, right: 16, bottom: 16, left: 16 })}>Fine border</button><button className="btn btn-soft px-3 py-2 text-xs" onClick={() => setSides({ top: 24, right: 24, bottom: 64, left: 24 })}>Polaroid</button><button className="btn btn-soft px-3 py-2 text-xs" onClick={() => { setSides({ top: 36, right: 36, bottom: 36, left: 36 }); setFrame("#302b27"); }}>Gallery frame</button></div></div>
      <label className="label-mono block">Corner radius<input aria-label="Corner radius" className="input mt-1 w-full" type="number" min="0" max="500" value={radius} onChange={(e) => setRadius(Math.max(0, Math.min(500, +e.target.value || 0)))} /></label>
      <label className="label-mono block">Frame color<input aria-label="Frame color" className="input mt-1 h-10 w-full" type="color" value={frame} onChange={(e) => setFrame(e.target.value)} /></label>
      <label className="label-mono block">Background<input aria-label="Background color" className="input mt-1 h-10 w-full" type="color" value={background} onChange={(e) => setBackground(e.target.value)} /></label>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={transparent} onChange={(e) => setTransparent(e.target.checked)} /> Transparent background</label>
      <label className="label-mono block">Output format<select aria-label="Output format" className="input mt-1 w-full" value={format} onChange={(e) => setFormat(e.target.value as OutFormat)}>{formats.map((value) => <option key={value} value={value}>{value.toUpperCase()}</option>)}</select></label><ReplaceImage onFiles={choose} />
    </div>
  </div><button className="btn btn-primary px-5 py-2.5" onClick={() => void exportImage()}>Export framed image</button>{result && <ResultCard blob={result.blob} filename={result.name} meta={result.meta} />}</div>;
}

type Caption = { id: number; text: string; y: number; size: number; color: string; outline: string; align: CanvasTextAlign };

export function ImageMemeTool() {
  const { image, pick } = useImageInput();
  const [captions, setCaptions] = useState<Caption[]>([]);
  const [format, setFormat] = useState<"png" | "jpeg">("png");
  const canvas = useRef<HTMLCanvasElement>(null);
  const [result, setResult] = useState<{ blob: Blob; name: string; meta: string } | null>(null);
  const choose = async (files: File[]) => {
    const selected = await pick(files);
    if (!selected) return;
    const size = Math.max(24, Math.round(selected.w * 0.08));
    setCaptions([
      { id: Date.now(), text: "TOP TEXT", y: 0.12, size, color: "#ffffff", outline: "#000000", align: "center" },
      { id: Date.now() + 1, text: "BOTTOM TEXT", y: 0.88, size, color: "#ffffff", outline: "#000000", align: "center" },
    ]);
    setResult(null);
  };
  const render = useCallback(async (target: HTMLCanvasElement, source: ImgFile, texts: Caption[]) => {
    target.width = source.w; target.height = source.h;
    const ctx = target.getContext("2d")!;
    if (format === "jpeg") { ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, source.w, source.h); }
    else ctx.clearRect(0, 0, source.w, source.h);
    ctx.drawImage(await sourceImage(source.url), 0, 0);
    for (const caption of texts) {
      let size = Math.max(8, Math.min(240, caption.size));
      ctx.textAlign = caption.align; ctx.textBaseline = "middle"; ctx.lineJoin = "round";
      const maxWidth = Math.max(1, source.w - 24);
      const words = caption.text.toUpperCase().trim().split(/\s+/).filter(Boolean);
      const makeLines = () => {
        ctx.font = `900 ${size}px Impact, Arial, sans-serif`;
        const output: string[] = []; let current = "";
        for (const word of words) { const candidate = current ? `${current} ${word}` : word; if (current && ctx.measureText(candidate).width > maxWidth) { output.push(current); current = word; } else current = candidate; }
        if (current) output.push(current);
        return output;
      };
      let lines = makeLines();
      while (lines.length * size * 1.05 > source.h - 4 && size > 8) { size--; lines = makeLines(); }
      const lineHeight = size * 1.05;
      const blockHeight = lineHeight * lines.length;
      const centerY = Math.max(blockHeight / 2 + 2, Math.min(source.h - blockHeight / 2 - 2, caption.y * source.h));
      const x = caption.align === "left" ? 12 : caption.align === "right" ? source.w - 12 : source.w / 2;
      lines.forEach((value, i) => { const y = centerY - blockHeight / 2 + lineHeight * (i + 0.5); ctx.lineWidth = Math.max(2, size / 9); ctx.strokeStyle = caption.outline; ctx.fillStyle = caption.color; ctx.strokeText(value, x, y, maxWidth); ctx.fillText(value, x, y, maxWidth); });
    }
  }, [format]);

  useEffect(() => {
    let live = true;
    if (image && canvas.current) void render(canvas.current, image, captions).catch((error) => { if (live) toast(error instanceof Error ? error.message : "Could not render the meme."); });
    return () => { live = false; };
  }, [image, captions, render]);

  const setCaption = (id: number, patch: Partial<Caption>) => setCaptions((items) => items.map((item) => item.id === id ? { ...item, ...patch } : item));
  const exportImage = async () => {
    if (!image || !canvas.current) return;
    try { const output = makeCanvas(image.w, image.h); await render(output, image, captions); const mime = `image/${format}`; const blob = await canvasToBlob(output, mime, 0.94); setResult({ blob, name: `${baseName(image.name)}_meme.${extension(mime)}`, meta: `${image.w} × ${image.h} · ${captions.length} caption(s)` }); }
    catch (error) { toast(error instanceof Error ? error.message : "Could not export the meme."); }
  };

  if (!image) return <UploadZone accept={IMG_ALL_ACCEPT} multiple={false} onFiles={choose} title="Choose an image for your meme" subtitle="Edit classic top and bottom captions or add more" />;

  return <div className="space-y-5"><ImageFacts img={image} />{format === "jpeg" && image.type !== "image/jpeg" && <JpegHint />}<div className="grid gap-4 lg:grid-cols-[1fr_320px]">
    <div className="card grid min-h-64 place-items-center overflow-auto p-3"><canvas ref={canvas} aria-label="Meme preview" className="h-auto max-h-[65vh] max-w-full" /></div>
    <div className="card space-y-3 p-4"><div className="flex flex-wrap items-center justify-between gap-2"><SectionLabel>Captions</SectionLabel><div className="flex gap-2"><button className="btn btn-soft px-3 py-2 text-xs" onClick={() => setCaptions((items) => items.map((item, index) => ({ ...item, y: index === 0 ? 0.12 : index === 1 ? 0.88 : item.y })))}>Classic top + bottom</button><button aria-label="Add caption" className="btn btn-soft px-3 py-2 text-xs" onClick={() => setCaptions((items) => [...items, { id: Date.now(), text: "NEW CAPTION", y: 0.5, size: Math.max(24, Math.round(image.w * 0.07)), color: "#ffffff", outline: "#000000", align: "center" }])}>Add caption</button></div></div>
      {captions.map((caption, index) => <fieldset className="space-y-2 rounded-lg border border-[var(--line)] p-3" key={caption.id}><legend className="px-1 text-xs">Caption {index + 1}</legend><input className="input w-full" aria-label={`Caption ${index + 1} text`} value={caption.text} onChange={(e) => setCaption(caption.id, { text: e.target.value })} /><label className="label-mono block">Vertical position<input aria-label={`Caption ${index + 1} position`} className="mt-1 w-full" type="range" min="0.05" max="0.95" step="0.01" value={caption.y} onChange={(e) => setCaption(caption.id, { y: +e.target.value })} /></label><div className="flex flex-wrap items-center gap-2"><label className="sr-only" htmlFor={`caption-size-${caption.id}`}>Caption {index + 1} size</label><input id={`caption-size-${caption.id}`} className="input w-20" type="number" min="8" max="240" value={caption.size} onChange={(e) => setCaption(caption.id, { size: Math.max(8, Math.min(240, +e.target.value || 8)) })} /><label className="sr-only" htmlFor={`caption-color-${caption.id}`}>Caption {index + 1} color</label><input id={`caption-color-${caption.id}`} className="h-10 w-14" type="color" value={caption.color} onChange={(e) => setCaption(caption.id, { color: e.target.value })} /><label className="sr-only" htmlFor={`caption-outline-${caption.id}`}>Caption {index + 1} outline</label><input id={`caption-outline-${caption.id}`} className="h-10 w-14" type="color" value={caption.outline} onChange={(e) => setCaption(caption.id, { outline: e.target.value })} /><label className="label-mono">Align<select aria-label={`Caption ${index + 1} alignment`} className="input ml-1" value={caption.align} onChange={(e) => setCaption(caption.id, { align: e.target.value as CanvasTextAlign })}><option value="left">Left</option><option value="center">Center</option><option value="right">Right</option></select></label><button className="btn btn-ghost px-2" aria-label={`Remove caption ${index + 1}`} onClick={() => setCaptions((items) => items.filter((item) => item.id !== caption.id))}><Eraser size={14} /></button></div></fieldset>)}
      <label className="label-mono block">Export format<select aria-label="Meme export format" className="input mt-1 w-full" value={format} onChange={(e) => setFormat(e.target.value as "png" | "jpeg")}><option value="png">PNG</option><option value="jpeg">JPG</option></select></label><ReplaceImage onFiles={choose} />
    </div>
  </div><button className="btn btn-primary px-5 py-2.5" onClick={() => void exportImage()}>Export meme</button>{result && <ResultCard blob={result.blob} filename={result.name} meta={result.meta} />}</div>;
}

type Region = { x: number; y: number; w: number; h: number };

function applyRedactions(ctx: CanvasRenderingContext2D, source: HTMLImageElement, regions: Region[], mode: "solid" | "pixelate", color: string, block: number) {
  for (const region of regions) {
    const x = Math.max(0, Math.min(source.width, Math.floor(region.x)));
    const y = Math.max(0, Math.min(source.height, Math.floor(region.y)));
    const right = Math.max(x, Math.min(source.width, Math.ceil(region.x + region.w)));
    const bottom = Math.max(y, Math.min(source.height, Math.ceil(region.y + region.h)));
    const width = right - x, height = bottom - y;
    if (!width || !height) continue;
    if (mode === "solid") { ctx.fillStyle = color; ctx.fillRect(x, y, width, height); }
    else {
      const sample = document.createElement("canvas");
      sample.width = Math.max(1, Math.ceil(width / block)); sample.height = Math.max(1, Math.ceil(height / block));
      const sampleCtx = sample.getContext("2d")!;
      sampleCtx.drawImage(ctx.canvas, x, y, width, height, 0, 0, sample.width, sample.height);
      ctx.save(); ctx.imageSmoothingEnabled = false; ctx.drawImage(sample, 0, 0, sample.width, sample.height, x, y, width, height); ctx.restore();
    }
  }
}

export function ImageRedactionTool() {
  const { image, pick } = useImageInput();
  const [regions, setRegions] = useState<Region[]>([]);
  const [mode, setMode] = useState<"solid" | "pixelate">("solid");
  const [color, setColor] = useState("#000000");
  const [block, setBlock] = useState(12);
  const [format, setFormat] = useState<OutFormat>("png");
  const canvas = useRef<HTMLCanvasElement>(null);
  const start = useRef<{ x: number; y: number } | null>(null);
  const draft = useRef<Region | null>(null);
  const [result, setResult] = useState<{ blob: Blob; name: string; meta: string } | null>(null);
  const [revision, setRevision] = useState(0);
  const paintSequence = useRef(0);
  const choose = async (files: File[]) => { if (await pick(files)) { setRegions([]); setResult(null); } };

  const repaint = useCallback(async (preview: boolean) => {
    if (!image || !canvas.current) return;
    const sequence = ++paintSequence.current;
    const target = canvas.current;
    target.width = image.w; target.height = image.h;
    const ctx = target.getContext("2d")!;
    const source = await sourceImage(image.url);
    if (sequence !== paintSequence.current || !canvas.current) return;
    ctx.clearRect(0, 0, image.w, image.h); ctx.drawImage(source, 0, 0);
    const list = [...regions, ...(preview && draft.current ? [draft.current] : [])];
    applyRedactions(ctx, source, list, mode, color, block);
    if (preview) {
      ctx.save(); ctx.strokeStyle = "#ffffff"; ctx.lineWidth = Math.max(1, image.w / 900); ctx.setLineDash([8, 5]);
      for (const r of list) ctx.strokeRect(r.x, r.y, r.w, r.h);
      ctx.restore();
    }
  }, [image, regions, mode, color, block]);

  useEffect(() => { let live = true; if (image) void repaint(true).catch((error) => { if (live) toast(error instanceof Error ? error.message : "Could not render image."); }); return () => { live = false; }; }, [image, repaint, revision]);

  const point = (event: PointerEvent<HTMLCanvasElement>) => { const box = event.currentTarget.getBoundingClientRect(); return { x: Math.max(0, Math.min(image!.w, (event.clientX - box.left) * image!.w / box.width)), y: Math.max(0, Math.min(image!.h, (event.clientY - box.top) * image!.h / box.height)) }; };
  const pointerDown = (event: PointerEvent<HTMLCanvasElement>) => { start.current = point(event); draft.current = { x: start.current.x, y: start.current.y, w: 0, h: 0 }; event.currentTarget.setPointerCapture(event.pointerId); setRevision((n) => n + 1); };
  const pointerMove = (event: PointerEvent<HTMLCanvasElement>) => { if (!start.current) return; const p = point(event), o = start.current; draft.current = { x: Math.min(o.x, p.x), y: Math.min(o.y, p.y), w: Math.abs(p.x - o.x), h: Math.abs(p.y - o.y) }; setRevision((n) => n + 1); };
  const pointerUp = () => { const next = draft.current; if (next && next.w >= 1 && next.h >= 1) setRegions((items) => [...items, next]); draft.current = null; start.current = null; setRevision((n) => n + 1); };
  const pointerCancel = () => { draft.current = null; start.current = null; setRevision((n) => n + 1); };
  const exportImage = async () => {
    if (!image || !canvas.current || !regions.length) return;
    try {
      const mime = outMimeFor(format, image.type), output = makeCanvas(image.w, image.h), ctx = output.getContext("2d")!;
      const source = await sourceImage(image.url);
      if (mime === "image/jpeg") { ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, image.w, image.h); }
      ctx.drawImage(source, 0, 0);
      // Redactions are painted into a new pixel buffer; no removable overlay is included in the export.
      applyRedactions(ctx, source, regions, mode, color, block);
      const blob = await canvasToBlob(output, mime, 0.96);
      setResult({ blob, name: `${baseName(image.name)}_redacted.${extension(mime)}`, meta: `${regions.length} permanent redaction(s) · ${image.w} × ${image.h}` });
      await repaint(true);
    } catch (error) { toast(error instanceof Error ? error.message : "Could not export the redacted image."); }
  };

  if (!image) return <UploadZone accept={IMG_ALL_ACCEPT} multiple={false} onFiles={choose} title="Choose an image to redact" subtitle="Select regions; exported pixels are permanently changed" />;
  return <div className="space-y-5"><ImageFacts img={image} />{format === "jpeg" && image.type !== "image/jpeg" && <JpegHint />}<div className="card space-y-4 p-4"><canvas ref={canvas} aria-label="Select image regions to redact" className="h-auto max-h-[65vh] max-w-full touch-none cursor-crosshair" style={{ width: "100%" }} onPointerDown={pointerDown} onPointerMove={pointerMove} onPointerUp={pointerUp} onPointerCancel={pointerCancel} />
    <div className="flex flex-wrap items-center gap-3"><label className="label-mono">Redaction<select aria-label="Redaction mode" className="input ml-2" value={mode} onChange={(e) => setMode(e.target.value as "solid" | "pixelate")}><option value="solid">Solid fill</option><option value="pixelate">Pixelate</option></select></label><label className="label-mono">Fill color<input aria-label="Redaction color" className="input ml-2 h-10 w-14 p-1" type="color" value={color} onChange={(e) => setColor(e.target.value)} /></label><label className="label-mono">Pixel block<input aria-label="Pixel block size" className="input ml-2 w-20" type="number" min="4" max="100" value={block} onChange={(e) => setBlock(Math.max(4, Math.min(100, +e.target.value || 4)))} /></label><label className="label-mono">Output<select aria-label="Redaction output format" className="input ml-2" value={format} onChange={(e) => setFormat(e.target.value as OutFormat)}>{formats.map((value) => <option key={value} value={value}>{value.toUpperCase()}</option>)}</select></label><button className="btn btn-ghost" onClick={() => setRegions((items) => items.slice(0, -1))} disabled={!regions.length}><Undo2 size={14} /> Undo</button><button className="btn btn-ghost" onClick={() => setRegions([])} disabled={!regions.length}>Clear regions</button><span className="text-xs text-[var(--muted)]">{regions.length} selected region(s)</span><ReplaceImage onFiles={choose} /></div>
  </div>{!regions.length && <InputGuidance>Drag across the image to select at least one area to redact.</InputGuidance>}<button className="btn btn-primary px-5 py-2.5" disabled={!regions.length} onClick={() => void exportImage()}>Apply redactions and export</button><p className="text-xs text-[var(--muted)]">Exported redactions are flattened into image pixels. Solid fill is strongest for sensitive details; pixelation only obscures them visually.</p>{result && <ResultCard blob={result.blob} filename={result.name} meta={result.meta} />}</div>;
}
