import { test, expect, type Page } from "@playwright/test";
import * as fs from "fs";
import * as path from "path";
import JSZip from "jszip";
import { waitForToolReady } from "./readiness";

const F = (name: string) => path.join(__dirname, "fixtures", name);
const OUT = path.join(__dirname, "results");
fs.mkdirSync(OUT, { recursive: true });

test.describe("next ToolQube batch", () => {
  test("image color palette extracts selectable colors and copies palette", async ({ page, context }) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await page.goto("/tools/image-color-palette");
    await page.locator('input[type="file"]').setInputFiles(F("photo.png"));
    await expect(page.getByText("Dominant colors")).toBeVisible();
    await expect(page.locator('div[style*="background-color"]')).toHaveCount(6);
    await page.getByRole("button", { name: "Copy palette" }).click();
    await expect(page.getByRole("button", { name: "Copied" })).toBeVisible();
  });

  test("image color palette reports HEX and RGB values", async ({ page }) => {
    await page.goto("/tools/image-color-palette");
    await page.locator('input[type="file"]').setInputFiles(F("one-px.png"));
    await expect(page.getByText("#FF0000")).toBeVisible();
    await expect(page.getByText("rgb(255, 0, 0)")).toBeVisible();
  });

  test("image blur and pixelate produce valid image downloads", async ({ page }) => {
    await page.goto("/tools/image-blur-pixelate");
    await page.locator('input[type="file"]').setInputFiles(F("photo.png"));
    await expect(page.getByText("Before")).toBeVisible();
    await page.getByRole("button", { name: "Apply blur" }).click();
    const download = page.waitForEvent("download");
    await page.getByRole("button", { name: "Download", exact: true }).click();
    const dl = await download;
    const out = path.join(OUT, dl.suggestedFilename());
    await dl.saveAs(out);
    expect(fs.readFileSync(out).subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))).toBe(true);

    await page.getByRole("button", { name: "Start over" }).first().click();
    await page.locator('input[type="file"]').setInputFiles(F("photo.png"));
    await page.getByLabel("Effect mode").selectOption("pixelate");
    await page.getByLabel(/Intensity/).fill("24");
    await page.getByLabel("Output format").selectOption("jpeg");
    await page.getByRole("button", { name: "Apply pixelate" }).click();
    const jpgDownload = page.waitForEvent("download");
    await page.getByRole("button", { name: "Download", exact: true }).click();
    const jpg = await jpgDownload;
    const jpgPath = path.join(OUT, jpg.suggestedFilename());
    await jpg.saveAs(jpgPath);
    expect(fs.readFileSync(jpgPath).subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]))).toBe(true);
  });

  test("existing image Base64 tool offers separate copy actions", async ({ page, context }) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await page.goto("/tools/image-to-base64");
    await page.locator('input[type="file"]').setInputFiles(F("photo.png"));
    await expect(page.getByRole("button", { name: "Copy Base64" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Copy Data URL" })).toBeVisible();
    await page.getByRole("button", { name: "Copy Data URL" }).click();
    await expect(page.getByRole("button", { name: "Copied Data URL" })).toBeVisible();
  });

  test("PDF to text extracts editable text and downloads TXT", async ({ page }) => {
    await page.goto("/tools/pdf-to-text");
    await page.locator('input[type="file"]').setInputFiles(F("doc2.pdf"));
    const output = page.getByLabel("Extracted text");
    await expect(output).toBeVisible({ timeout: 30000 });
    expect((await output.inputValue()).length).toBeGreaterThan(0);
    await page.getByRole("button", { name: "Prepare .txt" }).click();
    const download = page.waitForEvent("download");
    await page.getByRole("button", { name: "Download", exact: true }).click();
    const dl = await download;
    expect(dl.suggestedFilename()).toMatch(/\.txt$/);
  });

  test("PDF to text accepts page ranges and explains OCR limitation", async ({ page }) => {
    await page.goto("/tools/pdf-to-text");
    await page.locator('input[type="file"]').setInputFiles(F("text-heavy.pdf"));
    await expect(page.getByLabel("Extracted text")).toBeVisible({ timeout: 30000 });
    await page.getByLabel("Page range").fill("1");
    await expect(page.getByLabel("Extracted text")).toContainText("Page 1");
    await page.getByRole("button", { name: "Start over" }).click();
    await page.locator('input[type="file"]').setInputFiles(F("compress-img.pdf"));
    await expect(page.locator(".toast").filter({ hasText: /No selectable text found|scanned PDFs require OCR/i })).toBeVisible({ timeout: 30000 });
  });

  test("HTML to DOCX sanitizes preview and emits a DOCX package", async ({ page }) => {
    await page.goto("/tools/html-to-docx");
    await waitForToolReady(page, "html-to-docx");
    await expect(page.getByLabel("HTML input")).toBeVisible({ timeout: 30000 });
    await page.getByLabel("HTML input").fill('<h1>Report</h1><p><strong>Bold</strong> text and <a href="https://example.com">Example</a></p><ul><li>One</li><li>Two</li></ul><script>alert(1)</script><table><tr><td>Cell</td></tr></table>');
    await expect(page.locator(".md-body h1")).toHaveText("Report", { timeout: 15000 });
    await expect(page.locator(".md-body script")).toHaveCount(0);
    await expect(page.locator(".md-body ul li")).toHaveCount(2);
    await expect(page.locator('.md-body a[href="https://example.com"]')).toHaveText("Example");
    await page.getByRole("button", { name: "Convert to DOCX" }).click();
    await expect(page.getByText("Genuine DOCX · scripts, styles and embedded media removed", { exact: true })).toBeVisible({ timeout: 30000 });
    const download = page.waitForEvent("download");
    await page.getByRole("button", { name: "Download", exact: true }).click();
    const dl = await download;
    const out = path.join(OUT, dl.suggestedFilename());
    await dl.saveAs(out);
    expect(fs.readFileSync(out).subarray(0, 2).equals(Buffer.from([0x50, 0x4b]))).toBe(true);
    const zip = await JSZip.loadAsync(fs.readFileSync(out));
    const xml = await zip.file("word/document.xml")!.async("string");
    expect(xml).toContain("Heading1");
    expect(xml).toContain("ListBullet");
    expect(xml).toContain("https://example.com");
    expect(xml).toContain("Cell");
  });
});
