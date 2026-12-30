// Phase-3 interaction probe: per-tool ready time, initial JS transfer,
// and cold vs warm first-operation latency (lazy dependency chunks).
import { chromium } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";

const BASE = process.env.BASE_URL || "http://localhost:3100";
const OUT = path.resolve("audit-logs/performance-phase-3/interactions.json");
const FIX = (n) => path.resolve("qa/fixtures", n);

const browser = await chromium.launch();
const results = [];

async function jsBytes(page) {
  return page.evaluate(() => {
    let jsBytes = 0, jsCount = 0;
    for (const r of performance.getEntriesByType("resource")) {
      if (r.initiatorType === "script" || /\.js($|\?)/.test(r.name)) { jsBytes += r.transferSize || 0; jsCount++; }
    }
    return { jsBytes, jsCount };
  });
}

async function measure(browser, slug, op) {
  const page = await browser.newPage();
  const t0 = Date.now();
  await page.goto(`${BASE}/tools/${slug}`, { waitUntil: "domcontentloaded" });
  let readyMs = null;
  try {
    await page.waitForSelector('[data-tool-ready="true"]', { timeout: 30000 });
    readyMs = Date.now() - t0;
  } catch { readyMs = -1; }
  const before = await jsBytes(page);
  const rec = { slug, readyMs, initialJsKB: Math.round(before.jsBytes / 1024), initialJsFiles: before.jsCount };
  if (op) {
    // cold op
    const c0 = Date.now();
    try {
      await op(page, "cold");
      rec.coldOpMs = Date.now() - c0;
      const mid = await jsBytes(page);
      rec.opJsDeltaKB = Math.round((mid.jsBytes - before.jsBytes) / 1024);
    } catch (e) { rec.coldOpError = String(e).slice(0, 160); }
    // warm op: reload (chunks now in cache), repeat
    const t1 = Date.now();
    await page.goto(`${BASE}/tools/${slug}`, { waitUntil: "domcontentloaded" });
    try { await page.waitForSelector('[data-tool-ready="true"]', { timeout: 30000 }); } catch {}
    const w0 = Date.now();
    try {
      await op(page, "warm");
      rec.warmOpMs = Date.now() - w0;
      rec.warmReadyMs = Date.now() - t1;
    } catch (e) { rec.warmOpError = String(e).slice(0, 160); }
  }
  results.push(rec);
  console.log(slug.padEnd(30), "ready", String(readyMs).padStart(6), "| JS", rec.initialJsKB + "KB | cold", rec.coldOpMs ?? "-", "ms | warm", rec.warmOpMs ?? "-", "ms | +JS", rec.opJsDeltaKB ?? "-" + "KB");
  await page.close();
}



// 1. merge-pdf — pdf-lib + pdfjs + jszip
await measure(browser, "merge-pdf", async (p) => {
  await p.locator('input[type="file"]').first().setInputFiles([
    { name: "doc2.pdf", mimeType: "application/pdf", buffer: fs.readFileSync(FIX("doc2.pdf")) },
    { name: "doc3.pdf", mimeType: "application/pdf", buffer: fs.readFileSync(FIX("doc3.pdf")) },
  ]);
  await p.waitForTimeout(800);
  await p.getByRole("button", { name: /merge pdfs/i }).click();
  await p.waitForSelector('[data-testid="result-download"]', { timeout: 60000 });
});

// 2. pdf-to-jpg — pdfjs render (+zip for multi-page)
await measure(browser, "pdf-to-jpg", async (p) => {
  await p.locator('input[type="file"]').first().setInputFiles({ name: "doc2.pdf", mimeType: "application/pdf", buffer: fs.readFileSync(FIX("doc2.pdf")) });
  await p.waitForTimeout(600);
  await p.getByRole("button", { name: /convert to jpg/i }).click();
  await p.waitForSelector('[data-testid="result-download"], button:has-text("Download")', { timeout: 60000 });
});

// 3. image-resizer
await measure(browser, "image-resizer", async (p) => {
  await p.locator('input[type="file"]').first().setInputFiles({ name: "photo.jpg", mimeType: "image/jpeg", buffer: fs.readFileSync(FIX("photo.jpg")) });
  await p.waitForTimeout(600);
  await p.getByRole("button", { name: /resize image/i }).click();
  await p.waitForSelector('[data-testid="result-download"], button:has-text("Download")', { timeout: 60000 });
});

// 4. docx-to-text
await measure(browser, "docx-to-text", async (p) => {
  await p.locator('input[type="file"]').first().setInputFiles({ name: "sample.docx", mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", buffer: fs.readFileSync(FIX("sample.docx")) });
  await p.waitForTimeout(600);
  await p.getByRole("button", { name: /extract text/i }).click();
  await p.waitForSelector('[data-testid="result-download"], button:has-text("Download")', { timeout: 60000 });
});

// 5. csv-to-json — papaparse on input
await measure(browser, "csv-to-json", async (p) => {
  await p.getByLabel("CSV input").fill('name,age\nAlice,30\nBob,25');
  await p.getByText(/2 rows × 2 columns/).waitFor({ timeout: 30000 });
});

// 6. json-to-csv — papaparse on input
await measure(browser, "json-to-csv", async (p) => {
  await p.getByLabel("JSON input").fill('[{"a":1,"b":"x"},{"a":2,"b":"y"}]');
  await p.getByText(/2 rows × 2 columns/).waitFor({ timeout: 30000 });
});

// 7-11. light tools — ready + JS only
for (const slug of ["word-counter", "json-formatter", "audio-trimmer", "video-metadata-inspector", "percentage-calculator", "qr-code-generator", "color-palette-generator"]) {
  await measure(browser, slug, null);
}

fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, JSON.stringify(results, null, 2));
console.log("Wrote", OUT);
await browser.close();
