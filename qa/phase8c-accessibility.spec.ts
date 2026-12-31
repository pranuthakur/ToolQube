import { test, expect } from "@playwright/test";

function parseColor(c: string): { r: number; g: number; b: number; a: number } {
  const m = c.match(/rgba?\(([^)]+)\)/);
  if (!m) throw new Error(`Bad color: ${c}`);
  const parts = m[1].split(",").map(Number);
  return { r: parts[0], g: parts[1], b: parts[2], a: parts.length > 3 ? parts[3] : 1 };
}

function luminance(r: number, g: number, b: number): number {
  const f = (v: number) => {
    v = v / 255;
    return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
}

function composite(fg: { r: number; g: number; b: number; a: number }, bg: { r: number; g: number; b: number }): { r: number; g: number; b: number } {
  return {
    r: Math.round(fg.r * fg.a + bg.r * (1 - fg.a)),
    g: Math.round(fg.g * fg.a + bg.g * (1 - fg.a)),
    b: Math.round(fg.b * fg.a + bg.b * (1 - fg.a)),
  };
}

function contrast(fgStr: string, bgStr: string, pageBg = "rgb(248, 250, 252)"): number {
  const fg = parseColor(fgStr);
  const bg = parseColor(bgStr);
  const page = parseColor(pageBg);
  const effectiveBg = bg.a < 1 ? composite(bg, page) : { r: bg.r, g: bg.g, b: bg.b };
  const effectiveFg = fg.a < 1 ? composite(fg, effectiveBg) : { r: fg.r, g: fg.g, b: fg.b };
  const l1 = luminance(effectiveFg.r, effectiveFg.g, effectiveFg.b);
  const l2 = luminance(effectiveBg.r, effectiveBg.g, effectiveBg.b);
  const [hi, lo] = l1 > l2 ? [l1, l2] : [l2, l1];
  return (hi + 0.05) / (lo + 0.05);
}

test("btn-soft inactive filter passes 4.5:1", async ({ page }) => {
  await page.goto("/tools");
  await page.waitForLoadState("networkidle");
  const btn = page.locator("button:has-text('PDF Tools')").first();
  await expect(btn).toBeVisible();
  const fg = await btn.evaluate(el => getComputedStyle(el).color);
  const bg = await btn.evaluate(el => getComputedStyle(el).backgroundColor);
  const r = contrast(fg, bg);
  expect(r).toBeGreaterThanOrEqual(4.5);
});

test("btn-primary active filter passes 4.5:1", async ({ page }) => {
  await page.goto("/tools");
  await page.waitForLoadState("networkidle");
  const btn = page.locator("button:has-text('PDF Tools')").first();
  await btn.click();
  await expect(btn).toHaveAttribute("aria-pressed", "true");
  const fg = await btn.evaluate(el => getComputedStyle(el).color);
  const bg = await btn.evaluate(el => getComputedStyle(el).backgroundColor);
  const r = contrast(fg, bg);
  expect(r).toBeGreaterThanOrEqual(4.5);
});

test("All button has aria-pressed", async ({ page }) => {
  await page.goto("/tools");
  await page.waitForLoadState("networkidle");
  const btn = page.locator("button:has-text('All')").first();
  await expect(btn).toHaveAttribute("aria-pressed", "true");
});

test("subfilter All has aria-pressed", async ({ page }) => {
  await page.goto("/tools?cat=pdf");
  await page.waitForLoadState("networkidle");
  const btn = page.locator("button:has-text('All')").nth(1);
  await expect(btn).toHaveAttribute("aria-pressed", "true");
});

test("navbar active link passes 4.5:1", async ({ page }) => {
  await page.goto("/tools");
  await page.waitForLoadState("networkidle");
  const link = page.locator('nav[aria-label="Main"] a[aria-current="page"]').first();
  await expect(link).toBeVisible();
  const fg = await link.evaluate(el => getComputedStyle(el).color);
  const bg = await link.evaluate(el => getComputedStyle(el).backgroundColor || "rgb(248, 250, 252)");
  const r = contrast(fg, bg);
  expect(r).toBeGreaterThanOrEqual(4.5);
});

test("inline link passes 4.5:1 on tool page", async ({ page }) => {
  await page.goto("/tools/merge-pdf");
  await page.waitForLoadState("networkidle");
  const link = page.locator("a.seo-link").first();
  if (await link.count() > 0) {
    const fg = await link.evaluate(el => getComputedStyle(el).color);
    const bg = await link.evaluate(el => getComputedStyle(el).backgroundColor || "rgb(248, 250, 252)");
    const r = contrast(fg, bg);
    expect(r).toBeGreaterThanOrEqual(4.5);
  }
});

test("homepage step numbers pass 3:1 for large text", async ({ page }) => {
  await page.goto("/");
  await page.waitForLoadState("networkidle");
  const steps = page.locator("span.font-bold").filter({ hasText: "01" }).first();
  await expect(steps).toBeVisible();
  const fg = await steps.evaluate(el => getComputedStyle(el).color);
  const bg = await steps.evaluate(el => getComputedStyle(el).backgroundColor || "rgb(255, 255, 255)");
  const r = contrast(fg, bg);
  expect(r).toBeGreaterThanOrEqual(3.0);
});
