import { test, expect } from "@playwright/test";
import { waitForAppReady } from "./readiness";

const PAGES = ["/", "/tools", "/tools/merge-pdf", "/tools/split-pdf", "/tools/image-to-pdf"];
const WIDTHS = [360, 390, 430, 1440] as const;

test.describe("Final Step8 — responsive layout", () => {
  for (const w of WIDTHS) {
    test(`no overflow + layout sanity @${w}px`, async ({ page }) => {
      await page.setViewportSize({ width: w, height: 844 });
      const errs: string[] = [];
      page.on("pageerror", (e) => errs.push(e.message));
      for (const route of PAGES) {
        await page.goto(route);
        await waitForAppReady(page);
        // horizontal overflow
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
        expect(overflow, `${route} @${w} overflow=${overflow}px`).toBeLessThanOrEqual(0);
        // elements extending beyond right edge (excluding off-canvas menus)
        const wide = await page.evaluate(() => {
          const vw = document.documentElement.clientWidth;
          const bad: string[] = [];
          const categoryStrip = document.getElementById("categories");
          const scrollable = categoryStrip && getComputedStyle(categoryStrip).overflowX === "auto" &&
            categoryStrip.scrollWidth > categoryStrip.clientWidth;
          if (scrollable) {
            const strip = categoryStrip.getBoundingClientRect();
            const initialScroll = categoryStrip.scrollLeft;
            for (const button of categoryStrip.querySelectorAll("button")) {
              button.scrollIntoView({ block: "nearest", inline: "nearest", behavior: "instant" });
              const bounds = button.getBoundingClientRect();
              if (bounds.left < Math.max(0, strip.left) - 1 || bounds.right > Math.min(vw, strip.right) + 1) {
                bad.push(`Unreachable category: ${button.textContent?.trim()}`);
              }
            }
            categoryStrip.scrollLeft = initialScroll;
          }
          document.querySelectorAll("body *").forEach((el) => {
            const r = el.getBoundingClientRect();
            const cs = getComputedStyle(el);
            if (cs.position === "fixed" || r.width === 0) return;
            if (scrollable && el !== categoryStrip && categoryStrip.contains(el)) return;
            if (r.right > vw + 1 && r.left < vw) {
              const t = (el.textContent || "").trim().slice(0, 30);
              if (t) bad.push(`${el.tagName}:${t}`);
            }
          });
          return bad.slice(0, 5);
        });
        expect(wide, `${route} @${w} clipped: ${wide.join(" | ")}`).toEqual([]);
      }
      // navbar sanity
      if (w < 768) {
        const burger = page.getByRole("button", { name: "Open menu" });
        await expect(burger).toBeVisible();
        const bb = await burger.boundingBox();
        expect(bb!.x + bb!.width).toBeLessThanOrEqual(w);
        // mobile menu opens
        await page.goto("/");
        await burger.click();
        await expect(page.locator("#mobile-menu")).toBeVisible();
        await page.keyboard.press("Escape");
        await expect(page.locator("#mobile-menu")).toHaveCount(0);
      } else {
        await page.goto("/");
        await expect(page.locator("nav[aria-label='Main']")).toBeVisible();
      }
      expect(errs).toEqual([]);
    });
  }
});
