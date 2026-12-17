import { test, expect } from "@playwright/test";
import path from "path";
import fs from "fs";
import { PDFDocument } from "pdf-lib";
import { gotoTool } from "./readiness";

const F = (n: string) => path.join(__dirname, "fixtures", n);
const OUT = path.join(__dirname, "fixtures", "final-step4");

async function saveAndCheck(dl: any, name: string, expectedPages: number) {
  fs.mkdirSync(OUT, { recursive: true });
  const p = path.join(OUT, name);
  await dl.saveAs(p);
  const buf = fs.readFileSync(p);
  const head = buf.subarray(0, 5).toString("latin1");
  expect(head).toBe("%PDF-");
  const doc = await PDFDocument.load(buf);
  expect(doc.getPageCount()).toBe(expectedPages);
  console.log(`${name}: ${buf.length}B header=${JSON.stringify(head)} pages=${doc.getPageCount()}`);
}

test.describe("Final Step4 — core PDF ops smoke", () => {
  test("Merge PDF: merge-a(1p)+merge-b(2p) → valid 3-page PDF", async ({ page }) => {
    const errs: string[] = [];
    page.on("pageerror", (e) => errs.push(e.message));
    await gotoTool(page, "merge-pdf");
    await page.locator(".dropzone input[type=file]").first().setInputFiles([F("merge-a.pdf"), F("merge-b.pdf")]);
    await page.waitForTimeout(800);
    await page.getByRole("button", { name: "Merge PDFs" }).click();
    const dlBtn = page.getByRole("button", { name: "Download" });
    await expect(dlBtn).toBeVisible({ timeout: 30000 });
    const [dl] = await Promise.all([page.waitForEvent("download"), dlBtn.click()]);
    await saveAndCheck(dl, "merged.pdf", 3);
    expect(errs).toEqual([]);
  });

  test("Split PDF: range 1-3 of 6 → valid 3-page PDF", async ({ page }) => {
    const errs: string[] = [];
    page.on("pageerror", (e) => errs.push(e.message));
    await gotoTool(page, "split-pdf");
    await page.locator(".dropzone input[type=file]").first().setInputFiles(F("split6.pdf"));
    await page.waitForTimeout(1500);
    const nums = page.locator('input[type="number"]');
    await nums.nth(0).fill("1");
    await nums.nth(1).fill("3");
    await page.getByRole("button", { name: /Extract pages/ }).click();
    const dlBtn = page.getByRole("button", { name: "Download" });
    await expect(dlBtn).toBeVisible({ timeout: 30000 });
    const [dl] = await Promise.all([page.waitForEvent("download"), dlBtn.click()]);
    await saveAndCheck(dl, "split-p1-3.pdf", 3);
    expect(errs).toEqual([]);
  });

  test("Organize PDF: reorder page 1 right → valid 6-page PDF", async ({ page }) => {
    const errs: string[] = [];
    page.on("pageerror", (e) => errs.push(e.message));
    await gotoTool(page, "organize-pdf");
    await page.locator(".dropzone input[type=file]").first().setInputFiles(F("split6.pdf"));
    await expect(page.locator('button[aria-label="Move right"]').first()).toBeVisible({ timeout: 30000 });
    await page.locator('button[aria-label="Move right"]').first().click();
    const exportBtn = page.locator("main .btn-primary").last();
    await expect(exportBtn).toBeEnabled();
    await exportBtn.click();
    const dlBtn = page.getByRole("button", { name: "Download" });
    await expect(dlBtn).toBeVisible({ timeout: 30000 });
    const [dl] = await Promise.all([page.waitForEvent("download"), dlBtn.click()]);
    await saveAndCheck(dl, "organized.pdf", 6);
    expect(errs).toEqual([]);
  });
});
