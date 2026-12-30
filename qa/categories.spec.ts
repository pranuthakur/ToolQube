import { test, expect, type Page } from "@playwright/test";
import { liveTools } from "../src/lib/tools";
import { waitForToolReady } from "./readiness";

/**
 * Category architecture: two-level sections (PDF/Image/Document/Converter/
 * Text/Data/Utilities) with subcategories, plus legacy ?cat= alias support.
 */

const card = (page: Page, title: string) =>
  page.locator("main").getByRole("heading", { name: title, exact: true });

const SECTION_PDF = [
  "Merge PDF", "Split PDF", "Organize PDF", "Extract PDF Pages", "Rotate PDF",
  "Optimize PDF", "Add Watermark", "Page Numbers", "Add Images to PDF",
];
const SECTION_CONVERTER = ["PDF to JPG", "PDF to Excel", "JPG to PDF", "Image to PDF"];
const SECTION_TEXT = [
  "Word Counter", "Character Counter", "Case Converter", "Text Reverser", "Markdown Editor",
];

test.describe("Category architecture — sections", () => {
  test("homepage renders section cards only for sections with live tools", async ({ page }) => {
    await page.goto("/");
    const main = page.locator("main");
    await expect(main.getByRole("link", { name: /PDF Tools/ })).toBeVisible();
    await expect(main.getByRole("link", { name: /Converter Tools/ })).toBeVisible();
    await expect(main.getByRole("link", { name: /Image Tools/ })).toBeVisible();
    await expect(main.getByRole("link", { name: /Text Tools/ })).toBeVisible();
    await expect(main.getByRole("link", { name: /Document Tools/ })).toBeVisible();
    // empty sections are hidden until they have live tools
    await expect(main.getByRole("link", { name: /Data Tools/ })).not.toBeVisible();
    await expect(main.getByRole("link", { name: /Utilities/ })).not.toBeVisible();
  });

  test("?cat=pdf filters to PDF section only", async ({ page }) => {
    await page.goto("/tools?cat=pdf");
    for (const t of SECTION_PDF) await expect(card(page, t)).toBeVisible();
    for (const t of SECTION_CONVERTER) await expect(card(page, t)).not.toBeVisible();
  });

  test("?cat=converter filters to converter section only", async ({ page }) => {
    await page.goto("/tools?cat=converter");
    for (const t of SECTION_CONVERTER) await expect(card(page, t)).toBeVisible();
    await expect(card(page, "Merge PDF")).not.toBeVisible();
  });

  test("section pill click filters the directory", async ({ page }) => {
    await page.goto("/tools");
    await page.getByRole("button", { name: "Converter Tools", exact: true }).click();
    await expect(card(page, "PDF to JPG")).toBeVisible();
    await expect(card(page, "Merge PDF")).not.toBeVisible();
  });

  test("subcategory pills narrow within a section", async ({ page }) => {
    await page.goto("/tools?cat=pdf");
    await page.getByRole("button", { name: "Optimize", exact: true }).click();
    await expect(card(page, "Optimize PDF")).toBeVisible();
    await expect(card(page, "Merge PDF")).not.toBeVisible();
    await expect(card(page, "Add Watermark")).not.toBeVisible();
  });

  test("dotted param ?cat=pdf.edit selects section + subcategory", async ({ page }) => {
    await page.goto("/tools?cat=pdf.edit");
    await expect(card(page, "Add Watermark")).toBeVisible();
    await expect(card(page, "Page Numbers")).toBeVisible();
    await expect(card(page, "Merge PDF")).not.toBeVisible();
    await expect(card(page, "PDF to JPG")).not.toBeVisible();
  });

  test("?cat=image filters to Image section only", async ({ page }) => {
    await page.goto("/tools?cat=image");
    await expect(card(page, "Image Resizer")).toBeVisible();
    await expect(card(page, "Merge PDF")).not.toBeVisible();
    await expect(card(page, "Image to PDF")).not.toBeVisible();
  });

  test("?cat=text filters to Text section only", async ({ page }) => {
    await page.goto("/tools?cat=text");
    for (const t of SECTION_TEXT) await expect(card(page, t)).toBeVisible();
    await expect(card(page, "Merge PDF")).not.toBeVisible();
    await expect(card(page, "Image Resizer")).not.toBeVisible();
  });

  test("?cat=document filters to Document section only", async ({ page }) => {
    await page.goto("/tools?cat=document");
    for (const t of [
      "DOCX to PDF", "DOCX to HTML", "DOCX to Text", "TXT to DOCX", "RTF to Text",
    ]) await expect(card(page, t)).toBeVisible();
    await expect(card(page, "Merge PDF")).not.toBeVisible();
    await expect(card(page, "Word Counter")).not.toBeVisible();
  });
});

test.describe("Category architecture — legacy ?cat= compatibility", () => {
  test("?cat=organize → PDF organize tools only", async ({ page }) => {
    await page.goto("/tools?cat=organize");
    await expect(card(page, "Merge PDF")).toBeVisible();
    await expect(card(page, "Rotate PDF")).toBeVisible();
    await expect(card(page, "Optimize PDF")).not.toBeVisible();
    await expect(card(page, "Add Watermark")).not.toBeVisible();
    await expect(card(page, "PDF to JPG")).not.toBeVisible();
  });

  test("?cat=optimize → Optimize PDF only", async ({ page }) => {
    await page.goto("/tools?cat=optimize");
    await expect(card(page, "Optimize PDF")).toBeVisible();
    await expect(card(page, "Merge PDF")).not.toBeVisible();
  });

  test("?cat=edit → PDF edit tools only", async ({ page }) => {
    await page.goto("/tools?cat=edit");
    await expect(card(page, "Add Watermark")).toBeVisible();
    await expect(card(page, "Merge PDF")).not.toBeVisible();
  });

  test("?cat=security → live security tools listed", async ({ page }) => {
    await page.goto("/tools?cat=security");
    await expect(card(page, "Protect PDF")).toBeVisible();
    await expect(card(page, "Unlock PDF")).toBeVisible();
    await expect(card(page, "Merge PDF")).not.toBeVisible();
  });

  test("?cat=convert → converter section (legacy alias)", async ({ page }) => {
    await page.goto("/tools?cat=convert");
    for (const t of SECTION_CONVERTER) await expect(card(page, t)).toBeVisible();
    await expect(card(page, "Merge PDF")).not.toBeVisible();
  });
});

test.describe("Category architecture — integrity", () => {
  test("every registered tool card links to a working route", async ({ page }) => {
    test.setTimeout(600000); // visits every live tool route — scales with registry size
    await page.goto("/tools");
    const hrefs = await page.locator("main a[href^='/tools/']").evaluateAll((els) =>
      [...new Set(els.map((e) => (e as HTMLAnchorElement).getAttribute("href")!))]
    );
    // Every live registry entry is a link; "soon" tools render as non-link cards.
    expect(hrefs.length).toBe(liveTools().length);
    expect([...hrefs].sort()).toEqual(liveTools().map(({ slug }) => `/tools/${slug}`).sort());
    const tabs = [page, await page.context().newPage(), await page.context().newPage()];
    try {
      await Promise.all(tabs.map(async (tab, index) => {
        for (let item = index; item < hrefs.length; item += tabs.length) {
          const href = hrefs[item];
          const res = await tab.goto(href, { waitUntil: "domcontentloaded" });
          expect(res?.status(), `${href} status`).toBe(200);
          await expect(tab.locator("h1"), `${href} heading`).toBeVisible();
          await waitForToolReady(tab, href.slice("/tools/".length));
          await expect(tab.getByText("This tool failed to load.", { exact: true }), href).toHaveCount(0);
        }
      }));
    } finally {
      await Promise.all(tabs.slice(1).map((tab) => tab.close()));
    }
    // PDF security tools keep their routes too
    for (const slug of ["protect-pdf", "unlock-pdf"]) {
      const res = await page.goto(`/tools/${slug}`);
      // A repeated (possibly cached) navigation may legitimately return 304.
      expect([200, 304], `/tools/${slug} status`).toContain(res?.status());
      await expect(page.locator("h1"), `/tools/${slug} heading`).toBeVisible();
    }
  });
});
