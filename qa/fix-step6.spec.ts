import { test, expect } from "@playwright/test";
import { waitForAppReady } from "./readiness";

const ROUTES = ["/", "/tools", "/tools/merge-pdf", "/tools/split-pdf"];

test("muted text contrast >= 4.5 in both themes", async ({ page }) => {
  for (const dark of [false, true]) {
    for (const route of ROUTES) {
      await page.goto(route);
      await waitForAppReady(page);
      const isDark = await page.locator("html").evaluate((html) => html.classList.contains("dark"));
      if (isDark !== dark) {
        await page.getByRole("button", { name: dark ? "Switch to dark mode" : "Switch to light mode" }).click();
      }
      if (dark) await expect(page.locator("html")).toHaveClass(/dark/);
      else await expect(page.locator("html")).not.toHaveClass(/dark/);
      const res = await page.evaluate(() => {
        const hexToRgb = (h: string) => {
          const m = h.trim().replace("#", "");
          return [0, 2, 4].map((i) => parseInt(m.substr(i, 2), 16));
        };
        const mutedHex = getComputedStyle(document.documentElement).getPropertyValue("--muted").trim();
        const target = hexToRgb(mutedHex);
        const lum = (c: number[]) => {
          const f = (v: number) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
          return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]);
        };
        const parse = (s: string) => { const m = s.match(/[\d.]+/g); return m && m.length >= 3 ? m.slice(0, 3).map(Number) : null; };
        const out: { text: string; ratio: number; foreground: string; background: string; tag: string }[] = [];
        document.querySelectorAll("*").forEach((el) => {
          if (el.children.length > 0 || !(el.textContent || "").trim()) return;
          const cs = getComputedStyle(el);
          const fg = parse(cs.color);
          if (!fg || fg.some((v, i) => Math.abs(v - target[i]) > 3)) return; // only muted-colored text
          let cur: Element | null = el; let bg: number[] | null = null;
          while (cur) {
            const b = getComputedStyle(cur).backgroundColor;
            const p = parse(b);
            const a = b.match(/[\d.]+/g);
            if (p && (!a || a.length < 4 || parseFloat(a[3]) > 0.9)) { bg = p; break; }
            cur = cur.parentElement;
          }
          if (!bg) bg = parse(getComputedStyle(document.body).backgroundColor);
          if (!bg) return;
          const l1 = lum(fg), l2 = lum(bg);
          out.push({ text: (el.textContent || "").trim().slice(0, 50), ratio: (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05), foreground: cs.color, background: `rgb(${bg.join(", ")})`, tag: el.tagName.toLowerCase() });
        });
        return out;
      });
      const min = res.length ? Math.min(...res.map((r) => r.ratio)) : 99;
      const worst = res.find((r) => r.ratio === min);
      console.log(`${dark ? "dark" : "light"} ${route}: muted nodes=${res.length} min=${min.toFixed(2)} worst=${JSON.stringify(worst)}`);
      expect(min).toBeGreaterThanOrEqual(4.5);
    }
  }
});
