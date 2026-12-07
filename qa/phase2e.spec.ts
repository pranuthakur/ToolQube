import { test, expect, type Page } from "@playwright/test";
import { PDFDocument } from "pdf-lib";
import path from "path";
import fs from "fs";

const FIX = path.resolve(__dirname, "fixtures");
const OUT = path.resolve(__dirname, "results");
fs.mkdirSync(OUT, { recursive: true });
const PDF6 = path.join(FIX, "split6.pdf");

const thumbs = (page: Page) => page.locator(".page-thumb");

async function upload(page: Page, file: string = PDF6, waitThumbs = true) {
  await page.goto("/tools/rotate-pdf");
  await page.locator(".dropzone input[type=file]").setInputFiles(file);
  if (waitThumbs) {
    await page.waitForSelector(".page-thumb img", { timeout: 25000 }).catch(() => {});
    await page.waitForTimeout(800);
  } else {
    await page.waitForTimeout(1500);
  }
}

async function exportPdf(page: Page, name: string) {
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

const rots = async (f: string) => {
  const doc = await PDFDocument.load(fs.readFileSync(f));
  return doc.getPages().map((p) => p.getRotation().angle);
};

test.describe("Phase 2E — Rotate PDF", () => {
  test("TC1: upload shows file, thumbs render in pick mode", async ({ page }) => {
    const errs: string[] = [];
    page.on("pageerror", (e) => errs.push(e.message));
    page.on("console", (m) => { if (m.type() === "error") errs.push(m.text()); });
    await upload(page);
    await expect(page.getByText("split6.pdf")).toBeVisible();
    await page.getByRole("button", { name: /Pick pages/ }).click();
    await expect(thumbs(page)).toHaveCount(6, { timeout: 25000 });
    await page.waitForFunction(() => {
      const imgs = document.querySelectorAll(".page-thumb img");
      return imgs.length === 6 && [...imgs].every((i) => (i as HTMLImageElement).naturalWidth > 0);
    }, undefined, { timeout: 25000 });
    await expect(page.getByRole("button", { name: /Pick pages \(0\)/ })).toBeVisible();
    expect(errs).toEqual([]);
  });

  test("TC2: rotate ALL pages +90 → every page rotation=90", async ({ page }) => {
    await upload(page);
    // default mode = all; click +90 (default angle already 90, click anyway)
    await page.getByRole("button", { name: "+90°" }).click();
    const out = await exportPdf(page, "rot-all-90.pdf");
    expect(fs.readFileSync(out).subarray(0, 5).toString()).toBe("%PDF-");
    expect(await rots(out)).toEqual([90, 90, 90, 90, 90, 90]);
    await expect(page.getByText("6 page(s) rotated 90°")).toBeVisible();
  });

  test("TC3: rotate all pages 180°", async ({ page }) => {
    await upload(page);
    await page.getByRole("button", { name: "180°" }).click();
    const out = await exportPdf(page, "rot-all-180.pdf");
    expect(await rots(out)).toEqual([180, 180, 180, 180, 180, 180]);
  });

  test("TC4: rotate all pages -90 → verify stored value", async ({ page }) => {
    await upload(page);
    await page.getByRole("button", { name: "-90°" }).click();
    const out = await exportPdf(page, "rot-all-neg90.pdf");
    const r = await rots(out);
    console.log("TC4 -90 result rotations:", r);
    expect(r.every((x) => x === 270 || x === -90 || x === 270)).toBe(true);
  });

  test("TC5: pick mode — rotate only selected pages, others untouched", async ({ page }) => {
    await upload(page);
    await page.getByRole("button", { name: /Pick pages/ }).click();
    await expect(thumbs(page)).toHaveCount(6);
    await thumbs(page).nth(1).click(); // page 2
    await thumbs(page).nth(3).click(); // page 4
    await expect(page.getByRole("button", { name: /Pick pages \(2\)/ })).toBeVisible();
    await page.getByRole("button", { name: "+90°" }).click();
    const out = await exportPdf(page, "rot-picked.pdf");
    expect(await rots(out)).toEqual([0, 90, 0, 90, 0, 0]);
    await expect(page.getByText("2 page(s) rotated 90°")).toBeVisible();
  });

  test("TC6: pick mode with 0 selected → button disabled", async ({ page }) => {
    await upload(page);
    await page.getByRole("button", { name: /Pick pages/ }).click();
    await expect(page.locator("main .btn-primary").last()).toBeDisabled();
    // select then deselect
    await thumbs(page).nth(0).click();
    await expect(page.locator("main .btn-primary").last()).toBeEnabled();
    await thumbs(page).nth(0).click();
    await expect(page.locator("main .btn-primary").last()).toBeDisabled();
  });

  test("TC7: cumulative rotation across re-uploads (90+90=180)", async ({ page }) => {
    await upload(page);
    await page.getByRole("button", { name: "+90°" }).click();
    let out = await exportPdf(page, "rot-cum1.pdf");
    expect(await rots(out)).toEqual([90, 90, 90, 90, 90, 90]);
    // re-upload the rotated PDF and rotate +90 again
    await page.goto("/tools/rotate-pdf");
    await page.locator(".dropzone input[type=file]").setInputFiles(out);
    await page.waitForTimeout(1500);
    await page.getByRole("button", { name: "+90°" }).click();
    const out2 = await exportPdf(page, "rot-cum2.pdf");
    const r = await rots(out2);
    console.log("TC7 second-pass rotations:", r);
    expect(r.every((x) => x === 180)).toBe(true);
  });

  test("TC8: invalid uploads — observed behavior", async ({ page }) => {
    await page.goto("/tools/rotate-pdf");
    await page.locator(".dropzone input[type=file]").setInputFiles(path.join(FIX, "notes.txt"));
    await page.waitForTimeout(1200);
    console.log("TC8 notes.txt: toasts=", await page.locator(".toast").count());
    const errs: string[] = [];
    page.on("pageerror", (e) => errs.push(e.message));
    await page.locator(".dropzone input[type=file]").setInputFiles(path.join(FIX, "corrupt.pdf"));
    await page.waitForTimeout(2500);
    console.log("TC8 corrupt.pdf: pageerrors=", errs, "toasts=", await page.locator(".toast").allInnerTexts());
    const btn = page.locator("main .btn-primary").last();
    console.log("TC8 extract enabled:", await btn.isEnabled());
    if (await btn.isEnabled()) {
      await btn.click();
      await page.waitForTimeout(2500);
      console.log("TC8 after click: toasts=", await page.locator(".toast").allInnerTexts(),
        "download=", await page.getByRole("button", { name: "Download" }).count());
    }
  });

  test("TC9: switch back to All pages mode keeps working", async ({ page }) => {
    await upload(page);
    await page.getByRole("button", { name: /Pick pages/ }).click();
    await thumbs(page).nth(0).click();
    await page.getByRole("button", { name: "All pages" }).click();
    await page.getByRole("button", { name: "180°" }).click();
    const out = await exportPdf(page, "rot-mode-switch.pdf");
    expect(await rots(out)).toEqual([180, 180, 180, 180, 180, 180]);
  });
});
