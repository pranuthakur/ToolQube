import { test, expect, type Page } from "@playwright/test";

const output = (page: Page) => page.locator("textarea[aria-label='Converted output']");

test.describe("Case Converter", () => {
  test("route loads with all case buttons", async ({ page }) => {
    const res = await page.goto("/tools/case-converter");
    expect(res?.status()).toBe(200);
    await expect(page.locator("h1")).toContainText("Case Converter");
    for (const label of ["UPPERCASE", "lowercase", "Title Case", "Sentence case", "camelCase", "PascalCase", "snake_case", "kebab-case", "CONSTANT_CASE"]) {
      await expect(page.getByRole("button", { name: label, exact: true })).toBeVisible();
    }
  });

  test("conversions are instant and preserve punctuation", async ({ page }) => {
    await page.goto("/tools/case-converter");
    await page.waitForTimeout(400); // wait for hydration
    await page.locator("textarea").first().fill("hello world, foo-bar!");

    await page.getByRole("button", { name: "UPPERCASE", exact: true }).click();
    await expect(output(page)).toHaveValue("HELLO WORLD, FOO-BAR!");

    await page.getByRole("button", { name: "Title Case", exact: true }).click();
    await expect(output(page)).toHaveValue("Hello World, Foo-Bar!");

    await page.getByRole("button", { name: "camelCase", exact: true }).click();
    await expect(output(page)).toHaveValue("helloWorldFooBar");

    await page.getByRole("button", { name: "PascalCase", exact: true }).click();
    await expect(output(page)).toHaveValue("HelloWorldFooBar");

    await page.getByRole("button", { name: "snake_case", exact: true }).click();
    await expect(output(page)).toHaveValue("hello_world_foo_bar");

    await page.getByRole("button", { name: "kebab-case", exact: true }).click();
    await expect(output(page)).toHaveValue("hello-world-foo-bar");

    await page.getByRole("button", { name: "CONSTANT_CASE", exact: true }).click();
    await expect(output(page)).toHaveValue("HELLO_WORLD_FOO_BAR");
  });

  test("sentence case capitalizes after punctuation", async ({ page }) => {
    await page.goto("/tools/case-converter");
    await page.waitForTimeout(400); // wait for hydration
    await page.locator("textarea").first().fill("hello world. this is fine? yes!");
    await page.getByRole("button", { name: "Sentence case", exact: true }).click();
    await expect(output(page)).toHaveValue("Hello world. This is fine? Yes!");
  });

  test("line breaks are preserved", async ({ page }) => {
    await page.goto("/tools/case-converter");
    await page.waitForTimeout(400); // wait for hydration
    await page.locator("textarea").first().fill("first line\nsecond line");
    await page.getByRole("button", { name: "UPPERCASE", exact: true }).click();
    await expect(output(page)).toHaveValue("FIRST LINE\nSECOND LINE");
  });

  test("unicode words handled", async ({ page }) => {
    await page.goto("/tools/case-converter");
    await page.waitForTimeout(400); // wait for hydration
    await page.locator("textarea").first().fill("héllo wörld");
    await page.getByRole("button", { name: "Title Case", exact: true }).click();
    await expect(output(page)).toHaveValue("Héllo Wörld");
  });

  test("copy output and clear input", async ({ page, context }) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await page.goto("/tools/case-converter");
    await page.waitForTimeout(400); // wait for hydration
    await page.locator("textarea").first().fill("test text");
    await page.getByRole("button", { name: "Copy output" }).click();
    const clip = await page.evaluate(() => navigator.clipboard.readText());
    expect(clip).toContain("TEST TEXT"); // default UPPERCASE
    await page.getByRole("button", { name: "Clear" }).click();
    await expect(page.locator("textarea").first()).toHaveValue("");
  });
});
