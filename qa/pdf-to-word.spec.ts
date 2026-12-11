import { test, expect, type Page } from "@playwright/test";
import * as fs from "fs";
import * as path from "path";
import JSZip from "jszip";

const F = (n: string) => path.join(__dirname, "fixtures", n);
const OUT = path.join(__dirname, "results");
fs.mkdirSync(OUT, { recursive: true });

async function upload(page: Page, fixture: string) {
  await page.goto("/tools/pdf-to-word");
  await page.waitForTimeout(400);
  await page.locator('input[type="file"]').setInputFiles(F(fixture));
  await expect(page.getByText(/pages? ·|\d+ pages/).first()).toBeVisible({ timeout: 30000 });
}

test.describe("PDF to Word", () => {
  test("route loads with title and category", async ({ page }) => {
    const res = await page.goto("/tools/pdf-to-word");
    expect(res?.status()).toBe(200);
    await expect(page.locator("h1")).toContainText("PDF to Word");
    await expect(page.getByText("PDF Tools · Convert")).toBeVisible();
  });

  test("multi-page PDF extracts text and shows preview + stats", async ({ page }) => {
    await upload(page, "text-heavy.pdf");
    await expect(page.getByText(/4 pages/)).toBeVisible();
    await expect(page.getByText("Extracted text preview")).toBeVisible();
    const preview = page.locator("pre").first();
    await expect(preview).not.toContainText("(no text extracted)");
    const txt = await preview.innerText();
    expect(txt.trim().length).toBeGreaterThan(100);
    // convert button enabled
    await expect(page.getByRole("button", { name: "Convert to DOCX" })).toBeEnabled();
  });

  test("produces a valid DOCX with document.xml content", async ({ page }) => {
    await upload(page, "doc2.pdf");
    await page.getByRole("button", { name: "Convert to DOCX" }).click();
    const dlBtn = page.getByRole("button", { name: "Download", exact: true }).first();
    await expect(dlBtn).toBeVisible({ timeout: 30000 });
    const [dl] = await Promise.all([
      page.waitForEvent("download", { timeout: 30000 }),
      dlBtn.click(),
    ]);
    expect(dl.suggestedFilename()).toMatch(/\.docx$/);
    const p = path.join(OUT, dl.suggestedFilename());
    await dl.saveAs(p);
    const zip = await JSZip.loadAsync(fs.readFileSync(p));
    expect(zip.file("word/document.xml")).toBeTruthy();
    const docXml = await zip.file("word/document.xml")!.async("string");
    expect(docXml).toContain("<w:document");
    expect(docXml).toContain("<w:p>");
    // extracted text made it into the document
    expect(docXml).toMatch(/<w:t[^>]*>[^<]+<\/w:t>/);
  });

  test("image-only / textless PDF disables conversion with notice", async ({ page }) => {
    await page.goto("/tools/pdf-to-word");
    await page.waitForTimeout(400);
    await page.locator('input[type="file"]').setInputFiles(F("merge-a.pdf")); // vector-only, no text
    await expect(page.locator("pre").first()).toContainText("(no text extracted)", { timeout: 30000 });
    await expect(page.getByRole("button", { name: "Convert to DOCX" })).toBeDisabled();
  });

  test("corrupt PDF shows error", async ({ page }) => {
    await page.goto("/tools/pdf-to-word");
    await page.waitForTimeout(400);
    await page.locator('input[type="file"]').setInputFiles(F("corrupt.pdf"));
    await expect(page.getByText(/could not read|corrupted|password/i)).toBeVisible({ timeout: 15000 });
  });

  test("non-PDF file is rejected", async ({ page }) => {
    await page.goto("/tools/pdf-to-word");
    await page.waitForTimeout(400);
    await page.locator('input[type="file"]').setInputFiles(F("sample.csv"));
    await expect(page.getByText(/drop a pdf/i)).toBeVisible({ timeout: 10000 });
  });
});
