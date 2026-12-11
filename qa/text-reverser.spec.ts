import { test, expect, type Page } from "@playwright/test";

// Output panel is a div.input (the input is a textarea)
const output = (page: Page) => page.locator("div.input");
const modeBtn = (page: Page, name: string) => page.getByRole("button", { name, exact: true });

test.describe("Text Reverser", () => {
  test("route loads with mode buttons", async ({ page }) => {
    const res = await page.goto("/tools/text-reverser");
    expect(res?.status()).toBe(200);
    await expect(page.locator("h1")).toContainText("Text Reverser");
    for (const label of ["Entire text", "Each word", "Word order", "Each line", "Line order"]) {
      await expect(modeBtn(page, label)).toBeVisible();
    }
  });

  test("entire text reversal", async ({ page }) => {
    await page.goto("/tools/text-reverser");
    await page.waitForTimeout(400); // wait for hydration
    await page.locator("textarea").fill("hello world");
    await expect(output(page)).toContainText("dlrow olleh");
  });

  test("each word reversal keeps order", async ({ page }) => {
    await page.goto("/tools/text-reverser");
    await page.waitForTimeout(400); // wait for hydration
    await page.locator("textarea").fill("hello world");
    await modeBtn(page, "Each word").click();
    await expect(output(page)).toContainText("olleh dlrow");
  });

  test("word order reversal", async ({ page }) => {
    await page.goto("/tools/text-reverser");
    await page.waitForTimeout(400); // wait for hydration
    await page.locator("textarea").fill("hello brave world");
    await modeBtn(page, "Word order").click();
    await expect(output(page)).toContainText("world brave hello");
  });

  test("line modes", async ({ page }) => {
    await page.goto("/tools/text-reverser");
    await page.waitForTimeout(400); // wait for hydration
    await page.locator("textarea").fill("ab\ncd");
    await modeBtn(page, "Each line").click();
    await expect(output(page)).toContainText("ba\ndc");
    await modeBtn(page, "Line order").click();
    await expect(output(page)).toContainText("cd\nab");
  });

  test("emoji and surrogate pairs stay intact", async ({ page }) => {
    await page.goto("/tools/text-reverser");
    await page.waitForTimeout(400); // wait for hydration
    await page.locator("textarea").fill("a😀b");
    await expect(output(page)).toContainText("b😀a");
    // per-word mode: letters/numbers reverse, emoji (non-word) stays put
    await page.locator("textarea").fill("hi😀 there");
    await modeBtn(page, "Each word").click();
    await expect(output(page)).toContainText("ih😀 ereht");
  });

  test("copy output and clear", async ({ page, context }) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await page.goto("/tools/text-reverser");
    await page.waitForTimeout(400); // wait for hydration
    await page.locator("textarea").fill("abc");
    await page.getByRole("button", { name: "Copy output" }).click();
    const clip = await page.evaluate(() => navigator.clipboard.readText());
    expect(clip).toBe("cba");
    await page.getByRole("button", { name: "Clear" }).click();
    await expect(page.locator("textarea")).toHaveValue("");
  });
});
