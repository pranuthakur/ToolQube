import { test, expect, type Page } from "@playwright/test";
import * as fs from "fs";
import * as path from "path";

const F = (n: string) => path.join(__dirname, "fixtures", n);
const OUT = path.join(__dirname, "results");
fs.mkdirSync(OUT, { recursive: true });

async function gotoTool(page: Page) {
  await page.goto("/tools/csv-to-json");
  await page.waitForTimeout(500); // hydration before typing
  await expect(page.locator("h1")).toContainText("CSV to JSON");
}

test.describe("CSV to JSON", () => {
  test("route loads with controls", async ({ page }) => {
    await gotoTool(page);
    await expect(page.getByLabel("CSV input")).toBeVisible();
    await expect(page.getByLabel("Delimiter")).toBeVisible();
    await expect(page.getByText("First row is headers")).toBeVisible();
  });

  test("paste CSV converts to JSON array of objects", async ({ page }) => {
    await gotoTool(page);
    await page.getByLabel("CSV input").fill('name,age\nAlice,30\nBob,25');
    await expect(page.getByText(/2 rows × 2 columns/)).toBeVisible({ timeout: 10000 });
    const json = page.locator("pre").last();
    await expect(json).toContainText('"name": "Alice"');
    await expect(json).toContainText('"age": "30"');
    await expect(json).toContainText('"name": "Bob"');
  });

  test("quoted fields with commas and escaped quotes parse correctly", async ({ page }) => {
    await gotoTool(page);
    await page.getByLabel("CSV input").fill('name,note\n"Alice, A.","Loves ""quotes"""\nBob,plain');
    await expect(page.getByText(/2 rows × 2 columns/)).toBeVisible();
    const json = page.locator("pre").last();
    await expect(json).toContainText('"Alice, A."');
    await expect(json).toContainText('\\"quotes\\"');
  });

  test("empty cells become empty strings", async ({ page }) => {
    await gotoTool(page);
    await page.getByLabel("CSV input").fill("a,b\n1,\n2,x");
    await expect(page.getByText(/2 rows × 2 columns/)).toBeVisible();
    const json = page.locator("pre").last();
    await expect(json).toContainText('"b": ""');
  });

  test("semicolon delimiter auto-detect and manual selection", async ({ page }) => {
    await gotoTool(page);
    await page.getByLabel("CSV input").fill("name;age\nAlice;30\nBob;25");
    // auto-detect should pick semicolon
    await expect(page.getByText(/delimiter ";"/)).toBeVisible({ timeout: 10000 });
    await expect(page.locator("pre").last()).toContainText('"name": "Alice"');
    // force comma → single column
    await page.getByLabel("Delimiter").selectOption(",");
    await expect(page.getByText(/1 columns/)).toBeVisible();
  });

  test("tab delimiter works", async ({ page }) => {
    await gotoTool(page);
    await page.getByLabel("CSV input").fill("a\tb\n1\t2");
    await expect(page.getByText(/delimiter "tab"/)).toBeVisible({ timeout: 10000 });
    await expect(page.locator("pre").last()).toContainText('"b": "2"');
  });

  test("headers option off produces array of arrays", async ({ page }) => {
    await gotoTool(page);
    await page.getByLabel("CSV input").fill("a,b\n1,2");
    await expect(page.getByText(/1 rows × 2 columns/)).toBeVisible();
    await page.getByRole("checkbox", { name: "First row is headers" }).click();
    await expect(page.getByText(/2 rows × 2 columns/)).toBeVisible();
    const json = page.locator("pre").last();
    await expect(json).toContainText('"a"');
    await expect(json).toContainText('"1"');
    await expect(json).not.toContainText('"a":'); // array rows, not objects
  });

  test("duplicate and empty headers are disambiguated", async ({ page }) => {
    await gotoTool(page);
    await page.getByLabel("CSV input").fill("name,name,,x\n1,2,3,4");
    await expect(page.getByText(/1 rows × 4 columns/)).toBeVisible();
    const json = page.locator("pre").last();
    await expect(json).toContainText('"name": "1"');
    await expect(json).toContainText('"name_2": "2"');
    await expect(json).toContainText('"column_3": "3"');
  });

  test("unicode content preserved", async ({ page }) => {
    await gotoTool(page);
    await page.getByLabel("CSV input").fill('name,city\nChloé,Zürich');
    const json = page.locator("pre").last();
    await expect(json).toContainText("Chloé");
    await expect(json).toContainText("Zürich");
  });

  test("file upload loads CSV", async ({ page }) => {
    await gotoTool(page);
    await page.locator('input[type="file"]').setInputFiles(F("sample.csv"));
    await expect(page.getByText(/3 rows × 4 columns/)).toBeVisible({ timeout: 10000 });
    const json = page.locator("pre").last();
    await expect(json).toContainText('"Alice, A."');
    await expect(json).toContainText("Loves");
  });

  test("download produces valid .json file", async ({ page }) => {
    await gotoTool(page);
    await page.getByLabel("CSV input").fill('a,b\n1,2');
    await expect(page.getByText(/1 rows × 2 columns/)).toBeVisible();
    const [dl] = await Promise.all([
      page.waitForEvent("download", { timeout: 15000 }),
      page.getByRole("button", { name: "Download .json" }).click(),
    ]);
    expect(dl.suggestedFilename()).toMatch(/\.json$/);
    const p = path.join(OUT, dl.suggestedFilename());
    await dl.saveAs(p);
    const parsed = JSON.parse(fs.readFileSync(p, "utf8"));
    expect(parsed).toEqual([{ a: "1", b: "2" }]);
  });

  test("copy JSON button works", async ({ page, context }) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await gotoTool(page);
    await page.getByLabel("CSV input").fill('x\n42');
    await page.getByRole("button", { name: "Copy JSON" }).click();
    await expect(page.getByRole("button", { name: "Copied" })).toBeVisible({ timeout: 5000 });
  });

  test("empty input shows no preview", async ({ page }) => {
    await gotoTool(page);
    await expect(page.getByText("JSON output")).not.toBeVisible();
    await expect(page.getByText(/rows × \d+ columns/)).not.toBeVisible();
  });

  test("clear resets input", async ({ page }) => {
    await gotoTool(page);
    await page.getByLabel("CSV input").fill("a,b\n1,2");
    await expect(page.getByText(/1 rows/)).toBeVisible();
    await page.getByRole("button", { name: "Clear" }).click();
    await expect(page.getByLabel("CSV input")).toHaveValue("");
    await expect(page.getByText("JSON output")).not.toBeVisible();
  });
});
