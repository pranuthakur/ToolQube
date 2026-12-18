import { test, expect, type Page } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { gotoTool } from "./readiness";
import { encodeWavChannels } from "../src/lib/audio-450";

const fixture = "qa/mission400-colors.webm";
const audioCases = [
  ["audio-dc-offset-remover", "Remove DC offset", "dc-corrected.wav"],
  ["audio-phase-inverter", "Invert polarity", "polarity-inverted.wav"],
  ["audio-stereo-balance-adjuster", "Adjust stereo balance", "stereo-balance.wav"],
  ["audio-stereo-width-adjuster", "Adjust stereo width", "stereo-width.wav"],
  ["audio-echo-generator", "Generate echo", "audio-echo.wav"],
  ["audio-reverb-tool", "Apply reverb", "audio-reverb.wav"],
  ["audio-frequency-spectrum-analyzer", "Analyze spectrum", "frequency-spectrum.csv"],
  ["audio-bpm-estimator", "Estimate BPM", "tempo-estimate.json"],
];

async function download(page: Page, index = 0) {
  const [file] = await Promise.all([page.waitForEvent("download"), page.getByTestId("result-download").nth(index).click()]);
  return { name: file.suggestedFilename(), content: await readFile((await file.path())!) };
}

for (const [slug, action, filename] of audioCases) {
  test(slug + " exports its computed result", async ({ page }) => {
    await gotoTool(page, slug);
    const rate = 8000;
    const left = Float32Array.from({ length: rate * 6 }, (_, i) => slug === "audio-bpm-estimator" ? (i % 4000 < 60 ? .4 : 0) : .2 + .2 * Math.sin(2 * Math.PI * 250 * i / rate));
    const right = Float32Array.from(left, (value) => value / 2);
    const buffer = Buffer.from(await encodeWavChannels([left, right], rate).arrayBuffer());
    await page.locator('input[type="file"]').setInputFiles({ name: "test.wav", mimeType: "audio/wav", buffer });
    await expect(page.getByText("test.wav", { exact: true })).toBeVisible();
    await page.getByRole("button", { name: action, exact: true }).click();
    await expect(page.getByTestId("result-download")).toBeVisible({ timeout: 20000 });
    const result = await download(page);
    expect(result.name).toBe(filename);
    if (filename.endsWith(".wav")) {
      expect(result.content.toString("ascii", 0, 4)).toBe("RIFF");
      expect(result.content.readUInt32LE(24)).toBe(rate);
      expect(result.content.readUInt16LE(22)).toBe(2);
      const first = result.content.readInt16LE(44) / 32768;
      if (slug === "audio-dc-offset-remover") expect(first).toBeCloseTo(0, 3);
      if (slug === "audio-phase-inverter") expect(first).toBeCloseTo(-.2, 3);
      if (slug === "audio-reverb-tool") {
        expect(first).toBeCloseTo(.14, 2);
        const tail = result.content.subarray(44 + left.length * 4);
        expect(tail.length).toBeGreaterThan(0);
        expect(tail.some((byte) => byte !== 0)).toBe(true);
      }
    } else if (filename.endsWith(".csv")) {
      expect(result.content.toString()).toContain("250.000000,");
      await expect(page.getByText(/250.00 Hz/)).toBeVisible();
    } else {
      const resultJson = JSON.parse(result.content.toString());
      expect([60, 120]).toContain(resultJson.bpm);
    }
    await page.getByRole("button", { name: "Reset", exact: true }).click();
    await expect(page.getByTestId("result-download")).toHaveCount(0);
  });
}

async function videoPixel(page: Page, index: number, time: number) {
  return page.locator("video").nth(index).evaluate(async (node, second) => {
    const video = node as HTMLVideoElement;
    if (video.readyState < 1) await new Promise((resolve) => video.addEventListener("loadedmetadata", resolve, { once: true }));
    await new Promise((resolve) => {
      video.addEventListener("seeked", resolve, { once: true });
      video.currentTime = second;
    });
    const canvas = document.createElement("canvas");
    canvas.width = video.videoWidth; canvas.height = video.videoHeight;
    const context = canvas.getContext("2d")!;
    context.drawImage(video, 0, 0);
    return { duration: video.duration, width: canvas.width, height: canvas.height,
      rgb: Array.from(context.getImageData(canvas.width / 2, canvas.height / 2, 1, 1).data.slice(0, 3)) };
  }, time);
}

test("video splitter exports two playable one-second segments with matching source colors", async ({ page }) => {
  await gotoTool(page, "video-splitter");
  await page.locator('input[type="file"]').setInputFiles(fixture);
  await expect(page.getByText("mission400-colors.webm", { exact: true })).toBeVisible();
  await page.getByLabel("Split timestamps (seconds)").fill("1");
  await page.getByRole("button", { name: "Split video", exact: true }).click();
  await expect(page.getByTestId("result-download")).toHaveCount(3, { timeout: 25000 });
  const first = await videoPixel(page, 0, .25);
  const second = await videoPixel(page, 1, .55);
  expect(Math.abs(first.duration - 1)).toBeLessThan(.35);
  expect(Math.abs(second.duration - 1)).toBeLessThan(.35);
  expect(first.width).toBe(160);
  expect(first.height).toBe(90);
  expect(first.rgb).not.toEqual(second.rgb);
  const zip = await download(page, 2);
  expect(zip.content.subarray(0, 4).toString("hex")).toBe("504b0304");
});

test("video merger paints both clips in timeline order at the chosen dimensions", async ({ page }) => {
  await gotoTool(page, "video-merger");
  const bytes = await readFile(fixture);
  await page.locator('input[type="file"]').setInputFiles([
    { name: "first.webm", mimeType: "video/webm", buffer: bytes },
    { name: "second.webm", mimeType: "video/webm", buffer: bytes },
  ]);
  await page.getByRole("button", { name: "Move second.webm up" }).click();
  await expect(page.locator("form ol li").first()).toContainText("second.webm");
  await page.getByLabel("Output width").fill("320");
  await page.getByLabel("Output height").fill("180");
  await page.getByRole("button", { name: "Merge clips" }).click();
  await expect(page.getByTestId("result-download")).toBeVisible({ timeout: 25000 });
  const first = await videoPixel(page, 0, .25);
  const changed = await videoPixel(page, 0, 1.55);
  const repeated = await videoPixel(page, 0, 2.25);
  expect(Math.abs(first.duration - 4)).toBeLessThan(.4);
  expect(first.width).toBe(320);
  expect(first.height).toBe(180);
  expect(first.rgb).not.toEqual(changed.rgb);
  expect(first.rgb.map((value, i) => Math.abs(value - repeated.rgb[i])).every((delta) => delta < 10)).toBe(true);
});
