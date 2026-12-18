import { expect, test, type Page } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { gotoTool } from "./readiness";

const source = "qa/mission400-colors.webm";
async function upload(page: Page, slug: string) {
  await gotoTool(page, slug);
  await page.locator('input[type="file"]').first().setInputFiles(source);
  await expect(page.getByText("mission400-colors.webm", { exact: true })).toBeVisible();
}
async function startExport(page: Page, action: string) {
  await page.getByRole("button", { name: action, exact: true }).click();
  await expect(page.getByTestId("result-download")).toBeVisible({ timeout: 18000 });
}

async function frame(page: Page, name: string, time: number) {
  const video = page.getByLabel(name, { exact: true });
  return video.evaluate(async (element, seconds) => {
    const player = element as HTMLVideoElement;
    if (player.readyState < 1) await new Promise((resolve) => player.addEventListener("loadedmetadata", resolve, { once: true }));
    await new Promise((resolve) => {
      player.addEventListener("seeked", resolve, { once: true });
      player.currentTime = seconds;
    });
    const canvas = document.createElement("canvas");
    canvas.width = player.videoWidth;
    canvas.height = player.videoHeight;
    const context = canvas.getContext("2d")!;
    context.drawImage(player, 0, 0);
    return Array.from(context.getImageData(0, 0, canvas.width, canvas.height).data);
  }, time);
}

const meanBrightness = (pixels: number[]) => pixels.reduce((total, value, i) => i % 4 === 3 ? total : total + value, 0) / (pixels.length * .75);

test("fade output darkens the first and last frames relative to the center", async ({ page }) => {
  await upload(page, "video-fade-in-out");
  await page.getByLabel("Fade in (seconds)").fill("0.7");
  await page.getByLabel("Fade out (seconds)").fill("0.7");
  await startExport(page, "Export faded video");
  const begin = meanBrightness(await frame(page, "video-fade preview", .07));
  const full = meanBrightness(await frame(page, "video-fade preview", .65));
  const end = meanBrightness(await frame(page, "video-fade preview", 1.92));
  expect(full).toBeGreaterThan(begin + 20);
  expect(full).toBeGreaterThan(end + 20);
});

test("video channel mixer changes the actual red output channel", async ({ page }) => {
  await upload(page, "video-channel-mixer");
  await page.getByLabel("Red output from red (%)").fill("0");
  await startExport(page, "Export remixed video");
  const before = await frame(page, "Original video", .25);
  const after = await frame(page, "video-channel-mix preview", .25);
  const redTotal = (pixels: number[]) => pixels.reduce((sum, value, i) => sum + (i % 4 === 0 ? value : 0), 0);
  expect(redTotal(before)).toBeGreaterThan(redTotal(after) + 10000);
});

test("video color temperature changes RGB values in the encoded output", async ({ page }) => {
  await upload(page, "video-color-temperature-adjuster");
  await page.getByLabel(/Temperature \(cool/).fill("-100");
  await startExport(page, "Export color adjustment");
  const before = await frame(page, "Original video", .25);
  const after = await frame(page, "video-temperature preview", .25);
  expect(meanBrightness(before)).toBeGreaterThan(meanBrightness(after) + 5);
});

test("sharpening produces a playable local video result", async ({ page }) => {
  await upload(page, "video-sharpening-tool");
  await startExport(page, "Export sharpened video");
  const after = await frame(page, "video-sharpened preview", .5);
  expect(meanBrightness(after)).toBeGreaterThan(25);
});

test("pixelation transforms a patterned rectangular region in the recorded video", async ({ page }) => {
  await gotoTool(page, "video-pixelation-tool");
  const fixture = await page.evaluate(async () => {
    const canvas = document.createElement("canvas");
    canvas.width = 160; canvas.height = 96;
    const context = canvas.getContext("2d")!;
    const mimeType = "video/mp4;codecs=avc1.42001e";
    const stream = canvas.captureStream(30);
    const recorder = new MediaRecorder(stream, { mimeType });
    const bytes = new Promise<Blob>((resolve) => { recorder.ondataavailable = (event) => resolve(event.data); });
    recorder.start();
    const start = performance.now();
    await new Promise<void>((resolve) => {
      function tick() {
        context.fillStyle = "#ffffff"; context.fillRect(0, 0, 160, 96);
        context.fillStyle = "#000000";
        for (let x = 0; x < 160; x += 8) context.fillRect(x, 0, 4, 96);
        if (performance.now() - start >= 1000) resolve();
        else requestAnimationFrame(tick);
      }
      tick();
    });
    recorder.stop();
    stream.getTracks().forEach((track) => track.stop());
    return Array.from(new Uint8Array(await (await bytes).arrayBuffer()));
  });
  await page.locator('input[type="file"]').setInputFiles({ name: "stripes.mp4", mimeType: "video/mp4", buffer: Buffer.from(fixture) });
  await expect(page.getByText("stripes.mp4", { exact: true })).toBeVisible();
  await page.getByLabel("Pixelation area").selectOption("Rectangle");
  await page.getByLabel("Block size (px)").fill("20");
  await startExport(page, "Export pixelated video");
  const original = await frame(page, "Original video", .5);
  const output = await frame(page, "video-pixelated preview", .5);
  const pixel = (data: number[], x: number, y: number) => data[(y * 160 + x) * 4];
  expect(Math.abs(pixel(original, 42, 48) - pixel(original, 44, 48))).toBeGreaterThan(150);
  expect(Math.abs(pixel(output, 42, 48) - pixel(output, 44, 48))).toBeLessThan(20);
  expect(Math.abs(pixel(output, 2, 48) - pixel(output, 4, 48))).toBeGreaterThan(150);
});

test("timestamp burns changing digits into otherwise stable source frames", async ({ page }) => {
  await upload(page, "video-timestamp-overlay");
  await page.getByLabel("Timestamp format").selectOption("HH:MM:SS.mmm");
  await startExport(page, "Export timestamped video");
  const first = await frame(page, "video-timestamp preview", .18);
  const second = await frame(page, "video-timestamp preview", .55);
  expect(first.slice(0, 160 * 4 * 30)).toEqual(second.slice(0, 160 * 4 * 30));
  const changed = first.slice(160 * 4 * 60).filter((value, i) => Math.abs(value - second[160 * 4 * 60 + i]) > 25);
  expect(changed.length).toBeGreaterThan(20);
});

test("luminance analysis samples real frames and exports measured percentile rows", async ({ page }) => {
  await upload(page, "video-luminance-analyzer");
  await page.getByLabel("Frames to sample").fill("5");
  await startExport(page, "Analyze video luma");
  const [file] = await Promise.all([page.waitForEvent("download"), page.getByTestId("result-download").click()]);
  const csv = await readFile((await file.path())!, "utf8");
  const rows = csv.split("\r\n").slice(1).map((line) => line.split(",").map(Number));
  expect(rows).toHaveLength(5);
  expect(Math.max(...rows.map((row) => row[1])) - Math.min(...rows.map((row) => row[1]))).toBeGreaterThan(15);
  expect(rows.every((row) => row[2] <= row[3] && row[3] <= row[4])).toBe(true);
  await page.getByRole("button", { name: "1.47 s", exact: true }).click();
  await expect.poll(() => page.getByLabel("Luminance sample preview").evaluate((element) => (element as HTMLVideoElement).currentTime)).toBeCloseTo(1.47, 1);
});

test("safe area generator produces a transparent PNG with exact guide dimensions and inset", async ({ page }) => {
  await upload(page, "video-safe-area-overlay-generator");
  await page.getByRole("button", { name: "Sample frame", exact: true }).click();
  await expect(page.getByAltText("Sampled reference frame")).toBeVisible();
  await page.getByLabel("Frame preset").selectOption("Custom");
  await page.getByLabel("Custom width").fill("160");
  await page.getByLabel("Custom height").fill("90");
  await page.getByLabel("Horizontal inset (%)").fill("10");
  await page.getByLabel("Vertical inset (%)").fill("10");
  await startExport(page, "Generate guide PNG");
  const [file] = await Promise.all([page.waitForEvent("download"), page.getByTestId("result-download").click()]);
  const bytes = await readFile((await file.path())!);
  const shape = await page.evaluate(async (data) => {
    const bitmap = await createImageBitmap(new Blob([Uint8Array.from(data)], { type: "image/png" }));
    try {
      const canvas = document.createElement("canvas");
      canvas.width = bitmap.width; canvas.height = bitmap.height;
      const context = canvas.getContext("2d")!;
      context.drawImage(bitmap, 0, 0);
      const alpha = (x: number, y: number) => context.getImageData(x, y, 1, 1).data[3];
      return { width: bitmap.width, height: bitmap.height, guide: alpha(16, 9), outside: alpha(15, 9), center: alpha(80, 45) };
    } finally { bitmap.close(); }
  }, Array.from(bytes));
  expect(shape).toEqual({ width: 160, height: 90, guide: 255, outside: 0, center: 0 });
});

test("scene detector reports a visual boundary and jumps the preview", async ({ page }) => {
  await upload(page, "video-scene-change-detector");
  await page.getByRole("button", { name: "Detect scene changes" }).click();
  const candidate = page.getByRole("button", { name: /s · .*difference/ }).first();
  await expect(candidate).toBeVisible();
  await candidate.click();
  await expect.poll(() => page.getByLabel("Scene preview").evaluate((node) => (node as HTMLVideoElement).currentTime)).toBeGreaterThan(.5);
  await expect(page.getByTestId("result-download")).toBeVisible();
});

test("mortgage displays monthly taxes and insurance and exports an amortization CSV", async ({ page }) => {
  await gotoTool(page, "mortgage-calculator");
  await page.getByLabel("Property price").fill("125000");
  await page.getByLabel("Down payment").fill("25000");
  await page.getByLabel("Fixed annual interest (%)").fill("4");
  await page.getByLabel("Annual property taxes (optional)").fill("2400");
  await page.getByLabel("Annual insurance (optional)").fill("600");
  await page.getByRole("button", { name: "Calculate mortgage" }).click();
  await expect(page.getByText("727.42", { exact: true })).toBeVisible();
  const [file] = await Promise.all([page.waitForEvent("download"), page.getByTestId("result-download").click()]);
  const csv = await readFile((await file.path())!, "utf8");
  expect(csv.split("\r\n")).toHaveLength(361);
  expect(csv.split("\r\n").at(-1)).toMatch(/,0\.00$/);
});
