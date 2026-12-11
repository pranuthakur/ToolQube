import { test, expect } from "@playwright/test";
import * as fs from "node:fs";
import { openTool, F, uploadFiles, runAndDownload } from "./batch50.helpers";

test.describe("Batch 50 — text/converter/document tools", () => {
  test("url-slug-generator produces a slug live", async ({ page }) => {
    await openTool(page, "url-slug-generator", "Slug");
    await page.locator("textarea").first().fill("Hello World! This is a Test — 2024");
    await expect(page.getByText("hello-world-this-is-a-test-2024")).toBeVisible();
  });

  test("regex-tester counts matches live", async ({ page }) => {
    await openTool(page, "regex-tester", "Regex");
    await page.getByLabel("Regex pattern").fill("\\d+");
    await page.locator("textarea").first().fill("a1 b22 c333");
    await expect(page.getByText("3 matches")).toBeVisible();
    await expect(page.getByText("@1")).toBeVisible();
  });

  test("text-line-sorter sorts lines live", async ({ page }) => {
    await openTool(page, "text-line-sorter", "Sort");
    await page.locator("textarea").first().fill("banana\napple\ncherry");
    await expect(page.getByText("Sorted output · 3 lines")).toBeVisible();
    const out = page.locator(".card").last().locator(".input").first();
    await expect(out).toContainText("apple\nbanana\ncherry");
  });

  test("text-find-replace replaces live", async ({ page }) => {
    await openTool(page, "text-find-replace", "Find & Replace");
    await page.locator("textarea").first().fill("foo bar foo");
    await page.getByLabel("Find").fill("foo");
    await page.getByLabel("Replace with").fill("baz");
    await expect(page.getByText("2 replacements made")).toBeVisible();
    await expect(page.locator(".card").last()).toContainText("baz bar baz");
  });

  test("xml-to-json converts valid XML live", async ({ page }) => {
    await openTool(page, "xml-to-json", "XML");
    await page.getByLabel("XML input").fill('<root><item id="1">hello</item></root>');
    await expect(page.locator("pre").last()).toContainText('"item"');
    await expect(page.locator("pre").last()).toContainText("hello");
    await expect(page.locator("pre").last()).toContainText('"@id": "1"');
  });

  test("yaml-to-json converts YAML live", async ({ page }) => {
    await openTool(page, "yaml-to-json", "YAML");
    await page.getByLabel("YAML input").fill("name: ToolQube\ncount: 120\nitems:\n  - a\n  - b");
    const pre = page.locator("pre").last();
    await expect(pre).toContainText('"name": "ToolQube"');
    await expect(pre).toContainText('"count": 120');
    await expect(pre).toContainText('"a"');
  });

  test("markdown-to-docx produces a real DOCX", async ({ page }) => {
    await openTool(page, "markdown-to-docx", "DOCX");
    await page.getByLabel("Markdown source").fill("# Title\n\nHello **world**\n\n- item one\n- item two");
    const out = await runAndDownload(page, "Convert to DOCX", 60000);
    expect(out).toMatch(/\.docx$/);
    const b = fs.readFileSync(out);
    expect(b[0]).toBe(0x50); // PK zip magic
    expect(b[1]).toBe(0x4b);
  });

  test("docx-to-markdown converts a DOCX fixture", async ({ page }) => {
    await openTool(page, "docx-to-markdown", "Markdown");
    await uploadFiles(page, [{
      name: "sample.docx",
      mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      buffer: fs.readFileSync(F("sample.docx")),
    }]);
    const out = await runAndDownload(page, "Convert to Markdown", 60000);
    expect(out).toMatch(/\.md$/);
    const text = fs.readFileSync(out, "utf8");
    expect(text.trim().length).toBeGreaterThan(0);
  });
});
