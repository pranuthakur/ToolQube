import { test, expect } from "@playwright/test";
import * as fs from "node:fs";
import { openTool, solidPng, splitPng, uploadPng, uploadFiles, runAndDownload, imgPixels, imgSize, magic } from "./batch50.helpers";

const MIME = "image/png";

test.describe("Batch 50 — image tools B (generate/fx)", () => {
  test("image-contact-sheet builds a sheet from multiple images", async ({ page }) => {
    await openTool(page, "image-contact-sheet", "Contact Sheet");
    const a = await solidPng(page, 80, 60, [200, 40, 40]);
    const b = await splitPng(page, 80, 60);
    await uploadFiles(page, [
      { name: "a.png", mimeType: MIME, buffer: a },
      { name: "b.png", mimeType: MIME, buffer: b },
    ]);
    await expect(page.locator('img[alt="a.png"]')).toBeVisible();
    const out = await runAndDownload(page, "Build contact sheet");
    expect(out).toMatch(/\.png$/);
    const [w, h] = await imgSize(page, out, MIME);
    expect(w).toBeGreaterThan(200);
    expect(h).toBeGreaterThan(100);
  });

  test("image-to-ico produces a real ICO container", async ({ page }) => {
    await openTool(page, "image-to-ico", "ICO");
    await uploadPng(page, await solidPng(page, 64, 64));
    const out = await runAndDownload(page, "Create .ico");
    expect(out).toMatch(/\.ico$/);
    expect(magic(out, [0x00, 0x00, 0x01, 0x00])).toBe(true); // ICO magic
  });

  test("image-channel-split outputs per-channel PNGs in a ZIP", async ({ page }) => {
    await openTool(page, "image-channel-split", "Channel Splitter");
    await uploadPng(page, await splitPng(page));
    const out = await runAndDownload(page, "Split channels");
    expect(out).toMatch(/\.zip$/);
    expect(magic(out, [0x50, 0x4b])).toBe(true);
  });

  test("image-channel-mixer alters channel balance", async ({ page }) => {
    await openTool(page, "image-channel-mixer", "Channel Mixer");
    await uploadPng(page, await splitPng(page));
    const out = await runAndDownload(page, "Mix channels");
    const px = await imgPixels(page, out, MIME, [[30, 45], [90, 45]]);
    expect(px[0]).not.toEqual(px[1]);
  });

  test("image-histogram renders a histogram image", async ({ page }) => {
    await openTool(page, "image-histogram", "Histogram");
    await uploadPng(page, await solidPng(page));
    const out = await runAndDownload(page, "Analyze histogram");
    expect(out).toMatch(/\.png$/);
    const [w] = await imgSize(page, out, MIME);
    expect(w).toBeGreaterThan(200);
  });

  test("image-histogram-equalize changes pixel values", async ({ page }) => {
    await openTool(page, "image-histogram-equalize", "Equalizer");
    await uploadPng(page, await solidPng(page, 100, 80, [120, 120, 120]));
    const out = await runAndDownload(page, "Equalize histogram");
    const px = await imgPixels(page, out, MIME, [[50, 40]]);
    expect(px[0][0]).not.toBe(120); // levels redistributed
  });

  test("image-color-space grayscale converts to luma", async ({ page }) => {
    await openTool(page, "image-color-space", "Color Space");
    await uploadPng(page, await splitPng(page));
    await page.getByLabel("Color space").selectOption("gray");
    const out = await runAndDownload(page, "Convert");
    const px = await imgPixels(page, out, MIME, [[30, 45]]);
    const [r, g, b] = px[0];
    expect(Math.abs(r - g)).toBeLessThan(8);
    expect(Math.abs(g - b)).toBeLessThan(8);
  });

  test("image-lut-filter applies a grade", async ({ page }) => {
    await openTool(page, "image-lut-filter", "LUT");
    await uploadPng(page, await solidPng(page));
    const out = await runAndDownload(page, "Apply LUT");
    const px = await imgPixels(page, out, MIME, [[60, 45]]);
    // default "fade" preset lifts blacks — lit pixel channels shift
    expect(Math.abs(px[0][1] - 60)).toBeGreaterThan(3);
  });

  test("image-seamless-tile makes edges blend", async ({ page }) => {
    await openTool(page, "image-seamless-tile", "Seamless");
    await uploadPng(page, await splitPng(page));
    const out = await runAndDownload(page, "Make seamless");
    expect(out).toMatch(/\.png$/);
    const [w, h] = await imgSize(page, out, MIME);
    expect(w).toBe(120);
    expect(h).toBe(90);
  });

  test("image-circular-crop yields transparent corners", async ({ page }) => {
    await openTool(page, "image-circular-crop", "Circular");
    await uploadPng(page, await solidPng(page));
    const out = await runAndDownload(page, "Crop circle");
    const px = await imgPixels(page, out, MIME, [[1, 1], [60, 45]]);
    expect(px[0][3]).toBeLessThan(60);
    expect(px[1][3]).toBe(255);
  });

  test("image-frame-mockup draws a frame", async ({ page }) => {
    await openTool(page, "image-frame-mockup", "Mockup");
    await uploadPng(page, await solidPng(page, 200, 120));
    const out = await runAndDownload(page, "Create mockup");
    const [w, h] = await imgSize(page, out, MIME);
    expect(w).toBe(200);
    expect(h).toBeGreaterThanOrEqual(120);
  });

  test("image-palette-recolor quantizes to palette", async ({ page }) => {
    await openTool(page, "image-palette-recolor", "Palette");
    await uploadPng(page, await splitPng(page));
    const out = await runAndDownload(page, "Recolor image");
    const px = await imgPixels(page, out, MIME, [[30, 45], [90, 45]]);
    // pixels should map to a small set of palette colors
    const keys = new Set(px.map((p) => p.slice(0, 3).join(",")));
    expect(keys.size).toBeLessThanOrEqual(8);
  });

  test("image-print-sheet tiles the image", async ({ page }) => {
    await openTool(page, "image-print-sheet", "Print Sheet");
    await uploadPng(page, await solidPng(page, 100, 100));
    const out = await runAndDownload(page, "Make print sheet");
    const [w, h] = await imgSize(page, out, MIME);
    expect(w * h).toBeGreaterThan(100 * 100 * 4); // tiled across a sheet
  });

  test("image-batch-convert converts multiple files to ZIP", async ({ page }) => {
    await openTool(page, "image-batch-convert", "Batch Converter");
    const a = await solidPng(page, 40, 30, [10, 120, 200]);
    const b = await solidPng(page, 50, 40, [200, 120, 10]);
    await uploadFiles(page, [
      { name: "one.png", mimeType: MIME, buffer: a },
      { name: "two.png", mimeType: MIME, buffer: b },
    ]);
    await expect(page.getByText("one.png")).toBeVisible();
    const out = await runAndDownload(page, "Convert all");
    expect(out).toMatch(/\.zip$/);
    expect(magic(out, [0x50, 0x4b])).toBe(true);
  });
});
