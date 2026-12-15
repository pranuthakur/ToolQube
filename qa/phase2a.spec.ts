import { test, expect, type Page } from "@playwright/test";
import { PDFDocument } from "pdf-lib";
import path from "path";
import fs from "fs";
import { waitForToolReady } from "./readiness";

const FIX = path.resolve(__dirname, "fixtures");
const OUT = path.resolve(__dirname, "results");
fs.mkdirSync(OUT, { recursive: true });

const A = path.join(FIX, "merge-a.pdf"); // 1 page, 200x200
const B = path.join(FIX, "merge-b.pdf"); // 2 pages, 400x300
const C = path.join(FIX, "merge-c.pdf"); // 3 pages, 600x400

// file rows are the only <li> containing a "Remove <name>" button (footer links are bare <li>)
const rows = (page: Page) => page.locator('li:has(button[aria-label^="Remove "])');

async function pageSizes(pdfPath: string) {
  const doc = await PDFDocument.load(fs.readFileSync(pdfPath));
  return doc.getPages().map((p) => {
    const s = p.getSize();
    return `${Math.round(s.width)}x${Math.round(s.height)}`;
  });
}

async function upload(page: Page, files: string[]) {
  await page.goto("/tools/merge-pdf");
  await waitForToolReady(page, "merge-pdf");
  await page.locator(".dropzone input[type=file]").setInputFiles(files);
}

async function doMerge(page: Page, outName: string) {
  await page.getByRole("button", { name: "Merge PDFs" }).click();
  // wait for processing to finish → result card with Download button
  const dl = page.getByRole("button", { name: "Download" });
  await expect(dl).toBeVisible({ timeout: 30000 });
  const [download] = await Promise.all([
    page.waitForEvent("download", { timeout: 15000 }),
    dl.click(),
  ]);
  const dest = path.join(OUT, outName);
  await download.saveAs(dest);
  return dest;
}

test.describe("Phase 2A — Merge PDF", () => {
  test("TC1: upload two PDFs, verify list + names, merge, download valid PDF, pages in order", async ({ page }) => {
    await upload(page, [A, B]);

    await expect(rows(page).filter({ hasText: "merge-a.pdf" })).toBeVisible();
    await expect(rows(page).filter({ hasText: "merge-b.pdf" })).toBeVisible();
    await expect(page.getByText("Merge order")).toBeVisible();
    // human-readable size shown
    await expect(rows(page).filter({ hasText: "merge-a.pdf" })).toContainText(/\d+(\.\d+)?\s?(B|KB|MB)/);

    const out = await doMerge(page, "merged-ab.pdf");

    const head = fs.readFileSync(out).subarray(0, 5).toString();
    expect(head).toBe("%PDF-");
    expect(await pageSizes(out)).toEqual(["200x200", "400x300", "400x300"]);

    await expect(page.getByText("toolqube-merged.pdf")).toBeVisible();
    await expect(page.getByText("2 files combined")).toBeVisible();
  });

  test("TC2: reorder changes output page order (C before A)", async ({ page }) => {
    await upload(page, [A, C]);
    await expect(rows(page)).toHaveCount(2);
    await rows(page).nth(1).getByLabel("Move up").click();
    await expect(rows(page).nth(0)).toContainText("merge-c.pdf");
    await expect(rows(page).nth(1)).toContainText("merge-a.pdf");

    const out = await doMerge(page, "merged-ca.pdf");
    expect(await pageSizes(out)).toEqual(["600x400", "600x400", "600x400", "200x200"]);
  });

  test("TC3: single PDF — merge button disabled, cannot process", async ({ page }) => {
    await upload(page, [A]);
    await expect(rows(page)).toHaveCount(1);
    await expect(page.getByRole("button", { name: "Merge PDFs" })).toBeDisabled();
  });

  test("TC4: non-PDF file rejected — document actual feedback behavior", async ({ page }) => {
    await page.goto("/tools/merge-pdf");
    await page.locator(".dropzone input[type=file]").setInputFiles(path.join(FIX, "notes.txt"));
    await page.waitForTimeout(1500);
    const toastCount = await page.locator(".toast").count();
    await expect(rows(page)).toHaveCount(0);
    console.log(`TC4 OBSERVED: rows=0, toastCount=${toastCount} (0 = silent rejection, no user feedback)`);
  });

  test("TC5: TXT renamed to .pdf — observed behavior", async ({ page }) => {
    await page.goto("/tools/merge-pdf");
    await page.locator(".dropzone input[type=file]").setInputFiles([A, path.join(FIX, "fake.pdf")]);
    await page.waitForTimeout(500);
    const inList = await rows(page).filter({ hasText: "fake.pdf" }).count();
    console.log(`TC5 OBSERVED: fake.pdf accepted into list = ${inList > 0}`);
    if (inList > 0) {
      await page.getByRole("button", { name: "Merge PDFs" }).click();
      await page.waitForTimeout(3000);
      const resultVisible = await page.getByText("toolqube-merged.pdf").count();
      const toastCount = await page.locator(".toast").count();
      console.log(`TC5 OBSERVED: after merge click — resultCard=${resultVisible > 0}, toasts=${toastCount}`);
      expect(resultVisible).toBe(0); // no fake success
      expect(toastCount).toBeGreaterThan(0); // graceful error expected
    }
  });

  test("TC6: corrupt PDF — graceful failure, no fake success", async ({ page }) => {
    await page.goto("/tools/merge-pdf");
    await page.locator(".dropzone input[type=file]").setInputFiles([A, path.join(FIX, "corrupt.pdf")]);
    await expect(rows(page)).toHaveCount(2);
    await page.getByRole("button", { name: "Merge PDFs" }).click();
    await expect(page.locator(".toast").first()).toBeVisible({ timeout: 8000 });
    await expect(page.getByText("toolqube-merged.pdf")).toHaveCount(0);
  });

  test("TC7: remove file and clear-all update the list", async ({ page }) => {
    await upload(page, [A, B, C]);
    await expect(rows(page)).toHaveCount(3);
    await page.getByLabel("Remove merge-b.pdf").click();
    await expect(rows(page)).toHaveCount(2);
    await expect(rows(page).filter({ hasText: "merge-b.pdf" })).toHaveCount(0);
    await page.getByRole("button", { name: "Clear all" }).click();
    await expect(rows(page)).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Merge PDFs" })).toBeDisabled();
  });

  test("TC8: add more files via persistent dropzone after first batch", async ({ page }) => {
    await page.goto("/tools/merge-pdf");
    await page.locator(".dropzone input[type=file]").first().setInputFiles(A);
    await expect(rows(page)).toHaveCount(1);
    await page.locator(".dropzone input[type=file]").first().setInputFiles(B);
    await expect(rows(page)).toHaveCount(2);
    await expect(rows(page).filter({ hasText: "merge-a.pdf" })).toBeVisible();
    await expect(rows(page).filter({ hasText: "merge-b.pdf" })).toBeVisible();
  });

  test("TC9: merge three PDFs produces 6 pages in listed order", async ({ page }) => {
    await upload(page, [C, A, B]); // 3+1+2 = 6 pages
    const out = await doMerge(page, "merged-cab.pdf");
    expect(await pageSizes(out)).toEqual([
      "600x400", "600x400", "600x400",
      "200x200",
      "400x300", "400x300",
    ]);
    await expect(page.getByText("3 files combined")).toBeVisible();
  });
});
