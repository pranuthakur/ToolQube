/** Video processing for Mission 450. Exports use canvas frame capture plus
 *  MediaRecorder (WebM/MP4 where the browser supports it) and a self-contained
 *  GIF89a encoder. Everything is local; unsupported codecs surface errors. */

import { canvasBlob, createCanvas, releaseMedia, waitForMedia } from "./local-media";
import { seekVideo } from "./local-video";

export const VIDEO_EXPORT_MAX_SECONDS = 60;
export const VIDEO_EXPORT_MAX_PIXELS = 1920 * 1080;
export const GIF_MAX_FRAMES = 240;
export const GIF_MAX_SECONDS = 30;

export type VideoTransform = "none" | "flipH" | "flipV" | "rot90" | "rot180" | "rot270";

export function supportedVideoMime(): string | null {
  if (typeof MediaRecorder === "undefined") return null;
  const candidates = [
    "video/mp4;codecs=avc1.42E01E",
    "video/mp4",
    "video/webm;codecs=vp9",
    "video/webm;codecs=vp8",
    "video/webm",
  ];
  return candidates.find((mime) => MediaRecorder.isTypeSupported(mime)) ?? null;
}

// A video-only WebM codec list rejects an audio track at recorder.start().
export function recordingMime(mime: string, hasAudio: boolean) {
  if (!hasAudio || !mime.startsWith("video/webm;codecs=")) return mime;
  const withOpus = mime + ",opus";
  return MediaRecorder.isTypeSupported(withOpus) ? withOpus : "video/webm";
}

// play() may resolve while the media clock is still stationary. Recording
// the native track then encodes copies of the first frame during startup.
export function waitForPlaybackClock(video: HTMLVideoElement, start: number, signal: AbortSignal) {
  signal.throwIfAborted();
  return new Promise<void>((resolve, reject) => {
    let frame = 0;
    const finish = (error?: unknown) => {
      cancelAnimationFrame(frame);
      clearTimeout(timer);
      signal.removeEventListener("abort", abort);
      if (error) reject(error);
      else resolve();
    };
    const abort = () => finish(signal.reason);
    const timer = setTimeout(() => finish(new Error("Video playback did not advance.")), 7000);
    signal.addEventListener("abort", abort, { once: true });
    const check = () => {
      if (video.error || video.ended) finish(new Error("Playback ended before capture started."));
      else if (video.currentTime > start) finish();
      else frame = requestAnimationFrame(check);
    };
    check();
  });
}

export function supportsVideoExport(): boolean {
  return supportedVideoMime() !== null &&
    typeof HTMLCanvasElement !== "undefined" &&
    typeof HTMLCanvasElement.prototype.captureStream === "function";
}

export interface ExportProgress {
  fraction: number;
  message: string;
}

function outputDimensions(sourceWidth: number, sourceHeight: number, transform: VideoTransform, targetWidth?: number, targetHeight?: number) {
  const swapped = transform === "rot90" || transform === "rot270";
  const baseW = swapped ? sourceHeight : sourceWidth;
  const baseH = swapped ? sourceWidth : sourceHeight;
  if (targetWidth && targetHeight) {
    if (!Number.isInteger(targetWidth) || !Number.isInteger(targetHeight) || targetWidth < 16 || targetHeight < 16 ||
        targetWidth > 1920 || targetHeight > 1080 || targetWidth * targetHeight > VIDEO_EXPORT_MAX_PIXELS) {
      throw new Error("Output dimensions must be 16–1920 px wide, 16–1080 px tall and under 2 megapixels.");
    }
    return { width: targetWidth, height: targetHeight };
  }
  const scale = Math.min(1, 1280 / baseW, 720 / baseH);
  return { width: Math.max(2, Math.round(baseW * scale / 2) * 2), height: Math.max(2, Math.round(baseH * scale / 2) * 2) };
}

function drawTransformed(context: CanvasRenderingContext2D, video: HTMLVideoElement, opts: {
  crop?: { x: number; y: number; w: number; h: number };
  transform: VideoTransform;
  width: number;
  height: number;
}) {
  const { width: W, height: H } = opts;
  const crop = opts.crop ?? { x: 0, y: 0, w: 1, h: 1 };
  const sx = crop.x * video.videoWidth, sy = crop.y * video.videoHeight;
  const sw = crop.w * video.videoWidth, sh = crop.h * video.videoHeight;
  context.save();
  context.setTransform(1, 0, 0, 1, 0, 0);
  context.clearRect(0, 0, W, H);
  const t = opts.transform;
  if (t === "rot90") { context.translate(W, 0); context.rotate(Math.PI / 2); context.drawImage(video, sx, sy, sw, sh, 0, 0, H, W); }
  else if (t === "rot180") { context.translate(W, H); context.rotate(Math.PI); context.drawImage(video, sx, sy, sw, sh, 0, 0, W, H); }
  else if (t === "rot270") { context.translate(0, H); context.rotate(-Math.PI / 2); context.drawImage(video, sx, sy, sw, sh, 0, 0, H, W); }
  else if (t === "flipH") { context.translate(W, 0); context.scale(-1, 1); context.drawImage(video, sx, sy, sw, sh, 0, 0, W, H); }
  else if (t === "flipV") { context.translate(0, H); context.scale(1, -1); context.drawImage(video, sx, sy, sw, sh, 0, 0, W, H); }
  else context.drawImage(video, sx, sy, sw, sh, 0, 0, W, H);
  context.restore();
}

export interface SegmentOptions {
  trim?: boolean;
  start: number;
  end: number;
  transform?: VideoTransform;
  crop?: { x: number; y: number; w: number; h: number };
  width?: number;
  height?: number;
  includeAudio?: boolean;
  fps?: number;
  onProgress?: (progress: ExportProgress) => void;
}

export async function exportVideoSegment(video: HTMLVideoElement, options: SegmentOptions, signal: AbortSignal): Promise<{ blob: Blob; mime: string; hasAudio: boolean }> {
  const mime = supportedVideoMime();
  if (!mime) throw new Error("This browser cannot encode video locally. Try Chrome, Edge or Safari.");
  if (!supportsVideoExport()) throw new Error("Canvas video capture is unavailable in this browser.");
  const { start, end } = options;
  if (!Number.isFinite(start) || !Number.isFinite(end) || start < 0 || end <= start || end > video.duration + 0.05) {
    throw new Error("Choose a valid start and end within the video duration.");
  }
  if (end - start > VIDEO_EXPORT_MAX_SECONDS) throw new Error("Exports are limited to " + VIDEO_EXPORT_MAX_SECONDS + " seconds of realtime capture.");
  const transform = options.transform ?? "none";
  const crop = options.crop;
  if (crop && (!crop.w || !crop.h || crop.x < 0 || crop.y < 0 || crop.x + crop.w > 1.0001 || crop.y + crop.h > 1.0001)) {
    throw new Error("Crop values must stay inside the frame.");
  }
  const effectiveW = crop ? video.videoWidth * crop.w : video.videoWidth;
  const effectiveH = crop ? video.videoHeight * crop.h : video.videoHeight;
  const dims = outputDimensions(Math.round(effectiveW), Math.round(effectiveH), transform, options.width, options.height);
  const fps = options.fps && Number.isFinite(options.fps) ? Math.min(30, Math.max(1, options.fps)) : 24;

  if (options.trim) await seekVideo(video, start, signal);
  const { canvas, context } = createCanvas(dims.width, dims.height);
  const canvasStream = canvas.captureStream(fps);
  const tracks: MediaStreamTrack[] = [...canvasStream.getVideoTracks()];
  let hasAudio = false;
  let direct = false;
  try {
    if (options.includeAudio && typeof (video as HTMLVideoElement & { captureStream?: () => MediaStream }).captureStream === "function") {
      const mediaStream = (video as HTMLVideoElement & { captureStream: () => MediaStream }).captureStream();
      // Unmodified trims can record both tracks on the same clock. A canvas
      // copy can miss the tail when presentation callbacks are sparse.
      const original = mediaStream.getVideoTracks()[0];
      if (options.trim && original && !crop && transform === "none" &&
          dims.width === video.videoWidth && dims.height === video.videoHeight) {
        tracks.splice(0, tracks.length, original);
        direct = true;
      } else if (options.trim) original?.stop();
      for (const track of mediaStream.getAudioTracks()) { tracks.push(track); hasAudio = true; }
    }
  } catch { hasAudio = false; }
  const stream = new MediaStream(tracks);
  const aac = mime + ",mp4a.40.2";
  const mimeType = options.trim && hasAudio && mime.startsWith("video/mp4;codecs=avc1.") &&
    MediaRecorder.isTypeSupported(aac) ? aac : recordingMime(mime, hasAudio);
  const recorder = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 2_500_000 });
  const chunks: Blob[] = [];
  recorder.ondataavailable = (event) => { if (event.data.size) chunks.push(event.data); };
  const stopped = new Promise<Blob>((resolve, reject) => {
    recorder.onstop = () => {
      const type = recorder.mimeType || mime;
      resolve(new Blob(chunks, { type: type.includes("mp4") ? "video/mp4" : "video/webm" }));
    };
    recorder.onerror = () => reject(new Error("Video encoding failed."));
  });

  const cleanup = () => {
    try { video.pause(); } catch { /* already stopped */ }
    for (const track of tracks) { try { track.stop(); } catch { /* ended */ } }
    try { canvasStream.getTracks().forEach((t) => t.stop()); } catch { /* noop */ }
  };
  const abort = () => { cleanup(); try { recorder.state !== "inactive" && recorder.stop(); } catch { /* noop */ } };
  signal.addEventListener("abort", abort, { once: true });

  try {
    signal.throwIfAborted();
    if (!options.trim) await seekVideo(video, start, signal);
    video.muted = false;
    video.volume = 0;
    await video.play();
    if (options.trim && hasAudio && mime.startsWith("video/mp4")) await waitForPlaybackClock(video, start, signal);
    signal.throwIfAborted();
    recorder.start(250);
    options.onProgress?.({ fraction: 0, message: "Capturing " + (end - start).toFixed(1) + " s in realtime…" });

    await new Promise<void>((resolve, reject) => {
      let finished = false;
      let boundary: ReturnType<typeof setTimeout> | undefined;
      const settle = (error?: unknown) => {
        if (finished) return;
        finished = true;
        clearTimeout(boundary);
        video.removeEventListener("ended", finish);
        video.removeEventListener("error", fail);
        signal.removeEventListener("abort", onAbort);
        if (error) reject(error); else resolve();
      };
      const finish = () => settle();
      const fail = () => settle(new Error("Playback failed during export."));
      const onAbort = () => settle(signal.reason);
      signal.addEventListener("abort", onAbort, { once: true });
      video.addEventListener("ended", finish, { once: true });
      video.addEventListener("error", fail, { once: true });
      // A native track can already have queued the next frame when the UI
      // clock reports the end. Stop on the last frame inside the interval.
      const cutoff = end - (direct ? Math.min(1 / fps, (end - start) / 2) : .001);
      if (options.trim) {
        const checkEnd = () => {
          const remaining = cutoff - video.currentTime;
          if (remaining <= 0 || video.ended) finish();
          else boundary = setTimeout(checkEnd, remaining * 1000);
        };
        checkEnd();
      }
      const step = () => {
        if (finished) return;
        if (signal.aborted) { onAbort(); return; }
        try {
          if (video.currentTime >= cutoff || video.ended) {
            finish();
            return;
          }
          if (!direct) drawTransformed(context, video, { crop, transform, width: dims.width, height: dims.height });
          options.onProgress?.({ fraction: Math.min(0.99, (video.currentTime - start) / (end - start)), message: "Capturing…" });
          const rvfc = (video as HTMLVideoElement & { requestVideoFrameCallback?: (cb: () => void) => number }).requestVideoFrameCallback;
          if (!options.trim && typeof rvfc === "function") rvfc.call(video, step);
          else requestAnimationFrame(step);
        } catch (error) { settle(error instanceof Error ? error : new Error("Frame capture failed.")); }
      };
      step();
    });
    signal.throwIfAborted();
    if (recorder.state !== "inactive") recorder.stop();
    const blob = await stopped;
    if (!blob.size) throw new Error("The encoder produced an empty file.");
    return { blob, mime: blob.type || mime, hasAudio };
  } finally {
    signal.removeEventListener("abort", abort);
    cleanup();
  }
}

export async function probeVideoBlob(blob: Blob, signal: AbortSignal): Promise<{ duration: number; width: number; height: number }> {
  const url = URL.createObjectURL(blob);
  const video = document.createElement("video");
  video.preload = "metadata";
  video.muted = true;
  try {
    await waitForMedia(video, "loadedmetadata", signal, () => { video.src = url; }, 15000);
    if (!video.videoWidth || !video.videoHeight || !Number.isFinite(video.duration) || video.duration <= 0) {
      throw new Error("The exported file could not be decoded for verification.");
    }
    return { duration: video.duration, width: video.videoWidth, height: video.videoHeight };
  } finally { releaseMedia(video, url); }
}

/* ---------------- GIF89a encoder ---------------- */

export interface GifFrame {
  width: number;
  height: number;
  indices: Uint8Array; // one palette index per pixel, row-major
  delayCs: number;     // delay in centiseconds
}

const GIF_PALETTE_SIZE = 256;

/** Map an 8-bit RGB triplet to a 3-3-2 quantized palette index (0–255). */
export function gifPaletteIndex(r: number, g: number, b: number): number {
  const r3 = r >> 5, g3 = g >> 5, b2 = b >> 6;
  return (r3 << 5) | (g3 << 2) | b2;
}

function expand3(v: number) { return (v << 5) | (v << 2) | (v >> 1); }
function expand2(v: number) { return (v << 6) | (v << 4) | (v << 2) | v; }

export function gifColorTable(): number[] {
  const table = new Array<number>(GIF_PALETTE_SIZE * 3).fill(0);
  for (let i = 0; i < GIF_PALETTE_SIZE; i++) {
    const b2 = i & 3, g3 = (i >> 2) & 7, r3 = i >> 5;
    table[i * 3] = expand3(r3);
    table[i * 3 + 1] = expand3(g3);
    table[i * 3 + 2] = expand2(b2);
  }
  return table;
}

function lzwEncode(indices: Uint8Array): Uint8Array {
  const minCodeSize = 8;
  const clear = 1 << minCodeSize;
  const eoi = clear + 1;
  const out: number[] = [];
  let codeSize = minCodeSize + 1;
  let dict = new Map<number, number>();
  let next = eoi + 1;
  let prev = -1;
  let bitBuffer = 0, bitCount = 0;
  const pushCode = (code: number, size: number) => {
    bitBuffer |= code << bitCount;
    bitCount += size;
    while (bitCount >= 8) { out.push(bitBuffer & 0xff); bitBuffer >>= 8; bitCount -= 8; }
  };
  const reset = () => { dict = new Map(); next = eoi + 1; codeSize = minCodeSize + 1; };
  // The decoder adds the previous phrase only after reading this code.
  // This also applies to the last phrase immediately before EOI.
  const emitPhrase = () => {
    pushCode(prev, codeSize);
    if (next === (1 << codeSize) && codeSize < 12) codeSize++;
  };
  pushCode(clear, codeSize);
  for (const pixel of indices) {
    if (prev === -1) { prev = pixel; continue; }
    const key = prev * 256 + pixel;
    const found = dict.get(key);
    if (found !== undefined) { prev = found; continue; }
    emitPhrase();
    dict.set(key, next++);
    if (next >= 4095) { pushCode(clear, codeSize); reset(); }
    prev = pixel;
  }
  if (prev !== -1) emitPhrase();
  pushCode(eoi, codeSize);
  if (bitCount > 0) out.push(bitBuffer & 0xff);
  return new Uint8Array(out);
}

export function encodeGif(frames: GifFrame[], loop = true): Blob {
  if (!frames.length || frames.length > GIF_MAX_FRAMES) throw new Error("Provide 1–" + GIF_MAX_FRAMES + " GIF frames.");
  const width = frames[0].width, height = frames[0].height;
  if (width < 1 || height < 1 || width > 2048 || height > 2048 || width * height > 2_000_000) {
    throw new Error("GIF dimensions must stay under 2 megapixels.");
  }
  if (frames.some((f) => f.width !== width || f.height !== height || f.indices.length !== width * height)) {
    throw new Error("All GIF frames must share the same dimensions.");
  }
  const bytes: number[] = [];
  const push = (...values: number[]) => bytes.push(...values);
  const push16 = (v: number) => push(v & 0xff, (v >> 8) & 0xff);
  // Header
  for (const ch of "GIF89a") push(ch.charCodeAt(0));
  push16(width); push16(height);
  push(0xf7, 0, 0); // GCT present, 8-bit color resolution, 256 entries
  for (const value of gifColorTable()) push(value);
  if (loop) {
    push(0x21, 0xff, 11);
    for (const ch of "NETSCAPE2.0") push(ch.charCodeAt(0));
    push(3, 1, 0, 0, 0); // loop forever
  }
  for (const frame of frames) {
    const delay = Math.max(2, Math.min(65535, Math.round(frame.delayCs)));
    push(0x21, 0xf9, 4, 0, delay & 0xff, (delay >> 8) & 0xff, 0, 0);
    push(0x2c);
    push16(0); push16(0); push16(width); push16(height);
    push(0);
    const compressed = lzwEncode(frame.indices);
    push(8);
    for (let offset = 0; offset < compressed.length; offset += 255) {
      const chunk = compressed.subarray(offset, Math.min(offset + 255, compressed.length));
      push(chunk.length);
      for (const byte of chunk) push(byte);
    }
    push(0);
  }
  push(0x3b);
  return new Blob([new Uint8Array(bytes)], { type: "image/gif" });
}

export interface GifExportOptions {
  start: number;
  end: number;
  fps: number;
  width: number;
  onProgress?: (fraction: number) => void;
}

export async function exportVideoGif(video: HTMLVideoElement, options: GifExportOptions, signal: AbortSignal): Promise<Blob> {
  if (!Number.isFinite(options.fps) || options.fps < 1 || options.fps > 15) throw new Error("GIF frame rate must be 1–15 fps.");
  const duration = options.end - options.start;
  if (!Number.isFinite(duration) || duration <= 0 || duration > GIF_MAX_SECONDS) {
    throw new Error("GIF segments are limited to " + GIF_MAX_SECONDS + " seconds.");
  }
  const frameCount = Math.min(GIF_MAX_FRAMES, Math.max(1, Math.round(duration * options.fps)));
  if (!Number.isInteger(options.width) || options.width < 16 || options.width > 640) {
    throw new Error("GIF width must be 16–640 pixels.");
  }
  const scale = options.width / video.videoWidth;
  const width = options.width;
  const height = Math.max(1, Math.round(video.videoHeight * scale));
  const { canvas, context } = createCanvas(width, height);
  const frames: GifFrame[] = [];
  const step = duration / frameCount;
  for (let index = 0; index < frameCount; index++) {
    signal.throwIfAborted();
    const time = options.start + index * step;
    await seekVideo(video, Math.min(time, video.duration - 0.001), signal);
    context.drawImage(video, 0, 0, width, height);
    const image = context.getImageData(0, 0, width, height);
    const indices = new Uint8Array(width * height);
    for (let p = 0; p < width * height; p++) {
      const o = p * 4;
      const alpha = image.data[o + 3] / 255;
      const r = Math.round(image.data[o] * alpha + 255 * (1 - alpha));
      const g = Math.round(image.data[o + 1] * alpha + 255 * (1 - alpha));
      const b = Math.round(image.data[o + 2] * alpha + 255 * (1 - alpha));
      indices[p] = gifPaletteIndex(r, g, b);
    }
    frames.push({ width, height, indices, delayCs: Math.round(100 / options.fps) });
    options.onProgress?.((index + 1) / frameCount);
  }
  signal.throwIfAborted();
  return encodeGif(frames);
}

export { canvasBlob };
