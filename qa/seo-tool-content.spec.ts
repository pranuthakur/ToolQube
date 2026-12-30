import { test, expect } from "@playwright/test";

const BASE = process.env.TOOLQUBE_BASE_URL ?? "http://localhost:3000";

// One representative live tool per category — verifies server-rendered
// Phase 4 SEO content (how-to, use cases, formats/limitations, FAQs).
const CATEGORY_SAMPLES: { slug: string; category: string }[] = [
  { slug: "merge-pdf", category: "pdf" },
  { slug: "image-resizer", category: "image" },
  { slug: "word-counter", category: "text" },
  { slug: "csv-to-json", category: "converter" },
  { slug: "docx-to-text", category: "document" },
  { slug: "json-formatter", category: "developer" },
  { slug: "audio-trimmer", category: "audio" },
  { slug: "video-trimmer", category: "video" },
  { slug: "mortgage-calculator", category: "calculator" },
  { slug: "pomodoro-timer", category: "utility" },
  { slug: "css-flexbox-generator", category: "color" },
];

const MOJIBAKE = /[ÂÃâ][\u0080-\u00FF\u0152\u0153\u2013-\u201E\u2020-\u2022\u20AC\u2122]/;

function meta(html: string, name: string): string | null {
  const m = html.match(new RegExp(`<meta[^>]+(?:name|property)="${name}"[^>]+content="([^"]*)"`))
    ?? html.match(new RegExp(`<meta[^>]+content="([^"]*)"[^>]+(?:name|property)="${name}"`));
  return m ? m[1] : null;
}

for (const { slug, category } of CATEGORY_SAMPLES) {
  test(`/${slug} renders server-side SEO content (${category})`, async ({ request }) => {
    const res = await request.get(`/tools/${slug}`);
    expect(res.status()).toBe(200);
    const html = await res.text();

    // Metadata
    const title = html.match(/<title>([^<]*)<\/title>/)?.[1] ?? "";
    expect(title).toContain("ToolQube");
    const desc = meta(html, "description") ?? "";
    expect(desc.length).toBeGreaterThanOrEqual(70);
    expect(desc.length).toBeLessThanOrEqual(200);
    expect(desc).not.toMatch(MOJIBAKE);
    expect(html).toMatch(new RegExp(`<link rel="canonical" href="https://[^"]*/tools/${slug}"`));
    expect(meta(html, "robots") ?? "").not.toContain("noindex");
    expect((html.match(/<h1[\s>]/g) ?? []).length).toBe(1);

    // Server-rendered SEO sections (no JS required)
    expect(html).toContain("How to use");
    expect(html).toContain("<ol");
    expect(html).toContain("Common use cases");
    expect(html).toContain("Frequently asked questions");
    expect(html).toContain("<details");
    expect(html).toContain("<summary");

    // No encoding corruption anywhere in SEO content
    expect(html).not.toMatch(MOJIBAKE);
  });
}

test("PDF security pages render SEO sections", async ({ request }) => {
  for (const slug of ["protect-pdf", "unlock-pdf"]) {
    const res = await request.get(`/tools/${slug}`);
    expect(res.status()).toBe(200);
    const html = await res.text();
    expect(html).toContain("How to use");
    expect(html).toContain("Frequently asked questions");
    expect(meta(html, "robots") ?? "").not.toContain("noindex");
  }
});

test("SEO sections render below the tool header", async ({ request }) => {
  const res = await request.get("/tools/merge-pdf");
  const html = await res.text();
  const headerEnd = html.indexOf("</header>");
  const howToIdx = html.indexOf("How to use");
  expect(headerEnd).toBeGreaterThan(-1);
  expect(howToIdx).toBeGreaterThan(headerEnd);
});

test("tool pages across categories have unique descriptions", async ({ request }) => {
  const descs = new Map<string, string>();
  for (const { slug } of CATEGORY_SAMPLES) {
    const res = await request.get(`/tools/${slug}`);
    const html = await res.text();
    const desc = meta(html, "description") ?? "";
    expect(descs.has(desc)).toBe(false);
    descs.set(desc, slug);
  }
});
