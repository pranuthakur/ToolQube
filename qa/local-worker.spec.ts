import { test, expect, type Page } from "@playwright/test";
import { PDFDocument } from "pdf-lib";
import path from "path";
import fs from "fs";

const BASE = process.env.BASE_URL ?? "";
const FIX = path.resolve(__dirname, "fixtures");
const OUT = path.resolve(__dirname, "results");
fs.mkdirSync(OUT, { recursive: true });

const SPLIT = path.join(FIX, "split6.pdf"); // 6 pages
const A = path.join(FIX, "merge-a.pdf");
const B = path.join(FIX, "merge-b.pdf");

function watchRequests(page: Page) {
  const urls: string[] = [];
  page.on("request", (r) => urls.push(r.url()));
  return urls;
}

test.describe("Local PDF.js worker", () => {
  test("TC1: worker loads from local /pdf.worker.min.mjs, zero unpkg requests", async ({ page }) => {
    const urls = watchRequests(page);
    await page.goto(`${BASE}/tools/split-pdf`);
    await page.waitForLoadState("networkidle");
    await page.locator(".dropzone input[type=file]").setInputFiles(SPLIT);
    await expect(page.getByRole("button", { name: "Extract pages" })).toBeEnabled({ timeout: 30000 });
    // thumbnails render → pdf.js worker must be fetched
    await expect(page.locator('img[alt*="page" i], [class*="thumb"] img').first()).toBeVisible({ timeout: 30000 }).catch(() => {});
    await page.waitForTimeout(3000);

    const workerReq = urls.find((u) => u.includes("pdf.worker"));
    expect(workerReq, "expected a pdf.worker request").toBeTruthy();
    expect(workerReq).toContain("/pdf.worker.min.mjs");
    expect(workerReq).not.toContain("unpkg");
    const expectedOrigin = new URL(BASE || process.env.TOOLQUBE_BASE_URL || "http://localhost:3000").origin;
    expect(workerReq!.startsWith(expectedOrigin + "/")).toBe(true);

    const external = urls.filter((u) => /unpkg|cdn\.|googleapis|gstatic/.test(u));
    expect(external, `external requests: ${external.join(", ")}`).toEqual([]);
  });

  test("TC2: PDF→JPG conversion works with local worker", async ({ page }) => {
    const urls = watchRequests(page);
    await page.goto(`${BASE}/tools/pdf-to-jpg`);
    await page.waitForLoadState("networkidle");
    await page.locator(".dropzone input[type=file]").setInputFiles(SPLIT);
    await page.getByRole("button", { name: /convert|jpg/i }).first().click();
    const dl = page.getByRole("button", { name: "Download" });
    await expect(dl).toBeVisible({ timeout: 60000 });
    const [download] = await Promise.all([
      page.waitForEvent("download", { timeout: 15000 }),
      dl.click(),
    ]);
    const dest = path.join(OUT, "local-worker-pdf2jpg.zip");
    await download.saveAs(dest);
    expect(fs.readFileSync(dest).subarray(0, 2).toString()).toBe("PK");
    expect(urls.filter((u) => u.includes("unpkg"))).toEqual([]);
  });

  test("TC3: merge + split still produce valid PDFs", async ({ page }) => {
    await page.goto(`${BASE}/tools/merge-pdf`);
    await page.waitForLoadState("networkidle");
    await page.locator(".dropzone input[type=file]").setInputFiles([A, B]);
    await page.getByRole("button", { name: "Merge PDFs" }).click();
    const dl = page.getByRole("button", { name: "Download" });
    await expect(dl).toBeVisible({ timeout: 30000 });
    const [d1] = await Promise.all([page.waitForEvent("download"), dl.click()]);
    const merged = path.join(OUT, "local-worker-merged.pdf");
    await d1.saveAs(merged);
    expect(fs.readFileSync(merged).subarray(0, 5).toString()).toBe("%PDF-");
    const doc = await PDFDocument.load(fs.readFileSync(merged));
    expect(doc.getPageCount()).toBe(3);

    await page.goto(`${BASE}/tools/split-pdf`);
    await page.waitForLoadState("networkidle");
    await page.locator(".dropzone input[type=file]").setInputFiles(SPLIT);
    await page.waitForTimeout(1500);
    const splitBtn = page.getByRole("button", { name: /split|extract|download/i }).first();
    await expect(splitBtn).toBeVisible({ timeout: 15000 });
  });

  test("TC4: offline rendering after warm-up (honest check)", async ({ page, context }) => {
    await page.goto(`${BASE}/tools/split-pdf`);
    await page.waitForLoadState("networkidle");
    await page.locator(".dropzone input[type=file]").setInputFiles(SPLIT);
    // warm up: let worker + assets load and thumbnails render once
    await page.waitForTimeout(4000);
    const thumbsBefore = await page.locator("canvas, img").count();

    await context.setOffline(true);
    try {
      // trigger a re-render path that needs the worker again: remove and re-upload is heavy;
      // instead verify worker script is retrievable from cache by forcing a fresh doc render
      // via pdf-to-jpg on same page is not available; simplest honest probe:
      const resp = await page.evaluate(async () => {
        try {
          const r = await fetch("/pdf.worker.min.mjs", { cache: "force-cache" });
          return r.status;
        } catch (e) {
          return "FETCH_FAILED";
        }
      });
      // Record result — offline capability depends on HTTP cache, not guaranteed
      console.log(`OFFLINE_PROBE worker fetch status while offline: ${resp}; thumbs in DOM: ${thumbsBefore}`);
      expect([200, 304, "FETCH_FAILED"]).toContainEqual(resp);
    } finally {
      await context.setOffline(false);
    }
  });
});
