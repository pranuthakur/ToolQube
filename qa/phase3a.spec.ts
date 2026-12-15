import { test, expect, type Page } from "@playwright/test";
import { PDFDocument } from "pdf-lib";
import path from "path";
import fs from "fs";
import { waitForToolReady } from "./readiness";

const FIX = path.resolve(__dirname, "fixtures");
const OUT = path.resolve(__dirname, "results");
fs.mkdirSync(OUT, { recursive: true });

const JPG = path.join(FIX, "photo.jpg");    // 300x200
const PNG = path.join(FIX, "photo.png");    // 200x200, 83KB
const WEBP = path.join(FIX, "photo.webp");  // valid webp
const BADPNG = path.join(FIX, "img1.png");  // truncated PNG (70B)
const BADWEBP = path.join(FIX, "img3.webp");// truncated webp (42B)

const cards = (page: Page) => page.locator(".grid .card");

async function upload(page: Page, files: string[]) {
  await page.goto("/tools/image-to-pdf");
  await waitForToolReady(page, "image-to-pdf");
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

const dims = async (f: string) => {
  const doc = await PDFDocument.load(fs.readFileSync(f));
  return doc.getPages().map((p) => { const s = p.getSize(); return [s.width, s.height]; });
};

const near = (a: number, b: number) => Math.abs(a - b) < 1.5;

test.describe("Phase 3A — Image to PDF", () => {
  test("TC1: mixed batch JPG+PNG+WEBP — cards, names, dims, thumbs", async ({ page }) => {
    const errs: string[] = [];
    page.on("pageerror", (e) => errs.push(e.message));
    page.on("console", (m) => { if (m.type() === "error") errs.push(m.text()); });
    await upload(page, [JPG, PNG, WEBP]);
    await expect(cards(page)).toHaveCount(3);
    await expect(page.getByText("3 image(s)")).toBeVisible();
    await expect(page.getByText("photo.jpg")).toBeVisible();
    await expect(page.getByText("photo.png")).toBeVisible();
    await expect(page.getByText("photo.webp")).toBeVisible();
    // dims text shown (photo.jpg = 300×200px)
    await expect(page.getByText("300×200px").first()).toBeVisible();
    // thumbnails rendered
    await expect(cards(page).locator("img")).toHaveCount(3);
    expect(errs).toEqual([]);
  });

  test("TC2: drag reorder changes output page order (fit-to-image)", async ({ page }) => {
    await upload(page, [JPG, PNG]); // jpg 300x200, png 200x200
    await page.locator("select").first().selectOption("fit");
    // drag card0 (jpg) after card1 → order [png, jpg]
    await cards(page).nth(0).dragTo(cards(page).nth(1));
    await page.waitForTimeout(400);
    // fit page size = img*0.75+144 (medium margin 72*2)
    // png: 150+144=294 sq ; jpg: 225+144=369 x 150+144=294
    const out = await convert(page, "itpdf-reorder.pdf");
    const d = await dims(out);
    console.log("TC2 dims:", JSON.stringify(d));
    expect(d.length).toBe(2);
    expect(near(d[0][0], 294) && near(d[0][1], 294)).toBe(true);  // png first
    expect(near(d[1][0], 369) && near(d[1][1], 294)).toBe(true);  // jpg second
  });

  test("TC3: per-image rotate 90° swaps fit-page dims", async ({ page }) => {
    await upload(page, [JPG]); // 300x200 landscape
    await page.locator("select").first().selectOption("fit");
    await cards(page).first().getByRole("button", { name: /rotate/ }).click();
    await expect(cards(page).first()).toContainText("200×300px");
    const out = await convert(page, "itpdf-rot.pdf");
    const d = await dims(out);
    // fit: rotated 200x300 → 150+144=294 x 225+144=369
    expect(near(d[0][0], 294) && near(d[0][1], 369)).toBe(true);
  });

  test("TC4: page sizes A4/A3/Letter/Legal", async ({ page }) => {
    await upload(page, [PNG]);
    const expected: Record<string, [number, number]> = {
      a4: [595.28, 841.89], a3: [841.89, 1190.55], letter: [612, 792], legal: [612, 1008],
    };
    const sel = page.locator("select").first();
    for (const [v, [w, h]] of Object.entries(expected)) {
      await sel.selectOption(v);
      const out = await convert(page, `itpdf-${v}.pdf`);
      const d = await dims(out);
      console.log(`TC4 ${v}:`, JSON.stringify(d));
      expect(near(d[0][0], w) && near(d[0][1], h)).toBe(true);
      // reset for next iteration: reload state via clear? just continue — file stays, settings change
    }
  });

  test("TC5: orientation Landscape vs Portrait on A4", async ({ page }) => {
    await upload(page, [PNG]);
    const sels = page.locator("select");
    await sels.nth(0).selectOption("a4");
    await sels.nth(1).selectOption("landscape");
    let out = await convert(page, "itpdf-land.pdf");
    let d = await dims(out);
    console.log("TC5 landscape:", JSON.stringify(d));
    expect(near(d[0][0], 841.89) && near(d[0][1], 595.28)).toBe(true);
    await sels.nth(1).selectOption("portrait");
    out = await convert(page, "itpdf-port.pdf");
    d = await dims(out);
    expect(near(d[0][0], 595.28) && near(d[0][1], 841.89)).toBe(true);
  });

  test("TC6: Auto orientation — landscape image gets landscape page", async ({ page }) => {
    await upload(page, [JPG]); // 300x200 = landscape
    const sels = page.locator("select");
    await sels.nth(0).selectOption("a4");
    await sels.nth(1).selectOption("auto"); // default anyway
    const out = await convert(page, "itpdf-auto.pdf");
    const d = await dims(out);
    console.log("TC6 auto on landscape img:", JSON.stringify(d));
    expect(near(d[0][0], 841.89) && near(d[0][1], 595.28)).toBe(true); // landscape page
  });

  test("TC7: layout — per-page vs pack-4", async ({ page }) => {
    await upload(page, [JPG, PNG, JPG]);
    // per-page default → 3 pages
    let out = await convert(page, "itpdf-perpage.pdf");
    let doc = await PDFDocument.load(fs.readFileSync(out));
    expect(doc.getPageCount()).toBe(3);
    // pack 4/page → 1 page
    await page.getByRole("button", { name: "Pack 4/page" }).click();
    out = await convert(page, "itpdf-pack.pdf");
    doc = await PDFDocument.load(fs.readFileSync(out));
    expect(doc.getPageCount()).toBe(1);
    console.log("TC7 pack meta verified: 3 imgs → 1 page");
  });

  test("TC8: quality High vs Standard produces different bytes", async ({ page }) => {
    await upload(page, [JPG]);
    const sels = page.locator("select");
    await sels.nth(4).selectOption("high");
    const outH = await convert(page, "itpdf-q-high.pdf");
    await sels.nth(4).selectOption("standard");
    const outS = await convert(page, "itpdf-q-std.pdf");
    const sH = fs.statSync(outH).size, sS = fs.statSync(outS).size;
    console.log(`TC8 quality: high=${sH}B standard=${sS}B`);
    expect(sH).not.toBe(sS); // rasterized differently
    expect(sH).toBeGreaterThan(0); expect(sS).toBeGreaterThan(0);
  });

  test("TC9: margins affect fit-page size", async ({ page }) => {
    await upload(page, [PNG]); // 200x200
    const sels = page.locator("select");
    await sels.nth(0).selectOption("fit");
    await sels.nth(3).selectOption("none");
    let out = await convert(page, "itpdf-m0.pdf");
    let d = await dims(out);
    expect(near(d[0][0], 150) && near(d[0][1], 150)).toBe(true); // 200*0.75+0
    await sels.nth(3).selectOption("large"); // 108*2=216
    out = await convert(page, "itpdf-mL.pdf");
    d = await dims(out);
    expect(near(d[0][0], 366) && near(d[0][1], 366)).toBe(true); // 150+216
  });

  test("TC10: remove + clear all + re-upload", async ({ page }) => {
    await upload(page, [JPG, PNG]);
    await cards(page).nth(0).getByRole("button", { name: /remove/ }).click();
    await expect(cards(page)).toHaveCount(1);
    await page.getByRole("button", { name: "Clear all" }).click();
    await expect(cards(page)).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Convert to PDF" })).toBeDisabled();
    await page.locator(".dropzone input[type=file]").setInputFiles(WEBP);
    await expect(cards(page)).toHaveCount(1);
    const out = await convert(page, "itpdf-webp.pdf");
    const doc = await PDFDocument.load(fs.readFileSync(out));
    expect(doc.getPageCount()).toBe(1); // webp converted via rasterize
  });

  test("TC11: invalid/corrupt images — observed behavior", async ({ page }) => {
    await page.goto("/tools/image-to-pdf");
    await page.locator(".dropzone input[type=file]").setInputFiles(path.join(FIX, "notes.txt"));
    await page.waitForTimeout(1200);
    console.log("TC11 notes.txt: cards=", await cards(page).count(), "toasts=", await page.locator(".toast").allInnerTexts());
    // truncated png alone
    await page.locator(".dropzone input[type=file]").setInputFiles(BADPNG);
    await page.waitForTimeout(1500);
    console.log("TC11 badpng: cards=", await cards(page).count(),
      "dims text=", await page.getByText(/px ·/).allInnerTexts(),
      "toasts=", await page.locator(".toast").allInnerTexts());
    const btn = page.getByRole("button", { name: "Convert to PDF" });
    console.log("TC11 convert enabled:", await btn.isEnabled());
    if (await btn.isEnabled()) {
      await btn.click();
      await page.waitForTimeout(3000);
      console.log("TC11 after convert: toasts=", await page.locator(".toast").allInnerTexts(),
        "download=", await page.getByRole("button", { name: "Download" }).count());
    }
  });

  test("TC12: mixed valid+corrupt batch behavior", async ({ page }) => {
    await upload(page, [JPG, BADWEBP]);
    await page.waitForTimeout(1000);
    console.log("TC12 mixed: cards=", await cards(page).count());
    const out = await convert(page, "itpdf-mixed.pdf");
    const doc = await PDFDocument.load(fs.readFileSync(out));
    console.log("TC12 output pages:", doc.getPageCount());
  });
});
