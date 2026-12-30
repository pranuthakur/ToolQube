import { expect, test, type Page } from "@playwright/test";
import { PDFDocument } from "pdf-lib";
import * as path from "node:path";
import { gotoTool } from "./readiness";

// qa/fixtures/encrypted.pdf parses under pdf-lib (ignoreEncryption) but is
// rejected by pdf.js with PasswordException, so it exercises the pdf.js
// loading-task failure path on tools that validate with both libraries.
const ENCRYPTED = path.join(__dirname, "fixtures", "encrypted.pdf");

const GARBAGE = [
  { name: "garbage-a.pdf", mimeType: "application/pdf", buffer: Buffer.from("this is not a pdf file at all") },
  { name: "garbage-b.pdf", mimeType: "application/pdf", buffer: Buffer.from([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x37]) },
  { name: "garbage-c.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4\ntruncated") },
];

async function expectToast(page: Page) {
  await expect(page.locator(".toast").first()).toBeVisible({ timeout: 15_000 });
  await page.waitForTimeout(200);
}

async function uploadEncrypted(page: Page, index: number) {
  // Re-selecting the same path is a no-op for the input, so copy via buffer.
  const { readFileSync } = await import("node:fs");
  await page.locator('input[data-upload-ready="true"]').first().setInputFiles({
    name: `encrypted-${index}.pdf`, mimeType: "application/pdf",
    buffer: readFileSync(ENCRYPTED),
  });
  await expectToast(page);
}

async function uploadGarbage(page: Page, index: number) {
  const file = GARBAGE[index % GARBAGE.length];
  await page.locator('input[data-upload-ready="true"]').first().setInputFiles({
    name: `${file.name}-${index}`, mimeType: file.mimeType, buffer: file.buffer,
  });
  await expectToast(page);
}

test("PDF Page Size Changer does not retain workers after repeated encrypted uploads", async ({ page }) => {
  await gotoTool(page, "pdf-page-size-changer");
  const baseline = page.workers().length;
  for (let i = 0; i < 10; i++) await uploadEncrypted(page, i);
  await expect.poll(() => page.workers().length, { timeout: 20_000 }).toBe(baseline);
});

test("PDF Page Size Changer does not retain workers after repeated malformed uploads", async ({ page }) => {
  await gotoTool(page, "pdf-page-size-changer");
  const baseline = page.workers().length;
  for (let i = 0; i < 10; i++) await uploadGarbage(page, i);
  await expect.poll(() => page.workers().length, { timeout: 20_000 }).toBe(baseline);
});

test("PDF Page Size Changer releases workers after mixed valid and failing uploads", async ({ page }) => {
  const source = await PDFDocument.create();
  source.addPage([300, 400]).drawText("worker lifecycle", { x: 30, y: 200, size: 14 });
  const valid = { name: "valid.pdf", mimeType: "application/pdf", buffer: Buffer.from(await source.save()) };
  await gotoTool(page, "pdf-page-size-changer");
  const baseline = page.workers().length;
  for (let i = 0; i < 6; i++) {
    if (i % 2 === 0) {
      await page.locator('input[data-upload-ready="true"]').first().setInputFiles(valid);
      await expect(page.getByAltText("Original PDF first page")).toBeVisible({ timeout: 20_000 });
      await page.getByRole("button", { name: "Start over" }).click();
    } else {
      await uploadEncrypted(page, i);
    }
  }
  await expect.poll(() => page.workers().length, { timeout: 20_000 }).toBe(baseline);
});

test("PDF Page Size Changer still processes a valid PDF after failures", async ({ page }) => {
  const source = await PDFDocument.create();
  source.addPage([300, 400]).drawText("recovered", { x: 30, y: 200, size: 14 });
  const valid = { name: "recovered.pdf", mimeType: "application/pdf", buffer: Buffer.from(await source.save()) };
  await gotoTool(page, "pdf-page-size-changer");
  for (let i = 0; i < 3; i++) await uploadEncrypted(page, i);
  await page.locator('input[data-upload-ready="true"]').first().setInputFiles(valid);
  await expect(page.getByAltText("Original PDF first page")).toBeVisible({ timeout: 20_000 });
  await page.getByRole("button", { name: "Create resized PDF" }).click();
  await expect(page.getByTestId("result-download")).toBeVisible({ timeout: 60_000 });
});

test("PDF Flatten does not retain workers after encrypted uploads", async ({ page }) => {
  await gotoTool(page, "pdf-flatten");
  const baseline = page.workers().length;
  for (let i = 0; i < 6; i++) await uploadEncrypted(page, i);
  await expect.poll(() => page.workers().length, { timeout: 20_000 }).toBe(baseline);
});

test("PDF to Text does not retain workers after malformed uploads", async ({ page }) => {
  await gotoTool(page, "pdf-to-text");
  const baseline = page.workers().length;
  for (let i = 0; i < 6; i++) await uploadGarbage(page, i);
  await expect.poll(() => page.workers().length, { timeout: 20_000 }).toBe(baseline);
});

test("PDF to Text does not retain workers after encrypted uploads", async ({ page }) => {
  await gotoTool(page, "pdf-to-text");
  const baseline = page.workers().length;
  for (let i = 0; i < 6; i++) await uploadEncrypted(page, i);
  await expect.poll(() => page.workers().length, { timeout: 20_000 }).toBe(baseline);
});
