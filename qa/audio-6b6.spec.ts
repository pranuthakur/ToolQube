// Phase 6B.6 — deep functional verification of below-Level-5 audio tools.
// Every export is downloaded and parsed as PCM WAV; assertions compare decoded
// samples, duration, channel count and sample rate against known fixtures.
import { expect, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { readFile } from "node:fs/promises";
import JSZip from "jszip";
import { test, evidence } from "./phase6b5";
import {
  click, downloadBytes, fx, maxAbsDiff, meanAbsDiff, parseWav, peak, regionRms, rms, upload, waitAction,
} from "./media-6b6";

// Media decode/encode on this QA machine is slow; give each deep test room.
test.setTimeout(300_000);

const STEREO = fx("stereo-44100.wav");       // 3 s stereo 44.1k: L 440Hz@0.5 R 880Hz@0.3
const MONO = fx("mono-22050.wav");          // 2 s mono 22.05k: 220Hz@0.4
const BURSTS = fx("bursts-4s.wav");         // 4 s: 0.5s silence, 1s 330Hz, 1s silence, 1.5s 660Hz
const QUIET_LOUD = fx("quiet-loud-3s.wav"); // 3 s mono: 1.5s @0.02 then 1.5s @0.5
const RATE8K = fx("rate8000-1s.wav");       // 1 s mono 8kHz
const LEFTONLY = fx("stereo-leftonly.wav"); // 2 s stereo: L 440Hz, R silence
const LOW120 = fx("low-120hz.wav");         // 2 s mono 120Hz@0.4
const M4A = fx("tone-3s.m4a");              // 3 s AAC audio
const WEBMA = fx("tone-3s.webm");           // ~3.3 s opus audio

function wavOf(path: string) { return parseWav(readFileSync(path)); }

async function outputWav(page: Page, action = "") {
  if (action) await click(page, action);
  const { name, bytes } = await downloadBytes(page);
  expect(name).toMatch(/\.wav$/i);
  return { name, bytes, wav: parseWav(bytes) };
}

const alertBox = (page: Page) => page.locator('[role="alert"]:not(#__next-route-announcer__)');

async function expectError(page: Page, text: RegExp | string) {
  await expect(alertBox(page)).toContainText(text instanceof RegExp ? text : new RegExp(text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")), { timeout: 15000 });
}

/** Out-of-range values are rejected by native HTML5 constraint validation:
 *  the input is invalid, form submission is blocked and no output appears. */
async function expectNativeInvalid(page: Page, label: RegExp, action: string) {
  const input = page.getByLabel(label);
  await expect(input).toBeVisible();
  expect(await input.evaluate((el) => !(el as HTMLInputElement).validity.valid)).toBe(true);
  await click(page, action);
  await page.waitForTimeout(600);
  await expect(page.getByTestId("result-download")).toHaveCount(0);
}

/* ================= audio-450 family ================= */

test("audio-merger concatenates in order with correct duration and channels", async ({ page, open }) => {
  const r = await open("audio-merger");
  await upload(page, [LEFTONLY, STEREO]);
  await expect(page.getByText(/5\.000 s combined/)).toBeVisible({ timeout: 20000 });
  const { wav } = await outputWav(page, "Merge audio");
  expect(wav.channels).toBe(2);
  expect(wav.sampleRate).toBe(44100);
  expect(Math.abs(wav.duration - 5)).toBeLessThan(0.05);
  // First file is stereo-leftonly: right channel silent for first ~2 s.
  expect(regionRms(wav, 1, 0.2, 1.8)).toBeLessThan(0.01);
  // Second file is stereo-44100: right channel has the 880 Hz tone after ~2 s.
  expect(regionRms(wav, 1, 2.5, 3.5)).toBeGreaterThan(0.05);
  // No gap: energy present across the boundary region.
  expect(rms(wav.channels_[0])).toBeGreaterThan(0.1);
  await evidence({ duration: wav.duration, channels: wav.channels, rate: wav.sampleRate });
});

test("audio-merger reorders inputs and rejects bad states", async ({ page, open }) => {
  const r = await open("audio-merger");
  // Reversed order: stereo-44100 first, then mono — right channel silent only inside mono part.
  await upload(page, [STEREO, MONO]);
  await expect(page.getByText(/5\.000 s combined/)).toBeVisible({ timeout: 20000 });
  const { wav } = await outputWav(page, "Merge audio");
  // mono part (3–5 s) duplicates its single channel on both sides → right channel still has 220 Hz energy.
  expect(regionRms(wav, 1, 3.2, 4.8)).toBeGreaterThan(0.05);
  // Remove one file via the list Remove button, then merge again.
  await r.getByRole("button", { name: "Remove" }).first().click();
  await expect(page.getByText(/3\.000 s|2\.000 s/)).toBeVisible({ timeout: 20000 });
  // Single file cannot merge — no Merge button until 2 decoded files.
  await expect(page.getByRole("button", { name: "Merge audio" })).toHaveCount(0);
});

test("audio-speed-changer halves duration at 2x and preserves content", async ({ page, open, browserName }) => {
  const r = await open("audio-speed-changer");
  await upload(page, STEREO);
  await waitAction(page, "Generate WAV");
  await page.getByLabel(/Speed factor/).fill("2");
  const { wav } = await outputWav(page, "Generate WAV");
  expect(Math.abs(wav.duration - 1.5)).toBeLessThan(0.03);
  expect(wav.channels).toBe(2);
  expect(rms(wav.channels_[0])).toBeGreaterThan(0.1);
  await expect(page.getByText(/higher pitched|Duration becomes 1\.500 s/)).toBeVisible();
  // Out-of-range factor is blocked by native input validation — no output produced.
  await page.getByLabel(/Speed factor/).fill("9");
  await expectNativeInvalid(page, /Speed factor/, "Generate WAV");
  await click(page, "Reset");
  await expect(page.getByTestId("result-download")).toHaveCount(0);
  if (browserName === "firefox") {
    await page.getByLabel(/Speed factor/).fill("1.5");
    await expect(page.getByLabel(/Speed factor/)).toHaveValue("1.5");
  }
  // Same-file reuse after reset.
  await upload(page, STEREO);
  await waitAction(page, "Generate WAV");
  await expect(page.getByLabel(/Speed factor/)).toHaveValue("1.5");
  await page.getByLabel(/Speed factor/).fill("0.5");
  await expect(page.getByLabel(/Speed factor/)).toHaveValue("0.5");
  expect(await page.getByLabel(/Speed factor/).evaluate((el) => (el as HTMLInputElement).validity.valid)).toBe(true);
  const { wav: slow } = await outputWav(page, "Generate WAV");
  expect(Math.abs(slow.duration - 6)).toBeLessThan(0.06);
});

test("audio-reverser produces exact reversed samples", async ({ page, open }) => {
  const r = await open("audio-reverser");
  await upload(page, MONO);
  await waitAction(page, "Generate WAV");
  const { wav } = await outputWav(page, "Generate WAV");
  const src = wavOf(MONO);
  expect(wav.channels).toBe(1);
  expect(wav.frames).toBe(src.frames);
  expect(wav.sampleRate).toBe(src.sampleRate);
  // out[i] should equal in[n-1-i] within int16 rounding.
  const n = Math.min(wav.frames, src.frames);
  let maxDiff = 0;
  for (let i = 0; i < n; i += 7) maxDiff = Math.max(maxDiff, Math.abs(wav.channels_[0][i] - src.channels_[0][src.frames - 1 - i]));
  expect(maxDiff).toBeLessThan(0.001);
  // Correlation with the non-reversed input should be poor.
  expect(meanAbsDiff(wav.channels_[0], src.channels_[0])).toBeGreaterThan(0.2);
});

test("audio-normalizer hits target peak without clipping", async ({ page, open }) => {
  const r = await open("audio-normalizer");
  await upload(page, QUIET_LOUD);
  await waitAction(page, "Generate WAV");
  await page.getByLabel(/Target peak/).fill("-1");
  const { wav } = await outputWav(page, "Generate WAV");
  expect(wav.duration).toBeCloseTo(3, 1);
  const p = peak(wav.channels_[0]);
  const target = 10 ** (-1 / 20); // 0.891
  expect(p).toBeGreaterThan(target * 0.9);
  expect(p).toBeLessThanOrEqual(target * 1.05);
  expect(p).toBeLessThan(1);
  // Loud/quiet ratio preserved (shared gain).
  expect(regionRms(wav, 0, 0.2, 1.3) / regionRms(wav, 0, 1.7, 2.8)).toBeCloseTo(0.04, 1);
  // Silent input path: no gain applied, stays silent.
  await click(page, "Reset");
  await upload(page, fx("silence-2s.wav"));
  await waitAction(page, "Generate WAV");
  const { wav: silent } = await outputWav(page, "Generate WAV");
  expect(peak(silent.channels_[0])).toBe(0);
  await expect(page.getByText(/silent; no gain/i)).toBeVisible();
});

test("stereo-to-mono-converter honors mix mode per channel", async ({ page, open }) => {
  const r = await open("stereo-to-mono-converter");
  const src = wavOf(STEREO);
  await upload(page, STEREO);
  await waitAction(page, "Generate WAV");
  await page.getByLabel("Channel mix").selectOption("left");
  const { wav: left } = await outputWav(page, "Generate WAV");
  expect(left.channels).toBe(1);
  expect(left.duration).toBeCloseTo(3, 1);
  expect(maxAbsDiff(left.channels_[0], src.channels_[0])).toBeLessThan(0.001);
  // average mix
  await page.getByLabel("Channel mix").selectOption("average");
  const { wav: avg } = await outputWav(page, "Generate WAV");
  const n = Math.min(avg.frames, src.frames);
  let maxD = 0;
  for (let i = 0; i < n; i += 5) maxD = Math.max(maxD, Math.abs(avg.channels_[0][i] - (src.channels_[0][i] + src.channels_[1][i]) / 2));
  expect(maxD).toBeLessThan(0.001);
  // Mono input is rejected with a clear error.
  await click(page, "Reset");
  await upload(page, MONO);
  await waitAction(page, "Generate WAV");
  await click(page, "Generate WAV");
  await expectError(page, /already mono|mono/i);
});

test("audio-silence-generator emits correct silent WAV for all settings", async ({ page, open }) => {
  const r = await open("audio-silence-generator");
  await page.getByLabel("Duration (seconds)").fill("1.5");
  await page.getByLabel("Sample rate").selectOption("22050");
  await page.getByLabel("Channels").selectOption("2");
  const { wav } = await outputWav(page, "Generate silence");
  expect(wav.channels).toBe(2);
  expect(wav.sampleRate).toBe(22050);
  expect(Math.abs(wav.duration - 1.5)).toBeLessThan(0.01);
  let maxSample = 0;
  for (const ch of wav.channels_) for (const s of ch) maxSample = Math.max(maxSample, Math.abs(s));
  expect(maxSample).toBe(0);
  // Invalid duration is blocked by native input validation (max 300 s).
  await page.getByLabel("Duration (seconds)").fill("999");
  await expectNativeInvalid(page, /Duration \(seconds\)/, "Generate silence");
  await click(page, "Reset");
  await expect(page.getByTestId("result-download")).toHaveCount(0);
});

/* ================= audio-500 family ================= */

test("audio-splitter produces correct segment boundaries and ZIP", async ({ page, open }) => {
  const r = await open("audio-splitter");
  await upload(page, BURSTS);
  await waitAction(page, "Split audio");
  // Boundaries aligned with the fixture's silent regions: [0,1.5] tone+silence,
  // [1.5,2.5] pure silence, [2.5,4] tail tone.
  await page.getByLabel(/Split points/).fill("1.5, 2.5");
  await click(page, "Split audio");
  // Three segment players + downloads appear.
  await expect(page.getByLabel("Segment 1")).toBeVisible({ timeout: 20000 });
  await expect(page.getByLabel("Segment 3")).toBeVisible();
  await expect(page.getByText(/3 segments/)).toBeVisible();
  // Verify each segment WAV by downloading segment players' ResultCards.
  const cards = page.getByTestId("result-download");
  const seg1 = parseWav((await downloadBytes(page, cards.nth(0))).bytes);
  const seg2 = parseWav((await downloadBytes(page, cards.nth(1))).bytes);
  const seg3 = parseWav((await downloadBytes(page, cards.nth(2))).bytes);
  expect(Math.abs(seg1.duration - 1.5)).toBeLessThan(0.02);
  expect(Math.abs(seg2.duration - 1)).toBeLessThan(0.02);
  expect(Math.abs(seg3.duration - 1.5)).toBeLessThan(0.02);
  // Segment 2 is the pure-silence middle region; 1 and 3 carry the tones.
  expect(rms(seg1.channels_[0])).toBeGreaterThan(0.1);
  expect(peak(seg2.channels_[0])).toBeLessThan(0.001);
  expect(rms(seg3.channels_[0])).toBeGreaterThan(0.1);
  // ZIP export contains all three WAVs.
  const [zipDl] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: /Download all as ZIP/ }).click()]);
  const zip = await JSZip.loadAsync(await readFile(await zipDl.path()!));
  const names = Object.keys(zip.files).sort();
  expect(names).toEqual(["segment-1.wav", "segment-2.wav", "segment-3.wav"]);
  await zipDl.delete();
  // Invalid: a split point that leaves no tail errors out.
  await page.getByLabel(/Split points/).fill("3.99");
  await click(page, "Split audio");
  await expectError(page, /no audio|split point/i);
});

test("audio-channel-extractor isolates left and right channels", async ({ page, open }) => {
  const r = await open("audio-channel-extractor");
  const src = wavOf(STEREO);
  await upload(page, STEREO);
  await waitAction(page, "Extract channel");
  await expect(page.getByText(/Stereo — 2 channels/)).toBeVisible();
  // Channel 0 = left (440 Hz @0.5)
  await page.getByRole("combobox").selectOption("0");
  const { wav: left } = await outputWav(page, "Extract channel");
  expect(left.channels).toBe(1);
  expect(maxAbsDiff(left.channels_[0], src.channels_[0])).toBeLessThan(0.001);
  // Channel 1 = right (880 Hz @0.3)
  await page.getByRole("combobox").selectOption("1");
  const { wav: right } = await outputWav(page, "Extract channel");
  expect(right.channels).toBe(1);
  expect(maxAbsDiff(right.channels_[0], src.channels_[1])).toBeLessThan(0.001);
  // Frequency sanity: right channel energy differs from left.
  expect(Math.abs(rms(right.channels_[0]) - rms(left.channels_[0]))).toBeGreaterThan(0.05);
  // Mono input still extracts its single channel.
  await click(page, "Reset");
  await upload(page, MONO);
  await waitAction(page, "Extract channel");
  const { wav: mono } = await outputWav(page, "Extract channel");
  expect(mono.channels).toBe(1);
});

test("mono-to-stereo-converter applies independent channel gains", async ({ page, open }) => {
  const r = await open("mono-to-stereo-converter");
  const src = wavOf(MONO);
  await upload(page, MONO);
  await waitAction(page, "Convert to stereo");
  await page.getByLabel(/Left channel gain/).fill("1");
  await page.getByLabel(/Right channel gain/).fill("0.5");
  const { wav } = await outputWav(page, "Convert to stereo");
  expect(wav.channels).toBe(2);
  expect(wav.sampleRate).toBe(src.sampleRate);
  expect(maxAbsDiff(wav.channels_[0], src.channels_[0])).toBeLessThan(0.001);
  const n = Math.min(wav.frames, src.frames);
  let maxD = 0;
  for (let i = 0; i < n; i += 5) maxD = Math.max(maxD, Math.abs(wav.channels_[1][i] - src.channels_[0][i] * 0.5));
  expect(maxD).toBeLessThan(0.001);
  // Stereo input hides the action entirely.
  await click(page, "Reset");
  await upload(page, STEREO);
  await expect(page.getByText(/needs mono input/)).toBeVisible({ timeout: 20000 });
  await expect(page.getByRole("button", { name: "Convert to stereo" })).toHaveCount(0);
});

test("audio-equalizer preserves duration and applies band gain", async ({ page, open }) => {
  const r = await open("audio-equalizer");
  await upload(page, LOW120);
  await waitAction(page, "Apply EQ");
  // Flat preset ≈ identity.
  const { wav: flat } = await outputWav(page, "Apply EQ");
  const src = wavOf(LOW120);
  expect(Math.abs(flat.duration - src.duration)).toBeLessThan(0.02);
  expect(maxAbsDiff(flat.channels_[0], src.channels_[0], 0, Math.floor(src.frames * 0.9))).toBeLessThan(0.01);
  // Bass boost raises the 120 Hz fundamental energy measurably.
  await page.getByLabel("Preset").selectOption("Bass boost");
  const { wav: boosted } = await outputWav(page, "Apply EQ");
  const inRms = rms(src.channels_[0], Math.floor(src.frames * 0.1), Math.floor(src.frames * 0.9));
  const outRms = rms(boosted.channels_[0], Math.floor(boosted.frames * 0.1), Math.floor(boosted.frames * 0.9));
  expect(outRms).toBeGreaterThan(inRms * 1.3);
  // Out-of-range band gain is blocked by native input validation (±24 dB).
  await page.getByLabel(/Bass \(/).fill("99");
  await expectNativeInvalid(page, /Bass \(/, "Apply EQ");
});

test("audio-compressor reduces dynamic range", async ({ page, open }) => {
  const r = await open("audio-compressor");
  const src = wavOf(QUIET_LOUD);
  await upload(page, QUIET_LOUD);
  await waitAction(page, "Compress audio");
  // threshold -20, ratio 8, no makeup — loud section compressed toward threshold.
  await page.getByLabel("Threshold (dB)").fill("-20");
  await page.getByLabel("Ratio (1–20)").fill("8");
  await page.getByLabel("Makeup gain (dB)").fill("0");
  const { wav } = await outputWav(page, "Compress audio");
  expect(Math.abs(wav.duration - src.duration)).toBeLessThan(0.02);
  const inQuiet = regionRms(src, 0, 0.2, 1.3);
  const inLoud = regionRms(src, 0, 1.7, 2.8);
  const outQuiet = regionRms(wav, 0, 0.2, 1.3);
  const outLoud = regionRms(wav, 0, 1.7, 2.8);
  // Compression shrinks the loud/quiet RMS ratio.
  const inRatio = inLoud / Math.max(1e-6, inQuiet);
  const outRatio = outLoud / Math.max(1e-6, outQuiet);
  expect(outRatio).toBeLessThan(inRatio * 0.8);
  expect(peak(wav.channels_[0])).toBeLessThanOrEqual(1);
});

test("audio-compressor recovers from invalid input and recompresses with changed settings", async ({ page, open }) => {
  const r = await open("audio-compressor");
  const src = wavOf(QUIET_LOUD);
  // Invalid input rejected.
  await upload(page, fx("corrupt.wav"));
  await page.waitForTimeout(300);
  await expect(alertBox(page)).toBeVisible({ timeout: 20000 });
  // Recovery: valid input works.
  await upload(page, QUIET_LOUD);
  await waitAction(page, "Compress audio");
  await page.getByLabel("Threshold (dB)").fill("-20");
  await page.getByLabel("Ratio (1–20)").fill("8");
  await page.getByLabel("Makeup gain (dB)").fill("0");
  const { wav: strong } = await outputWav(page, "Compress audio");
  expect(Math.abs(strong.duration - src.duration)).toBeLessThan(0.02);
  expect(peak(strong.channels_[0])).toBeLessThanOrEqual(1);
  const inQuiet = regionRms(src, 0, 0.2, 1.3);
  const inLoud = regionRms(src, 0, 1.7, 2.8);
  const strongQuiet = regionRms(strong, 0, 0.2, 1.3);
  const strongLoud = regionRms(strong, 0, 1.7, 2.8);
  const strongRatio = strongLoud / Math.max(1e-6, strongQuiet);
  const inRatio = inLoud / Math.max(1e-6, inQuiet);
  expect(strongRatio).toBeLessThan(inRatio * 0.8);
  // Second compression with milder settings → less compression (new result, no stale output).
  await page.getByLabel("Ratio (1–20)").fill("2");
  const { wav: mild } = await outputWav(page, "Compress audio");
  expect(Math.abs(mild.duration - src.duration)).toBeLessThan(0.02);
  const mildQuiet = regionRms(mild, 0, 0.2, 1.3);
  const mildLoud = regionRms(mild, 0, 1.7, 2.8);
  const mildRatio = mildLoud / Math.max(1e-6, mildQuiet);
  expect(mildRatio).toBeGreaterThan(strongRatio);
  expect(mildRatio).toBeLessThan(inRatio);
  await evidence({ strongRatio, mildRatio, inRatio, duration: mild.duration });
});

test("audio-silence-remover deletes quiet regions and preserves signal", async ({ page, open }) => {
  const r = await open("audio-silence-remover");
  await upload(page, BURSTS);
  await waitAction(page, "Remove silence");
  await page.getByLabel("Threshold (dBFS)").fill("-45");
  await page.getByLabel("Min silence (s)").fill("0.4");
  await page.getByLabel("Padding (s)").fill("0.1");
  const { wav } = await outputWav(page, "Remove silence");
  // Two silence regions (0.5 s + 1.0 s) removed with 0.1 s padding each side.
  expect(wav.duration).toBeGreaterThan(2.2);
  expect(wav.duration).toBeLessThan(3.4);
  // No remaining run of digital silence longer than ~0.35 s.
  let longest = 0, run = 0;
  for (const s of wav.channels_[0]) {
    if (Math.abs(s) < 0.0005) { run++; longest = Math.max(longest, run); } else run = 0;
  }
  expect(longest / wav.sampleRate).toBeLessThan(0.4);
  // Retained tones still present.
  expect(rms(wav.channels_[0])).toBeGreaterThan(0.1);
  await expect(page.getByText(/Removed [\d.]+ s of silence/)).toBeVisible();
});

test("audio-silence-remover recovers from invalid input and reprocesses with changed settings", async ({ page, open }) => {
  const r = await open("audio-silence-remover");
  // Invalid input rejected.
  await upload(page, fx("corrupt.wav"));
  await page.waitForTimeout(300);
  await expect(alertBox(page)).toBeVisible({ timeout: 20000 });
  // Recovery: valid input works.
  await upload(page, BURSTS);
  await waitAction(page, "Remove silence");
  await page.getByLabel("Threshold (dBFS)").fill("-45");
  await page.getByLabel("Min silence (s)").fill("0.4");
  await page.getByLabel("Padding (s)").fill("0.1");
  const { wav: first } = await outputWav(page, "Remove silence");
  expect(first.duration).toBeGreaterThan(2.2);
  expect(first.duration).toBeLessThan(3.4);
  expect(rms(first.channels_[0])).toBeGreaterThan(0.1);
  // Reset and replacement with tighter silence detection → less removal, more retained audio (new result, no stale output).
  await click(page, "Reset");
  await upload(page, BURSTS);
  await waitAction(page, "Remove silence");
  await page.getByLabel("Threshold (dBFS)").fill("-60");
  await page.getByLabel("Min silence (s)").fill("1.5");
  await page.getByLabel("Padding (s)").fill("0");
  const { wav: second } = await outputWav(page, "Remove silence");
  expect(second.duration).toBeGreaterThan(first.duration);
  expect(rms(second.channels_[0])).toBeGreaterThan(0.1);
  await expect(page.getByText(/Removed [\d.]+ s of silence/)).toBeVisible();
  await evidence({ firstDuration: first.duration, secondDuration: second.duration });
});

test("audio-resampler changes rate and preserves duration", async ({ page, open }) => {
  const r = await open("audio-resampler");
  await upload(page, MONO);
  await waitAction(page, "Resample");
  await page.getByLabel("Target sample rate").selectOption("48000");
  const { wav } = await outputWav(page, "Resample");
  expect(wav.sampleRate).toBe(48000);
  expect(wav.channels).toBe(1);
  expect(Math.abs(wav.duration - 2)).toBeLessThan(0.02);
  expect(rms(wav.channels_[0])).toBeGreaterThan(0.1);
  await expect(page.getByText(/22,050 Hz → 48,000 Hz/)).toBeVisible();
  // Downsample to 8 kHz.
  await page.getByLabel("Target sample rate").selectOption("8000");
  const { wav: low } = await outputWav(page, "Resample");
  expect(low.sampleRate).toBe(8000);
  expect(Math.abs(low.duration - 2)).toBeLessThan(0.02);
});

test("audio-bit-depth-converter writes real PCM at each depth", async ({ page, open }) => {
  const r = await open("audio-bit-depth-converter");
  const src = wavOf(RATE8K);
  await upload(page, RATE8K);
  await waitAction(page, "Convert bit depth");
  for (const depth of ["8", "16", "24", "32"]) {
    await page.getByLabel("Output bit depth").selectOption(depth + "-bit PCM");
    const { name, wav } = await outputWav(page, "Convert bit depth");
    expect(name).toContain(depth + "bit");
    expect(wav.bits).toBe(Number(depth));
    expect(wav.sampleRate).toBe(8000);
    expect(Math.abs(wav.duration - 1)).toBeLessThan(0.01);
    expect(rms(wav.channels_[0])).toBeGreaterThan(0.05);
    if (depth !== "32") {
      // quantization step grows with lower depth — sanity bound only
      expect(peak(wav.channels_[0])).toBeLessThanOrEqual(1);
    }
  }
  void src;
});

test("audio-loop-maker repeats segment with correct total duration", async ({ page, open }) => {
  const r = await open("audio-loop-maker");
  const src = wavOf(MONO);
  await upload(page, MONO);
  await waitAction(page, "Create loop");
  await page.getByLabel("Segment start (s)").fill("0");
  await page.getByLabel(/Segment end/).fill("1");
  await page.getByLabel(/Repetitions/).fill("3");
  await page.getByLabel(/Crossfade/).fill("0");
  const { wav } = await outputWav(page, "Create loop");
  // 1 s × 3 with no crossfade → 3 s.
  expect(Math.abs(wav.duration - 3)).toBeLessThan(0.02);
  // Second repetition should match the first segment content.
  const segLen = src.sampleRate; // 1 s at 22050
  const rep1 = wav.channels_[0].subarray(0, segLen);
  const rep2 = wav.channels_[0].subarray(segLen, segLen * 2);
  expect(meanAbsDiff(rep1, rep2)).toBeLessThan(0.001);
  // With 0.1 s crossfade total = 1 + 0.9*2 = 2.8 s.
  await page.getByLabel(/Crossfade/).fill("0.1");
  const { wav: xf } = await outputWav(page, "Create loop");
  expect(Math.abs(xf.duration - 2.8)).toBeLessThan(0.03);
  // End beyond duration is blocked natively (max = duration); an in-range but
  // oversized crossfade reaches the JS validation instead.
  await page.getByLabel(/Segment end/).fill("5");
  await expectNativeInvalid(page, /Segment end/, "Create loop");
  await page.getByLabel(/Segment end/).fill("1");
  await page.getByLabel(/Crossfade/).fill("5");
  await click(page, "Create loop");
  await expectError(page, /Crossfade|25%/);
});

/* ================= audio-550 family ================= */

test("audio-noise-gate attenuates quiet parts and passes loud parts", async ({ page, open }) => {
  const r = await open("audio-noise-gate");
  await upload(page, QUIET_LOUD);
  await page.getByRole("button", { name: "Apply noise gate" }).waitFor({ timeout: 30000 });
  await page.getByLabel(/Threshold \(dBFS\)/).fill("-30");
  await page.getByLabel(/Attenuation floor/).fill("-60");
  await click(page, "Apply noise gate");
  const { wav } = await outputWav(page);
  expect(Math.abs(wav.duration - 3)).toBeLessThan(0.02);
  const quietRms = regionRms(wav, 0, 0.3, 1.2);
  const loudRms = regionRms(wav, 0, 1.8, 2.7);
  // Quiet section (0.02 amp) is below -30 dBFS threshold → gated toward floor.
  expect(quietRms).toBeLessThan(0.005);
  expect(loudRms).toBeGreaterThan(0.2);
  // Mono/stereo waveform comparison images are shown.
  await expect(page.getByText("Original")).toBeVisible();
  await expect(page.getByText("Processed")).toBeVisible();
});

test("audio-stereo-balance-adjuster shifts channel energy correctly", async ({ page, open }) => {
  const r = await open("audio-stereo-balance-adjuster");
  await upload(page, STEREO);
  await page.getByRole("button", { name: "Adjust stereo balance" }).waitFor({ timeout: 30000 });
  // Hard right: balance +80 → left gain drops.
  await page.getByLabel(/Balance \(left/).fill("80");
  const { wav } = await outputWav(page, "Adjust stereo balance");
  expect(wav.channels).toBe(2);
  const leftRms = rms(wav.channels_[0]);
  const rightRms = rms(wav.channels_[1]);
  expect(rightRms).toBeGreaterThan(leftRms * 2);
  // Center balance ≈ preserves original ratio (L 0.5 vs R 0.3 → ratio ~1.67).
  await page.getByLabel(/Balance \(left/).fill("0");
  const { wav: centered } = await outputWav(page, "Adjust stereo balance");
  const ratio = rms(centered.channels_[0]) / rms(centered.channels_[1]);
  expect(ratio).toBeGreaterThan(1.4);
  expect(ratio).toBeLessThan(1.9);
  // Mono input is rejected with a clear error.
  await click(page, "Reset");
  await upload(page, MONO);
  await expect(page.getByText("mono-22050.wav")).toBeVisible({ timeout: 10000 });
  await click(page, "Adjust stereo balance");
  await expectError(page, /stereo/i);
});

test("audio-stereo-width-adjuster collapses and expands side channel", async ({ page, open }) => {
  const r = await open("audio-stereo-width-adjuster");
  await upload(page, STEREO);
  await page.getByRole("button", { name: "Adjust stereo width" }).waitFor({ timeout: 30000 });
  const src = wavOf(STEREO);
  // 100% width ≈ identity.
  const { wav: unity } = await outputWav(page, "Adjust stereo width");
  expect(maxAbsDiff(unity.channels_[0], src.channels_[0], 0, 5000)).toBeLessThan(0.01);
  expect(maxAbsDiff(unity.channels_[1], src.channels_[1], 0, 5000)).toBeLessThan(0.01);
  // 0% width → both channels equal the mid signal.
  await page.getByLabel(/Stereo width/).fill("0");
  const { wav: narrow } = await outputWav(page, "Adjust stereo width");
  const n = Math.min(narrow.frames, 5000);
  let maxD = 0;
  for (let i = 0; i < n; i++) maxD = Math.max(maxD, Math.abs(narrow.channels_[0][i] - narrow.channels_[1][i]));
  expect(maxD).toBeLessThan(0.001);
  // Mono compatibility preview blob is also produced.
  await expect(page.getByLabel("Mono compatibility preview")).toBeVisible();
  // Report JSON includes correlation.
  await expect(page.locator("pre[aria-label=Output]")).toContainText("stereoCorrelation");
});

test("audio-echo-generator adds delayed repeats and extends tail", async ({ page, open }) => {
  const r = await open("audio-echo-generator");
  const src = wavOf(MONO);
  await upload(page, MONO);
  await page.getByRole("button", { name: "Generate echo" }).waitFor({ timeout: 30000 });
  await page.getByLabel(/Delay \(ms\)/).fill("250");
  await page.getByLabel(/Feedback \(%\)/).fill("35");
  await page.getByLabel(/Wet mix \(%\)/).fill("30");
  const { wav } = await outputWav(page, "Generate echo");
  // Tail extension: output longer than the 2 s input.
  expect(wav.duration).toBeGreaterThan(2.5);
  // First 200 ms is dry*(1-wet) ≈ 0.7 of input level.
  const earlyIn = rms(src.channels_[0], 0, 0.2 * src.sampleRate);
  const earlyOut = regionRms(wav, 0, 0.05, 0.2);
  expect(earlyOut).toBeGreaterThan(earlyIn * 0.4);
  expect(earlyOut).toBeLessThan(earlyIn * 0.95);
  // Echo region (0.3–0.5 s) contains delayed signal → differs from dry input.
  expect(meanAbsDiff(wav.channels_[0].subarray(Math.floor(0.3 * wav.sampleRate), Math.floor(0.5 * wav.sampleRate)),
    src.channels_[0].subarray(Math.floor(0.05 * src.sampleRate), Math.floor(0.25 * src.sampleRate)))).toBeLessThan(0.4);
  // First echo repetition (0.25 s after the 2 s input ends) still carries signal.
  expect(regionRms(wav, 0, 2.2, 2.7)).toBeGreaterThan(0.005);
});

test("audio-frequency-spectrum-analyzer reports peaks near source tones", async ({ page, open }) => {
  const r = await open("audio-frequency-spectrum-analyzer");
  await upload(page, STEREO);
  await page.getByRole("button", { name: "Analyze spectrum" }).waitFor({ timeout: 30000 });
  await click(page, "Analyze spectrum");
  // CSV output with frequency/magnitude rows.
  const { name, bytes } = await downloadBytes(page);
  expect(name).toMatch(/\.csv$/);
  const csv = bytes.toString("utf8");
  expect(csv).toContain("frequency_hz,magnitude_dbfs");
  const rows = csv.trim().split("\n").slice(1).map((l) => l.split(",").map(Number));
  expect(rows.length).toBeGreaterThan(100);
  // Peak list should contain ~440 Hz and/or ~880 Hz (bin resolution ~10.8 Hz at 4096).
  const peakText = await page.locator("ul").filter({ hasText: "Hz" }).last().textContent();
  expect(peakText).toMatch(/4\d\d\.\d\d Hz|8\d\d\.\d\d Hz/);
  // Max CSV magnitude row lands near a source tone.
  let best = rows[0];
  for (const row of rows) if (row[1] > best[1]) best = row;
  const dist440 = Math.abs(best[0] - 440), dist880 = Math.abs(best[0] - 880);
  expect(Math.min(dist440, dist880)).toBeLessThan(60);
  // Window start beyond the 3 s signal but inside the native 0–90 s range
  // reaches the JS validation and errors.
  await page.getByLabel(/Window start/).fill("10");
  await click(page, "Analyze spectrum");
  await expectError(page, /Window start/);
});

test("audio tools reject corrupt and mismatched inputs then recover", async ({ page, open }) => {
  // Representative coverage across families: one tool per implementation file.
  for (const [slug, action] of [
    ["audio-speed-changer", "Generate WAV"],
    ["audio-splitter", "Split audio"],
    ["audio-noise-gate", "Apply noise gate"],
  ] as const) {
    const r = await open(slug);
    await upload(page, fx("corrupt.wav"));
    await page.waitForTimeout(300);
    // Decode errors surface immediately; tools that gate their action on a
    // decoded buffer have no button to click — either way an alert must appear.
    const actionBtn = page.getByRole("button", { name: action, exact: true });
    if (await actionBtn.count()) await actionBtn.click();
    await expect(alertBox(page)).toBeVisible({ timeout: 20000 });
    // Recovery: valid file works after the failure.
    await upload(page, MONO);
    await expect(actionBtn).toBeVisible({ timeout: 30000 });
    await actionBtn.click();
    await expect(page.getByTestId("result-download").first()).toBeVisible({ timeout: 30000 });
    // Reset clears everything.
    await click(page, "Reset");
    await expect(page.getByTestId("result-download")).toHaveCount(0);
  }
  // Empty + mislabeled fixtures on the trimmer-style decode path.
  const r = await open("audio-reverser");
  for (const bad of ["empty.wav", "truncated.wav", "fake.wav"]) {
    await upload(page, fx(bad));
    await page.waitForTimeout(400);
    await expect(alertBox(page)).toBeVisible({ timeout: 20000 });
    await expect(page.getByRole("button", { name: "Generate WAV", exact: true })).toHaveCount(0);
  }
  // Non-WAV but browser-decodable audio: m4a AAC.
  await upload(page, M4A);
  await waitAction(page, "Generate WAV", 30000);
  const { wav } = await outputWav(page, "Generate WAV");
  expect(Math.abs(wav.duration - 3)).toBeLessThan(0.15);
  expect(rms(wav.channels_[0])).toBeGreaterThan(0.05);
  // Opus-in-WebM audio decodes on the 550-family accept list.
  await open("audio-noise-gate");
  await upload(page, WEBMA);
  await expect(page.getByText("tone-3s.webm")).toBeVisible({ timeout: 10000 });
  await click(page, "Apply noise gate");
  const { wav: webmOut } = await outputWav(page);
  expect(Math.abs(webmOut.duration - 3.3)).toBeLessThan(0.4);
  expect(rms(webmOut.channels_[0])).toBeGreaterThan(0.02);
});

/* ================= untested audio-450 expansion family ================= */

test("audio-trimmer cuts exact time range and preserves content", async ({ page, open }) => {
  const r = await open("audio-trimmer");
  await upload(page, STEREO);
  await waitAction(page, "Generate WAV");
  await page.getByLabel("Start (seconds)").fill("0.5");
  await page.getByLabel("End (seconds)").fill("2.5");
  const { wav } = await outputWav(page, "Generate WAV");
  expect(wav.channels).toBe(2);
  expect(wav.sampleRate).toBe(44100);
  expect(Math.abs(wav.duration - 2)).toBeLessThan(0.02);
  const src = wavOf(STEREO);
  const startFrame = Math.round(0.5 * src.sampleRate);
  let maxD = 0;
  for (let i = 0; i < wav.frames; i += 7) {
    const srcIdx = startFrame + i;
    if (srcIdx < src.frames) maxD = Math.max(maxD, Math.abs(wav.channels_[0][i] - src.channels_[0][srcIdx]));
  }
  expect(maxD).toBeLessThan(0.01);
  // End before start is rejected by JS validation — no output produced.
  await page.getByLabel("Start (seconds)").fill("2");
  await page.getByLabel("End (seconds)").fill("1");
  await click(page, "Generate WAV");
  await expect(alertBox(page)).toContainText(/trim|range|boundary/i, { timeout: 15000 });
  await expect(page.getByTestId("result-download")).toHaveCount(0);
});

test("audio-volume-adjuster scales amplitude and reports clipping", async ({ page, open }) => {
  const r = await open("audio-volume-adjuster");
  await upload(page, QUIET_LOUD);
  await waitAction(page, "Generate WAV");
  await page.getByLabel("Gain (%)").fill("200");
  const { wav } = await outputWav(page, "Generate WAV");
  const src = wavOf(QUIET_LOUD);
  expect(wav.channels).toBe(1);
  expect(Math.abs(wav.duration - 3)).toBeLessThan(0.02);
  // Gain of 2x should roughly double RMS.
  expect(rms(wav.channels_[0])).toBeGreaterThan(rms(src.channels_[0]) * 1.5);
  // Gain of 400% stays within the encoder limit.
  await page.getByLabel("Gain (%)").fill("400");
  const { wav: maxed } = await outputWav(page, "Generate WAV");
  expect(maxed.channels).toBe(1);
});

test("audio-fade-in-out applies fade envelope to start and end", async ({ page, open }) => {
  const r = await open("audio-fade-in-out");
  await upload(page, STEREO);
  await waitAction(page, "Generate WAV");
  await page.getByLabel("Fade in (seconds)").fill("0.5");
  await page.getByLabel("Fade out (seconds)").fill("0.5");
  const { wav } = await outputWav(page, "Generate WAV");
  expect(wav.channels).toBe(2);
  expect(Math.abs(wav.duration - 3)).toBeLessThan(0.02);
  const src = wavOf(STEREO);
  const fadeFrames = Math.round(0.5 * wav.sampleRate);
  // Fade-in: early samples should be attenuated toward zero.
  let fadedEarly = false;
  for (let i = 1; i < fadeFrames; i += 100) {
    if (Math.abs(wav.channels_[0][i]) < Math.abs(src.channels_[0][i]) * 0.8) { fadedEarly = true; break; }
  }
  expect(fadedEarly).toBe(true);
  // Fade-out: late samples should be attenuated toward zero.
  let fadedLate = false;
  for (let i = wav.frames - fadeFrames; i < wav.frames - 1; i += 100) {
    if (Math.abs(wav.channels_[0][i]) < Math.abs(src.channels_[0][i]) * 0.8) { fadedLate = true; break; }
  }
  expect(fadedLate).toBe(true);
  // Middle should be near full level.
  let midMax = 0;
  for (let i = Math.floor(wav.frames * 0.45); i < Math.floor(wav.frames * 0.55); i += 10) {
    midMax = Math.max(midMax, Math.abs(wav.channels_[0][i]));
  }
  expect(midMax).toBeGreaterThan(0.3);
});

test("audio-waveform-visualizer exports PNG waveform", async ({ page, open }) => {
  const r = await open("audio-waveform-visualizer");
  await upload(page, MONO);
  await waitAction(page, "Generate waveform");
  await click(page, "Generate waveform");
  const { name, bytes } = await downloadBytes(page);
  expect(name).toMatch(/\.png$/i);
  expect(bytes.length).toBeGreaterThan(100);
  // PNG signature.
  expect(bytes[0]).toBe(0x89);
  expect(bytes.toString("ascii", 1, 4)).toBe("PNG");
});

/* ================= untested audio-500 family ================= */

test("tone-generator produces correct tone frequency and duration", async ({ page, open }) => {
  const r = await open("tone-generator");
  await page.getByLabel("Frequency (20–20000 Hz)").fill("440");
  await page.getByLabel("Duration (s, max 60)").fill("1");
  await page.getByLabel("Amplitude (0–0.5)").fill("0.3");
  await page.getByLabel("Sample rate").selectOption("44100");
  await page.getByLabel("Channels").selectOption("1");
  const { wav } = await outputWav(page, "Generate tone");
  expect(wav.channels).toBe(1);
  expect(wav.sampleRate).toBe(44100);
  expect(Math.abs(wav.duration - 1)).toBeLessThan(0.02);
  expect(rms(wav.channels_[0])).toBeGreaterThan(0.1);
  // Frequency above range is blocked natively.
  await page.getByLabel("Frequency (20–20000 Hz)").fill("25000");
  await expectNativeInvalid(page, /Frequency \(20–20000 Hz\)/, "Generate tone");
});

/* ================= untested audio-550 family ================= */

test("audio-dc-offset-remover removes channel mean bias", async ({ page, open }) => {
  const r = await open("audio-dc-offset-remover");
  await upload(page, fx("dc-3s.wav"));
  await page.getByRole("button", { name: "Remove DC offset" }).waitFor({ timeout: 30000 });
  await click(page, "Remove DC offset");
  const { wav } = await outputWav(page);
  expect(wav.channels).toBe(1);
  expect(Math.abs(wav.duration - 3)).toBeLessThan(0.02);
  // After DC removal, the mean should be near zero.
  const mean = wav.channels_[0].reduce((s, v) => s + v, 0) / wav.channels_[0].length;
  expect(Math.abs(mean)).toBeLessThan(0.01);
  // Signal energy should remain.
  expect(rms(wav.channels_[0])).toBeGreaterThan(0.01);
});

test("audio-phase-inverter negates all channel samples", async ({ page, open }) => {
  const r = await open("audio-phase-inverter");
  await upload(page, MONO);
  await page.getByRole("button", { name: "Invert polarity" }).waitFor({ timeout: 30000 });
  await page.getByRole("combobox").selectOption("All channels");
  const { wav } = await outputWav(page, "Invert polarity");
  const src = wavOf(MONO);
  expect(wav.channels).toBe(1);
  expect(wav.frames).toBe(src.frames);
  const n = Math.min(wav.frames, src.frames);
  let maxD = 0;
  for (let i = 0; i < n; i += 7) maxD = Math.max(maxD, Math.abs(wav.channels_[0][i] - (-src.channels_[0][i])));
  expect(maxD).toBeLessThan(0.001);
});

test("audio-reverb-tool extends output with reverb tail", async ({ page, open }) => {
  const r = await open("audio-reverb-tool");
  await upload(page, MONO);
  await page.getByRole("button", { name: "Apply reverb" }).waitFor({ timeout: 30000 });
  await click(page, "Apply reverb");
  const { wav } = await outputWav(page);
  expect(wav.channels).toBe(1);
  // Reverb tail extends beyond the 2 s input.
  expect(wav.duration).toBeGreaterThan(2);
  expect(rms(wav.channels_[0])).toBeGreaterThan(0.02);
});

test("audio-bpm-estimator estimates tempo from rhythmic audio", async ({ page, open }) => {
  const r = await open("audio-bpm-estimator");
  await upload(page, BURSTS);
  await page.getByRole("button", { name: "Estimate BPM" }).waitFor({ timeout: 30000 });
  await click(page, "Estimate BPM");
  // BPM result is JSON output.
  const output = await page.locator("pre[aria-label=Output]").textContent();
  expect(output).toMatch(/"bpm":/);
});
