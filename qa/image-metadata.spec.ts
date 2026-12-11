import { test, expect, type Page } from "@playwright/test";
import * as path from "path";

const F = (n: string) => path.join(__dirname, "fixtures", n);

async function upload(page: Page, fixture = "photo.jpg") {
  await page.goto("/tools/image-metadata-viewer");
  await page.locator('input[type="file"]').setInputFiles(F(fixture));
  await expect(page.getByText("Image properties")).toBeVisible({ timeout: 15000 });
}

test.describe("Image Metadata Viewer", () => {
  test("route loads as read-only tool", async ({ page }) => {
    const res = await page.goto("/tools/image-metadata-viewer");
    expect(res?.status()).toBe(200);
    await expect(page.locator("h1")).toContainText("Image Metadata Viewer");
    // no process/download buttons — read-only
    await expect(page.getByRole("button", { name: /Download/ })).toHaveCount(0);
  });

  test("displays core image properties", async ({ page }) => {
    await upload(page, "photo.jpg"); // 300×200 JPG
    await expect(page.getByText("photo.jpg")).toBeVisible();
    await expect(page.getByText("300 × 200 px")).toBeVisible();
    await expect(page.getByText("3:2")).toBeVisible();
    await expect(page.getByText("JPG", { exact: true })).toBeVisible();
    await expect(page.getByText("image/jpeg")).toBeVisible();
    await expect(page.getByText("Transparency", { exact: true })).toBeVisible();
    await expect(page.getByText("No", { exact: true })).toBeVisible();
    await expect(page.getByText("Last modified")).toBeVisible();
    await expect(page.getByText(/File-level properties only/)).toBeVisible();
  });

  test("PNG shows format and dimensions", async ({ page }) => {
    await upload(page, "photo.png"); // 200×200
    await expect(page.getByText("200 × 200 px")).toBeVisible();
    await expect(page.getByText("PNG", { exact: true })).toBeVisible();
    await expect(page.getByText("1:1")).toBeVisible();
  });

  test("copy metadata to clipboard", async ({ page, context }) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await upload(page, "photo.jpg");
    await page.getByRole("button", { name: /Copy metadata/ }).click();
    await expect(page.getByText(/copied to clipboard/i)).toBeVisible({ timeout: 5000 });
    const clip = await page.evaluate(() => navigator.clipboard.readText());
    expect(clip).toContain("File name: photo.jpg");
    expect(clip).toContain("Dimensions: 300 × 200 px");
  });

  test("invalid and corrupt files are rejected", async ({ page }) => {
    await page.goto("/tools/image-metadata-viewer");
    await page.locator('input[type="file"]').setInputFiles(F("notes.txt"));
    await expect(page.locator(".toast")).toBeVisible({ timeout: 5000 });
    await expect(page.getByText("Image properties")).toHaveCount(0);
    await page.locator('input[type="file"]').setInputFiles(F("corrupt.png"));
    await expect(page.locator(".toast").first()).toBeVisible({ timeout: 15000 });
    await expect(page.getByText("Image properties")).toHaveCount(0);
  });
});
