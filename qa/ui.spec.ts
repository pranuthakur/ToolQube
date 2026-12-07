import { test, expect, type Page } from "@playwright/test";

function watch(page: Page) {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push("pageerror: " + e.message));
  page.on("console", (m) => { if (m.type() === "error") errors.push("console: " + m.text()); });
  return errors;
}

test.describe("UI & theme", () => {
  test("dark mode toggle + persistence", async ({ page }) => {
    await page.goto("/");
    await page.locator("#theme-toggle, button[aria-label*='mode' i]").first().click();
    await expect(page.locator("html")).toHaveClass(/dark/, { timeout: 5000 });
    await page.reload();
    await expect(page.locator("html")).toHaveClass(/dark/);
    // toggle back
    await page.locator("button[aria-label*='mode' i]").first().click();
    await expect(page.locator("html")).not.toHaveClass(/dark/);
  });

  test("tools dashboard: search + category filter", async ({ page }) => {
    await page.goto("/tools");
    await page.getByPlaceholder(/Search tools/i).fill("watermark");
    await expect(page.getByText("Add Watermark")).toBeVisible();
    await expect(page.getByText("Merge PDF")).not.toBeVisible();
    await page.getByPlaceholder(/Search tools/i).fill("");
    await page.getByRole("button", { name: "Optimize PDF" }).click();
    await expect(page.getByText("Compress PDF")).toBeVisible();
    await expect(page.getByText("Add Watermark")).not.toBeVisible();
  });

  test("recently used appears after visiting a tool", async ({ page }) => {
    await page.goto("/tools/merge-pdf");
    await page.goto("/tools");
    await expect(page.getByText("Recently used")).toBeVisible();
    await expect(page.getByText("Merge PDF").first()).toBeVisible();
  });

  test("mobile viewport: no horizontal overflow", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    for (const p of ["/", "/tools", "/tools/image-to-pdf"]) {
      await page.goto(p);
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(overflow, `horizontal overflow on ${p}`).toBeLessThanOrEqual(1);
    }
  });

  test("tablet viewport renders", async ({ page }) => {
    await page.setViewportSize({ width: 768, height: 1024 });
    await page.goto("/tools/organize-pdf");
    await expect(page.locator("h1")).toBeVisible();
  });

  test("keyboard: theme toggle focusable + FAQ accordion", async ({ page }) => {
    await page.goto("/");
    const toggle = page.locator("button[aria-label*='mode' i]").first();
    await toggle.focus();
    await expect(toggle).toBeFocused();
    // FAQ accordion keyboard
    const faq = page.locator(".card summary, [data-radix-collection-item]").first();
    await faq.click();
    await expect(page.locator("text=never leave your device").first()).toBeVisible();
  });

  test("empty state: process button disabled until file", async ({ page }) => {
    await page.goto("/tools/merge-pdf");
    await expect(page.getByRole("button", { name: "Merge PDFs" })).toBeDisabled();
    await expect(page.getByText(/load|drop|merge/i).first()).toBeVisible();
  });

  test("no console errors on home interactions", async ({ page }) => {
    const errs = watch(page);
    await page.goto("/");
    await page.locator("button[aria-label*='mode' i]").first().click();
    await page.waitForTimeout(500);
    const real = errs.filter((e) => !/favicon/i.test(e));
    expect(real).toEqual([]);
  });
});
