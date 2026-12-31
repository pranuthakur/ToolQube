import { test, expect, type Page } from "@playwright/test";
import * as fs from "fs";
import * as path from "path";
import { gotoTool } from "./readiness";

const F = (n: string) => path.join(__dirname, "fixtures", n);
const OUT = path.join(__dirname, "results");
fs.mkdirSync(OUT, { recursive: true });

async function convert(page: Page) {
  await gotoTool(page, "docx-to-html");
  await page.locator('input[type="file"]').setInputFiles(F("sample.docx"));
  await expect(page.getByText("sample.docx")).toBeVisible({ timeout: 10000 });
  await page.getByRole("button", { name: "Convert to HTML" }).click();
  await expect(page.locator(".md-body h1")).toBeVisible({ timeout: 30000 });
}

test.describe("DOCX to HTML", () => {
  test("route loads", async ({ page }) => {
    const res = await page.goto("/tools/docx-to-html");
    expect(res?.status()).toBe(200);
    await expect(page.locator("h1")).toContainText("DOCX to HTML");
  });

  test("renders headings, formatting, lists, table and link", async ({ page }) => {
    await convert(page);
    const body = page.locator(".md-body");
    await expect(body.locator("h1")).toHaveText("Quarterly Report");
    await expect(body.locator("h2")).toHaveText("Details");
    await expect(body.locator("strong")).toHaveText("first paragraph");
    await expect(body.locator("em")).toHaveText("italic text");
    await expect(body.locator("ul li")).toHaveCount(2);
    await expect(body.locator("ul li").first()).toContainText("Bullet one");
    const table = body.locator("table");
    await expect(table).toBeVisible();
    await expect(table).toContainText("Name");
    await expect(table).toContainText("Alpha");
    await expect(table).toContainText("Beta");
    const link = body.locator('a[href="https://example.com"]');
    await expect(link).toHaveText("Example link");
  });

  test("unicode content preserved", async ({ page }) => {
    await convert(page);
    const body = page.locator(".md-body");
    await expect(body).toContainText("café");
    await expect(body).toContainText("naïve");
    await expect(body).toContainText("emoji 😀");
  });

  test("script injection is neutralized", async ({ page }) => {
    await convert(page);
    const body = page.locator(".md-body");
    // source markup appears as escaped text, never as live elements
    await expect(body.locator("script")).toHaveCount(0);
    await expect(body.locator("img")).toHaveCount(0);
    await expect(body).toContainText("<script>alert(1)</script>");
  });

  test("copy HTML puts markup on clipboard", async ({ page, context }) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await convert(page);
    await page.getByRole("button", { name: "Copy HTML" }).click();
    const clip = await page.evaluate(() => navigator.clipboard.readText());
    expect(clip).toContain("<h1>Quarterly Report</h1>");
    expect(clip).toContain("<strong>first paragraph</strong>");
  });

  test("download .html is a full sanitized document", async ({ page }) => {
    await convert(page);
    const dlBtn = page.getByRole("button", { name: "Download", exact: true }).first();
    const [dl] = await Promise.all([
      page.waitForEvent("download", { timeout: 30000 }),
      dlBtn.click(),
    ]);
    const p = path.join(OUT, "sample.html");
    await dl.saveAs(p);
    const html = fs.readFileSync(p, "utf8");
    expect(html).toContain("<!DOCTYPE html>");
    expect(html).toContain("<h1>Quarterly Report</h1>");
    expect(html).not.toContain("<script>alert");
    expect(html).toContain("&lt;script&gt;");
  });

  // Delays the lazy jszip chunk fetches so parseDocx stays inside its await
  // phase while the file is swapped — a deterministic stale-async window.
  async function slowFirstParse(page: Page) {
    await page.route("**/_next/static/chunks/*.js", async (route) => {
      await new Promise((r) => setTimeout(r, 2000));
      await route.continue();
    });
  }

  test("file replaced mid-conversion does not show the old document's HTML or result", async ({ page }) => {
    await gotoTool(page, "docx-to-html");
    await page.locator('input[type="file"]').setInputFiles(F("sample.docx"));
    await expect(page.getByText("sample.docx")).toBeVisible({ timeout: 10000 });
    await slowFirstParse(page);
    await page.getByRole("button", { name: "Convert to HTML" }).click();
    // Replace the file while parseDocx is still awaiting the engine chunk.
    await page.getByRole("button", { name: "Choose different" }).click();
    await page.locator('input[type="file"]').setInputFiles(F("empty.docx"));
    await expect(page.getByText("empty.docx")).toBeVisible({ timeout: 10000 });
    // Let the in-flight conversion settle, then verify nothing stale appeared.
    await expect(page.getByRole("button", { name: "Convert to HTML" })).toBeVisible({ timeout: 60000 });
    await page.waitForTimeout(500);
    await expect(page.locator(".md-body")).toHaveCount(0);
    await expect(page.getByText("Quarterly Report")).toHaveCount(0);
    // The newly selected file still converts normally afterwards.
    await page.getByRole("button", { name: "Convert to HTML" }).click();
    await page.waitForTimeout(500);
    await expect(page.locator(".md-body")).toHaveCount(0);
  });

  test("file removed mid-conversion does not restore output", async ({ page }) => {
    await gotoTool(page, "docx-to-html");
    await page.locator('input[type="file"]').setInputFiles(F("sample.docx"));
    await expect(page.getByText("sample.docx")).toBeVisible({ timeout: 10000 });
    await slowFirstParse(page);
    await page.getByRole("button", { name: "Convert to HTML" }).click();
    await page.getByRole("button", { name: "Remove sample.docx" }).click();
    await expect(page.locator('input[type="file"]')).toBeVisible({ timeout: 10000 });
    // Wait until the in-flight conversion finishes (button leaves "Converting…").
    await expect(page.getByRole("button", { name: "Convert to HTML" })).toBeVisible({ timeout: 60000 });
    await page.waitForTimeout(500);
    await expect(page.locator(".md-body")).toHaveCount(0);
    await expect(page.getByText("Quarterly Report")).toHaveCount(0);
  });

  test("corrupt docx shows error toast", async ({ page }) => {
    await gotoTool(page, "docx-to-html");
    await page.locator('input[type="file"]').setInputFiles(F("corrupt.docx"));
    await expect(page.getByText("corrupt.docx")).toBeVisible({ timeout: 10000 });
    await page.getByRole("button", { name: "Convert to HTML" }).click();
    await expect(page.locator(".toast")).toBeVisible({ timeout: 10000 });
  });
});
