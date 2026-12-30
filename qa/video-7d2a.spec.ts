import { expect, type Page } from "@playwright/test";
import { join } from "node:path";
import { test } from "./phase6b5";
import { click, downloadBytes, parseGif, parseWav, rms } from "./media-6b6";
import { defaultSegmentEnd } from "../src/lib/video-segment";

const FIX = join(__dirname, "..", "qa", "media-fixtures");
const UP = join(FIX, "landscape-av.mp4");
const UP2 = join(FIX, "square-av.mp4");
const DOWN = join(FIX, "portrait-av.mp4");
const SHORT = join(__dirname, "media-fixtures-7d2a", "segment-0500000.webm");
const WHOLE = join(__dirname, "media-fixtures-7d2a", "segment-4000000.webm");

const endInput = (page: Page) => page.getByLabel("End (seconds)");
const startInput = (page: Page) => page.getByLabel("Start (seconds)");
const result = (page: Page) => page.getByTestId("result-download");

async function readSegment(page: Page) {
  return page.evaluate(() => {
    const v = document.querySelector('video[aria-label="Source video"]') as HTMLVideoElement | null;
    const inputs = [...document.querySelectorAll<HTMLInputElement>('input[type="number"]')];
    const end = inputs.find((i) => i.closest("label")?.textContent?.includes("End (seconds)"));
    const start = inputs.find((i) => i.closest("label")?.textContent?.includes("Start (seconds)"));
    const form = end?.form;
    return {
      sourceDuration: v ? v.duration : null,
      start: start ? start.value : null,
      end: end ? end.value : null,
      min: end ? end.min : null,
      max: end ? end.max : null,
      step: end ? end.step : null,
      valid: end ? end.validity.valid : null,
      rangeOverflow: end ? end.validity.rangeOverflow : null,
      stepMismatch: end ? end.validity.stepMismatch : null,
      valueMissing: end ? end.validity.valueMissing : null,
      validationMessage: end ? end.validationMessage : null,
      formValid: form ? form.checkValidity() : null,
    };
  });
}

async function uploadReady(page: Page, file: string) {
  // Firefox reports only the first fragment (0.111433s) for landscape-av.mp4.
  // Use seekable A/V fixtures for the 2s and 1s exports. The separate validity
  // suite still exercises the original MP4 in Firefox.
  let source = file;
  if (test.info().project.use.browserName === "firefox") {
    if (file === UP) source = join(__dirname, "media-fixtures-corrected", "marker-audio-6b9c2.webm");
    // GIF seeks once per frame. Firefox stalls on the unindexed A/V portrait
    // when stepping through it. Keep A/V for all audio-bearing workflows.
    if (file === DOWN) source = join(__dirname, "media-fixtures-corrected",
      page.url().includes("/video-to-gif") ? "portrait-silent-corrected.webm" : "portrait-corrected.webm");
    if (file === UP2) source = join(FIX, "blackmix-av.mp4"); // 0.0337 rounds up in Firefox
  }
  await page.locator('input[type="file"]').first().setInputFiles(source);
  await page.waitForFunction(() => {
    const v = document.querySelector('video[aria-label="Source video"]') as HTMLVideoElement | null;
    const end = [...document.querySelectorAll<HTMLInputElement>('input[type="number"]')].find((i) => i.closest("label")?.textContent?.includes("End (seconds)"));
    return v && isFinite(v.duration) && v.duration > 0 && end && end.value !== "";
  }, null, { timeout: 60000 });
}

async function exportOutput(page: Page, action: string) {
  await expect(result(page)).toHaveCount(0);
  await click(page, action);
  return downloadBytes(page);
}

async function validateVideo(page: Page, out: { name: string; bytes: Buffer }, expected: number, tolerance: number) {
  expect(out.name).toMatch(/\.(mp4|webm)$/);
  const info = await page.evaluate(async ({ b64, type }) => {
    const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
    const url = URL.createObjectURL(new Blob([bytes], { type }));
    const v = document.createElement("video");
    v.preload = "metadata";
    v.src = url;
    await new Promise<void>((resolve, reject) => {
      v.onloadedmetadata = () => resolve();
      v.onerror = () => reject(new Error("video decode error"));
      setTimeout(() => reject(new Error("video decode timeout")), 30000);
    });
    const value = { duration: v.duration, width: v.videoWidth, height: v.videoHeight };
    URL.revokeObjectURL(url);
    return value;
  }, { b64: out.bytes.toString("base64"), type: out.name.endsWith(".mp4") ? "video/mp4" : "video/webm" });
  console.log(out.name, out.bytes.length, info, { expected });
  expect.soft(Math.abs(info.duration - expected)).toBeLessThanOrEqual(tolerance);
  const sourceSize = await page.locator('video[aria-label="Source video"]').evaluate((v: HTMLVideoElement) => [v.videoWidth, v.videoHeight]);
  expect([info.width, info.height]).toEqual(sourceSize);
  return info;
}

async function validateGif(out: { name: string; bytes: Buffer }, expected: number, tolerance: number, height = 180) {
  expect(out.name).toMatch(/\.gif$/);
  const gif = parseGif(out.bytes);
  expect(gif.width).toBe(320);
  console.log(out.name, out.bytes.length, gif.width, gif.height, gif.frames, gif.durationSec);
  expect(gif.height).toBe(height);
  expect(gif.frames).toBe(Math.round(expected * 8));
  expect(Math.abs(gif.durationSec - expected)).toBeLessThanOrEqual(tolerance);
  return gif;
}

async function validateWav(out: { name: string; bytes: Buffer }, expected: number, tolerance: number) {
  expect(out.name).toMatch(/\.wav$/);
  const wav = parseWav(out.bytes);
  console.log(out.name, out.bytes.length, wav.duration, wav.channels, rms(wav.channels_[0]));
  expect(wav.format).toBe(1);
  expect(wav.bits).toBe(16);
  expect(Math.abs(wav.duration - expected)).toBeLessThanOrEqual(tolerance);
  expect(wav.channels).toBeGreaterThanOrEqual(1);
  expect(rms(wav.channels_[0])).toBeGreaterThan(0.02);
  return wav;
}

async function expectValidDefault(page: Page, duration: number) {
  const state = await readSegment(page);
  console.log(page.url(), state);
  expect(state.start).toBe("0");
  expect(state.sourceDuration).toBeCloseTo(duration, 6);
  expect(state.end).toBe(defaultSegmentEnd(duration));
  expect(Number(state.end)).toBeLessThanOrEqual(duration);
  expect(state.valid).toBe(true);
  expect(state.rangeOverflow).toBe(false);
  expect(state.stepMismatch).toBe(false);
  expect(state.valueMissing).toBe(false);
  expect(state.formValid).toBe(true);
  if (Number(duration.toFixed(3)) > duration) {
    expect(state.end).not.toBe(duration.toFixed(3));
  }
  return state;
}

async function invalidSegmentRejected(page: Page, action: string, duration: number) {
  await endInput(page).fill(String(duration + 1));
  const state = await readSegment(page);
  expect(state.valid).toBe(false);
  expect(state.rangeOverflow).toBe(true);
  expect(state.formValid).toBe(false);
  expect(state.validationMessage).not.toBe("");
  await click(page, action);
  await page.waitForTimeout(3000);
  await expect(result(page)).toHaveCount(0);
}

async function replacementAndRepeat(page: Page, action: string, expected: number, tolerance: number, validate: (page: Page, out: { name: string; bytes: Buffer }, expected: number, tolerance: number) => Promise<unknown>) {
  await click(page, "Reset");
  await expect(result(page)).toHaveCount(0);
  await expect(endInput(page)).toHaveCount(0);
  await uploadReady(page, DOWN);
  const repl = await readSegment(page);
  expect(repl.sourceDuration).toBeGreaterThan(0);
  expect(repl.end).toBe(defaultSegmentEnd(repl.sourceDuration!));
  expect(repl.valid).toBe(true);
  expect(repl.formValid).toBe(true);
  await startInput(page).fill("0");
  await endInput(page).fill("1");
  const first = await exportOutput(page, action);
  await validate(page, first, expected, tolerance);
  await endInput(page).fill("1.0");
  const second = await exportOutput(page, action);
  await validate(page, second, expected, tolerance);
}

test("video-trimmer default full duration, manual, invalid, reset, replacement and repeat", async ({ page, open }) => {
  await open("video-trimmer");
  await uploadReady(page, UP);
  const initial = await readSegment(page);
  const source = (await expectValidDefault(page, initial.sourceDuration!)).sourceDuration!;
  const full = await exportOutput(page, "Trim video");
  await validateVideo(page, full, source, 0.15);

  await click(page, "Reset");
  await uploadReady(page, UP);
  await startInput(page).fill("0");
  await endInput(page).fill("2");
  const manual = await exportOutput(page, "Trim video");
  await validateVideo(page, manual, 2, 0.2);

  await invalidSegmentRejected(page, "Trim video", source);

  await replacementAndRepeat(page, "Trim video", 1, 0.2, validateVideo);
});

test("video-to-gif default full duration, manual, invalid, reset, replacement and repeat", async ({ page, open }) => {
  await open("video-to-gif");
  await uploadReady(page, UP);
  const source = (await expectValidDefault(page, (await readSegment(page)).sourceDuration!)).sourceDuration!;
  const full = await exportOutput(page, "Convert to GIF");
  await validateGif(full, source, 0.75);

  await click(page, "Reset");
  await uploadReady(page, UP);
  await startInput(page).fill("0");
  await endInput(page).fill("2");
  const manual = await exportOutput(page, "Convert to GIF");
  await validateGif(manual, 2, 0.5);

  await invalidSegmentRejected(page, "Convert to GIF", source);

  await replacementAndRepeat(page, "Convert to GIF", 1, 0.4, (page, out, expected, tolerance) => validateGif(out, expected, tolerance, Math.round(320 * 320 / 180)));
});

test("video-speed-changer default full duration, manual, invalid, reset, replacement and repeat", async ({ page, open }) => {
  await open("video-speed-changer");
  await uploadReady(page, UP);
  const source = (await expectValidDefault(page, (await readSegment(page)).sourceDuration!)).sourceDuration!;
  const full = await exportOutput(page, "Change speed");
  await validateVideo(page, full, source / 1.5, 0.2);

  await click(page, "Reset");
  await uploadReady(page, UP);
  await page.getByLabel("Speed").selectOption("2");
  await startInput(page).fill("0");
  await endInput(page).fill("2");
  const manual = await exportOutput(page, "Change speed");
  await validateVideo(page, manual, 1, 0.2);

  await invalidSegmentRejected(page, "Change speed", source);

  await replacementAndRepeat(page, "Change speed", 0.5, 0.15, validateVideo);
});

test("video-audio-extractor default full duration, manual, invalid, reset, replacement and repeat", async ({ page, open }) => {
  await open("video-audio-extractor");
  await uploadReady(page, UP);
  const source = (await expectValidDefault(page, (await readSegment(page)).sourceDuration!)).sourceDuration!;
  const full = await exportOutput(page, "Extract audio");
  await validateWav(full, source, 0.15);

  await click(page, "Reset");
  await uploadReady(page, UP);
  await startInput(page).fill("0");
  await endInput(page).fill("2");
  const manual = await exportOutput(page, "Extract audio");
  await validateWav(manual, 2, 0.2);

  await invalidSegmentRejected(page, "Extract audio", source);

  await replacementAndRepeat(page, "Extract audio", 1, 0.2, (page, out, expected, tolerance) => validateWav(out, expected, tolerance));
});

test("video-loop-maker default full duration, manual, invalid, reset, replacement and repeat", async ({ page, open }) => {
  await open("video-loop-maker");
  await uploadReady(page, UP);
  const source = (await expectValidDefault(page, (await readSegment(page)).sourceDuration!)).sourceDuration!;
  const loops = Number(await page.getByLabel(/Repetitions/).inputValue());
  expect(loops).toBe(3);
  const full = await exportOutput(page, "Create loop");
  await validateVideo(page, full, source * loops, 0.6);

  await click(page, "Reset");
  await uploadReady(page, UP);
  await page.getByLabel(/Repetitions/).fill("2");
  await startInput(page).fill("0");
  await endInput(page).fill("2");
  const manual = await exportOutput(page, "Create loop");
  await validateVideo(page, manual, 4, 0.4);

  await invalidSegmentRejected(page, "Create loop", source);

  await replacementAndRepeat(page, "Create loop", 2, 0.4, validateVideo);
});

test("boundary fixtures: whole second, very short, and a separate upward-rounding source", async ({ page, open }) => {
  for (const file of [WHOLE, SHORT]) {
    await open("video-trimmer");
    await uploadReady(page, file);
    const state = await expectValidDefault(page, (await readSegment(page)).sourceDuration!);
    expect(state.end).toBe(String(state.sourceDuration));
    await click(page, "Reset");
    await uploadReady(page, file);
    await startInput(page).fill("0");
    await endInput(page).fill(String(Math.max(0.1, Math.round(state.sourceDuration! * 1000) / 1000 / 2)));
    const out = await exportOutput(page, "Trim video");
    await validateVideo(page, out, Math.max(0.1, Math.round(state.sourceDuration! * 1000) / 1000 / 2), 0.25);
  }
  await open("video-trimmer");
  await uploadReady(page, UP2);
  const up2 = await readSegment(page);
  expect(Number(up2.sourceDuration!.toFixed(3))).toBeGreaterThan(up2.sourceDuration!);
  await expectValidDefault(page, up2.sourceDuration!);
});

test("shared segment controls remain consistent across video tools", async ({ page, open }) => {
  for (const slug of ["video-to-gif", "video-speed-changer", "video-audio-extractor", "video-loop-maker"]) {
    await open(slug);
    await uploadReady(page, UP);
    const state = await readSegment(page);
    expect(state.end).toBe(defaultSegmentEnd(state.sourceDuration!));
    expect(state.valid).toBe(true);
    expect(state.rangeOverflow).toBe(false);
    expect(state.formValid).toBe(true);
    expect(state.end).not.toBe(state.sourceDuration!.toFixed(3));
  }
});
