import { test, expect, type Page } from "@playwright/test";
import * as fs from "fs";
import * as path from "path";
import JSZip from "jszip";
import { waitForToolReady } from "./readiness";

const F = (n: string) => path.join(__dirname, "fixtures", n);
const OUT = path.join(__dirname, "results");
fs.mkdirSync(OUT, { recursive: true });

const DOCX_MIME = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

async function extract(page: Page, fixture = "sample.docx") {
  await page.goto("/tools/docx-to-text");
  await waitForToolReady(page, "docx-to-text");
  await expect(page.locator('input[type="file"]')).toHaveAttribute("data-upload-ready", "true");
  await page.locator('input[type="file"]').setInputFiles(F(fixture));
  await expect(page.getByText(fixture)).toBeVisible({ timeout: 10000 });
  await page.getByRole("button", { name: "Extract text" }).click();
  await expect(page.getByLabel("Extracted text")).not.toHaveValue("", { timeout: 15000 });
}

async function extractBuffer(page: Page, buffer: Buffer, name: string) {
  await page.goto("/tools/docx-to-text");
  await waitForToolReady(page, "docx-to-text");
  await page.locator('input[type="file"]').setInputFiles({ name, mimeType: DOCX_MIME, buffer });
  await expect(page.getByText(name)).toBeVisible({ timeout: 10000 });
  await page.getByRole("button", { name: "Extract text" }).click();
}

test.describe("DOCX to Text", () => {
  test("route loads", async ({ page }) => {
    const res = await page.goto("/tools/docx-to-text");
    expect(res?.status()).toBe(200);
    await waitForToolReady(page, "docx-to-text");
    await expect(page.locator("h1")).toContainText("DOCX to Text");
  });

  test("extracts headings, paragraphs, lists, table and link text", async ({ page }) => {
    await extract(page);
    const ta = page.getByLabel("Extracted text");
    const val = await ta.inputValue();
    expect(val).toContain("Quarterly Report");
    expect(val).toContain("This is the first paragraph with italic text inside.");
    expect(val).toContain("Details");
    expect(val).toContain("• Bullet one");
    expect(val).toContain("• Bullet two");
    expect(val).toContain("Name\tValue");
    expect(val).toContain("Alpha\tBeta");
    expect(val).toContain("Example link");
  });

  test("unicode and emoji preserved", async ({ page }) => {
    await extract(page);
    const val = await page.getByLabel("Extracted text").inputValue();
    expect(val).toContain("café");
    expect(val).toContain("naïve");
    expect(val).toContain("emoji 😀");
  });

  test("word and character counts shown", async ({ page }) => {
    await extract(page);
    await expect(page.getByText(/\d+ words · [\d,]+ characters/)).toBeVisible();
  });

  test("download .txt contains edited text", async ({ page }) => {
    await extract(page);
    const ta = page.getByLabel("Extracted text");
    await ta.fill("Edited first line.\nSecond edited line.");
    const [dl] = await Promise.all([
      page.waitForEvent("download", { timeout: 15000 }),
      page.getByRole("button", { name: "Download .txt" }).click(),
    ]);
    const p = path.join(OUT, "extracted.txt");
    await dl.saveAs(p);
    const txt = fs.readFileSync(p, "utf8");
    expect(txt).toContain("Edited first line.");
    expect(txt).toContain("Second edited line.");
    expect(txt).not.toContain("Quarterly Report");
  });

  test("copy text works", async ({ page, context }) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await extract(page);
    await page.getByRole("button", { name: "Copy text" }).click();
    const clip = await page.evaluate(() => navigator.clipboard.readText());
    expect(clip).toContain("Quarterly Report");
  });

  test("empty docx produces empty output gracefully", async ({ page }) => {
    await page.goto("/tools/docx-to-text");
    await waitForToolReady(page, "docx-to-text");
    await page.locator('input[type="file"]').setInputFiles(F("empty.docx"));
    await expect(page.getByText("empty.docx")).toBeVisible({ timeout: 10000 });
    await page.getByRole("button", { name: "Extract text" }).click();
    await expect(page.locator(".toast")).toContainText("Text extracted", { timeout: 15000 });
    await expect(page.getByLabel("Extracted text")).toHaveCount(0);
  });

  test("corrupt docx shows error toast", async ({ page }) => {
    await page.goto("/tools/docx-to-text");
    await waitForToolReady(page, "docx-to-text");
    await page.locator('input[type="file"]').setInputFiles(F("corrupt.docx"));
    await expect(page.getByText("corrupt.docx")).toBeVisible({ timeout: 10000 });
    await page.getByRole("button", { name: "Extract text" }).click();
    await expect(page.locator(".toast")).toBeVisible({ timeout: 10000 });
  });

  test("rejects an entry whose declared expanded size exceeds the limit before inflating it", async ({ page }) => {
    const archive = fs.readFileSync(F("sample.docx"));
    const signature = Buffer.from([0x50, 0x4b, 0x01, 0x02]);
    let offset = 0;
    let changed = false;
    while ((offset = archive.indexOf(signature, offset)) !== -1) {
      const nameLength = archive.readUInt16LE(offset + 28);
      const extraLength = archive.readUInt16LE(offset + 30);
      const commentLength = archive.readUInt16LE(offset + 32);
      const name = archive.toString("utf8", offset + 46, offset + 46 + nameLength);
      if (name === "word/document.xml") {
        archive.writeUInt32LE(50 * 1024 * 1024 + 1, offset + 24);
        changed = true;
        break;
      }
      offset += 46 + nameLength + extraLength + commentLength;
    }
    expect(changed).toBe(true);
    await extractBuffer(page, archive, "expanded-size.docx");
    await expect(page.locator(".toast")).toContainText("50 MB expanded entry limit", { timeout: 10000 });
  });

  test("rejects a highly compressed member as a possible ZIP bomb", async ({ page }) => {
    const zip = await JSZip.loadAsync(fs.readFileSync(F("sample.docx")));
    zip.file("word/embeddings/repetitive.bin", "A".repeat(1_200_000));
    const archive = await zip.generateAsync({
      type: "nodebuffer",
      compression: "DEFLATE",
      compressionOptions: { level: 9 },
    });
    await extractBuffer(page, archive, "high-ratio.docx");
    await expect(page.locator(".toast")).toContainText("unusually compressed entry", { timeout: 10000 });
  });

  test("rejects a package declaring more than 2,000 entries before parsing members", async ({ page }) => {
    const archive = fs.readFileSync(F("sample.docx"));
    const eocd = archive.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
    expect(eocd).toBeGreaterThanOrEqual(0);
    archive.writeUInt16LE(2001, eocd + 8);
    archive.writeUInt16LE(2001, eocd + 10);
    await extractBuffer(page, archive, "too-many-entries.docx");
    await expect(page.locator(".toast")).toContainText("too many entries", { timeout: 10000 });
  });

  test("rejects traversal filenames before loading a package", async ({ page }) => {
    const archive = fs.readFileSync(F("sample.docx"));
    const signature = Buffer.from([0x50, 0x4b, 0x01, 0x02]);
    const offset = archive.indexOf(signature);
    expect(offset).toBeGreaterThanOrEqual(0);
    const nameLength = archive.readUInt16LE(offset + 28);
    const unsafeName = Buffer.from("../document.xml".padEnd(nameLength, " "), "utf8");
    expect(unsafeName.length).toBe(nameLength);
    unsafeName.copy(archive, offset + 46);
    await extractBuffer(page, archive, "unsafe-name.docx");
    await expect(page.locator(".toast")).toContainText("unsafe entry path", { timeout: 10000 });
  });

  test("rejects DTD and entity declarations in document XML", async ({ page }) => {
    const zip = await JSZip.loadAsync(fs.readFileSync(F("sample.docx")));
    const originalXml = await zip.file("word/document.xml")!.async("string");
    const withDtd = originalXml
      .replace("<w:document", '<!DOCTYPE w:document [<!ENTITY payload "blocked">]>\n<w:document')
      .replace("Quarterly Report", "&payload;");
    zip.file("word/document.xml", withDtd);
    const archive = await zip.generateAsync({ type: "nodebuffer" });
    await extractBuffer(page, archive, "dtd.docx");
    await expect(page.locator(".toast")).toContainText("prohibited DTD or entity declaration", { timeout: 10000 });
  });

  test("re-upload another docx without refreshing", async ({ page }) => {
    await extract(page, "sample.docx");
    await expect(page.getByLabel("Extracted text")).not.toHaveValue("");
    // file card replaces the dropzone — go back to it, then upload again
    await page.getByRole("button", { name: "Choose different" }).click();
    await page.locator('input[type="file"]').setInputFiles(F("empty.docx"));
    await expect(page.getByText("empty.docx")).toBeVisible({ timeout: 10000 });
    await expect(page.getByLabel("Extracted text")).toHaveCount(0);
  });
});
