import { expect, test } from "@playwright/test";

test("directory applies text entered before hydration", async ({ page }) => {
  let release!: () => void;
  const scripts = new Promise<void>(resolve => { release = resolve; });
  await page.route("**/_next/static/chunks/*.js*", async route => {
    await scripts;
    await route.continue();
  });
  const input = page.getByRole("textbox", { name: "Search tools" });
  try {
    await page.goto("/tools", { waitUntil: "commit" });
    await input.fill("Merge PDF");
    await expect(page.locator("[data-app-ready=true]")).toHaveCount(0);
  } finally {
    release();
  }
  await page.locator("[data-app-ready=true]").waitFor({ state: "attached" });
  await expect(input).toHaveValue("Merge PDF");
  await expect(page.locator("main a.tool-card")).toHaveCount(1);
  await expect(page.locator("main a.tool-card")).toHaveAttribute("href", "/tools/merge-pdf");
  await page.getByRole("button", { name: "Clear search", exact: true }).click();
  await expect(page.locator("main a.tool-card")).toHaveCount(552);
});

test("Back restores the directory position after visiting a shorter tool page", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 850 });
  await page.goto("/tools");
  await page.locator("[data-app-ready=true]").waitFor({ state: "attached" });
  await page.evaluate(() => document.fonts.ready);
  const last = page.locator("main a.tool-card").last();
  const href = await last.getAttribute("href");
  await last.evaluate(link => link.scrollIntoView({ block: "center", behavior: "instant" }));
  const y = await page.evaluate(() => window.scrollY);
  expect(y).toBeGreaterThan(10000);
  await last.click();
  await expect(page).toHaveURL(new URL(href!, page.url()).href, { timeout: 20_000 });
  await expect(page.locator("main h1").first()).toBeVisible();
  await page.goBack();
  await expect(last).toBeInViewport({ timeout: 20_000 });
  await expect.poll(() => page.evaluate(target => Math.abs(scrollY - target), y)).toBeLessThanOrEqual(1);
  await page.goForward();
  await expect(page).toHaveURL(new URL(href!, page.url()).href, { timeout: 30_000 });
});
