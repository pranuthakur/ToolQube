import { test, expect } from "@playwright/test";

test("navbar and features overflow at mobile widths", async ({ page }) => {
  for (const width of [320, 360, 390]) {
    await page.setViewportSize({ width, height: 850 });
    await page.goto("/");
    await page.waitForLoadState("networkidle");
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow, `homepage ${width}px`).toBeLessThanOrEqual(0);

    await page.goto("/features");
    await page.waitForLoadState("networkidle");
    const featureOverflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(featureOverflow, `features ${width}px`).toBeLessThanOrEqual(0);

    await page.goto("/tools");
    await page.waitForLoadState("networkidle");
    const dirOverflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(dirOverflow, `directory ${width}px`).toBeLessThanOrEqual(0);
  }
});

test("tablet and desktop no overflow", async ({ page }) => {
  for (const width of [768, 1024, 1280, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/features");
    await page.waitForLoadState("networkidle");
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow, `features ${width}px`).toBeLessThanOrEqual(0);
  }
});

test("navbar fits at enlarged text", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("/");
  await page.waitForLoadState("networkidle");
  await page.evaluate(() => document.documentElement.style.fontSize = "32px");
  await page.waitForTimeout(500);
  const headerOverflow = await page.evaluate(() => {
    const header = document.querySelector("header");
    if (!header) return 0;
    const box = header.getBoundingClientRect();
    return Math.max(0, box.right - document.documentElement.clientWidth);
  });
  expect(headerOverflow).toBe(0);
});
