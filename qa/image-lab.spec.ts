import { test, expect, type Page } from "@playwright/test";

const tools = [
  "image-lens-distortion", "image-film-grain", "image-solarization", "image-emboss",
  "image-edge-detection", "image-dithering", "image-white-balance", "image-exposure-correction",
  "image-levels-editor", "image-alpha-extractor",
];

async function pngFixture(page: Page) {
  return page.evaluate(() => {
    const c = document.createElement("canvas"); c.width = 24; c.height = 20;
    const x = c.getContext("2d")!;
    x.fillStyle = "rgb(220,40,20)"; x.fillRect(0, 0, 12, 20);
    x.fillStyle = "rgb(20,40,220)"; x.fillRect(12, 0, 12, 20);
    x.clearRect(0, 0, 5, 5);
    return c.toDataURL("image/png").split(",")[1];
  });
}

test("all 10 image lab tools generate valid same-size local image outputs", async ({ page }) => {
  const fixture = Buffer.from(await pngFixture(page), "base64");
  for (const slug of tools) {
    await page.goto(`/tools/${slug}`);
    await expect(page.locator("h1")).toBeVisible();
    await page.waitForTimeout(500); // Allow the client-side dropzone to hydrate before dispatching change.
    await page.locator('input[type="file"]').setInputFiles({ name: "lab-input.png", mimeType: "image/png", buffer: fixture });
    await expect(page.locator("canvas").first()).toBeVisible();
    await page.getByRole("button", { name: /apply effect|extract alpha channel/i }).click();
    await expect(page.getByRole("button", { name: "Download", exact: true })).toBeVisible();
    const [download] = await Promise.all([
      page.waitForEvent("download"),
      page.getByRole("button", { name: "Download", exact: true }).click(),
    ]);
    const fs = await import("node:fs/promises");
    const path = await download.path();
    expect(path).toBeTruthy();
    const bytes = await fs.readFile(path!);
    const result = await page.evaluate(async (encoded) => {
      const binary = atob(encoded); const data = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i++) data[i] = binary.charCodeAt(i);
      const bitmap = await createImageBitmap(new Blob([data]));
      const c = document.createElement("canvas"); c.width = bitmap.width; c.height = bitmap.height;
      const ctx = c.getContext("2d")!; ctx.drawImage(bitmap, 0, 0);
      const p = ctx.getImageData(2, 10, 1, 1).data;
      bitmap.close();
      return { width: c.width, height: c.height, pixel: Array.from(p) };
    }, bytes.toString("base64"));
    expect(result.width).toBe(24);
    expect(result.height).toBe(20);
    expect(result.pixel).toHaveLength(4);
    expect(bytes.byteLength).toBeGreaterThan(50);
  }
});

test("alpha extractor returns an opaque grayscale alpha mask", async ({ page }) => {
  const fixture = Buffer.from(await pngFixture(page), "base64");
  await page.goto("/tools/image-alpha-extractor");
  await page.waitForTimeout(500);
  await page.locator('input[type="file"]').setInputFiles({ name: "alpha.png", mimeType: "image/png", buffer: fixture });
  await page.getByRole("button", { name: /extract alpha channel/i }).click();
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: "Download", exact: true }).click(),
  ]);
  const fs = await import("node:fs/promises");
  const bytes = await fs.readFile((await download.path())!);
  const pixels = await page.evaluate(async (encoded) => {
    const bin = atob(encoded), data = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) data[i] = bin.charCodeAt(i);
    const bmp = await createImageBitmap(new Blob([data]));
    const c = document.createElement("canvas"); c.width = bmp.width; c.height = bmp.height;
    const ctx = c.getContext("2d")!; ctx.drawImage(bmp, 0, 0); bmp.close();
    return { transparent: Array.from(ctx.getImageData(2, 2, 1, 1).data), opaque: Array.from(ctx.getImageData(10, 10, 1, 1).data) };
  }, bytes.toString("base64"));
  expect(pixels.transparent).toEqual([0, 0, 0, 255]);
  expect(pixels.opaque).toEqual([255, 255, 255, 255]);
});
