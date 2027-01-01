import { createCanvas } from "./local-media";
import { decodeClipAudio } from "./local-video";
import { readWebM, sampleFrames, type WebMSource } from "./webm-source";
import { muxWebM, type Packet, type Sound } from "./timeline-webm";

type Clip = { video: HTMLVideoElement; start: number; end: number };
type Settings = {
  width: number; height: number; silent: boolean;
  paint: (ctx: CanvasRenderingContext2D, video: VideoFrame) => void;
  progress?: (fraction: number) => void;
};

const audioConfig = { codec: "opus", numberOfChannels: 2, sampleRate: 48000, bitrate: 128000 };
function bytes(chunk: EncodedVideoChunk | EncodedAudioChunk) {
  const data = new Uint8Array(chunk.byteLength);
  chunk.copyTo(data);
  return data;
}

// Submit a single continuous stream. Opus pre-skip applies once, not at each cut.
async function encodeSound(clips: Clip[], buffers: Map<HTMLVideoElement, AudioBuffer>,
  sources: Map<HTMLVideoElement, WebMSource>, seconds: number, signal: AbortSignal): Promise<Sound> {
  const samples = Math.round(seconds * 48000);
  const planes = [new Float32Array(samples), new Float32Array(samples)];
  let time = 0;
  for (const { video, start, end } of clips) {
    const offset = Math.round(time * 48000);
    time += end - start;
    const count = Math.round(time * 48000) - offset;
    const source = buffers.get(video);
    if (!source) continue; // Explicitly silent source within a mixed timeline.
    const first = Math.round((start - sources.get(video)!.audioStart) * 48000);
    const gap = Math.max(0, -first);
    if (gap < count) planes.forEach((plane, i) => plane.set(source.getChannelData(i % source.numberOfChannels)
      .subarray(first + gap, first + count), offset + gap));
  }
  let header: Uint8Array<ArrayBuffer> | undefined, failure: DOMException | undefined;
  const packets: Packet[] = [];
  const encoder = new AudioEncoder({
    error: error => { failure = error; },
    output(chunk, metadata) {
      const description = metadata?.decoderConfig?.description;
      if (description) {
        header = ArrayBuffer.isView(description)
          ? new Uint8Array(description.buffer, description.byteOffset, description.byteLength).slice()
          : new Uint8Array(description).slice();
      }
      if (chunk.duration !== 20000) failure = new DOMException("Unexpected Opus frame duration.");
      packets.push({ ms: packets.length * 20, data: bytes(chunk), key: true });
    },
  });
  try {
    encoder.configure(audioConfig);
    for (let first = 0; first < samples; first += 960) {
      signal.throwIfAborted();
      const data = new Float32Array(1920);
      planes.forEach((plane, i) => data.set(plane.subarray(first, first + 960), i * 960));
      const frame = new AudioData({ data, format: "f32-planar", numberOfChannels: 2,
        sampleRate: 48000, numberOfFrames: 960, timestamp: first / 48 * 1000 });
      try { encoder.encode(frame); } finally { frame.close(); }
      while (encoder.encodeQueueSize > 32) {
        await new Promise(resolve => setTimeout(resolve, 0));
        signal.throwIfAborted();
        if (failure) throw failure;
      }
    }
    await encoder.flush();
    if (failure) throw failure;
    if (!header || header.length < 19 || new TextDecoder().decode(header.slice(0, 8)) !== "OpusHead") {
      throw new Error("Missing Opus timing information.");
    }
    return { header, samples, packets };
  } finally { if (encoder.state !== "closed") encoder.close(); }
}

// Capability or source incompatibility returns before encoding. Once encoding
// begins, propagate errors and cancellation instead of retrying a different path.
export async function sourceTimeline(clips: Clip[], settings: Settings, signal: AbortSignal) {
  const { width, height, silent } = settings;
  const config: VideoEncoderConfig = { codec: "vp8", width, height, bitrate: 2500000,
    framerate: 30, latencyMode: "quality" };
  if (typeof VideoDecoder === "undefined" || typeof VideoEncoder === "undefined" || typeof VideoFrame === "undefined" ||
      !await VideoEncoder.isConfigSupported(config).then(r => r.supported).catch(() => false)) return;
  const buffers = new Map<HTMLVideoElement, AudioBuffer>();
  const sources = new Map<HTMLVideoElement, WebMSource>();
  for (const video of new Set(clips.map(c => c.video))) {
    const source = await readWebM(video, signal);
    if (!source) return;
    sources.set(video, source);
  }
  if (!silent) {
    if (typeof AudioEncoder === "undefined" || typeof AudioData === "undefined" ||
        typeof OfflineAudioContext === "undefined" ||
        !await AudioEncoder.isConfigSupported(audioConfig).then(r => r.supported).catch(() => false)) return;
    const offline = new OfflineAudioContext(2, 1, 48000);
    for (const [video, source] of sources) {
      if (!source.audio) continue;
      const buffer = await decodeClipAudio(video, offline, signal);
      if (!buffer) return;
      buffers.set(video, buffer);
    }
  }
  signal.throwIfAborted();
  const duration = clips.reduce((s, c) => s + (c.end - c.start), 0);
  const { canvas, context } = createCanvas(width, height);
  const packets: Packet[] = [];
  let failure: DOMException | undefined;
  const encoder = new VideoEncoder({
    error: error => { failure = error; },
    output: chunk => packets.push({ ms: Math.round(chunk.timestamp / 1000),
      data: bytes(chunk), key: chunk.type === "key" }),
  });
  try {
    encoder.configure(config);
    let time = 0;
    // Encode one independently decodable pass per source range. Reuse the
    // entire keyframe-led sequence for repeats, never a held boundary frame.
    const video: Packet[] = [];
    const cache = new Map<Clip, Packet[]>();
    for (const clip of clips) {
      const { start, end, video: source } = clip;
      const length = end - start;
      let pass = cache.get(clip);
      if (!pass) {
        source.pause();
        const count = Math.max(1, Math.ceil(length * 30 - 1e-6));
        const from = packets.length;
        await sampleFrames(sources.get(source)!, start, end, count, signal, async (decoded, i) => {
          const local = i / 30;
          signal.throwIfAborted();
          settings.paint(context, decoded);
          const frame = new VideoFrame(canvas, { timestamp: Math.round((time + local) * 1e6),
            duration: Math.round((i === count - 1 ? length - local : 1 / 30) * 1e6) });
          try { encoder.encode(frame, { keyFrame: i % 60 === 0 }); } finally { frame.close(); }
          if (encoder.encodeQueueSize > 8) await encoder.flush();
          if (failure) throw failure;
          settings.progress?.((time + local) / duration);
        });
        await encoder.flush();
        if (failure) throw failure;
        pass = packets.slice(from);
        if (pass.length !== count || !pass[0].key ||
            pass.some((frame, i) => frame.ms !== Math.round(Math.round((time + i / 30) * 1e6) / 1000))) {
          throw new Error("Incomplete or out-of-order video encoding.");
        }
        cache.set(clip, pass);
      }
      for (const [i, packet] of pass.entries()) {
        video.push({ ...packet, ms: Math.round((time + i / 30) * 1000) });
      }
      time += length;
    }
    signal.throwIfAborted();
    const sound = buffers.size ? await encodeSound(clips, buffers, sources, duration, signal) : undefined;
    signal.throwIfAborted();
    const blob = muxWebM(video, width, height, duration, sound);
    return { blob, duration, width, height, audio: !!sound, extension: "webm" };
  } finally {
    if (encoder.state !== "closed") encoder.close();
    canvas.width = canvas.height = 0;
  }
}
