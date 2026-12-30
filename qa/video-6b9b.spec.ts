import { expect } from "@playwright/test";
import { readFileSync } from "node:fs";
import { test } from "./phase6b5";
import { click, downloadBytes, frameFromSample, fxc, px, sampleFrame, upload } from "./media-6b6";
import { encodeGif, gifColorTable, gifPaletteIndex } from "../src/lib/video-450";

test("GIF palette and LZW boundary streams round-trip through the browser decoder", async ({ page }, info) => {
  const palette = gifColorTable();
  for (let i = 0; i < 256; i++) {
    expect(gifPaletteIndex(palette[i * 3], palette[i * 3 + 1], palette[i * 3 + 2])).toBe(i);
  }
  // Unique adjacent pairs force dictionary growth on every input symbol.
  // Include the case where only EOI is written at the new width.
  const uniquePairs: number[] = [];
  for (let a = 0; a < 4; a++) {
    uniquePairs.push(a);
    for (let b = a + 1; b < 256; b++) uniquePairs.push(a, b);
  }
  for (const length of [254, 255, 256, 766, 767, 768, 1790, 1791, 1792, 65536]) {
    let seed = 1977;
    const indices = Uint8Array.from({ length }, (_, i) => {
      if (length === 65536) {
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
        return seed >>> 24;
      }
      return uniquePairs[i];
    });
    const width = length === 65536 ? 256 : length;
    const height = length / width;
    const bytes = Buffer.from(await (await encodeGif([{ width, height, indices, delayCs: 7 }])).arrayBuffer());
    await info.attach("boundary-" + length, { body: bytes, contentType: "image/gif" });
    const decoded = await page.evaluate(async (data) => {
      const blob = new Blob([Uint8Array.from(atob(data), c => c.charCodeAt(0))], { type: "image/gif" });
      const bitmap = await createImageBitmap(blob);
      const canvas = document.createElement("canvas");
      canvas.width = bitmap.width;
      canvas.height = bitmap.height;
      const context = canvas.getContext("2d")!;
      context.drawImage(bitmap, 0, 0);
      bitmap.close();
      const rgba = context.getImageData(0, 0, canvas.width, canvas.height).data;
      return Array.from(rgba.filter((_, i) => i % 4 !== 3));
    }, bytes.toString("base64"));
    const expected = Array.from(indices).flatMap(i => palette.slice(i * 3, i * 3 + 3));
    expect(Buffer.from(decoded).equals(Buffer.from(expected)), "decoded palette bytes for " + length).toBe(true);
  }
});

for (const orientation of ["landscape", "portrait"]) {
  for (const transform of ["none", "rot90", "rot180", "rot270", "flipH", "flipV"]) {
    test("geometry " + orientation + " " + transform, async ({ page, open }) => {
      const land = orientation === "landscape";
      const path = fxc(land ? "silent-landscape-corrected.webm" : "portrait-silent-corrected.webm");
      await open("video-rotator-flipper");
      await upload(page, path);
      await page.getByLabel("Transformation").selectOption(transform);
      await click(page, "Apply transform");
      const { name, bytes } = await downloadBytes(page);
      const src = frameFromSample(await sampleFrame(page, readFileSync(path), 1, 320));
      const out = frameFromSample(await sampleFrame(page, bytes, 1, 320, name.endsWith(".mp4") ? "video/mp4" : "video/webm"));
      const { w, h } = src;
      expect([out.w, out.h]).toEqual(["rot90", "rot270"].includes(transform) ? [h, w] : [w, h]);
      let error = 0, blank = 0, markers = 0, matched = 0;
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const [u, v] = transform === "rot90" ? [h - 1 - y, x] :
          transform === "rot270" ? [y, w - 1 - x] :
          transform === "rot180" ? [w - 1 - x, h - 1 - y] :
          transform === "flipH" ? [w - 1 - x, y] :
          transform === "flipV" ? [x, h - 1 - y] : [x, y];
        const a = px(src, x, y), b = px(out, u, v);
        if (Math.max(...b) < 10) blank++;
        for (let c = 0; c < 3; c++) error += Math.abs(a[c] - b[c]);
        const marker = ([r, g, blue]: number[]) => land ? r > 175 && r > 1.8 * g && r > 1.8 * blue : blue > 175 && blue > 1.8 * r && blue > 1.3 * g;
        if (marker(a)) {
          markers++;
          if (marker(b)) matched++;
        }
      }
      const mae = error / (w * h * 3);
      console.log("Geometry", JSON.stringify({ orientation, transform, mae, blank, markers, matched }));
      expect(blank).toBe(0);
      expect(mae).toBeLessThan(10);
      expect(markers).toBeGreaterThan(300);
      expect(matched).toBeGreaterThan(markers / 2);
    });
  }
}

for (const [slug, action] of [
  ["video-fade-in-out", "Export faded video"],
  ["video-channel-mixer", "Export remixed video"],
  ["video-color-temperature-adjuster", "Export color adjustment"],
  ["video-sharpening-tool", "Export sharpened video"],
]) {
  test(slug + " clears the processed file and preview on reset", async ({ page, open }) => {
    await open(slug);
    await upload(page, fxc("silent-landscape-corrected.webm"));
    await expect(page.getByLabel("Original video", { exact: true })).toBeVisible();
    await click(page, action);
    const { name, bytes } = await downloadBytes(page);
    const frame = await sampleFrame(page, bytes, 2, 320, name.endsWith(".mp4") ? "video/mp4" : "video/webm");
    expect([frame.w, frame.h]).toEqual([320, 180]);
    await click(page, "Reset");
    await expect(page.locator("form video")).toHaveCount(0);
    await expect(page.getByTestId("result-download")).toHaveCount(0);
    await expect(page.getByText("silent-landscape-corrected.webm", { exact: true })).toHaveCount(0);
  });
}
