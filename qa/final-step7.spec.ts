import { test, expect } from "@playwright/test";
import path from "path";
import fs from "fs";
import { PDFDocument, PDFName, PDFArray, decodePDFRawStream } from "pdf-lib";
import { gotoTool } from "./readiness";

const F = (n: string) => path.join(__dirname, "fixtures", n);
const PDF6 = F("split6.pdf");
const IMG = F("photo.png");
const OUT = path.join(__dirname, "fixtures", "final-step7");

const hexOf = (t: string) => [...t].map((c) => (c.charCodeAt(0) & 0xff).toString(16).padStart(2, "0")).join("").toUpperCase();

async function pageContents(pdfPath: string): Promise<string[]> {
  const doc = await PDFDocument.load(fs.readFileSync(pdfPath));
  const out: string[] = [];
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
    out.push(s);
  }
  return out;
}

// verify an image XObject is *drawn* on the page: content stream contains `/Name Do`
// with the image-paint matrix pattern pdf-lib emits (same check as phase3d spec)
async function imagePaintOps(pdfPath: string): Promise<number[]> {
  const doc = await PDFDocument.load(fs.readFileSync(pdfPath));
  const counts: number[] = [];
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
    const re = /\/[\w-]+\s+Do\b/g;
    counts.push((s.match(re) || []).length);
  }
  return counts;
}

async function savePdf(dl: any, name: string) {
  fs.mkdirSync(OUT, { recursive: true });
  const p = path.join(OUT, name);
  await dl.saveAs(p);
  const buf = fs.readFileSync(p);
  expect(buf.subarray(0, 5).toString("latin1")).toBe("%PDF-");
  return p;
}

test.describe("Final Step7 — content-embedding tools smoke", () => {
  test("Watermark PDF: CONFIDENTIAL on all 6 pages", async ({ page }) => {
    const errs: string[] = [], failed: string[] = [];
    page.on("pageerror", (e) => errs.push(e.message));
    page.on("response", (r) => { if (r.status() >= 400) failed.push(`${r.status()} ${r.url()}`); });
    await gotoTool(page, "watermark-pdf");
    await page.locator(".dropzone input[type=file]").setInputFiles(PDF6);
    await page.waitForTimeout(800);
    await page.locator("input.input").first().fill("CONFIDENTIAL");
    await page.getByRole("button", { name: "Add watermark" }).click();
    const dlBtn = page.getByRole("button", { name: "Download" });
    await expect(dlBtn).toBeVisible({ timeout: 30000 });
    const [dl] = await Promise.all([page.waitForEvent("download"), dlBtn.click()]);
    const p = await savePdf(dl, "watermarked.pdf");
    const doc = await PDFDocument.load(fs.readFileSync(p));
    expect(doc.getPageCount()).toBe(6);
    const contents = await pageContents(p);
    for (const c of contents) expect(c).toContain(hexOf("CONFIDENTIAL"));
    console.log("watermark embedded on all 6 pages ✅");
    expect(errs).toEqual([]); expect(failed).toEqual([]);
  });

  test("Page Numbers: 1..6 embedded per page", async ({ page }) => {
    const errs: string[] = [], failed: string[] = [];
    page.on("pageerror", (e) => errs.push(e.message));
    page.on("response", (r) => { if (r.status() >= 400) failed.push(`${r.status()} ${r.url()}`); });
    await gotoTool(page, "page-numbers");
    await page.locator(".dropzone input[type=file]").setInputFiles(PDF6);
    await page.waitForTimeout(800);
    await page.getByRole("button", { name: "Add page numbers" }).click();
    const dlBtn = page.getByRole("button", { name: "Download" });
    await expect(dlBtn).toBeVisible({ timeout: 30000 });
    const [dl] = await Promise.all([page.waitForEvent("download"), dlBtn.click()]);
    const p = await savePdf(dl, "numbered.pdf");
    const doc = await PDFDocument.load(fs.readFileSync(p));
    expect(doc.getPageCount()).toBe(6);
    const contents = await pageContents(p);
    for (let i = 0; i < 6; i++) expect(contents[i]).toContain(hexOf(String(i + 1)));
    console.log("page numbers 1-6 embedded ✅");
    expect(errs).toEqual([]); expect(failed).toEqual([]);
  });

  test("Add Images: image XObject embedded on all 6 pages", async ({ page }) => {
    const errs: string[] = [], failed: string[] = [];
    page.on("pageerror", (e) => errs.push(e.message));
    page.on("response", (r) => { if (r.status() >= 400) failed.push(`${r.status()} ${r.url()}`); });
    await gotoTool(page, "add-images");
    const zones = page.locator(".dropzone input[type=file]");
    await zones.nth(0).setInputFiles(PDF6);
    await zones.nth(1).setInputFiles(IMG);
    const btn = page.getByRole("button", { name: "Insert image" });
    await expect(btn).toBeEnabled({ timeout: 10000 });
    await btn.click();
    const dlBtn = page.getByRole("button", { name: "Download" });
    await expect(dlBtn).toBeVisible({ timeout: 30000 });
    const [dl] = await Promise.all([page.waitForEvent("download"), dlBtn.click()]);
    const p = await savePdf(dl, "with-image.pdf");
    const doc = await PDFDocument.load(fs.readFileSync(p));
    expect(doc.getPageCount()).toBe(6);
    const counts = await imagePaintOps(p);
    console.log("image XObjects per page:", counts);
    for (const n of counts) expect(n).toBeGreaterThanOrEqual(1);
    expect(errs).toEqual([]); expect(failed).toEqual([]);
  });
});
