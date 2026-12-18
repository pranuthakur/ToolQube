import { createCanvas } from "./local-media";
import { seekVideo } from "./local-video";
import { numberIn } from "./mission-550-input";

type Settings = Record<string, string>;

export function fadeOpacity(time: number, duration: number, fadeIn: number, fadeOut: number) {
  return Math.max(0, Math.min(1, Math.max(fadeIn ? 1 - time / fadeIn : 0, fadeOut ? 1 - (duration - time) / fadeOut : 0)));
}

export function elapsedStamp(time: number, start: number, format: string) {
  const milliseconds = Math.floor((time + start) * 1000 + 1e-6);
  const seconds = Math.floor(milliseconds / 1000);
  const pad = (unit: number) => String(unit).padStart(2, "0");
  if (format === "Seconds (decimal)") return (milliseconds / 1000).toFixed(3) + " s";
  const clock = pad(Math.floor(seconds / 3600)) + ":" + pad(Math.floor(seconds / 60) % 60) + ":" + pad(seconds % 60);
  return format === "HH:MM:SS.mmm" ? clock + "." + String(milliseconds % 1000).padStart(3, "0") : clock;
}

export function channelMatrix(values: Settings) {
  return ["r", "g", "b"].map((output) => ["r", "g", "b"].map((input) => numberIn(values[output + input], -200, 200, "Channel weight") / 100));
}

export function mixChannels(pixels: Uint8ClampedArray, matrix: number[][]) {
  for (let offset = 0; offset < pixels.length; offset += 4) {
    const r = pixels[offset], g = pixels[offset + 1], b = pixels[offset + 2];
    for (let row = 0; row < 3; row++) pixels[offset + row] = r * matrix[row][0] + g * matrix[row][1] + b * matrix[row][2];
  }
}

export function sharpenPixels(image: ImageData, output: ImageData, amount: number) {
  const { width, height, data } = image;
  const target = output.data;
  target.set(data);
  const stride = width * 4;
  for (let y = 1; y < height - 1; y++) for (let x = 1; x < width - 1; x++) {
    const index = y * stride + x * 4;
    for (let channel = 0; channel < 3; channel++) {
      const i = index + channel, center = data[i];
      target[i] = center + amount * (center * 4 - data[i - 4] - data[i + 4] - data[i - stride] - data[i + stride]);
    }
  }
}

export function pixelationRegion(values: Settings, width: number, height: number) {
  const block = numberIn(values.block, 2, 128, "Block size", true);
  const region = values.mode === "Rectangle";
  const x = region ? numberIn(values.x, 0, 99, "Left %") / 100 : 0;
  const y = region ? numberIn(values.y, 0, 99, "Top %") / 100 : 0;
  const w = region ? numberIn(values.w, 1, 100, "Width %") / 100 : 1;
  const h = region ? numberIn(values.h, 1, 100, "Height %") / 100 : 1;
  if (x + w > 1 + 1e-9 || y + h > 1 + 1e-9) throw new Error("The rectangle must fit inside the frame.");
  const left = Math.round(x * width), top = Math.round(y * height);
  return { left, top, width: Math.max(1, Math.round((x + w) * width) - left), height: Math.max(1, Math.round((y + h) * height) - top), block };
}

export function makePixelator(values: Settings, width: number, height: number) {
  const region = pixelationRegion(values, width, height);
  const { left, top, width: w, height: h, block } = region;
  const smallWidth = Math.ceil(w / block), smallHeight = Math.ceil(h / block);
  const small = createCanvas(smallWidth, smallHeight);
  return (context: CanvasRenderingContext2D) => {
    small.context.drawImage(context.canvas, left, top, w, h, 0, 0, smallWidth, smallHeight);
    context.save();
    context.beginPath();
    context.rect(left, top, w, h);
    context.clip();
    context.imageSmoothingEnabled = false;
    context.drawImage(small.canvas, left, top, smallWidth * block, smallHeight * block);
    context.restore();
  };
}

export function frameDifference(a: Uint8ClampedArray, b: Uint8ClampedArray) {
  if (!a.length || a.length !== b.length || a.length % 4) throw new Error("Frames must share nonzero RGBA dimensions.");
  let total = 0;
  for (let index = 0; index < a.length; index += 4) {
    total += Math.abs(a[index] - b[index]) + Math.abs(a[index + 1] - b[index + 1]) + Math.abs(a[index + 2] - b[index + 2]);
  }
  return total / (a.length / 4 * 765);
}

export async function detectScenes(video: HTMLVideoElement, threshold: number, step: number, signal: AbortSignal, progress: (p: number) => void) {
  numberIn(threshold, 0.01, 0.9, "Threshold");
  numberIn(step, 0.2, 10, "Sample interval");
  const interval = Math.max(step, video.duration / 239);
  const count = Math.min(240, Math.ceil(video.duration / interval));
  const { context } = createCanvas(64, 36);
  const candidates: { seconds: number; score: number }[] = [];
  let previous: Uint8ClampedArray<ArrayBuffer> | undefined;
  for (let index = 0; index < count; index++) {
    const seconds = index * interval;
    await seekVideo(video, seconds, signal);
    context.drawImage(video, 0, 0, 64, 36);
    const pixels = context.getImageData(0, 0, 64, 36).data;
    if (previous) {
      const score = frameDifference(previous, pixels);
      if (score >= threshold) candidates.push({ seconds, score });
    }
    previous = pixels;
    progress((index + 1) / count);
  }
  return { candidates, interval, sampledFrames: count };
}
export function luminanceStats(data: Uint8ClampedArray) {
  if (!data.length || data.length % 4) throw new Error("Use a non-empty RGBA frame.");
  const histogram = new Uint32Array(256);
  let total = 0;
  for (let i = 0; i < data.length; i += 4) {
    const luma = Math.round(0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2]);
    histogram[luma]++;
    total += luma;
  }
  const pixels = data.length / 4;
  const percentile = (fraction: number) => {
    let count = 0;
    const goal = Math.max(1, Math.ceil(pixels * fraction));
    for (let value = 0; value < 256; value++) {
      count += histogram[value];
      if (count >= goal) return value;
    }
    return 255;
  };
  return { mean: total / pixels, p10: percentile(.1), median: percentile(.5), p90: percentile(.9),
    shadowFraction: histogram.slice(0, 17).reduce((sum, count) => sum + count, 0) / pixels,
    highlightFraction: histogram.slice(239).reduce((sum, count) => sum + count, 0) / pixels };
}

export async function analyzeLuminance(video: HTMLVideoElement, limit: number, signal: AbortSignal, progress: (fraction: number) => void) {
  numberIn(limit, 2, 180, "Frame count", true);
  const { context } = createCanvas(96, 54);
  const maximum = Math.max(0, video.duration - Math.min(.04, video.duration / 2));
  const samples = [];
  for (let index = 0; index < limit; index++) {
    const seconds = maximum * index / (limit - 1);
    await seekVideo(video, seconds, signal);
    context.drawImage(video, 0, 0, 96, 54);
    samples.push({ seconds, ...luminanceStats(context.getImageData(0, 0, 96, 54).data) });
    progress((index + 1) / limit);
  }
  return samples;
}

export function safeAreaGeometry(width: number, height: number, horizontal: number, vertical: number) {
  numberIn(width, 16, 3840, "Width", true);
  numberIn(height, 16, 3840, "Height", true);
  numberIn(horizontal, 0, 45, "Horizontal inset");
  numberIn(vertical, 0, 45, "Vertical inset");
  if (width * height > 8_294_400) throw new Error("Guide resolution is limited to 8.3 megapixels.");
  const left = Math.round(width * horizontal / 100);
  const top = Math.round(height * vertical / 100);
  return { left, top, width: width - 2 * left, height: height - 2 * top };
}
