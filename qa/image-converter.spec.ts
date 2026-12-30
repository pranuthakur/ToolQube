import { test, expect, type Page } from "@playwright/test";
import * as fs from "fs";
import * as path from "path";
import { gotoTool } from "./readiness";

const F = (n: string) => path.join(__dirname, "fixtures", n);
const OUT = path.join(__dirname, "results");
fs.mkdirSync(OUT, { recursive: true });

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

async function upload(page: Page, fixture = "photo.jpg") {
  await gotoTool(page, "image-converter");
  await page.locator('input[type="file"]').setInputFiles(F(fixture));
  await expect(page.locator("img[alt]")).toBeVisible({ timeout: 15000 });
}

async function convertAndDownload(page: Page, saveAs: string) {
  await page.getByRole("button", { name: "Convert image" }).click();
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

test.describe("Image Converter", () => {
  test("route loads with format and quality controls", async ({ page }) => {
    const res = await page.goto("/tools/image-converter");
    expect(res?.status()).toBe(200);
    await expect(page.locator("h1")).toContainText("Image Converter");
    await upload(page);
    await expect(page.getByLabel("Output format")).toBeVisible();
    await expect(page.getByLabel("Quality")).toBeVisible();
  });

  test("JPG → PNG conversion keeps dimensions", async ({ page }) => {
    await upload(page); // 300×200 JPG
    await page.getByLabel("Output format").selectOption("png");
    const out = await convertAndDownload(page, "conv.png");
    expect(imgDims(out)).toEqual({ w: 300, h: 200 });
    expect(fs.readFileSync(out)[0]).toBe(0x89); // PNG magic
    await expect(page.locator("div.rounded-2xl").filter({ has: page.getByTestId("result-download") }).getByText(/→/)).toBeVisible();
  });

  test("PNG → WebP conversion produces WebP", async ({ page }) => {
    await upload(page, "photo.png");
    await page.getByLabel("Output format").selectOption("webp");
    const out = await convertAndDownload(page, "conv.webp");
    const head = fs.readFileSync(out).subarray(0, 12).toString("ascii");
    expect(head.slice(8)).toBe("WEBP");
  });

  test("PNG output shows lossless note", async ({ page }) => {
    await upload(page, "photo.jpg");
    await page.getByLabel("Output format").selectOption("png");
    await expect(page.getByText(/PNG is lossless/)).toBeVisible();
  });

  test("JPG → JPG re-encode reports size comparison", async ({ page }) => {
    await upload(page);
    await page.getByLabel("Output format").selectOption("jpeg");
    await convertAndDownload(page, "conv.jpg");
    await expect(page.getByText(/→ .* (smaller|larger|same size)/)).toBeVisible();
  });

  test("larger conversion is reported honestly", async ({ page }) => {
    await upload(page, "img1.png"); // 1×1 — any re-encode is larger
    await page.getByLabel("Output format").selectOption("jpeg");
    await page.getByRole("button", { name: "Convert image" }).click();
    await expect(page.getByText(/larger — already near-optimal/)).toBeVisible({ timeout: 30000 });
  });

  test("save converted output to Saved files", async ({ page }) => {
    await upload(page);
    await page.getByLabel("Output format").selectOption("webp");
    await page.getByRole("button", { name: "Convert image" }).click();
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await expect(page.getByText(/saved to Saved files/)).toBeVisible({ timeout: 10000 });
    await page.goto("/tools");
    await expect(page.getByText("photo.webp", { exact: true })).toBeVisible({ timeout: 10000 });
  });

  test("invalid and corrupt files are rejected", async ({ page }) => {
    await gotoTool(page, "image-converter");
    await page.locator('input[type="file"]').setInputFiles(F("notes.txt"));
    await expect(page.locator(".toast")).toBeVisible({ timeout: 5000 });
    await expect(page.getByRole("button", { name: "Convert image" })).toBeDisabled();
    await page.locator('input[type="file"]').setInputFiles(F("corrupt.png"));
    await expect(page.locator(".toast").first()).toBeVisible({ timeout: 15000 });
  });
});
