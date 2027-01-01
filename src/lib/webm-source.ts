// Narrow WebM reader for timestamped VP8/VP9. Unsupported tracks, transforms,
// lacing and layouts go through the existing browser playback pipeline.
type Part = { id: number; data: Uint8Array<ArrayBuffer> };

function vint(data: Uint8Array, pos: number, keepMarker = false) {
  const length = Math.clz32(data[pos]) - 23;
  if (length > 8 || pos + length > data.length) throw new Error("Invalid EBML length.");
  const mask = 0xff >> length;
  let value = keepMarker ? data[pos] : data[pos] & mask;
  let unknown = value === mask;
  for (let i = 1; i < length; i++) {
    value = value * 256 + data[pos + i];
    unknown &&= data[pos + i] === 255;
  }
  return { length, value, unknown };
}

function* parts(data: Part["data"], insideCluster = false): Generator<Part> {
  for (let i = 0; i < data.length;) {
    const tag = vint(data, i, true);
    i += tag.length;
    const size = vint(data, i);
    i += size.length;
    // A following cluster terminates an unknown-size cluster at the same level.
    if (insideCluster && tag.value === 0x1f43b675 && size.unknown) continue;
    const end = size.unknown ? data.length : i + size.value;
    if (end > data.length || (size.unknown && tag.value !== 0x18538067 && tag.value !== 0x1f43b675)) {
      throw new Error("Unsupported WebM element.");
    }
    yield { id: tag.value, data: data.subarray(i, end) };
    i = end;
  }
}

function field(data: Part["data"], id: number) {
  for (const part of parts(data)) if (part.id === id) return part.data;
}

function uint(data?: Uint8Array) {
  if (!data || data.length > 8) throw new Error("Missing WebM integer.");
  return data.reduce((n, byte) => n * 256 + byte, 0);
}

function parse(bytes: Part["data"], video: HTMLVideoElement) {
  const segment = field(bytes, 0x18538067);
  if (!segment) return;
  const info = field(segment, 0x1549a966), tracks = field(segment, 0x1654ae6b);
  if (!tracks || !info) return;
  const scale = field(info, 0x2ad7b1);
  if (scale && uint(scale) !== 1000000) return;
  let number = 0, audio = 0, codec = "";
  for (const entry of parts(tracks)) {
    if (entry.id !== 0xae) continue;
    const track = entry.data;
    if (field(track, 0x6d80) || field(track, 0x23314f)) return;
    const type = uint(field(track, 0x83));
    if (type === 2 && !audio) {
      audio = uint(field(track, 0xd7));
      continue;
    }
    if (type !== 1 || number) return;
    number = uint(field(track, 0xd7));
    const id = new TextDecoder().decode(field(track, 0x86));
    if (id !== "V_VP8" && id !== "V_VP9") return;
    codec = id === "V_VP8" ? "vp8" : "vp09.00.10.08";
    const dimensions = field(track, 0xe0);
    if (!dimensions || field(dimensions, 0x7670) ||
        uint(field(dimensions, 0xb0)) !== video.videoWidth || uint(field(dimensions, 0xba)) !== video.videoHeight) return;
  }
  if (!number) return;
  const frames: EncodedVideoChunkInit[] = [];
  const masks: EncodedVideoChunkInit[] = [];
  let audioStart: number | undefined;
  for (const cluster of parts(segment)) {
    if (cluster.id !== 0x1f43b675) continue;
    let base = 0;
    for (const part of parts(cluster.data, true)) {
      if (part.id === 0xe7) base = uint(part.data);
      if (part.id === 0x1f43b675) return; // nested unknown-size clusters
      if (part.id !== 0xa3 && part.id !== 0xa0) continue;
      const block = part.id === 0xa3 ? part.data : field(part.data, 0xa1);
      if (!block) return;
      const track = vint(block, 0);
      const i = track.length;
      const ms = base + new DataView(block.buffer, block.byteOffset, block.length).getInt16(i);
      if (track.value === audio && audio) { audioStart ??= ms; continue; }
      if (track.value !== number || block[i + 2] & 6 || frames.length >= 14400) return;
      const key = part.id === 0xa3 ? !!(block[i + 2] & 128) : !field(part.data, 0xfb);
      const timestamp = ms * 1000;
      if (frames.length && (timestamp <= frames[frames.length - 1].timestamp ||
          timestamp - frames[frames.length - 1].timestamp > 200000)) return;
      frames.push({ timestamp, type: key ? "key" : "delta", data: block.subarray(i + 3) });
      const additions = part.id === 0xa0 && field(part.data, 0x75a1);
      if (additions) {
        const more = field(additions, 0xa6);
        const mask = more && field(more, 0xa5);
        if (!mask || !more || uint(field(more, 0xee)) !== 1) return;
        masks.push({ timestamp, type: key ? "key" : "delta", data: mask });
      }
    }
  }
  if (frames[0]?.type !== "key" || frames[0].timestamp !== 0 || (audio && audioStart == null) ||
      video.duration - frames[frames.length - 1].timestamp / 1e6 > 0.2) return;
  if (masks.length && masks.length !== frames.length) return;
  return { codec, frames, masks, audio: !!audio, audioStart: (audioStart ?? 0) / 1000 };
}

export async function readWebM(video: HTMLVideoElement, signal: AbortSignal) {
  if (!video.src.startsWith("blob:") || video.duration > 60) return;
  const bytes = await (await fetch(video.src, { signal })).arrayBuffer();
  try {
    const source = parse(new Uint8Array(bytes), video);
    if (!source || !(await VideoDecoder.isConfigSupported({ codec: source.codec })).supported) return;
    // Chrome canvas recordings can include a separate VPx alpha bitstream.
    // Only omit it when every decoded mask pixel is white.
    if (source.masks.length) {
      const masks = { ...source, frames: source.masks };
      let pixels = new Uint8Array(0);
      await sampleFrames(masks, 0, video.duration, 0, signal, async () => {}, async frame => {
        const packed = frame.format === "BGRX" || frame.format === "RGBX";
        if (!packed && frame.format !== "I420") throw new Error("Unsupported alpha plane.");
        if (pixels.length < frame.allocationSize()) pixels = new Uint8Array(frame.allocationSize());
        const [y] = await frame.copyTo(pixels);
        for (let row = 0; row < frame.visibleRect!.height; row++) {
          const pos = y.offset + y.stride * row;
          const step = packed ? 4 : 1;
          const limit = pos + frame.visibleRect!.width * step;
          for (let i = pos; i < limit; i += step) {
            if (pixels[i] !== 255 || (packed && (pixels[i + 1] !== 255 || pixels[i + 2] !== 255))) {
              throw new Error("Use native alpha compositing.");
            }
          }
        }
      });
    }
    return source;
  } catch {
    signal.throwIfAborted();
  }
}

export type WebMSource = NonNullable<Awaited<ReturnType<typeof readWebM>>>;

// Decode in presentation order. Hold only the current frame plus a bounded
// decoder queue. Scheduling delays cannot advance the source clock.
export async function sampleFrames(source: WebMSource, start: number, end: number, count: number,
  signal: AbortSignal, draw: (frame: VideoFrame, index: number) => Promise<void>,
  inspect?: (frame: VideoFrame) => Promise<void>) {
  const queue: VideoFrame[] = [];
  let failure: DOMException | undefined;
  const decoder = new VideoDecoder({ output: frame => queue.push(frame), error: e => { failure = e; } });
  let previous: VideoFrame | undefined;
  let index = 0;
  async function consume() {
    while (queue.length) {
      const next = queue[0];
      if (inspect) await inspect(next);
      if (previous) {
        while (index < count && (start + index / 30) * 1e6 < next.timestamp) {
          await draw(previous, index++);
        }
        previous.close();
      }
      previous = queue.shift();
    }
  }
  try {
    decoder.configure({ codec: source.codec });
    for (const packet of source.frames) {
      if (packet.timestamp >= end * 1e6) break;
      signal.throwIfAborted();
      decoder.decode(new EncodedVideoChunk(packet));
      while (decoder.decodeQueueSize >= 8) {
        await new Promise(resolve => setTimeout(resolve, 0));
        signal.throwIfAborted();
        if (failure) throw failure;
        await consume();
      }
      if (queue.length) await consume();
    }
    await decoder.flush();
    if (failure) throw failure;
    await consume();
    if (!previous || end - previous.timestamp / 1e6 > 0.2) throw new Error("Incomplete video timeline.");
    while (index < count) await draw(previous, index++);
  } finally {
    previous?.close();
    for (const frame of queue) frame.close();
    if (decoder.state !== "closed") decoder.close();
  }
}
