import { test, expect } from "@playwright/test";
import path from "path";
import { waitForAppReady, waitForToolReady } from "./readiness";

const PDF6 = path.join(__dirname, "fixtures", "split6.pdf");

test.describe("Final Step10 — keyboard accessibility", () => {
  test("dropzone: Tab focus, Enter opens picker once, Space opens picker once", async ({ page }) => {
    await page.goto("/tools/merge-pdf");
    await waitForToolReady(page, "merge-pdf");
    // instrument input.click to count picker invocations
    await page.evaluate(() => {
      (window as any).__clicks = 0;
      const orig = HTMLInputElement.prototype.click;
      HTMLInputElement.prototype.click = function () { (window as any).__clicks++; return orig.call(this); };
    });
    const zone = page.locator(".dropzone[role='button'], .dropzone").first();
    await zone.focus();
    await expect(zone).toBeFocused();

    // Enter → filechooser + exactly one input.click
    const [fc1] = await Promise.all([page.waitForEvent("filechooser", { timeout: 5000 }), page.keyboard.press("Enter")]);
    expect(fc1).toBeTruthy();
    expect(await page.evaluate(() => (window as any).__clicks)).toBe(1);

    // Space → filechooser + click count increments by exactly 1 (no duplicates)
    const before = await page.evaluate(() => (window as any).__clicks);
    const [fc2] = await Promise.all([page.waitForEvent("filechooser", { timeout: 5000 }), page.keyboard.press("Space")]);
    expect(fc2).toBeTruthy();
    expect(await page.evaluate(() => (window as any).__clicks)).toBe(before + 1);

    // Space must not scroll the page
    const scrollY = await page.evaluate(() => window.scrollY);
    expect(scrollY).toBe(0);
    console.log("dropzone keyboard: Enter+Space each opened picker exactly once ✅");
  });

  test("mobile menu: keyboard open, focus to first link, Escape restores focus", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/");
    await waitForAppReady(page);
    const burger = page.getByRole("button", { name: "Open menu" });
    await burger.focus();
    await page.keyboard.press("Enter");
    await expect(page.getByRole("button", { name: "Close menu" })).toBeVisible();
    // focus moved to first menu link
    expect(await page.evaluate(() => document.activeElement?.textContent?.trim())).toBe("Home");
    // all menu links reachable via Tab
    const labels = ["All Tools", "Features", "About", "Get started"];
    for (const l of labels) {
      await page.keyboard.press("Tab");
      expect(await page.evaluate(() => document.activeElement?.textContent?.trim())).toBe(l);
    }
    // Escape closes + focus back on trigger
    await page.keyboard.press("Escape");
    await expect(burger).toBeFocused();
    await expect(page.locator("#mobile-menu")).toHaveCount(0);
    console.log("mobile menu keyboard flow ✅");
  });
});
