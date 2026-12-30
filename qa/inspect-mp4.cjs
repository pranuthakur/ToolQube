// Inspect MP4 box durations and report the duration Chromium parses.
const pw = require("playwright");
const fs = require("fs");
const path = require("path");
const file = process.argv[2];

function boxes(buf, start, end, depth, out) {
  let offset = start;
  while (offset + 8 <= end) {
    const size = buf.readUInt32BE(offset);
    const type = buf.toString("ascii", offset + 4, offset + 8);
    let header = 8;
    let boxEnd = offset + size;
    if (size === 1) { header = 16; boxEnd = Number(buf.readBigUInt64BE(offset + 8)); }
    else if (size === 0) boxEnd = end;
    if (size < 8 || boxEnd > end) break;
    out.push({ depth, type, start: offset, size, header });
    if (type === "moov" || type === "trak" || type === "mdia" || type === "minf" || type === "stbl" || type === "edts" || type === "mvex" || type === "moof" || type === "traf") boxes(buf, offset + header, boxEnd, depth + 1, out);
    offset = boxEnd;
  }
  return out;
}

function readFullBox(buf, start, end) {
  let offset = start + 4; // version/flags
  const version = buf[start];
  if (version === 0) {
    const timescale = buf.readUInt32BE(offset); offset += 4;
    const duration = buf.readUInt32BE(offset); offset += 4;
    return { version, timescale, duration };
  }
  const timescale = Number(buf.readBigUInt64BE(offset)); offset += 8;
  const duration = Number(buf.readBigUInt64BE(offset)); offset += 8;
  return { version, timescale, duration };
}

const buf = fs.readFileSync(file);
const list = boxes(buf, 0, buf.length, 0, []);
const found = {};
for (const b of list) {
  if (b.type === "mvhd") found.mvhd = readFullBox(buf, b.start + b.header, b.start + b.size);
  if (b.type === "tkhd") {
    const o = b.start + b.header + 4;
    const version = buf[b.start + b.header];
    const duration = version === 0 ? buf.readUInt32BE(o + 16) : Number(buf.readBigUInt64BE(o + 16));
    found.tkhd_duration = duration;
  }
  if (b.type === "mdhd") {
    const o = b.start + b.header + 4;
    const version = buf[b.start + b.header];
    const timescale = version === 0 ? buf.readUInt32BE(o) : Number(buf.readBigUInt64BE(o));
    const duration = version === 0 ? buf.readUInt32BE(o + 4) : Number(buf.readBigUInt64BE(o + 4));
    found.mdhd = { timescale, duration, seconds: duration / timescale };
  }
  if (b.type === "mehd") {
    const o = b.start + b.header + 4;
    const version = buf[b.start + b.header];
    found.mehd = version === 0 ? buf.readUInt32BE(o) : Number(buf.readBigUInt64BE(o));
  }
}
(async () => {
const browser = await pw.chromium.launch({ headless: true });
const page = await browser.newPage();
const parsed = await page.evaluate(async ({ bytes, type }) => {
  const url = URL.createObjectURL(new Blob([bytes], { type }));
  const v = document.createElement("video");
  v.preload = "metadata";
  v.src = url;
  await new Promise((res, rej) => { v.onloadedmetadata = res; v.onerror = () => rej(new Error(v.error?.message)); setTimeout(() => rej(new Error("timeout")), 15000); });
  const d = v.duration;
  URL.revokeObjectURL(url);
  return { duration: d, endFixed: d.toFixed(3), roundsUp: Number(d.toFixed(3)) > d, width: v.videoWidth, height: v.videoHeight };
}, { bytes: buf.toString("base64"), type: "video/mp4" });
await browser.close();
console.log(JSON.stringify({ file: path.basename(file), boxes: found, chromium: parsed }, null, 2));
})();