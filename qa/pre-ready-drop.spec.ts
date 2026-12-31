import { test, expect } from "@playwright/test";
import path from "path";
import { gotoTool } from "./readiness";

const FIX = path.resolve(__dirname, "fixtures");
const PDF6 = path.join(FIX, "split6.pdf");

// Dispatches a real DragEvent+DataTransfer drop on the document while the tool
// is still loading (before any upload handler exists). The pre-hydration guard
// must stash the file instead of letting the browser navigate to it, and the
// UploadZone must claim it once ready.
async function dropEarly(page: import("@playwright/test").Page, filePath: string, name: string, target?: string) {
  const b64 = require("fs").readFileSync(filePath).toString("base64");
  await page.evaluate(async ([pdfB64, fileName, sel]) => {
    const bin = atob(pdfB64);
    const arr = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
    const file = new File([arr], fileName, { type: "application/pdf" });
    const dt = new DataTransfer();
    dt.items.add(file);
    const el = (sel && document.querySelector(sel)) || document.body;
    el.dispatchEvent(new DragEvent("drop", { bubbles: true, cancelable: true, dataTransfer: dt }));
  }, [b64, name, target ?? ""]);
}

// Drops several real files in a single early drop event.
async function dropEarlyFiles(page: import("@playwright/test").Page, entries: { path: string; name: string }[]) {
  const b64s = entries.map((e) => require("fs").readFileSync(e.path).toString("base64"));
  await page.evaluate(async (items) => {
    const dt = new DataTransfer();
    for (const [b64, fileName] of items as [string, string][]) {
      const bin = atob(b64);
      const arr = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
      dt.items.add(new File([arr], fileName, { type: "application/pdf" }));
    }
    document.body.dispatchEvent(new DragEvent("drop", { bubbles: true, cancelable: true, dataTransfer: dt }));
  }, b64s.map((b64, i) => [b64, entries[i].name]));
}

test.describe("Pre-ready drop recovery", () => {
  test("drop during tool load is recovered, not navigated away", async ({ page }) => {
    const errs: string[] = [];
    page.on("pageerror", (e) => errs.push(e.message));
    await page.goto("/tools/split-pdf");
    // Fire immediately — before hydration / dynamic chunk / handlers exist.
    await dropEarly(page, PDF6, "early-drop.pdf");
    await expect(page.locator(".page-thumb")).toHaveCount(6, { timeout: 30000 });
    await expect(page.getByText("early-drop.pdf")).toBeVisible();
    expect(page.url()).toContain("/tools/split-pdf");
    expect(errs).toEqual([]);
  });

  test("drop after tool ready still uses the normal dropzone path", async ({ page }) => {
    await gotoTool(page, "split-pdf");
    await dropEarly(page, PDF6, "late-drop.pdf", ".dropzone");
    await expect(page.locator(".page-thumb")).toHaveCount(6, { timeout: 30000 });
    expect(page.url()).toContain("/tools/split-pdf");
  });

  test("two same-accept single-file zones each claim one queued file", async ({ page }) => {
    await page.goto("/tools/pdf-compare");
    await dropEarlyFiles(page, [
      { path: PDF6, name: "compare-one.pdf" },
      { path: path.join(FIX, "merge-a.pdf"), name: "compare-two.pdf" },
    ]);
    // Each slot must receive a different file — the first zone must not
    // swallow both queued files.
    await expect(page.getByText("compare-one.pdf")).toBeVisible({ timeout: 30000 });
    await expect(page.getByText("compare-two.pdf")).toBeVisible({ timeout: 30000 });
  });

  test("queued files from another route are discarded after client-side navigation", async ({ page }) => {
    await gotoTool(page, "split-pdf");
    // Simulate a batch stashed while on split-pdf that was never claimed.
    await page.evaluate(() => {
      const f = new File([new Uint8Array([0x25, 0x50, 0x44, 0x46])], "stale-route.pdf", { type: "application/pdf" });
      // Legacy batch shape (no route tag) — the fixed drain must discard it
      // because it cannot prove the files belong to this route.
      (window as unknown as Record<string, unknown>).__TQ_PRE_READY_DROPS__ = [[f]];
    });
    // Client-side navigate away, then to merge-pdf — its zone must not claim
    // files queued for a different route.
    await page.locator('a[href="/tools"]').first().click();
    await page.locator('a[href="/tools/merge-pdf"]').first().click();
    await expect(page.locator('input[type="file"]')).toHaveAttribute("data-upload-ready", "true", { timeout: 30000 });
    await page.waitForTimeout(500);
    await expect(page.getByText("stale-route.pdf")).toHaveCount(0);
    await expect(page.getByText(/Recovered \d+ dropped file/)).toHaveCount(0);
    const leftover = await page.evaluate(() => (window as unknown as Record<string, unknown>).__TQ_PRE_READY_DROPS__);
    expect(leftover).toBeUndefined();
  });
});
