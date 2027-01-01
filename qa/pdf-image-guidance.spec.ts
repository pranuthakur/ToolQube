import { expect, test, type Page, type Locator } from "@playwright/test";
import { PDFDocument } from "pdf-lib";
import { readFile } from "node:fs/promises";
import { join } from "node:path";

const fixture = (name: string) => join(__dirname, "fixtures", name);
const upload = (page: Page) => page.locator('input[type="file"]').first();
const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });

async function select(page: Page, slug: string, name: string) {
  await page.goto("/tools/" + slug);
  await upload(page).setInputFiles(fixture(name));
}

async function invalid(field: Locator, value: string) {
  await field.fill(value);
  await expect(field).toHaveAttribute("aria-invalid", "true");
  await expect(field).toHaveAccessibleDescription(/.+/);
}

async function output(page: Page, name: string) {
  await button(page, name).click();
  const download = page.waitForEvent("download");
  await page.getByTestId("result-download").first().click();
  return readFile(await (await download).path());
}

test("split validates both endpoints and recovers on replacement", async ({ page }) => {
  await select(page, "split-pdf", "doc3.pdf");
  const first = page.getByLabel("From", { exact: true }), last = page.getByLabel("To", { exact: true });
  for (const v of ["0", "1.2", "", "4"]) await invalid(first, v);
  await first.fill("2");
  await invalid(last, "1");
  await invalid(last, "4");
  await expect(button(page, "Extract pages")).toBeDisabled();
  await upload(page).setInputFiles(fixture("doc2.pdf"));
  await expect(last).toHaveAttribute("max", "2");
  await expect(first).toHaveValue("1");
  await expect(page.locator("[aria-invalid=true]")).toHaveCount(0);
  await last.fill("2");
  expect((await PDFDocument.load(await output(page, "Extract pages"))).getPageCount()).toBe(2);
  await button(page, "Remove").click();
  await expect(first).toHaveCount(0);
});

test("split can extract a page beyond the thumbnail budget", async ({ page }) => {
  const doc = await PDFDocument.create();
  for (let n = 1; n <= 81; n++) doc.addPage([n + 100, 200]);
  await page.goto("/tools/split-pdf");
  await upload(page).setInputFiles({ name: "long.pdf", mimeType: "application/pdf", buffer: Buffer.from(await doc.save()) });
  await expect(page.getByText(/Thumbnails show the first 80/)).toBeVisible();
  await page.getByLabel("From", { exact: true }).fill("81");
  await page.getByLabel("To", { exact: true }).fill("81");
  const pdf = await PDFDocument.load(await output(page, "Extract pages"));
  expect(pdf.getPageCount()).toBe(1);
  expect(pdf.getPage(0).getWidth()).toBe(181);
});

test("repeater keeps duplicates, bounds output, and rejects reversed ranges", async ({ page }) => {
  await select(page, "pdf-page-range-repeater", "doc3.pdf");
  await expect(page.getByText("This PDF contains 3 pages.")).toBeVisible();
  const range = page.getByLabel("Pages or ranges");
  await invalid(range, "3-2");
  await invalid(range, "4");
  await range.fill("2,2,3");
  const count = page.getByLabel("Repeat count");
  await invalid(count, "1000");
  await count.fill("2");
  expect((await PDFDocument.load(await output(page, "Repeat selected pages"))).getPageCount()).toBe(6);
});

test("text extraction rejects partial ranges and collapses duplicates", async ({ page }) => {
  await select(page, "pdf-to-text", "doc3.pdf");
  const range = page.getByLabel("Page range");
  await invalid(range, "1-4");
  await invalid(range, "1.5");
  await invalid(range, "1,bad");
  await range.fill("2,1-2");
  const text = (await output(page, "Prepare .txt")).toString();
  expect(text.match(/--- Page \d+ ---/g)).toEqual(["--- Page 1 ---", "--- Page 2 ---"]);
});

test("PDF search recovers from malformed files and updates the page count", async ({ page }) => {
  await page.goto("/tools/pdf-text-search-locator");
  await upload(page).setInputFiles({ name: "bad.pdf", mimeType: "application/pdf", buffer: Buffer.from("invalid") });
  await expect(page.getByText(/Unable to read this PDF/)).toBeVisible();
  await upload(page).setInputFiles(fixture("doc3.pdf"));
  await expect(page.getByText("This PDF contains 3 pages.")).toBeVisible();
  await expect(page.getByText(/Unable to read this PDF/)).toHaveCount(0);
  await page.getByLabel("Search text").fill("test");
  await expect(button(page, "Search PDF text")).toBeEnabled();
  await output(page, "Search PDF text");
});

test("resize rejects fractional pixels and exports corrected dimensions", async ({ page }) => {
  await select(page, "image-resizer", "photo.png");
  const w = page.locator("#resize-w");
  for (const value of ["2.5", "-1", "", "16385"]) await invalid(w, value);
  await w.fill("11000");
  await expect(page.getByText(/pixels in total/)).toBeVisible();
  await expect(button(page, "Resize image")).toBeDisabled();
  await button(page, "Reset").click();
  await expect(w).toHaveValue("200");
  await w.fill("400");
  await expect(page.getByText(/Enlarging this image/)).toBeVisible();
  await page.getByLabel("Output format").selectOption("jpeg");
  await expect(page.getByText(/Transparent areas will be white/)).toBeVisible();
  await page.getByLabel("Output format").selectOption("png");
  await w.fill("100");
  const png = await output(page, "Resize image");
  expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([100,100]);
});

test("one-pixel source cannot produce an empty tile", async ({ page }) => {
  await select(page, "image-splitter", "img1.png");
  await expect(page.getByText(/at least one pixel per tile/)).toBeVisible();
  const values = page.getByRole("spinbutton");
  await invalid(values.first(), "2");
  await values.first().fill("1");
  await values.nth(1).fill("1");
  await expect(page.getByRole("button", {name:/Split into 1/})).toBeEnabled();
});

test("alignment explains mismatched dimensions and accepts a replacement", async ({ page }) => {
  await select(page, "image-alignment-tool", "photo.png");
  const second = page.locator('input[type="file"]').nth(1);
  await second.setInputFiles(fixture("photo.jpg"));
  await expect(page.getByText(/Both images must have the same width/)).toBeVisible();
  await expect(button(page,"Process images")).toBeDisabled();
  await second.setInputFiles(fixture("photo.png"));
  await expect(page.getByText(/Original image: 200×200 px/)).toHaveCount(2);
  await expect(button(page,"Process images")).toBeEnabled();
});
