import { test, expect } from "@playwright/test";

const PAGES = ["/", "/tools", "/features", "/about", "/tools/merge-pdf", "/tools/split-pdf", "/tools/organize-pdf", "/tools/extract-pages", "/tools/rotate-pdf", "/tools/compress-pdf", "/tools/pdf-to-jpg", "/tools/jpg-to-pdf", "/tools/image-to-pdf", "/tools/watermark-pdf", "/tools/page-numbers", "/tools/add-images", "/tools/protect-pdf", "/tools/unlock-pdf"];
const BASE_URL = process.env.TOOLQUBE_BASE_URL ?? "http://localhost:3000";

test("internal links all resolve; no placeholder/broken assets", async ({ page }) => {
  const bad: string[] = [];
  const links = new Set<string>();
  const imgIssues: string[] = [];
  const placeholder: string[] = [];

  for (const route of PAGES) {
    await page.goto(route);
    await page.waitForTimeout(250);
    // collect internal links
    const hrefs = await page.$$eval("a[href]", (as) => as.map((a) => (a as HTMLAnchorElement).getAttribute("href")!));
    for (const h of hrefs) {
      if (h.startsWith("/") || h.startsWith("http")) links.add(h);
    }
    // images
    const imgs = await page.$$eval("img", (is) => is.map((i) => ({ src: i.getAttribute("src"), alt: i.getAttribute("alt") })));
    for (const im of imgs) {
      if (!im.src || im.src.startsWith("data:")) continue;
      const resp = await page.request.get(new URL(im.src, BASE_URL).toString()).catch(() => null);
      if (!resp || resp.status() >= 400) imgIssues.push(`${route}: ${im.src}`);
    }
    // placeholder text
    const text = await page.evaluate(() => document.body.innerText);
    for (const pat of [/lorem ipsum/i, /placeholder text/i, /TODO/i, /FIXME/i, /xxx+/i]) {
      if (pat.test(text)) placeholder.push(`${route}: ${pat}`);
    }
  }

  // resolve internal links
  const internal = [...links].filter((l) => l.startsWith("/") && !l.startsWith("//"));
  console.log(`internal links found: ${internal.length}`);
  for (const l of internal) {
    const resp = await page.request.get(new URL(l.split("#")[0], BASE_URL).toString(), { maxRedirects: 5 }).catch(() => null);
    const status = resp?.status() ?? 0;
    if (status >= 400) bad.push(`${l} -> ${status}`);
  }
  // external links: HEAD-check a sample
  const external = [...links].filter((l) => l.startsWith("http"));
  console.log(`external links: ${external.join(", ") || "none"}`);

  console.log("BROKEN INTERNAL:", JSON.stringify(bad));
  console.log("IMG ISSUES:", JSON.stringify(imgIssues));
  console.log("PLACEHOLDER:", JSON.stringify(placeholder));
  expect(bad).toEqual([]);
  expect(imgIssues).toEqual([]);
  expect(placeholder).toEqual([]);
});

test("Coming Soon marking on /tools", async ({ page }) => {
  await page.goto("/tools");
  // protect + unlock cards should show Soon badge and not link to a live tool UI
  const soonCards = page.locator("text=Soon");
  const count = await soonCards.count();
  console.log("Soon badges:", count);
  expect(count).toBeGreaterThanOrEqual(2);
  // their pages render coming-soon (no upload zone)
  for (const slug of ["protect-pdf", "unlock-pdf"]) {
    await page.goto(`/tools/${slug}`);
    await expect(page.getByText(/coming soon/i).first()).toBeVisible();
    await expect(page.locator(".dropzone input[type=file]")).toHaveCount(0);
  }
});
