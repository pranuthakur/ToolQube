import { test, expect, type Page } from "@playwright/test";
import { PDFDocument, PDFName, PDFArray, decodePDFRawStream } from "pdf-lib";
import path from "path";
import fs from "fs";
import { gotoTool } from "./readiness";

const FIX = path.resolve(__dirname, "fixtures");
const OUT = path.resolve(__dirname, "results");
fs.mkdirSync(OUT, { recursive: true });
const PDF6 = path.join(FIX, "split6.pdf");
const PDF703 = path.join(FIX, "pdf703.pdf");
const CORRUPT = path.join(FIX, "corrupt.pdf");
const EMPTY = path.join(FIX, "empty.pdf");
const TRUNC = path.join(FIX, "trunc.pdf");
const TXT = path.join(FIX, "notes.txt");
const JPG = path.join(FIX, "photo.jpg");
const PNG = path.join(FIX, "photo.png");
const WEBP = path.join(FIX, "photo.webp");
const BADJPG = path.join(FIX, "bad.jpg");
const CORRUPTJPG = path.join(FIX, "corrupt.jpg");

const hexOf = (t: string) => [...t].map((c) => (c.charCodeAt(0) & 0xff).toString(16).padStart(2, "0")).join("").toUpperCase();

async function labels703(pdfPath: string): Promise<string[]> {
  const doc = await PDFDocument.load(fs.readFileSync(pdfPath));
  const out: string[] = [];
  for (const page of doc.getPages()) {
    const c = page.node.get(PDFName.of("Contents"));
    const refs = c instanceof PDFArray ? c.asArray() : [c];
    let s = "";
    for (const r of refs) {
      const st = doc.context.lookup(r);
      if (st && typeof (st as any).getContents === "function")
        s += Buffer.from(decodePDFRawStream(st as any).decode()).toString("latin1");
    }
    // find <hex> Tj and decode
    const m = s.match(/<([0-9A-Fa-f]+)>\s*Tj/);
    out.push(m ? Buffer.from(m[1], "hex").toString("latin1") : "?");
  }
  return out;
}

async function download(page: Page, btn = "Download", timeout = 90000) {
  const dl = page.getByRole("button", { name: btn });
  await expect(dl).toBeVisible({ timeout });
  const [d] = await Promise.all([page.waitForEvent("download"), dl.click()]);
  const dest = path.join(OUT, `fix6b-${Date.now()}-${Math.random().toString(36).slice(2, 6)}.pdf`);
  await d.saveAs(dest);
  return dest;
}

test.describe("Fix1 — Organize corrupt PDF", () => {
  for (const [name, file] of [["corrupt", CORRUPT], ["empty", EMPTY]] as const) {
    test(`${name} .pdf → toast, no file added, no pageerror`, async ({ page }) => {
      const errs: string[] = [];
      page.on("pageerror", (e) => errs.push(e.message));
      await gotoTool(page, "organize-pdf");
      await page.locator(".dropzone input[type=file]").first().setInputFiles(file);
      await expect(page.locator(".toast").first()).toBeVisible({ timeout: 5000 });
      await expect(page.getByText("Couldn't read that PDF")).toBeVisible();
      await expect(page.getByText(/of \d+ pages kept/)).toHaveCount(0);
      expect(errs).toEqual([]);
    });
  }
  test("truncated .pdf — pdf-lib tolerates it, loads without error", async ({ page }) => {
    const errs: string[] = [];
    page.on("pageerror", (e) => errs.push(e.message));
    await gotoTool(page, "organize-pdf");
    await page.locator(".dropzone input[type=file]").first().setInputFiles(TRUNC);
    // verified: PDFDocument.load succeeds on this truncation → file loads, no crash
    await expect(page.getByText(/of 6 pages kept/)).toBeVisible({ timeout: 10000 });
    expect(errs).toEqual([]);
  });
  test("valid PDF still loads", async ({ page }) => {
    await gotoTool(page, "organize-pdf");
    await page.locator(".dropzone input[type=file]").first().setInputFiles(PDF6);
    await expect(page.getByText(/of 6 pages kept/)).toBeVisible({ timeout: 15000 });
    await expect(page.locator("img[alt^='Page']").first()).toBeVisible({ timeout: 20000 });
  });
});

test.describe("Fix2 — Add Images corrupt image", () => {
  for (const [name, file] of [["corrupt jpg", BADJPG], ["corrupt jpg2", CORRUPTJPG]] as const) {
    test(`${name} → toast, no pageerror, image not staged`, async ({ page }) => {
      const errs: string[] = [];
      page.on("pageerror", (e) => errs.push(e.message));
      await gotoTool(page, "add-images");
      const zones = page.locator(".dropzone input[type=file]");
      await zones.nth(0).setInputFiles(PDF6);
      await zones.nth(1).setInputFiles(file);
      await expect(page.locator(".toast").first()).toBeVisible({ timeout: 5000 });
      await expect(page.getByText(/Couldn't read that image|unsupported/)).toBeVisible();
      await expect(page.getByRole("button", { name: "Insert image" })).toBeDisabled();
      expect(errs).toEqual([]);
    });
  }
  test("valid JPG + PNG still work", async ({ page }) => {
    await gotoTool(page, "add-images");
    const zones = page.locator(".dropzone input[type=file]");
    await zones.nth(0).setInputFiles(PDF6);
    await zones.nth(1).setInputFiles(JPG);
    await expect(page.getByText(/photo\.jpg · 300×200/)).toBeVisible();
    await zones.nth(1).setInputFiles(PNG);
    await expect(page.getByText(/photo\.png · 200×200/)).toBeVisible();
  });
});

test.describe("Fix3 — alpha numbering >26 + fractional start", () => {
  test("703-page PDF: a..z, aa..az, ba, zz, aaa verified in content", async ({ page }) => {
    test.setTimeout(180000);
    await page.goto("/tools/page-numbers");
    await page.locator(".dropzone input[type=file]").first().setInputFiles(PDF703);
    await page.waitForTimeout(1000);
    await page.locator("select").nth(1).selectOption("lower-alpha");
    await page.getByRole("button", { name: "Add page numbers" }).click();
    const out = await download(page, "Download", 150000);
    const labs = await labels703(out);
    expect(labs.length).toBe(703);
    const pick = (n: number) => labs[n - 1];
    expect([pick(1), pick(26), pick(27), pick(28), pick(52), pick(53), pick(702), pick(703)])
      .toEqual(["a", "z", "aa", "ab", "az", "ba", "zz", "aaa"]);
    // spot-check uniqueness around boundary
    expect(pick(27)).not.toBe(pick(1));
  });

  test("upper-alpha also Excel-style", async ({ page }) => {
    test.setTimeout(180000);
    await page.goto("/tools/page-numbers");
    await page.locator(".dropzone input[type=file]").first().setInputFiles(PDF703);
    await page.waitForTimeout(1000);
    await page.locator("select").nth(1).selectOption("upper-alpha");
    await page.getByRole("button", { name: "Add page numbers" }).click();
    const out = await download(page, "Download", 150000);
    const labs = await labels703(out);
    expect([labs[0], labs[25], labs[26], labs[702]]).toEqual(["A", "Z", "AA", "AAA"]);
  });

  test("fractional start normalized to integer", async ({ page }) => {
    await page.goto("/tools/page-numbers");
    await page.locator(".dropzone input[type=file]").first().setInputFiles(PDF6);
    await page.waitForTimeout(800);
    const startInput = page.locator('input[type="number"]');
    await startInput.fill("2.5");
    await page.waitForTimeout(200);
    expect(await startInput.inputValue()).toBe("2");
    await startInput.fill("0");
    expect(await startInput.inputValue()).toBe("0");
    await startInput.fill("7");
    expect(await startInput.inputValue()).toBe("7");
  });
});

test.describe("Fix4 — WEBP handling", () => {
  test("jpg-to-pdf: WEBP-only converts to valid PDF", async ({ page }) => {
    await gotoTool(page, "jpg-to-pdf");
    const input = page.locator(".dropzone input[type=file]").first();
    await expect(input).toHaveAttribute("data-upload-ready", "true");
    await input.setInputFiles(WEBP);
    await expect(page.getByText("photo.webp")).toBeVisible({ timeout: 5000 });
    const convert = page.getByRole("button", { name: "Convert to PDF" });
    await expect(convert).toBeEnabled();
    await convert.click();
    const out = await download(page);
    const doc = await PDFDocument.load(fs.readFileSync(out));
    expect(doc.getPageCount()).toBe(1);
  });

  test("jpg-to-pdf: mixed JPG+PNG+WEBP all included", async ({ page }) => {
    await gotoTool(page, "jpg-to-pdf");
    const input = page.locator(".dropzone input[type=file]").first();
    await expect(input).toHaveAttribute("data-upload-ready", "true");
    await input.setInputFiles([JPG, PNG, WEBP]);
    await expect(page.getByText("photo.jpg")).toBeVisible();
    await expect(page.getByText("photo.png")).toBeVisible();
    await expect(page.getByText("photo.webp")).toBeVisible();
    const convert = page.getByRole("button", { name: "Convert to PDF" });
    await expect(convert).toBeEnabled();
    await convert.click();
    const out = await download(page);
    const doc = await PDFDocument.load(fs.readFileSync(out));
    expect(doc.getPageCount()).toBe(3);
  });

  test("add-images: WEBP visibly rejected", async ({ page }) => {
    await gotoTool(page, "add-images");
    const input = page.locator(".dropzone input[type=file]").nth(1);
    await expect(input).toHaveAttribute("data-upload-ready", "true");
    await input.setInputFiles(WEBP);
    await expect(page.locator(".toast").first()).toBeVisible({ timeout: 5000 });
    await expect(page.getByText(/unsupported|WebP/i)).toBeVisible();
  });
});

test.describe("Fix5 — silent wrong-type rejection", () => {
  const routes: [string, number][] = [
    ["/tools/merge-pdf", 0], ["/tools/split-pdf", 0], ["/tools/pdf-to-jpg", 0],
    ["/tools/jpg-to-pdf", 0], ["/tools/image-to-pdf", 0], ["/tools/watermark-pdf", 0],
    ["/tools/add-images", 1],
  ];
  for (const [route, idx] of routes) {
    test(`${route} .txt → error toast`, async ({ page }) => {
      await gotoTool(page, route.slice("/tools/".length));
      await page.locator(".dropzone input[type=file]").nth(idx).setInputFiles(TXT);
      await expect(page.locator(".toast").first()).toBeVisible({ timeout: 5000 });
      await expect(page.getByText(/unsupported|skipped/i)).toBeVisible();
    });
  }
  test("merge: valid multi-file upload unaffected", async ({ page }) => {
    await gotoTool(page, "merge-pdf");
    await page.locator(".dropzone input[type=file]").first().setInputFiles([path.join(FIX, "merge-a.pdf"), path.join(FIX, "merge-b.pdf")]);
    await expect(page.getByText("merge-a.pdf")).toBeVisible();
    await expect(page.getByText("merge-b.pdf")).toBeVisible();
    await expect(page.getByRole("button", { name: "Merge PDFs", exact: true })).toBeEnabled();
  });
});

test.describe("Fix6 — split filename after clamping", () => {
  test("range 4-99 on 6-page PDF → filename p4-6, 3 pages", async ({ page }) => {
    await gotoTool(page, "split-pdf");
    await page.locator(".dropzone input[type=file]").first().setInputFiles(PDF6);
    await expect(page.locator(".page-thumb").first()).toBeVisible({ timeout: 15000 });
    const nums = page.locator('input[type="number"]');
    await nums.nth(0).fill("4");
    await nums.nth(1).fill("99");
    await page.getByRole("button", { name: "Extract pages", exact: true }).click();
    const dl = page.getByRole("button", { name: "Download" });
    await expect(dl).toBeVisible({ timeout: 20000 });
    // capture suggested filename via download event
    const [d] = await Promise.all([page.waitForEvent("download"), dl.click()]);
    console.log("download filename:", d.suggestedFilename());
    expect(d.suggestedFilename()).toContain("p4-6");
    expect(d.suggestedFilename()).not.toContain("99");
    const dest = path.join(OUT, "fix6b-split-clamp.pdf");
    await d.saveAs(dest);
    const doc = await PDFDocument.load(fs.readFileSync(dest));
    expect(doc.getPageCount()).toBe(3);
  });
});
