import { expect, type Page } from "@playwright/test";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { PDFDocument } from "pdf-lib";
import { waitForToolReady } from "./readiness";

export const F = (n: string) => path.join(__dirname, "fixtures", n);
export const batch50Out = path.join(os.tmpdir(), "toolqube-batch50-outputs");
fs.mkdirSync(batch50Out, { recursive: true });

export async function openTool(page: Page, slug: string, title?: string) {
  const response = await page.goto("/tools/" + slug);
  expect(response?.status()).toBe(200);
  await waitForToolReady(page, slug);
  await expect(page.locator("h1")).toBeVisible();
  if (title) await expect(page.locator("h1")).toContainText(title);
}

/** Solid-color PNG generated in the browser. */
export async function solidPng(page: Page, w = 120, h = 90, rgb: [number, number, number] = [200, 60, 40]): Promise<Buffer> {
  const dataUrl = await page.evaluate(({ w, h, rgb }) => {
    const c = document.createElement("canvas"); c.width = w; c.height = h;
    const ctx = c.getContext("2d")!;
    ctx.fillStyle = `rgb(${rgb[0]},${rgb[1]},${rgb[2]})`;
    ctx.fillRect(0, 0, w, h);
    // a contrasting corner block so effects are measurable
    ctx.fillStyle = "rgb(20,20,20)";
    ctx.fillRect(0, 0, Math.floor(w / 3), Math.floor(h / 3));
    return c.toDataURL("image/png");
  }, { w, h, rgb });
  return Buffer.from(dataUrl.slice(dataUrl.indexOf(",") + 1), "base64");
}

/** Two-tone PNG: left half red, right half blue. */
export async function splitPng(page: Page, w = 120, h = 90): Promise<Buffer> {
  const dataUrl = await page.evaluate(({ w, h }) => {
    const c = document.createElement("canvas"); c.width = w; c.height = h;
    const ctx = c.getContext("2d")!;
    ctx.fillStyle = "rgb(220,30,30)"; ctx.fillRect(0, 0, w / 2, h);
    ctx.fillStyle = "rgb(30,30,220)"; ctx.fillRect(w / 2, 0, w / 2, h);
    return c.toDataURL("image/png");
  }, { w, h });
  return Buffer.from(dataUrl.slice(dataUrl.indexOf(",") + 1), "base64");
}

export async function uploadFiles(page: Page, files: { name: string; mimeType: string; buffer: Buffer }[], index = 0) {
  await page.locator('input[type="file"]').nth(index).setInputFiles(files);
}

export async function uploadPng(page: Page, buf: Buffer, name = "qa.png") {
  await uploadFiles(page, [{ name, mimeType: "image/png", buffer: buf }]);
}

/** Click the primary action, wait for ResultCard Download, download it. */
export async function runAndDownload(page: Page, actionName: string | RegExp, timeout = 60000): Promise<string> {
  await page.getByRole("button", { name: actionName }).click();
  const dl = page.getByRole("button", { name: "Download", exact: true }).last();
  await expect(dl).toBeVisible({ timeout });
  const [event] = await Promise.all([page.waitForEvent("download", { timeout: 30000 }), dl.click()]);
  const out = path.join(batch50Out, `${Date.now()}-${event.suggestedFilename()}`);
  await event.saveAs(out);
  return out;
}

export async function pagesOf(pdfPath: string): Promise<number> {
  const doc = await PDFDocument.load(fs.readFileSync(pdfPath), { ignoreEncryption: true });
  return doc.getPageCount();
}

export async function isValidPdf(pdfPath: string): Promise<boolean> {
  try {
    await PDFDocument.load(fs.readFileSync(pdfPath));
    return true;
  } catch {
    return false;
  }
}

export function magic(path: string, bytes: number[]): boolean {
  const b = fs.readFileSync(path);
  return bytes.every((v, i) => b[i] === v);
}

/** Inspect pixels of a downloaded image inside the browser. */
export async function imgPixels(page: Page, file: string, mime: string, points: [number, number][]): Promise<number[][]> {
  const bytes = [...fs.readFileSync(file)];
  return page.evaluate(async ({ bytes, mime, points }) => {
    const bmp = await createImageBitmap(new Blob([new Uint8Array(bytes)], { type: mime }));
    const c = document.createElement("canvas"); c.width = bmp.width; c.height = bmp.height;
    const ctx = c.getContext("2d", { willReadFrequently: true })!;
    ctx.drawImage(bmp, 0, 0);
    const out = points.map(([x, y]) => Array.from(ctx.getImageData(x, y, 1, 1).data));
    bmp.close();
    return out;
  }, { bytes, mime, points });
}

export async function imgSize(page: Page, file: string, mime: string): Promise<[number, number]> {
  const bytes = [...fs.readFileSync(file)];
  return page.evaluate(async ({ bytes, mime }) => {
    const bmp = await createImageBitmap(new Blob([new Uint8Array(bytes)], { type: mime }));
    const s: [number, number] = [bmp.width, bmp.height];
    bmp.close();
    return s;
  }, { bytes, mime });
}
