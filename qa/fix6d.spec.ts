import { test, expect } from "@playwright/test";
import { waitForAppReady } from "./readiness";

const WIDTHS = [[360, 800], [375, 812], [390, 844], [430, 932]] as const;

function lum(c: number[]) {
  const f = (v: number) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
  return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]);
}
const parse = (s: string) => { const m = s.match(/[\d.]+/g); return m && m.length >= 3 ? m.slice(0, 3).map(Number) : null; };

test.describe("6D Fix1 — icon chip contrast", () => {
  for (const dark of [false, true]) {
    test(`chips >= 3:1 ${dark ? "dark" : "light"}`, async ({ page }) => {
      await page.goto("/");
      await page.evaluate((d) => document.documentElement.classList.toggle("dark", d), dark);
      await page.waitForTimeout(300);
      const chips = await page.evaluate(() => {
        const out: { name: string; ratio: number }[] = [];
        const lum = (c: number[]) => {
          const f = (v: number) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
          return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]);
        };
        const parse = (s: string) => { const m = s.match(/[\d.]+/g); return m && m.length >= 3 ? m.slice(0, 3).map(Number) : null; };
        document.querySelectorAll("span, button, a").forEach((el) => {
          const r = el.getBoundingClientRect();
          if (r.width < 10 || r.height < 10) return;
          const cs = getComputedStyle(el);
          const bg = parse(cs.backgroundColor);
          const fg = parse(cs.color);
          // only filled chips: non-transparent bg + white-ish text
          if (!bg || !fg) return;
          if (fg[0] > 240 && fg[1] > 240 && fg[2] > 240 && bg[0] < 200) {
            const l1 = lum(fg), l2 = lum(bg);
            out.push({
              name: `${el.tagName}.${(el.getAttribute("class") || "").slice(0, 40)}`,
              ratio: (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05),
            });
          }
        });
        return out;
      });
      console.log(`${dark ? "dark" : "light"} chips:`, chips);
      for (const c of chips) expect(c.ratio).toBeGreaterThanOrEqual(3);
      expect(chips.length).toBeGreaterThanOrEqual(2); // logo chip + theme knob
    });
  }
});

test.describe("6D Fix2 — mobile menu keyboard", () => {
  test("open focuses first link, Escape closes + restores focus, links navigable", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/");
    await waitForAppReady(page);
    const burger = page.getByRole("button", { name: "Open menu" });
    await burger.focus();
    await page.keyboard.press("Enter");
    await expect(page.getByRole("button", { name: "Close menu" })).toBeVisible();
    // focus moved into menu (first link)
    const focused = await page.evaluate(() => document.activeElement?.textContent?.trim());
    console.log("focus after open:", focused);
    expect(focused).toBe("Home");
    // Tab through menu links
    for (const label of ["All Tools", "Features", "About", "Get started"]) {
      await page.keyboard.press("Tab");
      const f = await page.evaluate(() => document.activeElement?.textContent?.trim());
      expect(f).toBe(label);
    }
    // Escape closes + focus returns to trigger
    await page.keyboard.press("Escape");
    await expect(page.getByRole("button", { name: "Open menu" })).toBeFocused();
    await expect(page.locator("#mobile-menu")).toHaveCount(0);
    // reopen with Space, activate a link → navigates + menu closes
    await page.keyboard.press("Space");
    await expect(page.locator("#mobile-menu")).toBeVisible();
    await page.locator("#mobile-menu").getByRole("link", { name: "All Tools", exact: true }).click();
    await expect(page).toHaveURL(/\/tools/);
    await expect(page.locator("#mobile-menu")).toHaveCount(0);
  });
});

test.describe("6D Fix3 — touch targets + overflow", () => {
  for (const [w, h] of WIDTHS) {
    test(`targets >= 40px & no overflow @${w}x${h}`, async ({ page }) => {
      await page.setViewportSize({ width: w, height: h });
      const errs: string[] = [];
      page.on("pageerror", (e) => errs.push(e.message));
      await page.goto("/");
      // horizontal overflow
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(overflow).toBeLessThanOrEqual(0);
      // open menu, measure targets
      await page.getByRole("button", { name: "Open menu" }).click();
      const sizes = await page.evaluate(() => {
        const sel = [
          'button[aria-label="Close menu"]',
          "#mobile-menu a",
          "#mobile-menu .btn",
          'button[aria-label*="theme" i], button[title="Toggle theme"]',
        ];
        const out: { name: string; w: number; h: number }[] = [];
        document.querySelectorAll(sel.join(",")).forEach((el) => {
          const r = el.getBoundingClientRect();
          if (r.width > 0) out.push({ name: (el.textContent || el.getAttribute("aria-label") || "").trim().slice(0, 20), w: Math.round(r.width), h: Math.round(r.height) });
        });
        return out;
      });
      console.log(`@${w}:`, JSON.stringify(sizes));
      for (const s of sizes) {
        expect(s.w).toBeGreaterThanOrEqual(40);
        expect(s.h).toBeGreaterThanOrEqual(40);
      }
      expect(errs).toEqual([]);
    });
  }
});
