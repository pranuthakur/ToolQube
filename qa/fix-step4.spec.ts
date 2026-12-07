import { test, expect } from "@playwright/test";
import path from "path";
import fs from "fs";
import { PDFDocument } from "pdf-lib";

const F = (n: string) => path.join(__dirname, "fixtures", n);
const OUT = path.join(__dirname, "fixtures", "step4-out");

// efficient/small jpeg, larger jpeg, png, webp
const CASES: [string, string][] = [
  ["img2.jpg", "small-jpg"],
  ["photo.jpg", "large-jpg"],
  ["photo.png", "png"],
  ["photo.webp", "webp"],
];

async function convert(page: any, file: string, quality: string, outName: string) {
  await page.goto("/tools/image-to-pdf");
  await page.locator(".dropzone input[type=file]").first().setInputFiles(F(file));
  await page.waitForTimeout(800);
  // quality select is the 5th select in the options grid
  await page.locator("select.input").nth(4).selectOption(quality);
  await page.getByRole("button", { name: "Convert to PDF" }).click();
  await expect(page.getByRole("button", { name: "Download" })).toBeVisible({ timeout: 30000 });
  const [dl] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: "Download" }).click(),
  ]);
  const p = path.join(OUT, outName);
  fs.mkdirSync(OUT, { recursive: true });
  await dl.saveAs(p);
  return p;
}

test.describe("Step4 — Image to PDF quality label", () => {
  test("no '(smaller)' promise in quality options", async ({ page }) => {
    await page.goto("/tools/image-to-pdf");
    await page.locator(".dropzone input[type=file]").first().setInputFiles(F("img2.jpg"));
    await page.waitForTimeout(600);
    const opts = await page.locator("select.input").nth(4).locator("option").allTextContents();
    console.log("quality options:", opts);
    expect(opts.join("|")).not.toMatch(/smaller/i);
    expect(opts).toContain("High");
    expect(opts).toContain("Standard");
  });

  test("all presets × formats produce valid PDFs; sizes recorded honestly", async ({ page }) => {
    for (const [file, tag] of CASES) {
      for (const q of ["high", "standard"] as const) {
        const p = await convert(page, file, q, `${tag}-${q}.pdf`);
        const buf = fs.readFileSync(p);
        const doc = await PDFDocument.load(buf);
        expect(doc.getPageCount()).toBe(1);
        const src = fs.statSync(F(file)).size;
        console.log(`${tag} ${q}: src=${src}B pdf=${buf.length}B (${((buf.length - src) / src * 100).toFixed(1)}% vs src) pages=${doc.getPageCount()}`);
      }
    }
  });
});
