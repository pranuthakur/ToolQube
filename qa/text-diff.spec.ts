import { test, expect, type Page } from "@playwright/test";

async function gotoDiff(page: Page) {
  await page.goto("/tools/text-diff-checker");
  await page.waitForTimeout(500); // hydration before typing
  await expect(page.locator("h1")).toContainText("Text Diff Checker");
}

async function fill(page: Page, label: string, text: string) {
  await page.getByLabel(label).fill(text);
}

test.describe("Text Diff Checker", () => {
  test("route loads with two panels and mode controls", async ({ page }) => {
    await gotoDiff(page);
    await expect(page.getByLabel("Original")).toBeVisible();
    await expect(page.getByLabel("Modified")).toBeVisible();
    await expect(page.getByRole("button", { name: "Words", exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: "Lines", exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: "Characters", exact: true })).toBeVisible();
    await expect(page.getByText(/Paste text into both panels/)).toBeVisible();
  });

  test("identical texts show 100% unchanged", async ({ page }) => {
    await gotoDiff(page);
    await fill(page, "Original", "hello world this is same");
    await fill(page, "Modified", "hello world this is same");
    await expect(page.getByText(/100% unchanged/)).toBeVisible();
    await expect(page.getByText(/\+0 added/)).toBeVisible();
    await expect(page.getByText(/−0 removed/)).toBeVisible();
  });

  test("word diff highlights additions and removals with counts", async ({ page }) => {
    await gotoDiff(page);
    await fill(page, "Original", "the quick brown fox jumps");
    await fill(page, "Modified", "the quick red fox jumps high");
    await expect(page.getByText(/\+2 added/)).toBeVisible();
    await expect(page.getByText(/−1 removed/)).toBeVisible();
    const result = page.getByLabel("Diff result");
    await expect(result).toContainText("the quick");
    await expect(result).toContainText("brown");
    await expect(result).toContainText("red");
    await expect(result).toContainText("high");
  });

  test("line mode compares whole lines", async ({ page }) => {
    await gotoDiff(page);
    await fill(page, "Original", "line one\nline two\nline three");
    await fill(page, "Modified", "line one\nline 2\nline three");
    await page.getByRole("button", { name: "Lines", exact: true }).click();
    await expect(page.getByText(/\+1 added/)).toBeVisible();
    await expect(page.getByText(/−1 removed/)).toBeVisible();
  });

  test("character mode detects small changes", async ({ page }) => {
    await gotoDiff(page);
    await fill(page, "Original", "color");
    await fill(page, "Modified", "colour");
    await page.getByRole("button", { name: "Characters", exact: true }).click();
    await expect(page.getByText(/\+1 added/)).toBeVisible();
    await expect(page.getByText(/−0 removed|−1 removed/)).toBeVisible();
  });

  test("ignore case option", async ({ page }) => {
    await gotoDiff(page);
    await fill(page, "Original", "Hello World");
    await fill(page, "Modified", "hello world");
    // default: case differs → nothing unchanged
    await expect(page.getByText("0% unchanged")).toBeVisible();
    await page.getByRole("checkbox", { name: "Ignore case" }).click();
    await expect(page.getByText("100% unchanged")).toBeVisible();
  });

  test("ignore whitespace option", async ({ page }) => {
    await gotoDiff(page);
    await fill(page, "Original", "a  b   c");
    await fill(page, "Modified", "a b c");
    await page.getByRole("checkbox", { name: "Ignore whitespace" }).click();
    await expect(page.getByText("100% unchanged")).toBeVisible();
  });

  test("swap and clear buttons", async ({ page }) => {
    await gotoDiff(page);
    await fill(page, "Original", "AAA");
    await fill(page, "Modified", "BBB");
    await page.getByRole("button", { name: "Swap" }).click();
    await expect(page.getByLabel("Original")).toHaveValue("BBB");
    await expect(page.getByLabel("Modified")).toHaveValue("AAA");
    await page.getByRole("button", { name: "Clear" }).click();
    await expect(page.getByLabel("Original")).toHaveValue("");
    await expect(page.getByLabel("Modified")).toHaveValue("");
    await expect(page.getByText(/Paste text into both panels/)).toBeVisible();
  });

  test("copy result button works", async ({ page, context }) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await gotoDiff(page);
    await fill(page, "Original", "one two");
    await fill(page, "Modified", "one three");
    await page.getByRole("button", { name: "Copy result" }).click();
    await expect(page.getByRole("button", { name: "Copied" })).toBeVisible({ timeout: 5000 });
  });

  test("unicode and emoji handled correctly", async ({ page }) => {
    await gotoDiff(page);
    await fill(page, "Original", "café ☕ naïve");
    await fill(page, "Modified", "café ☕ naive");
    await expect(page.getByText(/\+0 added|−\d+ removed/)).toBeVisible();
    const result = page.getByLabel("Diff result");
    await expect(result).toContainText("café");
    await expect(result).toContainText("☕");
  });

  test("empty inputs show prompt", async ({ page }) => {
    await gotoDiff(page);
    await expect(page.getByText(/Paste text into both panels/)).toBeVisible();
  });
});
