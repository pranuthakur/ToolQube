import { readFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";
import JSZip from "jszip";
import { gotoTool, waitForAppReady } from "./readiness";

const videoFixture = "qa/mission400-colors.webm";

function wave(name: string, seconds = 1) {
  const sampleRate = 8000;
  const byteLength = sampleRate * seconds * 2;
  const buffer = Buffer.alloc(44 + byteLength);
  buffer.write("RIFF");
  buffer.writeUInt32LE(buffer.length - 8, 4);
  buffer.write("WAVEfmt ", 8);
  buffer.writeUInt32LE(16, 16);
  buffer.writeUInt16LE(1, 20);
  buffer.writeUInt16LE(1, 22);
  buffer.writeUInt32LE(sampleRate, 24);
  buffer.writeUInt32LE(sampleRate * 2, 28);
  buffer.writeUInt16LE(2, 32);
  buffer.writeUInt16LE(16, 34);
  buffer.write("data", 36);
  buffer.writeUInt32LE(byteLength, 40);
  for (let offset = 44; offset < buffer.length; offset += 2) {
    buffer.writeInt16LE(offset % 32 < 16 ? 8192 : -8192, offset);
  }
  return { name, mimeType: "audio/wav", buffer };
}

async function trackMediaUrls(page: Page) {
  await page.addInitScript(() => {
    const urls = new Set<string>();
    const create = URL.createObjectURL.bind(URL), revoke = URL.revokeObjectURL.bind(URL);
    URL.createObjectURL = (blob) => {
      const url = create(blob);
      urls.add(url);
      return url;
    };
    URL.revokeObjectURL = (url) => {
      urls.delete(url);
      revoke(url);
    };
    Reflect.set(window, "mediaGateUrls", urls);
  });
}

function expectMediaUrls(page: Page, count: number) {
  return expect.poll(() => page.evaluate(() => (Reflect.get(window, "mediaGateUrls") as Set<string>).size), { timeout: 12_000 }).toBe(count);
}

function watchNetwork(page: Page, baseURL: string) {
  const unexpected: string[] = [];
  const origin = new URL(baseURL).origin;
  page.context().on("request", (request) => {
    const url = new URL(request.url());
    if (url.protocol === "blob:" || url.protocol === "data:") return;
    if (url.origin !== origin || !["GET", "HEAD"].includes(request.method()) ||
        request.postDataBuffer()?.length || url.href.includes("private-media-gate")) {
      unexpected.push(request.method() + " " + url.href);
    }
  });
  page.on("websocket", (socket) => unexpected.push("WebSocket " + socket.url()));
  return unexpected;
}

test("audio cancellation bounds concurrent native decoding and releases inline and modal playback", async ({ page, baseURL }) => {
  const network = watchNetwork(page, baseURL!);
  await trackMediaUrls(page);
  await page.addInitScript(() => {
    const originalDecode = OfflineAudioContext.prototype.decodeAudioData;
    const started: number[] = [];
    const finished: number[] = [];
    let resume = () => {};
    const first = new Promise<void>((resolve) => { resume = resolve; });
    Reflect.set(window, "mediaGateAudio", { started, finished, resume });
    OfflineAudioContext.prototype.decodeAudioData = async function(bytes) {
      const id = started.length;
      started.push(bytes.byteLength);
      if (id === 0) await first;
      try { return await originalDecode.call(this, bytes); }
      finally { finished.push(id); }
    };
  });
  await gotoTool(page, "audio-trimmer");
  const tool = page.locator('[data-tool-root="audio-trimmer"]');
  const file = tool.locator('input[type="file"]');
  const audioState = () => page.evaluate(() => {
    const { started, finished } = Reflect.get(window, "mediaGateAudio") as { started: number[]; finished: number[] };
    return { started, finished };
  });
  await file.setInputFiles(wave("private-media-gate-first.wav"));
  await expect.poll(audioState).toEqual({ started: [16_044], finished: [] });
  await tool.getByRole("button", { name: "Cancel", exact: true }).click();
  await expect(tool.getByText("private-media-gate-first.wav", { exact: true })).toHaveCount(0);
  await expectMediaUrls(page, 0);

  const replacement = wave("private-media-gate-replacement.wav", 2);
  await file.setInputFiles(replacement);
  await expect(tool.getByRole("status")).toHaveText("Decoding audio…");
  // Both files were accepted, but the metadata URL has already been cleaned up.
  // The replacement is waiting for the cancelled native decode to settle.
  await expectMediaUrls(page, 0);
  expect(await audioState()).toEqual({ started: [16_044], finished: [] });
  await page.evaluate(() => Reflect.get(window, "mediaGateAudio").resume());
  await expect(tool.getByText(/2.000 s.*8,000 Hz.*Mono/)).toBeVisible();
  expect(await audioState()).toEqual({ started: [16_044, 32_044], finished: [0, 1] });
  await tool.getByRole("button", { name: "Generate WAV" }).click();
  const inline = tool.getByLabel("Processed audio", { exact: true });
  await expect.poll(() => inline.evaluate((element: HTMLAudioElement) => element.duration)).toBe(2);
  const inlineHandle = await inline.elementHandle();
  await expectMediaUrls(page, 1);
  await tool.getByRole("button", { name: "Preview Result", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Result preview" });
  const modal = dialog.getByLabel("Audio result", { exact: true });
  await expect.poll(() => modal.evaluate((element: HTMLAudioElement) => element.duration)).toBe(2);
  const modalHandle = await modal.elementHandle();
  await expectMediaUrls(page, 2);
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    dialog.getByRole("button", { name: "Download", exact: true }).click(),
  ]);
  expect(download.suggestedFilename()).toBe("audio-trim.wav");
  const bytes = await readFile((await download.path())!);
  expect(bytes.subarray(0, 4).toString()).toBe("RIFF");
  expect(bytes.subarray(8, 12).toString()).toBe("WAVE");
  expect(bytes.readUInt16LE(22)).toBe(1);
  expect(bytes.readUInt32LE(24)).toBe(8000);
  expect(bytes.readUInt32LE(40)).toBe(32_000);
  expect(bytes.readInt16LE(44)).toBe(8192);
  await dialog.getByRole("button", { name: "Close Preview", exact: true }).click();
  await expect(dialog).toHaveCount(0);
  expect(await modalHandle!.evaluate((element: HTMLAudioElement) => [element.hasAttribute("src"), element.paused])).toEqual([false, true]);
  await tool.getByRole("button", { name: "Reset", exact: true }).click();
  await expect(inline).toHaveCount(0);
  expect(await inlineHandle!.evaluate((element: HTMLAudioElement) => [element.hasAttribute("src"), element.paused])).toEqual([false, true]);
  await expectMediaUrls(page, 0);
  expect(network).toEqual([]);
});

test("cancelling video frame extraction interrupts a pending seek and revokes both media URLs", async ({ page, baseURL }) => {
  const network = watchNetwork(page, baseURL!);
  await trackMediaUrls(page);
  await page.addInitScript(() => {
    const descriptor = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, "currentTime")!;
    const gate: { element?: HTMLMediaElement; time?: number } = {};
    Reflect.set(window, "mediaGateSeek", gate);
    Object.defineProperty(HTMLMediaElement.prototype, "currentTime", {
      ...descriptor,
      set(this: HTMLMediaElement, time: number) {
        gate.element = this;
        gate.time = time;
      },
    });
  });
  await gotoTool(page, "video-thumbnail-extractor");
  const tool = page.locator('[data-tool-root="video-thumbnail-extractor"]');
  await tool.locator('input[type="file"]').setInputFiles({
    name: "private-media-gate-video.webm", mimeType: "video/webm", buffer: await readFile(videoFixture),
  });
  const player = tool.getByLabel("Source video", { exact: true });
  await expect.poll(() => player.evaluate((element: HTMLVideoElement) => element.duration)).toBe(2);
  const inlineHandle = await player.elementHandle();
  await expectMediaUrls(page, 1);
  await tool.getByLabel("Timestamp (seconds)").fill("1.5");
  await tool.getByRole("button", { name: "Extract thumbnail", exact: true }).click();
  await expect.poll(() => page.evaluate(() => Reflect.get(window, "mediaGateSeek").time)).toBe(1.5);
  await expectMediaUrls(page, 2);
  await tool.getByRole("button", { name: "Cancel", exact: true }).click();
  await expect(player).toHaveCount(0);
  await expect(tool.getByTestId("result-download")).toHaveCount(0);
  expect(await inlineHandle!.evaluate((element: HTMLVideoElement) => [element.hasAttribute("src"), element.paused])).toEqual([false, true]);
  expect(await page.evaluate(() => {
    const { element } = Reflect.get(window, "mediaGateSeek") as { element: HTMLVideoElement };
    return [element.hasAttribute("src"), element.paused];
  })).toEqual([false, true]);
  await expectMediaUrls(page, 0);
  expect(network).toEqual([]);
});

test("media inputs reject actual oversized files before opening a decoder and reject long audio", async ({ page }) => {
  await trackMediaUrls(page);
  for (const [slug, extension, type, mib] of [
    ["audio-trimmer", "wav", "audio/wav", 16],
    ["video-thumbnail-extractor", "webm", "video/webm", 128],
  ] as const) {
    await gotoTool(page, slug);
    const tool = page.locator(`[data-tool-root="${slug}"]`);
    // Repeat references to the same immutable 1 MiB Blob to avoid allocating
    // a payload-sized array or sending a giant fixture over Playwright's pipe.
    const size = await tool.locator('input[type="file"]').evaluate((input: HTMLInputElement, { extension, type, mib }) => {
      const block = new Blob([new Uint8Array(1024 * 1024)]);
      const file = new File([...Array<Blob>(mib).fill(block), new Uint8Array(1)], `large.${extension}`, { type });
      const transfer = new DataTransfer();
      transfer.items.add(file);
      input.files = transfer.files;
      input.dispatchEvent(new Event("change", { bubbles: true }));
      return file.size;
    }, { extension, type, mib });
    expect(size).toBe(mib * 1024 * 1024 + 1);
    await expect(tool.getByRole("alert")).toContainText(`up to ${mib} MiB`);
    await expect(tool.getByTestId("result-download")).toHaveCount(0);
    await expectMediaUrls(page, 0);
  }
  await gotoTool(page, "audio-trimmer");
  const tool = page.locator('[data-tool-root="audio-trimmer"]');
  await tool.locator('input[type="file"]').setInputFiles(wave("long.wav", 91));
  await expect(tool.getByRole("alert")).toContainText("Audio must have a known duration from 0 to 90 seconds.");
  await expect(tool.getByRole("button", { name: "Generate WAV" })).toHaveCount(0);
  await expectMediaUrls(page, 0);
});

test("video frame cap allows exactly 24 frames, preserves PNG dimensions, and cleans up on navigation", async ({ page }) => {
  await trackMediaUrls(page);
  await gotoTool(page, "video-frame-extractor");
  const tool = page.locator('[data-tool-root="video-frame-extractor"]');
  await tool.locator('input[type="file"]').setInputFiles(videoFixture);
  await expect(tool.getByLabel("Source video", { exact: true })).toBeVisible();
  const timestamps = tool.getByLabel("Timestamps (seconds, comma-separated)");
  const entries = Array.from({ length: 25 }, (_, index) => (index / 16).toString());
  await timestamps.fill(entries.join(","));
  await tool.getByRole("button", { name: "Extract frames", exact: true }).click();
  await expect(tool.getByRole("alert")).toContainText("Enter up to 24 comma-separated timestamps");
  await expect(tool.getByTestId("result-download")).toHaveCount(0);
  await expectMediaUrls(page, 1);

  await timestamps.fill(entries.slice(0, 24).join(","));
  await tool.getByRole("button", { name: "Extract frames", exact: true }).click();
  const downloadButton = tool.getByTestId("result-download");
  await expect(downloadButton).toBeVisible({ timeout: 30_000 });
  await expect(tool.getByRole("img", { name: /^frame-/ })).toHaveCount(24);
  const [download] = await Promise.all([page.waitForEvent("download"), downloadButton.click()]);
  expect(download.suggestedFilename()).toBe("video-frames.zip");
  const zip = await JSZip.loadAsync(await readFile((await download.path())!), { checkCRC32: true });
  expect(Object.keys(zip.files)).toEqual(entries.slice(0, 24).map((stamp, index) =>
    `frame-${index + 1}-${Number(stamp).toFixed(3)}s.png`));
  for (const frame of Object.values(zip.files)) {
    const bytes = await frame.async("nodebuffer");
    expect(bytes.subarray(0, 8).toString("hex")).toBe("89504e470d0a1a0a");
    expect([bytes.readUInt32BE(16), bytes.readUInt32BE(20)]).toEqual([160, 90]);
  }
  // Next's breadcrumb link keeps the document alive, so leaving the page has
  // to revoke the object URLs instead of relying on browser document teardown.
  const state = await page.evaluateHandle(() => Reflect.get(window, "mediaGateUrls"));
  await page.getByRole("navigation", { name: /breadcrumb/i }).getByRole("link", { name: "Tools", exact: true }).click();
  await expect(page).toHaveURL(/\/tools$/);
  await waitForAppReady(page);
  await expect.poll(() => state.evaluate((urls: Set<string>) => urls.size), { timeout: 12_000 }).toBe(0);
  await state.dispose();
});
