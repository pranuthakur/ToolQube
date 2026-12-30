import { expect, test } from "@playwright/test";
import { TOOLS } from "../src/lib/tools";
import { getToolSeo } from "../src/lib/seo/tool-seo";
import { gotoTool, waitForAppReady } from "./readiness";

const liveTools = TOOLS.filter((tool) => tool.status === "live");
const mission374Slugs = [
  "pdf-named-destination-inspector", "pdf-link-destination-editor", "pdf-viewer-preferences-editor", "pdf-form-field-value-comparator", "pdf-page-content-fingerprint-exporter",
  "image-gradient-mask-generator", "image-alpha-premultiplication-converter", "image-alignment-tool",
  "text-word-wrap-formatter", "text-bracket-pair-validator", "text-duplicate-paragraph-finder", "text-markdown-reference-validator",
  "cmyk-to-rgb-converter", "fraction-to-decimal-converter", "roman-numeral-converter", "csv-to-sql-insert", "xml-to-yaml-converter",
  "docx-tracked-changes-acceptor", "docx-tracked-changes-rejector", "docx-list-numbering-inspector", "xlsx-cell-format-inspector", "xlsx-workbook-protection-inspector", "pptx-slide-dimensions-editor", "pptx-theme-inspector",
];

test("all live tool routes return canonical and Open Graph metadata", async ({ request }) => {
  test.setTimeout(600_000);
  expect(mission374Slugs).toHaveLength(24);
  expect(liveTools).toHaveLength(552);
  for (const tool of liveTools) {
    const response = await request.get(`/tools/${tool.slug}`);
    expect(response.status(), tool.slug).toBe(200);
    const html = await response.text();
    const expectedTitle = (getToolSeo(tool.slug)?.seoTitle ?? tool.title).replaceAll("&", "&amp;");
    expect(html, `${tool.slug}: title`).toContain(`<title>${expectedTitle}`);
    const canonical = html.match(/<link[^>]*rel="canonical"[^>]*href="([^"]+)"/);
    expect(canonical?.[1], `${tool.slug}: canonical URL`).toMatch(new RegExp(`/tools/${tool.slug}(?:["?]|$)`));
    expect(html, `${tool.slug}: Open Graph title`).toMatch(/<meta[^>]*property="og:title"[^>]*content="[^"]+"/);
  }
});

test("all Mission 374 routes render without mobile or tablet horizontal overflow", async ({ page }) => {
  test.setTimeout(600_000);
  for (const slug of mission374Slugs) {
    const response = await gotoTool(page, slug);
    expect(response?.status(), slug).toBe(200);
    await expect(page.locator("h1").first(), slug).toBeVisible();
    for (const width of [390, 768]) {
      await page.setViewportSize({ width, height: 900 });
      await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), { message: `horizontal overflow at ${width}px: ${slug}` }).toBe(true);
    }
  }
});

test("homepage, directory, sitemap, search, filters and local workers are current", async ({ page, request }) => {
  const home = await request.get("/");
  expect(home.status()).toBe(200);
  await page.goto("/");
  await waitForAppReady(page);
  const directory = await request.get("/tools");
  expect(directory.status()).toBe(200);
  const sitemap = await request.get("/sitemap.xml");
  expect(sitemap.status()).toBe(200);
  const xml = await sitemap.text();
  expect((xml.match(/<loc>[^<]*\/tools\//g) ?? [])).toHaveLength(552);
  for (const asset of ["/mission374-image-worker.js", "/mission350-image-worker.js", "/pdf.worker.min.mjs"]) expect((await request.get(asset)).status(), asset).toBe(200);
  await page.goto("/tools");
  await waitForAppReady(page);
  const search = page.getByRole("textbox", { name: "Search tools" });
  await search.fill("PDF Named Destination Inspector");
  await expect(page.getByText("PDF Named Destination Inspector", { exact: true })).toBeVisible();
  await expect(page.getByText("PDF Link Destination Editor", { exact: true })).toHaveCount(0);
  await search.clear();
  await page.getByRole("button", { name: "Document Tools", exact: true }).click();
  await expect(page.getByText("PPTX Theme Inspector", { exact: true })).toBeVisible();
  await expect(page.getByText("PDF Named Destination Inspector", { exact: true })).toHaveCount(0);
});

test("representative Mission 374 controls are keyboard reachable and labelled", async ({ page }) => {
  await gotoTool(page, "pdf-named-destination-inspector");
  await expect(page.locator('input[type="file"][data-upload-ready="true"]')).toBeAttached();
  await expect(page.getByRole("combobox", { name: "Report format" })).toBeVisible();
  await gotoTool(page, "image-gradient-mask-generator");
  await expect(page.getByLabel("Gradient shape")).toBeVisible();
  await page.getByLabel("Gradient shape").focus();
  await expect(page.getByLabel("Gradient shape")).toBeFocused();
  await gotoTool(page, "text-word-wrap-formatter");
  await expect(page.getByRole("textbox", { name: "Text input" })).toBeVisible();
  await gotoTool(page, "cmyk-to-rgb-converter");
  await expect(page.getByRole("textbox", { name: "Input" })).toBeVisible();
  await gotoTool(page, "pptx-slide-dimensions-editor");
  await expect(page.getByRole("combobox", { name: "Action" })).toBeVisible();
});
