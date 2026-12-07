import { test, expect } from "@playwright/test";

function setup(page: any) {
  return page.evaluate(() => {
    const lum = (c: number[]) => {
      const f = (v: number) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
      return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]);
    };
    const parse = (s: string) => { const m = s.match(/[\d.]+/g); return m && m.length >= 3 ? m.slice(0, 3).map(Number) : null; };
    const effBg = (el: Element) => {
      let cur: Element | null = el;
      while (cur) {
        const b = getComputedStyle(cur).backgroundColor;
        const p = parse(b); const a = b.match(/[\d.]+/g);
        if (p && (!a || a.length < 4 || parseFloat(a[3]) > 0.9)) return p;
        cur = cur.parentElement;
      }
      return parse(getComputedStyle(document.body).backgroundColor);
    };
    const contrast = (el: Element) => {
      const fg = parse(getComputedStyle(el).color);
      const bg = effBg(el);
      if (!fg || !bg) return null;
      const l1 = lum(fg), l2 = lum(bg);
      return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
    };
    (window as any).__qa = { lum, parse, effBg, contrast };
  });
}

test.describe("Final Step11 — contrast & touch targets", () => {
  for (const dark of [false, true]) {
    test(`contrast ${dark ? "dark" : "light"}`, async ({ page }) => {
      await page.setViewportSize({ width: 390, height: 844 });
      await page.goto("/tools/merge-pdf");
      await page.evaluate((d) => document.documentElement.classList.toggle("dark", d), dark);
      await page.waitForTimeout(300);
      await setup(page);

      // primary button
      const primary = await page.evaluate(() => {
        const btn = document.querySelector(".btn-primary") as HTMLElement;
        return btn ? (window as any).__qa.contrast(btn) : null;
      });
      console.log(`${dark ? "dark" : "light"} btn-primary: ${primary?.toFixed(2)}`);
      expect(primary).toBeGreaterThanOrEqual(4.5);

      // muted text (all muted-colored nodes, min ratio)
      const mutedMin = await page.evaluate(() => {
        const mutedHex = getComputedStyle(document.documentElement).getPropertyValue("--muted").trim().replace("#", "");
        const target = [0, 2, 4].map((i) => parseInt(mutedHex.substr(i, 2), 16));
        const parse = (window as any).__qa.parse;
        let min = 99;
        document.querySelectorAll("*").forEach((el) => {
          if (el.children.length > 0 || !(el.textContent || "").trim()) return;
          const fg = parse(getComputedStyle(el).color);
          if (!fg || fg.some((v: number, i: number) => Math.abs(v - target[i]) > 3)) return;
          const r = (window as any).__qa.contrast(el);
          if (r !== null) min = Math.min(min, r);
        });
        return min;
      });
      console.log(`${dark ? "dark" : "light"} muted min: ${mutedMin === 99 ? "n/a" : mutedMin.toFixed(2)}`);
      expect(mutedMin).toBeGreaterThanOrEqual(4.5);

      // icon chips: logo chip + theme knob (filled, white glyph)
      const chips = await page.evaluate(() => {
        const out: number[] = [];
        document.querySelectorAll("span, button").forEach((el) => {
          const r = el.getBoundingClientRect();
          if (r.width < 10 || r.height < 10) return;
          const bg = (window as any).__qa.parse(getComputedStyle(el).backgroundColor);
          const fg = (window as any).__qa.parse(getComputedStyle(el).color);
          if (bg && fg && fg[0] > 240 && fg[1] > 240 && fg[2] > 240 && bg[0] < 200) {
            const l1 = (window as any).__qa.lum(fg), l2 = (window as any).__qa.lum(bg);
            out.push((Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05));
          }
        });
        return out;
      });
      console.log(`${dark ? "dark" : "light"} chips: ${chips.map((c) => c.toFixed(2)).join(", ")}`);
      for (const c of chips) expect(c).toBeGreaterThanOrEqual(4.5);
    });
  }

  test("touch targets @390px", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/");
    await page.getByRole("button", { name: "Open menu" }).click();
    const targets = await page.evaluate(() => {
      const pick = (sel: string) => {
        const el = document.querySelector(sel) as HTMLElement;
        if (!el) return null;
        const r = el.getBoundingClientRect();
        return { w: Math.round(r.width), h: Math.round(r.height) };
      };
      return {
        burger: pick('header button[aria-controls="mobile-menu"]'),
        search: pick('header a[aria-label="Search tools"]'),
        theme: pick('header button[title="Toggle theme"]'),
        menuLinks: [...document.querySelectorAll("#mobile-menu a")].map((a) => {
          const r = a.getBoundingClientRect();
          return { t: (a.textContent || "").trim(), h: Math.round(r.height) };
        }),
      };
    });
    console.log("targets:", JSON.stringify(targets));
    for (const [k, v] of Object.entries({ burger: targets.burger, theme: targets.theme })) {
      expect(v, k).not.toBeNull();
      expect((v as any).w, `${k} width`).toBeGreaterThanOrEqual(44);
      expect((v as any).h, `${k} height`).toBeGreaterThanOrEqual(44);
    }
    for (const l of targets.menuLinks!) {
      expect(l.h, `menu link "${l.t}" height`).toBeGreaterThanOrEqual(44);
    }
    // search button is hidden below sm(640) by design — measure it where visible
    await page.setViewportSize({ width: 768, height: 1024 });
    await page.goto("/");
    const s = await page.evaluate(() => {
      const el = document.querySelector('header a[aria-label="Search tools"]') as HTMLElement;
      const r = el.getBoundingClientRect();
      return { w: Math.round(r.width), h: Math.round(r.height), visible: r.width > 0 };
    });
    console.log("search @768:", JSON.stringify(s));
    expect(s.visible).toBe(true);
    expect(s.w).toBeGreaterThanOrEqual(44);
    expect(s.h).toBeGreaterThanOrEqual(44);
  });
});
