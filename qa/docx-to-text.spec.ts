import { test, expect, type Page } from "@playwright/test";
import * as fs from "fs";
import * as path from "path";

const F = (n: string) => path.join(__dirname, "fixtures", n);
const OUT = path.join(__dirname, "results");
fs.mkdirSync(OUT, { recursive: true });

async function extract(page: Page, fixture = "sample.docx") {
  await page.goto("/tools/docx-to-text");
  await page.waitForTimeout(400); // hydration before file input is live
  await page.locator('input[type="file"]').setInputFiles(F(fixture));
  await expect(page.getByText(fixture)).toBeVisible({ timeout: 10000 });
  await page.getByRole("button", { name: "Extract text" }).click();
  await expect(page.getByLabel("Extracted text")).not.toHaveValue("", { timeout: 15000 });
}

test.describe("DOCX to Text", () => {
  test("route loads", async ({ page }) => {
    const res = await page.goto("/tools/docx-to-text");
    expect(res?.status()).toBe(200);
    await expect(page.locator("h1")).toContainText("DOCX to Text");
  });

  test("extracts headings, paragraphs, lists, table and link text", async ({ page }) => {
    await extract(page);
    const ta = page.getByLabel("Extracted text");
    const val = await ta.inputValue();
    expect(val).toContain("Quarterly Report");
    expect(val).toContain("This is the first paragraph with italic text inside.");
    expect(val).toContain("Details");
    expect(val).toContain("• Bullet one");
    expect(val).toContain("• Bullet two");
    expect(val).toContain("Name\tValue");
    expect(val).toContain("Alpha\tBeta");
    expect(val).toContain("Example link");
  });

  test("unicode and emoji preserved", async ({ page }) => {
    await extract(page);
    const val = await page.getByLabel("Extracted text").inputValue();
    expect(val).toContain("café");
    expect(val).toContain("naïve");
    expect(val).toContain("emoji 😀");
  });

  test("word and character counts shown", async ({ page }) => {
    await extract(page);
    await expect(page.getByText(/\d+ words · [\d,]+ characters/)).toBeVisible();
  });

  test("download .txt contains edited text", async ({ page }) => {
    await extract(page);
    const ta = page.getByLabel("Extracted text");
    await ta.fill("Edited first line.\nSecond edited line.");
    const [dl] = await Promise.all([
      page.waitForEvent("download", { timeout: 15000 }),
      page.getByRole("button", { name: "Download .txt" }).click(),
    ]);
    const p = path.join(OUT, "extracted.txt");
    await dl.saveAs(p);
    const txt = fs.readFileSync(p, "utf8");
    expect(txt).toContain("Edited first line.");
    expect(txt).toContain("Second edited line.");
    expect(txt).not.toContain("Quarterly Report");
  });

  test("copy text works", async ({ page, context }) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await extract(page);
    await page.getByRole("button", { name: "Copy text" }).click();
    const clip = await page.evaluate(() => navigator.clipboard.readText());
    expect(clip).toContain("Quarterly Report");
  });

  test("empty docx produces empty output gracefully", async ({ page }) => {
    await page.goto("/tools/docx-to-text");
    await page.waitForTimeout(400);
    await page.locator('input[type="file"]').setInputFiles(F("empty.docx"));
    await expect(page.getByText("empty.docx")).toBeVisible({ timeout: 10000 });
    await page.getByRole("button", { name: "Extract text" }).click();
    await expect(page.locator(".toast")).toContainText("Text extracted", { timeout: 15000 });
    await expect(page.getByLabel("Extracted text")).toHaveCount(0);
  });

  test("corrupt docx shows error toast", async ({ page }) => {
    await page.goto("/tools/docx-to-text");
    await page.waitForTimeout(400);
    await page.locator('input[type="file"]').setInputFiles(F("corrupt.docx"));
    await expect(page.getByText("corrupt.docx")).toBeVisible({ timeout: 10000 });
    await page.getByRole("button", { name: "Extract text" }).click();
    await expect(page.locator(".toast")).toBeVisible({ timeout: 10000 });
  });

  test("re-upload another docx without refreshing", async ({ page }) => {
    await extract(page, "sample.docx");
    await expect(page.getByLabel("Extracted text")).not.toHaveValue("");
    // file card replaces the dropzone — go back to it, then upload again
    await page.getByRole("button", { name: "Choose different" }).click();
    await page.locator('input[type="file"]').setInputFiles(F("empty.docx"));
    await expect(page.getByText("empty.docx")).toBeVisible({ timeout: 10000 });
    await expect(page.getByLabel("Extracted text")).toHaveCount(0);
  });
});
