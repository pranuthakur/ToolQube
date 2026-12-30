import { test, expect } from "@playwright/test";
import { waitForAppReady } from "./readiness";
import fs from "node:fs";
import path from "node:path";

// Registry-derived inventory (same parsing approach as scripts/seo-validate.mjs).
const toolsSrc = fs.readFileSync(path.resolve(__dirname, "../src/lib/tools.ts"), "utf8");
const slugRe = /slug: "([^"]+)"/g;
const TOOLS: { slug: string; title: string; section: string; status: string }[] = [];
let m;
while ((m = slugRe.exec(toolsSrc))) {
  const block = toolsSrc.slice(m.index, m.index + 1500);
  TOOLS.push({
    slug: m[1],
    title: block.match(/title: "([^"]+)"/)?.[1] ?? "",
    section: block.match(/section: "([^"]+)"/)?.[1] ?? "",
    status: block.match(/status: "([^"]+)"/)?.[1] ?? "",
  });
}
const LIVE = TOOLS.filter((t) => t.status === "live");
const CATEGORIES = [...new Set(LIVE.map((t) => t.section))];
const bySection = (s: string) => LIVE.filter((t) => t.section === s);

const MOJIBAKE = /[ÂÃâ][\u0080-\u00FF\u0152\u0153\u2013-\u201E\u2020-\u2022\u20AC\u2122]/;

function meta(html: string, name: string): string | null {
  const m = html.match(new RegExp(`<meta[^>]+(?:name|property)="${name}"[^>]+content="([^"]*)"`))
    ?? html.match(new RegExp(`<meta[^>]+content="([^"]*)"[^>]+(?:name|property)="${name}"`));
  return m ? m[1] : null;
}

function ldJson(html: string): any[] {
  return [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)]
    .map((x) => { try { return JSON.parse(x[1]); } catch { return null; } })
    .filter(Boolean);
}

async function getHtml(request: any, p: string): Promise<string> {
  const res = await request.get(p);
  expect(res.status(), `${p} status`).toBe(200);
  return res.text();
}

test.describe("SEO — category pages: routes & metadata", () => {
  test("exactly 11 live categories are expected", () => {
    expect(CATEGORIES.sort()).toEqual(
      ["audio", "calculator", "color", "converter", "developer", "document", "image", "pdf", "text", "utility", "video"].sort()
    );
  });

  for (const section of CATEGORIES) {
    test(`/categories/${section} has unique metadata, canonical and structured data`, async ({ request }) => {
      const html = await getHtml(request, `/categories/${section}`);
      const tools = bySection(section);

      const title = html.match(/<title>([^<]*)<\/title>/)?.[1] ?? "";
      expect(title).toContain("Free Online");
      expect(title).toContain("· ToolQube");
      expect(title).not.toMatch(MOJIBAKE);

      const desc = meta(html, "description") ?? "";
      expect(desc.length).toBeGreaterThan(70);
      expect(desc.length).toBeLessThanOrEqual(160);
      expect(desc).not.toMatch(MOJIBAKE);

      const canon = html.match(/<link rel="canonical" href="([^"]+)"/)?.[1] ?? "";
      expect(canon).toMatch(new RegExp(`https://[^/]+/categories/${section}$`));
      expect(meta(html, "og:url")).toMatch(new RegExp(`/categories/${section}$`));
      expect(meta(html, "og:title")).toBeTruthy();
      expect(meta(html, "og:description")).toBeTruthy();
      expect(meta(html, "og:image")).toBeTruthy();
      expect(meta(html, "twitter:card")).toBe("summary_large_image");
      expect(meta(html, "robots") ?? "").not.toContain("noindex");

      expect((html.match(/<h1[\s>]/g) ?? []).length).toBe(1);
      expect(html).toContain(`${tools.length} tool`);

      const types = ldJson(html).map((j) => j["@type"]);
      expect(types).toContain("BreadcrumbList");
      expect(types).toContain("CollectionPage");
      expect(types).toContain("ItemList");

      const itemList = ldJson(html).find((j) => j["@type"] === "ItemList");
      expect(itemList.numberOfItems).toBe(tools.length);
      expect(itemList.itemListElement).toHaveLength(tools.length);
      itemList.itemListElement.forEach((el: any, i: number) => {
        expect(el.position).toBe(i + 1);
        expect(el.name).toBe(tools[i].title);
        expect(el.url).toMatch(new RegExp(`/tools/${tools[i].slug}$`));
      });
    });

    test(`/categories/${section} server-renders every live tool link`, async ({ request }) => {
      const html = await getHtml(request, `/categories/${section}`);
      const tools = bySection(section);
      for (const t of tools) {
        expect(html, `missing SSR link for ${t.slug}`).toContain(`href="/tools/${t.slug}"`);
      }
      // Coming-soon tools are never linked from category pages.
      for (const t of TOOLS.filter((x) => x.section === section && x.status === "soon")) {
        expect(html).not.toContain(`href="/tools/${t.slug}"`);
      }
    });
  }
});

test.describe("SEO — category pages: invalid routes", () => {
  for (const bad of ["/categories/bogus", "/categories/data", "/categories/utilities", "/categories/PDF", "/categories/pdf/extra"]) {
    test(`${bad} returns 404`, async ({ request }) => {
      const res = await request.get(bad);
      expect(res.status()).toBe(404);
    });
  }
});

test.describe("SEO — category pages: interactive behavior", () => {
  test("category search filters tools and subcategory pills narrow results", async ({ page }) => {
    await page.goto("/categories/pdf");
    const cards = page.locator('main a[href^="/tools/"]');
    const initial = await cards.count();
    expect(initial).toBe(bySection("pdf").length);

    await page.getByRole("searchbox", { name: /search pdf tools/i }).fill("merge");
    await expect(page.locator('main a[href="/tools/merge-pdf"]')).toBeVisible();
    await expect(page.locator('main a[href="/tools/split-pdf"]')).toHaveCount(0);
    await page.getByRole("searchbox", { name: /search pdf tools/i }).fill("");
    await expect(cards).toHaveCount(initial);

    const organize = page.getByRole("button", { name: /^Organize/ });
    if (await organize.count()) {
      await organize.click();
      await expect(page.getByText(/\d+ tools? in Organize/)).toBeVisible();
    }
  });

  test("tool card navigates to the tool page", async ({ page }) => {
    await page.goto("/categories/image");
    await page.locator('main a[href="/tools/image-resizer"]').first().click();
    await expect(page).toHaveURL(/\/tools\/image-resizer$/, { timeout: 20_000 });
    await expect(page.locator("h1")).toContainText("Image Resizer");
  });

  test("homepage category cards link to canonical category pages", async ({ page }) => {
    await page.goto("/");
    const pdfCard = page.locator('a[href="/categories/pdf"]').first();
    await expect(pdfCard).toBeVisible();
    await expect(pdfCard).toContainText("PDF Tools");
    await pdfCard.click();
    // Client-side navigation commits can exceed the default 5s window in
    // WebKit/Firefox under full-suite load (traces show /categories/pdf
    // renders), so allow a wider bounded window.
    await expect(page).toHaveURL(/\/categories\/pdf$/, { timeout: 20_000 });
    await expect(page.locator("h1")).toContainText("Free Online PDF Tools");
  });

  test("filtered directory URLs still work and canonicalize to /tools", async ({ request }) => {
    const res = await request.get("/tools?cat=pdf");
    expect(res.status()).toBe(200);
    const html = await res.text();
    expect(html).toMatch(/<link rel="canonical" href="https:\/\/[^"]*\/tools"/);
    expect(html).toContain('href="/tools/merge-pdf"');
  });

  test("tool breadcrumb links to its category page", async ({ page }) => {
    await page.goto("/tools/mortgage-calculator");
    const nav = page.getByRole("navigation", { name: "Breadcrumb" });
    await expect(nav.getByRole("link", { name: "Calculator Tools" })).toHaveAttribute("href", "/categories/calculator");
    await nav.getByRole("link", { name: "Calculator Tools" }).click();
    await expect(page).toHaveURL(/\/categories\/calculator$/, { timeout: 20_000 });
    await expect(page.locator('main a[href="/tools/mortgage-calculator"]').first()).toBeVisible();
  });
});

test.describe("SEO — category pages: themes, mobile & a11y", () => {
  for (const theme of ["light", "dark"] as const) {
    test(`${theme} theme renders without horizontal overflow at mobile widths`, async ({ page }) => {
      await page.addInitScript((t) => localStorage.setItem("theme", t), theme);
      for (const width of [360, 390, 430, 768]) {
        await page.setViewportSize({ width, height: 800 });
        await page.goto("/categories/pdf");
        await page.waitForLoadState("networkidle");
        const scrollWidth = await page.evaluate(() => document.documentElement.scrollWidth);
        expect(scrollWidth, `${theme} @${width}px overflow`).toBeLessThanOrEqual(width + 1);
        await expect(page.locator("html")).toHaveClass(new RegExp(`\\b${theme}\\b`));
      }
    });
  }

  test("desktop widths render correctly", async ({ page }) => {
    for (const width of [1024, 1280, 1440, 1920]) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto("/categories/color");
      await page.waitForLoadState("networkidle");
      const scrollWidth = await page.evaluate(() => document.documentElement.scrollWidth);
      expect(scrollWidth, `@${width}px overflow`).toBeLessThanOrEqual(width + 1);
      await expect(page.locator("h1")).toContainText("Free Online Color & Design Tools");
    }
  });

  test("FAQ details and search are keyboard accessible", async ({ page }) => {
    await page.goto("/categories/developer");
    await waitForAppReady(page);
    const summary = page.locator("summary").first();
    await summary.focus();
    await expect(summary).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page.locator("details[open]").first()).toBeVisible();

    const search = page.getByRole("searchbox", { name: /search developer tools/i });
    await search.focus();
    await expect(search).toBeFocused();
    const before = await page.locator('main a[href^="/tools/"]').count();
    await search.fill("json");
    const after = await page.locator('main a[href^="/tools/"]').count();
    expect(after).toBeLessThan(before);
    expect(after).toBeGreaterThan(0);
  });

  test("no live tool is orphaned: every tool appears on its category page", async ({ request }) => {
    for (const section of CATEGORIES) {
      const html = await getHtml(request, `/categories/${section}`);
      for (const t of bySection(section)) {
        expect(html).toContain(`href="/tools/${t.slug}"`);
      }
    }
  });
});
