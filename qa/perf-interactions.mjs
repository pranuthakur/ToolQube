// Interaction-side performance probe (separate from Lighthouse page-load audits).
// For each representative tool page: measures navigation -> data-tool-ready,
// total JS transferred, DOM size, and JS heap. Then runs one real merge operation.
import { chromium } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";

const BASE = process.env.BASE_URL || "http://localhost:3100";
const OUT = path.resolve("audit-logs/lighthouse-baseline/interactions.json");

const TOOLS = [
  ["pdf", "merge-pdf"],
  ["image", "image-resizer"],
  ["document", "docx-to-text"],
  ["converter", "pdf-to-jpg"],
  ["text", "word-counter"],
  ["developer", "json-formatter"],
  ["audio", "audio-trimmer"],
  ["video", "video-metadata-inspector"],
  ["calculator", "percentage-calculator"],
  ["utility", "qr-code-generator"],
  ["color", "color-palette-generator"],
];

const browser = await chromium.launch();
const results = [];

for (const [section, slug] of TOOLS) {
  const page = await browser.newPage();
  const t0 = Date.now();
  await page.goto(`${BASE}/tools/${slug}`, { waitUntil: "domcontentloaded" });
  // wait for the tool UI to finish its dynamic import + readiness gate
  let readyMs = null;
  try {
    await page.waitForSelector('[data-tool-ready="true"]', { timeout: 30000 });
    readyMs = Date.now() - t0;
  } catch {
    readyMs = -1;
  }
  const m = await page.evaluate(() => {
    const nav = performance.getEntriesByType("navigation")[0] || {};
    const res = performance.getEntriesByType("resource");
    let jsBytes = 0, jsCount = 0, totalBytes = 0;
    for (const r of res) {
      totalBytes += r.transferSize || 0;
      if (r.initiatorType === "script" || /\.js($|\?)/.test(r.name)) {
        jsBytes += r.transferSize || 0;
        jsCount++;
      }
    }
    return {
      dcl: nav.domContentLoadedEventEnd ?? null,
      load: nav.loadEventEnd ?? null,
      jsBytes, jsCount, totalBytes,
      domNodes: document.getElementsByTagName("*").length,
      heapMB: performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1048576) : null,
    };
  });
  results.push({ section, slug, readyMs, ...m });
  console.log(slug.padEnd(30), "ready", String(readyMs).padStart(6), "ms | JS", Math.round(m.jsBytes / 1024) + "KB/" + m.jsCount + " files | DOM", m.domNodes, "| heap", m.heapMB + "MB");
  await page.close();
}

// Real operation: merge two PDFs end-to-end.
{
  const page = await browser.newPage();
  const t0 = Date.now();
  await page.goto(`${BASE}/tools/merge-pdf`, { waitUntil: "domcontentloaded" });
  await page.waitForSelector('[data-tool-ready="true"]', { timeout: 30000 });
  const files = ["doc2.pdf", "doc3.pdf"].map((n) => ({
    name: n,
    mimeType: "application/pdf",
    buffer: fs.readFileSync(path.resolve("qa/fixtures", n)),
  }));
  await page.locator('input[type="file"]').first().setInputFiles(files);
  await page.waitForTimeout(800); // let thumbs/processing settle
  const op0 = Date.now();
  await page.getByRole("button", { name: /merge pdfs/i }).click();
  try {
    await page.waitForSelector('[data-testid="result-download"]', { timeout: 60000 });
    const opMs = Date.now() - op0;
    const heap = await page.evaluate(() => (performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1048576) : null));
    results.push({ section: "op", slug: "merge-pdf-e2e", readyMs: null, opMs, heapAfterMB: heap });
    console.log("merge-pdf E2E op:", opMs, "ms | heap", heap + "MB");
  } catch (e) {
    results.push({ section: "op", slug: "merge-pdf-e2e", error: String(e).slice(0, 200) });
    console.log("merge-pdf E2E FAILED:", String(e).slice(0, 120));
  }
  await page.close();
}

fs.writeFileSync(OUT, JSON.stringify(results, null, 2));
console.log("Wrote", OUT);
await browser.close();
