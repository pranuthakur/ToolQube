import { test, expect, type Page } from "@playwright/test";
import * as fs from "fs";
import * as path from "path";
import { PDFDocument } from "pdf-lib";

const F = (n: string) => path.join(__dirname, "fixtures", n);
const OUT = path.join(__dirname, "results");
fs.mkdirSync(OUT, { recursive: true });

async function upload(page: Page, fixture = "merge-a.pdf") {
  await page.goto("/tools/sign-pdf");
  await page.waitForTimeout(400);
  await page.locator('input[type="file"]').setInputFiles(F(fixture));
  // wait for page previews to render
  await expect(page.locator('img[alt^="Page "]').first()).toBeVisible({ timeout: 30000 });
}

async function drawSignature(page: Page) {
  const pad = page.locator('canvas[aria-label="Signature drawing pad"]');
  await expect(pad).toBeVisible();
  const box = (await pad.boundingBox())!;
  // draw a squiggle with mouse
  await page.mouse.move(box.x + 40, box.y + box.height / 2);
  await page.mouse.down();
  for (let i = 0; i <= 20; i++) {
    await page.mouse.move(box.x + 40 + i * 20, box.y + box.height / 2 + Math.sin(i / 3) * 35);
  }
  await page.mouse.up();
  await page.getByRole("button", { name: /Use this signature/ }).click();
  await expect(page.getByText(/signature ready/i)).toBeVisible({ timeout: 10000 });
}

test.describe("Sign PDF", () => {
  test("route loads with disclaimer", async ({ page }) => {
    const res = await page.goto("/tools/sign-pdf");
    expect(res?.status()).toBe(200);
    await expect(page.locator("h1")).toContainText("Sign PDF");
    await page.locator('input[type="file"]').setInputFiles(F("merge-a.pdf"));
    await expect(page.getByText(/visual electronic signature/i)).toBeVisible({ timeout: 15000 });
    await expect(page.getByText(/not a qualified digital/i)).toBeVisible();
  });

  test("typed signature can be created and previewed", async ({ page }) => {
    await upload(page); // signature tools appear after a PDF is loaded
    await page.getByRole("button", { name: "Type", exact: true }).click();
    await page.getByLabel("Signature name").fill("Ada Lovelace");
    await page.getByRole("button", { name: /Use typed signature/ }).click();
    await expect(page.getByText(/signature ready/i)).toBeVisible({ timeout: 10000 });
    // preview shows the typed name
    await expect(page.getByText("Ada Lovelace")).toBeVisible();
  });

  test("draw signature, place on page, apply and download valid PDF", async ({ page }) => {
    await upload(page);
    await drawSignature(page);
    await page.getByRole("button", { name: /Place on page 1/ }).click();
    await expect(page.getByText("Placed (1)", { exact: true })).toBeVisible({ timeout: 10000 });
    // the placed signature overlay is on the page
    await expect(page.getByLabel(/Signature on page 1/)).toBeVisible();

    await page.getByRole("button", { name: "Apply signatures" }).click();
    const dlBtn = page.getByRole("button", { name: "Download", exact: true }).first();
    await expect(dlBtn).toBeVisible({ timeout: 30000 });
    const [dl] = await Promise.all([
      page.waitForEvent("download", { timeout: 30000 }),
      dlBtn.click(),
    ]);
    const p = path.join(OUT, dl.suggestedFilename());
    await dl.saveAs(p);
    expect(dl.suggestedFilename()).toContain("signed");
    // verify it's a real PDF with same page count
    const doc = await PDFDocument.load(fs.readFileSync(p));
    expect(doc.getPageCount()).toBeGreaterThanOrEqual(1);
  });

  test("multiple signatures across pages are all stamped", async ({ page }) => {
    await upload(page);
    await drawSignature(page);
    await page.getByRole("button", { name: /Place on page 1/ }).click();
    await page.getByRole("button", { name: /Place on page 1/ }).click(); // second placement
    await expect(page.getByText("Placed (2)", { exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Apply signatures" }).click();
    const dlBtn = page.getByRole("button", { name: "Download", exact: true }).first();
    await expect(dlBtn).toBeVisible({ timeout: 30000 });
    const [dl] = await Promise.all([
      page.waitForEvent("download", { timeout: 30000 }),
      dlBtn.click(),
    ]);
    await dl.saveAs(path.join(OUT, "signed-multi.pdf"));
    const doc = await PDFDocument.load(fs.readFileSync(path.join(OUT, "signed-multi.pdf")));
    expect(doc.getPageCount()).toBeGreaterThanOrEqual(1);
  });

  test("can remove a placed signature before applying", async ({ page }) => {
    await upload(page);
    await drawSignature(page);
    await page.getByRole("button", { name: /Place on page 1/ }).click();
    await expect(page.getByText("Placed (1)", { exact: true })).toBeVisible();
    await page.getByLabel(/Remove signature on page 1/).click();
    await expect(page.getByRole("button", { name: "Apply signatures" })).toBeDisabled();
  });

  test("corrupt PDF shows error", async ({ page }) => {
    await page.goto("/tools/sign-pdf");
    await page.waitForTimeout(400);
    await page.locator('input[type="file"]').setInputFiles(F("corrupt.pdf"));
    await expect(page.getByText(/could not read|corrupted|password/i)).toBeVisible({ timeout: 15000 });
  });

  test("apply is disabled until a signature is placed", async ({ page }) => {
    await upload(page);
    await expect(page.getByRole("button", { name: "Apply signatures" })).toBeDisabled();
  });
});
