import { test, expect, type Page } from "@playwright/test";
import * as fs from "fs";

async function gotoTool(page: Page) {
  await page.goto("/tools/remove-duplicate-lines");
  await page.waitForTimeout(500); // hydration before typing
  await expect(page.locator("h1")).toContainText("Remove Duplicate Lines");
}

const input = (page: Page) => page.getByLabel("Text input");
const output = (page: Page) => page.getByLabel("Deduplicated output");

test.describe("Remove Duplicate Lines", () => {
  test("route loads with controls", async ({ page }) => {
    await gotoTool(page);
    await expect(input(page)).toBeVisible();
    await expect(output(page)).toBeVisible();
    await expect(page.getByRole("button", { name: "Keep first occurrence" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Keep last occurrence" })).toBeVisible();
    await expect(page.getByRole("checkbox", { name: "Ignore case" })).toBeVisible();
    await expect(page.getByRole("checkbox", { name: "Ignore surrounding whitespace" })).toBeVisible();
  });

  test("removes duplicates keeping first occurrence with counts", async ({ page }) => {
    await gotoTool(page);
    await input(page).fill("apple\nbanana\napple\ncherry\nbanana\ndate");
    await expect(output(page)).toHaveValue("apple\nbanana\ncherry\ndate");
    await expect(page.getByText(/6 → 4 lines/)).toBeVisible();
    await expect(page.getByText(/2 removed/)).toBeVisible();
  });

  test("keep-last mode preserves the last occurrence", async ({ page }) => {
    await gotoTool(page);
    await input(page).fill("one\ntwo\none\nthree\ntwo");
    await page.getByRole("button", { name: "Keep last occurrence" }).click();
    // last occurrences: one@2, three@3, two@4 → order preserved
    await expect(output(page)).toHaveValue("one\nthree\ntwo");
  });

  test("case-sensitive by default; ignore case merges", async ({ page }) => {
    await gotoTool(page);
    await input(page).fill("Apple\napple\nAPPLE");
    await expect(output(page)).toHaveValue("Apple\napple\nAPPLE"); // all distinct
    await page.getByRole("checkbox", { name: "Ignore case" }).click();
    await expect(output(page)).toHaveValue("Apple");
  });

  test("ignore surrounding whitespace compares trimmed but keeps original", async ({ page }) => {
    await gotoTool(page);
    await input(page).fill("  hello  \nhello\nworld");
    await expect(output(page)).toHaveValue("  hello  \nhello\nworld"); // whitespace differs → kept
    await page.getByRole("checkbox", { name: "Ignore surrounding whitespace" }).click();
    // "  hello  " kept (first occurrence, original spacing preserved), "hello" dropped
    await expect(output(page)).toHaveValue("  hello  \nworld");
  });

  test("blank lines are never removed", async ({ page }) => {
    await gotoTool(page);
    await input(page).fill("a\n\n\nb\na");
    await expect(output(page)).toHaveValue("a\n\n\nb");
  });

  test("unicode lines handled correctly", async ({ page }) => {
    await gotoTool(page);
    await input(page).fill("café\n\ncafé\nnaïve");
    await expect(output(page)).toHaveValue("café\n\nnaïve");
  });

  test("empty input shows empty output", async ({ page }) => {
    await gotoTool(page);
    await expect(output(page)).toHaveValue("");
    await expect(page.getByText(/→ .* lines/)).not.toBeVisible();
  });

  test("copy output works", async ({ page, context }) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await gotoTool(page);
    await input(page).fill("x\ny\nx");
    await page.getByRole("button", { name: "Copy", exact: true }).click();
    await expect(page.getByRole("button", { name: "Copied" })).toBeVisible({ timeout: 5000 });
  });

  test("download .txt contains cleaned text", async ({ page }) => {
    await gotoTool(page);
    await input(page).fill("dup\nuniq\ndup");
    const [dl] = await Promise.all([
      page.waitForEvent("download", { timeout: 15000 }),
      page.getByRole("button", { name: /\.txt/ }).click(),
    ]);
    expect(dl.suggestedFilename()).toBe("deduplicated.txt");
    const p = await dl.path();
    const content = fs.readFileSync(p!, "utf8");
    expect(content).toBe("dup\nuniq");
  });

  test("clear resets", async ({ page }) => {
    await gotoTool(page);
    await input(page).fill("a\na");
    await expect(output(page)).toHaveValue("a");
    await page.getByRole("button", { name: "Clear" }).click();
    await expect(input(page)).toHaveValue("");
    await expect(output(page)).toHaveValue("");
  });

  test("large input handled quickly", async ({ page }) => {
    await gotoTool(page);
    const lines: string[] = [];
    for (let i = 0; i < 20000; i++) lines.push(`line-${i % 500}`);
    // set the value natively — Playwright fill() can stall on very large inputs
    await input(page).evaluate((el, v) => {
      const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!;
      setter.call(el, v);
      el.dispatchEvent(new Event("input", { bubbles: true }));
    }, lines.join("\n"));
    await expect(page.getByText(/20,000 → 500 lines/)).toBeVisible({ timeout: 10000 });
    await expect(output(page)).toHaveValue(lines.slice(0, 500).join("\n"));
  });
});
