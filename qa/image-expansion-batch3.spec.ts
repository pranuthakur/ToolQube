import { test, expect, type Page } from "@playwright/test";
import * as fs from "node:fs/promises";
import * as path from "node:path";
import JSZip from "jszip";

const OUT = path.join(__dirname, "results", "batch3");
const imagePath = path.join(OUT, "gradient.png");
const selectivePath = path.join(OUT, "selective.png");
const trimPath = path.join(OUT, "trim-source.png");
const maskPath = path.join(OUT, "mask.png");

test.beforeAll(async ({ browser }) => {
  await fs.mkdir(OUT, { recursive: true });
  const page = await browser.newPage();
  const gradient = await page.evaluate(() => {
    const c = document.createElement("canvas"); c.width = 64; c.height = 32;
    const ctx = c.getContext("2d")!, d = ctx.createImageData(64, 32);
    for (let y = 0; y < 32; y++) for (let x = 0; x < 64; x++) d.data.set([x * 4, y * 8, (x * 13 + y * 7) % 256, 255], (y * 64 + x) * 4);
    ctx.putImageData(d, 0, 0); return c.toDataURL("image/png").split(",")[1];
  });
  await fs.writeFile(imagePath, Buffer.from(gradient, "base64"));
  const selective = await page.evaluate(() => {
    const c = document.createElement("canvas"); c.width = 64; c.height = 32; const x = c.getContext("2d")!;
    x.fillStyle = "#e02020"; x.fillRect(0, 0, 32, 32); x.fillStyle = "#2040e0"; x.fillRect(32, 0, 32, 32);
    return c.toDataURL("image/png").split(",")[1];
  });
  await fs.writeFile(selectivePath, Buffer.from(selective, "base64"));
  const trim = await page.evaluate(() => {
    const c = document.createElement("canvas"); c.width = 20; c.height = 18;
    const x = c.getContext("2d")!; x.fillStyle = "rgba(255,0,0,0.01)"; x.fillRect(0, 0, 20, 18);
    x.clearRect(0, 0, 20, 18); x.fillStyle = "#cc4422"; x.fillRect(4, 3, 12, 11);
    return c.toDataURL("image/png").split(",")[1];
  });
  await fs.writeFile(trimPath, Buffer.from(trim, "base64"));
  const mask = await page.evaluate(() => {
    const c = document.createElement("canvas"); c.width = 64; c.height = 32;
    const x = c.getContext("2d")!; x.fillStyle = "black"; x.fillRect(0, 0, 32, 32); x.fillStyle = "white"; x.fillRect(32, 0, 32, 32);
    return c.toDataURL("image/png").split(",")[1];
  });
  await fs.writeFile(maskPath, Buffer.from(mask, "base64")); await page.close();
});

async function ready(page: Page, slug: string) {
  await page.goto(`/tools/${slug}`); await expect(page.locator("h1")).toBeVisible();
  await expect(page.getByRole("button", { name: "Upload files" }).first()).toBeVisible({ timeout: 30000 });
  await page.waitForFunction(() => {
    const inputs = Array.from(document.querySelectorAll<HTMLInputElement>('input[type="file"]'));
    return inputs.length > 0 && inputs.every((input) => Object.keys(input).some((key) => key.startsWith("__reactProps$")));
  }, undefined, { timeout: 30000 }); // Ensure React attached the dropzone change handler before setInputFiles.
}
async function downloadCurrent(page: Page, action: string) {
  await expect(page.getByRole("button", { name: action })).toBeEnabled({ timeout: 30000 });
  await page.getByRole("button", { name: action }).click();
  return saveResult(page);
}
async function saveResult(page: Page) {
  const btn = page.getByRole("button", { name: "Download", exact: true }).last();
  await expect(btn).toBeVisible({ timeout: 30000 });
  const [event] = await Promise.all([page.waitForEvent("download"), btn.click()]);
  const out = path.join(OUT, event.suggestedFilename()); await event.saveAs(out); expect((await fs.stat(out)).size).toBeGreaterThan(40); return out;
}
async function download(page: Page, file: string, action: string) {
  await page.locator('input[type="file"]').first().setInputFiles(file);
  return downloadCurrent(page, action);
}
async function rasterInfo(page: Page, file: string) {
  const encoded = (await fs.readFile(file)).toString("base64");
  return page.evaluate(async (b64) => {
    const s = atob(b64), bytes = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) bytes[i] = s.charCodeAt(i);
    const bmp = await createImageBitmap(new Blob([bytes])); const c = document.createElement("canvas"); c.width = bmp.width; c.height = bmp.height;
    const ctx = c.getContext("2d", { willReadFrequently: true })!; ctx.drawImage(bmp, 0, 0); bmp.close();
    const pixel = (x: number, y: number) => Array.from(ctx.getImageData(x, y, 1, 1).data);
    const all = ctx.getImageData(0, 0, c.width, c.height).data, palette = new Set<string>();
    for (let i = 0; i < all.length; i += 4) palette.add(`${all[i]},${all[i + 1]},${all[i + 2]},${all[i + 3]}`);
    return { width: c.width, height: c.height, left: pixel(8, 16), right: pixel(48, 16), edge: pixel(31, 16), palette: palette.size };
  }, encoded);
}

test("selective color and adaptive palette quantization transform pixels as configured", async ({ page }) => {
  await ready(page, "image-selective-color");
  const selective = await download(page, selectivePath, "Apply selective color");
  const colors = await rasterInfo(page, selective);
  expect(colors.left[0]).toBeGreaterThan(colors.left[1]);
  expect(Math.abs(colors.right[0] - colors.right[1])).toBeLessThan(4);

  await ready(page, "image-palette-quantizer");
  await page.locator('input[type="file"]').setInputFiles(imagePath);
  await expect(page.getByRole("button", { name: "Quantize palette" })).toBeEnabled({ timeout: 30000 });
  await page.getByRole("slider", { name: "Palette colors" }).fill("8");
  const quantized = await downloadCurrent(page, "Quantize palette");
  const palette = await rasterInfo(page, quantized);
  expect(palette.width).toBe(64); expect(palette.height).toBe(32); expect(palette.palette).toBeLessThanOrEqual(8);
});

test("alpha mask, nine-slice and mipmap outputs have correct dimensions and valid ZIP entries", async ({ page }) => {
  await ready(page, "image-alpha-mask-applicator");
  await page.locator('input[type="file"]').nth(0).setInputFiles(imagePath);
  await expect(page.getByText(/Base:/)).toBeVisible();
  await page.locator('input[type="file"]').nth(0).setInputFiles(maskPath);
  await expect(page.getByRole("button", { name: "Apply alpha mask" })).toBeEnabled();
  await page.getByRole("button", { name: "Apply alpha mask" }).click();
  const maskOut = await saveResult(page);
  const masked = await rasterInfo(page, maskOut); expect(masked.left[3]).toBe(0); expect(masked.right[3]).toBe(255);

  await ready(page, "image-nine-slice-generator");
  const sliceZip = await download(page, imagePath, "Generate nine slices");
  const slices = await JSZip.loadAsync(await fs.readFile(sliceZip));
  expect(Object.keys(slices.files).filter((name) => name.endsWith(".png"))).toHaveLength(9);
  const top = await slices.file("top.png")!.async("nodebuffer");
  expect(top.readUInt32BE(16)).toBe(52); expect(top.readUInt32BE(20)).toBe(6);

  await ready(page, "image-mipmap-generator");
  const mipZip = await download(page, imagePath, "Generate mipmaps");
  const mips = await JSZip.loadAsync(await fs.readFile(mipZip));
  const levels = Object.keys(mips.files).filter((name) => name.endsWith(".png")); expect(levels).toHaveLength(7);
  const final = await mips.file(levels[levels.length - 1])!.async("nodebuffer"); expect(final.readUInt32BE(16)).toBe(1); expect(final.readUInt32BE(20)).toBe(1);
});

test("focus peaking and color-vision simulation export valid changed images", async ({ page }) => {
  await ready(page, "image-focus-peaking");
  await page.locator('input[type="file"]').setInputFiles(imagePath);
  await expect(page.getByRole("button", { name: "Create focus peaking preview" })).toBeEnabled({ timeout: 30000 });
  await page.getByRole("slider", { name: "Edge threshold" }).fill("20");
  const focus = await downloadCurrent(page, "Create focus peaking preview");
  const highlighted = await rasterInfo(page, focus); expect(highlighted.width).toBe(64); expect(highlighted.height).toBe(32); expect(highlighted.edge[0]).toBeGreaterThan(highlighted.edge[1]);
  await ready(page, "image-color-blindness-simulator");
  const simulated = await download(page, imagePath, "Simulate color vision");
  const color = await rasterInfo(page, simulated); expect(color.width).toBe(64); expect(color.left.slice(0, 3)).not.toEqual([32, 128, 216]);
});

test("SVG conversion removes script and external references before producing PNG", async ({ page }) => {
  await ready(page, "svg-to-png");
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="40" height="20" viewBox="0 0 40 20" onclick="window.svgPwn=1"><script>window.svgPwn=1</script><image href="https://example.invalid/unsafe.png" width="40" height="20"/><rect x="0" y="0" width="40" height="20" fill="#26a269"/></svg>`;
  await page.locator('input[type="file"]').setInputFiles({ name: "safe.svg", mimeType: "image/svg+xml", buffer: Buffer.from(svg) });
  await expect(page.getByRole("button", { name: "Convert to PNG" })).toBeEnabled();
  expect(await page.evaluate(() => (window as Window & { svgPwn?: number }).svgPwn)).toBeUndefined();
  await page.getByRole("button", { name: "Convert to PNG" }).click();
  const out = await saveResult(page);
  const info = await rasterInfo(page, out); expect(info.width).toBe(40); expect(info.height).toBe(20);
});

test("transparent margin trimming and motion blur produce valid output pixels", async ({ page }) => {
  await ready(page, "image-trim-transparent");
  const trimmed = await download(page, trimPath, "Trim transparent margins");
  const trimInfo = await rasterInfo(page, trimmed); expect(trimInfo.width).toBe(12); expect(trimInfo.height).toBe(11);
  await ready(page, "image-motion-blur");
  const motion = await download(page, imagePath, "Apply motion blur");
  const blurInfo = await rasterInfo(page, motion); expect(blurInfo.width).toBe(64); expect(blurInfo.height).toBe(32);
  expect(blurInfo.edge[0]).toBeGreaterThan(0); expect(blurInfo.edge[2]).toBeGreaterThan(0);
});
