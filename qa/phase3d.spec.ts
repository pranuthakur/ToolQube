import { test, expect, type Page } from "@playwright/test";
import { PDFDocument, PDFName, PDFArray, decodePDFRawStream } from "pdf-lib";
import path from "path";
import fs from "fs";

const FIX = path.resolve(__dirname, "fixtures");
const OUT = path.resolve(__dirname, "results");
fs.mkdirSync(OUT, { recursive: true });
const PDF6 = path.join(FIX, "split6.pdf");
const TEXTY = path.join(FIX, "text-heavy.pdf");
const JPG = path.join(FIX, "photo.jpg");  // 300x200
const PNG = path.join(FIX, "photo.png");  // 200x200
const WEBP = path.join(FIX, "photo.webp");

const hexOf = (t: string) =>
  [...t].map((c) => (c.charCodeAt(0) & 0xff).toString(16).padStart(2, "0")).join("").toUpperCase();

interface PageInfo { hasImage: boolean; imgOps: { w: number; h: number; x: number; y: number }[]; text: string }

async function inspect(pdfPath: string): Promise<PageInfo[]> {
  const doc = await PDFDocument.load(fs.readFileSync(pdfPath));
  const out: PageInfo[] = [];
  for (const page of doc.getPages()) {
    const contents = page.node.get(PDFName.of("Contents"));
    const refs = contents instanceof PDFArray ? contents.asArray() : [contents];
    let s = "";
    for (const r of refs) {
      const stream = doc.context.lookup(r);
      if (stream && typeof (stream as any).getContents === "function") {
        s += Buffer.from(decodePDFRawStream(stream as any).decode()).toString("latin1");
      }
    }
    // drawImage emits nested cm: outer translate `1 0 0 1 x y cm`,
    // inner size `w 0 0 h 0 0 cm`, then `/Image-NNN Do`
    const ops: PageInfo["imgOps"] = [];
    const re = /1 0 0 1 (-?[\d.]+) (-?[\d.]+) cm\s+1 0 0 1 0 0 cm\s+(\d+(?:\.\d+)?) 0 0 (\d+(?:\.\d+)?) 0 0 cm\s+1 0 0 1 0 0 cm\s+\/[\w-]+ Do/g;
    let m;
    while ((m = re.exec(s))) ops.push({ x: +m[1], y: +m[2], w: +m[3], h: +m[4] });
    out.push({ hasImage: /Do\b/.test(s), imgOps: ops, text: s });
  }
  return out;
}

async function uploadBoth(page: Page, pdf: string, img: string) {
  await page.goto("/tools/add-images");
  const zones = page.locator(".dropzone input[type=file]");
  await zones.nth(0).setInputFiles(pdf);
  await zones.nth(1).setInputFiles(img);
  await expect(page.getByRole("button", { name: "Insert image" })).toBeEnabled({ timeout: 10000 });
}

async function insert(page: Page, outName: string) {
  await page.getByRole("button", { name: "Insert image" }).click();
  const dl = page.getByRole("button", { name: "Download" });
  await expect(dl).toBeVisible({ timeout: 30000 });
  const [d] = await Promise.all([page.waitForEvent("download"), dl.click()]);
  const dest = path.join(OUT, outName);
  await d.saveAs(dest);
  return dest;
}

test.describe("Phase 3D — Add Images to PDF", () => {
  test("TC1: upload PDF + image, dims shown, button gating", async ({ page }) => {
    const errs: string[] = [];
    page.on("pageerror", (e) => errs.push(e.message));
    page.on("console", (m) => { if (m.type() === "error") errs.push(m.text()); });
    await page.goto("/tools/add-images");
    const zones = page.locator(".dropzone input[type=file]");
    await zones.nth(0).setInputFiles(PDF6);
    await expect(page.getByText("split6.pdf")).toBeVisible();
    // image not yet → disabled
    await expect(page.getByRole("button", { name: "Insert image" })).toBeDisabled();
    await zones.nth(1).setInputFiles(JPG);
    await expect(page.getByText(/photo\.jpg · 300×200/)).toBeVisible();
    await expect(page.getByRole("button", { name: "Insert image" })).toBeEnabled();
    expect(errs).toEqual([]);
  });

  test("TC2: default insert — image on ALL pages, page count preserved", async ({ page }) => {
    await uploadBoth(page, PDF6, JPG);
    const out = await insert(page, "ai-default.pdf");
    expect(fs.readFileSync(out).subarray(0, 5).toString()).toBe("%PDF-");
    const pages = await inspect(out);
    expect(pages.length).toBe(6);
    for (const p of pages) {
      expect(p.imgOps.length).toBe(1);
      // 20% of min(page dim): pages are 200–700pt → w in 40–140, aspect 3:2
      expect(p.imgOps[0].w).toBeGreaterThanOrEqual(39);
      expect(p.imgOps[0].w).toBeLessThanOrEqual(141);
      expect(Math.abs(p.imgOps[0].h - p.imgOps[0].w * 2 / 3)).toBeLessThan(1);
    }
    await expect(page.getByText("Image placed on 6 pages")).toBeVisible();
  });

  test("TC3: size slider changes embedded image dimensions", async ({ page }) => {
    await uploadBoth(page, PDF6, JPG);
    await page.locator('input[type="range"]').fill("60");
    const out = await insert(page, "ai-60.pdf");
    const pages = await inspect(out);
    const w60 = pages[0].imgOps[0].w;
    console.log("TC3 w@60%:", w60, "(vs ~40 @20%)");
    expect(w60).toBeGreaterThan(100); // ~3x bigger
    // aspect preserved: 300x200 → h = w*2/3
    expect(Math.abs(pages[0].imgOps[0].h - w60 * 2 / 3)).toBeLessThan(2);
  });

  test("TC4: position changes placement coordinates", async ({ page }) => {
    await uploadBoth(page, PDF6, JPG);
    // bottom-right (default) first
    let out = await insert(page, "ai-br.pdf");
    let p = (await inspect(out))[0];
    // 200pt page, img ~40x26.67, margin 36 → x=200-36-40=124, y=36
    console.log("TC4 bottom-right:", JSON.stringify(p.imgOps[0]));
    expect(p.imgOps[0].x).toBeGreaterThan(100);
    expect(p.imgOps[0].y).toBeLessThan(45);
    // now top-left
    await page.getByRole("button", { name: "top left", exact: true }).click();
    out = await insert(page, "ai-tl.pdf");
    p = (await inspect(out))[0];
    console.log("TC4 top-left:", JSON.stringify(p.imgOps[0]));
    expect(p.imgOps[0].x).toBeLessThan(45);   // margin 36
    expect(p.imgOps[0].y).toBeGreaterThan(120); // near top of 200pt page
  });

  test("TC5: original content preserved on text PDF", async ({ page }) => {
    await uploadBoth(page, TEXTY, JPG);
    const out = await insert(page, "ai-texty.pdf");
    const pages = await inspect(out);
    expect(pages.length).toBe(4);
    for (const pg of pages) {
      expect(pg.imgOps.length).toBe(1);
      expect(pg.text.includes(hexOf("quick brown fox"))).toBe(true);
    }
  });

  test("TC6: PNG image embeds via embedPng", async ({ page }) => {
    await uploadBoth(page, PDF6, PNG);
    const out = await insert(page, "ai-png.pdf");
    const pages = await inspect(out);
    expect(pages[0].imgOps.length).toBe(1);
    // png 200x200 on 200pt page @20% → scale=200*.2/200=.2 → w=h=40
    expect(Math.abs(pages[0].imgOps[0].w - 40)).toBeLessThan(1);
  });

  test("TC7: WEBP rejected — accept attr blocks it (silent)", async ({ page }) => {
    await page.goto("/tools/add-images");
    await page.locator(".dropzone input[type=file]").nth(1).setInputFiles(WEBP);
    await page.waitForTimeout(1500);
    // accept="image/jpeg,.jpg,.jpeg,image/png,.png" — webp never reaches onFiles
    console.log("TC7 webp: img label shown=", await page.getByText(/photo\.webp/).count(),
      "toasts=", await page.locator(".toast").count());
  });

  test("TC8: corrupt image — observed behavior", async ({ page }) => {
    fs.writeFileSync(path.join(FIX, "bad.jpg"), Buffer.from([0xff, 0xd8, 0xff, 0xe0, 9, 9, 9]));
    await page.goto("/tools/add-images");
    const zones = page.locator(".dropzone input[type=file]");
    await zones.nth(0).setInputFiles(PDF6);
    const errs: string[] = [];
    page.on("pageerror", (e) => errs.push(e.message));
    await zones.nth(1).setInputFiles(path.join(FIX, "bad.jpg"));
    await page.waitForTimeout(1500);
    console.log("TC8 corrupt img: name shown=", await page.getByText("bad.jpg").count(),
      "insert enabled=", await page.getByRole("button", { name: "Insert image" }).isEnabled(),
      "pageerrors=", errs);
  });

  test("TC9: corrupt PDF — graceful failure at insert", async ({ page }) => {
    await page.goto("/tools/add-images");
    const zones = page.locator(".dropzone input[type=file]");
    await zones.nth(0).setInputFiles(path.join(FIX, "corrupt.pdf"));
    await zones.nth(1).setInputFiles(JPG);
    await page.waitForTimeout(800);
    await page.getByRole("button", { name: "Insert image" }).click();
    await expect(page.locator(".toast").first()).toBeVisible({ timeout: 8000 });
    await expect(page.getByRole("button", { name: "Download" })).toHaveCount(0);
  });

  test("TC10: single-image-only limitation — second image impossible", async ({ page }) => {
    await page.goto("/tools/add-images");
    const zones = page.locator(".dropzone input[type=file]");
    await zones.nth(0).setInputFiles(PDF6);
    await zones.nth(1).setInputFiles(JPG);
    await expect(page.getByRole("button", { name: "Insert image" })).toBeEnabled({ timeout: 10000 });
    // input has no `multiple` attr — only one image can ever be staged
    const multi = await zones.nth(1).getAttribute("multiple");
    console.log("TC10: image input multiple attr =", multi);
    const out = await insert(page, "ai-single.pdf");
    const pages = await inspect(out);
    expect(pages[0].imgOps.length).toBe(1);
  });
});
