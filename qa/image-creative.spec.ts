import { test, expect, type Page } from "@playwright/test";
import * as fs from "node:fs";
import * as path from "node:path";
import { gotoTool } from "./readiness";

const fixture = (name: string) => path.join(__dirname, "fixtures", name);
const outputDir = path.join(__dirname, "results");
fs.mkdirSync(outputDir, { recursive: true });

async function download(page: Page, button: string, readyName?: RegExp) {
  await page.getByRole("button", { name: button, exact: true }).click();
  if (readyName) await expect(page.getByText(readyName)).toBeVisible();
  const resultDownload = page.getByRole("button", { name: "Download", exact: true });
  await expect(resultDownload).toBeVisible();
  const [event] = await Promise.all([
    page.waitForEvent("download"),
    resultDownload.click(),
  ]);
  const file = path.join(outputDir, event.suggestedFilename());
  await event.saveAs(file);
  return file;
}

async function pixel(page: Page, file: string, type: string, x: number, y: number) {
  const bytes = [...fs.readFileSync(file)];
  return page.evaluate(async ({ bytes, type, x, y }) => {
    const bitmap = await createImageBitmap(new Blob([new Uint8Array(bytes)], { type }));
    const canvas = document.createElement("canvas"); canvas.width = bitmap.width; canvas.height = bitmap.height;
    const ctx = canvas.getContext("2d")!; ctx.drawImage(bitmap, 0, 0);
    const data = [...ctx.getImageData(x, y, 1, 1).data];
    const dims = [bitmap.width, bitmap.height]; bitmap.close();
    return { data, dims };
  }, { bytes, type, x, y });
}

async function changedPixels(page: Page, originalFile: string, outputFile: string, outputType: string) {
  const before = [...fs.readFileSync(originalFile)], after = [...fs.readFileSync(outputFile)];
  return page.evaluate(async ({ before, after, outputType }) => {
    const decode = async (data: number[], type: string) => createImageBitmap(new Blob([new Uint8Array(data)], { type }));
    const [a, b] = await Promise.all([decode(before, "image/png"), decode(after, outputType)]);
    if (a.width !== b.width || a.height !== b.height) return -1;
    const c = document.createElement("canvas"); c.width = a.width; c.height = a.height;
    const ctx = c.getContext("2d", { willReadFrequently: true })!;
    ctx.drawImage(a, 0, 0); const left = ctx.getImageData(0, 0, c.width, c.height).data;
    ctx.clearRect(0, 0, c.width, c.height); ctx.drawImage(b, 0, 0); const right = ctx.getImageData(0, 0, c.width, c.height).data;
    let count = 0; for (let i = 0; i < left.length; i += 4) if (left[i] !== right[i] || left[i + 1] !== right[i + 1] || left[i + 2] !== right[i + 2] || left[i + 3] !== right[i + 3]) count++;
    a.close(); b.close(); return count;
  }, { before, after, outputType });
}

test("Image Annotator draws, undoes/redoes, and exports a changed PNG", async ({ page }) => {
  await gotoTool(page, "image-annotator");
  await page.locator('input[type="file"]').setInputFiles(fixture("photo.png"));
  const canvas = page.locator('canvas[aria-label="Image annotation canvas"]');
  await expect(canvas).toBeVisible();
  await page.getByLabel("Annotation tool").selectOption("arrow");
  const box = await canvas.boundingBox(); expect(box).not.toBeNull();
  await page.mouse.move(box!.x + box!.width * 0.2, box!.y + box!.height * 0.25);
  await page.mouse.down();
  await page.mouse.move(box!.x + box!.width * 0.8, box!.y + box!.height * 0.75, { steps: 5 });
  await page.mouse.up();
  await expect(page.getByRole("button", { name: "Undo" })).toBeEnabled();
  await page.getByRole("button", { name: "Undo" }).click();
  await page.getByRole("button", { name: "Redo" }).click();
  await page.getByLabel("Annotation tool").selectOption("select");
  await page.mouse.move(box!.x + box!.width * 0.5, box!.y + box!.height * 0.5);
  await page.mouse.down(); await page.mouse.move(box!.x + box!.width * 0.53, box!.y + box!.height * 0.53, { steps: 2 }); await page.mouse.up();
  await expect(page.getByRole("button", { name: "Remove selected" })).toBeEnabled();
  const file = await download(page, "Export annotated image");
  const bytes = fs.readFileSync(file);
  expect(bytes.subarray(0, 8).toString("hex")).toBe("89504e470d0a1a0a");
  expect(bytes.readUInt32BE(16)).toBe(200); expect(bytes.readUInt32BE(20)).toBe(200);
  expect(await changedPixels(page, fixture("photo.png"), file, "image/png")).toBeGreaterThan(10);
});

test("Image Border & Frame exports the configured border dimensions and color", async ({ page }) => {
  await gotoTool(page, "image-border-frame");
  await page.locator('input[type="file"]').setInputFiles(fixture("photo.png"));
  await page.getByLabel("Top border").fill("10");
  await page.getByLabel("Left border").fill("12");
  await expect(page.getByRole("button", { name: "Polaroid" })).toBeVisible();
  const file = await download(page, "Export framed image");
  const bytes = fs.readFileSync(file);
  expect(bytes.subarray(0, 8).toString("hex")).toBe("89504e470d0a1a0a");
  expect(bytes.readUInt32BE(16)).toBe(236); expect(bytes.readUInt32BE(20)).toBe(234);
  const edge = await pixel(page, file, "image/png", 1, 1);
  expect(edge.data.slice(0, 3)).toEqual([184, 84, 50]);
});

test("Image Meme Generator exports a captioned JPG with the source dimensions", async ({ page }) => {
  await gotoTool(page, "image-meme-generator");
  await page.locator('input[type="file"]').setInputFiles(fixture("photo.png"));
  await page.getByLabel("Caption 1 text").fill("TOOLQUBE QA");
  await page.getByLabel("Caption 1 size").fill("36");
  await page.getByLabel("Caption 1 alignment").selectOption("left");
  await page.getByLabel("Meme export format").selectOption("jpeg");
  const file = await download(page, "Export meme");
  const bytes = fs.readFileSync(file);
  expect(bytes[0]).toBe(0xff); expect(bytes[1]).toBe(0xd8);
  expect(await changedPixels(page, fixture("photo.png"), file, "image/jpeg")).toBeGreaterThan(10);
});

test("Image Redaction permanently flattens solid and pixelated regions", async ({ page }) => {
  await gotoTool(page, "image-redaction");
  await page.locator('input[type="file"]').setInputFiles(fixture("photo.png"));
  const canvas = page.locator('canvas[aria-label="Select image regions to redact"]');
  await expect(canvas).toBeVisible();
  await expect(canvas).toHaveJSProperty("width", 200);
  await expect(canvas).toHaveJSProperty("height", 200);
  await page.getByLabel("Redaction color").fill("#123456");
  await canvas.evaluate((element) => element.scrollIntoView({ block: "center", behavior: "instant" }));
  const box = await canvas.boundingBox(); expect(box).not.toBeNull();
  await page.mouse.move(box!.x + box!.width * 0.2, box!.y + box!.height * 0.2);
  await page.mouse.down(); await page.mouse.move(box!.x + box!.width * 0.75, box!.y + box!.height * 0.75, { steps: 4 }); await page.mouse.up();
  await expect(page.getByText("1 selected region(s)")).toBeVisible();
  const solidFile = await download(page, "Apply redactions and export");
  const solid = await pixel(page, solidFile, "image/png", 100, 100);
  expect(solid.data).toEqual([18, 52, 86, 255]);
  const source = await pixel(page, fixture("photo.png"), "image/png", 100, 100);
  expect(solid.data).not.toEqual(source.data);

  await page.getByLabel("Redaction mode").selectOption("pixelate");
  await page.getByLabel("Redaction output format").selectOption("webp");
  const pixelatedFile = await download(page, "Apply redactions and export", /_redacted\.webp$/);
  const pixelatedCenter = await pixel(page, pixelatedFile, "image/webp", 100, 100);
  expect(pixelatedCenter.dims).toEqual([200, 200]);
  expect(pixelatedCenter.data).not.toEqual(source.data);
});

test("new image tools fit a narrow mobile viewport without horizontal overflow", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  for (const slug of ["image-annotator", "image-border-frame", "image-meme-generator", "image-redaction"]) {
    await page.goto(`/tools/${slug}`);
    await expect(page.locator("h1")).toBeVisible();
    const width = await page.evaluate(() => document.documentElement.scrollWidth);
    expect(width, `${slug} overflows the mobile viewport`).toBeLessThanOrEqual(391);
  }
});

