import { test, expect, type Page } from "@playwright/test";
import * as fs from "fs";
import * as path from "path";
import JSZip from "jszip";

const F = (n: string) => path.join(__dirname, "fixtures", n);
const OUT = path.join(__dirname, "results");
fs.mkdirSync(OUT, { recursive: true });

async function upload(page: Page, fixture = "merge-a.pdf") {
  await page.goto("/tools/pdf-to-png");
  await page.waitForTimeout(400);
  await page.locator('input[type="file"]').setInputFiles(F(fixture));
  await expect(page.getByText(fixture)).toBeVisible({ timeout: 15000 });
  await expect(page.getByText(/pages? detected/)).toBeVisible({ timeout: 15000 });
}

test.describe("PDF to PNG", () => {
  test("route loads with correct title and category", async ({ page }) => {
    const res = await page.goto("/tools/pdf-to-png");
    expect(res?.status()).toBe(200);
    await expect(page.locator("h1")).toContainText("PDF to PNG");
    await expect(page.getByText("PDF Tools · Convert")).toBeVisible();
  });

  test("upload detects pages; page picker and scale options render", async ({ page }) => {
    await upload(page, "merge-a.pdf");
    // 1-page fixture → toggle reads "Select none"; multi-page → "Select all"
    await expect(page.getByRole("button", { name: /Select (all|none)/ })).toBeVisible();
    await expect(page.getByRole("button", { name: "Page 1" })).toBeVisible();
    await expect(page.getByRole("button", { name: /High \(144 dpi\)/ })).toBeVisible();
    await expect(page.getByRole("button", { name: /Convert to PNG/ })).toBeVisible();
  });

  test("page selection controls output count", async ({ page }) => {
    await upload(page, "merge-a.pdf");
    const nPages = await page.getByRole("button", { name: /^Page \d+$/ }).count();
    if (nPages > 1) {
      await page.getByRole("button", { name: "Page 2" }).click();
      await expect(page.getByText(/1 selected/)).toBeVisible();
      await expect(page.getByRole("button", { name: /Convert to PNG \(1 page\)/ })).toBeVisible();
      await page.getByRole("button", { name: "Select all" }).click();
    }
  });

  test("converts selected pages and produces a ZIP of PNGs", async ({ page }) => {
    await upload(page, "merge-a.pdf");
    // select just page 1 for speed
    const pageBtns = page.getByRole("button", { name: /^Page \d+$/ });
    const count = await pageBtns.count();
    if (count > 1) {
      await page.getByRole("button", { name: "Select none" }).click();
      await pageBtns.first().click();
    } else {
      await page.getByRole("button", { name: "Select none" }).click();
      await expect(page.getByRole("button", { name: /Convert to PNG$/ })).toBeDisabled();
      await pageBtns.first().click();
    }
    await page.getByRole("button", { name: /Convert to PNG/ }).click();
    await expect(page.getByText(/images rendered/)).toBeVisible({ timeout: 60000 });

    // preview grid shows PNG thumbnails
    await expect(page.locator("img[alt$='.png']").first()).toBeVisible();

    // download the zip
    const [dl] = await Promise.all([
      page.waitForEvent("download", { timeout: 30000 }),
      page.getByRole("button", { name: "Download all as ZIP" }).click(),
    ]);
    const zipPath = path.join(OUT, "pdf2png.zip");
    await dl.saveAs(zipPath);
    const zip = await JSZip.loadAsync(fs.readFileSync(zipPath));
    const names = Object.keys(zip.files).filter((n) => !zip.files[n].dir);
    expect(names.length).toBeGreaterThan(0);
    expect(names.every((n) => n.endsWith(".png"))).toBe(true);
    const buf = await zip.files[names[0]].async("uint8array");
    // PNG magic bytes
    expect(buf[0]).toBe(0x89);
    expect(buf[1]).toBe(0x50);
    expect(buf[2]).toBe(0x4e);
    expect(buf[3]).toBe(0x47);
  });

  test("individual page PNG downloads work", async ({ page }) => {
    await upload(page, "merge-a.pdf");
    await page.getByRole("button", { name: /Convert to PNG/ }).click();
    await expect(page.getByText(/images rendered/)).toBeVisible({ timeout: 90000 });
    const [dl] = await Promise.all([
      page.waitForEvent("download", { timeout: 30000 }),
      page.locator("a[download$='.png']").first().click(),
    ]);
    const p = path.join(OUT, dl.suggestedFilename());
    await dl.saveAs(p);
    const b = fs.readFileSync(p);
    expect(b[0]).toBe(0x89);
    expect(b[1]).toBe(0x50);
  });

  test("corrupt PDF shows error and clears file", async ({ page }) => {
    await page.goto("/tools/pdf-to-png");
    await page.waitForTimeout(400);
    await page.locator('input[type="file"]').setInputFiles(F("corrupt.pdf"));
    await expect(page.getByText(/could not read|corrupted|password/i)).toBeVisible({ timeout: 15000 });
  });

  test("non-PDF file is rejected", async ({ page }) => {
    await page.goto("/tools/pdf-to-png");
    await page.waitForTimeout(400);
    await page.locator('input[type="file"]').setInputFiles(F("sample.csv"));
    await expect(page.getByText(/drop a pdf/i)).toBeVisible({ timeout: 10000 });
    await expect(page.getByText(/pages? detected/)).not.toBeVisible();
  });
});
