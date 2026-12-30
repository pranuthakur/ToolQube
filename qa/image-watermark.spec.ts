import { test, expect, type Page } from "@playwright/test";
import * as fs from "fs";
import * as path from "path";

const F = (n: string) => path.join(__dirname, "fixtures", n);
const OUT = path.join(__dirname, "results");
fs.mkdirSync(OUT, { recursive: true });

async function upload(page: Page, fixture = "photo.png") {
  await page.goto("/tools/image-watermark");
  await page.waitForTimeout(500); // wait for the client file-input handler to hydrate
  await page.locator('input[type="file"]').first().setInputFiles(F(fixture));
  await expect(page.locator('canvas[aria-label="Watermark preview"]')).toBeVisible({ timeout: 15000 });
}

test.describe("Image Watermark", () => {
  test("route loads", async ({ page }) => {
    const res = await page.goto("/tools/image-watermark");
    await page.waitForTimeout(500);
    expect(res?.status()).toBe(200);
    await expect(page.locator("h1")).toContainText("Image Watermark");
  });

  test("text watermark preview updates live", async ({ page }) => {
    await upload(page, "photo.jpg");
    const canvas = page.locator('canvas[aria-label="Watermark preview"]');
    await expect(canvas).toBeVisible();
    // change watermark text
    await page.getByLabel("Watermark text").fill("CONFIDENTIAL");
    await page.waitForTimeout(300);
    // canvas should still render (non-blank)
    const data = await canvas.evaluate((c: HTMLCanvasElement) => {
      const ctx = c.getContext("2d")!;
      const d = ctx.getImageData(0, 0, c.width, c.height).data;
      let nonWhite = 0;
      for (let i = 0; i < d.length; i += 400) {
        if (!(d[i] > 245 && d[i + 1] > 245 && d[i + 2] > 245)) nonWhite++;
      }
      return nonWhite;
    });
    expect(data).toBeGreaterThan(0);
  });

  test("position presets and custom position controls exist", async ({ page }) => {
    await upload(page);
    await expect(page.getByLabel("Position top-left")).toBeVisible();
    await expect(page.getByLabel("Position bottom-right")).toBeVisible();
    await page.getByRole("button", { name: /Custom position/ }).click();
    await expect(page.getByLabel("Watermark X")).toBeVisible();
    await expect(page.getByLabel("Watermark Y")).toBeVisible();
  });

  test("opacity, size and rotation sliders work", async ({ page }) => {
    await upload(page);
    await expect(page.getByLabel("Watermark size")).toBeVisible();
    await expect(page.getByLabel("Watermark opacity")).toBeVisible();
    await expect(page.getByLabel("Watermark rotation")).toBeVisible();
    // adjust sliders via keyboard
    await page.getByLabel("Watermark opacity").press("ArrowLeft");
    await page.getByLabel("Watermark rotation").press("ArrowRight");
    await page.waitForTimeout(200);
  });

  test("logo image watermark mode", async ({ page }) => {
    await upload(page);
    await page.getByRole("button", { name: "Logo image" }).click();
    // the only remaining file input is the compact logo upload zone
    await page.locator('input[type="file"]').setInputFiles(F("img1.png"));
    await expect(page.getByAltText("logo")).toBeVisible({ timeout: 10000 });
  });

  test("exports watermarked image and shows size comparison", async ({ page }) => {
    await upload(page, "photo.png");
    await page.getByLabel("Watermark text").fill("WATERMARKED");
    await page.getByRole("button", { name: "Apply watermark" }).click();
    const dlBtn = page.getByRole("button", { name: "Download", exact: true }).first();
    await expect(dlBtn).toBeVisible({ timeout: 30000 });
    // size comparison meta
    await expect(page.locator("div.rounded-2xl").filter({ has: page.getByTestId("result-download") }).getByText(/→/)).toBeVisible();
    const [dl] = await Promise.all([
      page.waitForEvent("download", { timeout: 30000 }),
      dlBtn.click(),
    ]);
    const p = path.join(OUT, dl.suggestedFilename());
    await dl.saveAs(p);
    const b = fs.readFileSync(p);
    expect(dl.suggestedFilename()).toContain("watermarked");
    expect(b.length).toBeGreaterThan(100);
  });

  test("PNG output keeps PNG format", async ({ page }) => {
    await upload(page, "photo.jpg");
    await page.getByLabel("Output format").selectOption("png");
    await page.getByRole("button", { name: "Apply watermark" }).click();
    const dlBtn = page.getByRole("button", { name: "Download", exact: true }).first();
    await expect(dlBtn).toBeVisible({ timeout: 30000 });
    const [dl] = await Promise.all([
      page.waitForEvent("download", { timeout: 30000 }),
      dlBtn.click(),
    ]);
    expect(dl.suggestedFilename()).toMatch(/\.png$/);
  });

  test("rejects non-image files", async ({ page }) => {
    await page.goto("/tools/image-watermark");
    await page.waitForTimeout(500);
    await page.locator('input[type="file"]').first().setInputFiles(F("sample.csv"));
    // UploadZone's accept filter blocks it — no preview ever appears
    await page.waitForTimeout(800);
    await expect(page.locator('canvas[aria-label="Watermark preview"]')).not.toBeVisible();
    await expect(page.getByText("Drop an image here")).toBeVisible();
  });
});
