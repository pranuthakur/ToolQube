import { test, expect, type Page } from "@playwright/test";
import * as fs from "fs";
import * as path from "path";
import { gotoTool } from "./readiness";

const F = (n: string) => path.join(__dirname, "fixtures", n);
const OUT = path.join(__dirname, "results");
fs.mkdirSync(OUT, { recursive: true });

function watch(page: Page) {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push("pageerror: " + e.message));
  page.on("console", (m) => { if (m.type() === "error") errors.push("console: " + m.text()); });
  return errors;
}

function imgDims(file: string): { w: number; h: number } | null {
  const b = fs.readFileSync(file);
  if (b.length > 24 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) {
    return { w: b.readUInt32BE(16), h: b.readUInt32BE(20) };
  }
  if (b.length > 4 && b[0] === 0xff && b[1] === 0xd8) {
    let i = 2;
    while (i + 9 < b.length) {
      if (b[i] !== 0xff) { i++; continue; }
      const m = b[i + 1];
      if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) {
        return { h: b.readUInt16BE(i + 5), w: b.readUInt16BE(i + 7) };
      }
      i += 2 + ((b[i + 2] << 8) | b[i + 3]);
    }
  }
  return null;
}

async function upload(page: Page, fixture: string) {
  await gotoTool(page, "image-compressor");
  await page.locator('input[type="file"]').setInputFiles(F(fixture));
  await expect(page.locator("img[alt]")).toBeVisible({ timeout: 15000 });
}

async function runAndDownload(page: Page, saveAs: string) {
  await page.getByRole("button", { name: "Compress image" }).click();
  const dlBtn = page.getByRole("button", { name: "Download", exact: true }).first();
  await expect(dlBtn).toBeVisible({ timeout: 30000 });
  const [dl] = await Promise.all([
    page.waitForEvent("download", { timeout: 30000 }),
    dlBtn.click(),
  ]);
  const p = path.join(OUT, saveAs);
  await dl.saveAs(p);
  return p;
}

test.describe("Image Compressor", () => {
  test("route loads; Image Tools lists both image tools", async ({ page }) => {
    const errs = watch(page);
    const res = await page.goto("/tools/image-compressor");
    expect(res?.status()).toBe(200);
    await expect(page.locator("h1")).toContainText("Image Compressor");

    const main = page.locator("main");
    await page.goto("/tools?cat=image");
    await expect(main.getByRole("link", { name: /Image Resizer/ })).toBeVisible();
    await expect(main.getByRole("link", { name: /Image Compressor/ })).toBeVisible();
    await expect(main.getByRole("link", { name: /Merge PDF/ })).toHaveCount(0);

    await page.goto("/");
    await expect(page.locator("main").getByRole("link", { name: /Image Tools/ })).toBeVisible();

    const real = errs.filter((e) => !/favicon/i.test(e));
    expect(real).toEqual([]);
  });

  test("upload shows preview, dimensions and file size", async ({ page }) => {
    await upload(page, "photo.jpg"); // 300×200 JPG
    await expect(page.getByText("photo.jpg")).toBeVisible();
    await expect(page.getByText(/300×200 px/)).toBeVisible();
  });

  test("presets set the quality slider", async ({ page }) => {
    await upload(page, "photo.jpg");
    const slider = page.getByLabel("Quality");
    await page.getByRole("button", { name: /High Quality/ }).click();
    await expect(slider).toHaveValue("90");
    await page.getByRole("button", { name: /Balanced/ }).click();
    await expect(slider).toHaveValue("70");
    await page.getByRole("button", { name: /Small Size/ }).click();
    await expect(slider).toHaveValue("40");
  });

  test("JPG compression produces smaller file with size report", async ({ page }) => {
    await upload(page, "photo.jpg");
    await page.getByRole("button", { name: /Small Size/ }).click();
    const out = await runAndDownload(page, "photo_compressed.jpg");
    expect(imgDims(out)).toEqual({ w: 300, h: 200 });
    expect(fs.statSync(out).size).toBeLessThan(fs.statSync(F("photo.jpg")).size);
    await expect(page.getByText(/→ .* smaller/)).toBeVisible();
    // compressed preview thumbnail appears
    await expect(page.getByAltText("Compressed preview")).toBeVisible();
  });

  test("WebP output produces a WebP file", async ({ page }) => {
    await upload(page, "photo.jpg");
    await page.getByLabel("Output format").selectOption("webp");
    const out = await runAndDownload(page, "photo_compressed.webp");
    const head = fs.readFileSync(out).subarray(0, 12).toString("ascii");
    expect(head).toContain("RIFF");
    expect(head.slice(8)).toBe("WEBP");
  });

  test("PNG output shows lossless limitation note", async ({ page }) => {
    await upload(page, "photo.png");
    // original is PNG → effective output PNG already; note should be visible
    await expect(page.getByText(/PNG is a lossless format/)).toBeVisible();
    await page.getByLabel("Output format").selectOption("jpeg");
    await expect(page.getByText(/PNG is a lossless format/)).not.toBeVisible();
  });

  test("PNG → JPG flattens transparency and reports comparison", async ({ page }) => {
    await upload(page, "photo.png"); // 200×200 PNG
    await page.getByLabel("Output format").selectOption("jpeg");
    const out = await runAndDownload(page, "photo_compressed.jpg");
    expect(imgDims(out)).toEqual({ w: 200, h: 200 });
    await expect(page.locator("div.rounded-2xl").filter({ has: page.getByTestId("result-download") }).getByText(/→/)).toBeVisible();
  });

  test("larger output is reported honestly", async ({ page }) => {
    await upload(page, "img1.png"); // 1×1 PNG — re-encode will be larger
    await page.getByLabel("Output format").selectOption("jpeg");
    await page.getByRole("button", { name: "Compress image" }).click();
    await expect(page.getByText(/larger — already near-optimal/)).toBeVisible({ timeout: 30000 });
    const out = path.join(OUT, "tiny_compressed.jpg");
    const dlBtn = page.getByRole("button", { name: "Download", exact: true }).first();
    const [dl] = await Promise.all([
      page.waitForEvent("download", { timeout: 30000 }),
      dlBtn.click(),
    ]);
    await dl.saveAs(out);
    expect(fs.statSync(out).size).toBeGreaterThan(fs.statSync(F("img1.png")).size);
  });

  test("save output appears in Saved files", async ({ page }) => {
    await upload(page, "photo.jpg");
    await page.getByRole("button", { name: /Balanced/ }).click();
    await page.getByRole("button", { name: "Compress image" }).click();
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await expect(page.getByText(/saved to Saved files/)).toBeVisible({ timeout: 10000 });
    await page.goto("/tools");
    await expect(page.getByText("photo_compressed.jpg", { exact: true })).toBeVisible({ timeout: 10000 });
  });

  test("compress another image without refreshing", async ({ page }) => {
    await upload(page, "photo.jpg");
    await page.getByRole("button", { name: "Compress image" }).click();
    await expect(page.getByRole("button", { name: "Download", exact: true }).first()).toBeVisible({ timeout: 30000 });
    await page.locator('input[type="file"]').setInputFiles(F("img2.jpg")); // 1×1 JPG
    await expect(page.getByText(/1×1 px/)).toBeVisible({ timeout: 15000 });
    await expect(page.getByRole("button", { name: "Download", exact: true })).toHaveCount(0);
  });

  test("invalid file shows error and keeps compress disabled", async ({ page }) => {
    await gotoTool(page, "image-compressor");
    await page.locator('input[type="file"]').setInputFiles(F("notes.txt"));
    await expect(page.locator(".toast")).toBeVisible({ timeout: 5000 });
    await expect(page.getByRole("button", { name: "Compress image" })).toBeDisabled();
  });

  test("corrupt image is rejected with a toast", async ({ page }) => {
    await gotoTool(page, "image-compressor");
    await page.locator('input[type="file"]').setInputFiles(F("corrupt.jpg"));
    await expect(page.locator(".toast")).toBeVisible({ timeout: 15000 });
    await expect(page.getByRole("button", { name: "Compress image" })).toBeDisabled();
  });
});
