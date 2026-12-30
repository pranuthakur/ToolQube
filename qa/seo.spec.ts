import { test, expect } from "@playwright/test";

const BASE = process.env.TOOLQUBE_BASE_URL ?? "http://localhost:3000";

const STATIC_PAGES = [
  { path: "/", title: /ToolQube — \d+ Free Online Tools/, canonical: "/" },
  { path: "/tools", title: /All \d+ Free Online Tools/, canonical: "/tools" },
  { path: "/features", title: /ToolQube Features/, canonical: "/features" },
  { path: "/about", title: /About ToolQube/, canonical: "/about" },
];

const SECURITY_TOOLS = ["protect-pdf", "unlock-pdf"];
const SAMPLE_TOOLS = [
  "merge-pdf", "split-pdf", "image-resizer", "docx-to-pdf", "pdf-to-jpg",
  "word-counter", "jwt-generator", "audio-noise-gate", "video-channel-mixer",
  "mortgage-calculator", "pomodoro-timer", "css-flexbox-generator",
];
const MOJIBAKE = /[ÂÃâ][\u0080-\u00FF\u0152\u0153\u2013-\u201E\u2020-\u2022\u20AC\u2122]/;

function meta(html: string, name: string): string | null {
  const m = html.match(new RegExp(`<meta[^>]+(?:name|property)="${name}"[^>]+content="([^"]*)"`))
    ?? html.match(new RegExp(`<meta[^>]+content="([^"]*)"[^>]+(?:name|property)="${name}"`));
  return m ? m[1] : null;
}

test.describe("SEO — static pages", () => {
  for (const page of STATIC_PAGES) {
    test(`${page.path} has unique metadata and canonical`, async ({ request }) => {
      const res = await request.get(page.path);
      expect(res.status()).toBe(200);
      const html = await res.text();
      const title = html.match(/<title>([^<]*)<\/title>/)?.[1] ?? "";
      expect(title).toMatch(page.title);
      expect(html).not.toMatch(MOJIBAKE);
      const canon = html.match(/<link rel="canonical" href="([^"]+)"/)?.[1] ?? "";
      expect(canon.startsWith("https://")).toBe(true);
      expect(new URL(canon).pathname).toBe(page.canonical);
      expect(meta(html, "description")).toBeTruthy();
      expect(meta(html, "og:title")).toBeTruthy();
      expect(meta(html, "twitter:card")).toBe("summary_large_image");
      expect(meta(html, "robots") ?? "").not.toContain("noindex");
      expect((html.match(/<h1[\s>]/g) ?? []).length).toBe(1);
    });
  }

  test("homepage and directory do not share title or description", async ({ request }) => {
    const [home, tools] = await Promise.all([request.get("/"), request.get("/tools")]);
    const titleOf = (h: string) => h.match(/<title>([^<]*)<\/title>/)?.[1];
    const homeHtml = await home.text();
    const toolsHtml = await tools.text();
    expect(titleOf(homeHtml)).not.toBe(titleOf(toolsHtml));
    expect(meta(homeHtml, "description")).not.toBe(meta(toolsHtml, "description"));
  });
});

test.describe("SEO — tool pages", () => {
  for (const slug of SAMPLE_TOOLS) {
    test(`/tools/${slug} metadata is clean and canonical`, async ({ request }) => {
      const res = await request.get(`/tools/${slug}`);
      expect(res.status()).toBe(200);
      const html = await res.text();
      const desc = meta(html, "description") ?? "";
      expect(desc).toBeTruthy();
      expect(desc).not.toMatch(MOJIBAKE);
      expect(html).toMatch(new RegExp(`<link rel="canonical" href="https://[^"]*/tools/${slug}"`));
      expect(meta(html, "og:url")).toMatch(new RegExp(`/tools/${slug}$`));
      expect((html.match(/<h1[\s>]/g) ?? []).length).toBe(1);
      expect(html).toContain('"@type":"BreadcrumbList"');
      expect(meta(html, "robots") ?? "").not.toContain("noindex");
    });
  }

  for (const slug of SECURITY_TOOLS) {
    test(`/tools/${slug} is indexable and reachable`, async ({ request }) => {
      const res = await request.get(`/tools/${slug}`);
      expect(res.status()).toBe(200);
      const html = await res.text();
      const robots = meta(html, "robots") ?? "";
      expect(robots).not.toContain("noindex");
      expect(robots).not.toContain("nofollow");
      expect(html).toMatch(new RegExp(`<link rel="canonical" href="https://[^"]*/tools/${slug}"`));
      expect(html).not.toContain("Coming soon");
    });
  }
});

test("sitemap and robots.txt are consistent", async ({ request }) => {
  const [robotsRes, sitemapRes] = await Promise.all([request.get("/robots.txt"), request.get("/sitemap.xml")]);
  expect(robotsRes.status()).toBe(200);
  expect(sitemapRes.status()).toBe(200);
  const robots = await robotsRes.text();
  expect(robots).toContain("Allow: /");
  expect(robots).toMatch(/Sitemap:\s*https?:\/\/\S+\/sitemap\.xml/);
  const xml = await sitemapRes.text();
  const locs = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
  expect(locs.length).toBe(567);
  expect(new Set(locs).size).toBe(locs.length);
  const origin = new URL(locs[0]).origin;
  for (const p of ["/", "/tools", "/features", "/about"]) {
    expect(locs).toContain(p === "/" ? origin : origin + p);
  }
  for (const cat of ["pdf", "image", "text", "converter", "document", "developer", "audio", "video", "calculator", "utility", "color"]) {
    expect(locs).toContain(`${origin}/categories/${cat}`);
  }
  for (const slug of SECURITY_TOOLS) {
    expect(locs.some((u) => u.endsWith(`/tools/${slug}`))).toBe(true);
  }
  expect(locs.some((u) => u.endsWith("/tools/merge-pdf"))).toBe(true);
});

test("canonical consolidation and 404 behavior", async ({ request }) => {
  const slash = await request.get("/tools/merge-pdf/", { maxRedirects: 0 });
  expect([301, 302, 307, 308]).toContain(slash.status());
  const cat = await request.get("/tools?cat=pdf");
  expect(cat.status()).toBe(200);
  expect(await cat.text()).toMatch(/<link rel="canonical" href="https:\/\/[^"]*\/tools"/);
  const missing = await request.get("/tools/definitely-not-a-tool");
  expect(missing.status()).toBe(404);
  expect(await missing.text()).toContain("noindex");
});
