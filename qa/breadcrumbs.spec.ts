import { expect, test } from "@playwright/test";
import { gotoTool } from "./readiness";

test("tool page breadcrumb exposes Home > Tools > Category > tool with correct semantics", async ({ page }) => {
  await gotoTool(page, "merge-pdf");

  const nav = page.getByRole("navigation", { name: "Breadcrumb" });
  await expect(nav).toBeVisible();
  const items = nav.getByRole("listitem");
  await expect(items).toHaveCount(4);
  await expect(items.nth(0)).toContainText("Home");
  await expect(items.nth(1)).toContainText("Tools");
  await expect(items.nth(2)).toContainText("PDF Tools");
  await expect(items.nth(3)).toContainText("Merge PDF");

  // Home, Tools and Category are real links; the current tool is not.
  await expect(nav.getByRole("link", { name: "Home", exact: true })).toHaveAttribute("href", "/");
  await expect(nav.getByRole("link", { name: "Tools", exact: true })).toHaveAttribute("href", "/tools");
  await expect(nav.getByRole("link", { name: "PDF Tools" })).toHaveAttribute("href", "/categories/pdf");
  await expect(nav.locator('[aria-current="page"]')).toHaveText("Merge PDF");
  await expect(nav.getByRole("link", { name: "Merge PDF" })).toHaveCount(0);
});

test("breadcrumb links navigate to home, tools directory and category page", async ({ page }) => {
  await gotoTool(page, "image-resizer");
  const nav = page.getByRole("navigation", { name: "Breadcrumb" });

  await nav.getByRole("link", { name: "Home" }).click();
  await expect(page).toHaveURL(/\/$/, { timeout: 20_000 });
  await page.goBack();
  await gotoTool(page, "image-resizer");

  await nav.getByRole("link", { name: "Tools", exact: true }).click();
  await expect(page).toHaveURL(/\/tools$/, { timeout: 20_000 });
  await page.goBack();
  await gotoTool(page, "image-resizer");

  await nav.getByRole("link", { name: "Image Tools" }).click();
  await expect(page).toHaveURL(/\/categories\/image$/, { timeout: 20_000 });
  // The category page lists its tools, including Image Resizer.
  await expect(page.getByRole("link", { name: /Image Resizer/ }).first()).toBeVisible();
});

test("BreadcrumbList JSON-LD matches the visible trail", async ({ page }) => {
  await gotoTool(page, "compress-pdf");
  const scripts = page.locator('script[type="application/ld+json"]');
  const texts = await scripts.allTextContents();
  const jsonLdText = texts.find((t) => t.includes("BreadcrumbList"));
  expect(jsonLdText, "BreadcrumbList JSON-LD script").toBeTruthy();
  const data = JSON.parse(jsonLdText!);
  expect(data["@type"]).toBe("BreadcrumbList");
  expect(data.itemListElement.map((i: { position: number; name: string }) => [i.position, i.name])).toEqual([
    [1, "Home"],
    [2, "Tools"],
    [3, "PDF Tools"],
    [4, "Optimize PDF"],
  ]);
  expect(data.itemListElement[0].item).toMatch(/\/$/);
  expect(data.itemListElement[2].item).toMatch(/\/categories\/pdf$/);
  expect(data.itemListElement[3].item).toMatch(/\/tools\/compress-pdf$/);
});

test("breadcrumb fits mobile widths, supports dark mode and keyboard focus", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.addInitScript(() => localStorage.setItem("theme", "dark"));
  await gotoTool(page, "rotate-pdf");

  const nav = page.getByRole("navigation", { name: "Breadcrumb" });
  await expect(nav).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(361);
  await expect(page.locator("html")).toHaveClass(/\bdark\b/);

  // Keyboard: Tab reaches the Home link and Enter activates it.
  const homeLink = nav.getByRole("link", { name: "Home" });
  for (let i = 0; i < 25; i++) {
    await page.keyboard.press("Tab");
    if (await homeLink.evaluate((el) => el === document.activeElement)) break;
  }
  await expect(homeLink).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/$/, { timeout: 30_000 });
});
