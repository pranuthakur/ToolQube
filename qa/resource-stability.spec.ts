import { test, expect, type Page } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";
import { gotoTool, waitForAppReady } from "./readiness";

const F = (name: string) => path.join(__dirname, "fixtures", name);

async function trackObjectUrls(page: Page) {
  await page.addInitScript(() => {
    const active = new Set<string>();
    const stats = { created: 0, revoked: 0, active };
    (window as any).__objectUrlStats = stats;
    const create = URL.createObjectURL.bind(URL);
    const revoke = URL.revokeObjectURL.bind(URL);
    URL.createObjectURL = (value: Blob | MediaSource) => {
      const url = create(value);
      active.add(url);
      stats.created++;
      return url;
    };
    URL.revokeObjectURL = (url: string) => {
      if (active.delete(url)) stats.revoked++;
      revoke(url);
    };
  });
}

test.describe("bounded browser resource checks", () => {
  test("repeated PDF processing and route changes release thumbnail workers", async ({ page }) => {
    await page.addInitScript(() => {
      const active = new Set<Worker>();
      const stats = { created: 0, terminated: 0, active };
      (window as any).__workerStats = stats;
      const OriginalWorker = window.Worker;
      window.Worker = new Proxy(OriginalWorker, {
        construct(target, args, newTarget) {
          const worker = Reflect.construct(target, args, newTarget) as Worker;
          active.add(worker);
          stats.created++;
          const terminate = worker.terminate.bind(worker);
          worker.terminate = () => {
            if (active.delete(worker)) stats.terminated++;
            terminate();
          };
          return worker;
        },
      });
    });

    for (let index = 0; index < 3; index++) {
      await gotoTool(page, "rotate-pdf");
      await page.locator('.dropzone input[type="file"]').setInputFiles(F("split6.pdf"));
      await expect(page.getByText("split6.pdf")).toBeVisible();
      const rotate = page.getByRole("button", { name: "Rotate PDF" });
      await expect(rotate).toBeEnabled({ timeout: 20000 });
      await rotate.click();
      await expect(page.getByText("split6_rotated.pdf")).toBeVisible({ timeout: 20000 });
      await page.locator('header a[href="/"]').first().click();
      await expect(page).toHaveURL(/\/$/);
      await waitForAppReady(page);
      await expect.poll(() => page.evaluate(() => (window as any).__workerStats.active.size), { timeout: 10000 }).toBe(0);
    }

    const stats = await page.evaluate(() => {
      const value = (window as any).__workerStats;
      return { created: value.created, terminated: value.terminated, active: value.active.size };
    });
    expect(stats.created).toBeGreaterThan(0);
    expect(stats.active).toBe(0);
    expect(stats.terminated).toBe(stats.created);
    console.log(`PDF worker lifecycle: ${JSON.stringify(stats)} after three rotate operations and route changes`);
  });

  test("repeated image processing, removal and unmount release object URLs", async ({ page }) => {
    await trackObjectUrls(page);
    const largeDataUrl = await page.evaluate(() => {
      const canvas = document.createElement("canvas");
      canvas.width = 2400;
      canvas.height = 1800;
      const context = canvas.getContext("2d")!;
      context.fillStyle = "#4a7c59";
      context.fillRect(0, 0, canvas.width, canvas.height);
      return canvas.toDataURL("image/png");
    });
    const largeImage = Buffer.from(largeDataUrl.slice(largeDataUrl.indexOf(",") + 1), "base64");
    const files = [
      { name: "small-a.png", mimeType: "image/png", buffer: fs.readFileSync(F("photo.png")) },
      { name: "small-b.png", mimeType: "image/png", buffer: fs.readFileSync(F("photo.png")) },
      { name: "supported-4mp.png", mimeType: "image/png", buffer: largeImage },
    ];
    const heapSamples: (number | null)[] = [];

    await gotoTool(page, "image-to-pdf");
    for (const file of files) {
      await page.locator('.dropzone input[type="file"]').setInputFiles(file);
      await expect(page.getByText("1 image(s)")).toBeVisible();
      await expect(page.getByRole("button", { name: "Convert to PDF" })).toBeEnabled();
      await page.getByRole("button", { name: "Convert to PDF" }).click();
      await expect(page.getByText("toolqube-images-grid.pdf")).toBeVisible({ timeout: 30000 });
      await expect.poll(() => page.evaluate(() => (window as any).__objectUrlStats.active.size), { timeout: 10000 }).toBe(1);
      heapSamples.push(await page.evaluate(() => (performance as any).memory?.usedJSHeapSize ?? null));
      await page.getByRole("button", { name: "Clear all" }).click();
      await expect(page.getByRole("img", { name: file.name })).toHaveCount(0);
      await expect.poll(() => page.evaluate(() => (window as any).__objectUrlStats.active.size), { timeout: 10000 }).toBe(0);
      await page.getByRole("button", { name: "Start over" }).click();
    }

    await page.locator('.dropzone input[type="file"]').setInputFiles(files[0]);
    await expect(page.getByText("1 image(s)")).toBeVisible();
    await expect.poll(() => page.evaluate(() => (window as any).__objectUrlStats.active.size), { timeout: 10000 }).toBe(1);
    await page.locator('header a[href="/"]').first().click();
    await expect(page).toHaveURL(/\/$/);
    await expect.poll(() => page.evaluate(() => (window as any).__objectUrlStats.active.size), { timeout: 10000 }).toBe(0);

    const stats = await page.evaluate(() => {
      const value = (window as any).__objectUrlStats;
      return { created: value.created, revoked: value.revoked, active: value.active.size };
    });
    expect(stats.created).toBe(stats.revoked);
    expect(stats.active).toBe(0);
    console.log(`Image object URL lifecycle: ${JSON.stringify(stats)}; heap samples=${JSON.stringify(heapSamples)}`);
  });

  test("sprite preview URLs are reclaimed when previews are replaced and the tool unmounts", async ({ page }) => {
    await trackObjectUrls(page);
    await gotoTool(page, "image-sprite-sheet-slicer");
    await page.locator('.dropzone input[type="file"]').setInputFiles(F("photo.png"));
    const slice = page.getByRole("button", { name: "Slice sprites and download ZIP" });
    await expect(slice).toBeEnabled();
    await slice.click();
    await expect(page.getByRole("img", { name: /Sprite preview/ })).toHaveCount(16);
    await expect(page.getByText("photo_sprites.zip")).toBeVisible({ timeout: 15000 });
    await expect.poll(() => page.evaluate(() => (window as any).__objectUrlStats.active.size)).toBe(16);
    await slice.click();
    await expect(page.getByRole("img", { name: /Sprite preview/ })).toHaveCount(16);
    await expect(page.getByText("photo_sprites.zip")).toBeVisible({ timeout: 15000 });
    await expect.poll(() => page.evaluate(() => (window as any).__objectUrlStats.active.size)).toBe(16);
    await page.locator('header a[href="/"]').first().click();
    await expect(page).toHaveURL(/\/$/);
    await expect.poll(() => page.evaluate(() => (window as any).__objectUrlStats.active.size), { timeout: 10000 }).toBe(0);
  });
});
