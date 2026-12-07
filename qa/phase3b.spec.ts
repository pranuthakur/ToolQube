import { test, expect, type Page } from "@playwright/test";
import { PDFDocument, PDFName, PDFArray, decodePDFRawStream } from "pdf-lib";
import path from "path";
import fs from "fs";

const FIX = path.resolve(__dirname, "fixtures");
const OUT = path.resolve(__dirname, "results");
fs.mkdirSync(OUT, { recursive: true });
const PDF6 = path.join(FIX, "split6.pdf");
const TEXTY = path.join(FIX, "text-heavy.pdf");

// pdf-lib hex-encodes text: "ABC" → <414243>. WinAnsi-compatible chars map 1:1 for our test strings.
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

const hasText = (stream: string, text: string) => stream.includes(hexOf(text));

async function upload(page: Page, file: string) {
  await page.goto("/tools/watermark-pdf");
  await page.locator(".dropzone input[type=file]").setInputFiles(file);
  await expect(page.getByText(path.basename(file))).toBeVisible();
}

async function stamp(page: Page, outName: string, text = "CONFIDENTIAL") {
  await page.locator("input.input").first().fill(text);
  const btn = page.getByRole("button", { name: "Add watermark" });
  await expect(btn).toBeEnabled();
  await btn.click();
  const dl = page.getByRole("button", { name: "Download" });
  await expect(dl).toBeVisible({ timeout: 30000 });
  const [d] = await Promise.all([page.waitForEvent("download"), dl.click()]);
  const dest = path.join(OUT, outName);
  await d.saveAs(dest);
  return dest;
}

test.describe("Phase 3B — Watermark PDF", () => {
  test("TC1: upload + empty/whitespace text disables button", async ({ page }) => {
    const errs: string[] = [];
    page.on("pageerror", (e) => errs.push(e.message));
    page.on("console", (m) => { if (m.type() === "error") errs.push(m.text()); });
    await upload(page, PDF6);
    await expect(page.getByText("Document:")).toBeVisible();
    // default text is prefilled → enabled; clearing disables
    await page.locator("input.input").first().fill("");
    await expect(page.getByRole("button", { name: "Add watermark" })).toBeDisabled();
    await page.locator("input.input").first().fill("   ");
    await expect(page.getByRole("button", { name: "Add watermark" })).toBeDisabled();
    expect(errs).toEqual([]);
  });

  test("TC2: watermark on all 6 pages", async ({ page }) => {
    await upload(page, PDF6);
    const out = await stamp(page, "wm-basic.pdf");
    expect(fs.readFileSync(out).subarray(0, 5).toString()).toBe("%PDF-");
    const contents = await pageContents(out);
    expect(contents.length).toBe(6);
    for (const c of contents) expect(hasText(c, "CONFIDENTIAL")).toBe(true);
    const doc = await PDFDocument.load(fs.readFileSync(out));
    expect(doc.getPageCount()).toBe(6);
    await expect(page.getByText("6 pages stamped")).toBeVisible();
  });

  test("TC3: positions produce different placements", async ({ page }) => {
    await upload(page, PDF6);
    const streams: string[] = [];
    for (const pos of ["top left", "center", "bottom right"]) {
      await page.getByRole("button", { name: pos, exact: true }).click();
      const out = await stamp(page, `wm-${pos.replace(" ", "-")}.pdf`);
      const c = await pageContents(out);
      streams.push(c[0]);
      expect(hasText(c[0], "CONFIDENTIAL")).toBe(true);
    }
    expect(streams[0]).not.toBe(streams[1]);
    expect(streams[1]).not.toBe(streams[2]);
    // extract Tm coords to confirm different positions
    const tm = (s: string) => /([-\d.]+) ([-\d.]+) Tm/.exec(s)?.slice(1).join(",");
    console.log("TC3 Tm coords:", tm(streams[0]), "|", tm(streams[1]), "|", tm(streams[2]));
  });

  test("TC4: rotation + opacity + size applied", async ({ page }) => {
    await upload(page, PDF6);
    await page.locator('input[type="range"]').nth(1).fill("45");   // rotation
    await page.locator('input[type="range"]').nth(0).fill("0.8");  // opacity
    await page.locator("select.input").selectOption("110");         // XL
    const out = await stamp(page, "wm-rot.pdf");
    const c = await pageContents(out);
    expect(hasText(c[0], "CONFIDENTIAL")).toBe(true);
    // rotation → cm/Tm matrix with ~0.707; opacity → /GS ExtGState gs op
    expect(c[0]).toMatch(/0\.7\d+/);
    expect(c[0]).toContain(" gs");
    const doc = await PDFDocument.load(fs.readFileSync(out));
    expect(doc.getPageCount()).toBe(6);
    console.log("TC4 watermark ops snippet:", c[0].match(/q\n[^Q]*Q/gs)?.[0]?.slice(0, 400));
  });

  test("TC5: original page content preserved", async ({ page }) => {
    await upload(page, TEXTY);
    const out = await stamp(page, "wm-texty.pdf");
    const contents = await pageContents(out);
    expect(contents.length).toBe(4);
    for (const c of contents) {
      expect(hasText(c, "CONFIDENTIAL")).toBe(true);
      expect(hasText(c, "quick brown fox")).toBe(true); // original ops intact
    }
  });

  test("TC6: long watermark text", async ({ page }) => {
    await upload(page, PDF6);
    const long = "DRAFT - DO NOT DISTRIBUTE - PROPERTY OF PDFNOVA - ".repeat(3);
    const out = await stamp(page, "wm-long.pdf", long);
    const c = await pageContents(out);
    expect(hasText(c[0], "DO NOT DISTRIBUTE")).toBe(true);
  });

  test("TC7: special characters", async ({ page }) => {
    await upload(page, PDF6);
    const out = await stamp(page, "wm-special.pdf", "Draft-2024/CONFIDENTIAL! (v2)");
    const c = await pageContents(out);
    expect(hasText(c[0], "CONFIDENTIAL")).toBe(true);
  });

  test("TC8: Unicode text — observed behavior", async ({ page }) => {
    await upload(page, PDF6);
    await page.locator("input.input").first().fill("Café Naïve");
    await page.getByRole("button", { name: "Add watermark" }).click();
    await page.waitForTimeout(3000);
    const toasts = await page.locator(".toast").allInnerTexts();
    const dl = await page.getByRole("button", { name: "Download" }).count();
    console.log("TC8 unicode: toasts=", toasts, "download=", dl);
    if (dl) {
      const out = "C:\\Users\\Jatin Thakur\\Downloads\\PDFNOVA\\qa\\results\\wm-unicode.pdf";
      const d = page.getByRole("button", { name: "Download" });
      const [x] = await Promise.all([page.waitForEvent("download"), d.click()]);
      await x.saveAs(out);
      const c = await pageContents(out);
      console.log("TC8 unicode stream has Café-hex:", hasText(c[0], "Café"));
    }
  });

  test("TC9: corrupt PDF — graceful failure", async ({ page }) => {
    await page.goto("/tools/watermark-pdf");
    await page.locator(".dropzone input[type=file]").setInputFiles(path.join(FIX, "corrupt.pdf"));
    await page.waitForTimeout(1200);
    await page.locator("input.input").first().fill("TEST");
    await page.getByRole("button", { name: "Add watermark" }).click();
    await expect(page.locator(".toast").first()).toBeVisible({ timeout: 8000 });
    await expect(page.getByRole("button", { name: "Download" })).toHaveCount(0);
  });

  test("TC10: re-process same file + upload new file", async ({ page }) => {
    await upload(page, PDF6);
    await stamp(page, "wm-r1.pdf");
    const out2 = await stamp(page, "wm-r2.pdf", "SECOND PASS");
    let c = await pageContents(out2);
    expect(hasText(c[0], "SECOND PASS")).toBe(true);
    await page.locator(".dropzone input[type=file]").setInputFiles(TEXTY);
    await expect(page.getByText("text-heavy.pdf")).toBeVisible();
    const out3 = await stamp(page, "wm-r3.pdf", "NEW DOC");
    c = await pageContents(out3);
    expect(c.length).toBe(4);
    expect(hasText(c[0], "NEW DOC")).toBe(true);
  });
});
