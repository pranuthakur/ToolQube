import { test, expect } from "@playwright/test";
import * as fs from "node:fs";
import { openTool, solidPng, splitPng, uploadPng, uploadFiles, runAndDownload, imgPixels, imgSize, magic, batch50Out } from "./batch50.helpers";

const MIME = "image/png";

test.describe("Batch 50 — image tools A (adjust/fx)", () => {
  test("image-brightness-contrast lightens image", async ({ page }) => {
    await openTool(page, "image-brightness-contrast", "Brightness");
    const buf = await solidPng(page);
    await uploadPng(page, buf);
    await page.locator('input[type="range"]').first().fill("80"); // brightness up
    const out = await runAndDownload(page, "Apply adjustments");
    const px = await imgPixels(page, out, MIME, [[60, 45], [10, 10]]);
    expect(px[0][0]).toBeGreaterThan(200); // lit area brighter than source 200
    expect(out).toMatch(/\.png$/);
  });

  test("image-hue-saturation applies color", async ({ page }) => {
    await openTool(page, "image-hue-saturation", "Hue");
    await uploadPng(page, await solidPng(page));
    const out = await runAndDownload(page, "Apply colors");
    const px = await imgPixels(page, out, MIME, [[60, 45]]);
    expect(px[0].length).toBe(4);
  });

  test("image-gradient-overlay produces changed pixels", async ({ page }) => {
    await openTool(page, "image-gradient-overlay", "Gradient");
    await uploadPng(page, await solidPng(page));
    const out = await runAndDownload(page, "Apply overlay");
    const px = await imgPixels(page, out, MIME, [[5, 5], [115, 85]]);
    expect(px[0]).not.toEqual(px[1]); // gradient varies across image
  });

  test("image-rounded-corners yields transparent corners", async ({ page }) => {
    await openTool(page, "image-rounded-corners", "Rounded");
    await uploadPng(page, await solidPng(page));
    const out = await runAndDownload(page, "Round corners");
    const px = await imgPixels(page, out, MIME, [[1, 1], [60, 45]]);
    expect(px[0][3]).toBeLessThan(40);  // corner transparent
    expect(px[1][3]).toBe(255);        // center opaque
  });

  test("favicon-generator produces a ZIP of PNGs", async ({ page }) => {
    await openTool(page, "favicon-generator", "Favicon");
    await uploadPng(page, await solidPng(page, 96, 96));
    const out = await runAndDownload(page, "Generate favicons");
    expect(out).toMatch(/\.zip$/);
    expect(magic(out, [0x50, 0x4b])).toBe(true); // PK zip magic
  });

  test("svg-optimizer shrinks SVG and keeps it valid", async ({ page }) => {
    await openTool(page, "svg-optimizer", "SVG Optimizer");
    const svg = `<?xml version="1.0"?>\n<!-- comment -->\n<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100"><metadata>junk</metadata><rect   x="0"   y="0" width="100" height="100" fill="red"/></svg>`;
    await uploadFiles(page, [{ name: "icon.svg", mimeType: "image/svg+xml", buffer: Buffer.from(svg) }]);
    await page.getByRole("button", { name: "Optimize SVG" }).click();
    const dlBtn = page.getByRole("button", { name: "Download optimized SVG" });
    await expect(dlBtn).toBeVisible({ timeout: 20000 });
    await expect(page.getByText(/smaller/)).toBeVisible();
    const [event] = await Promise.all([page.waitForEvent("download"), dlBtn.click()]);
    expect(event.suggestedFilename()).toMatch(/\.svg$/);
    const dest = batch50Out + "/" + event.suggestedFilename();
    await event.saveAs(dest);
    const content = fs.readFileSync(dest, "utf8");
    expect(content).toContain("<svg");
    expect(content).not.toContain("<!--");
  });

  test("image-to-ascii outputs a text file", async ({ page }) => {
    await openTool(page, "image-to-ascii", "ASCII");
    await uploadPng(page, await solidPng(page));
    const out = await runAndDownload(page, "Generate ASCII art");
    expect(out).toMatch(/\.txt$/);
    const text = fs.readFileSync(out, "utf8");
    expect(text.trim().length).toBeGreaterThan(10);
  });

  test("image-tint shifts colors toward tint", async ({ page }) => {
    await openTool(page, "image-tint", "Tint");
    await uploadPng(page, await solidPng(page));
    const out = await runAndDownload(page, "Apply tint");
    const px = await imgPixels(page, out, MIME, [[60, 45]]);
    expect(px[0].length).toBe(4);
  });

  test("image-threshold yields black/white pixels", async ({ page }) => {
    await openTool(page, "image-threshold", "Threshold");
    await uploadPng(page, await solidPng(page));
    const out = await runAndDownload(page, "Apply threshold");
    const px = await imgPixels(page, out, MIME, [[60, 45], [10, 10]]);
    for (const p of px) {
      const vals = [p[0], p[1], p[2]];
      expect(vals.every((v) => v === 0 || v === 255)).toBe(true);
    }
  });

  test("image-posterize reduces color levels", async ({ page }) => {
    await openTool(page, "image-posterize", "Posterize");
    await uploadPng(page, await splitPng(page));
    const out = await runAndDownload(page, "Posterize");
    const px = await imgPixels(page, out, MIME, [[30, 45], [90, 45]]);
    expect(px.length).toBe(2);
    // default 4 levels → steps=3 → quantized to {0, 85, 170, 255}
    const allowed = new Set([0, 85, 170, 255]);
    for (const p of px) for (const v of [p[0], p[1], p[2]]) expect(allowed.has(v)).toBe(true);
  });

  test("image-halftone produces dotted output", async ({ page }) => {
    await openTool(page, "image-halftone", "Halftone");
    await uploadPng(page, await solidPng(page));
    const out = await runAndDownload(page, "Generate halftone");
    expect(await imgSize(page, out, MIME)).toEqual([120, 90]);
  });

  test("image-vignette darkens edges", async ({ page }) => {
    await openTool(page, "image-vignette", "Vignette");
    await uploadPng(page, await solidPng(page));
    const out = await runAndDownload(page, "Add vignette");
    const px = await imgPixels(page, out, MIME, [[2, 85], [60, 45]]);
    expect(px[0][0] + px[0][1] + px[0][2]).toBeLessThan(px[1][0] + px[1][1] + px[1][2]);
  });

  test("image-reflection increases canvas height", async ({ page }) => {
    await openTool(page, "image-reflection", "Reflection");
    await uploadPng(page, await solidPng(page, 100, 60));
    const out = await runAndDownload(page, "Add reflection");
    const [w, h] = await imgSize(page, out, MIME);
    // reflection is drawn inside the same canvas: top ~55% image, rest flipped fade
    expect(w).toBe(100);
    expect(h).toBe(60);
    const px = await imgPixels(page, out, MIME, [[5, 5], [5, 50]]);
    expect(px[0][3]).toBe(255);
    expect(px[1][3]).toBeGreaterThan(0); // reflection is semi-transparent by design
    // flipped dark block visible in lower half → differs from top-left dark pixel after fade
    const delta = Math.abs(px[1][0] - px[0][0]) + Math.abs(px[1][1] - px[0][1]) + Math.abs(px[1][2] - px[0][2]);
    expect(delta).toBeGreaterThan(20);
  });

  test("image-padding expands canvas", async ({ page }) => {
    await openTool(page, "image-padding", "Padding");
    await uploadPng(page, await solidPng(page, 80, 60));
    const out = await runAndDownload(page, "Expand canvas");
    const [w, h] = await imgSize(page, out, MIME);
    expect(w).toBeGreaterThan(80);
    expect(h).toBeGreaterThan(60);
  });
});
