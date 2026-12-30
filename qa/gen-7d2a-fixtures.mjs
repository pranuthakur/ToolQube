// Generate deterministic 7D.2A boundary fixtures without touching the originals.
// Each WebM is recorded with MediaRecorder and its Info/Duration element is
// rewritten to an exact decimal value so the parsed duration can be crafted
// (e.g. 3.977733, which toFixed(3) rounds up to 3.978).
// Usage: node qa/gen-7d2a-fixtures.mjs
import { chromium } from "playwright";
import { mkdirSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { join } from "node:path";

const outDir = join(process.cwd(), "qa", "media-fixtures-7d2a");
mkdirSync(outDir, { recursive: true });

function readVintSize(buf, offset) {
  const first = buf[offset];
  let len = 1;
  while (len <= 8 && !(first & (0x80 >> (len - 1)))) len++;
  if (len > 8) throw new Error("bad vint");
  const mask = 0xff >> len;
  let value = first & mask;
  let allOnes = (first & mask) === mask;
  for (let i = 1; i < len; i++) {
    value = value * 256 + buf[offset + i];
    if (buf[offset + i] !== 0xff) allOnes = false;
  }
  return { len, value: allOnes && len === 8 ? Infinity : value, total: len };
}

function writeVint(value, len) {
  const out = Buffer.alloc(len);
  for (let i = len - 1; i >= 0; i--) {
    out[i] = value & 0xff;
    value = Math.floor(value / 256);
  }
  out[0] |= 0x80 >> (len - 1);
  return out;
}

function vintLenFor(value) {
  for (let len = 1; len <= 8; len++) if (value < 2 ** (7 * len)) return len;
  return 8;
}

function injectWebmDuration(buf, seconds) {
  if (buf.readUInt32BE(0) !== 0x1a45dfa3) throw new Error("not EBML");
  let offset = 4;
  const ebmlSize = readVintSize(buf, offset);
  offset += ebmlSize.total + ebmlSize.value;
  if (buf.readUInt32BE(offset) !== 0x18538067) throw new Error("no Segment");
  const segSizeField = offset + 4;
  const segSize = readVintSize(buf, segSizeField);
  let pos = segSizeField + segSize.total;
  const segEnd = segSize.value === Infinity ? buf.length : segSizeField + segSize.total + segSize.value;
  let infoOff = -1, infoSizeField = -1, infoSize = null, timecodeScale = 1000000;
  while (pos + 4 <= Math.min(segEnd, buf.length)) {
    const idLen = (buf[pos] & 0x80) ? 1 : (buf[pos] & 0x40) ? 2 : (buf[pos] & 0x20) ? 3 : (buf[pos] & 0x10) ? 4 : (buf[pos] & 0x08) ? 5 : 6;
    const id = buf.readUIntBE(pos, idLen);
    const sizeOff = pos + idLen;
    const size = readVintSize(buf, sizeOff);
    const dataStart = sizeOff + size.total;
    const dataEnd = dataStart + size.value;
    if (id === 0x1549a966) {
      infoOff = pos;
      infoSizeField = sizeOff;
      infoSize = size;
      let c = dataStart;
      while (c + 7 <= dataEnd) {
        const cidLen = (buf[c] & 0x80) ? 1 : (buf[c] & 0x40) ? 2 : (buf[c] & 0x20) ? 3 : (buf[c] & 0x10) ? 4 : 5;
        const cid = buf.readUIntBE(c, cidLen);
        const csz = readVintSize(buf, c + cidLen);
        if (cid === 0x2ad7b1 && csz.value <= 6) timecodeScale = buf.readUIntBE(c + cidLen + csz.total, csz.value);
        c += cidLen + csz.total + csz.value;
      }
      break;
    }
    pos = dataEnd;
  }
  if (infoOff < 0) throw new Error("no Info");
  const durationUnits = Math.round((seconds * 1000000000) / timecodeScale);
  const durPayload = Buffer.alloc(11);
  durPayload[0] = 0x44; durPayload[1] = 0x89; durPayload[2] = 0x88;
  durPayload.writeDoubleBE(durationUnits, 3);
  const dataStart = infoSizeField + infoSize.total;
  const oldPayloadLen = infoSize.value;
  const newPayloadLen = oldPayloadLen + durPayload.length;
  const newSizeLen = vintLenFor(newPayloadLen);
  const before = buf.subarray(0, infoSizeField);
  const payload = Buffer.concat([buf.subarray(dataStart, dataStart + oldPayloadLen), durPayload]);
  const after = buf.subarray(dataStart + oldPayloadLen);
  const output = Buffer.concat([before, writeVint(newPayloadLen, newSizeLen), payload, after]);
  const segDelta = output.length - buf.length;
  if (segSize.value !== Infinity) {
    const newSegSize = segSize.value + segDelta;
    if (vintLenFor(newSegSize) !== segSize.total) throw new Error("segment size changed unexpectedly");
    return Buffer.concat([output.subarray(0, segSizeField), writeVint(newSegSize, segSize.total), output.subarray(segSizeField + segSize.total)]);
  }
  return output;
}

async function record(browser, spec) {
  const page = await browser.newPage();
  await page.goto("about:blank");
  const { base64, mime } = await page.evaluate(async (spec) => {
    const canvas = document.createElement("canvas");
    canvas.width = spec.width;
    canvas.height = spec.height;
    const ctx = canvas.getContext("2d");
    const stream = canvas.captureStream(spec.fps);
    const tracks = [...stream.getVideoTracks()];
    let audioContext = null;
    if (spec.audio) {
      const Ctx = window.AudioContext;
      audioContext = new Ctx();
      const destination = audioContext.createMediaStreamDestination();
      const oscillator = audioContext.createOscillator();
      oscillator.frequency.value = spec.audio.freq;
      const gain = audioContext.createGain();
      gain.gain.value = 0.15;
      oscillator.connect(gain).connect(destination);
      oscillator.start();
      tracks.push(...destination.stream.getAudioTracks());
    }
    const recorderStream = new MediaStream(tracks);
    const candidates = spec.format === "mp4"
      ? ["video/mp4;codecs=avc1.42E01E", "video/mp4"]
      : ["video/webm;codecs=vp9", "video/webm"];
    const mime = candidates.find((m) => MediaRecorder.isTypeSupported(m));
    if (!mime) throw new Error("No supported recorder mime");
    const recorder = new MediaRecorder(recorderStream, { mimeType: mime, videoBitsPerSecond: 2500000 });
    const chunks = [];
    recorder.ondataavailable = (event) => event.data.size && chunks.push(event.data);
    const stopped = new Promise((resolve) => recorder.onstop = resolve);
    recorder.start(250);
    const started = performance.now();
    await new Promise((resolve) => {
      const step = () => {
        const t = (performance.now() - started) / 1000;
        ctx.fillStyle = spec.background;
        ctx.fillRect(0, 0, spec.width, spec.height);
        const x = Math.round((t / spec.seconds) * (spec.width - 48)) + 12;
        ctx.fillStyle = spec.marker;
        ctx.fillRect(x, spec.height / 2 - 12, 24, 24);
        ctx.fillStyle = "#ffffff";
        ctx.font = "bold 28px monospace";
        ctx.fillText(String(Math.floor(t * 10)), 10, 34);
        ctx.fillStyle = "#33dd88";
        ctx.fillRect(0, spec.height - 14, spec.width * Math.min(1, t / spec.seconds), 14);
        if (t >= spec.seconds) resolve();
        else requestAnimationFrame(step);
      };
      step();
    });
    recorder.stop();
    await stopped;
    const blob = new Blob(chunks, { type: recorder.mimeType || mime });
    const bytes = new Uint8Array(await blob.arrayBuffer());
    let bin = "";
    for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    stream.getTracks().forEach((track) => track.stop());
    if (audioContext) await audioContext.close();
    return { base64: btoa(bin), mime: blob.type };
  }, spec);
  await page.close();
  return { base64, mime };
}

const specs = [
  { name: "segment-3977733", seconds: 3.977733, audio: { freq: 440 } },
  { name: "segment-3999999", seconds: 3.999999, audio: { freq: 440 } },
  { name: "segment-3999994", seconds: 3.999994, audio: { freq: 440 } },
  { name: "segment-4000000", seconds: 4.0, audio: { freq: 440 } },
  { name: "segment-0500000", seconds: 0.5, audio: { freq: 440 } },
];

const browser = await chromium.launch({ headless: true });
const manifest = [];
for (const spec of specs) {
  const { base64, mime } = await record(browser, { ...spec, width: 320, height: 180, fps: 30, background: "#20304a", marker: "#ff5533", format: "webm" });
  const bytes = Buffer.from(base64, "base64");
  const finalBytes = injectWebmDuration(bytes, spec.seconds);
  const name = spec.name + ".webm";
  writeFileSync(join(outDir, name), finalBytes);
  manifest.push({
    name,
    bytes: finalBytes.length,
    sha256: createHash("sha256").update(finalBytes).digest("hex"),
    mime,
    width: 320,
    height: 180,
    fps: 30,
    requestedDurationSeconds: spec.seconds,
    hasAudio: !!spec.audio,
  });
  console.log("wrote", name, finalBytes.length);
}
await browser.close();
writeFileSync(join(outDir, "manifest.json"), JSON.stringify({ generated: manifest }, null, 2));