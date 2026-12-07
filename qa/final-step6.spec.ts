import { test, expect } from "@playwright/test";
import path from "path";
import fs from "fs";
import { PDFDocument } from "pdf-lib";

const F = (n: string) => path.join(__dirname, "fixtures", n);
const PDF6 = F("split6.pdf");
const JPG = F("photo.jpg"), PNG = F("photo.png"), WEBP = F("photo.webp");
const OUT = path.join(__dirname, "fixtures", "final-step6");

function jpegDims(buf: Buffer) {
  if (buf.length < 4 || buf[0] !== 0xff || buf[1] !== 0xd8 || buf[2] !== 0xff) return null;
  let i = 2;
  while (i < buf.length - 9) {
    if (buf[i] !== 0xff) { i++; continue; }
    const m = buf[i + 1];
    if (m >= 0xc0 && m <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(m)) {
      return { h: buf.readUInt16BE(i + 5), w: buf.readUInt16BE(i + 7) };
    }
    i += 2 + buf.readUInt16BE(i + 2);
  }
  return null;
}

test.describe("Final Step6 — conversion tools smoke", () => {
  test("PDF to JPG: 6-page PDF → ZIP + individual JPGs valid", async ({ page }) => {
    const errs: string[] = [], failed: string[] = [];
    page.on("pageerror", (e) => errs.push(e.message));
    page.on("response", (r) => { if (r.status() >= 400) failed.push(`${r.status()} ${r.url()}`); });
    await page.goto("/tools/pdf-to-jpg");
    await page.locator(".dropzone input[type=file]").first().setInputFiles(PDF6);
    await page.waitForTimeout(500);
    await page.getByRole("button", { name: "High", exact: true }).click();
    await page.getByRole("button", { name: "Convert to JPG" }).click();
    await expect(page.getByText("6 images rendered")).toBeVisible({ timeout: 60000 });
    // individual JPG
    const [dl] = await Promise.all([page.waitForEvent("download"), page.locator(".card a").first().click()]);
    fs.mkdirSync(OUT, { recursive: true });
    const p = path.join(OUT, "page1.jpg");
    await dl.saveAs(p);
    const buf = fs.readFileSync(p);
    expect(buf[0]).toBe(0xff); expect(buf[1]).toBe(0xd8); expect(buf[2]).toBe(0xff);
    const dims = jpegDims(buf);
    expect(dims).not.toBeNull();
    expect(dims!.w).toBeGreaterThan(50); expect(dims!.h).toBeGreaterThan(50);
    console.log(`page1.jpg ${buf.length}B ${dims!.w}x${dims!.h}`);
    // ZIP
    const [zdl] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Download all as ZIP" }).click()]);
    const zp = path.join(OUT, "all.zip");
    await zdl.saveAs(zp);
    const zb = fs.readFileSync(zp);
    expect(zb[0]).toBe(0x50); expect(zb[1]).toBe(0x4b);
    console.log(`zip ${zb.length}B`);
    expect(errs).toEqual([]); expect(failed).toEqual([]);
  });

  test("JPG to PDF: mixed JPG+PNG+WEBP → valid 3-page PDF", async ({ page }) => {
    const errs: string[] = [], failed: string[] = [];
    page.on("pageerror", (e) => errs.push(e.message));
    page.on("response", (r) => { if (r.status() >= 400) failed.push(`${r.status()} ${r.url()}`); });
    await page.goto("/tools/jpg-to-pdf");
    await page.locator(".dropzone input[type=file]").first().setInputFiles([JPG, PNG, WEBP]);
    await page.waitForTimeout(1200);
    await page.getByRole("button", { name: "Convert to PDF" }).click();
    const dlBtn = page.getByRole("button", { name: "Download" });
    await expect(dlBtn).toBeVisible({ timeout: 30000 });
    const [dl] = await Promise.all([page.waitForEvent("download"), dlBtn.click()]);
    fs.mkdirSync(OUT, { recursive: true });
    const p = path.join(OUT, "from-images.pdf");
    await dl.saveAs(p);
    const buf = fs.readFileSync(p);
    expect(buf.subarray(0, 5).toString("latin1")).toBe("%PDF-");
    const doc = await PDFDocument.load(buf);
    expect(doc.getPageCount()).toBe(3);
    console.log(`from-images.pdf ${buf.length}B pages=3`);
    expect(errs).toEqual([]); expect(failed).toEqual([]);
  });

  test("Image to PDF: JPG+PNG → valid 2-page PDF", async ({ page }) => {
    const errs: string[] = [], failed: string[] = [];
    page.on("pageerror", (e) => errs.push(e.message));
    page.on("response", (r) => { if (r.status() >= 400) failed.push(`${r.status()} ${r.url()}`); });
    await page.goto("/tools/image-to-pdf");
    await page.locator(".dropzone input[type=file]").first().setInputFiles([JPG, PNG]);
    await page.waitForTimeout(1200);
    await page.locator("select.input").nth(4).selectOption("standard");
    await page.getByRole("button", { name: "Convert to PDF" }).click();
    const dlBtn = page.getByRole("button", { name: "Download" });
    await expect(dlBtn).toBeVisible({ timeout: 30000 });
    const [dl] = await Promise.all([page.waitForEvent("download"), dlBtn.click()]);
    fs.mkdirSync(OUT, { recursive: true });
    const p = path.join(OUT, "img2pdf.pdf");
    await dl.saveAs(p);
    const buf = fs.readFileSync(p);
    expect(buf.subarray(0, 5).toString("latin1")).toBe("%PDF-");
    const doc = await PDFDocument.load(buf);
    expect(doc.getPageCount()).toBe(2);
    console.log(`img2pdf.pdf ${buf.length}B pages=2`);
    expect(errs).toEqual([]); expect(failed).toEqual([]);
  });
});
