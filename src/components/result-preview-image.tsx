"use client";

import { useEffect, useId, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent } from "react";
import { PREVIEW_FILE_LIMIT } from "@/lib/result-preview";
import { fmtSize } from "@/lib/utils";

const MAX_PIXELS = 20_000_000;
const MAX_EDGE = 16_384;
const CONTROL = "btn btn-soft px-3 py-2 text-xs aria-pressed:ring-1 aria-pressed:ring-[var(--primary)]";
const CHECKERBOARD: CSSProperties = {
  backgroundColor: "var(--elevated)",
  backgroundImage: "conic-gradient(var(--line) 25%, transparent 0 50%, var(--line) 0 75%, transparent 0)",
  backgroundSize: "20px 20px",
};

type Dimensions = { width: number; height: number };
type Loaded = { source: Blob; mime: string; url: string; dimensions: Dimensions };
type Failure = { source: Blob; mime: string; message: string };
type Point = { x: number; y: number };
type Mode = "output" | "slider" | "side-by-side";
const ORIGIN = { x: 0, y: 0 };

function checkDimensions(width: number, height: number) {
  if (width <= 0 || height <= 0) throw new Error("The image has invalid dimensions.");
  if (width > MAX_EDGE || height > MAX_EDGE || width * height > MAX_PIXELS) {
    throw new Error("Image preview is limited to 20 megapixels and 16,384 pixels per side.");
  }
}

function tag(view: DataView, offset: number, value: string) {
  if (offset + value.length > view.byteLength) return false;
  for (let index = 0; index < value.length; index++) {
    if (view.getUint8(offset + index) !== value.charCodeAt(index)) return false;
  }
  return true;
}

function checkJpeg(view: DataView) {
  if (view.getUint16(0) !== 0xffd8) return false;
  let offset = 2;
  while (offset + 4 < view.byteLength && view.getUint8(offset++) === 0xff) {
    while (offset < view.byteLength && view.getUint8(offset) === 0xff) offset++;
    const marker = view.getUint8(offset++);
    if (marker === 0xda || marker === 0xd9) return false;
    const length = view.getUint16(offset);
    if (length < 2 || offset + length > view.byteLength) return false;
    // JPEG start-of-frame markers carry the uncompressed dimensions.
    if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
      if (length < 8) return false;
      checkDimensions(view.getUint16(offset + 5), view.getUint16(offset + 3));
      return true;
    }
    offset += length;
  }
  return false;
}

function checkWebp(view: DataView) {
  if (!tag(view, 0, "RIFF") || !tag(view, 8, "WEBP")) return false;
  const data = 20;
  if (tag(view, 12, "VP8X")) {
    const read24 = (offset: number) => view.getUint8(offset) | view.getUint8(offset + 1) << 8 | view.getUint8(offset + 2) << 16;
    checkDimensions(read24(data + 4) + 1, read24(data + 7) + 1);
  } else if (tag(view, 12, "VP8L") && view.getUint8(data) === 0x2f) {
    const size = view.getUint32(data + 1, true);
    checkDimensions((size & 0x3fff) + 1, (size >>> 14 & 0x3fff) + 1);
  } else if (tag(view, 12, "VP8 ") && tag(view, data + 3, "\x9d\x01\x2a")) {
    checkDimensions(view.getUint16(data + 6, true) & 0x3fff, view.getUint16(data + 8, true) & 0x3fff);
  } else {
    return false;
  }
  return true;
}

function checkAvif(view: DataView) {
  // AVIF still images advertise dimensions in spatial-extent item properties.
  // Bound all extents, including tiles, before handing the bytes to the browser.
  if (!tag(view, 4, "ftyp")) return false;
  const brandEnd = view.getUint32(0);
  if (brandEnd < 16 || brandEnd > view.byteLength) return false;
  if (tag(view, 8, "avis")) return false;
  let avif = tag(view, 8, "avif");
  for (let offset = 16; offset + 4 <= brandEnd; offset += 4) {
    if (tag(view, offset, "avis")) return false;
    avif ||= tag(view, offset, "avif");
  }
  if (!avif) return false;

  let found = false;
  const containers = ["meta", "iprp", "ipco"];
  function scan(start: number, end: number, level: number) {
    for (let offset = start; offset + 8 <= end;) {
      const size = view.getUint32(offset);
      const next = size === 0 ? end : offset + size;
      if (next < offset + 8 || next > end) throw new Error("The AVIF file has an invalid box size.");
      if (level < containers.length && tag(view, offset + 4, containers[level])) {
        scan(offset + (level === 0 ? 12 : 8), next, level + 1);
      }
      if (level === containers.length && tag(view, offset + 4, "ispe")) {
        if (next < offset + 20) throw new Error("The AVIF file has an invalid image extent.");
        checkDimensions(view.getUint32(offset + 12), view.getUint32(offset + 16));
        found = true;
      }
      offset = next;
    }
  }
  scan(0, view.byteLength, 0);
  return found;
}

function checkBmp(view: DataView, header: number, icon = false) {
  const length = view.getUint32(header, true);
  if (length === 12) {
    checkDimensions(view.getUint16(header + 4, true), view.getUint16(header + 6, true) / (icon ? 2 : 1));
    return true;
  }
  if (length < 40) return false;
  checkDimensions(view.getUint32(header + 4, true), Math.abs(view.getInt32(header + 8, true)) / (icon ? 2 : 1));
  return true;
}

function checkPng(view: DataView, start = 0) {
  if (!tag(view, start, "\x89PNG\r\n\x1a\n") || !tag(view, start + 12, "IHDR")) return false;
  checkDimensions(view.getUint32(start + 16), view.getUint32(start + 20));
  return true;
}

function checkIcon(view: DataView) {
  if (view.getUint32(0, true) !== 0x00010000) return false;
  const entries = view.getUint16(4, true);
  if (!entries || entries > 256 || 6 + entries * 16 > view.byteLength) return false;
  for (let index = 0; index < entries; index++) {
    const entry = 6 + index * 16;
    const length = view.getUint32(entry + 8, true);
    const offset = view.getUint32(entry + 12, true);
    if (offset < 6 + entries * 16 || length < 12 || offset + length > view.byteLength) return false;
    const image = new DataView(view.buffer, view.byteOffset + offset, length);
    if (!checkPng(image) && !checkBmp(image, 0, true)) return false;
  }
  return true;
}

function checkRaster(view: DataView, mime: string) {
  switch (mime) {
    case "image/jpeg": return checkJpeg(view);
    case "image/png":
    case "image/apng": return checkPng(view);
    case "image/gif": {
      if (!tag(view, 0, "GIF87a") && !tag(view, 0, "GIF89a")) return false;
      checkDimensions(view.getUint16(6, true), view.getUint16(8, true));
      return true;
    }
    case "image/webp": return checkWebp(view);
    case "image/bmp": return tag(view, 0, "BM") && checkBmp(view, 14);
    case "image/avif": return checkAvif(view);
    case "image/x-icon":
    case "image/vnd.microsoft.icon": return checkIcon(view);
    default: return false;
  }
}

function useRasterImage(source: Blob | undefined, mime = source?.type ?? "") {
  const type = mime.toLowerCase().split(";", 1)[0].trim();
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [failure, setFailure] = useState<Failure | null>(null);

  useEffect(() => {
    if (!source) return;
    let active = true;
    let url: string | undefined;
    let image: HTMLImageElement | undefined;
    const releaseUrl = () => {
      if (image) image.removeAttribute("src");
      if (url) URL.revokeObjectURL(url);
      url = undefined;
    };

    async function load(blob: Blob) {
      try {
        if (blob.size > PREVIEW_FILE_LIMIT) throw new Error("Image preview is limited to 25 MiB.");
        const headerLength = type === "image/png" || type === "image/apng" || type === "image/gif" || type === "image/bmp" || type === "image/webp" ? 48 : blob.size;
        const data = await blob.slice(0, headerLength).arrayBuffer();
        if (!active) return;
        if (!checkRaster(new DataView(data), type)) throw new Error("This image format is unsupported or the image data is invalid.");
        url = URL.createObjectURL(blob.type === type ? blob : blob.slice(0, blob.size, type));
        image = new Image();
        image.src = url;
        await image.decode();
        if (!active) return;
        const { naturalWidth: width, naturalHeight: height } = image;
        checkDimensions(width, height);
        image = undefined;
        setLoaded({ source: blob, mime: type, url, dimensions: { width, height } });
      } catch (error) {
        releaseUrl();
        if (!active) return;
        const message = error instanceof Error && !(error instanceof RangeError) && !(error instanceof DOMException)
          ? error.message
          : "This browser could not display the image. The file may be damaged or use an unsupported format.";
        setFailure({ source: blob, mime: type, message });
      }
    }

    void load(source);
    return () => { active = false; releaseUrl(); };
  }, [source, type]);

  return {
    image: loaded && loaded.source === source && loaded.mime === type ? loaded : null,
    error: failure && failure.source === source && failure.mime === type ? failure.message : null,
  };
}

interface ImagePreviewProps {
  blob: Blob;
  original?: Blob;
  mime: string;
  originalMime?: string;
  expanded?: boolean;
}

export function ImagePreview({ blob, original, mime, originalMime, expanded = false }: ImagePreviewProps) {
  const output = useRasterImage(blob, mime);
  const before = useRasterImage(output.image ? original : undefined, originalMime);
  if (output.error) return <p role="alert" className="p-4">{output.error}</p>;
  if (!output.image) return <p role="status" className="p-4">Loading image preview…</p>;

  return (
    <ImageView
      key={output.image.url}
      image={output.image}
      before={before.image}
      comparing={Boolean(original)}
      comparisonError={before.error}
      expanded={expanded}
    />
  );
}

function ImageView({ image, before, comparing, comparisonError, expanded }: {
  image: Loaded;
  before: Loaded | null;
  comparing: boolean;
  comparisonError: string | null;
  expanded: boolean;
}) {
  const [mode, setMode] = useState<Mode>("output");
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState<Point>(ORIGIN);
  const [dragging, setDragging] = useState(false);
  const [split, setSplit] = useState(50);
  const drag = useRef<{ id: number; start: Point; pan: Point } | null>(null);
  const panInstructions = useId();
  const { width, height } = image.dimensions;
  const activeMode = before ? mode : "output";
  const transform = { transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})` };
  const viewHeight = expanded ? "h-[clamp(12rem,65dvh,55rem)]" : "h-[clamp(12rem,49dvh,40rem)]";

  function fit() {
    setZoom(1);
    setPan(ORIGIN);
  }

  function updateZoom(next: number) {
    if (next <= 1) fit();
    else setZoom(Math.min(4, next));
  }

  function pointerDown(event: PointerEvent<HTMLDivElement>) {
    if (event.button !== 0 || zoom <= 1 || drag.current) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = { id: event.pointerId, start: { x: event.clientX, y: event.clientY }, pan };
    setDragging(true);
  }

  function pointerMove(event: PointerEvent<HTMLDivElement>) {
    const active = drag.current;
    if (active?.id !== event.pointerId) return;
    setPan({ x: active.pan.x + event.clientX - active.start.x, y: active.pan.y + event.clientY - active.start.y });
  }

  function stopPan(event: PointerEvent<HTMLDivElement>) {
    if (drag.current?.id !== event.pointerId) return;
    drag.current = null;
    setDragging(false);
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
  }

  function keyPan(event: KeyboardEvent<HTMLDivElement>) {
    if (zoom <= 1) return;
    const delta: Record<string, Point> = { ArrowLeft: { x: 32, y: 0 }, ArrowRight: { x: -32, y: 0 }, ArrowUp: { x: 0, y: 32 }, ArrowDown: { x: 0, y: -32 } };
    const step = delta[event.key];
    if (!step) return;
    event.preventDefault();
    setPan((old) => ({ x: old.x + step.x, y: old.y + step.y }));
  }

  function raster(item: Loaded, alt: string, style: CSSProperties) {
    return <img src={item.url} alt={alt} draggable={false} className="pointer-events-none absolute inset-0 h-full w-full select-none object-contain" style={style} />;
  }

  const pane = (content: React.ReactNode, label: string, className = "") => (
    <div className={`relative overflow-hidden rounded-xl border border-[var(--line)] ${className}`} style={CHECKERBOARD}>
      {content}
      <span className="pointer-events-none absolute left-2 top-2 rounded-md bg-[var(--surface)] px-2 py-1 text-xs">{label}</span>
    </div>
  );

  return (
    <div className="min-w-0 space-y-3">
      <p className="text-sm tabular-nums"><span className="font-medium">{width} × {height} px</span> <span className="text-[var(--muted)]">· {fmtSize(image.source.size)}</span></p>
      <div role="group" aria-label="Image zoom" className="flex flex-wrap items-center gap-2">
        <button type="button" className={CONTROL} aria-label="Zoom out" disabled={zoom <= 1} onClick={() => updateZoom(zoom - 0.25)}>−</button>
        <span className="min-w-10 text-center text-xs tabular-nums" aria-label="Zoom level">{Math.round(zoom * 100)}%</span>
        <button type="button" className={CONTROL} aria-label="Zoom in" disabled={zoom >= 4} onClick={() => updateZoom(zoom + 0.25)}>+</button>
        <button type="button" className={CONTROL} onClick={fit}>Fit to screen</button>
      </div>

      {before && (
        <div role="group" aria-label="Image comparison" className="flex flex-wrap gap-2">
          <button type="button" className={CONTROL} aria-pressed={activeMode === "output"} onClick={() => setMode("output")}>Result only</button>
          <button type="button" className={CONTROL} aria-pressed={activeMode === "slider"} onClick={() => setMode("slider")}>Before/after slider</button>
          <button type="button" className={CONTROL} aria-pressed={activeMode === "side-by-side"} onClick={() => setMode("side-by-side")}>Side by side</button>
        </div>
      )}
      {comparing && !before && (
        <p role="status" className="text-xs text-[var(--muted)]">{comparisonError ? `Original image unavailable. ${comparisonError}` : "Loading original image…"}</p>
      )}

      <div
        role="region"
        aria-label="Image preview view"
        aria-describedby={zoom > 1 ? panInstructions : undefined}
        tabIndex={zoom > 1 ? 0 : undefined}
        className={`grid gap-2 ${viewHeight} ${activeMode === "side-by-side" ? "grid-cols-2" : "grid-cols-1"} ${zoom > 1 ? "touch-none cursor-grab" : ""} ${dragging ? "cursor-grabbing!" : ""}`}
        onPointerDown={pointerDown}
        onPointerMove={pointerMove}
        onPointerUp={stopPan}
        onPointerCancel={stopPan}
        onLostPointerCapture={stopPan}
        onKeyDown={keyPan}
      >
        {before && activeMode === "side-by-side" && pane(raster(before, "Original image", transform), "Original")}
        {activeMode !== "slider" && pane(raster(image, "Generated image", transform), "Result")}
        {before && activeMode === "slider" && pane(
          <>
            {raster(image, "Generated image", transform)}
            <div className="absolute inset-0" style={{ ...CHECKERBOARD, clipPath: `inset(0 ${100 - split}% 0 0)` }}>
              {raster(before, "Original image", transform)}
            </div>
            <span aria-hidden="true" className="pointer-events-none absolute inset-y-0 w-0.5 bg-[var(--primary)] shadow" style={{ left: `${split}%` }} />
            <span className="pointer-events-none absolute right-2 top-2 rounded-md bg-[var(--surface)] px-2 py-1 text-xs">Result</span>
          </>, "Original",
        )}
      </div>
      {zoom > 1 && <p id={panInstructions} className="text-xs text-[var(--muted)]">Drag to pan, or use the arrow keys in the image view.</p>}
      {activeMode === "slider" && (
        <label className="flex flex-wrap items-center gap-x-2 text-xs">
          Before/after position
          <input aria-label="Before/after position" aria-valuetext={`${split}% original`} type="range" className="min-w-24 flex-1 accent-[var(--primary)]" min={0} max={100} value={split} onChange={(event) => setSplit(event.currentTarget.valueAsNumber)} />
        </label>
      )}
    </div>
  );
}
