import { test, expect, type Page } from "@playwright/test";

// StatCard renders: <p class="label-mono">LABEL</p><p class="...tabular-nums">VALUE</p>
const stat = (page: Page, label: string) =>
  page.locator("p.label-mono").filter({ hasText: new RegExp(`^${label.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`) })
    .locator("xpath=following-sibling::p[1]");

test.describe("Word Counter", () => {
  test("route loads", async ({ page }) => {
    const res = await page.goto("/tools/word-counter");
    expect(res?.status()).toBe(200);
    await expect(page.locator("h1")).toContainText("Word Counter");
    await expect(page.locator("textarea")).toBeVisible();
  });

  test("live counts update as you type", async ({ page }) => {
    await page.goto("/tools/word-counter");
    await page.waitForTimeout(400); // wait for hydration
    const ta = page.locator("textarea");
    await ta.fill("Hello world. This is a test.");
    await expect(stat(page, "Words")).toHaveText("6");
    await expect(stat(page, "Characters")).toHaveText("28");
    await expect(stat(page, "Sentences")).toHaveText("2");
    await expect(stat(page, "Paragraphs")).toHaveText("1");
    await ta.fill("one two\n\nthree four");
    await expect(stat(page, "Words")).toHaveText("4");
    await expect(stat(page, "Paragraphs")).toHaveText("2");
  });

  test("reading and speaking time estimates", async ({ page }) => {
    await page.goto("/tools/word-counter");
    await page.waitForTimeout(400); // wait for hydration
    // 200 words → 1 min reading, ~1.5 min speaking
    await page.locator("textarea").fill(Array(200).fill("word").join(" "));
    await expect(stat(page, "Reading time")).toHaveText("1 min");
    await expect(stat(page, "Speaking time")).toHaveText("1m 32s");
  });

  test("unicode characters counted correctly", async ({ page }) => {
    await page.goto("/tools/word-counter");
    await page.waitForTimeout(400); // wait for hydration
    await page.locator("textarea").fill("café 😀 naïve");
    await expect(stat(page, "Characters")).toHaveText("12"); // c a f é space 😀 space n a ï v e
    await expect(stat(page, "Words")).toHaveText("3");
  });

  test("empty input shows zeros", async ({ page }) => {
    await page.goto("/tools/word-counter");
    await page.waitForTimeout(400); // wait for hydration
    await expect(stat(page, "Words")).toHaveText("0");
    await expect(stat(page, "Reading time")).toHaveText("—");
  });

  test("copy counts and clear work", async ({ page, context }) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await page.goto("/tools/word-counter");
    await page.waitForTimeout(400); // wait for hydration
    await page.locator("textarea").fill("hello world");
    await page.getByRole("button", { name: "Copy counts" }).click();
    const clip = await page.evaluate(() => navigator.clipboard.readText());
    expect(clip).toContain("Words: 2");
    await page.getByRole("button", { name: "Clear" }).click();
    await expect(page.locator("textarea")).toHaveValue("");
    await expect(stat(page, "Words")).toHaveText("0");
  });
});
