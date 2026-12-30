// Shared helpers for Phase 6B.6 audio/video deep functional tests.
import { expect, type Locator, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { gotoTool } from "./readiness";
import { liveTools } from "../src/lib/tools";

export const FIXTURES = join(dirname(__filename), "media-fixtures");
export const CORRECTED_FIXTURES = join(dirname(__filename), "media-fixtures-corrected");
export const fx = (name: string) => join(FIXTURES, name);
export const fxc = (name: string) => join(CORRECTED_FIXTURES, name);

export const click = (page: Page, name: string) => page.getByRole("button", { name, exact: true }).click();

/* ---------------- WAV parsing (Node side) ---------------- */

export interface WavData {
  format: number;
  channels: number;
  sampleRate: number;
  bits: number;
  frames: number;
  duration: number;
  /** normalized float samples per channel */
  channels_: Float32Array[];
  /** raw int samples per channel (for bit-depth checks) */
  ints: number[][];
}

export function parseWav(buf: Buffer): WavData {
  if (buf.length < 44 || buf.toString("ascii", 0, 4) !== "RIFF" || buf.toString("ascii", 8, 12) !== "WAVE") {
    throw new Error("not a RIFF/WAVE file");
  }
  let offset = 12, fmt: { format?: number; channels?: number; rate?: number; bits?: number; dataOffset?: number; dataSize?: number } = {};
  while (offset + 8 <= buf.length) {
    const id = buf.toString("ascii", offset, offset + 4);
    const size = buf.readUInt32LE(offset + 4);
    if (id === "fmt ") {
      fmt.format = buf.readUInt16LE(offset + 8);
      fmt.channels = buf.readUInt16LE(offset + 10);
      fmt.rate = buf.readUInt32LE(offset + 12);
      fmt.bits = buf.readUInt16LE(offset + 22);
    }
    if (id === "data") { fmt.dataOffset = offset + 8; fmt.dataSize = size; break; }
    offset += 8 + size + (size % 2);
  }
  if (!fmt.dataOffset || fmt.format !== 1 || !fmt.channels || !fmt.rate || !fmt.bits) {
    throw new Error("unsupported or malformed WAV");
  }
  const bytesPer = fmt.bits / 8;
  const blockAlign = fmt.channels * bytesPer;
  const frames = Math.floor((fmt.dataSize ?? 0) / blockAlign);
  const channels_: Float32Array[] = Array.from({ length: fmt.channels }, () => new Float32Array(frames));
  const ints: number[][] = Array.from({ length: fmt.channels }, () => []);
  const scale = fmt.bits === 8 ? 128 : fmt.bits === 16 ? 32768 : fmt.bits === 24 ? 8388608 : 2147483648;
  for (let f = 0; f < frames; f++) {
    for (let c = 0; c < fmt.channels; c++) {
      const off = fmt.dataOffset + f * blockAlign + c * bytesPer;
      let v: number;
      if (fmt.bits === 8) v = (buf.readUInt8(off) - 128) / 128;
      else if (fmt.bits === 16) v = buf.readInt16LE(off) / 32768;
      else if (fmt.bits === 24) v = buf.readIntLE(off, 3) / 8388608;
      else v = buf.readInt32LE(off) / 2147483648;
      channels_[c][f] = v;
      ints[c].push(Math.round(v * scale));
    }
  }
  return {
    format: fmt.format, channels: fmt.channels, sampleRate: fmt.rate, bits: fmt.bits,
    frames, duration: frames / fmt.rate, channels_, ints,
  };
}

export function rms(data: Float32Array, from = 0, to = data.length): number {
  let sum = 0, n = 0;
  for (let i = from; i < to; i++) { sum += data[i] * data[i]; n++; }
  return n ? Math.sqrt(sum / n) : 0;
}
export function peak(data: Float32Array): number {
  let p = 0;
  for (const v of data) p = Math.max(p, Math.abs(v));
  return p;
}
export function regionRms(wav: WavData, channel: number, startSec: number, endSec: number): number {
  const from = Math.floor(startSec * wav.sampleRate), to = Math.min(wav.frames, Math.ceil(endSec * wav.sampleRate));
  return rms(wav.channels_[channel], from, to);
}
export function meanAbsDiff(a: Float32Array, b: Float32Array, from = 0, to?: number): number {
  const n = Math.min(a.length, b.length, to ?? a.length);
  let sum = 0;
  for (let i = from; i < n; i++) sum += Math.abs(a[i] - b[i]);
  return n - from ? sum / (n - from) : 0;
}
export function maxAbsDiff(a: Float32Array, b: Float32Array, from = 0, to?: number): number {
  const n = Math.min(a.length, b.length, to ?? a.length);
  let m = 0;
  for (let i = from; i < n; i++) m = Math.max(m, Math.abs(a[i] - b[i]));
  return m;
}

/* ---------------- browser-side media probes ---------------- */

/** Probe duration/dimensions/audio-track of a media blob inside the page. */
export async function probeMedia(page: Page, bytes: Buffer, hint?: string) {
  return page.evaluate(async ({ b64, hint }) => {
    const raw = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
    const url = URL.createObjectURL(new Blob([raw], { type: hint ?? "" }));
    try {
      for (const tag of ["video", "audio"] as const) {
        const el = document.createElement(tag);
        el.preload = "auto";
        (el as HTMLMediaElement).muted = true;
        el.src = url;
        const meta = await new Promise<Record<string, unknown>>((resolve) => {
          el.addEventListener("loadedmetadata", () => resolve({ ok: true }), { once: true });
          el.addEventListener("error", () => resolve({ ok: false }), { once: true });
          setTimeout(() => resolve({ ok: false }), 10000);
        });
        if (!meta.ok) continue;
        const v = el as HTMLVideoElement;
        const out: Record<string, unknown> = {
          tag, duration: el.duration, width: v.videoWidth || 0, height: v.videoHeight || 0,
        };
        // audio track detection
        try {
          const anyEl = el as HTMLVideoElement & { captureStream?: () => MediaStream; mozCaptureStream?: () => MediaStream; audioTracks?: { length: number }; webkitAudioDecodedByteCount?: number };
          if (typeof anyEl.captureStream === "function" || typeof anyEl.mozCaptureStream === "function") {
            await el.play().catch(() => {});
            await new Promise((r) => setTimeout(r, 250));
            const stream = (anyEl.captureStream ?? anyEl.mozCaptureStream)!.call(el);
            out.audioTracks = stream.getAudioTracks().length;
            stream.getTracks().forEach((t) => t.stop());
            el.pause();
          } else if (anyEl.audioTracks) {
            out.audioTracks = anyEl.audioTracks.length;
          } else if (typeof anyEl.webkitAudioDecodedByteCount === "number") {
            out.audioTracks = anyEl.webkitAudioDecodedByteCount > 0 ? 1 : 0;
          } else out.audioTracks = null;
        } catch { out.audioTracks = null; }
        URL.revokeObjectURL(url);
        return out;
      }
      return { error: "undecodable" };
    } finally { /* url revoked on success paths */ }
  }, { b64: bytes.toString("base64"), hint });
}

/** Use the closest presentation timestamp bracketing the target. A completed WebM
 * seek can still expose the first or last frame when drawn in Firefox. */
export async function sampleFrame(page: Page, bytes: Buffer, seconds: number, maxW = 160, hint = "video/webm", playbackRate: 1 | 0.5 = 1) {
  const result = await page.evaluate(async ({ b64, seconds, maxW, hint, playbackRate }) => {
    const raw = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
    const url = URL.createObjectURL(new Blob([raw], { type: hint }));
    const video = document.createElement("video");
    video.muted = true;
    let callback = 0, timer = 0;
    try {
      if (typeof video.requestVideoFrameCallback !== "function") throw new Error("Presented-frame timestamps unavailable");
      const canvas = document.createElement("canvas");
      const ctx = canvas.getContext("2d")!;
      const mediaTime = await new Promise<number>((resolve, reject) => {
        timer = window.setTimeout(() => reject(new Error("Sequential decode timed out")), 15000);
        video.onerror = () => reject(new Error(video.error?.message || "Decode error"));
        // MediaRecorder emits variable-rate frames. Keep the preceding sample
        // until the next presentation, then choose strictly by timestamp.
        // Bound error to one interval of the slowest fixture (15 fps).
        let closest: number | undefined;
        const complete = () => {
          if (closest === undefined) reject(new Error("No presented frame within 1/15 s of " + seconds));
          else resolve(closest);
        };
        video.onended = complete;
        const inspect: VideoFrameRequestCallback = (_, { mediaTime }) => {
          const delta = Math.abs(mediaTime - seconds);
          if (delta <= 1 / 15 && (closest === undefined || delta < Math.abs(closest - seconds))) {
            const scale = Math.min(1, maxW / video.videoWidth);
            canvas.width = Math.round(video.videoWidth * scale);
            canvas.height = Math.round(video.videoHeight * scale);
            ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
            closest = mediaTime;
          }
          if (mediaTime >= seconds) complete();
          else callback = video.requestVideoFrameCallback(inspect);
        };
        video.src = url;
        video.playbackRate = playbackRate;
        callback = video.requestVideoFrameCallback(inspect);
        video.play().catch(reject);
      });
      const { width: w, height: h } = canvas;
      const data = ctx.getImageData(0, 0, w, h).data;
      let bin = "";
      for (let i = 0; i < data.length; i += 0x8000) bin += String.fromCharCode(...data.subarray(i, i + 0x8000));
      return { w, h, mediaTime, duration: video.duration, videoWidth: video.videoWidth, videoHeight: video.videoHeight, rgba: btoa(bin) };
    } finally {
      clearTimeout(timer);
      video.cancelVideoFrameCallback?.(callback);
      video.onerror = video.onended = null;
      video.pause();
      video.removeAttribute("src");
      video.load();
      URL.revokeObjectURL(url);
    }
  }, { b64: bytes.toString("base64"), seconds, maxW, hint, playbackRate });
  console.log("Presented frame", { seconds, mediaTime: result.mediaTime, bytes: bytes.length });
  return result;
}

/** Decode the exact local preview bytes with the same presentation checks.
 * Keep the app player paused and independent of diagnostic playback. */
export async function samplePreview(page: Page, preview: Locator, seconds: number) {
  const { bytes, type } = await preview.evaluate(async (element) => {
    const url = (element as HTMLVideoElement).src;
    if (!url.startsWith("blob:")) throw new Error("Expected local video preview");
    const blob = await (await fetch(url)).blob();
    return { bytes: Array.from(new Uint8Array(await blob.arrayBuffer())), type: blob.type };
  });
  return sampleFrame(page, Buffer.from(bytes), seconds, Infinity, type);
}

export interface FrameSample { w: number; h: number; rgba: Buffer }
export function frameFromSample(sample: { w: number; h: number; rgba: string } | { error: string }): FrameSample {
  if ("error" in sample) throw new Error("frame sampling failed: " + sample.error);
  return { w: sample.w, h: sample.h, rgba: Buffer.from(sample.rgba, "base64") };
}

/** Decode an image blob (PNG/JPEG/GIF first frame) inside the page and return
 *  RGBA pixels scaled to at most ~800px on the long edge. */
export async function sampleImage(page: Page, bytes: Buffer) {
  return page.evaluate(async (b64) => {
    const raw = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
    const blob = new Blob([raw]);
    let bmp: ImageBitmap | HTMLImageElement;
    try {
      bmp = await createImageBitmap(blob);
    } catch {
      // Chromium's createImageBitmap rejects GIF; decode via <img> instead.
      const img = new Image();
      const url = URL.createObjectURL(blob);
      try {
        await new Promise<void>((resolve, reject) => {
          img.onload = () => resolve();
          img.onerror = () => reject(new Error("image decode failed"));
          img.src = url;
        });
      } finally { URL.revokeObjectURL(url); }
      bmp = img;
    }
    const w0 = bmp.width, h0 = bmp.height;
    const scale = Math.min(1, 800 / Math.max(w0, h0));
    const w = Math.max(1, Math.round(w0 * scale));
    const h = Math.max(1, Math.round(h0 * scale));
    const canvas = document.createElement("canvas");
    canvas.width = w; canvas.height = h;
    const ctx = canvas.getContext("2d")!;
    ctx.drawImage(bmp, 0, 0, w, h);
    if (bmp instanceof ImageBitmap) bmp.close();
    const data = ctx.getImageData(0, 0, w, h).data;
    let bin = "";
    for (let i = 0; i < data.length; i += 0x8000) bin += String.fromCharCode(...data.subarray(i, i + 0x8000));
    return { w, h, rgba: btoa(bin) };
  }, bytes.toString("base64"));
}

/* ---------------- GIF89a parsing (Node side) ---------------- */

export interface GifInfo {
  width: number; height: number; frames: number;
  /** total animation duration in seconds (sum of frame delays) */
  durationSec: number; loop: boolean;
}

export function parseGif(buf: Buffer): GifInfo {
  const sig = buf.toString("ascii", 0, 6);
  if (sig !== "GIF87a" && sig !== "GIF89a") throw new Error("not a GIF file");
  const width = buf.readUInt16LE(6), height = buf.readUInt16LE(8);
  const packed = buf[10];
  let offset = 13;
  if (packed & 0x80) offset += 3 * (2 ** ((packed & 0x07) + 1)); // global color table
  let frames = 0, delayCs = 0, loop = false;
  const skipSubBlocks = () => { while (buf[offset]) offset += 1 + buf[offset]; offset++; };
  while (offset < buf.length) {
    const b = buf[offset];
    if (b === 0x3b) break; // trailer
    if (b === 0x21) { // extension
      const label = buf[offset + 1];
      if (label === 0xff && buf.toString("ascii", offset + 3, offset + 14) === "NETSCAPE2.0") loop = true;
      if (label === 0xf9) delayCs += buf.readUInt16LE(offset + 4);
      offset += 2;
      skipSubBlocks();
      continue;
    }
    if (b === 0x2c) { // image descriptor
      frames++;
      offset += 10;
      offset++; // LZW min code size
      skipSubBlocks();
      continue;
    }
    break; // plaintext or unknown block
  }
  return { width, height, frames, durationSec: delayCs / 100, loop };
}
export function px(frame: FrameSample, x: number, y: number): [number, number, number] {
  const i = (Math.min(frame.h - 1, Math.max(0, y)) * frame.w + Math.min(frame.w - 1, Math.max(0, x))) * 4;
  return [frame.rgba[i], frame.rgba[i + 1], frame.rgba[i + 2]];
}
export function regionMean(frame: FrameSample, x0: number, y0: number, x1: number, y1: number): [number, number, number] {
  let r = 0, g = 0, b = 0, n = 0;
  for (let y = Math.max(0, y0); y < Math.min(frame.h, y1); y++) {
    for (let x = Math.max(0, x0); x < Math.min(frame.w, x1); x++) {
      const [pr, pg, pb] = px(frame, x, y);
      r += pr; g += pg; b += pb; n++;
    }
  }
  return n ? [r / n, g / n, b / n] : [0, 0, 0];
}
export function frameLuma(frame: FrameSample): number {
  let sum = 0, n = 0;
  for (let i = 0; i < frame.rgba.length; i += 4) {
    sum += 0.2126 * frame.rgba[i] + 0.7152 * frame.rgba[i + 1] + 0.0722 * frame.rgba[i + 2];
    n++;
  }
  return n ? sum / n : 0;
}
/** mean absolute horizontal gradient (detail measure) */
export function gradientEnergy(frame: FrameSample): number {
  let sum = 0, n = 0;
  for (let y = 0; y < frame.h; y++) {
    for (let x = 1; x < frame.w; x++) {
      const i = (y * frame.w + x) * 4, j = i - 4;
      sum += Math.abs(frame.rgba[i] - frame.rgba[j]) + Math.abs(frame.rgba[i + 1] - frame.rgba[j + 1]) + Math.abs(frame.rgba[i + 2] - frame.rgba[j + 2]);
      n++;
    }
  }
  return n ? sum / n : 0;
}

/* ---------------- download helpers ---------------- */

type DlInfo = { url: string; name: string } | null;
const dlState = (page: Page) =>
  page.evaluate(() => Reflect.get(window, "__tqDl") as DlInfo);

/** Click a download button and return {name, bytes} of the exact blob.
 *  Uses the __tqDl capture installed by the `open` fixture (a[download] click
 *  listener) plus an in-page blob fetch — deterministic even when the browser
 *  download pipeline stalls. */
export async function downloadBytes(page: Page, locator?: Locator): Promise<{ name: string; bytes: Buffer }> {
  const target = locator ?? page.getByTestId("result-download").first();
  await page.evaluate(() => Reflect.set(window, "__tqDl", null));
  await expect(target).toBeVisible({ timeout: 30000 });
  await target.click();
  await expect
    .poll(async () => (await dlState(page))?.name ?? null, { timeout: 15000 })
    .not.toBeNull();
  const info = (await dlState(page))!;
  const b64 = await page.evaluate(async (url: string) => {
    const res = await fetch(url);
    const bytes = new Uint8Array(await res.arrayBuffer());
    let bin = "";
    for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    return btoa(bin);
  }, info.url);
  return { name: info.name, bytes: Buffer.from(b64, "base64") };
}

/* ---------------- page interaction helpers ---------------- */

export async function openTool(page: Page, slug: string) {
  const response = await gotoTool(page, slug);
  expect(response?.status()).toBe(200);
  await expect(page.locator("h1").first()).toContainText(liveTools().find((t) => t.slug === slug)!.title);
  return page.locator("[data-tool-ready=true]");
}

export function fileInput(page: Page) {
  return page.locator('input[type="file"]').first();
}

/** Upload files and wait until the tool reports decoded media or an error. */
export async function upload(page: Page, files: string | string[]) {
  const list = Array.isArray(files) ? files : [files];
  await fileInput(page).setInputFiles(list.map((f) => ({ name: f.split(/[\\/]/).pop()!, mimeType: guessMime(f), buffer: readFileSync(f) })));
}
function guessMime(p: string): string {
  if (p.endsWith(".wav")) return "audio/wav";
  if (p.endsWith(".mp3")) return "audio/mpeg";
  if (p.endsWith(".m4a")) return "audio/mp4";
  if (p.endsWith(".webm")) return p.includes("audio") || p.startsWith("tone") ? "audio/webm" : "video/webm";
  if (p.endsWith(".mp4")) return "video/mp4";
  if (/\.(png|jpe?g|webp)$/.test(p)) return "image/" + (p.endsWith(".png") ? "png" : p.endsWith(".webp") ? "webp" : "jpeg");
  return "application/octet-stream";
}

/** Wait for a tool's primary action button to appear (means input decoded/ready). */
export async function waitAction(page: Page, name: string, timeout = 30000) {
  await expect(page.getByRole("button", { name, exact: true })).toBeVisible({ timeout });
}

/** Count currently playing media elements and object URLs (cleanup probe). */
export async function mediaAudit(page: Page) {
  return page.evaluate(() => {
    const videos = Array.from(document.querySelectorAll("video"));
    const audios = Array.from(document.querySelectorAll("audio"));
    return {
      videos: videos.length,
      audios: audios.length,
      playing: [...videos, ...audios].filter((m) => !(m as HTMLMediaElement).paused).length,
      srcs: [...videos, ...audios].map((m) => (m as HTMLMediaElement).src).filter(Boolean),
    };
  });
}
