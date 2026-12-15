/* Local bounded pixel operations for ToolQube mission 300. */
"use strict";

function clamp(value, min, max) { return Math.max(min, Math.min(max, value)); }
function median(values) { values.sort((a, b) => a - b); return values[values.length >> 1]; }

function runMedian(data, width, height, kernel) {
  const radius = kernel >> 1, out = new Uint8ClampedArray(data.length), values = [[], [], []];
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const p = (y * width + x) * 4;
    for (let c = 0; c < 3; c++) values[c].length = 0;
    for (let dy = -radius; dy <= radius; dy++) for (let dx = -radius; dx <= radius; dx++) {
      const sx = clamp(x + dx, 0, width - 1), sy = clamp(y + dy, 0, height - 1), q = (sy * width + sx) * 4;
      if (data[q + 3] === 0) continue;
      for (let c = 0; c < 3; c++) values[c].push(data[q + c]);
    }
    for (let c = 0; c < 3; c++) out[p + c] = values[c].length ? median(values[c]) : data[p + c];
    out[p + 3] = data[p + 3];
  }
  return out;
}

function runClahe(data, width, height, tileSize, clipLimit) {
  const cols = Math.ceil(width / tileSize), rows = Math.ceil(height / tileSize), luts = new Array(cols * rows);
  for (let ty = 0; ty < rows; ty++) for (let tx = 0; tx < cols; tx++) {
    const x0 = tx * tileSize, y0 = ty * tileSize, x1 = Math.min(width, x0 + tileSize), y1 = Math.min(height, y0 + tileSize);
    const hist = new Uint32Array(256); let count = 0;
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
      const p = (y * width + x) * 4; if (data[p + 3] === 0) continue;
      const l = Math.round(.2126 * data[p] + .7152 * data[p + 1] + .0722 * data[p + 2]); hist[l]++; count++;
    }
    if (!count) { luts[ty * cols + tx] = Uint8Array.from({ length: 256 }, (_, i) => i); continue; }
    const clip = Math.max(1, Math.round(clipLimit * count / 256)); let excess = 0;
    for (let i = 0; i < 256; i++) if (hist[i] > clip) { excess += hist[i] - clip; hist[i] = clip; }
    const share = Math.floor(excess / 256), remainder = excess % 256;
    for (let i = 0; i < 256; i++) hist[i] += share + (i < remainder ? 1 : 0);
    const lut = new Uint8Array(256); let cumulative = 0;
    for (let i = 0; i < 256; i++) { cumulative += hist[i]; lut[i] = Math.round(cumulative * 255 / count); }
    luts[ty * cols + tx] = lut;
  }
  const out = new Uint8ClampedArray(data.length);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const p = (y * width + x) * 4, alpha = data[p + 3]; out[p + 3] = alpha;
    if (!alpha) { out[p] = data[p]; out[p + 1] = data[p + 1]; out[p + 2] = data[p + 2]; continue; }
    const luminance = .2126 * data[p] + .7152 * data[p + 1] + .0722 * data[p + 2];
    const gx = (x + .5) / tileSize - .5, gy = (y + .5) / tileSize - .5;
    const ax = clamp(Math.floor(gx), 0, cols - 1), ay = clamp(Math.floor(gy), 0, rows - 1), bx = clamp(ax + 1, 0, cols - 1), by = clamp(ay + 1, 0, rows - 1);
    const fx = clamp(gx - Math.floor(gx), 0, 1), fy = clamp(gy - Math.floor(gy), 0, 1);
    const a = luts[ay * cols + ax][Math.round(luminance)], b = luts[ay * cols + bx][Math.round(luminance)];
    const c = luts[by * cols + ax][Math.round(luminance)], d = luts[by * cols + bx][Math.round(luminance)];
    const mapped = (a * (1 - fx) + b * fx) * (1 - fy) + (c * (1 - fx) + d * fx) * fy;
    const gain = luminance > 0 ? mapped / luminance : 1;
    for (let channel = 0; channel < 3; channel++) out[p + channel] = clamp(Math.round(data[p + channel] * gain), 0, 255);
  }
  return out;
}

function fft(re, im, offset, stride, n) {
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1; for (; j & bit; bit >>= 1) j ^= bit; j ^= bit;
    if (i < j) { const a = offset + i * stride, b = offset + j * stride; [re[a], re[b]] = [re[b], re[a]]; [im[a], im[b]] = [im[b], im[a]]; }
  }
  for (let length = 2; length <= n; length <<= 1) {
    const angle = -2 * Math.PI / length, stepR = Math.cos(angle), stepI = Math.sin(angle), half = length >> 1;
    for (let start = 0; start < n; start += length) {
      let wr = 1, wi = 0;
      for (let k = 0; k < half; k++) {
        const left = offset + (start + k) * stride, right = offset + (start + k + half) * stride;
        const vr = re[right] * wr - im[right] * wi, vi = re[right] * wi + im[right] * wr;
        re[right] = re[left] - vr; im[right] = im[left] - vi; re[left] += vr; im[left] += vi;
        const next = wr * stepR - wi * stepI; wi = wr * stepI + wi * stepR; wr = next;
      }
    }
  }
}

function nextPowerOfTwo(value) { let n = 1; while (n < value && n < 256) n <<= 1; return n; }
function runFourier(data, width, height) {
  const w = nextPowerOfTwo(Math.min(width, 256)), h = nextPowerOfTwo(Math.min(height, 256));
  const re = new Float64Array(w * h), im = new Float64Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const sx = Math.min(width - 1, Math.floor((x + .5) * width / w)), sy = Math.min(height - 1, Math.floor((y + .5) * height / h)), p = (sy * width + sx) * 4;
    re[y * w + x] = (data[p] * .2126 + data[p + 1] * .7152 + data[p + 2] * .0722) / 255;
  }
  for (let y = 0; y < h; y++) fft(re, im, y * w, 1, w);
  const columnR = new Float64Array(h), columnI = new Float64Array(h);
  for (let x = 0; x < w; x++) { for (let y = 0; y < h; y++) { columnR[y] = re[y * w + x]; columnI[y] = im[y * w + x]; } fft(columnR, columnI, 0, 1, h); for (let y = 0; y < h; y++) { re[y * w + x] = columnR[y]; im[y * w + x] = columnI[y]; } }
  const magnitudes = new Float64Array(w * h); let max = 0;
  for (let i = 0; i < magnitudes.length; i++) { const value = Math.log1p(Math.hypot(re[i], im[i])); magnitudes[i] = value; if (value > max) max = value; }
  const out = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const source = (((y + (h >> 1)) % h) * w + ((x + (w >> 1)) % w)), target = (y * w + x) * 4, value = max ? Math.round(magnitudes[source] * 255 / max) : 0;
    out[target] = out[target + 1] = out[target + 2] = value; out[target + 3] = 255;
  }
  return { data: out, width: w, height: h };
}

function sampleBilinear(data, width, height, x, y, channel) {
  if (x < 0 || y < 0 || x > width - 1 || y > height - 1) return 0;
  const x0 = Math.floor(x), y0 = Math.floor(y), x1 = Math.min(width - 1, x0 + 1), y1 = Math.min(height - 1, y0 + 1), dx = x - x0, dy = y - y0, p = (y0 * width + x0) * 4 + channel;
  const a = data[p], b = data[(y0 * width + x1) * 4 + channel], c = data[(y1 * width + x0) * 4 + channel], d = data[(y1 * width + x1) * 4 + channel];
  return (a * (1 - dx) + b * dx) * (1 - dy) + (c * (1 - dx) + d * dx) * dy;
}
function runRadial(data, width, height, cx, cy, type, intensity, samples) {
  const out = new Uint8ClampedArray(data.length), angle = intensity * .8, zoom = intensity * .6;
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const target = (y * width + x) * 4; let alpha = 0, premul = [0, 0, 0];
    for (let n = 0; n < samples; n++) {
      const t = samples === 1 ? 0 : n / (samples - 1) - .5;
      let sx, sy;
      if (type === "rotate") { const a = -angle * t, dx = x - cx, dy = y - cy; sx = cx + dx * Math.cos(a) - dy * Math.sin(a); sy = cy + dx * Math.sin(a) + dy * Math.cos(a); }
      else { const scale = Math.max(.35, 1 + zoom * t); sx = cx + (x - cx) / scale; sy = cy + (y - cy) / scale; }
      const a = sampleBilinear(data, width, height, sx, sy, 3); alpha += a;
      for (let c = 0; c < 3; c++) premul[c] += sampleBilinear(data, width, height, sx, sy, c) * a / 255;
    }
    out[target + 3] = Math.round(alpha / samples);
    for (let c = 0; c < 3; c++) out[target + c] = alpha ? Math.round(premul[c] * 255 / alpha) : 0;
  }
  return out;
}

function runVignette(data, width, height, cx, cy, strength) {
  const out = new Uint8ClampedArray(data.length), maxR = Math.sqrt(Math.max(cx, width - cx) ** 2 + Math.max(cy, height - cy) ** 2) || 1;
  for (let p = 0; p < data.length; p += 4) {
    const x = (p / 4) % width, y = Math.floor((p / 4) / width), r = Math.min(1, Math.hypot(x - cx, y - cy) / maxR);
    const gain = 1 + strength * r * r;
    out[p] = clamp(Math.round(data[p] * gain), 0, 255); out[p + 1] = clamp(Math.round(data[p + 1] * gain), 0, 255); out[p + 2] = clamp(Math.round(data[p + 2] * gain), 0, 255); out[p + 3] = data[p + 3];
  }
  return out;
}

function runJpegMap(data, width, height) {
  const out = new Uint8ClampedArray(data.length); let boundary = 0, interior = 0, boundaryN = 0, interiorN = 0;
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const p = (y * width + x) * 4; let diff = 0, comps = 0;
    if (x > 0) { const q = p - 4, delta = Math.abs(data[p] - data[q]) + Math.abs(data[p + 1] - data[q + 1]) + Math.abs(data[p + 2] - data[q + 2]); diff += delta / 3; comps++; }
    if (y > 0) { const q = p - width * 4, delta = Math.abs(data[p] - data[q]) + Math.abs(data[p + 1] - data[q + 1]) + Math.abs(data[p + 2] - data[q + 2]); diff += delta / 3; comps++; }
    diff = comps ? diff / comps : 0; const isBoundary = (x > 0 && x % 8 === 0) || (y > 0 && y % 8 === 0);
    if (isBoundary) { boundary += diff; boundaryN++; } else { interior += diff; interiorN++; }
    const value = clamp(Math.round(diff * 2.5), 0, 255); out[p] = value; out[p + 1] = Math.round(value * .25); out[p + 2] = 0; out[p + 3] = data[p + 3];
  }
  return { data: out, boundaryMean: boundaryN ? boundary / boundaryN : 0, interiorMean: interiorN ? interior / interiorN : 0 };
}
function runColorCast(data) {
  const sums = [0, 0, 0], count = [0, 0, 0];
  for (let p = 0; p < data.length; p += 4) if (data[p + 3] > 0) for (let c = 0; c < 3; c++) { sums[c] += data[p + c]; count[c]++; }
  const means = sums.map((sum, c) => count[c] ? sum / count[c] : 0), target = means.reduce((a, b) => a + b, 0) / 3;
  return { stats: { visiblePixels: count[0], meanRed: means[0], meanGreen: means[1], meanBlue: means[2], suggestedRedGain: means[0] ? target / means[0] : 1, suggestedGreenGain: means[1] ? target / means[1] : 1, suggestedBlueGain: means[2] ? target / means[2] : 1, note: "Global channel means are a rough cast estimate; scene content can bias the result." } };
}
function runDefocus(data, width, height) {
  const step = Math.max(1, Math.ceil(Math.max(width, height) / 1024)); let gradient = 0, count = 0;
  const lum = (x, y) => { const p = (y * width + x) * 4; return (.2126 * data[p] + .7152 * data[p + 1] + .0722 * data[p + 2]) / 255; };
  for (let y = step; y < height - step; y += step) for (let x = step; x < width - step; x += step) {
    const gx = lum(x + step, y) - lum(x - step, y), gy = lum(x, y + step) - lum(x, y - step);
    gradient += Math.hypot(gx, gy); count++;
  }
  const mean = count ? gradient / count : 0;
  return { stats: { sampleStep: step, sampleCount: count, meanEdgeGradient: mean, relativeSharpness: Math.min(100, Math.round(mean * 1500)), note: "Heuristic edge-gradient estimate; scene detail, noise, resizing and subject matter affect the score. It is not a calibrated focus measurement." } };
}

self.onmessage = (event) => {
  const { id, operation, data, width, height, ...options } = event.data || {};
  try {
    if (!(data instanceof Uint8ClampedArray) || !Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1 || data.length !== width * height * 4 || width * height > 4_000_000) throw new Error("Image worker input exceeds its 4-megapixel safety limit.");
    let result;
    if (operation === "median") result = { data: runMedian(data, width, height, options.kernel), width, height };
    else if (operation === "clahe") result = { data: runClahe(data, width, height, options.tileSize, options.clipLimit), width, height };
    else if (operation === "fourier") result = runFourier(data, width, height);
    else if (operation === "radial") result = { data: runRadial(data, width, height, options.cx, options.cy, options.type, options.intensity, options.samples), width, height };
    else if (operation === "vignette") result = { data: runVignette(data, width, height, options.cx, options.cy, options.strength), width, height };
    else if (operation === "jpegmap") result = { ...runJpegMap(data, width, height), width, height };
    else if (operation === "cast") result = runColorCast(data);
    else if (operation === "defocus") result = runDefocus(data, width, height);
    else throw new Error("Unknown image operation.");
    if (result.data) { const transfer = result.data.buffer; self.postMessage({ id, ...result }, [transfer]); }
    else self.postMessage({ id, ...result });
  } catch (error) { self.postMessage({ id, error: error instanceof Error ? error.message : "Image operation failed." }); }
};
