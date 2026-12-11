import { test, expect, type Page } from "@playwright/test";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";

const tempDir = path.join(os.tmpdir(), "toolqube-image-effects");
fs.mkdirSync(tempDir, { recursive: true });

async function openTool(page: Page, slug: string) {
  await page.goto("/tools/" + slug);
  await expect(page.locator("h1")).toBeVisible();
  await page.waitForTimeout(500);
}

async function raster(page: Page, kind: "quadrants" | "transparent-red" | "shadow" | "duotone") {
  return page.evaluate((style) => {
    const canvas = document.createElement("canvas"); canvas.width = 200; canvas.height = 160;
    const ctx = canvas.getContext("2d")!, data = ctx.createImageData(canvas.width, canvas.height);
    for (let y = 0; y < canvas.height; y++) for (let x = 0; x < canvas.width; x++) {
      const offset = (y * canvas.width + x) * 4;
      let color: number[] = [200, 20, 10, 255];
      if (style === "quadrants") color = y < 80 ? (x < 100 ? [220, 0, 0, 255] : [0, 200, 0, 255]) : (x < 100 ? [0, 0, 220, 255] : [230, 220, 0, 255]);
      if (style === "transparent-red") color = x < 100 ? [0, 0, 0, 0] : [200, 20, 10, 255];
      if (style === "shadow") color = x >= 50 && x < 150 && y >= 40 && y < 120 ? [220, 30, 20, 255] : [0, 0, 0, 0];
      if (style === "duotone") color = [x < 100 ? 0 : 255, x < 100 ? 0 : 255, x < 100 ? 0 : 255, y < 8 ? 0 : 255];
      data.data.set(color, offset);
    }
    ctx.putImageData(data, 0, 0);
    return canvas.toDataURL("image/png");
  }, kind);
}

async function largeRaster(page: Page) {
  return page.evaluate(() => {
    const canvas = document.createElement("canvas"); canvas.width = 3000; canvas.height = 2000;
    const ctx = canvas.getContext("2d")!; ctx.fillStyle = "#d99a58"; ctx.fillRect(0, 0, canvas.width, canvas.height);
    return canvas.toDataURL("image/png");
  });
}

async function uploadData(page: Page, dataUrl: string, filename = "qa-input.png") {
  const base64 = dataUrl.slice(dataUrl.indexOf(",") + 1);
  await page.locator('input[type="file"]').setInputFiles({ name: filename, mimeType: "image/png", buffer: Buffer.from(base64, "base64") });
}

async function download(page: Page, action: string): Promise<string> {
  await page.getByRole("button", { name: action, exact: true }).click();
  await expect(page.getByRole("button", { name: "Download", exact: true })).toBeVisible();
  const [event] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: "Download", exact: true }).click(),
  ]);
  const output = path.join(tempDir, event.suggestedFilename());
  await event.saveAs(output);
  return output;
}

async function inspectImage(page: Page, filename: string, mime: string, pixels: [number, number][]) {
  const bytes = [...fs.readFileSync(filename)];
  return page.evaluate(async ({ bytes, mime, pixels }) => {
    const bitmap = await createImageBitmap(new Blob([new Uint8Array(bytes)], { type: mime }));
    const canvas = document.createElement("canvas"); canvas.width = bitmap.width; canvas.height = bitmap.height;
    const ctx = canvas.getContext("2d", { willReadFrequently: true })!; ctx.drawImage(bitmap, 0, 0);
    const values = pixels.map(([x, y]) => Array.from(ctx.getImageData(x, y, 1, 1).data));
    const dimensions = [bitmap.width, bitmap.height]; bitmap.close();
    return { values, dimensions };
  }, { bytes, mime, pixels });
}

async function countTransparentPixels(page: Page, filename: string) {
  const bytes = [...fs.readFileSync(filename)];
  return page.evaluate(async (data) => {
    const bitmap = await createImageBitmap(new Blob([new Uint8Array(data)], { type: "image/png" }));
    const canvas = document.createElement("canvas"); canvas.width = bitmap.width; canvas.height = bitmap.height;
    const ctx = canvas.getContext("2d", { willReadFrequently: true })!; ctx.drawImage(bitmap, 0, 0);
    const rgba = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
    let transparent = 0;
    for (let index = 3; index < rgba.length; index += 4) if (rgba[index] < 255) transparent++;
    bitmap.close();
    return transparent;
  }, bytes);
}

test("Perspective Transform performs a projective correction and exports valid pixels", async ({ page }) => {
  await openTool(page, "image-perspective-transform");
  await uploadData(page, await raster(page, "quadrants"));
  await page.getByRole("button", { name: "Subtle keystone" }).click();
  await page.getByLabel("Corner 1 X").fill("10");
  const output = await download(page, "Correct perspective");
  const inspected = await inspectImage(page, output, "image/png", [[5, 5], [175, 120], [5, 120]]);
  expect(inspected.dimensions).toEqual([181, 126]);
  expect(inspected.values[0].slice(0, 3)).toEqual([220, 0, 0]);
  expect(inspected.values[1].slice(0, 3)).toEqual([230, 220, 0]);
  expect(inspected.values[2].slice(0, 3)).toEqual([0, 0, 220]);
  expect(await countTransparentPixels(page, output)).toBe(0);
  const header = fs.readFileSync(output);
  expect(header.subarray(0, 8).toString("hex")).toBe("89504e470d0a1a0a");
  await page.getByLabel("Output format").selectOption("jpeg");
  const jpg = fs.readFileSync(await download(page, "Correct perspective"));
  expect(jpg[0]).toBe(0xff);
  expect(jpg[1]).toBe(0xd8);
});

test("Background Color Changer fills transparent pixels and preserves opaque foreground", async ({ page }) => {
  await openTool(page, "image-background-color");
  await uploadData(page, await raster(page, "transparent-red"));
  await expect(page.getByText(/does not automatically remove backgrounds/i)).toBeVisible();
  await page.getByLabel("Background color").fill("#123456");
  const output = await download(page, "Export background image");
  const inspected = await inspectImage(page, output, "image/png", [[20, 80], [150, 80]]);
  expect(inspected.dimensions).toEqual([200, 160]);
  expect(inspected.values[0]).toEqual([18, 52, 86, 255]);
  expect(inspected.values[1]).toEqual([200, 20, 10, 255]);
});

test("Shadow Generator adds an unclipped shadow and exports expanded canvas", async ({ page }) => {
  await openTool(page, "image-shadow-generator");
  await uploadData(page, await raster(page, "shadow"));
  await page.getByLabel("Shadow color").fill("#000000");
  await page.getByLabel("Opacity").fill("100");
  await page.getByLabel("Blur").fill("0");
  await page.getByLabel("Spread").fill("0");
  await page.getByLabel("Horizontal offset").fill("10");
  await page.getByLabel("Vertical offset").fill("12");
  const output = await download(page, "Export shadow image");
  const inspected = await inspectImage(page, output, "image/png", [[175, 145], [178, 149]]);
  expect(inspected.dimensions).toEqual([240, 200]);
  expect(inspected.values[0][3]).toBeGreaterThan(0);
  expect(inspected.values[0].slice(0, 3)).toEqual([0, 0, 0]);
  expect(inspected.values[1][3]).toBeGreaterThan(0);
  await page.getByLabel("Output format").selectOption("jpeg");
  const jpgFile = await download(page, "Export shadow image");
  const jpg = fs.readFileSync(jpgFile);
  expect(jpg[0]).toBe(0xff);
  expect(jpg[1]).toBe(0xd8);
  const flattened = await inspectImage(page, jpgFile, "image/jpeg", [[0, 0]]);
  expect(flattened.values[0].slice(0, 3)).toEqual([255, 255, 255]);
});

test("Duotone maps dark and light pixels while retaining transparent pixels", async ({ page }) => {
  await openTool(page, "image-duotone");
  await uploadData(page, await raster(page, "duotone"));
  await page.getByLabel("Shadow tone color").fill("#0000ff");
  await page.getByLabel("Highlight tone color").fill("#ffff00");
  const output = await download(page, "Export duotone");
  const inspected = await inspectImage(page, output, "image/png", [[20, 30], [180, 30], [20, 2]]);
  expect(inspected.dimensions).toEqual([200, 160]);
  expect(inspected.values[0]).toEqual([0, 0, 255, 255]);
  expect(inspected.values[1]).toEqual([255, 255, 0, 255]);
  expect(inspected.values[2][3]).toBe(0);
  await page.getByRole("button", { name: "Reset to original image" }).click();
  await expect(page.getByLabel("Duotone intensity")).toHaveValue("0");
  const originalFile = await download(page, "Export duotone");
  const originalPixels = await inspectImage(page, originalFile, "image/png", [[20, 30], [180, 30], [20, 2]]);
  expect(originalPixels.values[0]).toEqual([0, 0, 0, 255]);
  expect(originalPixels.values[1]).toEqual([255, 255, 255, 255]);
  expect(originalPixels.values[2][3]).toBe(0);
  await page.getByLabel("Output format").selectOption("jpeg");
  const jpgFile = await download(page, "Export duotone");
  const jpg = fs.readFileSync(jpgFile);
  expect(jpg[0]).toBe(0xff);
  expect(jpg[1]).toBe(0xd8);
  const flattened = await inspectImage(page, jpgFile, "image/jpeg", [[20, 2]]);
  expect(flattened.values[0][3]).toBe(255);
  expect(flattened.values[0].slice(0, 3).every((value) => value > 245)).toBe(true);
});

test("Background Color Changer accepts WebP and exports a valid WebP", async ({ page }) => {
  await openTool(page, "image-background-color");
  await page.locator('input[type="file"]').setInputFiles(path.join(__dirname, "fixtures", "photo.webp"));
  await page.getByLabel("Output format").selectOption("webp");
  const file = await download(page, "Export background image");
  const output = fs.readFileSync(file);
  expect(output.subarray(0, 4).toString("ascii")).toBe("RIFF");
  expect(output.subarray(8, 12).toString("ascii")).toBe("WEBP");
  const inspected = await inspectImage(page, file, "image/webp", [[30, 30]]);
  expect(inspected.dimensions).toEqual([300, 200]);
});

test("Image effects handle a multi-megapixel image and keep previews after an empty replacement", async ({ page }) => {
  await openTool(page, "image-background-color");
  await uploadData(page, await largeRaster(page), "large-qa.png");
  const source = page.getByAltText("Original image with transparency");
  await expect(source).toBeVisible();
  expect(await source.evaluate((image: HTMLImageElement) => [image.naturalWidth, image.naturalHeight])).toEqual([3000, 2000]);
  const output = fs.readFileSync(await download(page, "Export background image"));
  expect(output.subarray(0, 8).toString("hex")).toBe("89504e470d0a1a0a");
  expect(output.readUInt32BE(16)).toBe(3000);
  expect(output.readUInt32BE(20)).toBe(2000);

  await page.locator('input[type="file"]').setInputFiles({ name: "empty.png", mimeType: "image/png", buffer: Buffer.alloc(0) });
  await expect(page.getByText(/could not be decoded/i)).toBeVisible();
  expect(await source.evaluate((image: HTMLImageElement) => [image.naturalWidth, image.naturalHeight])).toEqual([3000, 2000]);
});

test("Image effect routes reject unsupported inputs and fit a mobile viewport", async ({ page }) => {
  await openTool(page, "image-background-color");
  await page.locator('input[type="file"]').setInputFiles({ name: "wrong.txt", mimeType: "text/plain", buffer: Buffer.from("not an image") });
  await expect(page.getByText(/Choose an image with transparency/i)).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  for (const slug of ["image-perspective-transform", "image-background-color", "image-shadow-generator", "image-duotone"]) {
    await page.goto("/tools/" + slug);
    await expect(page.locator("h1")).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(391);
  }
});
