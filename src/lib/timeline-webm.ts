// A bounded WebM writer for 30 fps VP8 and optional 48 kHz stereo Opus.
// Times are milliseconds on disk. The caller supplies absolute, not delta, PTS.
type Bytes = Uint8Array<ArrayBuffer>;
export type Packet = { ms: number; data: Bytes; key: boolean };
export type Sound = { header: Bytes; packets: Packet[]; samples: number };

function integer(n: number, length = Math.max(1, Math.ceil(Math.log2(n + 1) / 8))) {
  const out = new Uint8Array(length);
  for (let i = length - 1; i >= 0; --i) {
    out[i] = n % 256;
    n = Math.floor(n / 256);
  }
  return out;
}

function float(n: number) {
  const bytes = new Uint8Array(8);
  new DataView(bytes.buffer).setFloat64(0, n);
  return bytes;
}

function element(id: number, ...payload: (Bytes | Blob | string)[]) {
  const body = new Blob(payload);
  // Four-byte EBML sizes reserve all-ones for unknown length.
  if (body.size >= 0x0fffffff) throw new Error("WebM output is too large.");
  return new Blob([integer(id), integer(0x10000000 + body.size, 4), body]);
}

const uint = (id: number, n: number) => element(id, integer(n));

export function muxWebM(video: Packet[], width: number, height: number, seconds: number, sound?: Sound) {
  const header = element(0x1a45dfa3, uint(0x4286, 1), uint(0x42f7, 1), uint(0x42f2, 4),
    uint(0x42f3, 8), element(0x4282, "webm"), uint(0x4287, 4), uint(0x4285, 2));
  const info = element(0x1549a966, uint(0x2ad7b1, 1000000), element(0x4489, float(seconds * 1000)),
    element(0x4d80, "ToolQube"), element(0x5741, "ToolQube"));
  const tracks = [element(0xae, uint(0xd7, 1), uint(0x73c5, 1), uint(0x83, 1),
    element(0x86, "V_VP8"), uint(0x23e383, 33333333), element(0xe0, uint(0xb0, width), uint(0xba, height)))];
  let discard = 0;
  if (sound) {
    const skip = new DataView(sound.header.buffer).getUint16(10, true);
    const count = Math.ceil((sound.samples + skip) / 960);
    if (sound.packets.length < count) throw new Error("Incomplete Opus audio.");
    discard = Math.round((count * 960 - skip - sound.samples) * 1e9 / 48000);
    sound.packets.length = count;
    tracks.push(element(0xae, uint(0xd7, 2), uint(0x73c5, 2), uint(0x83, 2),
      element(0x86, "A_OPUS"), element(0x63a2, sound.header),
      element(0x56aa, integer(Math.round(skip * 1e9 / 48000), 4)), uint(0x56bb, 80000000),
      element(0xe1, element(0xb5, float(48000)), uint(0x9f, 2))));
  }
  const trackList = element(0x1654ae6b, ...tracks);
  const clusters: Blob[] = [], cues: Blob[] = [];
  // Fixed-width seek position keeps the size stable while building the index.
  const seek = (position: number) => element(0x114d9b74, element(0x4dbb,
    element(0x53ab, integer(0x1c53bb6b)), element(0x53ac, integer(position, 4))));
  let offset = seek(0).size + info.size + trackList.size, audioIndex = 0;
  const audio = sound?.packets ?? [];
  for (let i = 0; i < video.length;) {
    const base = video[i].ms;
    if (!video[i].key) throw new Error("Missing WebM keyframe.");
    cues.push(element(0xbb, uint(0xb3, base), element(0xb7, uint(0xf7, 1), uint(0xf1, offset))));
    const blocks = [uint(0xe7, base)];
    function block(packet: Packet, track: number, padding = 0) {
      const delta = packet.ms - base;
      if (delta < 0 || delta > 32767) throw new Error("Invalid WebM timestamp.");
      const prefix = new Uint8Array([128 + track, delta >> 8, delta & 255, !padding && packet.key ? 128 : 0]);
      blocks.push(padding ? element(0xa0, element(0xa1, prefix, packet.data),
        element(0x75a2, integer(padding, 4))) : element(0xa3, prefix, packet.data));
    }
    do {
      block(video[i++], 1);
      while (audioIndex < audio.length && (!video[i] || audio[audioIndex].ms < video[i].ms)) {
        block(audio[audioIndex], 2, audioIndex === audio.length - 1 ? discard : 0);
        audioIndex++;
      }
    } while (i < video.length && !video[i].key);
    const cluster = element(0x1f43b675, ...blocks);
    offset += cluster.size;
    clusters.push(cluster);
  }
  const index = element(0x1c53bb6b, ...cues);
  return new Blob([header, element(0x18538067, seek(offset), info, trackList, ...clusters, index)],
    { type: "video/webm" });
}
