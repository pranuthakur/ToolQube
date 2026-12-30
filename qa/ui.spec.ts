import { test, expect, type Page } from "@playwright/test";
import path from "path";
import { gotoTool, waitForAppReady } from "./readiness";

function watch(page: Page) {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push("pageerror: " + e.message));
  page.on("console", (m) => { if (m.type() === "error") errors.push("console: " + m.text()); });
  return errors;
}

test.describe("UI & theme", () => {
  test("dark mode toggle + persistence", async ({ page }) => {
    await page.goto("/");
    await page.locator("#theme-toggle, button[aria-label*='mode' i]").first().click();
    await expect(page.locator("html")).toHaveClass(/dark/, { timeout: 5000 });
    await page.reload();
    await expect(page.locator("html")).toHaveClass(/dark/);
    // toggle back
    await page.locator("button[aria-label*='mode' i]").first().click();
    await expect(page.locator("html")).not.toHaveClass(/dark/);
  });

  test("tools dashboard: search + category filter", async ({ page }) => {
    const main = page.locator("main");
    const card = (t: string) => main.getByRole("heading", { name: t });
    await page.goto("/tools");
    await page.getByPlaceholder(/Search tools/i).fill("watermark");
    await expect(card("Add Watermark")).toBeVisible();
    await expect(card("Merge PDF")).not.toBeVisible();
    await page.getByPlaceholder(/Search tools/i).fill("");
    // section filter
    await page.getByRole("button", { name: "PDF Tools", exact: true }).click();
    await expect(card("Optimize PDF")).toBeVisible();
    await expect(card("Add Watermark")).toBeVisible();
    await expect(card("Image to PDF")).not.toBeVisible();
    // subcategory filter narrows within the section
    await page.getByRole("button", { name: "Optimize", exact: true }).click();
    await expect(card("Optimize PDF")).toBeVisible();
    await expect(card("Add Watermark")).not.toBeVisible();
  });

  test("saved files: section visible, empty state, uploaded PDF appears", async ({ page }) => {
    const section = page.locator('section[aria-label="Saved files"]');
    // Fresh browser context → IndexedDB is empty → empty state.
    // The section renders only after hydration + IndexedDB resolves; Firefox and
    // WebKit can exceed the default 5s window under full-suite load (verified via
    // traces — the section does appear), so allow a wider bounded window.
    await page.goto("/tools");
    await expect(section).toBeVisible({ timeout: 20_000 });
    await expect(section.getByRole("heading", { name: "Saved files" })).toBeVisible();
    await expect(section.getByText(/No saved files yet/)).toBeVisible();

    // Uploading a PDF in a tool auto-saves it to Saved files
    await gotoTool(page, "merge-pdf");
    await page
      .locator(".dropzone input[type=file]")
      .setInputFiles(path.join(__dirname, "fixtures", "merge-a.pdf"));
    await expect(page.getByText("merge-a.pdf")).toBeVisible({ timeout: 15000 });
    await expect.poll(() => page.evaluate(async () => {
      const db = await new Promise<IDBDatabase>((resolve, reject) => {
        const open = indexedDB.open("pdfnova-local", 1);
        open.onsuccess = () => resolve(open.result);
        open.onerror = () => reject(open.error);
      });
      try {
        return await new Promise<boolean>((resolve, reject) => {
          const request = db.transaction("files", "readonly").objectStore("files").getAll();
          request.onsuccess = () => resolve(request.result.some((file) => file.name === "merge-a.pdf"));
          request.onerror = () => reject(request.error);
        });
      } finally {
        db.close();
      }
    })).toBe(true);

    await page.goto("/tools");
    await expect(section.getByText("merge-a.pdf")).toBeVisible({ timeout: 20_000 });
    await expect(section.getByRole("button", { name: "Delete merge-a.pdf" })).toBeVisible();
    await expect(section.getByRole("button", { name: "Open merge-a.pdf in a tool" })).toBeVisible();
  });

  test("mobile viewport: no horizontal overflow", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    for (const p of ["/", "/tools", "/tools/image-to-pdf"]) {
      await page.goto(p);
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(overflow, `horizontal overflow on ${p}`).toBeLessThanOrEqual(1);
    }
  });

  test("tablet viewport renders", async ({ page }) => {
    await page.setViewportSize({ width: 768, height: 1024 });
    await page.goto("/tools/organize-pdf");
    await expect(page.locator("h1")).toBeVisible();
  });

  test("keyboard: theme toggle focusable + FAQ accordion", async ({ page }) => {
    await page.goto("/");
    await waitForAppReady(page);
    const toggle = page.locator("button[aria-label*='mode' i]").first();
    await toggle.focus();
    await expect(toggle).toBeFocused();
    // FAQ accordion keyboard
    const faq = page.locator(".card summary, [data-radix-collection-item]").first();
    await faq.click();
    await expect(page.locator("text=never leave your device").first()).toBeVisible();
  });

  test("empty state: process button disabled until file", async ({ page }) => {
    await page.goto("/tools/merge-pdf");
    await expect(page.getByRole("button", { name: "Merge PDFs" })).toBeDisabled();
    await expect(page.getByText(/load|drop|merge/i).first()).toBeVisible();
  });

  test("no console errors on home interactions", async ({ page }) => {
    const errs = watch(page);
    await page.goto("/");
    await page.locator("button[aria-label*='mode' i]").first().click();
    await page.waitForTimeout(500);
    const real = errs.filter((e) => !/favicon/i.test(e));
    expect(real).toEqual([]);
  });
});
