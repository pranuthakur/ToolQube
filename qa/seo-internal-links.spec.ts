import { test, expect, type APIRequestContext } from "@playwright/test";
import { TOOLS } from "../src/lib/tools";
import { getRelatedSlugs } from "../src/lib/seo/tool-relationships";

const live = TOOLS.filter((t) => t.status === "live");
const liveSet = new Set(live.map((t) => t.slug));
const soonSet = new Set(TOOLS.filter((t) => t.status !== "live").map((t) => t.slug));
const slugOf = new Map(live.map((t) => [t.slug, t]));

/** Extract the related-tools section's /tools/ link targets from rendered HTML. */
function relatedSlugs(html: string): string[] {
  const i = html.indexOf('id="related-tools"');
  if (i < 0) return [];
  const end = html.indexOf("</section>", i);
  const slice = html.slice(i, end > i ? end : html.length);
  return [...slice.matchAll(/href="\/tools\/([^"]+)"/g)].map((m) => m[1]);
}

async function getHtml(request: APIRequestContext, path: string): Promise<string> {
  const res = await request.get(path);
  expect(res.status()).toBe(200);
  return res.text();
}

test("all 552 live tool pages render a valid related-tools section", async ({ request }) => {
  const failures: string[] = [];
  const CHUNK = 25;
  for (let i = 0; i < live.length; i += CHUNK) {
    await Promise.all(live.slice(i, i + CHUNK).map(async (tool) => {
      const tag = tool.slug;
      try {
        const html = await getHtml(request, `/tools/${tool.slug}`);
        const slugs = relatedSlugs(html);
        if (slugs.length < 4 || slugs.length > 6) failures.push(`${tag}: count=${slugs.length}`);
        if (new Set(slugs).size !== slugs.length) failures.push(`${tag}: duplicates`);
        if (slugs.includes(tool.slug)) failures.push(`${tag}: self-recommendation`);
        for (const s of slugs) {
          if (!liveSet.has(s)) failures.push(`${tag}: invalid/soon target ${s}`);
          if (soonSet.has(s)) failures.push(`${tag}: coming-soon target ${s}`);
        }
        // deterministic order matches the architecture
        const expected = getRelatedSlugs(tool.slug);
        if (JSON.stringify(slugs) !== JSON.stringify(expected)) {
          failures.push(`${tag}: order mismatch ${slugs.join(",")} != ${expected.join(",")}`);
        }
        // parent category link inside the section
        if (!html.includes(`href="/categories/${tool.section}"`)) failures.push(`${tag}: missing category link`);
      } catch (e) {
        failures.push(`${tag}: ${String(e).slice(0, 120)}`);
      }
    }));
  }
  expect(failures).toEqual([]);
});

test("related links exist in server-rendered HTML without JavaScript", async ({ request }) => {
  const html = await getHtml(request, "/tools/merge-pdf");
  expect(html).toContain('class="rel-card');
  expect(html).toContain('href="/tools/split-pdf"');
  expect(html).toContain('href="/categories/pdf"');
});

test("cross-category workflow recommendations are present", async ({ request }) => {
  const cases: [string, string][] = [
    ["docx-to-pdf", "merge-pdf"],
    ["image-to-pdf", "merge-pdf"],
    ["video-audio-extractor", "audio-trimmer"],
    ["video-frame-extractor", "image-resizer"],
    ["json-formatter", "json-to-csv"],
    ["color-code-converter", "css-gradient-generator"],
    ["pdf-ocr", "pdf-to-text"],
    ["markdown-to-docx", "docx-to-pdf"],
  ];
  for (const [slug, expected] of cases) {
    const html = await getHtml(request, `/tools/${slug}`);
    expect(relatedSlugs(html), `${slug} should recommend ${expected}`).toContain(expected);
  }
});

test("contextual SEO links render as crawlable anchors", async ({ request }) => {
  const html = await getHtml(request, "/tools/merge-pdf");
  expect(html).toContain('class="seo-link');
  const m = html.match(/<a[^>]*class="[^"]*seo-link[^"]*"[^>]*href="\/tools\/compress-pdf"/)
    ?? html.match(/<a[^>]*href="\/tools\/compress-pdf"[^>]*class="[^"]*seo-link[^"]*"/);
  expect(m, "merge-pdf should contextually link to compress-pdf").toBeTruthy();
});

test("security pages have a related-tools section", async ({ request }) => {
  for (const slug of ["protect-pdf", "unlock-pdf"]) {
    const html = await getHtml(request, `/tools/${slug}`);
    expect(html).toContain('id="related-tools"');
  }
});

test("related-tool cards are keyboard focusable", async ({ page }) => {
  await page.goto("/tools/merge-pdf");
  const card = page.locator(".rel-card").first();
  await card.focus();
  await expect(card).toBeFocused();
  const href = await card.getAttribute("href");
  expect(href).toMatch(/^\/tools\/[a-z0-9-]+$/);
  expect(liveSet.has(href!.replace("/tools/", ""))).toBe(true);
});

test("footer exposes all 11 category landing pages", async ({ request }) => {
  const html = await getHtml(request, "/");
  for (const section of ["pdf", "image", "document", "converter", "text", "developer", "audio", "video", "calculator", "utility", "color"]) {
    expect(html).toContain(`href="/categories/${section}"`);
  }
});

test("category pages still link to every live tool in their section", async ({ request }) => {
  const bySection = new Map<string, string[]>();
  for (const t of live) {
    const arr = bySection.get(t.section) ?? [];
    arr.push(t.slug);
    bySection.set(t.section, arr);
  }
  for (const [section, slugs] of bySection) {
    const html = await getHtml(request, `/categories/${section}`);
    for (const slug of slugs) {
      expect(html, `${section} missing link to ${slug}`).toContain(`href="/tools/${slug}"`);
    }
  }
});
