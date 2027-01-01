/** Video processing extensions for Mission 500. A generalized realtime
 *  canvas-capture export pipeline shared by overlay, color, geometry and
 *  timeline tools. Codec support is feature-detected; audio preservation is
 *  explicit and disclosed. */

import { createCanvas, waitForMedia } from "./local-media";
import { decodeClipAudio, seekVideo } from "./local-video";
import { alignLoopRestarts } from "./video-loop-mp4";
import { encodeWavChannels } from "./audio-450";
import {
  probeVideoBlob, recordingMime, supportedVideoMime, supportsVideoExport, waitForPlaybackClock,
  VIDEO_EXPORT_MAX_SECONDS, VIDEO_EXPORT_MAX_PIXELS,
} from "./video-450";

export { probeVideoBlob, supportedVideoMime, supportsVideoExport, VIDEO_EXPORT_MAX_SECONDS };

export type FramePainter = (context: CanvasRenderingContext2D, video: HTMLVideoElement) => void;

export interface ProcessedExportOptions {
  start?: number;
  end?: number;
  width?: number;
  height?: number;
  playbackRate?: number;
  includeAudio?: boolean;
  loopCount?: number;
  freezeAt?: number | null; // when set, every output frame shows this timestamp
  wallClockSeconds?: number; // stop after N realtime seconds regardless of media position (freeze frames)
  onProgress?: (fraction: number, message: string) => void;
}

function even(value: number) { return Math.max(2, Math.round(value / 2) * 2); }

// Some unindexed A/V WebMs play normally but never finish a direct seek.
// Restart only a stalled speed export, before attaching capture tracks.
async function positionForSpeed(video: HTMLVideoElement, start: number, signal: AbortSignal, progress: ProcessedExportOptions["onProgress"]) {
  try {
    await seekVideo(video, start, signal);
    return;
  } catch (error) {
    signal.throwIfAborted();
    if (!video.seeking || video.error || start <= 0 || start > VIDEO_EXPORT_MAX_SECONDS ||
        typeof video.requestVideoFrameCallback !== "function") throw error;
  }
  progress?.(0, "Seek stalled. Reading frames from the start…");
  video.muted = true;
  await waitForMedia(video, "loadeddata", signal, () => video.load());
  signal.throwIfAborted();
  await new Promise<void>((resolve, reject) => {
    let frame = 0;
    const finish = (error?: unknown) => {
      clearTimeout(timer);
      video.cancelVideoFrameCallback(frame);
      video.pause();
      signal.removeEventListener("abort", abort);
      video.removeEventListener("error", fail);
      video.removeEventListener("ended", fail);
      if (error) reject(error);
      else resolve();
    };
    const abort = () => finish(signal.reason);
    const fail = () => finish(new Error("The requested start frame could not be reached."));
    const timer = setTimeout(fail, start * 1000 + 7000);
    signal.addEventListener("abort", abort, { once: true });
    video.addEventListener("error", fail);
    video.addEventListener("ended", fail);
    const inspect: VideoFrameRequestCallback = (_, { mediaTime }) => {
      if (mediaTime < start) frame = video.requestVideoFrameCallback(inspect);
      else if (mediaTime - start > 0.1 || Math.abs(video.currentTime - start) > 0.1) fail();
      else finish();
    };
    frame = video.requestVideoFrameCallback(inspect);
    video.play().catch(finish);
  });
}

export async function exportVideoProcessed(
  video: HTMLVideoElement,
  options: ProcessedExportOptions,
  paint: FramePainter,
  signal: AbortSignal,
): Promise<{ blob: Blob; mime: string; hasAudio: boolean; duration: number }> {
  const mime = supportedVideoMime();
  if (!mime) throw new Error("This browser cannot encode video locally. Try Chrome, Edge or Safari.");
  if (!supportsVideoExport()) throw new Error("Canvas video capture is unavailable in this browser.");

  const duration = video.duration;
  const start = options.start ?? 0;
  const end = options.end ?? Math.min(duration, VIDEO_EXPORT_MAX_SECONDS);
  if (!Number.isFinite(start) || !Number.isFinite(end) || start < 0 || end <= start || end > duration + 0.05) {
    throw new Error("Choose a valid start before end within the video duration.");
  }
  const rate = options.playbackRate ?? 1;
  if (!Number.isFinite(rate) || rate < 0.25 || rate > 4) throw new Error("Playback speed must be 0.25–4×.");
  const loopCount = options.loopCount ?? 1;
  if (!Number.isInteger(loopCount) || loopCount < 1 || loopCount > 20) throw new Error("Loop count must be 1–20.");
  const segmentLen = end - start;
  const mediaTotal = segmentLen * loopCount; // media seconds to cover
  const outputDuration = mediaTotal / rate;  // realtime seconds captured
  const effectiveOutput = options.wallClockSeconds ?? outputDuration;
  if (effectiveOutput > VIDEO_EXPORT_MAX_SECONDS) throw new Error("Exports are limited to " + VIDEO_EXPORT_MAX_SECONDS + " seconds of realtime capture.");

  let width = options.width ?? video.videoWidth;
  let height = options.height ?? video.videoHeight;
  if (!Number.isInteger(width) || !Number.isInteger(height) || width < 16 || height < 16 ||
      width > 1920 || height > 1080 || width * height > VIDEO_EXPORT_MAX_PIXELS) {
    throw new Error("Output dimensions must be 16–1920 px wide, 16–1080 px tall and under 2 megapixels.");
  }
  width = even(width); height = even(height);
  if (loopCount > 1 && rate === 1 && mime.startsWith("video/webm")) {
    const { sourceTimeline } = await import("./source-timeline");
    const clip = { video, start, end };
    const result = await sourceTimeline(Array(loopCount).fill(clip), {
      width, height, silent: options.includeAudio === false,
      paint: (ctx, frame) => ctx.drawImage(frame, 0, 0, width, height),
      progress: fraction => options.onProgress?.(fraction, "Encoding loop"),
    }, signal);
    if (result) return { blob: result.blob, mime: result.blob.type, duration: result.duration, hasAudio: result.audio };
  }

  const speed = options.playbackRate !== undefined && options.freezeAt == null;
  if (speed) await positionForSpeed(video, start, signal, options.onProgress);
  signal.throwIfAborted();
  const fps = 30;
  const { canvas, context } = createCanvas(width, height);
  // For custom WebM cuts the video presentation callback already paces
  // canvas updates. A separate capture timer can miss those updates.
  const presentedLoop = loopCount > 1 && mime.startsWith("video/webm") &&
    typeof video.requestVideoFrameCallback === "function";
  const canvasStream = presentedLoop ? canvas.captureStream() : canvas.captureStream(fps);
  const tracks: MediaStreamTrack[] = [...canvasStream.getVideoTracks()];
  let directLoop = false;
  let hasAudio = false;
  // Firefox can run a silent captured element at 1x even when playbackRate
  // says otherwise. Only skip capture on an explicit no-audio signal.
  const silent = speed && (video as HTMLVideoElement & { mozHasAudio?: boolean }).mozHasAudio === false;
  if (!silent && options.includeAudio !== false && typeof (video as HTMLVideoElement & { captureStream?: () => MediaStream }).captureStream === "function") {
    try {
      const mediaStream = (video as HTMLVideoElement & { captureStream: () => MediaStream }).captureStream();
      // Native video keeps moving even when JS cannot paint. WebM cuts
      // before EOF still need the canvas gate to exclude later frames.
      const fullWebmLoop = loopCount > 1 && end >= duration && mime.startsWith("video/webm");
      const pairedMp4 = (loopCount > 1 || speed) && mime.startsWith("video/mp4") &&
        mediaStream.getAudioTracks().length > 0;
      const sameSize = width === video.videoWidth && height === video.videoHeight;
      const sourceVideo = sameSize && (fullWebmLoop || pairedMp4) ? mediaStream.getVideoTracks()[0] : undefined;
      directLoop = loopCount > 1 && !!sourceVideo;
      if (sourceVideo) tracks.splice(0, tracks.length, sourceVideo);
      for (const track of mediaStream.getVideoTracks()) if (track !== sourceVideo) track.stop();
      for (const track of mediaStream.getAudioTracks()) { tracks.push(track); hasAudio = true; }
    } catch { hasAudio = false; }
  }
  const stream = new MediaStream(tracks);
  let audioClock: AudioContext | undefined;
  let loopAudio: AudioBufferSourceNode | undefined;
  let playAudio: ((last: boolean) => void) | undefined;
  let pauseAudio: (() => void) | undefined;
  let audioPosition: (() => number) | undefined;
  let audioFinished: Promise<void> | undefined;
  const delayedRestarts: number[] = [];
  // A video-only MP4 codec hint can select Opus with 80 ms of pre-skip
  // in Chromium. Keep the selected H.264 profile and request AAC-LC for
  // speed and loop exports when the browser can encode the pair.
  const aac = mime + ",mp4a.40.2";
  const mimeType = (speed || loopCount > 1) && hasAudio && mime.startsWith("video/mp4;codecs=avc1.") &&
    MediaRecorder.isTypeSupported(aac) ? aac : recordingMime(mime, hasAudio);
  const recorder = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 2_500_000 });
  const chunks: Blob[] = [];
  recorder.ondataavailable = (event) => { if (event.data.size) chunks.push(event.data); };
  const stopped = new Promise<Blob>((resolve, reject) => {
    recorder.onstop = () => resolve(new Blob(chunks, { type: recorder.mimeType || mime }));
    recorder.onerror = () => reject(new Error("Video encoding failed."));
  });

  const wasLooping = video.loop;
  const waitForClock = loopCount > 1 && hasAudio && mime.startsWith("video/mp4");
  const cleanup = () => {
    loopAudio?.stop();
    loopAudio?.disconnect();
    stream.getAudioTracks().forEach(track => track.stop());
    try { video.pause(); video.playbackRate = 1; video.loop = wasLooping; } catch { /* noop */ }
    for (const track of tracks) { try { track.stop(); } catch { /* ended */ } }
    try { canvasStream.getTracks().forEach((t) => t.stop()); } catch { /* noop */ }
  };
  const abort = () => { cleanup(); try { recorder.state !== "inactive" && recorder.stop(); } catch { /* noop */ } };
  signal.addEventListener("abort", abort, { once: true });

  try {
    signal.throwIfAborted();
    // A native MP4 audio track goes quiet if the main thread is busy at
    // EOF. Schedule complete passes on the audio clock before recording.
    if (directLoop && waitForClock && mimeType === aac && start === 0 && end === duration && rate === 1 &&
        typeof OfflineAudioContext !== "undefined" && typeof AudioContext !== "undefined") {
      const buffer = await decodeClipAudio(video, new OfflineAudioContext(2, 1, 48000), signal);
      if (buffer) {
        // Render locally without tying the capture clock to an output device.
        const clockOptions = { sampleRate: buffer.sampleRate, sinkId: { type: "none" } };
        audioClock = new AudioContext(clockOptions);
        await audioClock.resume();
        signal.throwIfAborted();
        const destination = audioClock.createMediaStreamDestination();
        const clock = audioClock;
        const carrier = clock.createConstantSource();
        carrier.offset.value = 0;
        carrier.connect(destination);
        carrier.start();
        // Preserve any original gap between the last sample and video EOF.
        const period = clock.createBuffer(buffer.numberOfChannels, Math.round(duration * buffer.sampleRate), buffer.sampleRate);
        for (let i = 0; i < buffer.numberOfChannels; i++) period.copyToChannel(buffer.getChannelData(i), i);
        let offset = 0, started = 0;
        audioPosition = () => offset + clock.currentTime - started;
        playAudio = (last) => {
          loopAudio = clock.createBufferSource();
          loopAudio.buffer = period;
          loopAudio.loop = true;
          loopAudio.connect(destination);
          started = clock.currentTime;
          const remaining = Math.max(0, outputDuration - offset);
          loopAudio.start(started, offset % period.duration, remaining);
          if (last) {
            // Drain two AAC-LC packets on the same sample clock, even if
            // the final media element event arrives late.
            audioFinished = new Promise<void>(resolve => {
              carrier.onended = () => {
                destination.stream.getAudioTracks()[0].stop();
                resolve();
              };
            });
            carrier.stop(started + remaining + 2 * 1024 / clock.sampleRate);
          }
        };
        pauseAudio = () => {
          offset += clock.currentTime - started;
          loopAudio?.stop();
          loopAudio?.disconnect();
        };
        stream.getAudioTracks().forEach(track => stream.removeTrack(track));
        stream.addTrack(destination.stream.getAudioTracks()[0]);
      }
    }
    const freezeAt = options.freezeAt ?? null;
    if (!speed) await seekVideo(video, freezeAt ?? start, signal);
    // A native capture track ends irreversibly at EOF. Keep playback
    // loopable until the final pass even if a scheduled cut runs late.
    if (loopCount > 1) video.loop = true;
    video.playbackRate = rate;
    video.muted = false;
    video.volume = 0;
    const paintOnPresentation = presentedLoop && !directLoop;
    if (paintOnPresentation) {
      // Paint the paused start frame and begin capture before playback so
      // the first emitted frame shows the requested start, not a late
      // playback frame.
      paint(context, video);
      recorder.start(250);
    }
    await video.play();
    if (waitForClock || paintOnPresentation) await waitForPlaybackClock(video, start, signal);
    signal.throwIfAborted();
    playAudio?.(false);
    if (!paintOnPresentation) recorder.start(250);
    const wallStart = performance.now();
    let lastTick = wallStart;
    options.onProgress?.(0, "Capturing…");

    await new Promise<void>((resolve, reject) => {
      let pass = 0;
      let finished = false;
      let wrapped = false;
      let boundary: ReturnType<typeof setTimeout> | undefined;
      let animation = 0;
      let presentation: number | undefined;
      const cancelTick = () => {
        cancelAnimationFrame(animation);
        if (presentation !== undefined) video.cancelVideoFrameCallback(presentation);
      };
      const onSeeking = () => { if (!transitioning) wrapped = true; };
      const teardown = () => {
        finished = true;
        clearTimeout(boundary);
        cancelTick();
        video.removeEventListener("seeking", onSeeking);
        video.removeEventListener("pause", onPause);
        clearTimeout(failsafe);
        video.removeEventListener("ended", onEnded);
        video.removeEventListener("error", onError);
        signal.removeEventListener("abort", onAbort);
      };
      const onAbort = () => { teardown(); reject(signal.reason); };
      signal.addEventListener("abort", onAbort, { once: true });
      // rVFC stops firing once the source ends — listen for ended/error too.
      let transitioning = false;
      // The frame-driven canvas track stops at the last paint while the
      // element's audio track runs until the recorder stops. Re-emit the
      // held frame so both tracks end together.
      const emitClosingFrame = async () => {
        context.save();
        context.globalCompositeOperation = "copy";
        context.drawImage(canvas, 0, 0);
        context.restore();
        await new Promise<void>((done) => {
          const timer = setTimeout(done, 100);
          requestAnimationFrame(() => requestAnimationFrame(() => { clearTimeout(timer); done(); }));
        });
      };
      // rVFC can stall for hundreds of ms after a seek while the media
      // clock keeps advancing. A paint watchdog keeps the frame-driven
      // canvas track dense enough that markers cannot drift.
      let watchdogClock = -1;
      const paintWatchdog = () => {
        if (finished) return;
        animation = requestAnimationFrame(paintWatchdog);
        if (transitioning) return;
        const t = video.currentTime;
        if (t !== watchdogClock) {
          watchdogClock = t;
          try { paint(context, video); } catch { /* the step loop reports capture errors */ }
        }
      };
      if (paintOnPresentation) animation = requestAnimationFrame(paintWatchdog);
      if (loopCount > 1) video.addEventListener("seeking", onSeeking);
      const onEnded = () => {
        if (transitioning) return;
        if (pass + 1 < loopCount) return; // The loop tick also runs at EOF.
        void (async () => {
          if (paintOnPresentation) await emitClosingFrame();
          if (!finished) { teardown(); resolve(); }
        })();
      };
      const onError = () => { teardown(); reject(new Error("Playback failed during export.")); };
      // This is a detached export source. Chromium can deliver a late pause
      // after the seek has finished and the recorder has already resumed.
      // Continue from the same position once per pass, never during a cut.
      let recoveredPass = -1;
      const onPause = () => {
        if (!pass || transitioning || finished || signal.aborted || !video.paused || video.ended ||
            recorder.state !== "recording") return;
        if (video.error || recoveredPass === pass) { onError(); return; }
        recoveredPass = pass;
        void video.play().catch(() => {
          if (!finished && !transitioning && pass === recoveredPass) onError();
        });
      };
      if (directLoop && waitForClock) video.addEventListener("pause", onPause);
      video.addEventListener("ended", onEnded, { once: true });
      video.addEventListener("error", onError, { once: true });
      // Failsafe: never let a stalled capture hang forever.
      const failsafe = setTimeout(() => { teardown(); reject(new Error("Video capture timed out.")); }, (effectiveOutput + 15) * 1000);
      const step = async (_now?: number, frame?: VideoFrameCallbackMetadata) => {
        if (finished) return;
        if (signal.aborted) { onAbort(); return; }
        try {
          const now = performance.now();
          const wallElapsed = (now - wallStart) / 1000;
          const late = now - lastTick > 2 * 1000 / fps;
          lastTick = now;
          const mediaElapsed = video.currentTime - start;
          if (loopCount > 1) {
            // A captured frame may already be queued. Stop within the
            // last frame and check the boundary independently of paint.
            // After a delayed wrap the last frame may already be presented
            // while currentTime still trails it. Do not hold it twice.
            const elapsed = frame && audioPosition && audioPosition() >= (pass + 1) * segmentLen
              ? Math.max(mediaElapsed, frame.mediaTime - start) : mediaElapsed;
            const remaining = segmentLen - Math.min(1 / fps, segmentLen / 2) - elapsed;
            // Native WebM can already contain the next pass while currentTime
            // still reports EOF. Let the element signal its automatic seek
            // before touching playback, even when the boundary timer is late.
            const nativeWrap = directLoop && mime.startsWith("video/webm") &&
              start === 0 && end >= duration && pass + 1 < loopCount;
            if (nativeWrap && remaining <= 0 && !wrapped && !video.ended) {
              animation = requestAnimationFrame(step);
              return;
            }
            // After a stall currentTime can still describe the previous
            // frame even though the presented image is beyond the cut.
            if (video.ended || wrapped || remaining <= 0 || (frame && frame.mediaTime >= end)) {
              transitioning = true;
              clearTimeout(boundary);
              boundary = undefined;
              // A native loop can already be recording the next pass when
              // a delayed boundary callback runs. Seeking again replays it.
              const alreadyRestarted = wrapped && directLoop && start === 0 &&
                end >= duration && (nativeWrap || video.currentTime < end);
              wrapped = false;
              try {
                if (pass + 1 === loopCount) {
                  if (audioFinished) {
                    stream.getVideoTracks()[0].stop();
                    await audioFinished;
                    teardown(); resolve(); return;
                  }
                  // At natural EOF the final video frame is already queued.
                  // Stop its track at the usual cut, but let the native audio
                  // finish before onEnded finalizes the MP4. Never drain past
                  // a user-selected end or wait on a track that already ended.
                  if (!loopAudio && directLoop && waitForClock && end >= duration && !video.ended &&
                      stream.getAudioTracks().some((track) => track.readyState === "live")) {
                    stream.getVideoTracks()[0].stop();
                    return;
                  }
                  if (paintOnPresentation) {
                    await emitClosingFrame();
                    if (finished || signal.aborted) return;
                  }
                  teardown(); resolve(); return;
                }
                if (audioPosition && late && audioPosition() > (pass + 1) * segmentLen) {
                  delayedRestarts.push((pass + 1) * segmentLen);
                }
                pass++;
                if ((recorder.state as string) === "inactive") { teardown(); reject(new Error("Video capture ended.")); return; }
                recorder.pause();
                video.pause();
                pauseAudio?.();
                video.loop = pass + 1 < loopCount;
                if (video.seeking) await waitForMedia(video, "seeked", signal, () => {});
                if (!alreadyRestarted) await seekVideo(video, start, signal);
                if (finished) return;
                if (!directLoop && !paintOnPresentation) paint(context, video);
                await video.play();
                if (paintOnPresentation) {
                  // Resume capture before the clock wait so the first frame
                  // of the new pass still shows the requested restart
                  // position instead of a late playback frame.
                  if (finished) return;
                  if ((recorder.state as string) === "inactive") { teardown(); reject(new Error("Video capture ended.")); return; }
                  recorder.resume();
                  paint(context, video);
                }
                if (waitForClock || paintOnPresentation) await waitForPlaybackClock(video, start, signal);
                if (finished) return;
                if ((recorder.state as string) === "inactive") { teardown(); reject(new Error("Video capture ended.")); return; }
                playAudio?.(pass + 1 === loopCount);
                if (!paintOnPresentation) recorder.resume();
              } finally {
                transitioning = false;
              }
            } else {
              // A boundary timer may check the clock, but must never submit
              // an unverified frame on the presentation-driven path.
              if (!directLoop && (!paintOnPresentation || frame)) paint(context, video);
              if (boundary === undefined) {
                boundary = setTimeout(() => {
                  boundary = undefined;
                  cancelTick();
                  void step();
                }, remaining * 1000);
              }
            }
            options.onProgress?.(Math.min(1, (pass * segmentLen + video.currentTime - start) / mediaTotal), "Capturing…");
            if (paintOnPresentation || (audioPosition && typeof video.requestVideoFrameCallback === "function")) presentation = video.requestVideoFrameCallback(step);
            else animation = requestAnimationFrame(step);
            return;
          }
          const done = wallElapsed >= effectiveOutput - 0.05 || video.ended
            || (!options.wallClockSeconds && mediaElapsed >= mediaTotal - 0.02);
          if (done) { teardown(); resolve(); return; }
          paint(context, video);
          options.onProgress?.(Math.min(0.99, wallElapsed / effectiveOutput), "Capturing…");
          // rVFC stalls once the source video ends; wall-clock captures use rAF.
          const rvfc = (video as HTMLVideoElement & { requestVideoFrameCallback?: (cb: () => void) => number }).requestVideoFrameCallback;
          if (!options.wallClockSeconds && typeof rvfc === "function") rvfc.call(video, step);
          else requestAnimationFrame(step);
        } catch (error) { teardown(); reject(error instanceof Error ? error : new Error("Frame capture failed.")); }
      };
      step();
    });
    signal.throwIfAborted();
    if (recorder.state !== "inactive") recorder.stop();
    const blob = await alignLoopRestarts(await stopped, delayedRestarts, fps);
    if (!blob.size) throw new Error("The encoder produced an empty file.");
    return { blob, mime: blob.type || mime, hasAudio, duration: options.wallClockSeconds ?? outputDuration };
  } finally {
    signal.removeEventListener("abort", abort);
    cleanup();
    await audioClock?.close();
  }
}

/** Extract the audio track of a video as a WAV via realtime capture + decode. */
export async function extractVideoAudio(video: HTMLVideoElement, signal: AbortSignal, start = 0, end?: number): Promise<{ blob: Blob; duration: number; hasAudio: boolean }> {
  const stop = end ?? video.duration;
  if (stop - start > VIDEO_EXPORT_MAX_SECONDS) throw new Error("Audio extraction is limited to " + VIDEO_EXPORT_MAX_SECONDS + " seconds.");
  const audioMimeCandidates = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4"];
  const audioMime = typeof MediaRecorder !== "undefined"
    ? audioMimeCandidates.find((m) => MediaRecorder.isTypeSupported(m)) ?? null
    : null;
  if (!audioMime) throw new Error("This browser cannot record audio locally.");

  const capture = (video as HTMLVideoElement & { captureStream?: () => MediaStream }).captureStream?.();
  if (!capture) throw new Error("Audio capture is not supported by this browser for video elements.");
  const audioTracks = capture.getAudioTracks();
  if (!audioTracks.length) return { blob: new Blob(), duration: 0, hasAudio: false };

  const stream = new MediaStream(audioTracks);
  const recorder = new MediaRecorder(stream, { mimeType: audioMime });
  const chunks: Blob[] = [];
  recorder.ondataavailable = (event) => { if (event.data.size) chunks.push(event.data); };
  const stopped = new Promise<Blob>((resolve) => { recorder.onstop = () => resolve(new Blob(chunks, { type: audioMime })); });
  const cleanup = () => { for (const t of audioTracks) { try { t.stop(); } catch { /* noop */ } } try { video.pause(); } catch { /* noop */ } };
  const abort = () => { cleanup(); try { recorder.state !== "inactive" && recorder.stop(); } catch { /* noop */ } };
  signal.addEventListener("abort", abort, { once: true });
  try {
    signal.throwIfAborted();
    await seekVideo(video, start, signal);
    video.muted = false;
    video.volume = 0;
    await video.play();
    recorder.start(250);
    await new Promise<void>((resolve, reject) => {
      const onAbort = () => reject(signal.reason);
      signal.addEventListener("abort", onAbort, { once: true });
      const check = () => {
        if (signal.aborted) { signal.removeEventListener("abort", onAbort); reject(signal.reason); return; }
        if (video.currentTime >= stop - 0.02 || video.ended) { signal.removeEventListener("abort", onAbort); resolve(); return; }
        requestAnimationFrame(check);
      };
      check();
    });
    if (recorder.state !== "inactive") recorder.stop();
    const recorded = await stopped;
    if (!recorded.size) throw new Error("No audio was captured — the video may not contain an audio track.");
    // Decode the recorded audio and re-encode as PCM WAV.
    const bytes = await recorded.arrayBuffer();
    signal.throwIfAborted();
    const Offline = window.OfflineAudioContext;
    const probe = new Offline(1, 1, 44100);
    const decoded = await probe.decodeAudioData(bytes);
    // Recorder packets and delayed animation ticks can extend beyond the
    // requested end. Bound the PCM itself, without padding short captures.
    const frames = Math.min(decoded.length, Math.round((stop - start) * decoded.sampleRate));
    const channels = Array.from({ length: decoded.numberOfChannels }, (_, i) => decoded.getChannelData(i).slice(0, frames));
    const wav = encodeWavChannels(channels.slice(0, 2), decoded.sampleRate);
    return { blob: wav, duration: frames / decoded.sampleRate, hasAudio: true };
  } finally {
    signal.removeEventListener("abort", abort);
    cleanup();
  }
}

/* ---------------- black frame detector ---------------- */

export interface BlackFrameReport {
  duration: number;
  samples: number;
  threshold: number;
  darkFrames: { time: number; luma: number }[];
  coverage: number; // fraction of sampled duration that is dark
}

export async function detectBlackFrames(video: HTMLVideoElement, signal: AbortSignal, options: { threshold?: number; maxSamples?: number } = {}): Promise<BlackFrameReport> {
  const threshold = options.threshold ?? 12; // mean luma 0–255
  const maxSamples = Math.min(240, Math.max(10, options.maxSamples ?? 120));
  const step = video.duration / maxSamples;
  const { canvas, context } = createCanvas(160, Math.max(2, Math.round((160 * video.videoHeight) / video.videoWidth / 2) * 2));
  const darkFrames: { time: number; luma: number }[] = [];
  let samples = 0;
  try {
    for (let t = 0; t < video.duration - 0.01 && samples < maxSamples; t += step) {
      signal.throwIfAborted();
      await seekVideo(video, t, signal);
      context.drawImage(video, 0, 0, canvas.width, canvas.height);
      const image = context.getImageData(0, 0, canvas.width, canvas.height).data;
      let sum = 0;
      for (let i = 0; i < image.length; i += 16) {
        sum += 0.299 * image[i] + 0.587 * image[i + 1] + 0.114 * image[i + 2];
      }
      const luma = sum / (image.length / 16);
      samples++;
      if (luma < threshold) darkFrames.push({ time: t, luma: Math.round(luma * 10) / 10 });
    }
  } finally {
    // canvas is garbage-collected; nothing else to release
  }
  const coverage = samples ? darkFrames.length / samples : 0;
  return { duration: video.duration, samples, threshold, darkFrames, coverage };
}

/* ---------------- frame painters ---------------- */

export function clearAndDraw(video: HTMLVideoElement, context: CanvasRenderingContext2D) {
  context.setTransform(1, 0, 0, 1, 0, 0);
  context.clearRect(0, 0, context.canvas.width, context.canvas.height);
  context.drawImage(video, 0, 0, context.canvas.width, context.canvas.height);
}

export function painterBrightnessContrast(brightness: number, contrast: number): FramePainter {
  return (context, video) => {
    context.save();
    context.filter = "brightness(" + brightness + ") contrast(" + contrast + ")";
    clearAndDraw(video, context);
    context.restore();
  };
}

export function painterSaturation(saturation: number): FramePainter {
  return (context, video) => {
    context.save();
    context.filter = "saturate(" + saturation + ")";
    clearAndDraw(video, context);
    context.restore();
  };
}

export function painterBlur(radiusPx: number, region?: { x: number; y: number; w: number; h: number }): FramePainter {
  const pad = Math.ceil(3 * radiusPx);
  let padded: ReturnType<typeof createCanvas> | undefined;
  return (context, video) => {
    const W = context.canvas.width, H = context.canvas.height;
    if (!region) {
      // Extend the outer pixels across the filter footprint. Transparent
      // samples outside the frame otherwise expose sharp edges underneath.
      const width = W + 2 * pad, height = H + 2 * pad;
      if (!padded || padded.canvas.width !== width || padded.canvas.height !== height) {
        padded = createCanvas(width, height);
      }
      const { canvas, context: buffer } = padded;
      buffer.drawImage(video, pad, pad, W, H);
      buffer.drawImage(canvas, pad, pad, 1, H, 0, pad, pad, H);
      buffer.drawImage(canvas, pad + W - 1, pad, 1, H, pad + W, pad, pad, H);
      buffer.drawImage(canvas, 0, pad, width, 1, 0, 0, width, pad);
      buffer.drawImage(canvas, 0, pad + H - 1, width, 1, 0, pad + H, width, pad);
      context.save();
      context.filter = "blur(" + radiusPx + "px)";
      context.drawImage(canvas, -pad, -pad);
      context.restore();
      return;
    }
    clearAndDraw(video, context);
    const sx = region.x * video.videoWidth, sy = region.y * video.videoHeight;
    const sw = region.w * video.videoWidth, sh = region.h * video.videoHeight;
    const dx = region.x * W, dy = region.y * H, dw = region.w * W, dh = region.h * H;
    context.save();
    context.beginPath();
    context.rect(dx, dy, dw, dh);
    context.clip();
    context.filter = "blur(" + radiusPx + "px)";
    context.drawImage(video, sx, sy, sw, sh, dx, dy, dw, dh);
    context.restore();
  };
}

export type WatermarkPosition = "top-left" | "top" | "top-right" | "left" | "center" | "right" | "bottom-left" | "bottom" | "bottom-right";

export function painterTextWatermark(options: {
  text: string; position: WatermarkPosition; opacity: number; fontSize: number; color: string;
}): FramePainter {
  return (context, video) => {
    clearAndDraw(video, context);
    const W = context.canvas.width, H = context.canvas.height;
    const scale = W / video.videoWidth;
    context.save();
    context.globalAlpha = Math.min(1, Math.max(0.05, options.opacity));
    context.fillStyle = options.color;
    context.font = "bold " + Math.round(options.fontSize * scale) + "px sans-serif";
    context.textBaseline = "middle";
    const margin = Math.round(24 * scale);
    const metrics = context.measureText(options.text);
    const tw = metrics.width, th = options.fontSize * scale * 1.2;
    const pos = {
      "top-left": [margin, margin], "top": [(W - tw) / 2, margin], "top-right": [W - margin - tw, margin],
      "left": [margin, H / 2], "center": [(W - tw) / 2, H / 2], "right": [W - margin - tw, H / 2],
      "bottom-left": [margin, H - margin], "bottom": [(W - tw) / 2, H - margin], "bottom-right": [W - margin - tw, H - margin],
    }[options.position];
    context.fillText(options.text, pos[0], pos[1] + th / 2);
    context.restore();
  };
}

export function painterImageWatermark(options: { image: ImageBitmap | HTMLImageElement; position: WatermarkPosition; opacity: number; widthRatio: number }): FramePainter {
  return (context, video) => {
    clearAndDraw(video, context);
    const W = context.canvas.width, H = context.canvas.height;
    const iw = W * options.widthRatio;
    const ih = iw * (options.image.height / options.image.width);
    const margin = Math.round(W * 0.03);
    const pos = {
      "top-left": [margin, margin], "top": [(W - iw) / 2, margin], "top-right": [W - margin - iw, margin],
      "left": [margin, (H - ih) / 2], "center": [(W - iw) / 2, (H - ih) / 2], "right": [W - margin - iw, (H - ih) / 2],
      "bottom-left": [margin, H - margin - ih], "bottom": [(W - iw) / 2, H - margin - ih], "bottom-right": [W - margin - iw, H - margin - ih],
    }[options.position];
    context.save();
    context.globalAlpha = Math.min(1, Math.max(0.05, options.opacity));
    context.drawImage(options.image, pos[0], pos[1], iw, ih);
    context.restore();
  };
}

export function painterFreezeFrame(frozen: HTMLCanvasElement): FramePainter {
  return (context) => {
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.clearRect(0, 0, context.canvas.width, context.canvas.height);
    context.drawImage(frozen, 0, 0, context.canvas.width, context.canvas.height);
  };
}

/* ---------- geometry helpers ---------- */

export function paddedDimensions(videoWidth: number, videoHeight: number, padding: number, border: number): { width: number; height: number } {
  if (!Number.isInteger(padding) || padding < 0 || padding > 400) throw new Error("Padding must be 0–400 px.");
  if (!Number.isInteger(border) || border < 0 || border > 100) throw new Error("Border must be 0–100 px.");
  const width = even(videoWidth + (padding + border) * 2);
  const height = even(videoHeight + (padding + border) * 2);
  if (width * height > VIDEO_EXPORT_MAX_PIXELS * 2) throw new Error("The padded output exceeds the size limit.");
  return { width, height };
}

export function painterBorderPadding(padding: number, border: number, color: string, borderColor: string): FramePainter {
  return (context, video) => {
    const W = context.canvas.width, H = context.canvas.height;
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.fillStyle = color;
    context.fillRect(0, 0, W, H);
    const inset = padding + border;
    context.drawImage(video, inset, inset, W - inset * 2, H - inset * 2);
    if (border > 0) {
      context.strokeStyle = borderColor;
      context.lineWidth = border;
      context.strokeRect(border / 2 + padding, border / 2 + padding, W - border - padding * 2, H - border - padding * 2);
    }
  };
}

export type AspectPreset = "16:9" | "9:16" | "1:1" | "4:5" | "4:3" | "original";
export const ASPECT_RATIOS: Record<Exclude<AspectPreset, "original">, number> = {
  "16:9": 16 / 9, "9:16": 9 / 16, "1:1": 1, "4:5": 4 / 5, "4:3": 4 / 3,
};

export type Align9 = "top-left" | "top" | "top-right" | "left" | "center" | "right" | "bottom-left" | "bottom" | "bottom-right";

export function aspectCanvas(target: AspectPreset, videoWidth: number, videoHeight: number, maxWidth = 1280, maxHeight = 720): { width: number; height: number } {
  const ratio = target === "original" ? videoWidth / videoHeight : ASPECT_RATIOS[target];
  // Base the canvas on the source resolution, capped by the export maximums —
  // small videos are not upscaled and large ones are downscaled.
  let width = Math.min(maxWidth, even(videoWidth));
  let height = width / ratio;
  if (height > maxHeight) { height = maxHeight; width = height * ratio; }
  if (width > maxWidth) width = maxWidth;
  return { width: even(width), height: even(height) };
}

const ALIGN_X: Record<string, number> = { left: 0, center: 0.5, right: 1 };
const ALIGN_Y: Record<string, number> = { top: 0, center: 0.5, bottom: 1 };

export function painterAspectRatio(mode: "fit" | "fill", align: Align9, bg: string): FramePainter {
  return (context, video) => {
    const W = context.canvas.width, H = context.canvas.height;
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.fillStyle = bg;
    context.fillRect(0, 0, W, H);
    // fit = whole frame inside the canvas; fill = cover with cropping.
    const scale = mode === "fit"
      ? Math.min(W / video.videoWidth, H / video.videoHeight)
      : Math.max(W / video.videoWidth, H / video.videoHeight);
    const dw = video.videoWidth * scale;
    const dh = video.videoHeight * scale;
    const [hKey, vKey] = align.includes("-") ? align.split("-") : ["center", "center"];
    const fx = ALIGN_X[hKey] ?? 0.5;
    const fy = ALIGN_Y[vKey] ?? 0.5;
    const dx = (W - dw) * fx;
    const dy = (H - dh) * fy;
    context.drawImage(video, dx, dy, dw, dh);
  };
}
