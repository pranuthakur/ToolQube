import { test, expect, type Page } from "@playwright/test";

const TOOL_SLUGS = [
  "merge-pdf", "split-pdf", "organize-pdf", "extract-pages", "rotate-pdf",
  "compress-pdf", "pdf-to-jpg", "jpg-to-pdf", "image-to-pdf",
  "watermark-pdf", "page-numbers", "add-images",
  "protect-pdf", "unlock-pdf",
];

function watch(page: Page) {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push("pageerror: " + e.message));
  page.on("console", (m) => {
    if (m.type() === "error") errors.push("console: " + m.text());
  });
  page.on("response", (r) => {
    if (r.status() >= 400) errors.push(`http ${r.status()}: ${r.url()}`);
  });
  return errors;
}

test.describe("Phase 1 — routes", () => {
  const routes = ["/", "/tools", "/about", "/features", ...TOOL_SLUGS.map((s) => `/tools/${s}`)];

  for (const route of routes) {
    test(`${route} loads without errors`, async ({ page }) => {
      const errs = watch(page);
      const res = await page.goto(route);
      expect(res?.status(), `${route} status`).toBe(200);
      // not a blank screen: body has visible text and a heading
      const text = await page.locator("body").innerText();
      expect(text.length).toBeGreaterThan(50);
      await expect(page.locator("h1, h2").first()).toBeVisible({ timeout: 10000 });
      const real = errs.filter((e) => !/favicon/i.test(e));
      expect(real, `errors on ${route}:\n${real.join("\n")}`).toEqual([]);
    });
  }

  test("unknown route returns 404", async ({ page }) => {
    const res = await page.goto("/tools/does-not-exist");
    expect(res?.status()).toBe(404);
  });

  test("robots.txt and sitemap.xml respond", async ({ page }) => {
    expect((await page.goto("/robots.txt"))?.status()).toBe(200);
    expect((await page.goto("/sitemap.xml"))?.status()).toBe(200);
  });
});

test.describe("Phase 1 — navigation", () => {
  test("logo returns to homepage from a tool page", async ({ page }) => {
    await page.goto("/tools/merge-pdf");
    await page.locator('header a[href="/"]').first().click();
    await expect(page).toHaveURL(/\/$/, { timeout: 20_000 });
    await expect(page.locator("h1")).toContainText("One Powerful Toolkit");
  });

  test("all navbar links navigate", async ({ page }) => {
    await page.goto("/");
    for (const [label, url] of [
      ["All Tools", "/tools"],
      ["Features", "/features"],
      ["About", "/about"],
    ] as const) {
      await page.locator(`header nav >> text=${label}`).first().click();
      await expect(page).toHaveURL(new RegExp(url.replace(/\//g, "\\/") + "$"), { timeout: 20_000 });
    }
  });

  test("tool card navigates to tool page", async ({ page }) => {
    await page.goto("/");
    await page.locator('a[href="/tools/merge-pdf"]').first().click();
    await expect(page).toHaveURL(/\/tools\/merge-pdf/, { timeout: 20_000 });
    await expect(page.locator("h1")).toContainText("Merge PDF");
  });

  test("back link returns to /tools", async ({ page }) => {
    await page.goto("/tools/split-pdf");
    await page.locator('a[href="/tools"]').first().click();
    await expect(page).toHaveURL(/\/tools$/, { timeout: 20_000 });
  });

  test("footer tool links work", async ({ page }) => {
    await page.goto("/");
    const link = page.locator('footer a[href="/tools/compress-pdf"]').first();
    await link.click();
    await expect(page).toHaveURL(/\/tools\/compress-pdf/, { timeout: 20_000 });
  });

  test("theme toggle works and persists", async ({ page }) => {
    await page.goto("/");
    const toggle = page.locator("header button[aria-label*='mode' i]").first();
    await toggle.click();
    await expect(page.locator("html")).toHaveClass(/dark/, { timeout: 5000 });
    await page.reload();
    await expect(page.locator("html")).toHaveClass(/dark/);
  });

  test("mobile menu opens and navigates", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/");
    await page.locator("header button[aria-label*='menu' i], header button:has(svg)").last().click();
    await page.locator('nav[aria-label="Mobile"] >> text=Features').click();
    await expect(page).toHaveURL(/\/features/, { timeout: 20_000 });
  });
});
