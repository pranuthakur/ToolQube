import { test, expect, type Page } from "@playwright/test";
import path from "path";
import fs from "fs";
import { gotoTool } from "./readiness";

const FIX = path.resolve(__dirname, "fixtures");
const PDF6 = path.join(FIX, "split6.pdf");
const PDF20 = path.join(FIX, "big20.pdf");
const PDF30 = path.join(FIX, "big30.pdf");
const TEXTY = path.join(FIX, "text-heavy.pdf");
const IMG_PDF = path.join(FIX, "compress-img.pdf");
const JPG = path.join(FIX, "photo.jpg");
const PNG = path.join(FIX, "photo.png");
const WEBP = path.join(FIX, "photo.webp");

/* ---------- helpers ---------- */

async function perfMetrics(page: Page, route: string) {
  await page.addInitScript(() => {
    (window as any).__perf = { lcp: 0, cls: 0 };
    new PerformanceObserver((l) => {
      const e = l.getEntries();
      (window as any).__perf.lcp = e[e.length - 1].startTime;
    }).observe({ type: "largest-contentful-paint", buffered: true });
    new PerformanceObserver((l) => {
      for (const e of l.getEntries() as any[])
        if (!e.hadRecentInput) (window as any).__perf.cls += e.value;
    }).observe({ type: "layout-shift", buffered: true });
  });
  const t0 = Date.now();
  await page.goto(route, { waitUntil: "load" });
  const wall = Date.now() - t0;
  const m = await page.evaluate(() => {
    const nav = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming;
    const res = performance.getEntriesByType("resource") as PerformanceResourceTiming[];
    let js = 0, css = 0;
    for (const r of res) {
      if (r.name.endsWith(".js")) js += r.transferSize;
      if (r.name.endsWith(".css")) css += r.transferSize;
    }
    return {
      dcl: Math.round(nav.domContentLoadedEventEnd),
      load: Math.round(nav.loadEventEnd),
      ttfb: Math.round(nav.responseStart),
      jsBytes: js, cssBytes: css,
      reqs: res.length + 1,
      lcp: Math.round((window as any).__perf?.lcp ?? -1),
      cls: +((window as any).__perf?.cls ?? -1).toFixed(4),
    };
  });
  return { wall, ...m };
}

async function timeToDownload(page: Page, btnName: string | RegExp, timeout = 60000) {
  const t0 = Date.now();
  await page.getByRole("button", { name: btnName }).click();
  const dl = page.getByRole("button", { name: "Download" });
  await expect(dl).toBeVisible({ timeout });
  return Date.now() - t0;
}

async function thumbsReady(page: Page) {
  const t0 = Date.now();
  await expect(page.locator(".page-thumb img, .page-thumb canvas").first()).toBeVisible({ timeout: 30000 });
  // wait for all thumbs
  await page.waitForTimeout(400);
  return Date.now() - t0;
}

/* ---------- 1. route performance ---------- */

test.describe("Perf — route metrics", () => {
  const routes = ["/", "/tools", "/tools/merge-pdf", "/tools/split-pdf", "/tools/compress-pdf", "/tools/image-to-pdf", "/tools/pdf-to-jpg"];
  for (const r of routes) {
    test(`metrics ${r}`, async ({ page }) => {
      const errors: string[] = [];
      page.on("pageerror", (e) => errors.push(e.message));
      page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
      page.on("requestfailed", (q) => errors.push(`REQFAIL ${q.url()}`));
      const m = await perfMetrics(page, r);
      console.log(`PERF ${r}: dcl=${m.dcl}ms load=${m.load}ms ttfb=${m.ttfb}ms lcp=${m.lcp}ms cls=${m.cls} js=${(m.jsBytes / 1024).toFixed(0)}KB css=${(m.cssBytes / 1024).toFixed(0)}KB reqs=${m.reqs} errors=${errors.length}`);
      if (errors.length) console.log("  errors:", errors.slice(0, 4));
    });
  }
});

/* ---------- 2. tool performance ---------- */

test.describe("Perf — tool processing", () => {
  test("split6: upload→thumbs, range split→download", async ({ page }) => {
    const errs: string[] = [];
    page.on("pageerror", (e) => errs.push(e.message));
    await gotoTool(page, "split-pdf");
    const tUp = Date.now();
    await page.locator(".dropzone input[type=file]").first().setInputFiles(PDF6);
    const thumbMs = await thumbsReady(page);
    console.log(`SPLIT6 upload→thumbs: ${thumbMs}ms`);
    // default range mode, From=1 To=1
    const procMs = await timeToDownload(page, "Extract pages");
    console.log(`SPLIT6 process→download-ready: ${procMs}ms`);
    expect(errs).toEqual([]);
  });

  test("big30: thumbs + every-page ZIP timing", async ({ page }) => {
    await gotoTool(page, "split-pdf");
    await page.locator(".dropzone input[type=file]").first().setInputFiles(PDF30);
    const thumbMs = await thumbsReady(page);
    console.log(`BIG30 upload→thumbs(30): ${thumbMs}ms`);
    await page.getByRole("button", { name: "Every page (ZIP)", exact: true }).click();
    const procMs = await timeToDownload(page, "Split all pages");
    console.log(`BIG30 every-page ZIP process→ready: ${procMs}ms`);
  });

  test("merge 3 PDFs + compress + pdf-to-jpg + image-to-pdf timings", async ({ page }) => {
    // merge
    await gotoTool(page, "merge-pdf");
    await page.locator(".dropzone input[type=file]").first().setInputFiles([path.join(FIX, "merge-a.pdf"), path.join(FIX, "merge-b.pdf"), path.join(FIX, "merge-c.pdf")]);
    await page.waitForTimeout(500);
    const mergeMs = await timeToDownload(page, "Merge PDFs", 30000);
    console.log(`MERGE 3-file process→ready: ${mergeMs}ms`);

    // compress image-heavy
    await gotoTool(page, "compress-pdf");
    await page.locator(".dropzone input[type=file]").first().setInputFiles(IMG_PDF);
    await page.waitForTimeout(500);
    const compMs = await timeToDownload(page, "Optimize PDF", 30000);
    console.log(`COMPRESS img-pdf process→ready: ${compMs}ms`);

    // pdf-to-jpg 6 pages
    await gotoTool(page, "pdf-to-jpg");
    await page.locator(".dropzone input[type=file]").first().setInputFiles(PDF6);
    await page.waitForTimeout(500);
    const jpgMs = await timeToDownload(page, "Convert to JPG", 60000);
    console.log(`PDF2JPG 6-page process→ready: ${jpgMs}ms`);

    // image-to-pdf 3 images
    await gotoTool(page, "image-to-pdf");
    await page.locator(".dropzone input[type=file]").first().setInputFiles([JPG, PNG, WEBP]);
    await page.waitForTimeout(800);
    const i2pMs = await timeToDownload(page, "Convert to PDF", 60000);
    console.log(`IMG2PDF 3-img process→ready: ${i2pMs}ms`);
  });

  test("rotate big30 + memory/heap check", async ({ page }) => {
    const cdp = await page.context().newCDPSession(page);
    await gotoTool(page, "rotate-pdf");
    await cdp.send("Performance.enable");
    const heap0 = (await cdp.send("Performance.getMetrics")).metrics.find((m) => m.name === "JSHeapUsedSize")!.value;
    await page.locator(".dropzone input[type=file]").first().setInputFiles(PDF30);
    await page.waitForTimeout(600); // rotate renders thumbs only in pick mode
    const rotMs = await timeToDownload(page, "Rotate PDF", 60000);
    console.log(`ROTATE 30-page process→ready: ${rotMs}ms, heap0=${(heap0 / 1048576).toFixed(1)}MB`);
    const heap1 = (await cdp.send("Performance.getMetrics")).metrics.find((m) => m.name === "JSHeapUsedSize")!.value;
    console.log(`heap after: ${(heap1 / 1048576).toFixed(1)}MB (Δ${((heap1 - heap0) / 1048576).toFixed(1)}MB)`);
  });
});

/* ---------- 3. accessibility deep ---------- */

test.describe("A11y — deep", () => {
  test("tab order walkthrough on split-pdf", async ({ page }) => {
    await gotoTool(page, "split-pdf");
    const stops: string[] = [];
    for (let i = 0; i < 20; i++) {
      await page.keyboard.press("Tab");
      const info = await page.evaluate(() => {
        const el = document.activeElement as HTMLElement;
        return `${el.tagName.toLowerCase()}[${el.getAttribute("role") ?? ""}] "${(el.getAttribute("aria-label") ?? el.textContent ?? "").trim().slice(0, 40)}"${el.tabIndex < 0 ? " tabIndex=-1" : ""}`;
      });
      stops.push(info);
      if (stops.length > 3 && stops[stops.length - 1] === stops[0]) break;
    }
    console.log("TAB ORDER:\n" + stops.join("\n"));
  });

  test("dropzone keyboard activation", async ({ page }) => {
    await gotoTool(page, "merge-pdf");
    // focus the dropzone div (role=button)
    const dz = page.locator(".dropzone[role=button]").first();
    await dz.focus();
    const focused = await page.evaluate(() => (document.activeElement as HTMLElement).className.slice(0, 50));
    console.log("dropzone focused:", focused);
    // press Enter — does file dialog open? (can't detect dialog; check if input gets activated)
    // Instead check: does the inner file input receive focus / is it keyboard reachable?
    const inputInfo = await page.evaluate(() => {
      const inp = document.querySelector(".dropzone input[type=file]") as HTMLInputElement;
      return inp ? { tabIndex: inp.tabIndex, hidden: inp.hidden, cls: inp.className, ariaHidden: inp.getAttribute("aria-hidden") } : null;
    });
    console.log("file input attrs:", JSON.stringify(inputInfo));
    await page.keyboard.press("Enter");
    await page.waitForTimeout(300);
    // react-dropzone opens picker on Enter only if keydown handled — check activeElement stayed
    const after = await page.evaluate(() => document.activeElement?.tagName);
    console.log("after Enter, activeElement:", after);
    await page.screenshot({ path: path.resolve(__dirname, "shots", "a11y-dropzone-focus.png") });
  });

  test("identify unlabeled input on split-pdf", async ({ page }) => {
    await gotoTool(page, "split-pdf");
    const uploadInput = page.locator('input[type="file"]');
    await expect(uploadInput).toHaveAttribute("data-upload-ready", "true");
    await expect(uploadInput).toHaveAttribute("aria-label", "Select a PDF to split");
    const info = await page.evaluate(() => {
      return Array.from(document.querySelectorAll("input,select,textarea")).map((i) => ({
        type: (i as HTMLInputElement).type,
        aria: i.getAttribute("aria-label"),
        id: i.id,
        ph: i.getAttribute("placeholder"),
        hidden: (i as HTMLElement).hidden || getComputedStyle(i).display === "none",
        cls: (i as HTMLElement).className.toString().slice(0, 40),
      }));
    });
    console.log("split-pdf inputs:", JSON.stringify(info, null, 1));
  });

  test("mobile menu focus escape check", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/tools/merge-pdf");
    await page.getByRole("button", { name: /open menu/i }).click();
    // tab through menu items and beyond
    const seq: string[] = [];
    for (let i = 0; i < 10; i++) {
      await page.keyboard.press("Tab");
      seq.push(await page.evaluate(() => {
        const el = document.activeElement as HTMLElement;
        return `${el.tagName} "${(el.textContent ?? el.getAttribute("aria-label") ?? "").trim().slice(0, 30)}"`;
      }));
    }
    console.log("menu tab seq:", JSON.stringify(seq));
    await page.screenshot({ path: path.resolve(__dirname, "shots", "a11y-mobile-menu.png") });
  });

  test("live regions: toast + progress announcements", async ({ page }) => {
    await gotoTool(page, "merge-pdf");
    const regions = await page.evaluate(() =>
      Array.from(document.querySelectorAll("[role=status],[role=alert],[aria-live],[role=progressbar]")).map((e) => ({
        role: e.getAttribute("role"), live: e.getAttribute("aria-live"), cls: (e as HTMLElement).className.toString().slice(0, 40),
      }))
    );
    console.log("live regions on load:", JSON.stringify(regions));
    // trigger error toast: corrupt pdf + valid pdf → merge fails
    await page.locator(".dropzone input[type=file]").first().setInputFiles([path.join(FIX, "corrupt.pdf"), path.join(FIX, "merge-a.pdf")]);
    await page.waitForTimeout(600);
    await page.getByRole("button", { name: "Merge PDFs", exact: true }).click();
    await page.waitForTimeout(2500);
    const afterErr = await page.evaluate(() =>
      Array.from(document.querySelectorAll(".toast,[role=status],[role=alert]")).map((e) => ({ role: e.getAttribute("role"), text: e.textContent?.slice(0, 60) }))
    );
    console.log("after error:", JSON.stringify(afterErr));
  });
});

/* ---------- 4. contrast ---------- */

test.describe("Contrast", () => {
  const lum = `(c)=>{const m=c.match(/[\\d.]+/g).map(Number);const[r,g,b]=m.slice(0,3).map(v=>{v/=255;return v<=0.03928?v/12.92:Math.pow((v+0.055)/1.055,2.4)});return 0.2126*r+0.7152*g+0.0722*b}`;
  async function measure(page: Page, sel: string, prop: "color" | "backgroundColor" = "color") {
    return page.evaluate(([s, p]) => {
      const el = document.querySelector(s) as HTMLElement;
      return el ? getComputedStyle(el)[p as "color"] : null;
    }, [sel, prop] as const);
  }
  function ratio(fg: string, bg: string) {
    const parse = (c: string) => {
      const m = c.match(/[\d.]+/g)!.map(Number);
      return m.slice(0, 3).map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); });
    };
    const L = (c: string) => { const [r, g, b] = parse(c); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
    const l1 = L(fg), l2 = L(bg);
    return +((Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05)).toFixed(2);
  }

  for (const theme of ["light", "dark"]) {
    test(`contrast ${theme}`, async ({ page }) => {
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.goto("/tools/merge-pdf", { waitUntil: "networkidle" });
      if (theme === "dark") {
        await page.evaluate(() => { document.documentElement.classList.add("dark"); localStorage.setItem("theme", "dark"); });
        await page.reload({ waitUntil: "networkidle" });
      }
      const bg = (await measure(page, "body", "backgroundColor"))!;
      const pairs: [string, string][] = [
        ["body text", "body"],
        ["muted text", ".text-\\[var\\(--muted\\)\\]"],
        ["primary btn", ".btn-primary"],
        ["disabled btn", ".btn-primary:disabled, .btn:disabled"],
        ["input placeholder", ".input"],
        ["dropzone text", ".dropzone"],
      ];
      for (const [name, sel] of pairs) {
        const fg = await measure(page, sel);
        if (!fg) { console.log(`${theme} ${name}: selector not found (${sel})`); continue; }
        console.log(`${theme} ${name}: fg=${fg} bg=${bg} ratio=${ratio(fg, bg)}${name.includes("disabled") ? " (vs own bg)" : ""}`);
      }
      // placeholder specifically
      const ph = await page.evaluate(() => {
        const i = document.querySelector(".input") as HTMLInputElement;
        if (!i) return null;
        const cs = getComputedStyle(i, "::placeholder");
        return cs.color;
      });
      if (ph) console.log(`${theme} placeholder: ${ph} ratio=${ratio(ph, bg)}`);
    });
  }
});

/* ---------- 5. robustness ---------- */

test.describe("Robustness", () => {
  test("rapid navigation between tools ×12", async ({ page }) => {
    const errs: string[] = [];
    page.on("pageerror", (e) => errs.push(e.message));
    const slugs = ["merge-pdf", "split-pdf", "rotate-pdf", "compress-pdf", "pdf-to-jpg", "image-to-pdf"];
    for (let i = 0; i < 12; i++) {
      await page.goto(`/tools/${slugs[i % slugs.length]}`, { waitUntil: "domcontentloaded" });
    }
    console.log("rapid nav errors:", errs.length ? errs.slice(0, 5) : "none");
  });

  test("repeated processing on same page (merge ×3)", async ({ page }) => {
    const errs: string[] = [];
    page.on("pageerror", (e) => errs.push(e.message));
    await gotoTool(page, "merge-pdf");
    const input = page.locator(".dropzone input[type=file]").first();
    for (let i = 0; i < 3; i++) {
      await input.setInputFiles([path.join(FIX, "merge-a.pdf"), path.join(FIX, "merge-b.pdf")]);
      await page.waitForTimeout(400);
      const btn = page.getByRole("button", { name: "Merge PDFs", exact: true });
      if (await btn.isEnabled()) {
        const t = Date.now();
        await btn.click();
        await expect(page.getByRole("button", { name: "Download" })).toBeVisible({ timeout: 20000 });
        console.log(`merge run ${i + 1}: ${Date.now() - t}ms`);
        await page.getByRole("button", { name: /new|reset|start over|merge again/i }).first().click().catch(async () => {
          await page.reload({ waitUntil: "networkidle" });
          await gotoTool(page, "merge-pdf");
        });
      }
    }
    console.log("repeat-process errors:", errs.length ? errs : "none");
  });

  test("rapid theme switching ×10 + back/forward", async ({ page }) => {
    const errs: string[] = [];
    page.on("pageerror", (e) => errs.push(e.message));
    await page.goto("/", { waitUntil: "networkidle" });
    const toggle = page.getByRole("button", { name: /switch to (dark|light) mode/i });
    for (let i = 0; i < 10; i++) { await toggle.click(); await page.waitForTimeout(60); }
    const cls = await page.evaluate(() => document.documentElement.className);
    console.log("after 10 toggles cls:", cls.includes("dark") ? "dark" : "light", "errors:", errs.length ? errs : "none");
    // back/forward
    await page.goto("/tools", { waitUntil: "networkidle" });
    await page.goBack(); await page.waitForTimeout(400);
    await page.goForward(); await page.waitForTimeout(400);
    console.log("back/forward url:", page.url());
  });

  test("memory growth: process 3 PDFs sequentially, watch heap", async ({ page }) => {
    const cdp = await page.context().newCDPSession(page);
    await cdp.send("Performance.enable");
    await gotoTool(page, "merge-pdf");
    const heap = async () => (await cdp.send("Performance.getMetrics")).metrics.find((m) => m.name === "JSHeapUsedSize")!.value;
    const h0 = await heap();
    const input = page.locator(".dropzone input[type=file]").first();
    for (let i = 0; i < 3; i++) {
      await input.setInputFiles([PDF6, PDF20, TEXTY]);
      await page.waitForTimeout(500);
      const btn = page.getByRole("button", { name: "Merge PDFs", exact: true });
      if (await btn.isEnabled()) { await btn.click(); await expect(page.getByRole("button", { name: "Download" })).toBeVisible({ timeout: 30000 }); }
      await page.reload({ waitUntil: "networkidle" });
      await gotoTool(page, "merge-pdf");
    }
    const h1 = await heap();
    console.log(`heap: start=${(h0 / 1048576).toFixed(1)}MB end=${(h1 / 1048576).toFixed(1)}MB`);
  });
});
