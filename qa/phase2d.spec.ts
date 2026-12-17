import { test, expect, type Page } from "@playwright/test";
import { PDFDocument } from "pdf-lib";
import path from "path";
import fs from "fs";
import { gotoTool } from "./readiness";

const FIX = path.resolve(__dirname, "fixtures");
const OUT = path.resolve(__dirname, "results");
fs.mkdirSync(OUT, { recursive: true });
const PDF6 = path.join(FIX, "split6.pdf"); // 6 pages sized 200..700

const thumbs = (page: Page) => page.locator(".page-thumb");

async function upload(page: Page, file: string = PDF6) {
  await gotoTool(page, "extract-pages");
  await page.locator(".dropzone input[type=file]").setInputFiles(file);
  if (file === PDF6) {
    await expect(thumbs(page)).toHaveCount(6, { timeout: 25000 });
    await page.waitForFunction(() => {
      const imgs = document.querySelectorAll(".page-thumb img");
      return imgs.length === 6 && [...imgs].every((i) => (i as HTMLImageElement).naturalWidth > 0);
    }, undefined, { timeout: 25000 });
  }
}

async function extract(page: Page, name: string) {
  const btn = page.locator("main .btn-primary").last();
  await expect(btn).toBeEnabled();
  await btn.click();
  const dl = page.getByRole("button", { name: "Download" });
  await expect(dl).toBeVisible({ timeout: 30000 });
  const [d] = await Promise.all([page.waitForEvent("download"), dl.click()]);
  const dest = path.join(OUT, name);
  await d.saveAs(dest);
  return dest;
}

const sizes = async (f: string) => {
  const doc = await PDFDocument.load(fs.readFileSync(f));
  return doc.getPages().map((p) => { const s = p.getSize(); return `${Math.round(s.width)}x${Math.round(s.height)}`; });
};

test.describe("Phase 2D — Extract Pages", () => {
  test("TC1: upload renders thumbnails + page count", async ({ page }) => {
    const errs: string[] = [];
    page.on("pageerror", (e) => errs.push(e.message));
    page.on("console", (m) => { if (m.type() === "error") errs.push(m.text()); });
    await upload(page);
    await expect(page.getByText("6 pages")).toBeVisible();
    await expect(page.getByRole("button", { name: /Extract .*page\(s\)/ })).toBeDisabled();
    expect(errs).toEqual([]);
  });

  test("TC2: select page 2 only → output is exactly page 2", async ({ page }) => {
    await upload(page);
    await thumbs(page).nth(1).click();
    await expect(page.locator("main .btn-primary").last()).toContainText("Extract 1 page(s)");
    const out = await extract(page, "extract-p2.pdf");
    expect(fs.readFileSync(out).subarray(0, 5).toString()).toBe("%PDF-");
    expect(await sizes(out)).toEqual(["300x300"]);
    await expect(page.getByText("split6_extract.pdf")).toBeVisible();
    await expect(page.getByText("1 page(s) extracted")).toBeVisible();
  });

  test("TC3: select pages 2,4,6 → output order preserved", async ({ page }) => {
    await upload(page);
    for (const i of [1, 3, 5]) await thumbs(page).nth(i).click();
    const out = await extract(page, "extract-246.pdf");
    expect(await sizes(out)).toEqual(["300x300", "500x500", "700x700"]);
  });

  test("TC4: select all 6 pages → full copy", async ({ page }) => {
    await upload(page);
    for (let i = 0; i < 6; i++) await thumbs(page).nth(i).click();
    await expect(page.locator("main .btn-primary").last()).toContainText("Extract 6 page(s)");
    const out = await extract(page, "extract-all.pdf");
    expect(await sizes(out)).toEqual(["200x200", "300x300", "400x400", "500x500", "600x600", "700x700"]);
  });

  test("TC5: deselect toggles off — click selected page again", async ({ page }) => {
    await upload(page);
    await thumbs(page).nth(0).click();
    await thumbs(page).nth(0).click(); // deselect
    await expect(page.locator("main .btn-primary").last()).toBeDisabled();
    // select two, deselect one
    await thumbs(page).nth(0).click();
    await thumbs(page).nth(2).click();
    await thumbs(page).nth(0).click();
    await expect(page.locator("main .btn-primary").last()).toContainText("Extract 1 page(s)");
  });

  test("TC6: Clear selection button resets", async ({ page }) => {
    await upload(page);
    for (const i of [0, 4]) await thumbs(page).nth(i).click();
    await page.getByRole("button", { name: "Clear selection" }).click();
    await expect(page.locator("main .btn-primary").last()).toBeDisabled();
    await expect(page.locator(".page-thumb.selected")).toHaveCount(0);
  });

  test("TC7: no pages selected → cannot export", async ({ page }) => {
    await upload(page);
    await expect(page.locator("main .btn-primary").last()).toBeDisabled();
    await expect(page.getByRole("button", { name: "Download" })).toHaveCount(0);
  });

  test("TC8: remove file and upload a different PDF", async ({ page }) => {
    await upload(page);
    await thumbs(page).nth(0).click();
    const removeBtn = page.getByRole("button", { name: "Remove PDF" });
    await expect(removeBtn).toBeVisible();
    await removeBtn.click();
    await expect(thumbs(page)).toHaveCount(0);
    await expect(page.getByText("split6.pdf")).toHaveCount(0);

    // Upload doc3 (3 pages A4) after removal and verify the new document replaces it.
    await page.locator(".dropzone input[type=file]").setInputFiles(path.join(FIX, "doc3.pdf"));
    await expect(thumbs(page)).toHaveCount(3, { timeout: 25000 });
    await expect(page.getByText("3 pages")).toBeVisible();
    await expect(page.getByText("doc3.pdf")).toBeVisible();
  });

  test("TC9: invalid uploads — observed behavior", async ({ page }) => {
    await gotoTool(page, "extract-pages");
    await page.locator(".dropzone input[type=file]").setInputFiles(path.join(FIX, "notes.txt"));
    await page.waitForTimeout(1200);
    console.log("TC9 notes.txt: thumbs=", await thumbs(page).count(), "toasts=", await page.locator(".toast").count());
    const errs: string[] = [];
    page.on("pageerror", (e) => errs.push(e.message));
    await page.locator(".dropzone input[type=file]").setInputFiles(path.join(FIX, "corrupt.pdf"));
    await page.waitForTimeout(2500);
    console.log("TC9 corrupt.pdf: thumbs=", await thumbs(page).count(),
      "toasts=", await page.locator(".toast").allInnerTexts(), "pageerrors=", errs);
    // try extracting corrupt file if button enabled
    const btn = page.locator("main .btn-primary").last();
    if (await btn.isEnabled()) {
      await btn.click();
      await page.waitForTimeout(2500);
      console.log("TC9 after extract click: toasts=", await page.locator(".toast").allInnerTexts(),
        "download=", await page.getByRole("button", { name: "Download" }).count());
    }
  });

  test("TC10: fake.pdf (txt renamed) — observed behavior", async ({ page }) => {
    await gotoTool(page, "extract-pages");
    await page.locator(".dropzone input[type=file]").setInputFiles(path.join(FIX, "fake.pdf"));
    await page.waitForTimeout(3000);
    console.log("TC10 fake.pdf: thumbs=", await thumbs(page).count(),
      "filename shown=", await page.getByText("fake.pdf").count(),
      "extract enabled=", await page.locator("main .btn-primary").last().isEnabled());
  });
});
