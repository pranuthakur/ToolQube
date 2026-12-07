import { test, expect } from "@playwright/test";
import path from "path";
import fs from "fs";
import { PDFDocument } from "pdf-lib";

const PDF6 = path.join(__dirname, "fixtures", "split6.pdf");
const TXT = path.join(__dirname, "fixtures", "text-heavy.pdf");

test.describe("Step5 — Optimize PDF honest naming", () => {
  test("tool listing + page heading say Optimize, not Compress", async ({ page }) => {
    await page.goto("/tools");
    const card = page.getByRole("link", { name: /Optimize PDF/ }).first();
    await expect(card).toBeVisible();
    await expect(page.getByRole("link", { name: /Compress PDF/ })).toHaveCount(0);
    await card.click();
    await expect(page).toHaveURL(/compress-pdf/);
    await expect(page.getByRole("heading", { name: /Optimize PDF/ }).first()).toBeVisible();
    // honest description present
    await expect(page.getByText(/may not reduce file size|lossless/i).first()).toBeVisible();
  });

  test("optimize produces valid PDF, preserves pages, honest size meta", async ({ page }) => {
    await page.goto("/tools/compress-pdf");
    await page.locator(".dropzone input[type=file]").first().setInputFiles(PDF6);
    await page.waitForTimeout(600);
    await page.getByRole("button", { name: "Optimize PDF" }).click();
    await expect(page.getByRole("button", { name: "Download" })).toBeVisible({ timeout: 30000 });
    // meta message must be honest (shows delta or 'no reduction')
    const meta = await page.locator("text=/no reduction|already optimal|−|→/").first().textContent();
    console.log("meta:", meta);
    expect(meta).toMatch(/→/);
    const [dl] = await Promise.all([
      page.waitForEvent("download"),
      page.getByRole("button", { name: "Download" }).click(),
    ]);
    const p = path.join(__dirname, "fixtures", "step5-out.pdf");
    fs.mkdirSync(path.dirname(p), { recursive: true });
    await dl.saveAs(p);
    expect(dl.suggestedFilename()).toContain("_optimized.pdf");
    const doc = await PDFDocument.load(fs.readFileSync(p));
    expect(doc.getPageCount()).toBe(6);
    console.log(`optimized: ${fs.statSync(p).size}B, 6 pages`);
  });
});
