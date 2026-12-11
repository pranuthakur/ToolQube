import { test, expect, type Page } from "@playwright/test";
import * as fs from "fs";
import * as path from "path";

const OUT = path.join(__dirname, "results");
fs.mkdirSync(OUT, { recursive: true });

const editor = (page: Page) => page.getByLabel("Markdown editor");
const preview = (page: Page) => page.locator(".md-body");

async function download(page: Page, btnName: string | RegExp, saveAs: string) {
  const [dl] = await Promise.all([
    page.waitForEvent("download", { timeout: 15000 }),
    page.getByRole("button", { name: btnName }).click(),
  ]);
  const p = path.join(OUT, saveAs);
  await dl.saveAs(p);
  return p;
}

test.describe("Markdown Editor", () => {
  test("route loads with split editor/preview", async ({ page }) => {
    const res = await page.goto("/tools/markdown-editor");
    expect(res?.status()).toBe(200);
    await expect(page.locator("h1")).toContainText("Markdown Editor");
    await expect(editor(page)).toBeVisible();
    await expect(page.getByText("Preview appears here as you type…")).toBeVisible();
  });

  test("renders headings, bold, italic, lists, quote, code", async ({ page }) => {
    await page.goto("/tools/markdown-editor");
    await page.waitForTimeout(400); // wait for hydration
    await editor(page).fill([
      "# Title",
      "",
      "Some **bold** and *italic* and `code`.",
      "",
      "- item one",
      "- item two",
      "",
      "> a quote",
      "",
      "```",
      "const x = 1;",
      "```",
    ].join("\n"));
    const pv = preview(page);
    await expect(pv.locator("h1")).toHaveText("Title");
    await expect(pv.locator("strong")).toHaveText("bold");
    await expect(pv.locator("em")).toHaveText("italic");
    await expect(pv.locator("code")).toHaveCount(2); // inline + fenced
    await expect(pv.locator("ul li")).toHaveCount(2);
    await expect(pv.locator("blockquote")).toContainText("a quote");
    await expect(pv.locator("pre code")).toContainText("const x = 1;");
  });

  test("renders links and tables", async ({ page }) => {
    await page.goto("/tools/markdown-editor");
    await page.waitForTimeout(400); // wait for hydration
    await editor(page).fill("[site](https://example.com)\n\n| A | B |\n|---|---|\n| 1 | 2 |");
    const pv = preview(page);
    const link = pv.locator("a", { hasText: "site" });
    await expect(link).toHaveAttribute("href", "https://example.com");
    await expect(link).toHaveAttribute("rel", "noopener noreferrer");
    await expect(pv.locator("table th")).toHaveCount(2);
    await expect(pv.locator("table td")).toHaveCount(2);
  });

  test("script injection is neutralized", async ({ page }) => {
    await page.goto("/tools/markdown-editor");
    await page.waitForTimeout(400); // wait for hydration
    await editor(page).fill('<script>alert("x")</script>\n\n[click](javascript:alert(1))');
    const pv = preview(page);
    await expect(pv.locator("script")).toHaveCount(0);
    await expect(pv.locator("a")).toHaveCount(0); // javascript: URL rejected
    await expect(pv).toContainText("click");
    await expect(pv).toContainText("alert"); // script tag shown as escaped text
  });

  test("sample markdown fills editor and renders", async ({ page }) => {
    await page.goto("/tools/markdown-editor");
    await page.waitForTimeout(400); // wait for hydration
    await page.getByRole("button", { name: "Sample" }).click();
    await expect(preview(page).locator("h1")).toHaveText("Welcome to ToolQube Markdown");
    await expect(preview(page).locator("table")).toBeVisible();
  });

  test("download .md file", async ({ page }) => {
    await page.goto("/tools/markdown-editor");
    await page.waitForTimeout(400); // wait for hydration
    await editor(page).fill("# Hello\n\nworld");
    const p = await download(page, "Download .md", "export.md");
    expect(fs.readFileSync(p, "utf8")).toContain("# Hello");
  });

  test("download .html file contains rendered markup", async ({ page }) => {
    await page.goto("/tools/markdown-editor");
    await page.waitForTimeout(400); // wait for hydration
    await editor(page).fill("# Title\n\n**bold**");
    const p = await download(page, "Download HTML", "export.html");
    const html = fs.readFileSync(p, "utf8");
    expect(html).toContain("<h1>Title</h1>");
    expect(html).toContain("<strong>bold</strong>");
    expect(html).toContain("<!DOCTYPE html>");
  });

  test("copy markdown works", async ({ page, context }) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await page.goto("/tools/markdown-editor");
    await page.waitForTimeout(400); // wait for hydration
    await editor(page).fill("**test**");
    await page.getByRole("button", { name: "Copy Markdown" }).click();
    const clip = await page.evaluate(() => navigator.clipboard.readText());
    expect(clip).toBe("**test**");
  });

  test("clear empties editor and preview", async ({ page }) => {
    await page.goto("/tools/markdown-editor");
    await page.waitForTimeout(400); // wait for hydration
    await page.getByRole("button", { name: "Sample" }).click();
    await page.getByRole("button", { name: /Clear/ }).click();
    await expect(editor(page)).toHaveValue("");
    await expect(page.getByText("Preview appears here as you type…")).toBeVisible();
  });
});
