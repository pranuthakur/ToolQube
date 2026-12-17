import { test, expect } from "@playwright/test";
import * as fs from "node:fs";
import * as path from "node:path";
import { assertNoMobileOverflow, openTool, raster } from "./batch11.helpers";

const dataUrlToBuffer = (dataUrl: string) => Buffer.from(dataUrl.slice(dataUrl.indexOf(",") + 1), "base64");

interface GifInfo { width: number; height: number; frames: number; delays: number[]; loop: boolean }

function parseGif(buf: Buffer): GifInfo {
  expect(buf.subarray(0, 6).toString("latin1")).toBe("GIF89a");
  const width = buf.readUInt16LE(6), height = buf.readUInt16LE(8);
  const packed = buf[10];
  let p = 13;
  if (packed & 0x80) p += 3 * (1 << ((packed & 7) + 1));
  const info: GifInfo = { width, height, frames: 0, delays: [], loop: false };
  const skipSubBlocks = () => { while (buf[p]) p += 1 + buf[p]; p++; };
  while (p < buf.length && buf[p] !== 0x3b) {
    const marker = buf[p++];
    if (marker === 0x21) {
      const label = buf[p++];
      if (label === 0xf9) {
        p++; // block size (4)
        info.delays.push(buf.readUInt16LE(p + 1));
        info.frames++;
        p += 4; // packed + delay(2) + transparent index
        p++; // terminator
      } else if (label === 0xff) {
        const size = buf[p++];
        const appId = buf.subarray(p, p + size).toString("latin1");
        p += size;
        let payload = "";
        while (buf[p]) { const n = buf[p++]; payload += buf.subarray(p, p + n).toString("latin1"); p += n; }
        p++;
        if (appId.startsWith("NETSCAPE")) info.loop = true;
      } else {
        skipSubBlocks();
      }
    } else if (marker === 0x2c) {
      p += 8; // left, top, width, height — packed byte read next
      const lct = buf[p++];
      if (lct & 0x80) p += 3 * (1 << ((lct & 7) + 1));
      p++; // LZW minimum code size
      skipSubBlocks();
    } else {
      throw new Error("Unexpected GIF block 0x" + marker.toString(16) + " at " + (p - 1));
    }
  }
  return info;
}

test("GIF Maker encodes a real multi-frame looping animation", async ({ page }) => {
  await openTool(page, "gif-maker");
  const red = dataUrlToBuffer(await raster(page, 2, 2, [[255, 0, 0, 255]]));
  const blue = dataUrlToBuffer(await raster(page, 2, 2, [[0, 0, 255, 255]]));
  await page.locator('input[type="file"]').first().setInputFiles([
    { name: "red.png", mimeType: "image/png", buffer: red },
    { name: "blue.png", mimeType: "image/png", buffer: blue },
  ]);
  await expect(page.getByText("1. red.png")).toBeVisible({ timeout: 15000 });
  await expect(page.getByText("2. blue.png")).toBeVisible();

  const firstFrame = page.locator('[data-tool-root="gif-maker"] ol li').first();
  await page.getByRole("button", { name: "Move frame 2 up" }).click();
  await expect(firstFrame).toContainText("blue.png");
  await page.getByRole("button", { name: "Move frame 1 down" }).click();
  await expect(firstFrame).toContainText("red.png");

  await page.getByLabel("Frame duration").fill("800");
  await page.getByLabel("Loop animation").uncheck();

  await page.getByRole("button", { name: "Build animated GIF" }).click();
  const dlBtn = page.getByRole("button", { name: "Download", exact: true }).last();
  await expect(dlBtn).toBeVisible({ timeout: 30000 });
  const [dl] = await Promise.all([page.waitForEvent("download", { timeout: 30000 }), dlBtn.click()]);
  expect(dl.suggestedFilename()).toMatch(/\.gif$/);
  const file = path.join(__dirname, "results", dl.suggestedFilename());
  await dl.saveAs(file);
  const info = parseGif(fs.readFileSync(file));
  expect(info.frames).toBe(2);
  expect(info.delays).toEqual([80, 80]);
  expect(info.loop).toBe(false);
  expect(info.width).toBe(2);
  expect(info.height).toBe(2);
  await assertNoMobileOverflow(page);
});
