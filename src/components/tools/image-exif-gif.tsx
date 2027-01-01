"use client";

import { InputGuidance } from "./media-guidance";

import { useCallback, useEffect, useRef, useState } from "react";
import { ChevronDown, ChevronUp, Film, X } from "lucide-react";
import { ResultCard } from "@/components/result-card";
import { UploadZone } from "@/components/upload-zone";
import { toast } from "@/lib/toast";
import { IMG_ALL_ACCEPT, baseName, fmtSize } from "@/lib/utils";
import { canvasToBlob, loadImageFile, type ImgFile } from "./image-utils";
import { SectionLabel } from "./shared";

type ChunkInfo = { name: string; category: string; bytes: number; start: number; end: number };
const ascii = (bytes: Uint8Array, start: number, length: number) => String.fromCharCode(...bytes.subarray(start, start + length));

function jpegChunks(bytes: Uint8Array): ChunkInfo[] {
  const chunks: ChunkInfo[] = [];
  if (bytes[0] !== 0xff || bytes[1] !== 0xd8) return chunks;
  let offset = 2;
  while (offset + 4 <= bytes.length && bytes[offset] === 0xff) {
    const start = offset;
    while (bytes[offset] === 0xff) offset++;
    const marker = bytes[offset++];
    if (marker === 0xda || marker === 0xd9) break;
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) continue;
    const length = (bytes[offset] << 8) | bytes[offset + 1];
    if (length < 2 || offset + length > bytes.length) break;
    const payload = offset + 2, payloadLength = length - 2;
    if (marker === 0xe1) {
      const exif = ascii(bytes, payload, Math.min(payloadLength, 6)) === "Exif\u0000\u0000";
      chunks.push({ name: exif ? "APP1 EXIF" : "APP1 XMP/extended metadata", category: exif ? "EXIF" : "XMP/APP1", bytes: length + 2, start, end: offset + length });
    } else if (marker === 0xed) chunks.push({ name: "APP13 Photoshop/IPTC", category: "IPTC", bytes: length + 2, start, end: offset + length });
    else if (marker === 0xfe) chunks.push({ name: "JPEG comment", category: "Comment", bytes: length + 2, start, end: offset + length });
    offset += length;
  }
  return chunks;
}

function pngChunks(bytes: Uint8Array): ChunkInfo[] {
  const chunks: ChunkInfo[] = [];
  if (ascii(bytes, 1, 3) !== "PNG") return chunks;
  let offset = 8;
  while (offset + 12 <= bytes.length) {
    const length = new DataView(bytes.buffer, bytes.byteOffset + offset, 4).getUint32(0, false);
    const name = ascii(bytes, offset + 4, 4), end = offset + 12 + length;
    if (end > bytes.length) break;
    const categories: Record<string, string> = { eXIf: "EXIF", tEXt: "Text metadata", zTXt: "Compressed text metadata", iTXt: "Text/XMP metadata", tIME: "Timestamp", pHYs: "Resolution metadata" };
    if (categories[name]) chunks.push({ name, category: categories[name], bytes: end - offset, start: offset, end });
    offset = end;
    if (name === "IEND") break;
  }
  return chunks;
}

function webpChunks(bytes: Uint8Array): ChunkInfo[] {
  const chunks: ChunkInfo[] = [];
  if (ascii(bytes, 0, 4) !== "RIFF" || ascii(bytes, 8, 4) !== "WEBP") return chunks;
  let offset = 12;
  while (offset + 8 <= bytes.length) {
    const name = ascii(bytes, offset, 4), size = new DataView(bytes.buffer, bytes.byteOffset + offset + 4, 4).getUint32(0, true);
    const end = offset + 8 + size + (size % 2);
    if (end > bytes.length) break;
    if (name === "EXIF" || name === "XMP ") chunks.push({ name, category: name === "EXIF" ? "EXIF" : "XMP", bytes: end - offset, start: offset, end });
    offset = end;
  }
  return chunks;
}

function detectMetadata(bytes: Uint8Array, type: string): ChunkInfo[] {
  if (type === "image/jpeg" || (bytes[0] === 0xff && bytes[1] === 0xd8)) return jpegChunks(bytes);
  if (type === "image/png" || ascii(bytes, 1, 3) === "PNG") return pngChunks(bytes);
  return webpChunks(bytes);
}

function stripMetadata(bytes: Uint8Array, type: string): { bytes: Uint8Array; removed: ChunkInfo[] } {
  const chunks = detectMetadata(bytes, type);
  if (!chunks.length) return { bytes: bytes.slice(), removed: [] };
  let output: Uint8Array;
  if (type === "image/jpeg" || bytes[0] === 0xff) {
    const parts: Uint8Array[] = [];
    let cursor = 0;
    for (const chunk of chunks) { parts.push(bytes.subarray(cursor, chunk.start)); cursor = chunk.end; }
    parts.push(bytes.subarray(cursor));
    output = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
    let offset = 0; for (const part of parts) { output.set(part, offset); offset += part.length; }
  } else if (ascii(bytes, 1, 3) === "PNG") {
    const remove = new Set(chunks.map((chunk) => chunk.start));
    const parts: Uint8Array[] = [bytes.subarray(0, 8)];
    let cursor = 8;
    while (cursor + 12 <= bytes.length) {
      const length = new DataView(bytes.buffer, bytes.byteOffset + cursor, 4).getUint32(0, false), name = ascii(bytes, cursor + 4, 4), end = cursor + length + 12;
      if (!remove.has(cursor)) parts.push(bytes.subarray(cursor, end));
      cursor = end; if (name === "IEND") break;
    }
    output = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
    let offset = 0; for (const part of parts) { output.set(part, offset); offset += part.length; }
  } else {
    const remove = new Set(chunks.map((chunk) => chunk.start));
    const parts: Uint8Array[] = [bytes.subarray(0, 12)];
    let cursor = 12;
    while (cursor + 8 <= bytes.length) {
      const size = new DataView(bytes.buffer, bytes.byteOffset + cursor + 4, 4).getUint32(0, true), end = cursor + 8 + size + (size % 2);
      if (!remove.has(cursor)) parts.push(bytes.subarray(cursor, end));
      cursor = end;
    }
    const body = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
    let offset = 0; for (const part of parts) { body.set(part, offset); offset += part.length; }
    output = body;
    new DataView(output.buffer).setUint32(4, output.length - 8, true);
    let flagCursor = 12;
    while (flagCursor + 9 <= output.length) {
      const name = ascii(output, flagCursor, 4), size = new DataView(output.buffer, output.byteOffset + flagCursor + 4, 4).getUint32(0, true);
      if (name === "VP8X" && size >= 1) output[flagCursor + 8] = (output[flagCursor + 8] ?? 0) & ~0x0c;
      flagCursor += 8 + size + (size % 2);
    }
  }
  return { bytes: output, removed: chunks };
}

export function ImageExifRemoverTool() {
  const [file, setFile] = useState<File | null>(null);
  const [imageUrl, setImageUrl] = useState("");
  const [metadata, setMetadata] = useState<ChunkInfo[]>([]);
  const [result, setResult] = useState<{ blob: Blob; name: string; meta: string } | null>(null);
  const request = useRef(0), activeUrl = useRef("");
  useEffect(() => () => { request.current++; if (activeUrl.current) URL.revokeObjectURL(activeUrl.current); }, []);
  const choose = useCallback(async (files: File[]) => {
    const next = files[0]; if (!next) return;
    if (next.size > 100 * 1024 * 1024) { toast("Choose an image smaller than 100 MB."); return; }
    if (!/^image\/(jpeg|png|webp)$/i.test(next.type) && !/\.(jpe?g|png|webp)$/i.test(next.name)) { toast("Choose a JPG, PNG or WebP image."); return; }
    const id = ++request.current;
    const decoded = await loadImageFile(next);
    if (!decoded) { toast("Could not decode this image."); return; }
    if (decoded.w * decoded.h > 24_000_000) { URL.revokeObjectURL(decoded.url); toast("This image is too large to inspect safely."); return; }
    if (id !== request.current) { URL.revokeObjectURL(decoded.url); return; }
    const bytes = new Uint8Array(await next.arrayBuffer());
    if (id !== request.current) { URL.revokeObjectURL(decoded.url); return; }
    if (activeUrl.current) URL.revokeObjectURL(activeUrl.current);
    activeUrl.current = decoded.url;
    setFile(next); setImageUrl(decoded.url); setMetadata(detectMetadata(bytes, next.type)); setResult(null);
  }, []);
  const remove = async () => {
    if (!file) return;
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      const cleaned = stripMetadata(bytes, file.type || "image/png");
      const mime = file.type || "image/png", blobBytes = new Uint8Array(cleaned.bytes.byteLength);
      blobBytes.set(cleaned.bytes);
      const blob = new Blob([blobBytes.buffer as ArrayBuffer], { type: mime });
      const ext = mime === "image/jpeg" ? "jpg" : mime.split("/")[1] || "png";
      const recodedCategories = [...new Set(cleaned.removed.map((chunk) => chunk.category))];
      const check = detectMetadata(new Uint8Array(await blob.arrayBuffer()), mime);
      if (check.length) throw new Error("Some supported metadata chunks remain; no cleaned file was produced.");
      setResult({ blob, name: baseName(file.name) + "_metadata-clean." + ext, meta: cleaned.removed.length ? "Removed " + cleaned.removed.map((chunk) => chunk.name).join(", ") : "No supported metadata chunks were present · encoded image data kept unchanged" });
      void recodedCategories;
    } catch (error) { toast(error instanceof Error ? error.message : "Could not remove image metadata."); }
  };
  if (!file) return <UploadZone accept={IMG_ALL_ACCEPT} multiple={false} onFiles={(files) => void choose(files)} title="Choose an image to inspect and clean" subtitle="JPG, PNG and WebP · metadata is inspected and removed locally" />;
  return <div className="space-y-5"><div className="grid gap-4 md:grid-cols-2"><div className="card p-4"><SectionLabel>Image preview</SectionLabel><img src={imageUrl} alt="Metadata source image" className="mx-auto max-h-[50vh] max-w-full object-contain" /><p className="mt-2 text-xs text-[var(--muted)]">{file.name} · {fmtSize(file.size)}</p></div><div className="card space-y-3 p-4"><SectionLabel>Detected metadata chunks</SectionLabel>{metadata.length ? <ul className="space-y-2">{metadata.map((item) => <li key={item.name + item.start} className="flex justify-between gap-3 rounded-lg border border-[var(--line)] p-3 text-sm"><span>{item.name} <span className="text-[var(--muted)]">({item.category})</span></span><span className="shrink-0 font-mono text-xs">{fmtSize(item.bytes)}</span></li>)}</ul> : <p className="text-sm text-[var(--muted)]">No supported EXIF, XMP/IPTC, comment, timestamp, resolution or text metadata chunks detected.</p>}<p className="text-xs text-[var(--muted)]">The tool removes supported container metadata chunks without re-encoding image pixels. ICC color profiles and unknown private chunks are retained to avoid changing appearance or damaging files.</p><button className="btn btn-primary px-5 py-2.5" onClick={() => void remove()}>Remove supported metadata</button></div></div><button className="btn btn-ghost px-3 py-2 text-xs" onClick={() => { if(activeUrl.current)URL.revokeObjectURL(activeUrl.current);activeUrl.current="";setImageUrl("");setFile(null);setMetadata([]);setResult(null); }}>Choose another image</button>{result && <ResultCard blob={result.blob} filename={result.name} meta={result.meta} />}</div>;
}

type GifFrame = { image: ImgFile; name: string };

function readImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error("A GIF frame could not be decoded."));
    image.src = url;
  });
}

function boundedCanvas(width: number, height: number, maxPixels: number) {
  if (width < 1 || height < 1 || width * height > maxPixels) throw new Error("This animation would exceed the safe canvas size.");
  const canvas = document.createElement("canvas"); canvas.width = width; canvas.height = height;
  return canvas;
}

function le16(value: number) { return [value & 255, (value >>> 8) & 255]; }
function gifPalette() {
  const palette = new Uint8Array(256 * 3);
  for (let i = 0; i < 256; i++) {
    palette[i * 3] = Math.round(((i >> 5) & 7) * 255 / 7);
    palette[i * 3 + 1] = Math.round(((i >> 2) & 7) * 255 / 7);
    palette[i * 3 + 2] = Math.round((i & 3) * 255 / 3);
  }
  return palette;
}
function gifLzw(indices: Uint8Array) {
  const minimum = 8, clear = 1 << minimum, end = clear + 1;
  let codeSize = minimum + 1, nextCode = end + 1;
  let dictionary = new Map<number, number>();
  let accumulator = 0, bits = 0;
  const bytes: number[] = [];
  const emit = (code: number) => {
    accumulator |= code << bits; bits += codeSize;
    while (bits >= 8) { bytes.push(accumulator & 255); accumulator >>>= 8; bits -= 8; }
  };
  const reset = () => { dictionary = new Map<number, number>(); nextCode = end + 1; codeSize = minimum + 1; };
  emit(clear);
  if (!indices.length) { emit(end); if (bits) bytes.push(accumulator & 255); return bytes; }
  let prefix = indices[0];
  for (let index = 1; index < indices.length; index++) {
    const value = indices[index], key = prefix * 256 + value, known = dictionary.get(key);
    if (known !== undefined) { prefix = known; continue; }
    emit(prefix);
    // The decoder adds the previous entry after reading this prefix.
    if (nextCode === (1 << codeSize) && codeSize < 12) codeSize++;
    if (nextCode < 4096) {
      dictionary.set(key, nextCode++);
    } else { emit(clear); reset(); }
    prefix = value;
  }
  emit(prefix);
  if (nextCode === (1 << codeSize) && codeSize < 12) codeSize++;
  emit(end);
  if (bits) bytes.push(accumulator & 255);
  return bytes;
}
function blocks(bytes: number[]) {
  const output: number[] = [];
  for (let index = 0; index < bytes.length; index += 255) {
    const slice = bytes.slice(index, index + 255);
    output.push(slice.length, ...slice);
  }
  output.push(0);
  return output;
}

async function encodeGif(frames: GifFrame[], duration: number, loop: boolean) {
  if (frames.length < 2 || frames.length > 15) throw new Error("Animated GIFs need 2–15 frames.");
  const scale = Math.min(1, 900 / Math.max(...frames.map((frame) => Math.max(frame.image.w, frame.image.h))));
  const width = Math.max(1, Math.round(Math.max(...frames.map((frame) => frame.image.w)) * scale));
  const height = Math.max(1, Math.round(Math.max(...frames.map((frame) => frame.image.h)) * scale));
  if (width * height * frames.length > 15_000_000) throw new Error("The animation would use too much memory. Reduce frame count or source image dimensions.");
  const palette = gifPalette(), output: number[] = [71,73,70,56,57,97, ...le16(width), ...le16(height), 0xf7, 0, 0, ...palette];
  if (loop) output.push(0x21,0xff,0x0b,78,69,84,83,67,65,80,69,50,46,48,0x03,0x01,0,0,0);
  for (const frame of frames) {
    const image = await readImage(frame.image.url);
    const canvas = boundedCanvas(width, height, 15_000_000), context = canvas.getContext("2d")!;
    context.fillStyle = "#fff"; context.fillRect(0, 0, width, height); context.imageSmoothingEnabled = true; context.imageSmoothingQuality = "high";
    const fitted = Math.min(width / image.naturalWidth, height / image.naturalHeight), drawWidth = image.naturalWidth * fitted, drawHeight = image.naturalHeight * fitted;
    context.drawImage(image, (width-drawWidth)/2, (height-drawHeight)/2, drawWidth, drawHeight);
    const rgba = context.getImageData(0,0,width,height).data, indices = new Uint8Array(width*height);
    for (let p=0, i=0; p<indices.length; p++, i+=4) indices[p] = ((rgba[i] >> 5) << 5) | ((rgba[i+1] >> 5) << 2) | (rgba[i+2] >> 6);
    const compressed = gifLzw(indices), centiseconds = Math.max(2, Math.round(duration / 10));
    output.push(0x21,0xf9,0x04,0x04,...le16(centiseconds),0,0);
    output.push(0x2c,0,0,0,0,...le16(width),...le16(height),0,8);
    for (const byte of blocks(compressed)) output.push(byte);
    canvas.width = 0; canvas.height = 0;
  }
  output.push(0x3b);
  return new Blob([new Uint8Array(output)], { type: "image/gif" });
}

export function GifMakerTool() {
  const [frames, setFrames] = useState<GifFrame[]>([]);
  const owned = useRef(new Set<string>()), sequence = useRef(0), mounted = useRef(true);
  const [duration, setDuration] = useState(500), [loop, setLoop] = useState(true), [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ blob: Blob; name: string; meta: string } | null>(null), [previewUrl, setPreviewUrl] = useState("");
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; sequence.current++; for (const url of owned.current) URL.revokeObjectURL(url); owned.current.clear(); };
  }, []);
  useEffect(() => { if (!result) { setPreviewUrl(""); return; } const url = URL.createObjectURL(result.blob); setPreviewUrl(url); return () => URL.revokeObjectURL(url); }, [result]);
  const release = (url: string) => { if (owned.current.delete(url)) URL.revokeObjectURL(url); };
  const addFiles = async (files: File[]) => {
    const accepted = files.slice(0, Math.max(0, 15 - frames.length));
    if (accepted.length !== files.length) toast("A GIF can contain at most 15 images.");
    const id = ++sequence.current;
    const loaded: ImgFile[] = [];
    for (const file of accepted) {
      if (file.size > 20 * 1024 * 1024) { toast("Each frame must be smaller than 20 MB."); continue; }
      const image = await loadImageFile(file);
      if (!image) { toast("One frame could not be decoded and was skipped."); continue; }
      if (image.w * image.h > 12_000_000) { URL.revokeObjectURL(image.url); toast("A frame is too large to animate safely."); continue; }
      loaded.push(image);
    }
    if (!mounted.current || id !== sequence.current) { loaded.forEach((image) => URL.revokeObjectURL(image.url)); return; }
    loaded.forEach((image) => owned.current.add(image.url));
    setFrames((old) => [...old, ...loaded.map((image) => ({ image, name: image.name }))].slice(0,15));
    setResult(null);
  };
  const remove = (url: string) => { setFrames((old) => old.filter((frame) => frame.image.url !== url)); release(url); setResult(null); };
  const move = (index: number, delta: -1 | 1) => setFrames((old) => { const next = [...old], target = index + delta; if (target < 0 || target >= next.length) return old; [next[index], next[target]] = [next[target], next[index]]; return next; });
  const build = async () => {
    setBusy(true); setResult(null);
    try {
      const blob = await encodeGif(frames, duration, loop);
      setResult({ blob, name: "toolqube-animation.gif", meta: frames.length + " frames · " + duration + " ms each · " + fmtSize(blob.size) });
    } catch (error) { toast(error instanceof Error ? error.message : "Could not encode the GIF."); }
    finally { setBusy(false); }
  };
  return <div className="space-y-5">
    {!frames.length ? <UploadZone accept={IMG_ALL_ACCEPT} multiple onFiles={(files) => void addFiles(files)} title="Choose at least two images" subtitle="Upload 2–15 JPG, PNG or WebP frames to create an animated GIF" /> : <>
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_300px]"><div className="card space-y-3 p-4"><SectionLabel>Frames · drag order with the controls</SectionLabel><ol className="space-y-2">{frames.map((frame,index)=><li key={frame.image.url} className="flex min-w-0 items-center gap-3 rounded-xl border border-[var(--line)] p-3"><img src={frame.image.url} alt={"Frame " + (index+1)} className="h-14 w-14 shrink-0 rounded object-cover" /><span className="min-w-0 flex-1 truncate text-sm">{index+1}. {frame.name}</span><button aria-label={"Move frame " + (index+1) + " up"} disabled={index===0} className="btn btn-ghost p-2" onClick={()=>move(index,-1)}><ChevronUp size={16}/></button><button aria-label={"Move frame " + (index+1) + " down"} disabled={index===frames.length-1} className="btn btn-ghost p-2" onClick={()=>move(index,1)}><ChevronDown size={16}/></button><button aria-label={"Remove frame " + (index+1)} className="btn btn-ghost p-2" onClick={()=>remove(frame.image.url)}><X size={15}/></button></li>)}</ol><label className="btn btn-soft w-fit cursor-pointer px-3 py-2 text-xs">Add frames<input className="sr-only" type="file" accept="image/jpeg,image/png,image/webp" multiple onChange={(event)=>{if(event.currentTarget.files)void addFiles(Array.from(event.currentTarget.files));event.currentTarget.value="";}}/></label></div>
      <div className="card space-y-4 p-4"><SectionLabel>Animation settings</SectionLabel><InputGuidance>{frames.length < 2 ? "Add at least two images to create a GIF." : "Frames play from top to bottom. Use the arrows to reorder up to 15 frames."}</InputGuidance><label className="label-mono block">Frame duration: {duration} ms<input aria-label="Frame duration" className="mt-2 w-full" type="range" min="100" max="2000" step="50" value={duration} onChange={(event)=>{setDuration(+event.target.value);setResult(null);}}/></label><label className="flex items-center gap-2 text-sm"><input aria-label="Loop animation" type="checkbox" checked={loop} onChange={(event)=>{setLoop(event.target.checked);setResult(null);}}/>Loop continuously</label><p className="text-xs text-[var(--muted)]">Frames are fit within one shared canvas; transparency is composited onto white. A 3-3-2 palette keeps memory bounded, so subtle gradients may band.</p><button className="btn btn-primary w-full px-4 py-2.5" disabled={frames.length<2||busy} onClick={()=>void build()}><Film size={15}/>{busy?"Encoding…":"Build animated GIF"}</button></div></div>
      {previewUrl && <div className="card p-4"><SectionLabel>Animated preview</SectionLabel><img src={previewUrl} alt="Animated GIF preview" className="mx-auto max-h-[55vh] max-w-full object-contain"/></div>}
      <UploadZone accept={IMG_ALL_ACCEPT} multiple onFiles={(files)=>void addFiles(files)} title="Add more frames" subtitle="Up to 15 frames total · processed locally" compact />
    </>}
    {result && <ResultCard preview={false} blob={result.blob} filename={result.name} meta={result.meta}/>}
  </div>;
}
