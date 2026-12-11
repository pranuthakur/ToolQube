import { test, expect, type Page } from "@playwright/test";
import * as fs from "fs";
import * as path from "path";
import JSZip from "jszip";

const F = (n: string) => path.join(__dirname, "fixtures", n);
const OUT = path.join(__dirname, "results");
fs.mkdirSync(OUT, { recursive: true });

const editor = (page: Page) => page.getByLabel("Document text");
const titleInput = (page: Page) => page.getByLabel("Document title");

test.describe("TXT to DOCX", () => {
  test("route loads", async ({ page }) => {
    const res = await page.goto("/tools/txt-to-docx");
    expect(res?.status()).toBe(200);
    await expect(page.locator("h1")).toContainText("TXT to DOCX");
  });

  test("generate button disabled with empty text", async ({ page }) => {
    await page.goto("/tools/txt-to-docx");
    await page.waitForTimeout(400);
    await expect(page.getByRole("button", { name: "Generate DOCX" })).toBeDisabled();
  });

  test("text + title → valid .docx with content", async ({ page }) => {
    await page.goto("/tools/txt-to-docx");
    await page.waitForTimeout(400);
    await editor(page).fill("Hello DOCX world.\nSecond paragraph here.");
    await titleInput(page).fill("My Test Doc");
    await page.getByRole("button", { name: "Generate DOCX" }).click();
    const dlBtn = page.getByRole("button", { name: "Download", exact: true }).first();
    await expect(dlBtn).toBeVisible({ timeout: 30000 });
    const [dl] = await Promise.all([
      page.waitForEvent("download", { timeout: 30000 }),
      dlBtn.click(),
    ]);
    const p = path.join(OUT, "generated.docx");
    await dl.saveAs(p);
    expect(dl.suggestedFilename()).toContain(".docx");

    // verify it's a real docx: zip containing word/document.xml with our text
    const zip = await JSZip.loadAsync(fs.readFileSync(p));
    expect(zip.file("word/document.xml")).toBeTruthy();
    const xml = await zip.file("word/document.xml")!.async("string");
    expect(xml).toContain("Hello DOCX world.");
    expect(xml).toContain("Second paragraph here.");
    expect(xml).toContain("My Test Doc");
  });

  test("unicode and line breaks preserved", async ({ page }) => {
    await page.goto("/tools/txt-to-docx");
    await page.waitForTimeout(400);
    await editor(page).fill("Line one café\nLine two — 中文测试\n\nLine four emoji 😀");
    await page.getByRole("button", { name: "Generate DOCX" }).click();
    const dlBtn = page.getByRole("button", { name: "Download", exact: true }).first();
    await expect(dlBtn).toBeVisible({ timeout: 30000 });
    const [dl] = await Promise.all([
      page.waitForEvent("download", { timeout: 30000 }),
      dlBtn.click(),
    ]);
    const p = path.join(OUT, "unicode.docx");
    await dl.saveAs(p);
    const zip = await JSZip.loadAsync(fs.readFileSync(p));
    const xml = await zip.file("word/document.xml")!.async("string");
    expect(xml).toContain("café");
    expect(xml).toContain("中文测试");
    expect(xml).toContain("😀");
    // each source line became its own w:p (empty lines emit <w:p/>)
    expect((xml.match(/<w:p[\s>/]/g) ?? []).length).toBeGreaterThanOrEqual(4);
  });

  test("upload .txt fills the editor", async ({ page }) => {
    await page.goto("/tools/txt-to-docx");
    await page.waitForTimeout(400);
    // the compact upload zone has its own file input — pick the last one
    const inputs = page.locator('input[type="file"]');
    await inputs.last().setInputFiles(F("sample.txt"));
    await expect(editor(page)).toHaveValue(/First line of the sample text file\./, { timeout: 10000 });
    await expect(titleInput(page)).toHaveValue("sample");
  });

  test("round-trip: generated docx parses back via DOCX to Text", async ({ page }) => {
    await page.goto("/tools/txt-to-docx");
    await page.waitForTimeout(400);
    await editor(page).fill("Round trip paragraph one.\nRound trip paragraph two.");
    await page.getByRole("button", { name: "Generate DOCX" }).click();
    const dlBtn = page.getByRole("button", { name: "Download", exact: true }).first();
    await expect(dlBtn).toBeVisible({ timeout: 30000 });
    const [dl] = await Promise.all([
      page.waitForEvent("download", { timeout: 30000 }),
      dlBtn.click(),
    ]);
    const p = path.join(OUT, "roundtrip.docx");
    await dl.saveAs(p);

    await page.goto("/tools/docx-to-text");
    await page.locator('input[type="file"]').setInputFiles(p);
    await page.getByRole("button", { name: "Extract text" }).click();
    const val = await page.getByLabel("Extracted text").inputValue({ timeout: 15000 });
    expect(val).toContain("Round trip paragraph one.");
    expect(val).toContain("Round trip paragraph two.");
  });
});
