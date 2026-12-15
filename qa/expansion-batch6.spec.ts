import { test, expect, type Page } from "@playwright/test";
import * as fs from "node:fs/promises";
import * as path from "node:path";

const OUT = path.join(__dirname, "results", "batch6");

async function ready(page: Page, slug: string) {
  await page.goto(`/tools/${slug}`);
  await expect(page.locator("h1")).toBeVisible();
  await page.waitForLoadState("networkidle");
  await page.waitForTimeout(300);
}

async function downloadResult(page: Page, action: string) {
  await page.getByRole("button", { name: action, exact: true }).click();
  const button = page.getByRole("button", { name: "Download", exact: true }).last();
  await expect(button).toBeVisible({ timeout: 30000 });
  const [event] = await Promise.all([page.waitForEvent("download"), button.click()]);
  const output = path.join(OUT, event.suggestedFilename());
  await fs.mkdir(OUT, { recursive: true });
  await event.saveAs(output);
  expect((await fs.stat(output)).size).toBeGreaterThan(0);
  return output;
}

test("readability analyzer exports English readability metrics", async ({ page }) => {
  await ready(page, "text-readability");
  await page.getByLabel("Input text").fill("The cat sat on the mat. The dog ran.");
  const output = await downloadResult(page, "Analyze readability");
  const csv = await fs.readFile(output, "utf8");
  expect(csv).toContain('"English words","9"');
  expect(csv).toContain('"Sentences","2"');
  expect(csv).toContain('"Flesch reading ease"');
  expect(csv).toContain('"Gunning Fog estimate"');
});

test("Unicode inspector reports code points and UTF-16 offsets", async ({ page }) => {
  await ready(page, "text-unicode-inspector");
  await page.getByLabel("Input text").fill("A😀B");
  const output = await downloadResult(page, "Inspect Unicode");
  const csv = await fs.readFile(output, "utf8");
  expect(csv).toContain('"0","U+0041","A","1","Letter"');
  expect(csv).toContain('"1","U+1F600","😀","2","Symbol"');
  expect(csv).toContain('"3","U+0042","B","1","Letter"');
});

test("invisible character detector identifies and counts zero-width and NBSP characters", async ({ page }) => {
  await ready(page, "text-invisible-detector");
  await page.getByLabel("Input text").fill("A\u200B\u00A0B\u200B");
  const output = await downloadResult(page, "Find invisible characters");
  const csv = await fs.readFile(output, "utf8");
  expect(csv).toContain('"U+200B","zero-width space","2","1"');
  expect(csv).toContain('"U+00A0","no-break space","1","2"');
});

test("Unicode normalizer performs NFKC compatibility normalization", async ({ page }) => {
  await ready(page, "text-unicode-normalizer");
  await page.getByLabel("Input text").fill("ﬁ");
  await page.getByLabel("Normalization form").selectOption("NFKC");
  const output = await downloadResult(page, "Normalize Unicode");
  expect(await fs.readFile(output, "utf8")).toBe("fi");
});

test("column extractor respects quoted delimiters and exports selected columns", async ({ page }) => {
  await ready(page, "text-column-extractor");
  await page.getByLabel("Input text").fill('id,name,city\r\n1,"Ada, Byron",London');
  await page.getByLabel("Columns to extract").fill("2,3");
  const output = await downloadResult(page, "Extract columns");
  expect(await fs.readFile(output, "utf8")).toBe('name\tcity\r\nAda, Byron\tLondon');
});

test("line frequency counter normalizes case while retaining the first line", async ({ page }) => {
  await ready(page, "text-line-frequency");
  await page.getByLabel("Input text").fill("apple\nApple\npear\napple");
  await page.getByLabel("Ignore case").check();
  const output = await downloadResult(page, "Count line frequency");
  const csv = await fs.readFile(output, "utf8");
  expect(csv).toContain('"apple","3"');
  expect(csv).not.toContain('"pear","1"');
});

test("JSON to XML escapes data and produces well-formed typed XML", async ({ page }) => {
  await ready(page, "json-to-xml");
  await page.getByLabel("Input data").fill('{"name":"Ada & <Co>","items":[1,true]}');
  await page.getByLabel("XML root element").fill("catalog");
  await page.getByLabel("Add zero-based indexes to array items").check();
  const output = await downloadResult(page, "Convert JSON to XML");
  const xml = await fs.readFile(output, "utf8");
  expect(xml).toContain("<catalog type=\"object\">");
  expect(xml).toContain("Ada &amp; &lt;Co&gt;");
  expect(xml).toContain('<item type="number" index="0">1</item>');
  const parsed = await page.evaluate((source) => {
    const doc = new DOMParser().parseFromString(source, "application/xml");
    return { error: doc.querySelector("parsererror")?.textContent ?? null, name: doc.querySelector("catalog > name")?.textContent };
  }, xml);
  expect(parsed.error).toBeNull();
  expect(parsed.name).toBe("Ada & <Co>");
});

test("TOML converter parses tables, arrays and large integers safely", async ({ page }) => {
  await ready(page, "toml-to-json");
  await page.getByLabel("Input data").fill('title = "Example"\nlarge = 9007199254740993\nitems = ["a", "b"]\n\n[owner]\nname = "Ada"');
  const output = await downloadResult(page, "Convert TOML to JSON");
  const json = JSON.parse(await fs.readFile(output, "utf8"));
  expect(json).toEqual({ title: "Example", large: "9007199254740993", items: ["a", "b"], owner: { name: "Ada" } });
});

test("Unix timestamp converter handles seconds and UTC accurately", async ({ page }) => {
  await ready(page, "unix-timestamp-converter");
  await page.getByLabel("Unix timestamp").fill("1735689600");
  await page.getByLabel("Timestamp unit").selectOption("seconds");
  await page.getByLabel("Display timezone").selectOption("UTC");
  const output = await downloadResult(page, "Convert timestamp");
  const value = JSON.parse(await fs.readFile(output, "utf8"));
  expect(value.isoUtc).toBe("2025-01-01T00:00:00.000Z");
  expect(value.unixMilliseconds).toBe(1735689600000);
  expect(value.timezone).toBe("UTC");
});

test("number base converter uses exact BigInt values beyond Number precision", async ({ page }) => {
  await ready(page, "number-base-converter");
  await page.getByLabel("Integer to convert").fill("9007199254740993");
  await page.getByLabel("Input base").fill("10");
  await page.getByLabel("Custom output base").fill("36");
  const output = await downloadResult(page, "Convert number bases");
  const csv = await fs.readFile(output, "utf8");
  expect(csv).toContain('"Decimal","9007199254740993"');
  expect(csv).toContain('"Hexadecimal","20000000000001"');
  expect(csv).toContain('"Base 36","2GOSA7PA2GX"');
});

test("Batch 6 routes include canonical metadata and fit a mobile viewport", async ({ page }) => {
  const slugs = ["text-readability", "text-unicode-inspector", "text-invisible-detector", "text-unicode-normalizer", "text-column-extractor", "text-line-frequency", "json-to-xml", "toml-to-json", "unix-timestamp-converter", "number-base-converter"];
  await page.setViewportSize({ width: 390, height: 844 });
  for (const slug of slugs) {
    await ready(page, slug);
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", new RegExp(slug));
    const dimensions = await page.evaluate(() => ({ width: document.documentElement.clientWidth, scroll: document.documentElement.scrollWidth }));
    expect(dimensions.scroll).toBeLessThanOrEqual(dimensions.width + 1);
  }
});
