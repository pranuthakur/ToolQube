import { test, expect, type Page } from "@playwright/test";
import * as fs from "fs";
import * as path from "path";
import { gotoTool } from "./readiness";

const F = (n: string) => path.join(__dirname, "fixtures", n);
const OUT = path.join(__dirname, "results");
fs.mkdirSync(OUT, { recursive: true });

async function upload(page: Page, fixture: string) {
  await gotoTool(page, "docx-to-pdf");
  await page.locator('input[type="file"]').setInputFiles(F(fixture));
  await expect(page.getByText(fixture)).toBeVisible({ timeout: 10000 });
}

async function convert(page: Page) {
  await page.getByRole("button", { name: "Convert to PDF" }).click();
  const dlBtn = page.getByRole("button", { name: "Download", exact: true }).first();
  await expect(dlBtn).toBeVisible({ timeout: 30000 });
  return dlBtn;
}

test.describe("DOCX to PDF", () => {
  test("route loads; card appears in Document Tools and homepage", async ({ page }) => {
    const res = await page.goto("/tools/docx-to-pdf");
    expect(res?.status()).toBe(200);
    await expect(page.locator("h1")).toContainText("DOCX to PDF");

    await page.goto("/tools?cat=document");
    const main = page.locator("main");
    await expect(main.getByRole("link", { name: /DOCX to PDF/ })).toBeVisible();
    await expect(main.getByRole("link", { name: /DOCX to HTML/ })).toBeVisible();
    await expect(main.getByRole("link", { name: /DOCX to Text/ })).toBeVisible();
    await expect(main.getByRole("link", { name: /TXT to DOCX/ })).toBeVisible();
    await expect(main.getByRole("link", { name: /RTF to Text/ })).toBeVisible();
    await expect(main.getByRole("link", { name: /Merge PDF/ })).toHaveCount(0);

    await page.goto("/");
    await expect(page.locator("main").getByRole("link", { name: /Document Tools/ })).toBeVisible();
  });

  test("convert sample.docx → valid PDF download", async ({ page }) => {
    await upload(page, "sample.docx");
    await expect(page.getByText(/· processed locally/)).toBeVisible();
    const dlBtn = await convert(page);
    const [dl] = await Promise.all([
      page.waitForEvent("download", { timeout: 30000 }),
      dlBtn.click(),
    ]);
    const p = path.join(OUT, "sample.pdf");
    await dl.saveAs(p);
    const head = fs.readFileSync(p).subarray(0, 5).toString("ascii");
    expect(head).toBe("%PDF-");
    expect(fs.statSync(p).size).toBeGreaterThan(1000);
  });

  test("empty docx still produces a PDF", async ({ page }) => {
    await upload(page, "empty.docx");
    await convert(page);
    await expect(page.getByText(/empty\.pdf/)).toBeVisible({ timeout: 15000 });
  });

  test("save output appears in Saved files", async ({ page }) => {
    await upload(page, "sample.docx");
    await convert(page);
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await expect(page.getByText(/saved to Saved files/)).toBeVisible({ timeout: 10000 });
    await page.goto("/tools");
    await expect(page.getByText("sample.pdf", { exact: true })).toBeVisible({ timeout: 10000 });
  });

  test("corrupt docx shows error toast", async ({ page }) => {
    await gotoTool(page, "docx-to-pdf");
    await page.locator('input[type="file"]').setInputFiles(F("corrupt.docx"));
    await page.getByRole("button", { name: "Convert to PDF" }).click();
    await expect(page.locator(".toast")).toBeVisible({ timeout: 10000 });
    await expect(page.getByRole("button", { name: "Download", exact: true })).toHaveCount(0);
  });

  // Delays the lazy engine chunk fetches so docxToPdf stays inside its await
  // phase while the file is swapped — a deterministic stale-async window.
  async function slowFirstConvert(page: Page) {
    await page.route("**/_next/static/chunks/*.js", async (route) => {
      await new Promise((r) => setTimeout(r, 2000));
      await route.continue();
    });
  }

  test("file replaced mid-conversion does not show the old document's result", async ({ page }) => {
    await slowFirstConvert(page);
    await upload(page, "sample.docx");
    await page.getByRole("button", { name: "Convert to PDF" }).click();
    await page.getByRole("button", { name: "Choose different" }).click();
    await page.locator('input[type="file"]').setInputFiles(F("empty.docx"));
    await expect(page.getByText("empty.docx")).toBeVisible({ timeout: 10000 });
    // Wait for the in-flight conversion to settle (button leaves "Processing…").
    await expect(page.getByRole("button", { name: "Convert to PDF" })).toBeVisible({ timeout: 60000 });
    await page.waitForTimeout(500);
    await expect(page.getByRole("button", { name: "Download", exact: true })).toHaveCount(0);
    await expect(page.getByText("sample.pdf")).toHaveCount(0);
    // The newly selected file still converts normally afterwards.
    await page.getByRole("button", { name: "Convert to PDF" }).click();
    await expect(page.getByText(/empty\.pdf/)).toBeVisible({ timeout: 30000 });
  });

  test("file removed mid-conversion does not restore a result", async ({ page }) => {
    await slowFirstConvert(page);
    await upload(page, "sample.docx");
    await page.getByRole("button", { name: "Convert to PDF" }).click();
    await page.getByRole("button", { name: "Remove sample.docx" }).click();
    await expect(page.locator('input[type="file"]')).toBeVisible({ timeout: 10000 });
    await expect(page.getByRole("button", { name: "Convert to PDF" })).toBeVisible({ timeout: 60000 });
    await page.waitForTimeout(500);
    await expect(page.getByRole("button", { name: "Download", exact: true })).toHaveCount(0);
    await expect(page.getByText("sample.pdf")).toHaveCount(0);
  });

  test("non-docx file is rejected", async ({ page }) => {
    await gotoTool(page, "docx-to-pdf");
    await page.locator('input[type="file"]').setInputFiles(F("notes.txt"));
    await expect(page.locator(".toast")).toBeVisible({ timeout: 5000 });
    await expect(page.getByRole("button", { name: "Convert to PDF" })).toBeDisabled();
  });
});
