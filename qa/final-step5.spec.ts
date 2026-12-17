import { test, expect } from "@playwright/test";
import path from "path";
import fs from "fs";
import { PDFDocument } from "pdf-lib";
import { gotoTool } from "./readiness";

const F = (n: string) => path.join(__dirname, "fixtures", n);
const PDF6 = F("split6.pdf");
const OUT = path.join(__dirname, "fixtures", "final-step5");

async function saveAndCheck(dl: any, name: string) {
  fs.mkdirSync(OUT, { recursive: true });
  const p = path.join(OUT, name);
  await dl.saveAs(p);
  const buf = fs.readFileSync(p);
  expect(buf.subarray(0, 5).toString("latin1")).toBe("%PDF-");
  const doc = await PDFDocument.load(buf);
  console.log(`${name}: ${buf.length}B pages=${doc.getPageCount()}`);
  return doc;
}

test.describe("Final Step5 — extract / rotate / optimize smoke", () => {
  test("Extract Pages: pages 2,4,6 → valid 3-page PDF", async ({ page }) => {
    const errs: string[] = [];
    page.on("pageerror", (e) => errs.push(e.message));
    await gotoTool(page, "extract-pages");
    await page.locator(".dropzone input[type=file]").first().setInputFiles(PDF6);
    await page.waitForTimeout(2000);
    const thumbs = page.locator(".page-thumb");
    for (const i of [1, 3, 5]) await thumbs.nth(i).click();
    const btn = page.locator("main .btn-primary").last();
    await expect(btn).toContainText("Extract 3 page(s)");
    await btn.click();
    const dlBtn = page.getByRole("button", { name: "Download" });
    await expect(dlBtn).toBeVisible({ timeout: 30000 });
    const [dl] = await Promise.all([page.waitForEvent("download"), dlBtn.click()]);
    const doc = await saveAndCheck(dl, "extracted.pdf");
    expect(doc.getPageCount()).toBe(3);
    expect(errs).toEqual([]);
  });

  test("Rotate PDF: all pages +90 → valid PDF, rotation=90", async ({ page }) => {
    const errs: string[] = [];
    page.on("pageerror", (e) => errs.push(e.message));
    await gotoTool(page, "rotate-pdf");
    await page.locator(".dropzone input[type=file]").first().setInputFiles(PDF6);
    await page.waitForTimeout(2000);
    await page.getByRole("button", { name: "+90°" }).click();
    await page.locator("main .btn-primary").last().click();
    const dlBtn = page.getByRole("button", { name: "Download" });
    await expect(dlBtn).toBeVisible({ timeout: 30000 });
    const [dl] = await Promise.all([page.waitForEvent("download"), dlBtn.click()]);
    const doc = await saveAndCheck(dl, "rotated.pdf");
    expect(doc.getPageCount()).toBe(6);
    for (let i = 0; i < 6; i++) expect(doc.getPage(i).getRotation().angle).toBe(90);
    expect(errs).toEqual([]);
  });

  test("Optimize PDF: valid output + honest size messaging", async ({ page }) => {
    const errs: string[] = [];
    page.on("pageerror", (e) => errs.push(e.message));
    await gotoTool(page, "compress-pdf");
    await page.locator(".dropzone input[type=file]").first().setInputFiles(PDF6);
    await page.waitForTimeout(800);
    await page.getByRole("button", { name: "Optimize PDF" }).click();
    const dlBtn = page.getByRole("button", { name: "Download" });
    await expect(dlBtn).toBeVisible({ timeout: 30000 });
    // honest meta: shows real before→after sizes
    const meta = await page.locator("text=/→/").first().innerText();
    console.log("optimize meta:", meta);
    expect(meta).toMatch(/→/);
    const [dl] = await Promise.all([page.waitForEvent("download"), dlBtn.click()]);
    const doc = await saveAndCheck(dl, "optimized.pdf");
    expect(doc.getPageCount()).toBe(6);
    expect(dl.suggestedFilename()).toContain("_optimized.pdf");
    expect(errs).toEqual([]);
  });
});
