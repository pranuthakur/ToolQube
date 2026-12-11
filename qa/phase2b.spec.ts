import { test, expect, type Page } from "@playwright/test";
import { PDFDocument } from "pdf-lib";
import JSZip from "jszip";
import path from "path";
import fs from "fs";

const FIX = path.resolve(__dirname, "fixtures");
const OUT = path.resolve(__dirname, "results");
fs.mkdirSync(OUT, { recursive: true });

const PDF6 = path.join(FIX, "split6.pdf"); // 6 pages: 200,300,400,500,600,700 sq

async function pageSizes(buf: Buffer | Uint8Array | string) {
  const data = typeof buf === "string" ? fs.readFileSync(buf) : buf;
  const doc = await PDFDocument.load(data);
  return doc.getPages().map((p) => {
    const s = p.getSize();
    return `${Math.round(s.width)}x${Math.round(s.height)}`;
  });
}

function watch(page: Page) {
  const errs: string[] = [];
  page.on("pageerror", (e) => errs.push("pageerror: " + e.message));
  page.on("console", (m) => { if (m.type() === "error") errs.push("console: " + m.text()); });
  return errs;
}

async function upload(page: Page, file: string) {
  await page.goto("/tools/split-pdf");
  await page.locator(".dropzone input[type=file]").setInputFiles(file);
}

async function waitThumbs(page: Page, n = 6) {
  await expect(page.locator(".page-thumb")).toHaveCount(n, { timeout: 20000 });
  // wait until all thumbnails have rendered images
  await page.waitForFunction((count) => {
    const imgs = document.querySelectorAll(".page-thumb img");
    return imgs.length === count && [...imgs].every((i) => (i as HTMLImageElement).naturalWidth > 0);
  }, n, { timeout: 20000 });
}

async function extract(page: Page, outName: string) {
  const btn = page.getByRole("button", { name: /Extract pages|Split all pages/ });
  await expect(btn).toBeEnabled();
  await btn.click();
  const dl = page.getByRole("button", { name: "Download" });
  await expect(dl).toBeVisible({ timeout: 30000 });
  const [download] = await Promise.all([
    page.waitForEvent("download", { timeout: 15000 }),
    dl.click(),
  ]);
  const dest = path.join(OUT, outName);
  await download.saveAs(dest);
  return dest;
}

test.describe("Phase 2B — Split PDF", () => {
  test("TC1: upload 6-page PDF — name, page count, thumbnails render", async ({ page }) => {
    const errs = watch(page);
    await upload(page, PDF6);
    await expect(page.getByText("split6.pdf")).toBeVisible();
    await expect(page.getByText("6 pages")).toBeVisible();
    await waitThumbs(page, 6);
    expect(errs).toEqual([]);
  });

  test("TC2: range 1-2 extracts correct pages", async ({ page }) => {
    await upload(page, PDF6);
    await waitThumbs(page, 6);
    const nums = page.locator('input[type="number"]');
    await nums.nth(0).fill("1");
    await nums.nth(1).fill("2");
    const out = await extract(page, "split_p1-2.pdf");
    expect(fs.readFileSync(out).subarray(0, 5).toString()).toBe("%PDF-");
    expect(await pageSizes(out)).toEqual(["200x200", "300x300"]);
    await expect(page.getByText("split6_p1-2.pdf")).toBeVisible();
    await expect(page.getByText("2 page(s)")).toBeVisible();
  });

  test("TC3: range beyond doc length clamps silently (4-99 → pages 4-6)", async ({ page }) => {
    await upload(page, PDF6);
    await waitThumbs(page, 6);
    const nums = page.locator('input[type="number"]');
    await nums.nth(0).fill("4");
    await nums.nth(1).fill("99");
    const out = await extract(page, "split_p4-99.pdf");
    expect(await pageSizes(out)).toEqual(["500x500", "600x600", "700x700"]);
    console.log("TC3 OBSERVED: to=99 silently clamped to 6 pages; output name split6_p4-99.pdf");
  });

  test("TC4: reversed range 5-2 disables action button", async ({ page }) => {
    await upload(page, PDF6);
    await waitThumbs(page, 6);
    const nums = page.locator('input[type="number"]');
    await nums.nth(0).fill("5");
    await nums.nth(1).fill("2");
    await expect(page.getByRole("button", { name: "Extract pages" })).toBeDisabled();
  });

  test("TC5: zero/empty range fails gracefully with toast", async ({ page }) => {
    await upload(page, PDF6);
    await waitThumbs(page, 6);
    const nums = page.locator('input[type="number"]');
    await nums.nth(0).fill("0");
    await nums.nth(1).fill("2");
    await page.getByRole("button", { name: "Extract pages" }).click();
    await expect(page.locator(".toast").first()).toBeVisible({ timeout: 8000 });
    await expect(page.getByText("toolqube").and(page.getByText("_p"))).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Download" })).toHaveCount(0);
  });

  test("TC6: range fully beyond document → error, no output", async ({ page }) => {
    await upload(page, PDF6);
    await waitThumbs(page, 6);
    const nums = page.locator('input[type="number"]');
    await nums.nth(0).fill("7");
    await nums.nth(1).fill("9");
    await page.getByRole("button", { name: "Extract pages" }).click();
    await expect(page.locator(".toast").first()).toBeVisible({ timeout: 8000 });
    await expect(page.getByRole("button", { name: "Download" })).toHaveCount(0);
  });

  test("TC7: selected-pages mode extracts clicked pages in order", async ({ page }) => {
    await upload(page, PDF6);
    await waitThumbs(page, 6);
    // click pages 1, 3, 5 (indices 0, 2, 4)
    for (const i of [0, 2, 4]) await page.locator(".page-thumb").nth(i).click();
    await page.getByRole("button", { name: /Selected \(3\)/ }).click();
    const out = await extract(page, "split_selected.pdf");
    expect(await pageSizes(out)).toEqual(["200x200", "400x400", "600x600"]);
  });

  test("TC8: every-page mode produces ZIP with 6 valid single-page PDFs", async ({ page }) => {
    const errs = watch(page);
    await upload(page, PDF6);
    await waitThumbs(page, 6);
    await page.getByRole("button", { name: /Every page/ }).click();
    const out = await extract(page, "split_all.zip");
    expect(out.endsWith(".zip")).toBe(true);

    const zip = await JSZip.loadAsync(fs.readFileSync(out));
    const names = Object.keys(zip.files).sort();
    expect(names).toEqual([
      "split6_page-001.pdf", "split6_page-002.pdf", "split6_page-003.pdf",
      "split6_page-004.pdf", "split6_page-005.pdf", "split6_page-006.pdf",
    ]);
    const expected = ["200x200", "300x300", "400x400", "500x500", "600x600", "700x700"];
    for (let i = 0; i < 6; i++) {
      const buf = await zip.files[names[i]].async("nodebuffer");
      expect(buf.subarray(0, 5).toString()).toBe("%PDF-");
      expect(await pageSizes(buf)).toEqual([expected[i]]);
    }
    await expect(page.getByText("6 separate PDFs")).toBeVisible();
    expect(errs).toEqual([]);
  });

  test("TC9: TXT renamed .pdf — observed behavior", async ({ page }) => {
    await page.goto("/tools/split-pdf");
    await page.locator(".dropzone input[type=file]").setInputFiles(path.join(FIX, "fake.pdf"));
    await page.waitForTimeout(2500);
    const fileShown = await page.getByText("fake.pdf").count();
    const thumbs = await page.locator(".page-thumb").count();
    const btnEnabled = await page.getByRole("button", { name: "Extract pages" }).isEnabled();
    console.log(`TC9 OBSERVED: fileShown=${fileShown > 0}, thumbs=${thumbs}, extractEnabled=${btnEnabled}`);
    if (btnEnabled) {
      await page.getByRole("button", { name: "Extract pages" }).click();
      await page.waitForTimeout(2500);
      console.log(`TC9 OBSERVED: after click toasts=${await page.locator(".toast").count()}, downloadBtn=${await page.getByRole("button", { name: "Download" }).count()}`);
      await expect(page.getByRole("button", { name: "Download" })).toHaveCount(0);
    }
  });

  test("TC10: corrupt PDF — graceful failure", async ({ page }) => {
    await page.goto("/tools/split-pdf");
    await page.locator(".dropzone input[type=file]").setInputFiles(path.join(FIX, "corrupt.pdf"));
    await page.waitForTimeout(2000);
    const btn = page.getByRole("button", { name: "Extract pages" });
    if (await btn.isEnabled()) {
      await btn.click();
      await expect(page.locator(".toast").first()).toBeVisible({ timeout: 8000 });
      await expect(page.getByRole("button", { name: "Download" })).toHaveCount(0);
    } else {
      console.log("TC10 OBSERVED: extract button disabled for corrupt PDF");
    }
  });

  test("TC11: remove file resets the tool", async ({ page }) => {
    await upload(page, PDF6);
    await waitThumbs(page, 6);
    await page.getByRole("button", { name: "Remove" }).click();
    await expect(page.getByText("split6.pdf")).toHaveCount(0);
    await expect(page.locator(".page-thumb")).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Extract pages" })).toBeDisabled();
  });

  test("TC12: notes.txt rejected (document feedback)", async ({ page }) => {
    await page.goto("/tools/split-pdf");
    await page.locator(".dropzone input[type=file]").setInputFiles(path.join(FIX, "notes.txt"));
    await page.waitForTimeout(1500);
    await expect(page.getByText("split6.pdf")).toHaveCount(0);
    await expect(page.getByText("notes.txt")).toHaveCount(0);
    console.log(`TC12 OBSERVED: toasts=${await page.locator(".toast").count()} (0 = silent rejection)`);
  });
});
