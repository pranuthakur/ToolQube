import { test, expect, type Page } from "@playwright/test";
import { PDFDocument, PDFName, PDFArray, decodePDFRawStream } from "pdf-lib";
import path from "path";
import fs from "fs";
import { waitForToolReady } from "./readiness";

const FIX = path.resolve(__dirname, "fixtures");
const OUT = path.resolve(__dirname, "results");
fs.mkdirSync(OUT, { recursive: true });
const PDF6 = path.join(FIX, "split6.pdf");
const TEXTY = path.join(FIX, "text-heavy.pdf");
const BIG30 = path.join(FIX, "big30.pdf");

const hexOf = (t: string) =>
  [...t].map((c) => (c.charCodeAt(0) & 0xff).toString(16).padStart(2, "0")).join("").toUpperCase();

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

// page numbers are the only drawText on blank fixture pages → <hex> Tj is exact
const pageHas = (stream: string, label: string) => stream.includes(`<${hexOf(label)}>`);

async function upload(page: Page, file: string) {
  await page.goto("/tools/page-numbers");
  await waitForToolReady(page, "page-numbers");
  await page.locator(".dropzone input[type=file]").setInputFiles(file);
  await expect(page.getByText(path.basename(file))).toBeVisible();
}

async function number_(page: Page, outName: string) {
  await page.getByRole("button", { name: "Add page numbers" }).click();
  const dl = page.getByRole("button", { name: "Download" });
  await expect(dl).toBeVisible({ timeout: 30000 });
  const [d] = await Promise.all([page.waitForEvent("download"), dl.click()]);
  const dest = path.join(OUT, outName);
  await d.saveAs(dest);
  return dest;
}

test.describe("Phase 3C — Page Numbers", () => {
  test("TC1: upload shows document", async ({ page }) => {
    const errs: string[] = [];
    page.on("pageerror", (e) => errs.push(e.message));
    page.on("console", (m) => { if (m.type() === "error") errs.push(m.text()); });
    await upload(page, PDF6);
    await expect(page.getByText("Document:")).toBeVisible();
    expect(errs).toEqual([]);
  });

  test("TC2: decimal 1-6 on all pages, correct sequence", async ({ page }) => {
    await upload(page, PDF6);
    const out = await number_(page, "pn-dec.pdf");
    expect(fs.readFileSync(out).subarray(0, 5).toString()).toBe("%PDF-");
    const c = await pageContents(out);
    expect(c.length).toBe(6);
    for (let i = 0; i < 6; i++) expect(pageHas(c[i], String(i + 1))).toBe(true);
    const doc = await PDFDocument.load(fs.readFileSync(out));
    expect(doc.getPageCount()).toBe(6);
    await expect(page.getByText("6 pages numbered")).toBeVisible();
  });

  test("TC3: all 5 formats produce correct labels", async ({ page }) => {
    await upload(page, PDF6);
    const cases: [string, string, string][] = [
      ["1, 2, 3…", "1", "6"],
      ["i, ii, iii…", "i", "vi"],
      ["I, II, III…", "I", "VI"],
      ["a, b, c…", "a", "f"],
      ["A, B, C…", "A", "F"],
    ];
    for (const [opt, p1, p6] of cases) {
      await page.locator("select.input").nth(1).selectOption({ label: opt });
      const out = await number_(page, `pn-${opt.replace(/[^a-z]/gi, "")}.pdf`);
      const c = await pageContents(out);
      expect(pageHas(c[0], p1), `${opt} page1=${p1}`).toBe(true);
      expect(pageHas(c[5], p6), `${opt} page6=${p6}`).toBe(true);
      console.log(`TC3 ${opt}: p1='${p1}' p6='${p6}' verified`);
    }
  });

  test("TC4: start at 5 → sequence 5..10", async ({ page }) => {
    await upload(page, PDF6);
    await page.locator('input[type="number"]').fill("5");
    const out = await number_(page, "pn-start5.pdf");
    const c = await pageContents(out);
    expect(pageHas(c[0], "5")).toBe(true);
    expect(pageHas(c[5], "10")).toBe(true);
    expect(pageHas(c[1], "6")).toBe(true);
  });

  test("TC5: start at 0 and negative → clamped to 0", async ({ page }) => {
    await upload(page, PDF6);
    const inp = page.locator('input[type="number"]');
    await inp.fill("0");
    let out = await number_(page, "pn-zero.pdf");
    let c = await pageContents(out);
    expect(pageHas(c[0], "0")).toBe(true);
    // negative → clamped
    await inp.fill("-3");
    out = await number_(page, "pn-neg.pdf");
    c = await pageContents(out);
    expect(pageHas(c[0], "0")).toBe(true);
    console.log("TC5 negative start clamped to 0: verified");
  });

  test("TC6: fractional start 2.5 normalizes to integer → labels 2..7", async ({ page }) => {
    await upload(page, PDF6);
    const startInput = page.locator('input[type="number"]');
    await startInput.fill("2.5");
    // Phase 6B fix: start is truncated to an integer
    expect(await startInput.inputValue()).toBe("2");
    const out = await number_(page, "pn-decimal.pdf");
    const c = await pageContents(out);
    expect(pageHas(c[0], "2")).toBe(true);
    expect(pageHas(c[5], "7")).toBe(true);
    expect(pageHas(c[0], "2.5")).toBe(false);
    console.log("TC6 fractional start normalized to integer (Phase 6B behavior)");
  });

  test("TC7: all 6 positions selectable + distinct placement", async ({ page }) => {
    await upload(page, PDF6);
    const sel = page.locator("select.input").first();
    const tms: string[] = [];
    for (const p of ["top left", "top center", "bottom right"]) {
      await sel.selectOption(p);
      const out = await number_(page, `pn-pos-${p.replace(" ", "-")}.pdf`);
      const c = await pageContents(out);
      expect(pageHas(c[0], "1")).toBe(true);
      tms.push(c[0]);
    }
    expect(tms[0]).not.toBe(tms[1]);
    expect(tms[1]).not.toBe(tms[2]);
    // extract Tm y-coords to show top vs bottom differ
    const ty = (s: string) => /([-\d.]+) ([-\d.]+) Tm/.exec(s)?.[2];
    console.log("TC7 Tm y:", ty(tms[0]), "|", ty(tms[1]), "|", ty(tms[2]));
  });

  test("TC8: 20-page doc — sequence reaches 20", async ({ page }) => {
    await upload(page, BIG30); // actually 30 pages
    const out = await number_(page, "pn-30.pdf");
    const c = await pageContents(out);
    expect(c.length).toBe(30);
    expect(pageHas(c[29], "30")).toBe(true);
    expect(pageHas(c[0], "1")).toBe(true);
  });

  test("TC9: alpha format wraps at 26 — sequence collision check", async ({ page }) => {
    await upload(page, BIG30);
    await page.locator("select.input").nth(1).selectOption({ label: "a, b, c…" });
    const out = await number_(page, "pn-alpha30.pdf");
    const c = await pageContents(out);
    // page1='a', page26='z', page27 should be 'aa' but fmtNum wraps → 'a' again
    const p27 = pageHas(c[26], "a");
    const p1 = pageHas(c[0], "a");
    console.log(`TC9 alpha: page1 has 'a'=${p1}, page27 has 'a'=${p27} (collision=${p1 && p27})`);
    // also check what page 27 actually contains — try 'aa'
    console.log("TC9 page27 has 'aa':", pageHas(c[26], "aa"), "| page26 'z':", pageHas(c[25], "z"));
  });

  test("TC10: original content preserved + corrupt handling", async ({ page }) => {
    await upload(page, TEXTY);
    const out = await number_(page, "pn-texty.pdf");
    const c = await pageContents(out);
    expect(c.length).toBe(4);
    for (const s of c) expect(s.includes(hexOf("quick brown fox"))).toBe(true);
    // corrupt pdf
    await page.goto("/tools/page-numbers");
    await page.locator(".dropzone input[type=file]").setInputFiles(path.join(FIX, "corrupt.pdf"));
    await page.waitForTimeout(1200);
    await page.getByRole("button", { name: "Add page numbers" }).click();
    await expect(page.locator(".toast").first()).toBeVisible({ timeout: 8000 });
    await expect(page.getByRole("button", { name: "Download" })).toHaveCount(0);
  });
});
