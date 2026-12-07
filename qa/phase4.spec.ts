import { test, expect, type Page } from "@playwright/test";
import path from "path";
import fs from "fs";

const SHOTS = path.resolve(__dirname, "shots");
fs.mkdirSync(SHOTS, { recursive: true });
const FIX = path.resolve(__dirname, "fixtures");

const SLUGS = [
  "merge-pdf", "split-pdf", "organize-pdf", "extract-pages", "rotate-pdf",
  "compress-pdf", "pdf-to-jpg", "jpg-to-pdf", "image-to-pdf",
  "watermark-pdf", "page-numbers", "add-images", "protect-pdf", "unlock-pdf",
];
const ROUTES = ["/", "/tools", "/features", "/about", ...SLUGS.map((s) => `/tools/${s}`)];

const VIEWPORTS = [
  { name: "desktop-1920", w: 1920, h: 1080 },
  { name: "desktop-1440", w: 1440, h: 900 },
  { name: "desktop-1366", w: 1366, h: 768 },
  { name: "tablet-1024", w: 1024, h: 768 },
  { name: "tablet-768", w: 768, h: 1024 },
  { name: "mobile-430", w: 430, h: 932 },
  { name: "mobile-390", w: 390, h: 844 },
  { name: "mobile-360", w: 360, h: 800 },
];

interface Overflow { route: string; vw: number; scrollW: number; offenders: string[] }

async function checkOverflow(page: Page, route: string, vw: number): Promise<Overflow | null> {
  await page.goto(route, { waitUntil: "networkidle" });
  const res = await page.evaluate((vw) => {
    const de = document.documentElement;
    const scrollW = de.scrollWidth;
    const offenders: string[] = [];
    if (scrollW > de.clientWidth + 1) {
      for (const el of Array.from(document.querySelectorAll("body *"))) {
        const r = el.getBoundingClientRect();
        if (r.width > 0 && (r.right > vw + 2 || r.left < -2)) {
          const cls = (el as HTMLElement).className?.toString().slice(0, 60) ?? "";
          offenders.push(`${el.tagName.toLowerCase()}.${cls} right=${Math.round(r.right)} w=${Math.round(r.width)}`);
          if (offenders.length >= 5) break;
        }
      }
    }
    return { scrollW, clientW: de.clientWidth, offenders };
  }, vw);
  if (res.scrollW > res.clientW + 1) {
    return { route, vw, scrollW: res.scrollW, offenders: res.offenders };
  }
  return null;
}

test.describe("Phase 4 — UI sweep", () => {
  for (const vp of VIEWPORTS) {
    test(`overflow sweep @ ${vp.name} (${vp.w}x${vp.h})`, async ({ page }) => {
      await page.setViewportSize({ width: vp.w, height: vp.h });
      const issues: Overflow[] = [];
      const errors: string[] = [];
      page.on("pageerror", (e) => errors.push(`${e.message}`));
      page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
      for (const route of ROUTES) {
        const o = await checkOverflow(page, route, vp.w);
        if (o) issues.push(o);
      }
      console.log(`\n=== ${vp.name} ===`);
      if (issues.length === 0) console.log("no horizontal overflow on any route");
      for (const i of issues) {
        console.log(`OVERFLOW ${i.route}: scrollW=${i.scrollW} vw=${i.vw}`);
        i.offenders.forEach((o) => console.log(`   ${o}`));
      }
      if (errors.length) console.log("console errors:", errors.slice(0, 5));
      // evidence screenshots on key pages
      await page.goto("/", { waitUntil: "networkidle" });
      await page.screenshot({ path: path.join(SHOTS, `home-${vp.name}.png`), fullPage: false });
      await page.goto("/tools/split-pdf", { waitUntil: "networkidle" });
      await page.screenshot({ path: path.join(SHOTS, `split-${vp.name}.png`), fullPage: false });
      await page.goto("/tools", { waitUntil: "networkidle" });
      await page.screenshot({ path: path.join(SHOTS, `tools-${vp.name}.png`), fullPage: false });
      expect(true).toBe(true); // report-only sweep
    });
  }
});

test.describe("Phase 4 — Theme", () => {
  test("dark/light toggle, contrast, persistence", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/", { waitUntil: "networkidle" });

    const readTheme = () => page.evaluate(() => ({
      cls: document.documentElement.className,
      bg: getComputedStyle(document.body).backgroundColor,
      fg: getComputedStyle(document.body).color,
      stored: localStorage.getItem("theme"),
    }));

    const light = await readTheme();
    console.log("initial:", JSON.stringify(light));

    // toggle to dark
    const toggle = page.getByRole("button", { name: /switch to (dark|light) mode/i });
    await toggle.click();
    await page.waitForTimeout(300);
    const dark = await readTheme();
    console.log("after toggle:", JSON.stringify(dark));
    expect(dark.cls).toContain("dark");
    expect(dark.bg).not.toBe(light.bg);

    // contrast ratio helper result (body text vs bg)
    const contrast = await page.evaluate(() => {
      const lum = (c: string) => {
        const m = c.match(/[\d.]+/g)!.map(Number);
        const [r, g, b] = m.slice(0, 3).map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); });
        return 0.2126 * r + 0.7152 * g + 0.0722 * b;
      };
      const bg = getComputedStyle(document.body).backgroundColor;
      const fg = getComputedStyle(document.body).color;
      const l1 = lum(bg), l2 = lum(fg);
      return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
    });
    console.log("dark body contrast ratio:", contrast.toFixed(2));

    // persistence across reload
    await page.reload({ waitUntil: "networkidle" });
    const afterReload = await readTheme();
    console.log("after reload:", JSON.stringify(afterReload));
    expect(afterReload.cls).toContain("dark");

    // screenshot dark home + tools + a tool page
    await page.screenshot({ path: path.join(SHOTS, "theme-dark-home-1440.png") });
    await page.goto("/tools/watermark-pdf", { waitUntil: "networkidle" });
    await page.screenshot({ path: path.join(SHOTS, "theme-dark-tool-1440.png") });
    await page.goto("/tools", { waitUntil: "networkidle" });
    await page.screenshot({ path: path.join(SHOTS, "theme-dark-tools-1440.png") });

    // back to light
    await page.getByRole("button", { name: /switch to light mode/i }).click();
    await page.waitForTimeout(300);
    const lightAgain = await readTheme();
    expect(lightAgain.cls).not.toContain("dark");
    await page.screenshot({ path: path.join(SHOTS, "theme-light-tools-1440.png") });

    // mobile dark check
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/", { waitUntil: "networkidle" });
    await page.getByRole("button", { name: /switch to dark mode/i }).click();
    await page.waitForTimeout(300);
    await page.screenshot({ path: path.join(SHOTS, "theme-dark-home-390.png") });
    const mob = await readTheme();
    console.log("mobile dark:", JSON.stringify(mob));
    expect(mob.cls).toContain("dark");
  });
});

test.describe("Phase 4 — Mobile nav & search", () => {
  test("mobile menu open/close/navigate @390", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/", { waitUntil: "networkidle" });
    const burger = page.getByRole("button", { name: /open menu/i });
    await expect(burger).toBeVisible();
    await burger.click();
    const mobileNav = page.locator('nav[aria-label="Mobile"]');
    await expect(mobileNav).toBeVisible();
    await page.screenshot({ path: path.join(SHOTS, "mobile-menu-open-390.png") });
    // all 4 links + CTA
    for (const l of ["Home", "All Tools", "Features", "About"]) {
      await expect(mobileNav.getByRole("link", { name: l, exact: true })).toBeVisible();
    }
    await mobileNav.getByRole("link", { name: "Features" }).click();
    await expect(page).toHaveURL(/\/features/);
    // menu should close after navigation
    await expect(mobileNav).toHaveCount(0);
  });

  test("mobile menu keyboard usability", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/", { waitUntil: "networkidle" });
    await page.keyboard.press("Tab");
    // tab until burger focused (max 15 tabs)
    let found = false;
    for (let i = 0; i < 15; i++) {
      const label = await page.evaluate(() => (document.activeElement as HTMLElement)?.getAttribute("aria-label") ?? "");
      if (/open menu/i.test(label)) { found = true; break; }
      await page.keyboard.press("Tab");
    }
    console.log("burger reachable by keyboard:", found);
    if (found) {
      await page.keyboard.press("Enter");
      await expect(page.locator('nav[aria-label="Mobile"]')).toBeVisible();
    }
  });

  test("tool search + category filters + empty state", async ({ page }) => {
    await page.goto("/tools", { waitUntil: "networkidle" });
    const cards = page.locator("a[href^='/tools/']");
    const total = await cards.count();
    console.log("total tool cards:", total);
    const searchBox = page.getByRole("textbox", { name: "Search tools" });
    await searchBox.fill("watermark");
    await page.waitForTimeout(300);
    const wm = await cards.count();
    console.log("after 'watermark':", wm);
    expect(wm).toBeLessThan(total);
    expect(wm).toBeGreaterThan(0);
    await page.screenshot({ path: path.join(SHOTS, "search-watermark.png") });
    await searchBox.fill("zzzznope");
    await page.waitForTimeout(300);
    await expect(page.getByText(/No tools match/)).toBeVisible();
    await page.screenshot({ path: path.join(SHOTS, "search-empty.png") });
    await searchBox.fill("");
    // category filter
    const catBtns = page.locator("button.btn-soft, button.btn-primary").filter({ hasText: /./ });
    const before = await cards.count();
    // click a non-All category button
    const labels = await page.locator("button").allInnerTexts();
    console.log("category buttons:", labels.filter((t) => t.length < 20).slice(0, 12));
  });
});

test.describe("Phase 4 — Interaction states & a11y smoke", () => {
  test("tool page states @390: upload, file row, disabled btn, long filename", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/tools/merge-pdf", { waitUntil: "networkidle" });
    await page.screenshot({ path: path.join(SHOTS, "merge-empty-390.png") });
    // merge button disabled with no files
    const mergeBtn = page.getByRole("button", { name: "Merge PDFs", exact: true });
    await expect(mergeBtn).toBeDisabled();
    // upload two files
    const input = page.locator(".dropzone input[type=file]").first();
    const longName = path.join(FIX, "merge-a.pdf");
    await input.setInputFiles([longName, path.join(FIX, "merge-b.pdf")]);
    await page.waitForTimeout(800);
    await page.screenshot({ path: path.join(SHOTS, "merge-files-390.png") });
    await expect(mergeBtn).toBeEnabled();
    // check nothing overflows after file rows appear
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    console.log("merge-pdf @390 overflow px:", overflow);
    // process → success state
    await mergeBtn.click();
    const dl = page.getByRole("button", { name: "Download" });
    await expect(dl).toBeVisible({ timeout: 20000 });
    await page.screenshot({ path: path.join(SHOTS, "merge-success-390.png") });
  });

  test("a11y smoke: headings, labels, alt text, focus, aria", async ({ page }) => {
    const results: Record<string, unknown> = {};
    for (const route of ["/", "/tools", "/tools/split-pdf", "/about", "/features"]) {
      await page.goto(route, { waitUntil: "networkidle" });
      results[route] = await page.evaluate(() => {
        const h = Array.from(document.querySelectorAll("h1,h2,h3,h4,h5,h6")).map((e) => +e.tagName[1]);
        const imgs = Array.from(document.querySelectorAll("img"));
        const noAlt = imgs.filter((i) => !i.hasAttribute("alt")).length;
        const inputs = Array.from(document.querySelectorAll("input:not([type=hidden]),select,textarea"));
        const unlabeled = inputs.filter((i) => {
          const id = i.id;
          return !(i as HTMLInputElement).ariaLabel && !(id && document.querySelector(`label[for="${id}"]`)) && !(i as HTMLInputElement).placeholder;
        }).length;
        const iconBtns = Array.from(document.querySelectorAll("button")).filter((b) => !b.textContent?.trim() && !b.getAttribute("aria-label"));
        return { headings: h, imgCount: imgs.length, imgsMissingAlt: noAlt, inputs: inputs.length, unlabeledInputs: unlabeled, iconBtnsNoName: iconBtns.length };
      });
      console.log(route, JSON.stringify(results[route]));
    }
    // focus visibility: tab to first link, check outline/style
    await page.goto("/", { waitUntil: "networkidle" });
    await page.keyboard.press("Tab");
    const focusInfo = await page.evaluate(() => {
      const el = document.activeElement as HTMLElement;
      const cs = getComputedStyle(el);
      return { tag: el.tagName, text: el.textContent?.slice(0, 30), outline: cs.outlineStyle, boxShadow: cs.boxShadow.slice(0, 60) };
    });
    console.log("first tab stop:", JSON.stringify(focusInfo));
  });

  test("homepage hero + footer at all desktop widths — screenshots", async ({ page }) => {
    for (const vp of VIEWPORTS.filter((v) => v.name.startsWith("desktop"))) {
      await page.setViewportSize({ width: vp.w, height: vp.h });
      await page.goto("/", { waitUntil: "networkidle" });
      await page.screenshot({ path: path.join(SHOTS, `home-full-${vp.name}.png`), fullPage: true });
    }
  });
});
