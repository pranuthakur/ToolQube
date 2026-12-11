import { test, expect, type Page } from "@playwright/test";
import { PDFDocument } from "pdf-lib";
import path from "path";
import fs from "fs";

const FIX = path.resolve(__dirname, "fixtures");
const OUT = path.resolve(__dirname, "results");
fs.mkdirSync(OUT, { recursive: true });

const JPG = path.join(FIX, "photo.jpg");  // 300x200 px
const PNG = path.join(FIX, "photo.png");  // 200x200 px, 83KB
const WEBP = path.join(FIX, "photo.webp");

const rows = (page: Page) => page.locator('li:has(button[aria-label^="Remove "])');

async function upload(page: Page, files: string[]) {
  await page.goto("/tools/jpg-to-pdf");
  await page.locator(".dropzone input[type=file]").setInputFiles(files);
}

async function convert(page: Page, outName: string) {
  const btn = page.getByRole("button", { name: "Convert to PDF" });
  await expect(btn).toBeEnabled();
  await btn.click();
  const dl = page.getByRole("button", { name: "Download" });
  await expect(dl).toBeVisible({ timeout: 30000 });
  const [d] = await Promise.all([page.waitForEvent("download"), dl.click()]);
  const dest = path.join(OUT, outName);
  await d.saveAs(dest);
  return dest;
}

const pageDims = async (f: string) => {
  const doc = await PDFDocument.load(fs.readFileSync(f));
  return doc.getPages().map((p) => { const s = p.getSize(); return [Math.round(s.width), Math.round(s.height)]; });
};

test.describe("Phase 2H — JPG to PDF", () => {
  test("TC1: single JPG upload — row with name/size, convert enabled", async ({ page }) => {
    const errs: string[] = [];
    page.on("pageerror", (e) => errs.push(e.message));
    page.on("console", (m) => { if (m.type() === "error") errs.push(m.text()); });
    await upload(page, [JPG]);
    await expect(rows(page)).toHaveCount(1);
    await expect(rows(page).first()).toContainText("photo.jpg");
    await expect(rows(page).first()).toContainText(/B|KB/);
    await expect(page.getByText("1 image(s)")).toBeVisible();
    await expect(page.getByRole("button", { name: "Convert to PDF" })).toBeEnabled();
    expect(errs).toEqual([]);
  });

  test("TC2: multiple images — all listed with names/sizes", async ({ page }) => {
    await upload(page, [JPG, PNG]);
    await expect(rows(page)).toHaveCount(2);
    await expect(rows(page).nth(0)).toContainText("photo.jpg");
    await expect(rows(page).nth(1)).toContainText("photo.png");
    await expect(page.getByText("2 image(s)")).toBeVisible();
  });

  test("TC3: reorder via move buttons changes output page order", async ({ page }) => {
    await upload(page, [JPG, PNG]);
    // move PNG (2nd) up → order [png, jpg]
    await rows(page).nth(1).getByLabel("Move up").click();
    await expect(rows(page).nth(0)).toContainText("photo.png");
    await expect(rows(page).nth(1)).toContainText("photo.jpg");
    const out = await convert(page, "jpg2pdf-reorder.pdf");
    // Medium margin=36: png 200x200 → 150+72=222 sq; jpg 300x200 → 225+72=297 x 150+72=222
    expect(await pageDims(out)).toEqual([[222, 222], [297, 222]]);
  });

  test("TC4: margin presets change page dimensions", async ({ page }) => {
    // None (0): jpg 300x200 → 225x150
    await upload(page, [JPG]);
    await page.getByRole("button", { name: "None", exact: true }).click();
    let out = await convert(page, "jpg2pdf-margin0.pdf");
    expect(await pageDims(out)).toEqual([[225, 150]]);
    // Large (72): → 225+144=369 x 150+144=294
    await page.goto("/tools/jpg-to-pdf");
    await page.locator(".dropzone input[type=file]").setInputFiles(JPG);
    await page.getByRole("button", { name: "Large", exact: true }).click();
    out = await convert(page, "jpg2pdf-margin72.pdf");
    expect(await pageDims(out)).toEqual([[369, 294]]);
  });

  test("TC5: output is valid PDF, meta correct", async ({ page }) => {
    await upload(page, [JPG, PNG]);
    const out = await convert(page, "jpg2pdf-basic.pdf");
    expect(fs.readFileSync(out).subarray(0, 5).toString()).toBe("%PDF-");
    const doc = await PDFDocument.load(fs.readFileSync(out));
    expect(doc.getPageCount()).toBe(2);
    await expect(page.getByText("toolqube-images.pdf")).toBeVisible();
    await expect(page.getByText("2 image(s) → PDF")).toBeVisible();
  });

  test("TC6: remove one + clear all", async ({ page }) => {
    await upload(page, [JPG, PNG]);
    await page.getByLabel("Remove photo.png").click();
    await expect(rows(page)).toHaveCount(1);
    await page.getByRole("button", { name: "Clear all" }).click();
    await expect(rows(page)).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Convert to PDF" })).toBeDisabled();
  });

  test("TC7: invalid formats — observed behavior", async ({ page }) => {
    await page.goto("/tools/jpg-to-pdf");
    // txt
    await page.locator(".dropzone input[type=file]").setInputFiles(path.join(FIX, "notes.txt"));
    await page.waitForTimeout(1200);
    console.log("TC7 notes.txt: rows=", await rows(page).count(), "toasts=", await page.locator(".toast").allInnerTexts());
    // webp alone (accept attr allows it, filter rejects jpeg|png only)
    await page.locator(".dropzone input[type=file]").setInputFiles(WEBP);
    await page.waitForTimeout(1200);
    console.log("TC7 photo.webp alone: rows=", await rows(page).count(), "toasts=", await page.locator(".toast").allInnerTexts());
    // corrupt jpg alongside valid
    fs.writeFileSync(path.join(FIX, "corrupt.jpg"), Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4]));
    await page.locator(".dropzone input[type=file]").setInputFiles([JPG, path.join(FIX, "corrupt.jpg")]);
    await page.waitForTimeout(800);
    console.log("TC7 corrupt.jpg rows=", await rows(page).count());
    await page.getByRole("button", { name: "Convert to PDF" }).click();
    await page.waitForTimeout(3000);
    console.log("TC7 after convert: toasts=", await page.locator(".toast").allInnerTexts(),
      "download=", await page.getByRole("button", { name: "Download" }).count());
  });

  test("TC8: PNG transparency preserved? large image embeds", async ({ page }) => {
    // photo.png is 200x200 83KB — embed as PNG path
    await upload(page, [PNG]);
    const out = await convert(page, "jpg2pdf-png.pdf");
    const doc = await PDFDocument.load(fs.readFileSync(out));
    expect(doc.getPageCount()).toBe(1);
    const s = doc.getPages()[0].getSize();
    console.log("TC8 png page size:", Math.round(s.width), "x", Math.round(s.height), "(expect 222x222 @ medium)");
    expect(Math.round(s.width)).toBe(222);
  });
});
