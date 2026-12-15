import { test, expect, type Page } from "@playwright/test";
import { waitForToolReady } from "./readiness";

const stat = (page: Page, label: string) =>
  page.locator("p.label-mono").filter({ hasText: new RegExp(`^${label.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`) })
    .locator("xpath=following-sibling::p[1]");

test.describe("Character Counter", () => {
  test("route loads", async ({ page }) => {
    const res = await page.goto("/tools/character-counter");
    expect(res?.status()).toBe(200);
    await waitForToolReady(page, "character-counter");
    await expect(page.locator("h1")).toContainText("Character Counter");
    await expect(page.getByLabel("Character limit")).toBeVisible();
  });

  test("counts characters, letters, numbers, whitespace, lines", async ({ page }) => {
    await page.goto("/tools/character-counter");
    await waitForToolReady(page, "character-counter");
    await page.locator("textarea").fill("Hi 42\nbye");
    await expect(stat(page, "Characters")).toHaveText("9");
    await expect(stat(page, "UTF-16 units")).toHaveText("9");
    await expect(stat(page, "Without spaces")).toHaveText("7");
    await expect(stat(page, "Letters")).toHaveText("5");
    await expect(stat(page, "Numbers")).toHaveText("2");
    await expect(stat(page, "Whitespace")).toHaveText("2");
    await expect(stat(page, "Lines")).toHaveText("2");
  });

  test("unicode: emoji counts as 1 code point but 2 UTF-16 units", async ({ page }) => {
    await page.goto("/tools/character-counter");
    await waitForToolReady(page, "character-counter");
    await page.locator("textarea").fill("a😀b");
    await expect(stat(page, "Characters")).toHaveText("3");
    await expect(stat(page, "UTF-16 units")).toHaveText("4");
    await expect(stat(page, "Letters")).toHaveText("2");
  });

  test("character limit shows remaining and progress", async ({ page }) => {
    await page.goto("/tools/character-counter");
    await waitForToolReady(page, "character-counter");
    await page.getByLabel("Character limit").fill("10");
    await page.locator("textarea").fill("12345");
    await expect(page.getByText("5 characters remaining")).toBeVisible();
    const bar = page.getByRole("progressbar");
    await expect(bar).toHaveAttribute("aria-valuenow", "5");
    await expect(bar).toHaveAttribute("aria-valuemax", "10");
  });

  test("over-limit state is shown in red", async ({ page }) => {
    await page.goto("/tools/character-counter");
    await waitForToolReady(page, "character-counter");
    await page.getByLabel("Character limit").fill("5");
    await page.locator("textarea").fill("1234567");
    await expect(page.getByText("2 over limit")).toBeVisible();
    await expect(page.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "7");
  });

  test("clear works", async ({ page }) => {
    await page.goto("/tools/character-counter");
    await waitForToolReady(page, "character-counter");
    await page.locator("textarea").fill("abc");
    await page.getByRole("button", { name: "Clear" }).click();
    await expect(page.locator("textarea")).toHaveValue("");
    await expect(stat(page, "Characters")).toHaveText("0");
  });
});
