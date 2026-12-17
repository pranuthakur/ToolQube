import { test, expect, type Page } from "@playwright/test";
import path from "path";
import { waitForAppReady, gotoTool } from "./readiness";

const FIX = path.resolve(__dirname, "fixtures");
const PDF6 = path.join(FIX, "split6.pdf");

const SLUGS = [
  "merge-pdf", "split-pdf", "organize-pdf", "extract-pages", "rotate-pdf",
  "compress-pdf", "pdf-to-jpg", "jpg-to-pdf", "image-to-pdf",
  "watermark-pdf", "page-numbers", "add-images", "protect-pdf", "unlock-pdf",
];

/* ---------- FIX 1: mobile header ---------- */

test.describe("Fix1 — mobile header overflow", () => {
  for (const [w, h] of [[360, 800], [375, 812], [390, 844], [414, 896], [430, 932]] as const) {
    test(`no overflow + burger visible @${w}x${h}`, async ({ page }) => {
      await page.setViewportSize({ width: w, height: h });
      for (const route of ["/", "/tools", "/tools/merge-pdf", "/tools/watermark-pdf"]) {
        await page.goto(route, { waitUntil: "networkidle" });
        const m = await page.evaluate(() => {
          const de = document.documentElement;
          const burger = document.querySelector('button[aria-label="Open menu"], button[aria-label="Close menu"]') as HTMLElement;
          const br = burger?.getBoundingClientRect();
          const cta = [...document.querySelectorAll("header a")].find((a) => a.textContent?.includes("Get started")) as HTMLElement;
          const cr = cta?.getBoundingClientRect();
          const cs = cta ? getComputedStyle(cta) : null;
          return {
            scrollW: de.scrollWidth, clientW: de.clientWidth,
            burgerRight: br?.right ?? -1, burgerVisible: br ? br.right <= innerWidth && br.left >= 0 && br.width > 0 : false,
            ctaDisplay: cs?.display, ctaRight: cr?.right ?? -1,
          };
        });
        expect(m.scrollW, `${route} @${w}: horizontal overflow`).toBeLessThanOrEqual(m.clientW + 1);
        expect(m.burgerVisible, `${route} @${w}: burger off-screen`).toBe(true);
        // CTA should be hidden below sm(640) — display none expected at these widths
        expect(m.ctaDisplay, `${route} @${w}: Get started should be hidden`).toBe("none");
      }
      // menu open/close/navigate at this width
      await page.goto("/", { waitUntil: "networkidle" });
      await page.getByRole("button", { name: /open menu/i }).click();
      await expect(page.locator('nav[aria-label="Mobile"]')).toBeVisible();
      await page.locator('nav[aria-label="Mobile"]').getByRole("link", { name: "Features" }).click();
      await expect(page).toHaveURL(/\/features/);
      await expect(page.locator('nav[aria-label="Mobile"]')).toHaveCount(0);
    });
  }

  test("desktop CTA still visible @1440 + @768", async ({ page }) => {
    for (const w of [1440, 768]) {
      await page.setViewportSize({ width: w, height: 900 });
      await page.goto("/", { waitUntil: "networkidle" });
      const cta = page.locator("header a", { hasText: "Get started" }).first();
      await expect(cta).toBeVisible();
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(overflow).toBeLessThanOrEqual(1);
    }
  });
});

/* ---------- FIX 2: dropzone keyboard ---------- */

test.describe("Fix2 — dropzone keyboard activation", () => {
  test("Enter + Space + click open picker on all 14 tool routes", async ({ page }) => {
    // count native file-input activations
    await page.addInitScript(() => {
      (window as any).__pickCount = 0;
      const orig = HTMLInputElement.prototype.click;
      HTMLInputElement.prototype.click = function (this: HTMLInputElement) {
        if (this.type === "file") (window as any).__pickCount++;
        return orig.call(this);
      };
    });
    const failures: string[] = [];
    for (const slug of SLUGS) {
      await page.goto(`/tools/${slug}`, { waitUntil: "domcontentloaded" });
      await waitForAppReady(page);
      await expect(page.locator("h1")).toBeVisible();
      const toolRoot = page.locator(`[data-tool-root="${slug}"]`);
      if (await toolRoot.count()) await expect(toolRoot).toHaveAttribute("data-tool-ready", "true");
      const zones = page.locator(".dropzone[role=button]");
      const n = await zones.count();
      if (n === 0) {
        // protect-pdf / unlock-pdf are "Coming soon" placeholders — no upload UI by design
        const soon = await page.getByText("Coming soon").count();
        if (soon > 0) { console.log(`${slug}: coming-soon page, skipped`); continue; }
        failures.push(`${slug}: no dropzone`); continue;
      }
      for (let i = 0; i < n; i++) {
        const zone = zones.nth(i);
        const before = await page.evaluate(() => (window as any).__pickCount);
        await zone.focus();
        await page.keyboard.press("Enter");
        const afterEnter = await page.evaluate(() => (window as any).__pickCount);
        await page.keyboard.press(" ");
        const afterSpace = await page.evaluate(() => (window as any).__pickCount);
        await zone.click(); // real mouse click
        const afterClick = await page.evaluate(() => (window as any).__pickCount);
        const okE = afterEnter === before + 1, okS = afterSpace === afterEnter + 1, okC = afterClick === afterSpace + 1;
        console.log(`${slug} zone${i}: enter=${okE} space=${okS} click=${okC}`);
        if (!(okE && okS && okC)) failures.push(`${slug} zone${i}: E${okE} S${okS} C${okC}`);
      }
    }
    expect(failures).toEqual([]);
  });

  test("Space does not scroll page when dropzone focused", async ({ page }) => {
    await page.goto("/tools/merge-pdf", { waitUntil: "networkidle" });
    await page.locator(".dropzone[role=button]").first().focus();
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.keyboard.press(" ");
    await page.waitForTimeout(200);
    const y = await page.evaluate(() => window.scrollY);
    expect(y).toBe(0);
  });

  test("real drag-drop still works (merge-pdf)", async ({ page }) => {
    await page.goto("/tools/merge-pdf", { waitUntil: "networkidle" });
    const zone = page.locator(".dropzone[role=button]").first();
    // build a real File + DataTransfer in the page and dispatch drop
    const dropped = await page.evaluate(async ([pdfB64]) => {
      const bin = atob(pdfB64);
      const arr = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
      const file = new File([arr], "dropped.pdf", { type: "application/pdf" });
      const dt = new DataTransfer();
      dt.items.add(file);
      const el = document.querySelector(".dropzone[role=button]") as HTMLElement;
      for (const type of ["dragenter", "dragover", "drop"]) {
        el.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer: dt }));
      }
      return true;
    }, [require("fs").readFileSync(PDF6).toString("base64")]);
    expect(dropped).toBe(true);
    await expect(page.getByText("dropped.pdf")).toBeVisible({ timeout: 5000 });
  });
});

/* ---------- FIX 3: contrast ---------- */

test.describe("Fix3 — primary button contrast", () => {
  const L = (hex: string) => {
    const n = parseInt(hex.slice(1), 16);
    const f = (v: number) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
    return 0.2126 * f(n >> 16 & 255) + 0.7152 * f(n >> 8 & 255) + 0.0722 * f(n & 255);
  };
  const ratio = (a: string, b: string) => {
    const l1 = L(a), l2 = L(b);
    return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
  };
  const rgbToHex = (c: string) => {
    const m = c.match(/[\d.]+/g)!.map(Number);
    return "#" + m.slice(0, 3).map((v) => Math.round(v).toString(16).padStart(2, "0")).join("");
  };

  for (const theme of ["light", "dark"]) {
    test(`btn-primary ≥4.5:1 in ${theme}`, async ({ page }) => {
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.goto("/", { waitUntil: "networkidle" });
      if (theme === "dark") {
        await page.getByRole("button", { name: /switch to dark mode/i }).click();
        await page.waitForTimeout(400);
      }
      const m = await page.evaluate(() => {
        const btn = document.querySelector(".btn-primary") as HTMLElement;
        const cs = getComputedStyle(btn);
        return { fg: cs.color, bg: cs.backgroundColor };
      });
      const r = ratio(rgbToHex(m.fg), rgbToHex(m.bg));
      console.log(`${theme} btn-primary: ${m.fg} on ${m.bg} = ${r.toFixed(2)}:1`);
      expect(r).toBeGreaterThanOrEqual(4.5);
      await page.screenshot({ path: path.resolve(__dirname, "shots", `fix3-btn-${theme}.png`) });
    });
  }
});

/* ---------- regression spot checks ---------- */

test("regression: merge + split still produce valid downloads", async ({ page }) => {
  const errs: string[] = [];
  page.on("pageerror", (e) => errs.push(e.message));
  // merge
  await gotoTool(page, "merge-pdf");
  await page.locator(".dropzone input[type=file]").first().setInputFiles([path.join(FIX, "merge-a.pdf"), path.join(FIX, "merge-b.pdf")]);
  await page.waitForTimeout(600);
  await page.getByRole("button", { name: "Merge PDFs", exact: true }).click();
  await expect(page.getByRole("button", { name: "Download" })).toBeVisible({ timeout: 20000 });
  // split
  await gotoTool(page, "split-pdf");
  await page.locator(".dropzone input[type=file]").first().setInputFiles(PDF6);
  await expect(page.locator(".page-thumb").first()).toBeVisible({ timeout: 15000 });
  await page.getByRole("button", { name: "Extract pages", exact: true }).click();
  await expect(page.getByRole("button", { name: "Download" })).toBeVisible({ timeout: 20000 });
  expect(errs).toEqual([]);
});
