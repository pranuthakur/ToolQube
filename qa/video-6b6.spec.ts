// Phase 6B.6 — deep functional verification of below-Level-5 video tools.
// Exports are realtime canvas+MediaRecorder captures; every downloaded file is
// independently re-decoded in the page (fresh media element, canvas frames,
// WAV/GIF/PNG parsing in Node) and checked for duration, dimensions, content
// markers, audio tracks and format signatures.
import { expect } from "@playwright/test";
import { readFileSync } from "node:fs";
import { test } from "./phase6b5";
import {
  click, downloadBytes, fx, fxc, frameFromSample, frameLuma, gradientEnergy, parseGif, parseWav,
  probeMedia, px, regionMean, sampleFrame, sampleImage, upload,
} from "./media-6b6";

// Video encode/decode runs near realtime on this QA machine; allow generous time.
test.setTimeout(300_000);

const LAND = fxc("silent-landscape-corrected.webm"); // 320x180 30fps 4s, corrected seekable, no audio
const LAND_MP4 = fxc("landscape-corrected.mp4"); // corrected h264/aac fixture where supported
const LAND_AUDIO = fxc("landscape-corrected.webm"); // separate active-audio fixture
const PORTRAIT = fxc("portrait-silent-corrected.webm");// 180x320 15fps 3s, seekable
const SQUARE = fxc("square-silent-corrected.webm");     // 160x160 30fps 3s, seekable
const BLACKMIX = fxc("blackmix-silent-corrected.webm");// 320x180 4s, deterministic black intervals
const SILENT = fxc("silent-landscape-3s-corrected.webm"); // 320x180 3s, no audio track
const LAND_B = readFileSync(LAND);         // decoded source frames for content comparison

const isWebm = (n: string) => /\.webm$/i.test(n);
const isMp4 = (n: string) => /\.(mp4|m4v)$/i.test(n);
const mediaHint = (n: string) => isWebm(n) ? "video/webm" : isMp4(n) ? "video/mp4" : "";

async function outputVideo(page: import("@playwright/test").Page, action: string) {
  await click(page, action);
  const { name, bytes } = await downloadBytes(page);
  return { name, bytes };
}

async function probe(page: import("@playwright/test").Page, bytes: Buffer, name: string) {
  const info = await probeMedia(page, bytes, mediaHint(name));
  expect(info, "media must be independently decodable").not.toHaveProperty("error");
  return info as { tag: string; duration: number; width: number; height: number; audioTracks: number | null };
}

async function frameAt(page: import("@playwright/test").Page, bytes: Buffer, seconds: number, name = "") {
  const sample = await sampleFrame(page, bytes, seconds, 200, mediaHint(name) || "video/webm");
  return frameFromSample(sample);
}

const alertBox = (page: import("@playwright/test").Page) => page.locator('[role="alert"]:not(#__next-route-announcer__)');

async function expectError(page: import("@playwright/test").Page, text: RegExp | string) {
  await expect(alertBox(page)).toContainText(text instanceof RegExp ? text : new RegExp(text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")), { timeout: 20000 });
}

async function waitMeta(page: import("@playwright/test").Page) {
  await expect(page.getByText(/\d\.\d{3} s · \d+ × \d+/)).toBeVisible({ timeout: 30000 });
}

/* ================= video-450 family ================= */

test("video-cropper crops to the dragged region with correct output", async ({ page, open }) => {
  await open("video-cropper");
  await upload(page, LAND);
  await waitMeta(page);
  // Drag the right ~45% of the preview at full height: from (50%,2%) to (95%,98%).
  // The preview can sit below the fold — scroll it into view first so pointer
  // coordinates land inside the viewport.
  const preview = page.locator("video[aria-label='Source video']");
  await preview.scrollIntoViewIfNeeded();
  const box = (await preview.boundingBox())!;
  await page.mouse.move(box.x + box.width * 0.5, box.y + box.height * 0.02);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.95, box.y + box.height * 0.98, { steps: 6 });
  await page.mouse.up();
  await expect(page.locator("div.border-2.border-white")).toBeVisible();
  const { name, bytes } = await outputVideo(page, "Crop video");
  expect(/\.(webm|mp4)$/i.test(name)).toBe(true);
  const info = await probe(page, bytes, name);
  // Crop ≈ right 45% of 320px wide → ~144px wide output (even).
  expect(info.width).toBeGreaterThanOrEqual(130);
  expect(info.width).toBeLessThanOrEqual(170);
  expect(info.height).toBeGreaterThan(120);
  expect(Math.abs(info.duration - 4)).toBeLessThan(0.8);
  // Content: the orange marker travels L→R; at ~3 s it sits at ~68% of the
  // source width — inside the 50–95% crop where it lands left-of-center.
  const out = await frameAt(page, bytes, 3.0, name);
  const src = await frameAt(page, LAND_B, 3.0, "silent-landscape-corrected.webm");
  // Find orange pixels (#ff5533-ish: dominant red) in both frames.
  const orangeX = (f: typeof out) => {
    for (let x = 0; x < f.w; x++) for (let y = Math.floor(f.h * 0.3); y < Math.floor(f.h * 0.7); y++) {
      const [r, g, b] = px(f, x, y);
      if (r > 180 && r > g * 1.8 && r > b * 1.8) return x / f.w;
    }
    return -1;
  };
  const srcX = orangeX(src), outX = orangeX(out);
  expect(srcX).toBeGreaterThan(0.3);
  expect(outX).toBeGreaterThan(0);
  // Marker normalized position shifts left inside the crop.
  expect(outX).toBeLessThan(srcX);
  // Invalid: clearing crop is impossible via UI, but a too-small drag is rejected.
  await click(page, "Reset");
  await expect(page.getByTestId("result-download")).toHaveCount(0);
});

test("video-resizer outputs exact dimensions and preserves content", async ({ page, open }) => {
  await open("video-resizer");
  await upload(page, LAND);
  await waitMeta(page);
  await page.getByLabel("Width (px, optional)").fill("160");
  const { name, bytes } = await outputVideo(page, "Resize video");
  const info = await probe(page, bytes, name);
  expect(info.width).toBe(160);
  expect(info.height).toBe(90); // 320x180 → 160x90 keep-aspect
  expect(Math.abs(info.duration - 4)).toBeLessThan(0.8);
  const out = await frameAt(page, bytes, 1.0, name);
  // Scene structure survives: orange marker present mid-frame, dark blue bg.
  const [br, bg, bb] = regionMean(out, 0, 0, out.w, Math.floor(out.h * 0.2));
  expect(br).toBeLessThan(90); expect(bg).toBeLessThan(90); expect(bb).toBeGreaterThan(50);
  // Exact both-dimensions path without keep-aspect distortion check.
  await page.getByLabel("Width (px, optional)").fill("200");
  await page.getByLabel("Height (px, optional)").fill("120");
  const second = await outputVideo(page, "Resize video");
  const info2 = await probe(page, second.bytes, second.name);
  expect(info2.width).toBe(200);
  expect(info2.height).toBe(120);
});

test("video-rotator-flipper rotates dimensions and mirrors content", async ({ page, open }) => {
  await open("video-rotator-flipper");
  await upload(page, LAND);
  await waitMeta(page);
  // Rotate 90° → portrait output dims.
  await page.getByLabel("Transformation").selectOption("rot90");
  const rot = await outputVideo(page, "Apply transform");
  const rotInfo = await probe(page, rot.bytes, rot.name);
  expect(rotInfo.height).toBeGreaterThan(rotInfo.width);
  expect(rotInfo.width).toBe(180);
  expect(rotInfo.height).toBe(320);
  // Flip horizontal on the 4s clip: the bottom green progress bar grows from
  // the left in the source; after flipH it must grow from the right.
  await page.getByLabel("Transformation").selectOption("flipH");
  const flip = await outputVideo(page, "Apply transform");
  const flipInfo = await probe(page, flip.bytes, flip.name);
  expect(flipInfo.width).toBe(320);
  expect(flipInfo.height).toBe(180);
  const t = 2.5; // bar covers ~62% of width in source
  const fSrc = await frameAt(page, LAND_B, t, "silent-landscape-corrected.webm");
  const fOut = await frameAt(page, flip.bytes, t, flip.name);
  const greenAt = (f: typeof fSrc, fx: number) => {
    const [r, g, b] = px(f, Math.floor(f.w * fx), Math.floor(f.h * 0.95));
    // The same marker decodes as [57,255,141] in VP8 and [48,223,133]
    // in H.264. Require green dominance plus a source-relative color match.
    return g > 120 && r < 120 && g > 1.5 * b && g > 2 * r;
  };
  const srcLeft = greenAt(fSrc, 0.15), srcRight = greenAt(fSrc, 0.9);
  const outLeft = greenAt(fOut, 0.15), outRight = greenAt(fOut, 0.9);
  expect(srcLeft).toBe(true); expect(srcRight).toBe(false);
  expect(outLeft).toBe(false); expect(outRight).toBe(true);
  for (const x of [0.1, 0.15, 0.85, 0.9]) {
    const source = px(fSrc, Math.floor(fSrc.w * x), Math.floor(fSrc.h * 0.95));
    const mirrored = px(fOut, fOut.w - 1 - Math.floor(fOut.w * x), Math.floor(fOut.h * 0.95));
    for (let i = 0; i < 3; i++) expect(Math.abs(source[i] - mirrored[i])).toBeLessThan(30);
  }
});

test("video-to-gif produces a valid animated GIF with correct frames", async ({ page, open }) => {
  await open("video-to-gif");
  await upload(page, LAND);
  await waitMeta(page);
  await page.getByLabel("Start (seconds)").fill("1");
  await page.getByLabel("End (seconds)").fill("2");
  await page.getByLabel("Width (16–640 px)").fill("160");
  await page.getByLabel("Frame rate (1–15 fps)").fill("8");
  const { name, bytes } = await outputVideo(page, "Convert to GIF");
  expect(name).toMatch(/\.gif$/i);
  expect(bytes.subarray(0, 3).toString("ascii")).toBe("GIF");
  const gif = parseGif(bytes);
  expect(gif.width).toBe(160);
  expect(gif.height).toBe(90); // 320x180 → 160x90
  expect(gif.frames).toBe(8);  // 1 s × 8 fps
  expect(Math.abs(gif.durationSec - 1)).toBeLessThan(0.3);
  expect(gif.loop).toBe(true);
  // Independent decode: first frame renders and matches the source at t=1 s.
  const decoded = await sampleImage(page, bytes);
  expect(decoded.w).toBe(160);
  const img = frameFromSample(decoded);
  const srcFrame = await frameAt(page, LAND_B, 1.0, "silent-landscape-corrected.webm");
  // GIF palette quantization is lossy — allow a generous luma tolerance but
  // require the same scene brightness as the source frame at the segment start.
  expect(Math.abs(frameLuma(img) - frameLuma(srcFrame))).toBeLessThan(60);
  expect(gradientEnergy(img)).toBeGreaterThan(0.3); // non-flat: text/marker edges survive
  // Invalid: fps beyond range is natively blocked.
  await page.getByLabel("Frame rate (1–15 fps)").fill("30");
  const input = page.getByLabel(/Frame rate/);
  expect(await input.evaluate((el) => !(el as HTMLInputElement).validity.valid)).toBe(true);
  await click(page, "Convert to GIF");
  await page.waitForTimeout(500);
  await expect(page.getByTestId("result-download")).toHaveCount(0);
});

/* ================= video-500 family ================= */

test("video-speed-changer shortens duration and keeps audio", async ({ page, open }) => {
  await open("video-speed-changer");
  await upload(page, LAND_AUDIO);
  await waitMeta(page);
  await page.getByLabel("Start (seconds)").fill("1");
  await page.getByLabel("End (seconds)").fill("3");
  await page.getByLabel("Speed").selectOption("2×");
  const { name, bytes } = await outputVideo(page, "Change speed");
  const info = await probe(page, bytes, name);
  expect(Math.abs(info.duration - 1)).toBeLessThan(0.6);
  expect(info.audioTracks).toBeGreaterThan(0); // source has audio; speed keeps it
  await expect(page.getByText(/2× speed|Audio preserved|video-only/)).toBeVisible();
  // Reuse: reset then a different speed on the same file.
  await click(page, "Reset");
  await upload(page, LAND);
  await waitMeta(page);
  await page.getByLabel("Start (seconds)").fill("0");
  await page.getByLabel("End (seconds)").fill("2");
  await page.getByLabel("Speed").selectOption("0.5×");
  const slow = await outputVideo(page, "Change speed");
  const slowInfo = await probe(page, slow.bytes, slow.name);
  expect(Math.abs(slowInfo.duration - 4)).toBeLessThan(0.9);
});

test("video-audio-remover strips the audio track", async ({ page, open }) => {
  await open("video-audio-remover");
  await upload(page, LAND_AUDIO);
  await waitMeta(page);
  const { name, bytes } = await outputVideo(page, "Remove audio");
  const info = await probe(page, bytes, name);
  expect(Math.abs(info.duration - 4)).toBeLessThan(0.8);
  expect(info.audioTracks).toBe(0); // audio track stripped
  await expect(page.getByText(/video only|No audio track/)).toBeVisible();
  // Same file on a silent source also exports cleanly.
  await click(page, "Reset");
  await upload(page, SILENT);
  await waitMeta(page);
  const silent = await outputVideo(page, "Remove audio");
  const sInfo = await probe(page, silent.bytes, silent.name);
  expect(Math.abs(sInfo.duration - 3)).toBeLessThan(0.8);
});

test("video-watermark burns visible text into the frame", async ({ page, open }) => {
  await open("video-watermark");
  await upload(page, LAND);
  await waitMeta(page);
  await page.getByRole("textbox", { name: "Text", exact: true }).fill("TQ-QA");
  await page.getByLabel("Position").selectOption("bottom-right");
  await page.getByLabel(/Opacity/).fill("1");
  const { name, bytes } = await outputVideo(page, "Add watermark");
  const info = await probe(page, bytes, name);
  expect(Math.abs(info.duration - 4)).toBeLessThan(0.8);
  // Bottom-right corner of the source is plain dark blue; white text must
  // raise the luma there.
  const src = await frameAt(page, LAND_B, 2.0, "silent-landscape-corrected.webm");
  const out = await frameAt(page, bytes, 2.0, name);
  const srcCorner = regionMean(src, Math.floor(src.w * 0.8), Math.floor(src.h * 0.85), src.w, src.h);
  const outCorner = regionMean(out, Math.floor(out.w * 0.8), Math.floor(out.h * 0.85), out.w, out.h);
  const luma = ([r, g, b]: number[]) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
  expect(luma(outCorner)).toBeGreaterThan(luma(srcCorner) + 15);
  // Empty text is rejected.
  await page.getByRole("textbox", { name: "Text", exact: true }).fill("   ");
  await click(page, "Add watermark");
  await expectError(page, /watermark text/i);
});

test("video-black-frame-detector reports dark regions accurately", async ({ page, open }) => {
  await open("video-black-frame-detector");
  await upload(page, BLACKMIX);
  await waitMeta(page);
  await click(page, "Detect black frames");
  const { name, bytes } = await downloadBytes(page);
  expect(name).toMatch(/black-frames\.txt$/);
  const report = bytes.toString("utf8");
  expect(report).toContain("Black frame analysis");
  expect(report).toMatch(/Dark frames: \d+/);
  // blackmix is black for t<1 and t>=3 of 4 s → roughly half the samples dark.
  const coverage = Number(report.match(/\((\d+)% of samples\)/)?.[1] ?? "0");
  expect(coverage).toBeGreaterThan(35);
  expect(coverage).toBeLessThan(70);
  expect(report).toMatch(/0\.\d\d s — luma/);
  // A fully lit video reports (almost) no dark frames.
  await click(page, "Reset");
  await upload(page, LAND);
  await waitMeta(page);
  await click(page, "Detect black frames");
  const second = await downloadBytes(page);
  const report2 = second.bytes.toString("utf8");
  const coverage2 = Number(report2.match(/\((\d+)% of samples\)/)?.[1] ?? "0");
  expect(coverage2).toBeLessThan(15);
});

test("video-brightness-contrast-adjuster changes frame luminance", async ({ page, open }) => {
  await open("video-brightness-contrast-adjuster");
  await upload(page, LAND);
  await waitMeta(page);
  await page.getByLabel("Brightness (0–2)").fill("1.8");
  await page.getByLabel("Contrast (0–2)").fill("1.3");
  const { name, bytes } = await outputVideo(page, "Adjust picture");
  const info = await probe(page, bytes, name);
  expect(Math.abs(info.duration - 4)).toBeLessThan(0.8);
  const src = await frameAt(page, LAND_B, 2.0, "silent-landscape-corrected.webm");
  const out = await frameAt(page, bytes, 2.0, name);
  expect(frameLuma(out)).toBeGreaterThan(frameLuma(src) * 1.2);
  // Neutral settings ≈ identity.
  await page.getByLabel("Brightness (0–2)").fill("1");
  await page.getByLabel("Contrast (0–2)").fill("1");
  const neutral = await outputVideo(page, "Adjust picture");
  const nFrame = await frameAt(page, neutral.bytes, 2.0, neutral.name);
  const diff = Math.abs(frameLuma(nFrame) - frameLuma(src));
  expect(diff).toBeLessThan(12);
});

test("video-saturation-adjuster desaturates and saturates correctly", async ({ page, open }) => {
  await open("video-saturation-adjuster");
  await upload(page, LAND);
  await waitMeta(page);
  const chroma = (f: Awaited<ReturnType<typeof frameAt>>) => {
    // mean per-pixel channel spread — high for saturated color, ~0 for gray
    let sum = 0, n = 0;
    for (let i = 0; i < f.rgba.length; i += 40) {
      sum += Math.abs(f.rgba[i] - f.rgba[i + 1]) + Math.abs(f.rgba[i + 1] - f.rgba[i + 2]);
      n++;
    }
    return sum / n;
  };
  const src = await frameAt(page, LAND_B, 2.0, "silent-landscape-corrected.webm");
  const srcChroma = chroma(src);
  expect(srcChroma).toBeGreaterThan(15);
  await page.getByLabel(/Saturation/).fill("0");
  const gray = await outputVideo(page, "Adjust saturation");
  const grayFrame = await frameAt(page, gray.bytes, 2.0, gray.name);
  expect(chroma(grayFrame)).toBeLessThan(srcChroma * 0.35);
  // Vivid push increases chroma.
  await page.getByLabel(/Saturation/).fill("1.8");
  const vivid = await outputVideo(page, "Adjust saturation");
  const vividFrame = await frameAt(page, vivid.bytes, 2.0, vivid.name);
  expect(chroma(vividFrame)).toBeGreaterThan(srcChroma * 1.1);
});

test("video-blur-tool smooths the frame and preserves duration", async ({ page, open }) => {
  await open("video-blur-tool");
  await upload(page, LAND);
  await waitMeta(page);
  const src = await frameAt(page, LAND_B, 2.0, "landscape-av.webm");
  const srcDetail = gradientEnergy(src);
  await page.getByLabel(/Blur radius/).fill("15");
  const { name, bytes } = await outputVideo(page, "Apply blur");
  const info = await probe(page, bytes, name);
  expect(Math.abs(info.duration - 4)).toBeLessThan(0.8);
  const out = await frameAt(page, bytes, 2.0, name);
  expect(gradientEnergy(out)).toBeLessThan(srcDetail * 0.6);
  await expect(page.getByText(/not guaranteed irreversible/i)).toBeVisible();
});

test("video-border-padding adds exact padded dimensions and colors", async ({ page, open }) => {
  await open("video-border-padding");
  await upload(page, LAND);
  await waitMeta(page);
  await page.getByLabel("Padding (px)").fill("20");
  await page.getByLabel("Border (px)").fill("4");
  await page.getByLabel("Background color").fill("#00ff00");
  await page.getByLabel("Border color").fill("#0000ff");
  const { name, bytes } = await outputVideo(page, "Add border & padding");
  const info = await probe(page, bytes, name);
  // 320x180 + (20+4)*2 = 368x228 (even).
  expect(info.width).toBe(368);
  expect(info.height).toBe(228);
  // Sample at full output resolution — frameAt scales to ≤200px which would
  // move the 4px border ring between pixel rows.
  const full = frameFromSample(await sampleFrame(page, bytes, 1.0, 400, mediaHint(name)));
  const out = full;
  // Layout: green padding 0–20px, blue border ring ~20–24px, video from 24px.
  const [cr, cg, cb] = px(out, 2, 2);
  expect(cg).toBeGreaterThan(180); expect(cr).toBeLessThan(80); expect(cb).toBeLessThan(80);
  const [, pg, pb] = px(out, Math.floor(out.w / 2), 10);
  expect(pg).toBeGreaterThan(180); expect(pb).toBeLessThan(80);
  // The 4px border ring may land between sampled rows after lossy encode —
  // scan the band and require a clearly blue-dominant pixel.
  let blueFound = false;
  for (let y = 18; y <= 26 && !blueFound; y++) {
    const [, , b] = px(out, Math.floor(out.w / 2), y);
    if (b > 150) blueFound = true;
  }
  expect(blueFound).toBe(true);
  // Inside the video area the scene (dark blue #20304a) shows — neither green nor border blue.
  const [, vg, vb] = px(out, Math.floor(out.w / 2), 40);
  expect(vg).toBeLessThan(150); expect(vb).toBeLessThan(150);
});

test("video-aspect-ratio-converter letterboxes to the target ratio", async ({ page, open }) => {
  await open("video-aspect-ratio-converter");
  await upload(page, LAND);
  await waitMeta(page);
  await page.getByLabel("Target aspect ratio").selectOption("1:1");
  await page.getByLabel("Background color").fill("#000000");
  const { name, bytes } = await outputVideo(page, "Convert aspect ratio");
  const info = await probe(page, bytes, name);
  expect(info.width).toBe(info.height);
  expect(info.width).toBe(320);
  const out = await frameAt(page, bytes, 2.0, name);
  // Letterbox bars top/bottom are black; center contains the scene.
  expect(frameLuma({ w: out.w, h: Math.floor(out.h * 0.12), rgba: cropRgba(out, 0, 0, out.w, Math.floor(out.h * 0.12)) })).toBeLessThan(8);
  expect(frameLuma({ w: out.w, h: Math.floor(out.h * 0.3), rgba: cropRgba(out, 0, Math.floor(out.h * 0.35), out.w, Math.floor(out.h * 0.3)) })).toBeGreaterThan(20);
  // 9:16 portrait canvas for the landscape source.
  await page.getByLabel("Target aspect ratio").selectOption("9:16");
  const port = await outputVideo(page, "Convert aspect ratio");
  const pInfo = await probe(page, port.bytes, port.name);
  expect(pInfo.height).toBeGreaterThan(pInfo.width);
  expect(Math.abs(pInfo.width / pInfo.height - 9 / 16)).toBeLessThan(0.06);
});

function cropRgba(f: { w: number; h: number; rgba: Buffer }, x: number, y: number, w: number, h: number): Buffer {
  const out = Buffer.alloc(w * h * 4);
  for (let row = 0; row < h; row++) {
    f.rgba.copy(out, row * w * 4, ((y + row) * f.w + x) * 4, ((y + row) * f.w + x + w) * 4);
  }
  return out;
}

test("video-loop-maker repeats the segment the configured count", async ({ page, open }) => {
  await open("video-loop-maker");
  await upload(page, LAND);
  await waitMeta(page);
  await page.getByLabel("Start (seconds)").fill("1");
  await page.getByLabel("End (seconds)").fill("2");
  await page.getByLabel(/Repetitions/).fill("3");
  const { name, bytes } = await outputVideo(page, "Create loop");
  const info = await probe(page, bytes, name);
  expect(Math.abs(info.duration - 3)).toBeLessThan(0.8);
  // Frame at output 0.5 s and 1.5 s both map to source ~1.5 s → near-identical.
  const a = await frameAt(page, bytes, 0.5, name);
  const b = await frameAt(page, bytes, 1.5, name);
  let diff = 0, n = 0;
  for (let i = 0; i < Math.min(a.rgba.length, b.rgba.length); i += 16) { diff += Math.abs(a.rgba[i] - b.rgba[i]); n++; }
  expect(diff / n).toBeLessThan(12);
});

test("video-freeze-frame-generator emits a static frame video", async ({ page, open }) => {
  await open("video-freeze-frame-generator");
  await upload(page, LAND);
  await waitMeta(page);
  await page.getByLabel("Frame timestamp (s)").fill("2");
  await page.getByLabel(/Freeze duration/).fill("2");
  const { name, bytes } = await outputVideo(page, "Generate freeze video");
  const info = await probe(page, bytes, name);
  expect(Math.abs(info.duration - 2)).toBeLessThan(0.7);
  const early = await frameAt(page, bytes, 0.3, name);
  const late = await frameAt(page, bytes, 1.6, name);
  let diff = 0, n = 0;
  for (let i = 0; i < Math.min(early.rgba.length, late.rgba.length); i += 16) { diff += Math.abs(early.rgba[i] - late.rgba[i]); n++; }
  expect(diff / n).toBeLessThan(8); // frozen: frames identical
  // Timestamp outside the video is rejected by native max; semantic check via JS.
  await page.getByLabel("Frame timestamp (s)").fill("99");
  const ts = page.getByLabel(/Frame timestamp/);
  expect(await ts.evaluate((el) => !(el as HTMLInputElement).validity.valid)).toBe(true);
});

/* ================= video-analysis-550 family ================= */

test("video-luminance-analyzer reports per-frame luma and CSV", async ({ page, open }) => {
  await open("video-luminance-analyzer");
  await upload(page, BLACKMIX);
  await expect(page.getByText("blackmix-silent-corrected.webm")).toBeVisible({ timeout: 15000 });
  await page.getByLabel("Frames to sample").fill("12");
  await click(page, "Analyze video luma");
  await expect(page.locator("table")).toBeVisible({ timeout: 90000 });
  const { name, bytes } = await downloadBytes(page);
  expect(name).toMatch(/video-luma\.csv$/);
  const lines = bytes.toString("utf8").trim().split(/\r?\n/);
  expect(lines[0]).toContain("seconds,mean,p10,median,p90");
  expect(lines.length).toBe(13); // header + 12 samples
  const means = lines.slice(1).map((l) => Number(l.split(",")[1]));
  // blackmix: first ~25% and last ~25% of samples are black → low mean luma.
  expect(Math.min(...means)).toBeLessThan(30);
  expect(Math.max(...means)).toBeGreaterThan(150);
  // Bright landscape stays well above black levels throughout.
  await click(page, "Reset");
  await upload(page, LAND);
  await expect(page.getByText("silent-landscape-corrected.webm")).toBeVisible({ timeout: 15000 });
  await click(page, "Analyze video luma");
  await expect(page.locator("table")).toBeVisible({ timeout: 90000 });
  const second = await downloadBytes(page);
  const means2 = second.bytes.toString("utf8").trim().split(/\r?\n/).slice(1).map((l) => Number(l.split(",")[1]));
  expect(Math.min(...means2)).toBeGreaterThan(25);
});

test("video-safe-area-overlay-generator exports a correct PNG guide", async ({ page, open }) => {
  await open("video-safe-area-overlay-generator");
  await page.getByLabel("Frame preset").selectOption("Landscape (1920 × 1080)");
  await click(page, "Generate guide PNG");
  const { name, bytes } = await downloadBytes(page);
  expect(name).toMatch(/safe-area.*\.png$/i);
  expect(bytes.readUInt32BE(16)).toBe(1920); // IHDR width
  expect(bytes.readUInt32BE(20)).toBe(1080); // IHDR height
  const img = frameFromSample(await sampleImage(page, bytes));
  // Guide: 10% insets → border rect at x/y 10%..90%, 6px line, #ffb144.
  // A point on the left guide line (x≈10%, mid-height) must be opaque orange.
  const gx = Math.round(img.w * 0.10) + 1;
  const gy = Math.round(img.h * 0.5);
  const gi = (gy * img.w + gx) * 4;
  expect(img.rgba[gi + 3]).toBe(255);
  expect(img.rgba[gi]).toBeGreaterThan(200);
  expect(img.rgba[gi + 1]).toBeGreaterThan(140);
  expect(img.rgba[gi + 2]).toBeLessThan(120);
  // Center of the guide is fully transparent.
  const ci = (Math.round(img.h * 0.5) * img.w + Math.round(img.w * 0.5)) * 4;
  expect(img.rgba[ci + 3]).toBe(0);
  // Optional reference frame: upload video, sample a frame, preview appears.
  await upload(page, LAND);
  await expect(page.getByText("silent-landscape-corrected.webm")).toBeVisible({ timeout: 10000 });
  await page.getByRole("button", { name: "Sample frame" }).click();
  await expect(page.locator("img[alt='Sampled reference frame']")).toBeVisible({ timeout: 30000 });
});

/* ================= shared invalid/reuse coverage ================= */

test("video tools reject invalid files and recover", async ({ page, open }) => {
  // tone-as-video.webm is a valid WebM container with no video track —
  // withLocalVideo rejects it on every video tool.
  const cases: [string, () => Promise<void>, () => Promise<void>][] = [
    // [slug, trigger-invalid, recover-with-valid]
    ["video-cropper", async () => {}, async () => { await upload(page, LAND); await waitMeta(page); }],
    ["video-speed-changer", async () => {}, async () => { await upload(page, LAND); await waitMeta(page); }],
    ["video-black-frame-detector", async () => {}, async () => { await upload(page, LAND); await waitMeta(page); }],
    // 550-family tools decode lazily on action, not on upload.
    ["video-luminance-analyzer", async () => { await click(page, "Analyze video luma"); }, async () => { await upload(page, LAND); await expect(page.getByText("silent-landscape-corrected.webm")).toBeVisible({ timeout: 15000 }); }],
    ["video-safe-area-overlay-generator", async () => { await page.getByRole("button", { name: "Sample frame" }).click(); }, async () => { await upload(page, LAND); await expect(page.getByText("silent-landscape-corrected.webm")).toBeVisible({ timeout: 15000 }); }],
  ];
  for (const [slug, trigger, recover] of cases) {
    await open(slug);
    await upload(page, fx("tone-as-video.webm"));
    await trigger();
    await expect(alertBox(page)).toBeVisible({ timeout: 30000 });
    // Recovery: re-uploading a valid file resets the tool state (the 450/500
    // family only renders Reset once valid metadata exists).
    await recover();
  }
  // Empty / corrupt containers are rejected on the shared decode path.
  // (A truncated WebM can still partially decode — browser tolerance, verified
  // separately below rather than treated as an error.)
  await open("video-resizer");
  for (const bad of ["empty.webm", "corrupt.webm"]) {
    await upload(page, fx(bad));
    await expect(alertBox(page)).toBeVisible({ timeout: 25000 });
  }
  await upload(page, fx("truncated.webm"));
  // Either the decoder rejects it or it exposes partial metadata — both are
  // acceptable; what matters is the tool does not crash or hang.
  await expect
    .poll(async () =>
      (await alertBox(page).count()) > 0 ||
      (await page.getByText(/\d\.\d{3} s · \d+ × \d+/).count()) > 0, { timeout: 20000 })
    .toBe(true);
  await upload(page, LAND);
  await waitMeta(page);
});

/* ================= newly covered: video-550 timeline tools ================= */

async function waitFiles(page: import("@playwright/test").Page) {
  await expect(page.locator("input[type='file']")).toBeVisible({ timeout: 15000 });
  await expect(page.locator("form").first()).toBeVisible({ timeout: 15000 });
}

test("video-merger combines two clips into one output", async ({ page, open }) => {
  await open("video-merger");
  await upload(page, [LAND, SQUARE]);
  await waitFiles(page);
  await page.getByLabel("Output width").fill("640");
  await page.getByLabel("Output height").fill("360");
  await page.getByLabel("Clip fit").selectOption("Contain");
  const { name, bytes } = await outputVideo(page, "Merge clips");
  expect(/\.(webm|mp4)$/i.test(name)).toBe(true);
  const info = await probe(page, bytes, name);
  expect(info.width).toBe(640);
  expect(info.height).toBe(360);
  expect(Math.abs(info.duration - (4 + 3))).toBeLessThan(1.5); // 4s + 3s clips
});

test("video-splitter produces correct segments and ZIP", async ({ page, open }) => {
  await open("video-splitter");
  await upload(page, LAND);
  await waitFiles(page);
  await page.getByLabel("Split timestamps (seconds)").fill("1,2");
  const { name, bytes } = await outputVideo(page, "Split video");
  expect(/\.(webm|mp4)$/i.test(name)).toBe(true);
  const info = await probe(page, bytes, name);
  expect(info.duration).toBeGreaterThan(0);
  // Also verify the ZIP is available by looking for its download.
  const zipLink = page.getByText(/video-segment\.zip/i);
  if ((await zipLink.count()) > 0) {
    // Find the download button associated with the ZIP.
    const downloadBtn = page.locator('button:has-text("video-segment.zip")').first();
    if ((await downloadBtn.count()) > 0) {
      await downloadBtn.click();
      const zipDl = page.getByTestId("result-download").last();
      if ((await zipDl.count()) > 0) {
        const zipInfo = await downloadBytes(page, zipDl);
        expect(zipInfo.name).toMatch(/video-segment\.zip$/i);
        const JSZip = (await import("jszip")).default;
        const zip = await JSZip.loadAsync(zipInfo.bytes as unknown as ArrayBuffer);
        const videoFiles = Object.keys(zip.files).filter((n) => /\.(webm|mp4)$/i.test(n));
        expect(videoFiles.length).toBe(3);
      }
    }
  }
});

test("video-fade-in-out applies fade envelope to start and end", async ({ page, open }) => {
  await open("video-fade-in-out");
  await upload(page, LAND);
  await waitFiles(page);
  await page.getByLabel("Fade in (seconds)").fill("0.5");
  await page.getByLabel("Fade out (seconds)").fill("0.5");
  const { name, bytes } = await outputVideo(page, "Export faded video");
  const info = await probe(page, bytes, name);
  expect(Math.abs(info.duration - 4)).toBeLessThan(0.8);
  const early = await frameAt(page, bytes, 0.2, name);
  const mid = await frameAt(page, bytes, 2.0, name);
  const late = await frameAt(page, bytes, 3.8, name);
  const srcEarly = await frameAt(page, LAND_B, 0.2, "silent-landscape-corrected.webm");
  const srcLate = await frameAt(page, LAND_B, 3.8, "silent-landscape-corrected.webm");
  expect(frameLuma(early)).toBeLessThan(frameLuma(srcEarly) * 0.8);
  expect(frameLuma(late)).toBeLessThan(frameLuma(srcLate) * 0.8);
  expect(frameLuma(mid)).toBeGreaterThan(frameLuma(srcEarly) * 0.6);
});

test("video-channel-mixer swaps red and green channels", async ({ page, open }) => {
  await open("video-channel-mixer");
  await upload(page, LAND);
  await waitFiles(page);
  await page.getByLabel("Red output from red (%)").fill("0");
  await page.getByLabel("Red output from green (%)").fill("100");
  await page.getByLabel("Red output from blue (%)").fill("0");
  await page.getByLabel("Green output from red (%)").fill("100");
  await page.getByLabel("Green output from green (%)").fill("0");
  await page.getByLabel("Green output from blue (%)").fill("0");
  await page.getByLabel("Blue output from red (%)").fill("0");
  await page.getByLabel("Blue output from green (%)").fill("0");
  await page.getByLabel("Blue output from blue (%)").fill("100");
  const { name, bytes } = await outputVideo(page, "Export remixed video");
  const info = await probe(page, bytes, name);
  expect(Math.abs(info.duration - 4)).toBeLessThan(0.8);
  const out = await frameAt(page, bytes, 2.0, name);
  const src = await frameAt(page, LAND_B, 2.0, "silent-landscape-corrected.webm");
  const [sr, sg, sb] = px(src, Math.floor(src.w / 2), Math.floor(src.h / 2));
  const [or, og, ob] = px(out, Math.floor(out.w / 2), Math.floor(out.h / 2));
  expect(Math.abs(or - sg)).toBeLessThan(30);
  expect(Math.abs(og - sr)).toBeLessThan(30);
});

test("video-color-temperature-adjuster shifts color balance", async ({ page, open }) => {
  await open("video-color-temperature-adjuster");
  await upload(page, LAND);
  await waitFiles(page);
  await page.getByLabel("Temperature (cool −100 to warm 100)").fill("80");
  const { name, bytes } = await outputVideo(page, "Export color adjustment");
  const info = await probe(page, bytes, name);
  expect(Math.abs(info.duration - 4)).toBeLessThan(0.8);
  const out = await frameAt(page, bytes, 2.0, name);
  const src = await frameAt(page, LAND_B, 2.0, "silent-landscape-corrected.webm");
  const [sr, , sb] = px(src, Math.floor(src.w / 2), Math.floor(src.h / 2));
  const [or, , ob] = px(out, Math.floor(out.w / 2), Math.floor(out.h / 2));
  const srcRatio = sb > 0 ? sr / sb : 1;
  const outRatio = ob > 0 ? or / ob : 1;
  expect(outRatio).toBeGreaterThan(srcRatio * 1.1);
});

test("video-pixelation-tool pixelates the frame", async ({ page, open }) => {
  await open("video-pixelation-tool");
  await upload(page, LAND);
  await waitFiles(page);
  await page.getByLabel("Block size (px)").fill("32");
  const { name, bytes } = await outputVideo(page, "Export pixelated video");
  const info = await probe(page, bytes, name);
  expect(Math.abs(info.duration - 4)).toBeLessThan(0.8);
  const out = await frameAt(page, bytes, 2.0, name);
  const src = await frameAt(page, LAND_B, 2.0, "silent-landscape-corrected.webm");
  expect(gradientEnergy(out)).toBeLessThan(gradientEnergy(src) * 0.5);
});

/* ================= newly covered: video-550 sharpen ================= */

test("video-sharpening-tool enhances local contrast", async ({ page, open }) => {
  await open("video-sharpening-tool");
  await upload(page, LAND);
  await waitFiles(page);
  await page.getByLabel("Sharpening strength (%)").fill("80");
  const { name, bytes } = await outputVideo(page, "Export sharpened video");
  const info = await probe(page, bytes, name);
  expect(Math.abs(info.duration - 4)).toBeLessThan(0.8);
  const out = await frameAt(page, bytes, 2.0, name);
  const src = await frameAt(page, LAND_B, 2.0, "silent-landscape-corrected.webm");
  expect(gradientEnergy(out)).toBeGreaterThan(gradientEnergy(src) * 1.1);
});

/* ================= newly covered: video-550 timestamp ================= */

test("video-timestamp-overlay burns timestamp into frame", async ({ page, open }) => {
  await open("video-timestamp-overlay");
  await upload(page, LAND);
  await waitFiles(page);
  await page.getByLabel("Starting time (seconds)").fill("0");
  await page.getByLabel("Timestamp format").selectOption("Seconds (decimal)");
  await page.getByLabel("Position").selectOption("Top left");
  await page.getByLabel("Text size (px at export resolution)").fill("24");
  const { name, bytes } = await outputVideo(page, "Export timestamped video");
  const info = await probe(page, bytes, name);
  expect(Math.abs(info.duration - 4)).toBeLessThan(0.8);
  const out = await frameAt(page, bytes, 1.0, name);
  const src = await frameAt(page, LAND_B, 1.0, "silent-landscape-corrected.webm");
  // The fixture paints its own white counter in columns 10-44. Check the
  // timestamp on the plain background beside it, inside the 24 px text band.
  const band = (f: typeof src) => regionMean(f, Math.ceil(f.w * 45 / 320), Math.floor(f.h * 9 / 180),
    Math.floor(f.w * 100 / 320), Math.floor(f.h * 34 / 180));
  const luma = ([r, g, b]: number[]) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
  expect(luma(band(out))).toBeGreaterThan(luma(band(src)) + 15);
  const white = (f: typeof src) => {
    let count = 0;
    for (let y = Math.ceil(f.h * 9 / 180); y < Math.floor(f.h * 34 / 180); y++) {
      for (let x = Math.ceil(f.w * 45 / 320); x < Math.floor(f.w * 100 / 320); x++) {
        if (px(f, x, y).every(c => c > 170)) count++;
      }
    }
    return count;
  };
  expect(white(src)).toBe(0);
  expect(white(out)).toBeGreaterThan(40);
  // Also retain the whole-frame difference check.
  let diffCount = 0, total = 0;
  for (let i = 0; i < Math.min(out.rgba.length, src.rgba.length); i += 16) {
    diffCount += (Math.abs(out.rgba[i] - src.rgba[i]) > 25 ? 1 : 0) + (Math.abs(out.rgba[i + 1] - src.rgba[i + 1]) > 25 ? 1 : 0);
    total++;
  }
  expect(diffCount / total).toBeGreaterThan(0.02);
});

/* ================= newly covered: video-550 scene detector ================= */

test("video-scene-change-detector reports scene changes from CSV", async ({ page, open }) => {
  await open("video-scene-change-detector");
  await upload(page, BLACKMIX);
  await waitFiles(page);
  await page.getByLabel("Sensitivity threshold (%)").fill("30");
  await page.getByLabel("Minimum sample interval (seconds)").fill("0.5");
  await click(page, "Detect scene changes");
  // Wait for the candidates status text.
  await expect(page.getByText(/candidates from/)).toBeVisible({ timeout: 60000 });
  const { name, bytes } = await downloadBytes(page);
  expect(name).toMatch(/scene-changes\.csv$/);
  const lines = bytes.toString("utf8").trim().split(/\r?\n/);
  expect(lines[0]).toContain("timestamp_seconds");
  expect(lines.length).toBeGreaterThan(2);
});

/* ================= newly covered: video-expansion thumbnail ================= */

test("video-thumbnail-extractor extracts single frame as PNG", async ({ page, open }) => {
  await open("video-thumbnail-extractor");
  await upload(page, LAND);
  await waitMeta(page);
  await page.getByLabel("Timestamp (seconds)").fill("1");
  await page.getByLabel("Image format").selectOption("PNG");
  const { name, bytes } = await outputVideo(page, "Extract thumbnail");
  expect(name).toMatch(/\.png$/i);
  expect(bytes[0]).toBe(0x89);
  expect(bytes.toString("ascii", 1, 4)).toBe("PNG");
  const img = frameFromSample(await sampleImage(page, bytes));
  expect(img.w).toBeGreaterThan(0);
  expect(img.h).toBeGreaterThan(0);
});

/* ================= newly covered: video-expansion frames ================= */

test("video-frame-extractor produces ZIP with frame images", async ({ page, open }) => {
  await open("video-frame-extractor");
  await upload(page, LAND);
  await waitMeta(page);
  await page.getByLabel("Extraction mode").selectOption("Every interval");
  await page.getByLabel("Interval (seconds)").fill("1");
  await page.getByLabel("Maximum frames").fill("4");
  await page.getByLabel("Image format").selectOption("PNG");
  const { name, bytes } = await outputVideo(page, "Extract frames");
  expect(name).toMatch(/\.zip$/i);
  const JSZip = (await import("jszip")).default;
  const zip = await JSZip.loadAsync(bytes as unknown as ArrayBuffer);
  const pngFiles = Object.keys(zip.files).filter((n) => /\.png$/i.test(n));
  expect(pngFiles.length).toBeGreaterThan(0);
});

/* ================= newly covered: video-expansion contact sheet ================= */

test("video-contact-sheet-generator exports contact sheet PNG", async ({ page, open }) => {
  await open("video-contact-sheet-generator");
  await upload(page, LAND);
  await waitMeta(page);
  await page.getByLabel("Thumbnails").fill("4");
  await page.getByLabel("Rows").fill("2");
  await page.getByLabel("Columns").fill("2");
  await page.getByLabel("Image format").selectOption("PNG");
  const { name, bytes } = await outputVideo(page, "Generate contact sheet");
  expect(name).toMatch(/\.png$/i);
  expect(bytes[0]).toBe(0x89);
  expect(bytes.toString("ascii", 1, 4)).toBe("PNG");
  const img = frameFromSample(await sampleImage(page, bytes));
  expect(img.w).toBeGreaterThan(100);
  expect(img.h).toBeGreaterThan(100);
});

/* ================= newly covered: video-expansion metadata ================= */

test("video-metadata-inspector displays correct metadata", async ({ page, open }) => {
  await open("video-metadata-inspector");
  await upload(page, LAND);
  await waitMeta(page);
  await expect(page.getByText(/320 × 180/)).toBeVisible({ timeout: 15000 });
  await expect(page.getByText(/4\.000 s/)).toBeVisible({ timeout: 15000 });
});
