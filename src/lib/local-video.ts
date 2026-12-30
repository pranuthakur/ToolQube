import { canvasBlob, createCanvas, releaseMedia, waitForMedia } from "./local-media";

export const VIDEO_FILE_LIMIT = 128 * 1024 * 1024;
export const MAX_VIDEO_FRAMES = 24;

export async function withLocalVideo<T>(file: File, signal: AbortSignal, process: (video: HTMLVideoElement) => T | Promise<T>) {
  if (!file.size || file.size > VIDEO_FILE_LIMIT) throw new Error("Choose a non-empty video file up to 128 MiB.");
  const video = document.createElement("video");
  video.preload = "auto";
  video.muted = true;
  const url = URL.createObjectURL(file);
  try {
    await waitForMedia(video, "loadedmetadata", signal, () => { video.src = url; });
    if (!Number.isFinite(video.duration) || video.duration <= 0 || video.duration > 7200 || !video.videoWidth || !video.videoHeight ||
        video.videoWidth * video.videoHeight > 8_294_400) throw new Error("Use a video with a known duration up to two hours and resolution up to 8.3 megapixels.");
    return await process(video);
  } finally { releaseMedia(video, url); }
}

/** Decode a complete local clip only. Partial container decodes must keep
 * the media element path rather than silently losing later audio. */
export async function decodeClipAudio(video: HTMLVideoElement, context: BaseAudioContext, signal: AbortSignal) {
  if (!video.src.startsWith("blob:")) return;
  try {
    const bytes = await (await fetch(video.src, { signal })).arrayBuffer();
    const buffer = await context.decodeAudioData(bytes);
    signal.throwIfAborted();
    if (Math.abs(buffer.duration - video.duration) <= 0.05 && buffer.numberOfChannels <= 2) return buffer;
  } catch {
    signal.throwIfAborted();
  }
}

export function drawFrame(target: CanvasRenderingContext2D, video: HTMLVideoElement, x: number, y: number, width: number, height: number) {
  if (!target.canvas.width || !target.canvas.height) throw new Error("The output dimensions are invalid.");
  target.drawImage(video, x, y, width, height);
}

export async function seekVideo(video: HTMLVideoElement, time: number, signal: AbortSignal) {
  signal.throwIfAborted();
  if (!Number.isFinite(time) || time < 0 || time >= video.duration) throw new Error("Choose timestamps from zero to just before the video ends.");
  if (Math.abs(video.currentTime - time) > 0.000001) {
    await waitForMedia(video, "seeked", signal, () => { video.currentTime = time; });
  }
  if (video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA) await waitForMedia(video, "loadeddata", signal, () => {});
}

export function frameDimensions(video: HTMLVideoElement, maxWidth: number, maxHeight: number) {
  const scale = Math.min(1, maxWidth / video.videoWidth, maxHeight / video.videoHeight);
  return { width: Math.max(1, Math.round(video.videoWidth * scale)), height: Math.max(1, Math.round(video.videoHeight * scale)) };
}

export async function extractFrame(video: HTMLVideoElement, time: number, mime: string, signal: AbortSignal, maxWidth = 1920) {
  await seekVideo(video, time, signal);
  const { width, height } = frameDimensions(video, maxWidth, 1080);
  const { canvas, context } = createCanvas(width, height);
  drawFrame(context, video, 0, 0, width, height);
  return canvasBlob(canvas, mime);
}

export function inspectVideo(video: HTMLVideoElement, file: File) {
  const gcd = (a: number, b: number): number => b ? gcd(b, a % b) : a;
  const divisor = gcd(video.videoWidth, video.videoHeight);
  return {
    filename: file.name,
    durationSeconds: video.duration,
    width: video.videoWidth,
    height: video.videoHeight,
    aspectRatio: (video.videoWidth / divisor) + ":" + (video.videoHeight / divisor),
    sizeBytes: file.size,
    mimeType: file.type || null,
    lastModified: new Date(file.lastModified).toISOString(),
  };
}
