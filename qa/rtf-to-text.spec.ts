import { test, expect, type Page } from "@playwright/test";
import * as fs from "fs";
import * as path from "path";
import { gotoTool } from "./readiness";

const F = (n: string) => path.join(__dirname, "fixtures", n);
const OUT = path.join(__dirname, "results");
fs.mkdirSync(OUT, { recursive: true });

async function extract(page: Page, fixture = "sample.rtf") {
  await gotoTool(page, "rtf-to-text");
  await page.locator('input[type="file"]').setInputFiles(F(fixture));
  await expect(page.getByText(fixture)).toBeVisible({ timeout: 10000 });
  await page.getByRole("button", { name: "Extract text" }).click();
  await expect(page.getByLabel("Extracted text")).not.toHaveValue("", { timeout: 15000 });
}

test.describe("RTF to Text", () => {
  test("route loads", async ({ page }) => {
    const res = await page.goto("/tools/rtf-to-text");
    expect(res?.status()).toBe(200);
    await expect(page.locator("h1")).toContainText("RTF to Text");
  });

  test("extracts text without RTF control codes", async ({ page }) => {
    await extract(page);
    const val = await page.getByLabel("Extracted text").inputValue();
    expect(val).toContain("Hello bold and italic world!");
    expect(val).toContain("Second paragraph with é accent.");
    expect(val).toContain("a link");
    // control words / destinations must not leak through
    expect(val).not.toContain("fonttbl");
    expect(val).not.toContain("colortbl");
    expect(val).not.toContain("fldinst");
    expect(val).not.toContain("HYPERLINK");
    expect(val).not.toContain("\\par");
    expect(val).not.toContain("\\b");
  });

  test("unicode escapes and paragraph breaks", async ({ page }) => {
    await extract(page);
    const val = await page.getByLabel("Extracted text").inputValue();
    expect(val).toContain("中文");
    // \par produced real line breaks
    expect(val).toMatch(/world!\n/);
    expect(val).toMatch(/accent\.\n/);
  });

  test("word and character counts shown", async ({ page }) => {
    await extract(page);
    await expect(page.getByText(/\d+ words · [\d,]+ characters/)).toBeVisible();
  });

  test("copy text works", async ({ page, context }) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await extract(page);
    await page.getByRole("button", { name: "Copy text" }).click();
    const clip = await page.evaluate(() => navigator.clipboard.readText());
    expect(clip).toContain("Hello bold and italic world!");
  });

  test("download .txt works", async ({ page }) => {
    await extract(page);
    const [dl] = await Promise.all([
      page.waitForEvent("download", { timeout: 15000 }),
      page.getByRole("button", { name: "Download .txt" }).click(),
    ]);
    const p = path.join(OUT, "rtf-out.txt");
    await dl.saveAs(p);
    const txt = fs.readFileSync(p, "utf8");
    expect(txt).toContain("Hello bold and italic world!");
    expect(txt).not.toContain("fonttbl");
  });

  test("malformed rtf does not crash", async ({ page }) => {
    const bad = path.join(OUT, "malformed.rtf");
    fs.writeFileSync(bad, "{\\rtf1\\ansi unclosed \\b bold text and \\u23333?");
    await gotoTool(page, "rtf-to-text");
    await page.locator('input[type="file"]').setInputFiles(bad);
    await expect(page.getByText("malformed.rtf")).toBeVisible({ timeout: 10000 });
    await page.getByRole("button", { name: "Extract text" }).click();
    // unclosed groups are tolerated — partial text still extracts
    await expect(page.getByLabel("Extracted text")).toBeVisible({ timeout: 15000 });
  });

  test("rapid replace, repeated conversion and removal stay consistent", async ({ page }) => {
    await extract(page);
    const ta = page.getByLabel("Extracted text");
    await expect(ta).toHaveValue(/Hello bold and italic world!/);
    // Replace the file, then extract the new one.
    await page.getByRole("button", { name: "Choose different" }).click();
    await page.locator('input[type="file"]').setInputFiles(F("reuse.rtf"));
    await expect(page.getByText("reuse.rtf")).toBeVisible({ timeout: 10000 });
    await page.getByRole("button", { name: "Extract text" }).click();
    await expect(ta).toHaveValue(/Second document/, { timeout: 15000 });
    const first = await ta.inputValue();
    // Repeated conversion is idempotent.
    await page.getByRole("button", { name: "Extract text" }).click();
    await expect(ta).toHaveValue(first);
    // Removal clears file and output.
    await page.getByRole("button", { name: "Remove reuse.rtf" }).click();
    await expect(page.locator('input[type="file"]')).toBeVisible({ timeout: 10000 });
    await expect(ta).toHaveCount(0);
  });

  test("non-rtf file is rejected", async ({ page }) => {
    await gotoTool(page, "rtf-to-text");
    await page.locator('input[type="file"]').setInputFiles(F("sample.docx"));
    await expect(page.locator(".toast")).toBeVisible({ timeout: 5000 });
    await expect(page.getByRole("button", { name: "Extract text" })).toBeDisabled();
  });
});
