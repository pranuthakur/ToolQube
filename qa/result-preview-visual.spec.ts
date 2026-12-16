import { expect, test, type Locator } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { PDFDocument, rgb } from "pdf-lib";
import { raster, uploadImage } from "./batch11.helpers";
import { gotoTool } from "./readiness";

type Color = [number, number, number];

async function pdfFixture(name: string, colors: Color[]) {
  const doc = await PDFDocument.create();
  for (const color of colors) {
    const page = doc.addPage([300, 400]);
    page.drawRectangle({ x: 0, y: 0, width: 300, height: 400, color: rgb(...color) });
  }
  return { name, mimeType: "application/pdf", buffer: Buffer.from(await doc.save()) };
}

async function centerPixel(canvas: Locator) {
  await expect(canvas).toBeVisible();
  return canvas.evaluate((element: HTMLCanvasElement) => {
    if (!element.width || !element.height) return null;
    const pixel = element.getContext("2d")!.getImageData(Math.floor(element.width / 2), Math.floor(element.height / 2), 1, 1);
    return Array.from(pixel.data);
  });
}

test("merged PDF preview shows generated pages, bounded thumbnails and a local worker released on close", async ({ page, context }) => {
  await gotoTool(page, "merge-pdf");
  const first = await pdfFixture("first.pdf", [[1, 0, 0], [0, 1, 0], [0, 0, 1], [0, 0, 1], [0, 0, 1], [0, 0, 1]]);
  const second = await pdfFixture("second.pdf", [[1, 1, 0]]);
  await page.locator('input[type="file"]').setInputFiles([first, second]);
  await page.getByRole("button", { name: "Merge PDFs", exact: true }).click();

  const network: { url: string; method: string }[] = [];
  context.on("request", (request) => network.push({ url: request.url(), method: request.method() }));
  const workerPromise = page.waitForEvent("worker", {
    predicate: (worker) => new URL(worker.url()).pathname === "/pdf.worker.min.mjs",
  });
  const trigger = page.getByRole("button", { name: "Preview Result", exact: true });
  await trigger.click();
  const dialog = page.getByRole("dialog");
  const worker = await workerPromise;
  const origin = new URL(page.url()).origin;
  expect(new URL(worker.url()).origin).toBe(origin);
  await expect(dialog.getByRole("button", { name: "Close Preview" })).toBeFocused();
  await expect(dialog.getByText("Page 1 of 7", { exact: true })).toBeVisible();
  await expect.poll(() => centerPixel(dialog.getByRole("img", { name: "PDF page 1", exact: true }))).toEqual([255, 0, 0, 255]);

  const thumbnails = dialog.getByRole("group", { name: "Page thumbnails" });
  await expect(thumbnails.locator("canvas")).toHaveCount(5);
  await expect(thumbnails.getByRole("button", { name: "Open page 2", exact: true }).locator("canvas")).toBeVisible();
  await dialog.getByRole("button", { name: "Next page", exact: true }).click();
  await expect.poll(() => centerPixel(dialog.getByRole("img", { name: "PDF page 2", exact: true }))).toEqual([0, 255, 0, 255]);
  await thumbnails.getByRole("button", { name: "Next thumbnails" }).click();
  await expect(thumbnails.locator("canvas")).toHaveCount(2);
  await thumbnails.getByRole("button", { name: "Open page 7", exact: true }).click();
  await expect.poll(() => centerPixel(dialog.getByRole("img", { name: "PDF page 7", exact: true }))).toEqual([255, 255, 0, 255]);

  await dialog.getByRole("button", { name: "Fit to width" }).click();
  await expect(dialog.getByRole("button", { name: "Fit to width" })).toHaveAttribute("aria-pressed", "true");
  await dialog.getByRole("button", { name: "Zoom in" }).click();
  await expect(dialog.getByText("125%", { exact: true })).toBeVisible();
  await dialog.getByRole("button", { name: "Fit to page" }).click();
  await expect(dialog.getByText("100%", { exact: true })).toBeVisible();

  const [download] = await Promise.all([
    page.waitForEvent("download"),
    dialog.getByRole("button", { name: "Download", exact: true }).click(),
  ]);
  expect(download.suggestedFilename()).toBe("toolqube-merged.pdf");
  const downloaded = await PDFDocument.load(await readFile((await download.path())!));
  expect(downloaded.getPageCount()).toBe(7);

  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(trigger).toBeFocused();
  await expect.poll(() => page.workers().includes(worker)).toBe(false);
  expect(network.filter(({ url, method }) => /^https?:/.test(url) && (new URL(url).origin !== origin || method !== "GET"))).toEqual([]);
});

test("image preview compares actual generated dimensions and releases temporary object URLs", async ({ page }) => {
  await page.addInitScript(() => {
    const revoked = new Set<string>();
    Object.assign(window, { previewRevokedUrls: revoked });
    const revoke = URL.revokeObjectURL.bind(URL);
    URL.revokeObjectURL = (url: string) => { revoked.add(url); revoke(url); };
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.addInitScript(() => localStorage.setItem("theme", "dark"));
  await gotoTool(page, "image-upscaler");
  await uploadImage(page, await raster(page, 2, 2, [[255, 0, 0, 255], [0, 255, 0, 255], [0, 0, 255, 255], [0, 0, 0, 0]]));
  await page.getByRole("button", { name: "Create enlarged image" }).click();
  const trigger = page.getByRole("button", { name: "Preview Result", exact: true });
  await trigger.click();

  const dialog = page.getByRole("dialog");
  const generated = dialog.getByRole("img", { name: "Generated image", exact: true });
  const original = dialog.getByRole("img", { name: "Original image", exact: true });
  await expect(dialog.getByText("4 × 4 px", { exact: true })).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Before/after slider" })).toBeEnabled();
  await dialog.getByRole("button", { name: "Before/after slider" }).click();
  const slider = dialog.getByRole("slider", { name: "Before/after position" });
  await slider.press("ArrowRight");
  await expect(slider).toHaveAttribute("aria-valuetext", "51% original");
  await dialog.getByRole("button", { name: "Side by side" }).click();
  await expect(original).toHaveJSProperty("naturalWidth", 2);
  await expect(generated).toHaveJSProperty("naturalWidth", 4);

  await dialog.getByRole("button", { name: "Zoom in" }).click();
  const imageView = dialog.getByRole("region", { name: "Image preview view" });
  await imageView.press("ArrowRight");
  expect(await generated.evaluate((element) => element.style.transform)).toContain("translate(-32px");
  await dialog.getByRole("button", { name: "Fit to screen" }).click();
  await expect(dialog.getByText("100%", { exact: true })).toBeVisible();
  await dialog.getByRole("button", { name: "Expand Preview" }).click();
  await expect(dialog.getByRole("button", { name: "Restore preview size" })).toBeVisible();
  expect(await dialog.evaluate((node) => node.scrollWidth - node.clientWidth)).toBeLessThanOrEqual(1);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(391);
  await expect(page.locator("html")).toHaveClass(/\bdark\b/);
  await page.evaluate(() => document.querySelector<HTMLButtonElement>('button[title="Toggle theme"]')?.click());
  await expect(page.locator("html")).toHaveClass(/\blight\b/);

  const urls = await Promise.all([original.getAttribute("src"), generated.getAttribute("src")]);
  expect(urls.every((url) => url?.startsWith("blob:"))).toBe(true);
  expect(new Set(urls).size).toBe(2);
  await dialog.getByRole("button", { name: "Close Preview" }).click();
  await expect(trigger).toBeFocused();
  await expect.poll(() => page.evaluate((owned) => {
    const state = window as Window & { previewRevokedUrls?: Set<string> };
    return owned.every((url) => url !== null && state.previewRevokedUrls?.has(url));
  }, urls)).toBe(true);
});
