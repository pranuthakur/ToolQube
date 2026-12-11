import { test, expect, type Page } from "@playwright/test";
import * as fs from "fs";
import * as path from "path";
import { PDFDocument } from "pdf-lib";

const F = (n: string) => path.join(__dirname, "fixtures", n);
const OUT = path.join(__dirname, "results");
fs.mkdirSync(OUT, { recursive: true });

let metaPdf = "";

test.beforeAll(async () => {
  // build a fixture PDF that already has metadata
  const doc = await PDFDocument.create();
  doc.addPage([300, 300]);
  doc.setTitle("Original Report");
  doc.setAuthor("QA Author");
  doc.setSubject("Quarterly numbers");
  doc.setKeywords(["finance", "q3"]);
  doc.setCreator("QA Creator");
  doc.setProducer("QA Producer");
  metaPdf = path.join(OUT, "meta-fixture.pdf");
  fs.writeFileSync(metaPdf, await doc.save());
});

async function upload(page: Page) {
  await page.goto("/tools/pdf-metadata-editor");
  await page.waitForTimeout(400);
  await page.locator('input[type="file"]').setInputFiles(metaPdf);
  await expect(page.getByLabel("Title")).toHaveValue("Original Report", { timeout: 15000 });
}

test.describe("PDF Metadata Editor", () => {
  test("route loads", async ({ page }) => {
    const res = await page.goto("/tools/pdf-metadata-editor");
    expect(res?.status()).toBe(200);
    await expect(page.locator("h1")).toContainText("PDF Metadata Editor");
  });

  test("reads existing metadata into the form", async ({ page }) => {
    await upload(page);
    await expect(page.getByLabel("Author")).toHaveValue("QA Author");
    await expect(page.getByLabel("Subject")).toHaveValue("Quarterly numbers");
    await expect(page.getByLabel("Keywords")).toHaveValue(/finance.*q3/);
    await expect(page.getByLabel("Creator")).toHaveValue("QA Creator");
    await expect(page.getByLabel("Producer")).toHaveValue("QA Producer");
    await expect(page.getByText(/1 page/)).toBeVisible();
  });

  test("edits metadata, downloads, and output verifies via pdf-lib", async ({ page }) => {
    await upload(page);
    await page.getByLabel("Title").fill("Updated Title");
    await page.getByLabel("Author").fill("New Author");
    await page.getByLabel("Keywords").fill("alpha, beta, gamma");
    await expect(page.getByText(/3 fields changed/)).toBeVisible();

    await page.getByRole("button", { name: "Apply & download PDF" }).click();
    const dlBtn = page.getByRole("button", { name: "Download", exact: true }).first();
    await expect(dlBtn).toBeVisible({ timeout: 30000 });
    const [dl] = await Promise.all([
      page.waitForEvent("download", { timeout: 30000 }),
      dlBtn.click(),
    ]);
    const p = path.join(OUT, dl.suggestedFilename());
    await dl.saveAs(p);

    const doc = await PDFDocument.load(fs.readFileSync(p));
    expect(doc.getTitle()).toBe("Updated Title");
    expect(doc.getAuthor()).toBe("New Author");
    expect(doc.getKeywords()).toMatch(/alpha.*beta.*gamma/);
    expect(doc.getPageCount()).toBe(1); // content preserved
  });

  test("unchanged metadata still produces a valid PDF", async ({ page }) => {
    await upload(page);
    await page.getByRole("button", { name: "Apply & download PDF" }).click();
    const dlBtn = page.getByRole("button", { name: "Download", exact: true }).first();
    await expect(dlBtn).toBeVisible({ timeout: 30000 });
    const [dl] = await Promise.all([
      page.waitForEvent("download", { timeout: 30000 }),
      dlBtn.click(),
    ]);
    const p = path.join(OUT, dl.suggestedFilename());
    await dl.saveAs(p);
    const doc = await PDFDocument.load(fs.readFileSync(p));
    expect(doc.getTitle()).toBe("Original Report");
  });

  test("corrupt PDF shows error", async ({ page }) => {
    await page.goto("/tools/pdf-metadata-editor");
    await page.waitForTimeout(400);
    await page.locator('input[type="file"]').setInputFiles(F("corrupt.pdf"));
    await expect(page.getByText(/could not read|corrupted|password/i)).toBeVisible({ timeout: 15000 });
  });
});
