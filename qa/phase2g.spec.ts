import { test, expect, type Page } from "@playwright/test";
import JSZip from "jszip";
import path from "path";
import fs from "fs";
import { gotoTool } from "./readiness";

const FIX = path.resolve(__dirname, "fixtures");
const OUT = path.resolve(__dirname, "results");
fs.mkdirSync(OUT, { recursive: true });
const PDF6 = path.join(FIX, "split6.pdf");   // 6 pages, 200..700pt square
const ONE = path.join(FIX, "merge-a.pdf");   // 1 page 200x200pt
const BIG = path.join(FIX, "big20.pdf");     // 20 pages text

// minimal JPEG dimension parser (SOF markers)
function jpegSize(buf: Buffer) {
  let i = 2;
  while (i < buf.length - 9) {
    if (buf[i] !== 0xff) { i++; continue; }
    const m = buf[i + 1];
    if (m >= 0xc0 && m <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(m)) {
      return { h: buf.readUInt16BE(i + 5), w: buf.readUInt16BE(i + 7) };
    }
    const len = buf.readUInt16BE(i + 2);
    i += 2 + len;
  }
  return null;
}
const isJpeg = (buf: Buffer) => buf[0] === 0xff && buf[1] === 0xd8;

async function upload(page: Page, file: string) {
  await gotoTool(page, "pdf-to-jpg");
  await page.locator(".dropzone input[type=file]").setInputFiles(file);
  // this tool shows no filename until conversion — wait for resolution options instead
  await expect(page.getByRole("button", { name: "Ultra", exact: true })).toBeVisible({ timeout: 10000 });
}

async function convert(page: Page, scaleLabel?: string) {
  if (scaleLabel) await page.getByRole("button", { name: scaleLabel, exact: true }).click();
  await page.getByRole("button", { name: /Convert to JPG|Rendering/ }).click();
  await expect(page.getByText(/\d+ images rendered/)).toBeVisible({ timeout: 60000 });
}

async function downloadGridZip(page: Page, name: string) {
  await page.getByRole("button", { name: "Download all as ZIP" }).click();
  // the grid-download creates blob via downloadBlob → anchor click; capture via waitForEvent may not fire for blob URLs?
  // downloadBlob creates <a download> click → playwright download event should fire
  return name;
}

test.describe("Phase 2G — PDF to JPG", () => {
  test("TC1: upload 6-page PDF, resolution options visible", async ({ page }) => {
    const errs: string[] = [];
    page.on("pageerror", (e) => errs.push(e.message));
    page.on("console", (m) => { if (m.type() === "error") errs.push(m.text()); });
    await upload(page, PDF6);
    for (const l of ["Standard", "High", "Ultra"]) {
      await expect(page.getByRole("button", { name: l, exact: true })).toBeVisible();
    }
    await expect(page.getByRole("button", { name: "Convert to JPG" })).toBeEnabled();
    expect(errs).toEqual([]);
  });

  test("TC2: convert at High (1.5×) — 6 valid JPGs in ZIP, dims verified", async ({ page }) => {
    await upload(page, PDF6);
    await convert(page, "High");
    // grid shows 6 previews
    await expect(page.locator(".grid a.card")).toHaveCount(6);
    // individual preview <a download> exists
    await expect(page.locator(".grid a.card").first()).toHaveAttribute("download", /\.jpg$/);

    // click first preview to test individual download
    const [ind] = await Promise.all([
      page.waitForEvent("download", { timeout: 15000 }),
      page.locator(".grid a.card").first().click(),
    ]);
    const indPath = path.join(OUT, "page1-individual.jpg");
    await ind.saveAs(indPath);

    // ZIP via Download all
    const [zipDl] = await Promise.all([
      page.waitForEvent("download", { timeout: 30000 }),
      page.getByRole("button", { name: "Download all as ZIP" }).click(),
    ]);
    const zipPath = path.join(OUT, "pdf6-jpgs.zip");
    await zipDl.saveAs(zipPath);

    const zip = await JSZip.loadAsync(fs.readFileSync(zipPath));
    const names = Object.keys(zip.files).sort();
    expect(names).toEqual([
      "split6_page-001.jpg", "split6_page-002.jpg", "split6_page-003.jpg",
      "split6_page-004.jpg", "split6_page-005.jpg", "split6_page-006.jpg",
    ]);
    // expected dims at 1.5×: pages are 200..700pt → 300..1050px
    const expected = [300, 450, 600, 750, 900, 1050];
    for (let i = 0; i < 6; i++) {
      const buf = await zip.files[names[i]].async("nodebuffer");
      expect(isJpeg(buf), names[i] + " not JPEG").toBe(true);
      const s = jpegSize(buf);
      expect(s, names[i] + " dims").not.toBeNull();
      expect(s!.w).toBe(expected[i]);
      expect(s!.h).toBe(expected[i]);
      expect(buf.length).toBeGreaterThan(500);
    }
    // individual download also valid JPEG
    const ib = fs.readFileSync(indPath);
    expect(isJpeg(ib)).toBe(true);
    console.log("TC2 individual page1 dims:", jpegSize(ib));
  });

  test("TC3: resolution comparison — Standard vs Ultra dims", async ({ page }) => {
    // Standard (1×) on single-page 200pt PDF → expect 200px
    await upload(page, ONE);
    await convert(page, "Standard");
    let [dl1] = await Promise.all([
      page.waitForEvent("download", { timeout: 30000 }),
      page.getByRole("button", { name: "Download all as ZIP" }).click(),
    ]);
    const z1 = path.join(OUT, "res-std.zip"); await dl1.saveAs(z1);
    let zip = await JSZip.loadAsync(fs.readFileSync(z1));
    let buf = await zip.file("merge-a_page-001.jpg")!.async("nodebuffer");
    console.log("TC3 Standard dims:", jpegSize(buf), "expect ~200x200");

    // Ultra (2×) fresh page → expect 400px
    await gotoTool(page, "pdf-to-jpg");
    await page.locator(".dropzone input[type=file]").setInputFiles(ONE);
    await convert(page, "Ultra");
    const [dl2] = await Promise.all([
      page.waitForEvent("download", { timeout: 30000 }),
      page.getByRole("button", { name: "Download all as ZIP" }).click(),
    ]);
    const z2 = path.join(OUT, "res-ultra.zip"); await dl2.saveAs(z2);
    zip = await JSZip.loadAsync(fs.readFileSync(z2));
    buf = await zip.file("merge-a_page-001.jpg")!.async("nodebuffer");
    console.log("TC3 Ultra dims:", jpegSize(buf), "expect ~400x400");
  });

  test("TC4: single-page PDF converts to exactly 1 image", async ({ page }) => {
    await upload(page, ONE);
    await convert(page);
    await expect(page.getByText("1 images rendered")).toBeVisible();
    await expect(page.locator(".grid a.card")).toHaveCount(1);
  });

  test("TC5: 20-page PDF — all pages rendered", async ({ page }) => {
    await upload(page, BIG);
    await convert(page, "Standard");
    await expect(page.getByText("20 images rendered")).toBeVisible({ timeout: 90000 });
    await expect(page.locator(".grid a.card")).toHaveCount(20);
  });

  test("TC6: invalid uploads — observed behavior", async ({ page }) => {
    await gotoTool(page, "pdf-to-jpg");
    await page.locator(".dropzone input[type=file]").setInputFiles(path.join(FIX, "notes.txt"));
    await page.waitForTimeout(1200);
    console.log("TC6 notes.txt: toasts=", await page.locator(".toast").count());
    await page.locator(".dropzone input[type=file]").setInputFiles(path.join(FIX, "corrupt.pdf"));
    await page.waitForTimeout(1500);
    await page.getByRole("button", { name: "Convert to JPG" }).click();
    await page.waitForTimeout(3000);
    console.log("TC6 corrupt.pdf: toasts=", await page.locator(".toast").allInnerTexts(),
      "images=", await page.locator(".grid a.card").count());
  });

  test("TC7: re-convert same file after changing resolution — BUG CHECK", async ({ page }) => {
    await upload(page, ONE);
    await convert(page, "Standard");
    await expect(page.getByText("1 images rendered")).toBeVisible();
    // change resolution and convert AGAIN without re-upload
    await page.getByRole("button", { name: "Ultra", exact: true }).click();
    await page.getByRole("button", { name: /Convert to JPG|Rendering/ }).click();
    await page.waitForTimeout(4000);
    const toasts = await page.locator(".toast").allInnerTexts();
    const stillThere = await page.getByText("1 images rendered").count();
    console.log("TC7 re-convert: toasts=", toasts, "imagesRendered=", stillThere);
  });
});
