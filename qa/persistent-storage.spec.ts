import { test, expect } from "@playwright/test";
import { PDFDocument } from "pdf-lib";
import path from "path";
import fs from "fs";
import { waitForToolReady } from "./readiness";

const BASE = process.env.BASE_URL ?? "";
const APP_ORIGIN = new URL(BASE || process.env.TOOLQUBE_BASE_URL || "http://localhost:3000").origin;
const FIX = path.resolve(__dirname, "fixtures");
const OUT = path.resolve(__dirname, "results");
fs.mkdirSync(OUT, { recursive: true });

const A = path.join(FIX, "merge-a.pdf");
const B = path.join(FIX, "merge-b.pdf");

async function idbCount(page: import("@playwright/test").Page) {
  return page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((res, rej) => {
      const r = indexedDB.open("pdfnova-local", 1);
      r.onupgradeneeded = () => {
        if (!r.result.objectStoreNames.contains("files")) {
          r.result.createObjectStore("files", { keyPath: "id", autoIncrement: true });
        }
      };
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
    });
    return await new Promise<number>((res, rej) => {
      const t = db.transaction("files", "readonly");
      const c = t.objectStore("files").count();
      c.onsuccess = () => res(c.result);
      c.onerror = () => rej(c.error);
    });
  });
}

test.describe("Persistent local storage (IndexedDB)", () => {
  test("TC1: upload auto-saves PDF; persists across reload; listed on /tools", async ({ page }) => {
    const external: string[] = [];
    page.on("request", (r) => {
      const u = r.url();
      if (/^https?:\/\//.test(u) && new URL(u).origin !== APP_ORIGIN) external.push(u);
    });

    await page.goto(`${BASE}/tools/merge-pdf`);
    await page.locator(".dropzone input[type=file]").setInputFiles(A);
    await expect(page.getByText("merge-a.pdf")).toBeVisible({ timeout: 15000 });
    await page.waitForTimeout(800); // allow auto-save to finish

    expect(await idbCount(page)).toBe(1);

    // "Close and reopen" = fresh navigation; IndexedDB survives.
    await page.goto(`${BASE}/tools`);
    await expect(page.getByText("Saved files")).toBeVisible();
    await expect(page.getByText("merge-a.pdf")).toBeVisible({ timeout: 10000 });
    await expect(page.getByText(/saved .+/)).toBeVisible();

    // Reload again to double-confirm persistence
    await page.reload();
    await expect(page.getByText("merge-a.pdf")).toBeVisible({ timeout: 10000 });

    expect(external, `external requests: ${external.join(", ")}`).toEqual([]);
  });

  test("TC2: Open stages file; next tool auto-loads it; can process + download", async ({ page }) => {
    // seed storage via UI
    await page.goto(`${BASE}/tools/merge-pdf`);
    await page.locator(".dropzone input[type=file]").setInputFiles(A);
    await expect(page.getByText("merge-a.pdf")).toBeVisible({ timeout: 15000 });
    await page.waitForTimeout(800);

    // stage it from Saved Files
    await page.goto(`${BASE}/tools`);
    await page.getByRole("button", { name: "Open merge-a.pdf in a tool" }).click();

    // open merge tool — pending file should auto-load into the dropzone list
    await page.goto(`${BASE}/tools/merge-pdf`);
    await expect(page.getByText("merge-a.pdf", { exact: true })).toBeVisible({ timeout: 15000 });
    await expect(page.getByText("Loaded saved file")).toBeVisible({ timeout: 10000 });

    // add second file and merge → valid output
    await page.locator(".dropzone input[type=file]").setInputFiles(B);
    await page.getByRole("button", { name: "Merge PDFs" }).click();
    const dl = page.getByRole("button", { name: "Download" });
    await expect(dl).toBeVisible({ timeout: 30000 });
    const [d] = await Promise.all([page.waitForEvent("download"), dl.click()]);
    const out = path.join(OUT, "persist-merged.pdf");
    await d.saveAs(out);
    const doc = await PDFDocument.load(fs.readFileSync(out));
    expect(doc.getPageCount()).toBe(3);
  });

  test("TC3: Save output to Saved files; individual delete; Clear All", async ({ page }) => {
    await page.goto(`${BASE}/tools/merge-pdf`);
    await page.locator(".dropzone input[type=file]").setInputFiles([A, B]);
    await page.getByRole("button", { name: "Merge PDFs" }).click();
    await expect(page.getByRole("button", { name: "Download" })).toBeVisible({ timeout: 30000 });

    // save the processed output
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await expect(page.getByText(/saved to Saved files/)).toBeVisible({ timeout: 10000 });
    expect(await idbCount(page)).toBe(3); // 2 uploads + 1 output

    await page.goto(`${BASE}/tools`);
    await expect(page.getByText("toolqube-merged.pdf")).toBeVisible({ timeout: 10000 });
    await expect(page.getByText("processed result")).toBeVisible();

    // delete one file individually (no confirmation on single delete)
    await page.getByRole("button", { name: "Delete merge-a.pdf" }).click();
    await expect(page.getByText("merge-a.pdf")).toHaveCount(0, { timeout: 10000 });
    expect(await idbCount(page)).toBe(2);

    // Clear All with confirmation
    page.once("dialog", (d) => d.accept());
    await page.getByRole("button", { name: "Clear all" }).click();
    await expect(page.getByText("toolqube-merged.pdf")).toHaveCount(0, { timeout: 10000 });
    await expect(page.getByText("merge-b.pdf")).toHaveCount(0);
    expect(await idbCount(page)).toBe(0);
  });

  test("TC4: Clear All cancel keeps files; duplicate upload dedupes", async ({ page }) => {
    await page.goto(`${BASE}/tools/merge-pdf`);
    await page.locator(".dropzone input[type=file]").setInputFiles(A);
    await expect(page.getByText("merge-a.pdf")).toBeVisible({ timeout: 15000 });
    await page.waitForTimeout(800);
    // re-upload same file → still 1 record
    await page.locator(".dropzone input[type=file]").setInputFiles(A);
    await page.waitForTimeout(1000);
    expect(await idbCount(page)).toBe(1);

    await page.goto(`${BASE}/tools`);
    await expect(page.getByText("merge-a.pdf")).toBeVisible({ timeout: 10000 });
    page.once("dialog", (d) => d.dismiss());
    await page.getByRole("button", { name: "Clear all" }).click();
    await page.waitForTimeout(500);
    expect(await idbCount(page)).toBe(1); // cancel preserved it

    page.once("dialog", (d) => d.accept());
    await page.getByRole("button", { name: "Clear all" }).click();
    await expect.poll(() => idbCount(page), { timeout: 10000 }).toBe(0);
  });

  test("TC5: concurrent duplicate uploads cannot create duplicate records", async ({ page }) => {
    await page.goto(`${BASE}/tools/merge-pdf`);
    // Drop the SAME file twice in one action → two concurrent autoSaveUpload calls.
    await page.locator(".dropzone input[type=file]").setInputFiles([A, A]);
    await page.waitForTimeout(2000);
    expect(await idbCount(page)).toBe(1);

    // And again via two rapid separate drops.
    await page.locator(".dropzone input[type=file]").setInputFiles(A);
    await page.locator(".dropzone input[type=file]").setInputFiles(A);
    await page.waitForTimeout(2000);
    expect(await idbCount(page)).toBe(1);
  });

  test("TC6: non-matching UploadZone leaves staged file pending for the right zone", async ({ page }) => {
    // Seed + stage a PDF
    await page.goto(`${BASE}/tools/merge-pdf`);
    await waitForToolReady(page, "merge-pdf");
    await page.locator(".dropzone input[type=file]").setInputFiles(A);
    await expect(page.getByText("merge-a.pdf")).toBeVisible({ timeout: 15000 });
    await page.waitForTimeout(800);
    await page.goto(`${BASE}/tools`);
    await page.getByRole("button", { name: "Open merge-a.pdf in a tool" }).click();

    // Image-only tool must NOT consume the staged PDF
    await page.goto(`${BASE}/tools/jpg-to-pdf`);
    await page.waitForTimeout(2500);
    await expect(page.getByText("Loaded saved file")).toHaveCount(0);

    // The pending file must still be staged → a PDF tool consumes it
    await page.goto(`${BASE}/tools/merge-pdf`);
    await expect(page.getByText("merge-a.pdf", { exact: true })).toBeVisible({ timeout: 15000 });
    await expect(page.getByText(/Loaded saved file/)).toBeVisible({ timeout: 10000 });
  });
});
