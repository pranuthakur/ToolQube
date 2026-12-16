import { expect, test, type Page } from "@playwright/test";
import { readFile } from "node:fs/promises";
import JSZip from "jszip";
import { describeResult } from "../src/lib/result-preview";

async function uploadDocument(page: Page, name = "sample.docx") {
  const zip = new JSZip();
  zip.file("[Content_Types].xml", '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>');
  zip.file("word/document.xml", '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>Sample document</w:t></w:r></w:p></w:body></w:document>');
  const buffer = await zip.generateAsync({ type: "nodebuffer" });
  await page.locator('input[type="file"][data-upload-ready="true"]').setInputFiles({
    name,
    mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    buffer,
  });
}

async function generateHtml(page: Page) {
  await page.goto("/tools/docx-to-html");
  await uploadDocument(page);
  await page.getByRole("button", { name: "Convert to HTML" }).click();
  return page.getByRole("button", { name: "Preview Result" });
}

// Substitute the export at the browser's Blob boundary, leaving the normal tool and result UI intact.
function replaceHtmlExport(page: Page, override: { text?: string; invalid?: boolean; oversized?: boolean; mime?: string }) {
  return page.addInitScript(({ text, invalid, oversized, mime }) => {
    const NativeBlob = window.Blob;
    window.Blob = class extends NativeBlob {
      constructor(parts?: BlobPart[], options?: BlobPropertyBag) {
        if (options?.type === "text/html") {
          const payload = oversized ? "x".repeat(25 * 1024 * 1024 + 1) : invalid ? new Uint8Array([0xff]) : text ?? "";
          super([payload], { type: mime ?? "text/html" });
        } else {
          super(parts, options);
        }
      }
    };
  }, override);
}

test("shows the complete HTML export, downloads it after preview, and clears the preview on reset", async ({ page }) => {
  const trigger = await generateHtml(page);
  await trigger.click();
  const dialog = page.getByRole("dialog", { name: "Result preview" });
  await expect(dialog.getByLabel("Read-only result text")).toContainText("<!doctype html>", { ignoreCase: true });
  await expect(dialog.locator("h1")).toHaveCount(0);
  const wrap = dialog.getByRole("button", { name: "Word wrap" });
  await wrap.click();
  await expect(wrap).toHaveAttribute("aria-pressed", "false");
  const downloadEvent = page.waitForEvent("download");
  await dialog.getByRole("button", { name: "Download" }).click();
  const download = await downloadEvent;
  expect(download.suggestedFilename()).toMatch(/\.html$/);
  expect(await readFile((await download.path())!, "utf8")).toMatch(/<!doctype html>/i);
  await dialog.getByRole("button", { name: "Close Preview" }).click();
  await expect(trigger).toBeFocused();
  await page.getByRole("button", { name: "Start over" }).click();
  await expect(trigger).toHaveCount(0);
  await uploadDocument(page, "replacement.docx");
  await page.getByRole("button", { name: "Convert to HTML" }).click();
  await expect(trigger).toBeVisible();
  await expect(dialog).toHaveCount(0);
  await trigger.click();
  await expect(dialog.getByText("replacement.html", { exact: true })).toBeVisible();
});

test("keeps HTML inert, issues no remote preview requests, and copies the original source", async ({ page, context }) => {
  const html = '<img src="https://preview-probe.invalid/image.png" onerror="window.previewExecuted=1"><script>window.previewExecuted=1</script>';
  await replaceHtmlExport(page, { text: html });
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  const requests: string[] = [];
  page.on("request", (request) => requests.push(request.url()));
  await (await generateHtml(page)).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByLabel("Read-only result text")).toContainText(html);
  await expect(dialog.locator("img, script, iframe")).toHaveCount(0);
  expect(await page.evaluate(() => Reflect.has(window, "previewExecuted"))).toBe(false);
  expect(requests.filter((url) => url.startsWith("https://preview-probe.invalid"))).toEqual([]);
  await dialog.getByRole("button", { name: "Copy Result" }).click();
  await expect(dialog.getByRole("status")).toHaveText("Result copied.");
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(html);
});

test("formats and highlights JSON without changing long numbers", async ({ page }) => {
  const source = '{"number":900719925474099312345,"label":"result"}';
  await replaceHtmlExport(page, { text: source, mime: "application/json" });
  await (await generateHtml(page)).click();
  const dialog = page.getByRole("dialog");
  const text = dialog.getByLabel("Read-only result text");
  await expect(text).toContainText('"number": 900719925474099312345,');
  await expect(text.locator('span[aria-hidden="true"]')).toHaveCount(4);
  await expect(text.locator("code span").first()).toBeVisible();
  await dialog.getByRole("button", { name: "Show source" }).click();
  await expect(text).toContainText(source);
});

test("displays structured CSV values as inert cells with a source toggle", async ({ page }) => {
  await replaceHtmlExport(page, { text: 'Name,Notes\nAda,"one,two"\nGrace,=2+2', mime: "text/csv" });
  await (await generateHtml(page)).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("cell", { name: "one,two", exact: true })).toBeVisible();
  await expect(dialog.getByRole("cell", { name: "=2+2", exact: true })).toBeVisible();
  await dialog.getByRole("button", { name: "Show source" }).click();
  await expect(dialog.getByLabel("Read-only result text")).toContainText('Ada,"one,two"');
});

const fallbacks = [
  { name: "invalid UTF-8", override: { invalid: true }, message: /could not be read as UTF-8/ },
  { name: "oversized file", override: { oversized: true }, message: /25 MiB preview limit/ },
  { name: "unsupported format", override: { mime: "application/zip", text: "archive" }, message: /unavailable for this format/ },
];
for (const { name, override, message } of fallbacks) {
  test(`shows a download fallback for ${name}`, async ({ page }) => {
    await replaceHtmlExport(page, override);
    await (await generateHtml(page)).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog.getByRole("alert")).toContainText(message);
    await expect(dialog.getByRole("button", { name: "Download" })).toBeEnabled();
  });
}

test("recognizes supported descriptors without interpreting arbitrary binary formats", () => {
  for (const [filename, kind] of [
    ["document.pdf", "pdf"], ["photo.avif", "image"], ["table.xlsx", "xlsx"],
    ["slides.pptx", "pptx"], ["document.docx", "docx"], ["markup.svg", "text"],
    ["notes.md", "text"], ["track.wav", "audio"], ["movie.webm", "video"],
    ["archive.zip", "unsupported"], ["video.m3u8", "unsupported"], ["sheet.xlsm", "unsupported"],
  ]) {
    expect(describeResult(new Blob(["test"]), filename).kind).toBe(kind);
  }
});
