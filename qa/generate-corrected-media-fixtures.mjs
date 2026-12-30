// Generate deterministic, cross-browser QA fixtures without replacing originals.
// Usage: node qa/generate-corrected-media-fixtures.mjs
import { chromium } from "playwright";
import { mkdirSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { join } from "node:path";

const outDir = join(process.cwd(), "qa", "media-fixtures-corrected");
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
        if (spec.pattern === "blackmix") {
          ctx.fillStyle = t < 1 || t >= 3 ? "#000000" : "#ffffff";
          ctx.fillRect(0, 0, spec.width, spec.height);
          ctx.fillStyle = "#000000";
          if (t >= 1 && t < 3) ctx.fillRect(40 + Math.round((t - 1) * 100), 60, 60, 60);
        } else {
          ctx.fillStyle = spec.background;
          ctx.fillRect(0, 0, spec.width, spec.height);
          const x = Math.round((t / spec.seconds) * (spec.width - 48)) + 12;
          ctx.fillStyle = spec.marker;
          ctx.fillRect(x, spec.height / 2 - 12, 24, 24);
          ctx.fillStyle = "#ffffff";
          ctx.font = "bold 28px monospace";
          ctx.fillText(String(Math.floor(t * 10)), 10, 34);
          ctx.fillStyle = "#33dd88";
          ctx.fillRect(0, spec.height - 14, spec.width * (t / spec.seconds), 14);
        }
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
  { name: "landscape-corrected", format: "webm", width: 320, height: 180, fps: 30, seconds: 4, background: "#20304a", marker: "#ff5533", pattern: "marker", audio: { freq: 440 } },
  { name: "portrait-corrected", format: "webm", width: 180, height: 320, fps: 15, seconds: 3, background: "#402030", marker: "#3399ff", pattern: "marker", audio: { freq: 550 } },
  { name: "portrait-silent-corrected", format: "webm", width: 180, height: 320, fps: 15, seconds: 3, background: "#402030", marker: "#3399ff", pattern: "marker", audio: null },
  { name: "square-corrected", format: "webm", width: 160, height: 160, fps: 30, seconds: 3, background: "#303030", marker: "#ffcc00", pattern: "marker", audio: { freq: 660 } },
  { name: "square-silent-corrected", format: "webm", width: 160, height: 160, fps: 30, seconds: 3, background: "#303030", marker: "#ffcc00", pattern: "marker", audio: null },
  { name: "blackmix-corrected", format: "webm", width: 320, height: 180, fps: 30, seconds: 4, pattern: "blackmix", audio: { freq: 220 } },
  { name: "blackmix-silent-corrected", format: "webm", width: 320, height: 180, fps: 30, seconds: 4, pattern: "blackmix", audio: null },
  { name: "silent-landscape-corrected", format: "webm", width: 320, height: 180, fps: 30, seconds: 4, background: "#20304a", marker: "#ff5533", pattern: "marker", audio: null },
  { name: "silent-landscape-3s-corrected", format: "webm", width: 320, height: 180, fps: 30, seconds: 3, background: "#20304a", marker: "#ff5533", pattern: "marker", audio: null },
  { name: "landscape-corrected", format: "mp4", width: 320, height: 180, fps: 30, seconds: 4, background: "#20304a", marker: "#ff5533", pattern: "marker", audio: { freq: 440 } },
];

const browser = await chromium.launch({ headless: true });
const manifest = [];
for (const spec of specs) {
  const { base64, mime } = await record(browser, spec);
  const bytes = Buffer.from(base64, "base64");
  const ext = spec.format;
  const name = spec.name + "." + ext;
  const finalBytes = spec.format === "webm" ? injectWebmDuration(bytes, spec.seconds) : bytes;
  writeFileSync(join(outDir, name), finalBytes);
  manifest.push({
    name,
    bytes: bytes.length,
    sha256: createHash("sha256").update(bytes).digest("hex"),
    mime,
    width: spec.width,
    height: spec.height,
    fps: spec.fps,
    durationSeconds: spec.seconds,
    hasAudio: !!spec.audio,
  });
  console.log("wrote", name);
}
await browser.close();
writeFileSync(join(outDir, "manifest.json"), JSON.stringify({ generated: manifest }, null, 2));
