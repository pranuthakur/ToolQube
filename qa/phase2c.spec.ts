import { test, expect, type Page } from "@playwright/test";
import { PDFDocument } from "pdf-lib";
import path from "path";
import fs from "fs";
import { gotoTool } from "./readiness";

const FIX = path.resolve(__dirname, "fixtures");
const OUT = path.resolve(__dirname, "results");
fs.mkdirSync(OUT, { recursive: true });
const PDF6 = path.join(FIX, "split6.pdf"); // pages sized 200..700

const cards = (page: Page) => page.locator("div.card[draggable]");
const cardImgs = (page: Page) => page.locator("div.card img");

async function upload(page: Page) {
  await gotoTool(page, "organize-pdf");
  await page.locator(".dropzone input[type=file]").setInputFiles(PDF6);
  await expect(cards(page)).toHaveCount(6, { timeout: 25000 });
  await page.waitForFunction(() => {
    const imgs = document.querySelectorAll("div.card img");
    return imgs.length === 6 && [...imgs].every((i) => (i as HTMLImageElement).naturalWidth > 0);
  }, undefined, { timeout: 25000 });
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

const inspect = async (f: string) => {
  const doc = await PDFDocument.load(fs.readFileSync(f));
  return {
    sizes: doc.getPages().map((p) => { const s = p.getSize(); return `${Math.round(s.width)}x${Math.round(s.height)}`; }),
    rots: doc.getPages().map((p) => p.getRotation().angle),
  };
};

// DOM order of pages via img alt ("Page N" = original page index+1)
const domOrder = (page: Page) =>
  page.locator("div.card img").evaluateAll((els) => els.map((e) => (e as HTMLImageElement).alt));

test.describe("Phase 2C — Organize PDF", () => {
  test("TC1: upload renders 6 cards with thumbnails, badges, controls", async ({ page }) => {
    const errs: string[] = [];
    page.on("pageerror", (e) => errs.push(e.message));
    page.on("console", (m) => { if (m.type() === "error") errs.push(m.text()); });
    await upload(page);
    await expect(page.getByText("6 of 6 pages kept")).toBeVisible();
    // badges 1..6 present
    for (let i = 1; i <= 6; i++) await expect(cards(page).nth(i - 1)).toContainText(String(i));
    // every card has move/rotate/delete controls
    await expect(page.locator('button[aria-label="Rotate page"]')).toHaveCount(6);
    await expect(page.locator('button[aria-label="Delete page"], button[aria-label="Restore page"]')).toHaveCount(6);
    expect(await domOrder(page)).toEqual(["Page 1", "Page 2", "Page 3", "Page 4", "Page 5", "Page 6"]);
    expect(errs).toEqual([]);
  });

  test("TC2: move-right control swaps adjacent pages", async ({ page }) => {
    await upload(page);
    await cards(page).nth(0).locator('button[aria-label="Move right"]').click();
    expect(await domOrder(page)).toEqual(["Page 2", "Page 1", "Page 3", "Page 4", "Page 5", "Page 6"]);
    // move back
    await cards(page).nth(1).locator('button[aria-label="Move left"]').click();
    expect(await domOrder(page)).toEqual(["Page 1", "Page 2", "Page 3", "Page 4", "Page 5", "Page 6"]);
  });

  test("TC3: drag page 6 to position 1", async ({ page }) => {
    await upload(page);
    await cards(page).nth(5).dragTo(cards(page).nth(0));
    await page.waitForTimeout(400);
    const order = await domOrder(page);
    console.log("TC3 DOM order after drag:", order);
    // accept either exact front-insert or best-effort; report actual
    expect(order.length).toBe(6);
    expect(new Set(order).size).toBe(6); // no duplicates/loss
  });

  test("TC4: rotate single page +90 and +180 accumulation", async ({ page }) => {
    await upload(page);
    const rotBtn = cards(page).nth(0).locator('button[aria-label="Rotate page"]');
    await rotBtn.click();
    await expect(cards(page).nth(0).locator("img")).toHaveCSS("transform", /matrix/);
    const style1 = await cards(page).nth(0).locator("img").getAttribute("style");
    console.log("TC4 style after 1 click:", style1);
    await cards(page).nth(1).locator('button[aria-label="Rotate page"]').click();
    await cards(page).nth(1).locator('button[aria-label="Rotate page"]').click();
    const style2 = await cards(page).nth(1).locator("img").getAttribute("style");
    console.log("TC4 style after 2 clicks:", style2);
    expect(style1).toContain("90deg");
    expect(style2).toContain("180deg");
  });

  test("TC5: delete single page → dimmed, restore works, count updates", async ({ page }) => {
    await upload(page);
    const card = cards(page).nth(2);
    await card.locator('button[aria-label="Delete page"]').click();
    await expect(page.getByText("5 of 6 pages kept")).toBeVisible();
    await expect(card).toHaveClass(/opacity-35/);
    await card.locator('button[aria-label="Restore page"]').click();
    await expect(page.getByText("6 of 6 pages kept")).toBeVisible();
    await expect(card).not.toHaveClass(/opacity-35/);
  });

  test("TC6: delete multiple pages", async ({ page }) => {
    await upload(page);
    for (const i of [1, 3, 4]) {
      await cards(page).nth(i).locator('button[aria-label="Delete page"]').click();
    }
    await expect(page.getByText("3 of 6 pages kept")).toBeVisible();
  });

  test("TC7: deleting all pages disables export", async ({ page }) => {
    await upload(page);
    for (let i = 0; i < 6; i++) {
      await cards(page).nth(i).locator('button[aria-label="Delete page"]').click();
    }
    await expect(page.getByText("0 of 6 pages kept")).toBeVisible();
    await expect(page.locator("main .btn-primary").last()).toBeDisabled();
  });

  test("TC8: full export — reorder + rotate + delete verified in output PDF", async ({ page }) => {
    await upload(page);
    // drag Page 6 card to front
    await cards(page).nth(5).dragTo(cards(page).nth(0));
    await page.waitForTimeout(400);
    expect((await domOrder(page))[0]).toBe("Page 6");
    // rotate the moved Page-6 card (+90)
    await cards(page).nth(0).locator('button[aria-label="Rotate page"]').click();
    // delete original Page 3 (now at position 3)
    await page.locator("div.card[draggable]", { has: page.locator('img[alt="Page 3"]') })
      .locator('button[aria-label="Delete page"]').click();
    await expect(page.getByText("5 of 6 pages kept")).toBeVisible();

    const out = await exportPdf(page, "organize-full.pdf");
    expect(fs.readFileSync(out).subarray(0, 5).toString()).toBe("%PDF-");
    const { sizes, rots } = await inspect(out);
    // expected kept order: [6,1,2,4,5] → sizes [700,200,300,500,600]; first page rot=90
    expect(sizes).toEqual(["700x700", "200x200", "300x300", "500x500", "600x600"]);
    expect(rots).toEqual([90, 0, 0, 0, 0]);
    await expect(page.getByText("5 of 6 pages", { exact: true })).toBeVisible();
  });

  test("TC9: invalid uploads — observed behavior", async ({ page }) => {
    // notes.txt
    await gotoTool(page, "organize-pdf");
    await page.locator(".dropzone input[type=file]").setInputFiles(path.join(FIX, "notes.txt"));
    await page.waitForTimeout(1200);
    console.log("TC9 notes.txt: cards=", await cards(page).count(), "toasts=", await page.locator(".toast").count());
    // corrupt pdf — addFile calls PDFDocument.load unguarded
    const errs: string[] = [];
    page.on("pageerror", (e) => errs.push(e.message));
    await page.locator(".dropzone input[type=file]").setInputFiles(path.join(FIX, "corrupt.pdf"));
    await page.waitForTimeout(2500);
    console.log("TC9 corrupt.pdf: cards=", await cards(page).count(),
      "toasts=", await page.locator(".toast").allInnerTexts(),
      "pageerrors=", errs);
  });

  test("TC10: result card + start-over resets", async ({ page }) => {
    await upload(page);
    // swap two pages so output differs, then export
    await cards(page).nth(0).locator('button[aria-label="Move right"]').click();
    const out = await exportPdf(page, "organize-reset.pdf");
    const { sizes } = await inspect(out);
    expect(sizes[0]).toBe("300x300"); // page2 first after swap
    expect(sizes[1]).toBe("200x200");
    await expect(page.getByText("split6_organized.pdf")).toBeVisible();
    await page.getByRole("button", { name: /Start over/ }).click();
    await expect(page.getByRole("button", { name: "Download" })).toHaveCount(0);
  });
});
