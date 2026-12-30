import { waitForToolReady } from "./readiness";
import { test, expect, type Page } from "@playwright/test";
import * as fs from "fs";
import * as path from "path";

const F = (n: string) => path.join(__dirname, "fixtures", n);
const OUT = path.join(__dirname, "results");
fs.mkdirSync(OUT, { recursive: true });

async function gotoTool(page: Page) {
  await page.goto("/tools/json-to-csv");
  await waitForToolReady(page, "json-to-csv");
  await expect(page.locator("h1")).toContainText("JSON to CSV");
}

const jsonInput = (page: Page) => page.getByLabel("JSON input");
const csvOut = (page: Page) => page.getByLabel("CSV output");

// Row counts render before the lazy CSV serializer has populated the output.
async function readCsv(page: Page) {
  const output = csvOut(page);
  await expect(output).toHaveValue(/\S/, { timeout: 10_000 });
  return output.inputValue();
}

test.describe("JSON to CSV", () => {
  test("route loads with controls", async ({ page }) => {
    await gotoTool(page);
    await expect(jsonInput(page)).toBeVisible();
    await expect(page.getByLabel("Delimiter")).toBeVisible();
    await expect(page.getByText("Load .json")).toBeVisible();
  });

  test("array of objects converts with union of keys and counts", async ({ page }) => {
    await gotoTool(page);
    await jsonInput(page).fill('[{"a":1,"b":"x"},{"a":2,"c":"y"},{"b":"z","a":3}]');
    await expect(page.getByText(/3 rows × 3 columns/)).toBeVisible({ timeout: 10000 });
    const csv = await readCsv(page);
    const lines = csv.trim().split("\n");
    expect(lines[0]).toBe("a,b,c");
    expect(lines[1]).toBe("1,x,");
    expect(lines[2]).toBe("2,,y");
    expect(lines[3]).toBe("3,z,");
  });

  test("missing values become empty cells; null too", async ({ page }) => {
    await gotoTool(page);
    await jsonInput(page).fill('[{"a":1},{"b":2}]');
    const csv = await readCsv(page);
    expect(csv).toContain("1,");
    expect(csv).toContain(",2");
  });

  test("nested objects and arrays serialize as JSON in cells", async ({ page }) => {
    await gotoTool(page);
    await jsonInput(page).fill('[{"name":"x","meta":{"role":"admin"},"ids":[1,2]}]');
    await expect(page.getByText(/1 rows × 3 columns/)).toBeVisible();
    const csv = await readCsv(page);
    // nested values are compact JSON; PapaParse quotes/escapes them
    expect(csv).toContain('"{""role"":""admin""}"');
    expect(csv).toContain('"[1,2]"');
  });

  test("quotes and delimiters inside values are escaped correctly", async ({ page }) => {
    await gotoTool(page);
    await jsonInput(page).fill(JSON.stringify([{ name: 'Say "hi"', city: "New York, NY" }]));
    await expect(jsonInput(page)).toHaveValue(/Say/); // guard against hydration race wiping the fill
    await expect(csvOut(page)).toBeVisible({ timeout: 10000 });
    const csv = await readCsv(page);
    expect(csv).toContain('"Say ""hi"""');
    expect(csv).toContain('"New York, NY"');
  });

  test("semicolon and tab delimiters", async ({ page }) => {
    await gotoTool(page);
    await jsonInput(page).fill('[{"a":1,"b":2}]');
    await page.getByLabel("Delimiter").selectOption(";");
    await expect(csvOut(page)).toHaveValue(/a;b\n1;2/);
    await page.getByLabel("Delimiter").selectOption("\t");
    await expect(csvOut(page)).toHaveValue(/a\tb\n1\t2/);
  });

  test("column selection excludes and re-includes columns", async ({ page }) => {
    await gotoTool(page);
    await jsonInput(page).fill('[{"a":1,"b":2,"c":3}]');
    await page.getByRole("button", { name: "b", exact: true }).click();
    await expect(page.getByText(/1 rows × 2 columns/)).toBeVisible();
    await expect(csvOut(page)).toHaveValue("a,c\n1,3");
    await page.getByRole("button", { name: "b", exact: true }).click();
    await expect(csvOut(page)).toHaveValue(/a,b,c/);
  });

  test("empty array shows zero rows", async ({ page }) => {
    await gotoTool(page);
    await jsonInput(page).fill("[]");
    await expect(page.getByText(/0 rows × 0 columns/)).toBeVisible({ timeout: 10000 });
  });

  test("primitive array becomes single value column", async ({ page }) => {
    await gotoTool(page);
    await jsonInput(page).fill('["a","b",1,true,null]');
    await expect(page.getByText(/primitive array/)).toBeVisible();
    const rows = (await readCsv(page)).trim().split("\n");
    expect(rows[0]).toBe("value");
    expect(rows).toContain("a");
    expect(rows).toContain("true");
  });

  test("single object is wrapped", async ({ page }) => {
    await gotoTool(page);
    await jsonInput(page).fill('{"a":1,"b":"x"}');
    await expect(page.getByText(/1 rows × 2 columns/)).toBeVisible();
  });

  test("unicode values preserved", async ({ page }) => {
    await gotoTool(page);
    await jsonInput(page).fill('[{"name":"Chloé","city":"Zürich"}]');
    const csv = await readCsv(page);
    expect(csv).toContain("Chloé");
    expect(csv).toContain("Zürich");
  });

  test("invalid JSON shows a meaningful error", async ({ page }) => {
    await gotoTool(page);
    await jsonInput(page).fill("[{a:1,]");
    await expect(page.getByText(/Invalid JSON/)).toBeVisible({ timeout: 10000 });
    await expect(page.getByText("Columns")).not.toBeVisible();
  });

  test("file upload loads JSON and download produces valid CSV", async ({ page }) => {
    await gotoTool(page);
    await page.locator('input[type="file"]').setInputFiles(F("data.json"));
    await expect(page.getByText(/3 rows × 5 columns/)).toBeVisible({ timeout: 10000 });
    const csv = await readCsv(page);
    expect(csv).toContain("Alice");
    expect(csv).toContain('"New York, NY"'); // comma inside quoted field stays safe
    expect(csv).toContain('""admin""'); // nested array serialized as JSON

    const [dl] = await Promise.all([
      page.waitForEvent("download", { timeout: 15000 }),
      page.getByRole("button", { name: "Download .csv" }).click(),
    ]);
    expect(dl.suggestedFilename()).toBe("data.csv");
    const p = path.join(OUT, dl.suggestedFilename());
    await dl.saveAs(p);
    const saved = fs.readFileSync(p, "utf8");
    // textarea .value normalizes CRLF→LF; the file keeps Papa's raw newlines
    expect(saved.replace(/\r\n/g, "\n")).toBe(csv.replace(/\r\n/g, "\n"));
  });

  test("copy CSV works", async ({ page, context }) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await gotoTool(page);
    await jsonInput(page).fill('[{"x":1}]');
    await page.getByRole("button", { name: "Copy CSV" }).click();
    await expect(page.getByRole("button", { name: "Copied" })).toBeVisible({ timeout: 5000 });
  });

  test("clear resets", async ({ page }) => {
    await gotoTool(page);
    await jsonInput(page).fill('[{"a":1}]');
    await expect(page.getByText(/1 rows/)).toBeVisible();
    await page.getByRole("button", { name: "Clear" }).click();
    await expect(jsonInput(page)).toHaveValue("");
    await expect(page.getByText("Columns")).not.toBeVisible();
  });
});
