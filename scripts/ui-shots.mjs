// Usage: node scripts/ui-shots.mjs [tag]
// Captures design-review screenshots against the running server (default :3100).
import { chromium } from "@playwright/test";
import path from "node:path";
import { mkdirSync } from "node:fs";

const TAG = process.argv[2] || "shots";
const BASE = process.env.TOOLQUBE_BASE_URL || "http://localhost:3100";
const OUT = path.resolve("qa/shots", TAG);
mkdirSync(OUT, { recursive: true });

const browser = await chromium.launch();

async function shot(name, url, { width = 1440, height = 900, dark = false, fullPage = false, wait = 900, act } = {}) {
  const ctx = await browser.newContext({ viewport: { width, height }, reducedMotion: "reduce" });
  if (dark) await ctx.addInitScript(() => localStorage.setItem("theme", "dark"));
  const page = await ctx.newPage();
  await page.goto(BASE + url, { waitUntil: "networkidle" });
  await page.waitForTimeout(wait);
  if (act) await act(page);
  await page.screenshot({ path: path.join(OUT, `${name}.png`), fullPage });
  await ctx.close();
  console.log("saved", name);
}

await shot("01-home", "/");
await shot("02-tools", "/tools");
await shot("03-tools-cat-pdf", "/tools?cat=pdf");
await shot("04-tools-cat-image", "/tools?cat=image");
await shot("05-tools-search", "/tools", {
  act: async (page) => {
    await page.locator('input[aria-label="Search tools"]').fill("merge");
    await page.waitForTimeout(600);
  },
});
await shot("06-organize-pdf", "/tools/organize-pdf");
await shot("07-merge-pdf", "/tools/merge-pdf");
await shot("08-image-tool", "/tools/image-resizer");
await shot("09-text-tool", "/tools/word-counter");
await shot("10-doc-tool", "/tools/docx-to-text");
await shot("11-preview-dialog", "/tools/merge-pdf", {
  act: async (page) => {
    await page.locator('input[type="file"][data-upload-ready="true"], input[type="file"]').first()
      .setInputFiles(["qa/fixtures/merge-a.pdf", "qa/fixtures/merge-b.pdf"]);
    await page.getByRole("button", { name: "Merge PDFs", exact: true }).click();
    await page.getByRole("button", { name: "Preview Result", exact: true }).click();
    await page.getByRole("dialog").waitFor();
    await page.waitForTimeout(1500);
  },
});
await shot("12-mobile-home", "/", { width: 390, height: 844 });
await shot("13-mobile-tools", "/tools", { width: 390, height: 844 });
await shot("14-mobile-tool", "/tools/merge-pdf", { width: 390, height: 844 });
await shot("15-dark-home", "/", { dark: true });
await shot("16-dark-tools", "/tools", { dark: true });
await shot("17-dark-tool", "/tools/merge-pdf", { dark: true });

await browser.close();
console.log("done ->", OUT);
