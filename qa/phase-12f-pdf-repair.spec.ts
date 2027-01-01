import { test, expect, type Page } from "@playwright/test";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";
import { readFileSync, writeFileSync } from "node:fs";
import { gotoTool, waitForToolReady } from "./readiness";

const upload = (page: Page) => page.locator('input[data-upload-ready=true]').first();
const action = (page: Page) => page.getByRole("button", { name: "Repair PDF", exact: true });
const result = (page: Page) => page.getByTestId("result-download");
const toast = (page: Page) => page.locator(".toast").first();

async function downloadBytes(page: Page): Promise<Buffer> {
  const [file] = await Promise.all([page.waitForEvent("download"), result(page).click()]);
  return readFileSync(await file.path());
}

test.describe("phase 12f pdf repair", () => {
  test("valid 3-page PDF repairs and stays readable", async ({ page }) => {
    await gotoTool(page, "pdf-repair");
    await upload(page).setInputFiles("qa/pdf-samples/phase-12f/valid-3page.pdf");
    await action(page).click();
    await expect(result(page)).toBeVisible({ timeout: 60_000 });
    const bytes = await downloadBytes(page);
    expect(bytes.subarray(0, 5).toString()).toBe("%PDF-");
    const pdf = await getDocument({ data: Uint8Array.from(bytes), verbosity: 0 }).promise;
    expect(pdf.numPages).toBe(3);
    const page1 = await (await pdf.getPage(1)).getTextContent();
    expect(page1.items.map((i: any) => i.str).join(" ")).toContain("PAGE-1");
    await pdf.destroy();
  });

  test("damaged xref PDF repairs and stays readable", async ({ page }) => {
    await gotoTool(page, "pdf-repair");
    await upload(page).setInputFiles("qa/pdf-samples/phase-12f/damaged-xref.pdf");
    await action(page).click();
    await expect(result(page)).toBeVisible({ timeout: 60_000 });
    const bytes = await downloadBytes(page);
    expect(bytes.subarray(0, 5).toString()).toBe("%PDF-");
    const pdf = await getDocument({ data: Uint8Array.from(bytes), verbosity: 0 }).promise;
    expect(pdf.numPages).toBe(3);
    await pdf.destroy();
  });

  test("damaged trailer PDF repairs and stays readable", async ({ page }) => {
    await gotoTool(page, "pdf-repair");
    await upload(page).setInputFiles("qa/pdf-samples/phase-12f/damaged-trailer.pdf");
    await action(page).click();
    await expect(result(page)).toBeVisible({ timeout: 60_000 });
    const bytes = await downloadBytes(page);
    expect(bytes.subarray(0, 5).toString()).toBe("%PDF-");
    const pdf = await getDocument({ data: Uint8Array.from(bytes), verbosity: 0 }).promise;
    expect(pdf.numPages).toBe(3);
    await pdf.destroy();
  });

  test("truncated PDF is rejected", async ({ page }) => {
    await gotoTool(page, "pdf-repair");
    await upload(page).setInputFiles("qa/pdf-samples/phase-12f/truncated-mid-stream.pdf");
    await action(page).click();
    await expect(toast(page)).toBeVisible({ timeout: 30_000 });
    await expect(result(page)).toHaveCount(0);
  });

  test("non-PDF is rejected", async ({ page }) => {
    await gotoTool(page, "pdf-repair");
    await upload(page).setInputFiles("qa/pdf-samples/phase-12f/not-a-pdf.pdf");
    await action(page).click();
    await expect(toast(page)).toBeVisible({ timeout: 30_000 });
    await expect(result(page)).toHaveCount(0);
  });

  test("empty PDF is rejected", async ({ page }) => {
    await gotoTool(page, "pdf-repair");
    await upload(page).setInputFiles("qa/pdf-samples/phase-12f/empty.pdf");
    await action(page).click();
    await expect(toast(page)).toBeVisible({ timeout: 30_000 });
    await expect(result(page)).toHaveCount(0);
  });

  test("encrypted PDF is rejected", async ({ page }) => {
    await gotoTool(page, "pdf-repair");
    await upload(page).setInputFiles("qa/pdf-samples/phase-12f/encrypted.pdf");
    await action(page).click();
    await expect(toast(page)).toBeVisible({ timeout: 30_000 });
    await expect(result(page)).toHaveCount(0);
  });
});