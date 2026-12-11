import { test, expect, type Page } from "@playwright/test";
import * as fs from "fs";
import * as path from "path";

const F = (n: string) => path.join(__dirname, "fixtures", n);
const OUT = path.join(__dirname, "results");
fs.mkdirSync(OUT, { recursive: true });

async function upload(page: Page, fixture = "photo.png") {
  await page.goto("/tools/image-to-base64");
  await page.locator('input[type="file"]').first().setInputFiles(F(fixture));
  await expect(page.getByLabel("Encoded output")).toBeVisible({ timeout: 15000 });
}

function outputValue(page: Page) {
  return page.getByLabel("Encoded output").inputValue();
}

test.describe("Image to Base64", () => {
  test("route loads", async ({ page }) => {
    const res = await page.goto("/tools/image-to-base64");
    expect(res?.status()).toBe(200);
    await expect(page.locator("h1")).toContainText("Image to Base64");
  });

  test("PNG produces valid base64 output with metadata", async ({ page }) => {
    await upload(page, "photo.png");
    await expect(page.getByText("image/png")).toBeVisible();
    const b64 = await outputValue(page);
    expect(b64.length).toBeGreaterThan(100);
    // valid base64 charset
    expect(b64).toMatch(/^[A-Za-z0-9+/=\s]+$/);
    // decodes to PNG magic bytes
    const buf = Buffer.from(b64.replace(/\s/g, ""), "base64");
    expect(buf[0]).toBe(0x89);
    expect(buf[1]).toBe(0x50);
    expect(buf[2]).toBe(0x4e);
    expect(buf[3]).toBe(0x47);
    await expect(page.getByRole("term").filter({ hasText: "Output" })).toBeVisible();
  });

  test("JPG and WebP also encode", async ({ page }) => {
    await upload(page, "photo.jpg");
    await expect(page.getByText("image/jpeg")).toBeVisible();
    const b64jpg = await outputValue(page);
    expect(Buffer.from(b64jpg, "base64")[0]).toBe(0xff);

    await page.getByRole("button", { name: "Clear" }).click();
    await page.locator('input[type="file"]').first().setInputFiles(F("photo.webp"));
    await expect(page.getByText("image/webp")).toBeVisible({ timeout: 15000 });
    const b64webp = await outputValue(page);
    expect(b64webp.length).toBeGreaterThan(50);
  });

  test("Data URL mode includes MIME prefix", async ({ page }) => {
    await upload(page, "img1.png");
    await page.getByRole("button", { name: "Data URL", exact: true }).click();
    const out = await outputValue(page);
    expect(out.startsWith("data:image/png;base64,")).toBe(true);
  });

  test("copy button works", async ({ page, context }) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await upload(page, "photo.png");
    await page.getByRole("button", { name: "Copy Base64", exact: true }).click();
    await expect(page.getByRole("button", { name: "Copied Base64", exact: true })).toBeVisible({ timeout: 5000 });
  });

  test("download produces a .txt file with the encoded string", async ({ page }) => {
    await upload(page, "photo.png");
    const expected = await outputValue(page);
    const [dl] = await Promise.all([
      page.waitForEvent("download", { timeout: 15000 }),
      page.getByRole("button", { name: /Download \.txt/ }).click(),
    ]);
    expect(dl.suggestedFilename()).toMatch(/\.txt$/);
    const p = path.join(OUT, dl.suggestedFilename());
    await dl.saveAs(p);
    const content = fs.readFileSync(p, "utf8").trim();
    expect(content.length).toBe(expected.trim().length);
    expect(content.slice(0, 40)).toBe(expected.trim().slice(0, 40));
  });

  test("clear resets to upload zone", async ({ page }) => {
    await upload(page);
    await page.getByRole("button", { name: "Clear" }).click();
    await expect(page.getByText("Drop an image here")).toBeVisible();
  });

  test("non-image file rejected", async ({ page }) => {
    await page.goto("/tools/image-to-base64");
    await page.locator('input[type="file"]').first().setInputFiles(F("sample.csv"));
    await page.waitForTimeout(600);
    await expect(page.getByText("Drop an image here")).toBeVisible();
    await expect(page.getByLabel("Encoded output")).not.toBeVisible();
  });
});
