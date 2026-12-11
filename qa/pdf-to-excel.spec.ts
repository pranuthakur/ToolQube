import { test, expect, type Page } from "@playwright/test";
import path from "path";
import fs from "fs";
import * as XLSX from "xlsx";

const F = (n: string) => path.join(__dirname, "fixtures", n);
const OUT = path.join(__dirname, "results");
fs.mkdirSync(OUT, { recursive: true });

const BASE = process.env.TOOLQUBE_BASE_URL ?? process.env.PDFNOVA_BASE_URL ?? "http://localhost:3000";

async function uploadAndConvert(page: Page, fixture: string) {
  await page.goto(`${BASE}/tools/pdf-to-excel`);
  await page.locator('input[type="file"]').setInputFiles(F(fixture));
  await expect(page.getByText(fixture).first()).toBeVisible({ timeout: 15000 });
  await page.getByRole("button", { name: "Convert to Excel" }).click();
}

function readXlsx(file: string) {
  const wb = XLSX.readFile(file);
  return {
    names: wb.SheetNames,
    sheets: wb.SheetNames.map((n) => XLSX.utils.sheet_to_json<string[]>(wb.Sheets[n], { header: 1, raw: false })),
  };
}

test.describe("PDF to Excel", () => {
  test("TC1: text-based PDF converts to valid xlsx", async ({ page }) => {
    await uploadAndConvert(page, "text-heavy.pdf");
    const [dl] = await Promise.all([
      page.waitForEvent("download", { timeout: 60000 }),
      page.getByRole("button", { name: "Download" }).click(),
    ]);
    const p = path.join(OUT, "text-heavy.xlsx");
    await dl.saveAs(p);
    const wb = readXlsx(p);
    expect(wb.names.length).toBeGreaterThanOrEqual(1);
    const all = wb.sheets.flat();
    expect(all.some((r) => r.some((c) => String(c).includes("quick brown fox")))).toBe(true);
  });

  test("TC2: table PDF → multi-sheet xlsx with correct cells", async ({ page }) => {
    await uploadAndConvert(page, "excel-table.pdf");
    const [dl] = await Promise.all([
      page.waitForEvent("download", { timeout: 60000 }),
      page.getByRole("button", { name: "Download" }).click(),
    ]);
    const p = path.join(OUT, "excel-table.xlsx");
    await dl.saveAs(p);
    const wb = readXlsx(p);
    expect(wb.names).toEqual(["Page 1", "Page 2"]);

    const s1 = wb.sheets[0];
    const flat1 = s1.map((r) => r.join("|"));
    expect(flat1.some((r) => r.includes("Q1 Sales Report"))).toBe(true);
    expect(flat1.some((r) => r.includes("Region"))).toBe(true);
    // find the row containing "North" and verify columns
    const north = s1.find((r) => r.some((c) => String(c).includes("North")));
    expect(north).toBeTruthy();
    const joined = north!.join("|");
    expect(joined).toContain("1,240");
    expect(joined).toContain("$48,200");
    expect(joined).toContain("A. Rao");

    const s2 = wb.sheets[1];
    const flat2 = s2.map((r) => r.join("|"));
    expect(flat2.some((r) => r.includes("Inventory"))).toBe(true);
    expect(flat2.some((r) => r.includes("A-100"))).toBe(true);
    expect(flat2.some((r) => r.includes("Sprocket"))).toBe(true);
  });

  test("TC3: image-only PDF → friendly no-text error, no xlsx", async ({ page }) => {
    await uploadAndConvert(page, "compress-img.pdf"); // 0 extractable text items
    await expect(page.locator(".toast")).toContainText(/no extractable text|scanned|OCR/i, { timeout: 30000 });
    await expect(page.getByRole("button", { name: "Download" })).toHaveCount(0);
  });

  test("TC4: invalid PDF → graceful error", async ({ page }) => {
    await page.goto(`${BASE}/tools/pdf-to-excel`);
    await page.locator('input[type="file"]').setInputFiles(F("corrupt.pdf"));
    await page.getByRole("button", { name: "Convert to Excel" }).click();
    await expect(page.locator(".toast")).toBeVisible({ timeout: 30000 });
    await expect(page.getByRole("button", { name: "Download" })).toHaveCount(0);
  });

  test("TC5: password-protected PDF → friendly error", async ({ page }) => {
    await page.goto(`${BASE}/tools/pdf-to-excel`);
    await page.locator('input[type="file"]').setInputFiles(F("encrypted.pdf"));
    await page.getByRole("button", { name: "Convert to Excel" }).click();
    await expect(page.locator(".toast")).toBeVisible({ timeout: 30000 });
    const toastText = await page.locator(".toast").last().innerText();
    expect(toastText).toMatch(/password|encrypt/i);
    await expect(page.getByRole("button", { name: "Download" })).toHaveCount(0);
  });

  test("TC6: mobile viewport — upload + convert works", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await uploadAndConvert(page, "excel-table.pdf");
    await expect(page.getByRole("button", { name: "Download" })).toBeVisible({ timeout: 60000 });
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(1);
  });

  test("TC7: saved-file integration — staged PDF loads into tool", async ({ page }) => {
    // upload once (auto-saves to IndexedDB), then stage via Saved Files and reopen
    await page.goto(`${BASE}/tools/pdf-to-excel`);
    await page.locator('input[type="file"]').setInputFiles(F("excel-table.pdf"));
    await expect(page.getByText("excel-table.pdf")).toBeVisible({ timeout: 15000 });
    await page.waitForTimeout(800);
    await page.goto(`${BASE}/tools`);
    const openBtn = page.getByRole("button", { name: /Open excel-table\.pdf in a tool/ });
    await expect(openBtn).toBeVisible({ timeout: 10000 });
    await openBtn.click();
    await page.waitForTimeout(1500);
    // lands on a tool page with the file staged; navigate to pdf-to-excel explicitly
    await page.goto(`${BASE}/tools/pdf-to-excel`);
    await expect(page.getByText("excel-table.pdf").first()).toBeVisible({ timeout: 15000 });
    await page.getByRole("button", { name: "Convert to Excel" }).click();
    await expect(page.getByRole("button", { name: "Download" })).toBeVisible({ timeout: 60000 });
  });
});
