// Generates deterministic local QA media fixtures for Phase 6B.6.
// WAV files are written directly; MP4/WebM/M4A are recorded in Chromium via
// MediaRecorder (no external media, no downloads). WebM files get an EBML
// Duration element injected so browsers report a finite duration.
// Usage: node qa/gen-media-fixtures.mjs
import { chromium } from "playwright";
import { mkdirSync, writeFileSync, existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const outDir = join(dirname(fileURLToPath(import.meta.url)), "media-fixtures");
mkdirSync(outDir, { recursive: true });

/* ---------------- WAV writer ---------------- */

function wavBuffer({ rate, channels, bits = 16, samples }) {
  const frames = samples[0].length;
  const bytesPer = bits / 8;
  const blockAlign = channels * bytesPer;
  const dataSize = frames * blockAlign;
  const buf = Buffer.alloc(44 + dataSize);
  buf.write("RIFF", 0); buf.writeUInt32LE(36 + dataSize, 4); buf.write("WAVE", 8);
  buf.write("fmt ", 12); buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(channels, 22); buf.writeUInt32LE(rate, 24);
  buf.writeUInt32LE(rate * blockAlign, 28); buf.writeUInt16LE(blockAlign, 32);
  buf.writeUInt16LE(bits, 34); buf.write("data", 36); buf.writeUInt32LE(dataSize, 40);
  for (let f = 0; f < frames; f++) {
    for (let c = 0; c < channels; c++) {
      const s = Math.max(-1, Math.min(1, samples[c][f]));
      const off = 44 + (f * channels + c) * bytesPer;
      if (bits === 16) buf.writeInt16LE(Math.round(s * (s < 0 ? 32768 : 32767)), off);
      else if (bits === 8) buf.writeUInt8(Math.round(s * 127 + 128), off);
      else if (bits === 24) {
        const v = Math.round(s * (s < 0 ? 8388608 : 8388607));
        buf.writeIntLE(v, off, 3);
      } else buf.writeInt32LE(Math.round(s * (s < 0 ? 2147483648 : 2147483647)), off);
    }
  }
  return buf;
}

const sine = (freq, amp, rate, seconds, phase = 0) => {
  const n = Math.round(rate * seconds);
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) out[i] = amp * Math.sin(2 * Math.PI * freq * i / rate + phase);
  return out;
};
const silence = (rate, seconds) => new Float32Array(Math.round(rate * seconds));
const concat = (...parts) => {
  const out = new Float32Array(parts.reduce((s, p) => s + p.length, 0));
  let o = 0;
  for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
};

function writeWav(name, opts) {
  writeFileSync(join(outDir, name), wavBuffer(opts));
  console.log("wrote", name);
}

// stereo-44100: 3 s stereo 44.1 kHz — L 440 Hz @0.5, R 880 Hz @0.3 (distinct channels/levels)
{
  const rate = 44100, t = 3;
  const l = sine(440, 0.5, rate, t), r = sine(880, 0.3, rate, t);
  writeWav("stereo-44100.wav", { rate, channels: 2, samples: [l, r] });
}
// mono-22050: 2 s mono 22.05 kHz — 220 Hz @0.4
writeWav("mono-22050.wav", { rate: 22050, channels: 1, samples: [sine(220, 0.4, 22050, 2)] });
// bursts-4s: 4 s stereo 44.1 kHz — 0.5 s silence, 1 s 330 Hz, 1 s silence, 1.5 s 660 Hz
{
  const rate = 44100;
  const sig = concat(
    silence(rate, 0.5), sine(330, 0.45, rate, 1), silence(rate, 1), sine(660, 0.45, rate, 1.5),
  );
  writeWav("bursts-4s.wav", { rate, channels: 2, samples: [sig.slice(), sig.slice()] });
}
// quiet-loud-3s: 3 s mono 44.1 kHz — 1.5 s quiet (0.02), 1.5 s loud (0.5)
{
  const rate = 44100;
  const sig = concat(sine(300, 0.02, rate, 1.5), sine(300, 0.5, rate, 1.5));
  writeWav("quiet-loud-3s.wav", { rate, channels: 1, samples: [sig] });
}
// dc-3s: 3 s mono 44.1 kHz — +0.25 DC offset with small 200 Hz component
{
  const rate = 44100, n = rate * 3, sig = new Float32Array(n);
  for (let i = 0; i < n; i++) sig[i] = 0.25 + 0.05 * Math.sin(2 * Math.PI * 200 * i / rate);
  writeWav("dc-3s.wav", { rate, channels: 1, samples: [sig] });
}
// rate8000-1s: 1 s mono 8 kHz — alternating ±0.3 for resample/bit-depth
{
  const rate = 8000, n = rate;
  const sig = new Float32Array(n);
  for (let i = 0; i < n; i++) sig[i] = (Math.floor(i / 10) % 2 ? 0.3 : -0.3);
  writeWav("rate8000-1s.wav", { rate, channels: 1, samples: [sig] });
}
// stereo-leftonly: stereo with L=440 Hz, R=silence (channel isolation)
{
  const rate = 44100;
  writeWav("stereo-leftonly.wav", { rate, channels: 2, samples: [sine(440, 0.4, rate, 2), silence(rate, 2)] });
}
// mono-24bit: 1.5 s mono 44.1 kHz 24-bit PCM input
{
  const rate = 44100;
  writeWav("mono-24bit.wav", { rate, channels: 1, bits: 24, samples: [sine(500, 0.3, rate, 1.5)] });
}

/* ---------------- invalid fixtures ---------------- */
writeFileSync(join(outDir, "empty.wav"), Buffer.alloc(0));
{
  const hdr = Buffer.alloc(44);
  hdr.write("RIFF"); hdr.writeUInt32LE(36, 4); hdr.write("WAVEfmt ", 8);
  hdr.writeUInt32LE(16, 16); hdr.writeUInt16LE(1, 20); hdr.writeUInt16LE(1, 22);
  hdr.writeUInt32LE(44100, 24); hdr.writeUInt32LE(88200, 28); hdr.writeUInt16LE(2, 32);
  hdr.writeUInt16LE(16, 34); hdr.write("data", 36); hdr.writeUInt32LE(176400, 40); // claims 2 s, no data
  writeFileSync(join(outDir, "truncated.wav"), hdr);
}
writeFileSync(join(outDir, "corrupt.wav"), Buffer.from(Array.from({ length: 4096 }, (_, i) => (i * 31 + 7) & 0xff)));
writeFileSync(join(outDir, "fake.wav"), Buffer.from("this is plainly not audio data, just text pretending to be a wav file. ".repeat(20)));
{
  // Valid WAV renamed to a video extension — must be rejected as video
  const good = wavBuffer({ rate: 8000, channels: 1, samples: [sine(300, 0.3, 8000, 0.5)] });
  writeFileSync(join(outDir, "tone-as-video.webm"), good);
}
console.log("invalid + wav fixtures written");

/* ---------------- EBML WebM duration injection ---------------- */

function readVintSize(buf, offset) {
  const first = buf[offset];
  let len = 1;
  while (len <= 8 && !(first & (0x80 >> (len - 1)))) len++;
  if (len > 8) throw new Error("bad vint at " + offset);
  const mask = 0xff >> len;
  let value = first & mask;
  let allOnes = (first & mask) === mask;
  for (let i = 1; i < len; i++) { value = value * 256 + buf[offset + i]; if (buf[offset + i] !== 0xff) allOnes = false; }
  // all-ones payload means "unknown size" (Segment/Cluster)
  return { len, value: allOnes && len === 8 ? Infinity : value, total: len, unknown: allOnes && len === 8 };
}
function writeVint(value, len) {
  const out = Buffer.alloc(len);
  for (let i = len - 1; i >= 0; i--) { out[i] = value & 0xff; value = Math.floor(value / 256); }
  out[0] |= 0x80 >> (len - 1);
  return out;
}
function vintLenFor(value) {
  for (let len = 1; len <= 8; len++) if (value < 2 ** (7 * len)) return len;
  return 8;
}

// Injects a Duration element into the WebM Info element so duration is finite.
function injectWebmDuration(buf, seconds) {
  // Sanity: EBML magic then Segment
  if (buf.readUInt32BE(0) !== 0x1a45dfa3) throw new Error("not EBML");
  let offset = 4;
  const ebmlSize = readVintSize(buf, offset);
  offset += ebmlSize.total + ebmlSize.value;
  if (buf.readUInt32BE(offset) !== 0x18538067) throw new Error("no segment at " + offset);
  const segSizeField = offset + 4;
  const segSize = readVintSize(buf, segSizeField);
  let pos = segSizeField + segSize.total;
  const segEnd = segSize.unknown ? buf.length : segSizeField + segSize.total + segSize.value;

  let infoOff = -1, infoSizeField = -1, infoSize = null, timecodeScale = 1000000;
  while (pos + 4 <= Math.min(segEnd, buf.length)) {
    const idLen = (buf[pos] & 0x80) ? 1 : (buf[pos] & 0x40) ? 2 : (buf[pos] & 0x20) ? 3 : (buf[pos] & 0x10) ? 4 : (buf[pos] & 0x08) ? 5 : 6;
    const idBytes = buf.readUIntBE(pos, idLen);
    const sizeOff = pos + idLen;
    const size = readVintSize(buf, sizeOff);
    const dataStart = sizeOff + size.total;
    const dataEnd = dataStart + size.value;
    if (idBytes === 0x1549a966) { // Info
      infoOff = pos; infoSizeField = sizeOff; infoSize = size;
      // scan children for TimecodeScale (0x2AD7B1)
      let c = dataStart;
      while (c + 7 <= dataEnd) {
        const cidLen = (buf[c] & 0x80) ? 1 : (buf[c] & 0x40) ? 2 : (buf[c] & 0x20) ? 3 : (buf[c] & 0x10) ? 4 : 5;
        const cid = buf.readUIntBE(c, cidLen);
        const csz = readVintSize(buf, c + cidLen);
        if (cid === 0x2ad7b1 && csz.value <= 6) { timecodeScale = buf.readUIntBE(c + cidLen + csz.total, csz.value); }
        c += cidLen + csz.total + csz.value;
      }
      break;
    }
    pos = dataEnd;
  }
  if (infoOff < 0) throw new Error("Info element not found");

  const durationUnits = Math.round((seconds * 1e9) / timecodeScale);
  // Duration element: 2-byte id 0x4489, 1-byte vint size 8, 8-byte big-endian double
  const durPayload = Buffer.alloc(11);
  durPayload[0] = 0x44; durPayload[1] = 0x89;
  durPayload[2] = 0x88;
  durPayload.writeDoubleBE(durationUnits, 3);

  const dataStart = infoSizeField + infoSize.total;
  const oldPayloadLen = infoSize.value;
  const newPayloadLen = oldPayloadLen + durPayload.length;
  const newSizeLen = vintLenFor(newPayloadLen);

  const before = buf.subarray(0, infoSizeField);
  const oldSizeLen = infoSize.total;
  const payload = Buffer.concat([buf.subarray(dataStart, dataStart + oldPayloadLen), durPayload]);
  const after = buf.subarray(dataStart + oldPayloadLen);

  // rebuild with possibly different vint length
  const newSizeVint = writeVint(newPayloadLen, newSizeLen);
  let out = Buffer.concat([before, newSizeVint, payload, after]);

  // patch Segment size if it was a known size
  const segSizeDelta = out.length - buf.length;
  if (!segSize.unknown) {
    const newSegSize = segSize.value + segSizeDelta;
    if (vintLenFor(newSegSize) !== segSize.total) throw new Error("segment vint length changed unexpectedly");
    const newSegVint = writeVint(newSegSize, segSize.total);
    out = Buffer.concat([out.subarray(0, segSizeField), newSegVint, out.subarray(segSizeField + segSize.total)]);
  }
  return out;
}

/* ---------------- video/audio recording ---------------- */

const videoSpecs = [
  {
    key: "landscape-av", width: 320, height: 180, fps: 30, seconds: 4, audio: true, freq: 440,
    draw: (ctx, w, h, t) => {
      ctx.fillStyle = "#20304a"; ctx.fillRect(0, 0, w, h);
      const x = Math.round((t / 4) * (w - 48)) + 12;
      ctx.fillStyle = "#ff5533"; ctx.fillRect(x, h / 2 - 12, 24, 24);
      ctx.fillStyle = "#ffffff"; ctx.font = "bold 28px monospace";
      ctx.fillText(String(Math.floor(t * 10)), 10, 34);
      ctx.fillStyle = "#33dd88"; ctx.fillRect(0, h - 14, w * (t / 4), 14);
    },
  },
  {
    key: "portrait-av", width: 180, height: 320, fps: 15, seconds: 3, audio: true, freq: 550,
    draw: (ctx, w, h, t) => {
      ctx.fillStyle = "#402030"; ctx.fillRect(0, 0, w, h);
      const y = Math.round((t / 3) * (h - 48)) + 12;
      ctx.fillStyle = "#3399ff"; ctx.fillRect(w / 2 - 12, y, 24, 24);
      ctx.fillStyle = "#ffffff"; ctx.font = "bold 24px monospace";
      ctx.fillText(String(Math.floor(t * 10)), 8, 30);
    },
  },
  {
    key: "square-av", width: 160, height: 160, fps: 30, seconds: 3, audio: true, freq: 660,
    draw: (ctx, w, h, t) => {
      ctx.fillStyle = "#303030"; ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = Math.floor(t * 2) % 2 ? "#ffcc00" : "#0044ff";
      ctx.fillRect(20 + Math.round(60 * Math.abs(Math.sin(t * Math.PI))), 20, 40, 40);
      ctx.fillStyle = "#ffffff"; ctx.font = "bold 20px monospace";
      ctx.fillText(String(Math.floor(t * 10)), 8, 26);
    },
  },
  {
    key: "blackmix-av", width: 320, height: 180, fps: 30, seconds: 4, audio: true, freq: 220,
    draw: (ctx, w, h, t) => {
      if (t < 1 || t >= 3) { ctx.fillStyle = "#000"; ctx.fillRect(0, 0, w, h); return; }
      ctx.fillStyle = "#ffffff"; ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = "#000"; ctx.fillRect(40 + Math.round((t - 1) * 100), 60, 60, 60);
      ctx.fillStyle = "#cc0000"; ctx.font = "bold 30px monospace";
      ctx.fillText("BRIGHT " + t.toFixed(1), 20, 160);
    },
  },
  {
    key: "silent-landscape", width: 320, height: 180, fps: 30, seconds: 3, audio: false,
    draw: (ctx, w, h, t) => {
      ctx.fillStyle = "#1a2a1a"; ctx.fillRect(0, 0, w, h);
      const x = Math.round((t / 3) * (w - 40));
      ctx.fillStyle = "#aaffaa"; ctx.fillRect(x, h / 2 - 10, 20, 20);
      ctx.fillStyle = "#ffffff"; ctx.font = "bold 26px monospace";
      ctx.fillText(String(Math.floor(t * 10)), 10, 32);
    },
  },
];

const browser = await chromium.launch();
const page = await browser.newPage();
await page.goto("about:blank");

async function record({ width: w, height: h, fps, seconds, audio, freq, drawSrc }, mime) {
  return page.evaluate(async ({ w, h, fps, seconds, audio, freq, drawSrc, mime }) => {
    const draw = eval("(" + drawSrc + ")");
    const canvas = document.createElement("canvas");
    canvas.width = w; canvas.height = h;
    const ctx = canvas.getContext("2d");
    const stream = canvas.captureStream(fps);
    let audioCtx = null, oscs = [];
    if (audio) {
      audioCtx = new AudioContext();
      const osc = audioCtx.createOscillator();
      osc.frequency.value = freq;
      const osc2 = audioCtx.createOscillator();
      osc2.frequency.value = freq * 2;
      const g1 = audioCtx.createGain(); g1.gain.value = 0.12;
      const g2 = audioCtx.createGain(); g2.gain.value = 0.06;
      osc.connect(g1);
      osc2.connect(g2);
      const dest = audioCtx.createMediaStreamDestination();
      g1.connect(dest); g2.connect(dest);
      dest.stream.getAudioTracks().forEach((t) => stream.addTrack(t));
      osc.start(); osc2.start();
      await audioCtx.resume();
      oscs = [osc, osc2];
    }
    const recorder = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 1_500_000 });
    const chunks = [];
    recorder.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
    const done = new Promise((resolve) => { recorder.onstop = resolve; });
    const start = performance.now();
    const drawLoop = () => {
      const t = (performance.now() - start) / 1000;
      draw(ctx, w, h, t);
      if (t < seconds) requestAnimationFrame(drawLoop);
      else setTimeout(() => { try { recorder.state !== "inactive" && recorder.stop(); } catch {} }, 150);
    };
    recorder.start(200);
    requestAnimationFrame(drawLoop);
    await done;
    stream.getTracks().forEach((t) => t.stop());
    oscs.forEach((o) => { try { o.stop(); } catch {} });
    await audioCtx?.close();
    const blob = new Blob(chunks, { type: recorder.mimeType || mime });
    const buf = await blob.arrayBuffer();
    let binary = "";
    const bytes = new Uint8Array(buf);
    for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    return { base64: btoa(binary), mime: blob.type };
  }, { w, h, fps, seconds, audio, freq, drawSrc, mime });
}

async function measureDuration(base64, mime) {
  return page.evaluate(async ({ base64, mime }) => {
    const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
    const url = URL.createObjectURL(new Blob([bytes], { type: mime }));
    const v = document.createElement("video");
    v.preload = "auto"; v.muted = true; v.src = url;
    await new Promise((res, rej) => { v.onloadedmetadata = res; v.onerror = () => rej("load error"); setTimeout(() => rej("timeout"), 8000); });
    let dur = v.duration;
    if (!Number.isFinite(dur)) {
      // seek near the end so the demuxer estimates duration
      v.currentTime = 1e7;
      await new Promise((res) => { v.addEventListener("seeked", res, { once: true }); setTimeout(res, 3000); });
      dur = v.duration;
    }
    if (!Number.isFinite(dur)) {
      // last resort: play through
      await v.play();
      await new Promise((res) => { v.onended = res; setTimeout(res, 20000); });
      dur = v.currentTime;
      v.pause();
    }
    URL.revokeObjectURL(url);
    return dur;
  }, { base64, mime });
}

const mp4Mime = "video/mp4;codecs=avc1.42E01E,mp4a.40.2";
const mp4SilentMime = "video/mp4";
const webmMime = "video/webm;codecs=vp9,opus";
const webmSilentMime = "video/webm;codecs=vp9";

for (const spec of videoSpecs) {
  for (const [container, mime] of [["mp4", spec.audio ? mp4Mime : mp4SilentMime], ["webm", spec.audio ? webmMime : webmSilentMime]]) {
    const name = spec.key + "." + container;
    const path = join(outDir, name);
    if (existsSync(path)) { console.log("skip existing", name); continue; }
    const rec = await record({ width: spec.width, height: spec.height, fps: spec.fps, seconds: spec.seconds, audio: spec.audio, freq: spec.freq, drawSrc: spec.draw.toString() }, mime);
    let buf = Buffer.from(rec.base64, "base64");
    if (container === "webm") {
      const dur = await measureDuration(rec.base64, rec.mime || mime);
      console.log(name, "measured duration:", dur);
      buf = injectWebmDuration(buf, Number.isFinite(dur) ? dur : spec.seconds + 0.3);
    }
    writeFileSync(path, buf);
    console.log("wrote", name, rec.mime, buf.length, "bytes");
  }
}

/* audio-only fixture: 3 s m4a (AAC) — non-WAV input coverage */
{
  const name = "tone-3s.m4a";
  const path = join(outDir, name);
  if (!existsSync(path)) {
    const rec = await page.evaluate(async () => {
      const ac = new AudioContext();
      const dest = ac.createMediaStreamDestination();
      const osc = ac.createOscillator(); osc.frequency.value = 440;
      const osc2 = ac.createOscillator(); osc2.frequency.value = 880;
      const g = ac.createGain(); g.gain.value = 0.2;
      osc.connect(g); osc2.connect(g); g.connect(dest);
      osc.start(); osc2.start();
      await ac.resume();
      const mime = "audio/mp4;codecs=mp4a.40.2";
      const rec = new MediaRecorder(dest.stream, { mimeType: mime });
      const chunks = [];
      rec.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
      const done = new Promise((r) => { rec.onstop = r; });
      rec.start(100);
      setTimeout(() => rec.stop(), 3200);
      await done;
      const blob = new Blob(chunks, { type: rec.mimeType });
      const bytes = new Uint8Array(await blob.arrayBuffer());
      let binary = "";
      for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
      osc.stop(); osc2.stop(); await ac.close();
      return { base64: btoa(binary), mime: rec.mimeType };
    });
    writeFileSync(path, Buffer.from(rec.base64, "base64"));
    console.log("wrote", name, rec.mime);
  }
}

/* webm audio-only fixture for ogg/webm accept coverage */
{
  const name = "tone-3s.webm";
  const path = join(outDir, name);
  if (!existsSync(path)) {
    const rec = await page.evaluate(async () => {
      const ac = new AudioContext();
      const dest = ac.createMediaStreamDestination();
      const osc = ac.createOscillator(); osc.frequency.value = 330;
      const g = ac.createGain(); g.gain.value = 0.25;
      osc.connect(g); g.connect(dest);
      osc.start(); await ac.resume();
      const mime = "audio/webm;codecs=opus";
      const rec = new MediaRecorder(dest.stream, { mimeType: mime });
      const chunks = [];
      rec.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
      const done = new Promise((r) => { rec.onstop = r; });
      rec.start(100);
      setTimeout(() => rec.stop(), 3200);
      await done;
      const blob = new Blob(chunks, { type: rec.mimeType });
      const bytes = new Uint8Array(await blob.arrayBuffer());
      let binary = "";
      for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
      osc.stop(); await ac.close();
      return { base64: btoa(binary), mime: rec.mimeType };
    });
    const patched = injectWebmDuration(Buffer.from(rec.base64, "base64"), 3.3);
    writeFileSync(path, patched);
    console.log("wrote", name, rec.mime);
  }
}

await browser.close();
console.log("done");
