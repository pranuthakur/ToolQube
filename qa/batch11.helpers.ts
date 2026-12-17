import { expect, type Page } from "@playwright/test";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { gotoTool } from "./readiness";

export const batchOut = path.join(os.tmpdir(), "toolqube-batch11-outputs");
fs.mkdirSync(batchOut, { recursive: true });

export async function openTool(page: Page, slug: string) {
  const response = await gotoTool(page, slug);
  expect(response?.status()).toBe(200);
  await expect(page.locator("h1")).toBeVisible();
}

export async function raster(page: Page, width: number, height: number, pixels: number[][]) {
  return page.evaluate(({ width, height, pixels }) => {
    const canvas = document.createElement("canvas"); canvas.width = width; canvas.height = height;
    const context = canvas.getContext("2d")!, data = context.createImageData(width, height);
    for (let y=0;y<height;y++) for(let x=0;x<width;x++) data.data.set(pixels[(y*width+x)%pixels.length],(y*width+x)*4);
    context.putImageData(data,0,0); return canvas.toDataURL("image/png");
  }, { width, height, pixels });
}

export async function uploadImage(page: Page, dataUrl: string, name = "sample.png", index = 0) {
  const buffer = Buffer.from(dataUrl.slice(dataUrl.indexOf(",") + 1), "base64");
  await page.locator('input[type="file"]').nth(index).setInputFiles({ name, mimeType: name.endsWith(".webp") ? "image/webp" : name.endsWith(".jpg") ? "image/jpeg" : "image/png", buffer });
}

export async function saveResult(page: Page, action: string) {
  await page.getByRole("button", { name: action, exact: true }).click();
  const button = page.getByRole("button", { name: "Download", exact: true }).last();
  await expect(button).toBeVisible({ timeout: 30000 });
  const [download] = await Promise.all([page.waitForEvent("download", { timeout: 30000 }), button.click()]);
  const filename = path.join(batchOut, Date.now() + "-" + download.suggestedFilename());
  await download.saveAs(filename);
  return filename;
}

export async function inspectImage(page: Page, file: string, mime: string, points: [number,number][]) {
  const bytes = Array.from(fs.readFileSync(file));
  return page.evaluate(async ({ bytes, mime, points }) => {
    const bitmap = await createImageBitmap(new Blob([new Uint8Array(bytes)], { type: mime }));
    const canvas = document.createElement("canvas"); canvas.width=bitmap.width;canvas.height=bitmap.height;
    const context=canvas.getContext("2d",{willReadFrequently:true})!;context.drawImage(bitmap,0,0);
    const colors=points.map(([x,y])=>Array.from(context.getImageData(x,y,1,1).data));
    const dimensions=[bitmap.width,bitmap.height];bitmap.close();return {colors,dimensions};
  }, { bytes, mime, points });
}

export async function assertNoMobileOverflow(page: Page) {
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(391);
}

export function crc32(bytes: Buffer) {
  let crc = 0xffffffff;
  for (const byte of bytes) { crc ^= byte; for(let i=0;i<8;i++) crc=(crc&1)?(crc>>>1)^0xedb88320:crc>>>1; }
  return (crc ^ 0xffffffff) >>> 0;
}
