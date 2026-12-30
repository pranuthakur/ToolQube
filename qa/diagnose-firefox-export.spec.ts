// Focused diagnostic for Firefox WebM export content inspection.
// Captures output files and inspects them at multiple timestamps.
import { test } from "./phase6b5";
import { readFileSync } from "node:fs";
import { upload, fxc, frameFromSample, frameLuma, px, sampleFrame, downloadBytes } from "./media-6b6";
import { expect, type Page } from "@playwright/test";

const waitMeta = async (page: Page) => {
  await expect(page.getByText(/\d\.\d{3} s · \d+ × \d+/)).toBeVisible({ timeout: 30000 });
};

test.setTimeout(120_000);

const LAND = fxc("silent-landscape-corrected.webm");
const LAND_B = readFileSync(LAND);

async function frameAt(page: Page, bytes: Buffer, seconds: number, name = "") {
  const hint = /\.webm$/i.test(name) ? "video/webm" : /\.mp4$/i.test(name) ? "video/mp4" : "video/webm";
  // Slow diagnostic playback to reduce dropped callbacks without changing media timestamps.
  const sample = await sampleFrame(page, bytes, seconds, 320, hint, 0.5);
  return frameFromSample(sample);
}

const orangeX = (f: { w: number; h: number; rgba: Buffer }) => {
  for (let x = 0; x < f.w; x++) for (let y = Math.floor(f.h * 0.3); y < Math.floor(f.h * 0.7); y++) {
    const [r, g, b] = px(f, x, y);
    if (r > 180 && r > g * 1.8 && r > b * 1.8) return x / f.w;
  }
  return -1;
};

test("diagnostic: inspect Firefox cropper output at multiple timestamps", async ({ page, open }) => {
  await open("video-cropper");
  await upload(page, LAND);
  await waitMeta(page);
  const preview = page.locator("video[aria-label='Source video']");
  await preview.scrollIntoViewIfNeeded();
  const box = (await preview.boundingBox())!;
  await page.mouse.move(box.x + box.width * 0.5, box.y + box.height * 0.02);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.95, box.y + box.height * 0.98, { steps: 6 });
  await page.mouse.up();
  await page.getByRole("button", { name: "Crop video", exact: true }).click();
  // Wait for the actual export. A four-second realtime clip cannot finish in two seconds.
  const { name, bytes } = await downloadBytes(page);
  console.log(`\n=== Cropper output: ${name} (${bytes.length} bytes) ===`);

  await test.info().attach(name, { body: bytes, contentType: name.endsWith(".mp4") ? "video/mp4" : "video/webm" });
  // A four-second clip ends before the exclusive 4.0 s boundary.
  for (const t of [0, 1, 2, 3, 3.8]) {
    const src = await frameAt(page, LAND_B, t, "silent-landscape-corrected.webm");
    const out = await frameAt(page, bytes, t, name);
    const srcX = orangeX(src);
    const outX = orangeX(out);
    expect(frameLuma(out)).toBeGreaterThan(20);
    if (t === 3) {
      expect(outX).toBeGreaterThan(0);
      expect(outX).toBeLessThan(srcX);
    }
    console.log(`t=${t}s: srcX=${srcX.toFixed(3)} outX=${outX.toFixed(3)} srcLuma=${frameLuma(src).toFixed(1)} outLuma=${frameLuma(out).toFixed(1)}`);
  }

});
