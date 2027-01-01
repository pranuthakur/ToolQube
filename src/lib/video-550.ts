import { createCanvas, releaseMedia, waitForMedia } from "./local-media";
import { decodeClipAudio, seekVideo, withLocalVideo } from "./local-video";
import { VIDEO_EXPORT_MAX_PIXELS, VIDEO_EXPORT_MAX_SECONDS } from "./video-450";

export const MAX_VIDEO_CLIPS = 6;
export const VIDEO_BATCH_LIMIT = 128 * 1024 * 1024;
const FPS = 30;

export type VideoSlice = { video: HTMLVideoElement; start: number; end: number };
type Painter = (context: CanvasRenderingContext2D, video: HTMLVideoElement, elapsed: number) => void;
type RecordOptions = {
  width: number; height: number; silent: boolean;
  mergePaint?: (ctx: CanvasRenderingContext2D, frame: VideoFrame) => void;
  fade?: { start: number; end: number };
  paint: Painter; progress?: (fraction: number) => void;
};
export type VideoOutput = { blob: Blob; duration: number; width: number; height: number; audio: boolean; extension: string };

function recorderMime(withAudio: boolean) {
  if (typeof MediaRecorder === "undefined" || typeof HTMLCanvasElement.prototype.captureStream !== "function") {
    throw new Error("This browser does not provide local video recording.");
  }
  const candidates = withAudio
    ? ["video/mp4;codecs=avc1.42001e,mp4a.40.2", "video/webm;codecs=vp8,opus", "video/webm"]
    : ["video/mp4;codecs=avc1.42001e", "video/webm;codecs=vp8", "video/webm"];
  const mime = candidates.find((candidate) => MediaRecorder.isTypeSupported(candidate));
  if (!mime) throw new Error(withAudio ? "Audio-capable video encoding is unavailable in this browser." : "No supported video encoder is available.");
  return mime;
}

export function videoSegments(times: string, duration: number) {
  const raw = times.trim().split(/[,\s]+/);
  if (!times.trim() || raw.length > 12 || raw.some((part) => !/^\d+(?:\.\d+)?$/.test(part))) {
    throw new Error("Enter 1–12 split timestamps in seconds, separated by spaces or commas.");
  }
  const boundaries = [0, ...raw.map(Number), duration];
  return boundaries.slice(0, -1).map((start, index) => {
    const end = boundaries[index + 1];
    if (end - start < 0.4) throw new Error("Timestamps must increase and leave at least 0.4 seconds in every segment.");
    return { start, end };
  });
}

export async function withVideoBatch<T>(files: File[], signal: AbortSignal, handle: (videos: HTMLVideoElement[]) => Promise<T>) {
  if (!files.length || files.length > MAX_VIDEO_CLIPS || files.reduce((sum, file) => sum + file.size, 0) > VIDEO_BATCH_LIMIT) {
    throw new Error("Choose up to six video files totaling at most 128 MiB.");
  }
  const videos: HTMLVideoElement[] = [];
  function next(index: number): Promise<T> {
    if (index === files.length) return handle(videos);
    return withLocalVideo(files[index], signal, (video) => { videos.push(video); return next(index + 1); });
  }
  return next(0);
}

export function paintFit(context: CanvasRenderingContext2D, video: HTMLVideoElement | VideoFrame, fit: string, padding: string) {
  const { width, height } = context.canvas;
  const w = "videoWidth" in video ? video.videoWidth : video.displayWidth;
  const h = "videoHeight" in video ? video.videoHeight : video.displayHeight;
  const ratio = fit === "Cover" ? Math.max(width / w, height / h) : Math.min(width / w, height / h);
  const drawWidth = w * ratio, drawHeight = h * ratio;
  context.fillStyle = padding;
  context.fillRect(0, 0, width, height);
  if (fit === "Stretch") context.drawImage(video, 0, 0, width, height);
  else context.drawImage(video, (width - drawWidth) / 2, (height - drawHeight) / 2, drawWidth, drawHeight);
}

export function sourceSize(video: HTMLVideoElement) {
  const scale = Math.min(1, 1920 / video.videoWidth, 1080 / video.videoHeight);
  return { width: Math.max(2, Math.floor(video.videoWidth * scale / 2) * 2), height: Math.max(2, Math.floor(video.videoHeight * scale / 2) * 2) };
}

function paintPlayback(slice: VideoSlice, signal: AbortSignal, draw: () => void) {
  const { video, start, end } = slice;
  return new Promise<void>((resolve, reject) => {
    if (signal.aborted) { reject(signal.reason); return; }
    let frame = 0;
    let finished = false;
    let boundary: ReturnType<typeof setTimeout> | undefined;
    const finish = (error?: unknown) => {
      if (finished) return;
      finished = true;
      cancelAnimationFrame(frame);
      clearTimeout(timeout);
      clearTimeout(boundary);
      signal.removeEventListener("abort", abort);
      video.removeEventListener("error", failure);
      video.removeEventListener("ended", ended);
      if (error) reject(error);
      else resolve();
    };
    const abort = () => finish(signal.reason);
    const failure = () => finish(new Error("Video playback failed during export."));
    const ended = () => finish();
    const timeout = setTimeout(() => finish(new Error("Playback stalled during video export.")), (end - start + 7) * 1000);
    video.addEventListener("error", failure, { once: true });
    video.addEventListener("ended", ended, { once: true });
    signal.addEventListener("abort", abort, { once: true });
    const checkBoundary = () => {
      if (finished) return;
      if (video.ended || video.currentTime >= end - 0.02) {
        try { draw(); } catch (error) { finish(error); return; }
        finish();
        return;
      }
      boundary = setTimeout(checkBoundary, 25);
    };
    boundary = setTimeout(checkBoundary, Math.max(0, (end - video.currentTime) / (video.playbackRate || 1)) * 1000);
    function tick() {
      try {
        draw();
        if (video.ended || video.currentTime >= end) finish();
        else frame = requestAnimationFrame(tick);
      } catch (error) { finish(error); }
    }
    tick();
  });
}

async function checkRecordedVideo(blob: Blob, signal: AbortSignal) {
  const video = document.createElement("video");
  const url = URL.createObjectURL(blob);
  video.preload = "auto";
  video.muted = true;
  try {
    await waitForMedia(video, "loadedmetadata", signal, () => { video.src = url; }, 10000);
    if (!Number.isFinite(video.duration)) {
      await waitForMedia(video, "seeked", signal, () => { video.currentTime = 1e8; }, 5000);
    }
    if (!Number.isFinite(video.duration) || video.duration <= 0 || !video.videoWidth || !video.videoHeight) throw new Error("The recorded video could not be verified.");
    return { duration: video.duration, width: video.videoWidth, height: video.videoHeight };
  } finally { releaseMedia(video, url); }
}

type AudioRouting = { context: AudioContext; target: MediaStreamAudioDestinationNode; gain: GainNode; carrier: ConstantSourceNode };
let recording = false;

function resumeAudio(context: AudioContext, signal: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    signal.throwIfAborted();
    const abort = () => finish(signal.reason);
    const timeout = setTimeout(() => finish(new Error("The browser did not start local audio capture.")), 4000);
    function finish(error?: unknown) {
      clearTimeout(timeout);
      signal.removeEventListener("abort", abort);
      if (error) reject(error);
      else resolve();
    }
    signal.addEventListener("abort", abort, { once: true });
    void context.resume().then(() => finish(), finish);
  });
}

// One session can record multiple files in order. Reuse sources for successive split
// segments because an element can be associated with a single media-element node.
export async function withVideoRecording<T>(silent: boolean, signal: AbortSignal, run: (record: (slices: VideoSlice[], settings: RecordOptions) => Promise<VideoOutput>) => Promise<T>) {
  if (recording) throw new Error("Finish the current video export first.");
  const mime = recorderMime(!silent);
  let routing: AudioRouting | undefined;
  const sources = new Set<HTMLVideoElement>();
  recording = true;
  try {
    if (!silent) {
      const context = new AudioContext({ latencyHint: "playback" });
      try {
        const target = context.createMediaStreamDestination();
        const gain = context.createGain();
        gain.connect(target);
        const carrier = context.createConstantSource();
        carrier.offset.value = 0;
        carrier.connect(target);
        carrier.start();
        routing = { context, target, gain, carrier };
        await resumeAudio(context, signal);
      } catch (error) {
        if (!routing) await context.close();
        throw error;
      }
    }
    signal.throwIfAborted();
    return await run((slices, settings) => recordTimeline(slices, settings, mime, routing, sources, signal));
  } finally {
    try {
      if (routing) {
        routing.carrier.stop();
        routing.carrier.disconnect();
        routing.target.stream.getTracks().forEach((track) => track.stop());
        await routing.context.close();
      }
    } finally { recording = false; }
  }
}

async function recordTimeline(slices: VideoSlice[], settings: RecordOptions, mime: string, audio: AudioRouting | undefined, sources: Set<HTMLVideoElement>, signal: AbortSignal): Promise<VideoOutput> {
  const duration = slices.reduce((sum, { start, end }) => sum + end - start, 0);
  if (!Number.isFinite(duration) || duration < 0.4 || duration > VIDEO_EXPORT_MAX_SECONDS || slices.some(({ video, start, end }) => start < 0 || end > video.duration || end - start < 0.4)) {
    throw new Error("Use valid clips of at least 0.4 seconds and a total duration of no more than 60 seconds.");
  }
  const { width, height } = settings;
  if (width < 2 || height < 2 || width > 1920 || height > 1080 || width * height > VIDEO_EXPORT_MAX_PIXELS || width % 2 || height % 2) {
    throw new Error("Use even output dimensions up to 1920 × 1080.");
  }
  signal.throwIfAborted();
  if (settings.mergePaint && mime.startsWith("video/webm")) {
    const { sourceTimeline } = await import("./source-timeline");
    const result = await sourceTimeline(slices, { ...settings, paint: settings.mergePaint }, signal);
    if (result) return result;
  }
  const { canvas, context } = createCanvas(width, height);
  const first = slices[0];
  const distinct = new Set(slices.map((slice) => slice.video));
  const buffers = new Map<HTMLVideoElement, AudioBuffer>();
  let playingAudio: AudioBufferSourceNode | undefined;
  let canvasStream: MediaStream | undefined;
  let recorder: MediaRecorder | undefined;
  let failure: Error | undefined;
  function cleanup() {
    playingAudio?.stop();
    playingAudio?.disconnect();
    for (const video of distinct) video.pause();
    if (recorder && recorder.state !== "inactive") {
      try { recorder.stop(); } catch { /* The encoder may already be stopping. */ }
    }
    canvasStream?.getTracks().forEach((track) => track.stop());
  }
  signal.addEventListener("abort", cleanup, { once: true });
  try {
    for (const slice of slices) await seekVideo(slice.video, slice.start, signal);
    if (audio) {
      audio.gain.gain.value = 1;
      for (const video of distinct) {
        // WebM merges can introduce discontinuities when each element's
        // playback clock is resampled into the live recording graph.
        if (distinct.size > 1 && mime.startsWith("video/webm") &&
            slices.every(s => s.start === 0 && s.end === s.video.duration)) {
          const buffer = await decodeClipAudio(video, audio.context, signal);
          if (buffer) {
            buffers.set(video, buffer);
            video.muted = true;
            continue;
          }
        }
        if (!sources.has(video)) {
          audio.context.createMediaElementSource(video).connect(audio.gain);
          sources.add(video);
        }
        video.muted = false;
      }
    }
    settings.paint(context, first.video, 0);
    canvasStream = canvas.captureStream(FPS);
    const stream = new MediaStream([...canvasStream.getVideoTracks(), ...(audio?.target.stream.getAudioTracks() ?? [])]);
    recorder = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 2_500_000, audioBitsPerSecond: 128_000 });
    const chunks: Blob[] = [];
    let bytes = 0;
    const completed = new Promise<Blob>((resolve) => {
      recorder!.onstop = () => resolve(new Blob(chunks, { type: recorder!.mimeType || mime }));
      recorder!.ondataavailable = ({ data }) => {
        bytes += data.size;
        if (bytes > 32 * 1024 * 1024) failure = new Error("Video exceeds the 32 MiB export limit.");
        else if (data.size) chunks.push(data);
      };
      recorder!.onerror = () => { failure = new Error("Video encoding failed."); };
    });
    let elapsed = 0;
    for (let i = 0; i < slices.length; i++) {
      const slice = slices[i];
      if (i > 0) await seekVideo(slice.video, slice.start, signal);
      signal.throwIfAborted();
      settings.paint(context, slice.video, elapsed);
      const playing = slice.video.play();
      if (i === 0) {
        recorder.start(250);
      }
      await playing;
      signal.throwIfAborted();
      const buffer = buffers.get(slice.video);
      if (audio && buffer) {
        playingAudio = audio.context.createBufferSource();
        playingAudio.buffer = buffer;
        playingAudio.connect(audio.gain);
        playingAudio.start(0, slice.start, slice.end - slice.start);
      }
      await paintPlayback(slice, signal, () => {
        if (failure) throw failure;
        const time = Math.min(duration, elapsed + Math.max(0, slice.video.currentTime - slice.start));
        if (audio && settings.fade) {
          audio.gain.gain.value = Math.min(1, settings.fade.start ? time / settings.fade.start : 1,
            settings.fade.end ? Math.max(0, duration - time) / settings.fade.end : 1);
        }
        settings.paint(context, slice.video, time);
        settings.progress?.(time / duration);
      });
      slice.video.pause();
      playingAudio?.stop();
      playingAudio?.disconnect();
      playingAudio = undefined;
      elapsed += slice.end - slice.start;
    }
    if (recorder.state !== "inactive") recorder.stop();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const blob = await Promise.race([completed, new Promise<never>((_resolve, reject) => {
      timer = setTimeout(() => reject(new Error("The recording could not be finalized.")), 8000);
    })]).finally(() => clearTimeout(timer));
    signal.throwIfAborted();
    if (failure || !blob.size) throw failure ?? new Error("The encoder returned no video.");
    const media = await checkRecordedVideo(blob, signal);
    if (media.width !== width || media.height !== height || Math.abs(media.duration - duration) > Math.max(0.45, duration * 0.04)) {
      throw new Error("Recorded " + media.width + " × " + media.height + " at " + media.duration.toFixed(2) +
        " s differs from requested " + width + " × " + height + " at " + duration.toFixed(2) + " s. Try a shorter input or lower resolution.");
    }
    return { blob, ...media, audio: Boolean(audio), extension: blob.type.startsWith("video/mp4") ? "mp4" : "webm" };
  } finally {
    signal.removeEventListener("abort", cleanup);
    cleanup();
  }
}
