// Generates ToolQube PNG icons (apple-icon, app icons) and the Windows ICO
// (build/icon.ico) from the brand mark.
// The mark geometry mirrors src/components/logo.tsx and src/app/icon.svg:
// terracotta tile + cream geometric "TQ" monogram on a 64x64 grid.
import zlib from "node:zlib";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SS = 8; // supersampling factor for smooth diagonal edges

const TERRACOTTA = [199, 90, 58, 255]; // #C75A3A
const CREAM = [250, 247, 240, 255]; // #FAF7F0

// TQ glyph shapes in 64x64 space
const SHAPES = [
  // T bar  x9-35 y13-21
  { kind: "rbox", cx: 22, cy: 17, hw: 13, hh: 4, r: 2 },
  // T stem  x18-26 y13-47
  { kind: "rbox", cx: 22, cy: 30, hw: 4, hh: 17, r: 2 },
  // Q ring  center (44,32) r=10.5 stroke 6
  { kind: "ring", cx: 44, cy: 32, r: 10.5, w: 6 },
  // Q tail  segment (52,40) -> (59,47), stroke 6 round caps
  { kind: "capsule", x1: 52, y1: 40, x2: 59, y2: 47, w: 6 },
];

function segDist(px, py, s) {
  const dx = s.x2 - s.x1;
  const dy = s.y2 - s.y1;
  const len2 = dx * dx + dy * dy;
  const t = Math.min(1, Math.max(0, ((px - s.x1) * dx + (py - s.y1) * dy) / len2));
  return Math.hypot(px - (s.x1 + t * dx), py - (s.y1 + t * dy));
}

function rboxDist(px, py, s) {
  const dx = Math.abs(px - s.cx) - (s.hw - s.r);
  const dy = Math.abs(py - s.cy) - (s.hh - s.r);
  const ax = Math.max(dx, 0);
  const ay = Math.max(dy, 0);
  return Math.hypot(ax, ay) + Math.min(Math.max(dx, dy), 0) - s.r;
}

function inPoly(px, py, pts) {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, yi] = pts[i];
    const [xj, yj] = pts[j];
    if (yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

function insideGlyph(px, py) {
  for (const s of SHAPES) {
    if (s.kind === "rbox" && rboxDist(px, py, s) <= 0) return true;
    if (s.kind === "ring" && Math.abs(Math.hypot(px - s.cx, py - s.cy) - s.r) <= s.w / 2) return true;
    if (s.kind === "capsule" && segDist(px, py, s) <= s.w / 2) return true;
    if (s.kind === "poly" && inPoly(px, py, s.pts)) return true;
  }
  return false;
}

// rounded-rect tile mask matching the SVG rx=15 corner radius
function insideTile(px, py) {
  const r = 15;
  const dx = Math.abs(px - 32) - (32 - r);
  const dy = Math.abs(py - 32) - (32 - r);
  const ax = Math.max(dx, 0);
  const ay = Math.max(dy, 0);
  return Math.hypot(ax, ay) + Math.min(Math.max(dx, dy), 0) - r <= 0;
}

// ---- minimal PNG encoder (RGBA, 8-bit) ----
const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();
function crc32(buf) {
  let c = 0xffffffff;
  for (const b of buf) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}

function renderIcon(size) {
  const W = size * SS;
  const out = Buffer.alloc(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let r = 0, g = 0, b = 0, a = 0;
      for (let sy = 0; sy < SS; sy++) {
        for (let sx = 0; sx < SS; sx++) {
          const gx = (x + (sx + 0.5) / SS) * (64 / size);
          const gy = (y + (sy + 0.5) / SS) * (64 / size);
          const col = !insideTile(gx, gy) ? [0, 0, 0, 0] : insideGlyph(gx, gy) ? CREAM : TERRACOTTA;
          r += col[0]; g += col[1]; b += col[2]; a += col[3];
        }
      }
      const n = SS * SS;
      const o = (y * size + x) * 4;
      out[o] = Math.round(r / n);
      out[o + 1] = Math.round(g / n);
      out[o + 2] = Math.round(b / n);
      out[o + 3] = Math.round(a / n);
    }
  }
  // PNG encode
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  const raw = Buffer.alloc(size * (size * 4 + 1));
  for (let y = 0; y < size; y++) {
    raw[y * (size * 4 + 1)] = 0;
    out.copy(raw, y * (size * 4 + 1) + 1, y * size * 4, (y + 1) * size * 4);
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr),
    chunk("IDAT", zlib.deflateSync(raw, { level: 9 })),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

// ---- ICO container ----
// PNG-compressed icon images (supported by Windows Vista+; required for 256px).
function buildIco(sizes) {
  const images = sizes.map((s) => renderIcon(s));
  const headerSize = 6 + sizes.length * 16;
  let offset = headerSize;
  const entries = [];
  const parts = [];
  for (let i = 0; i < sizes.length; i++) {
    const size = sizes[i];
    const data = images[i];
    const e = Buffer.alloc(16);
    e[0] = size >= 256 ? 0 : size; // width byte (0 encodes 256)
    e[1] = size >= 256 ? 0 : size; // height byte
    e.writeUInt16LE(1, 4); // color planes
    e.writeUInt16LE(32, 6); // bit depth
    e.writeUInt32LE(data.length, 8);
    e.writeUInt32LE(offset, 12);
    offset += data.length;
    entries.push(e);
    parts.push(data);
  }
  const dir = Buffer.alloc(6);
  dir.writeUInt16LE(0, 0); // reserved
  dir.writeUInt16LE(1, 2); // type: icon
  dir.writeUInt16LE(sizes.length, 4);
  return Buffer.concat([dir, ...entries, ...parts]);
}

const targets = [
  ["src/app/apple-icon.png", 180],
  ["public/icon-192.png", 192],
  ["public/icon-512.png", 512],
];
for (const [rel, size] of targets) {
  const buf = renderIcon(size);
  fs.writeFileSync(path.join(ROOT, rel), buf);
  console.log(`wrote ${rel} (${size}x${size}, ${buf.length} bytes)`);
}

const icoSizes = [16, 24, 32, 48, 64, 128, 256];
const ico = buildIco(icoSizes);
fs.mkdirSync(path.join(ROOT, "build"), { recursive: true });
fs.writeFileSync(path.join(ROOT, "build", "icon.ico"), ico);
console.log(`wrote build/icon.ico (${icoSizes.join("/")}px, ${ico.length} bytes)`);
