// Phase-2 verification: hydration, no-JS visibility, console errors, tool op.
import { chromium } from "@playwright/test";

const BASE = process.env.BASE_URL || "http://localhost:3100";
const browser = await chromium.launch();
const out = { checks: [] };
const ok = (name, pass, extra = "") => { out.checks.push({ name, pass, extra }); console.log((pass ? "PASS" : "FAIL"), name, extra); };

// 1) JS-disabled visibility: h1 + hero text must be visible
{
  const ctx = await browser.newContext({ javaScriptEnabled: false });
  const page = await ctx.newPage();
  await page.goto(`${BASE}/`, { waitUntil: "load" });
  const h1 = page.locator("h1").first();
  const box = await h1.boundingBox();
  const op = await h1.evaluate((el) => getComputedStyle(el).opacity);
  ok("no-JS homepage h1 visible", !!box && box.width > 100 && parseFloat(op) === 1, `opacity=${op}`);
  await page.goto(`${BASE}/features`, { waitUntil: "load" });
  const fh1 = page.locator("h1").first();
  const fop = await fh1.evaluate((el) => getComputedStyle(el).opacity);
  ok("no-JS features h1 visible", parseFloat(fop) === 1, `opacity=${fop}`);
  const cards = await page.locator(".card").count();
  ok("no-JS features cards rendered", cards > 400, `cards=${cards}`);
  await ctx.close();
}

// 2) Hydration + console errors + tool readiness + merge op
{
  const page = await browser.newPage();
  const errors = [];
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.goto(`${BASE}/tools/merge-pdf`, { waitUntil: "domcontentloaded" });
  // content visible BEFORE hydration completes: h1 in initial HTML
  const h1vis = await page.locator("h1").first().isVisible();
  ok("tool page h1 visible pre-ready", h1vis);
  await page.waitForSelector('[data-app-ready="true"]', { timeout: 20000 });
  await page.waitForSelector('[data-tool-ready="true"]', { timeout: 30000 });
  ok("app hydrated (data-app-ready)", true);
  ok("tool ready (data-tool-ready)", true);
  const fs = await import("node:fs");
  const path = await import("node:path");
  const files = ["doc2.pdf", "doc3.pdf"].map((n) => ({ name: n, mimeType: "application/pdf", buffer: fs.readFileSync(path.resolve("qa/fixtures", n)) }));
  await page.locator('input[type="file"]').first().setInputFiles(files);
  await page.waitForTimeout(800);
  await page.getByRole("button", { name: /merge pdfs/i }).click();
  await page.waitForSelector('[data-testid="result-download"]', { timeout: 60000 });
  ok("merge-pdf E2E produces result", true);
  const realErrors = errors.filter((e) => !/favicon|Download the React DevTools/i.test(e));
  ok("no console/page errors", realErrors.length === 0, realErrors.slice(0, 3).join(" | "));
  await page.close();
}

// 3) Directory interactions still work (search + filter)
{
  const page = await browser.newPage();
  await page.goto(`${BASE}/tools`, { waitUntil: "domcontentloaded" });
  await page.waitForSelector('[data-app-ready="true"]', { timeout: 20000 });
  await page.getByRole("textbox", { name: "Search tools" }).fill("merge pdf");
  await page.waitForTimeout(300);
  const hits = await page.locator("text=Merge PDF").count();
  ok("directory search filters", hits > 0, `hits=${hits}`);
  await page.close();
}

// 4) Keyboard + theme toggle sanity on homepage
{
  const page = await browser.newPage();
  await page.goto(`${BASE}/`, { waitUntil: "domcontentloaded" });
  await page.waitForSelector('[data-app-ready="true"]', { timeout: 20000 });
  await page.keyboard.press("Tab");
  const focused = await page.evaluate(() => document.activeElement?.tagName);
  ok("keyboard focus lands on interactive element", ["A", "BUTTON", "INPUT"].includes(focused), focused);
  await page.getByRole("button", { name: /dark mode|light mode/i }).first().click().catch(() => {});
  await page.close();
}

console.log("DONE");
await browser.close();
