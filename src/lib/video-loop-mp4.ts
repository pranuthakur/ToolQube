// Chromium records a blocked restart as extra duration on the last
// video sample. The audio clock has already advanced into the next pass.
// Handle only the fragmented MP4 layout emitted by the local recorder.
export async function alignLoopRestarts(blob: Blob, restarts: number[], fps: number) {
  if (!restarts.length) return blob;
  const bytes = await blob.arrayBuffer();
  const view = new DataView(bytes);
  const u32 = (at: number) => view.getUint32(at);
  function boxes(start: number, end: number, type: string) {
    const found: number[] = [];
    for (let at = start; at < end;) {
      const size = u32(at);
      if (size < 8 || at + size > end) throw Error("Unsupported box layout");
      const name = String.fromCharCode(...new Uint8Array(bytes, at + 4, 4));
      if (name === type) found.push(at);
      if (name === "sidx" || name === "mfra") throw Error("Indexed MP4");
      at += size;
    }
    return found;
  }
  const children = (at: number, type: string) => boxes(at + 8, at + u32(at), type);
  function one(at: number, type: string) {
    const matches = children(at, type);
    if (matches.length !== 1) throw Error("Unexpected MP4 structure");
    return matches[0];
  }
  try {
    const [movie] = boxes(0, bytes.byteLength, "moov");
    const track = children(movie, "trak").find(t => u32(one(one(t, "mdia"), "hdlr") + 16) === 0x76696465);
    if (track === undefined) return blob;
    const tk = one(track, "tkhd"), md = one(one(track, "mdia"), "mdhd");
    if (view.getUint8(tk + 8) !== 1 || view.getUint8(md + 8) !== 1) return blob;
    const id = u32(tk + 28), scale = u32(md + 28), frame = Math.round(scale / fps);
    let shift = 0;
    for (const fragment of boxes(0, bytes.byteLength, "moof")) {
      for (const traf of children(fragment, "traf")) {
        const header = one(traf, "tfhd");
        if (u32(header + 12) !== id) continue;
        const base = one(traf, "tfdt"), run = one(traf, "trun");
        // Version 1, data offset, first sample flags, duration and size.
        if (u32(base + 8) !== 0x01000000 || u32(base + 12) !== 0 ||
            u32(run + 8) !== 0x01000305 || u32(run) !== 24 + 8 * u32(run + 12)) return blob;
        let time = u32(base + 16) - shift;
        if (time < 0) return blob;
        view.setUint32(base + 16, time);
        for (let at = run + 24; at < run + u32(run); at += 8) {
          const length = u32(at);
          const boundary = restarts.find(s => time + frame <= s * scale && s * scale < time + length);
          if (boundary !== undefined && length > 2 * frame) {
            const kept = Math.round(boundary * scale) - time;
            view.setUint32(at, kept);
            shift += length - kept;
          }
          time += u32(at);
        }
      }
    }
    return shift ? new Blob([bytes], { type: blob.type }) : blob;
  } catch {
    // An unfamiliar muxer layout must keep its original timestamps.
    return blob;
  }
}
