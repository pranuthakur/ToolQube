#!/usr/bin/env node
/**
 * ToolQube SEO validation — run against the production standalone build.
 *
 * Usage:
 *   node scripts/seo-validate.mjs                      # defaults to http://localhost:3100
 *   TOOLQUBE_BASE_URL=https://tool-qube.vercel.app node scripts/seo-validate.mjs
 *   node scripts/seo-validate.mjs --base=http://localhost:3100
 *
 * Verifies rendered HTML (not source metadata): sitemap completeness,
 * canonical URLs, unique titles/descriptions, H1 count, OG/Twitter coverage,
 * BreadcrumbList JSON-LD, mojibake, unexpected noindex, coming-soon indexing,
 * broken routes, and production-domain consistency. Exits 1 on any failure.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const argBase = process.argv.find((a) => a.startsWith("--base="))?.split("=")[1];
const BASE = (argBase ?? process.env.TOOLQUBE_BASE_URL ?? "http://localhost:3100").replace(/\/+$/, "");
const MOJIBAKE = /[ÂÃâ][\u0080-\u00FF\u0152\u0153\u2013-\u201E\u2020-\u2022\u20AC\u2122]/;
const FORBIDDEN = /localhost|127\.0\.0\.1|pdfnova|toolnova/i;

// --- expected inventory from the registry source ---
const toolsSrc = fs.readFileSync(path.join(ROOT, "src/lib/tools.ts"), "utf8");
const slugRe = /slug: "([^"]+)"/g;
const liveSlugs = [];
const soonSlugs = [];
const liveSections = new Set();
const liveCountBySection = new Map();
let m;
while ((m = slugRe.exec(toolsSrc))) {
  const block = toolsSrc.slice(m.index, m.index + 1500);
  const status = block.match(/status: "([^"]+)"/)?.[1];
  const section = block.match(/section: "([^"]+)"/)?.[1];
  if (status === "live") {
    liveSlugs.push(m[1]);
    if (section) {
      liveSections.add(section);
      liveCountBySection.set(section, (liveCountBySection.get(section) ?? 0) + 1);
    }
  } else if (status === "soon") soonSlugs.push(m[1]);
}
const CATEGORY_PATHS = [...liveSections].sort().map((s) => `/categories/${s}`);
const STATIC_PATHS = ["/", "/tools", "/features", "/about"];

const failures = [];
const fail = (check, url, detail) => failures.push({ check, url, detail });
const decode = (s) => (s ?? "")
  .replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#x27;|&apos;/g, "'")
  .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&#x2F;/g, "/");

async function get(url) {
  const res = await fetch(url, { redirect: "follow" });
  return { status: res.status, url: res.url, text: await res.text() };
}

function parseHead(html) {
  const metas = {};
  for (const tag of html.matchAll(/<meta[^>]+>/g)) {
    const name = /(?:name|property)="([^"]+)"/.exec(tag[0])?.[1];
    const content = /content="([^"]*)"/.exec(tag[0])?.[1];
    if (name && content != null) metas[name] = decode(content);
  }
  const pick = (re) => { const x = html.match(re); return x ? decode(x[1].trim()) : null; };
  return {
    title: pick(/<title>([^<]*)<\/title>/),
    description: metas["description"],
    robots: metas["robots"],
    canonical: pick(/<link[^>]+rel="canonical"[^>]+href="([^"]+)"/) ?? pick(/<link[^>]+href="([^"]+)"[^>]+rel="canonical"/),
    ogTitle: metas["og:title"], ogDesc: metas["og:description"], ogUrl: metas["og:url"], ogImage: metas["og:image"],
    twCard: metas["twitter:card"], twTitle: metas["twitter:title"], twDesc: metas["twitter:description"],
    h1Count: (html.match(/<h1[\s>]/g) || []).length,
    ldTypes: [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((x) => {
      try { const j = JSON.parse(x[1]); return j["@type"] ?? "?"; } catch { return "PARSE_ERROR"; }
    }),
    ldJson: [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((x) => {
      try { return JSON.parse(x[1]); } catch { return null; }
    }),
  };
}

// --- 1. sitemap.xml (fetched first: canonicals derive from SITE_URL, not the fetch base) ---
const sitemap = await get(`${BASE}/sitemap.xml`);
let sitemapUrls = [];
let siteOrigin = null;
let expectedSitemapSize = 0;
if (sitemap.status !== 200) fail("sitemap-status", `${BASE}/sitemap.xml`, `HTTP ${sitemap.status}`);
else {
  if (!sitemap.text.includes("<urlset")) fail("sitemap-xml", `${BASE}/sitemap.xml`, "missing <urlset>");
  sitemapUrls = [...sitemap.text.matchAll(/<loc>([^<]+)<\/loc>/g)].map((x) => x[1].trim());
  const origins = new Set(sitemapUrls.map((u) => { try { return new URL(u).origin; } catch { return "INVALID"; } }));
  if (origins.size !== 1 || origins.has("INVALID")) fail("sitemap-origin", `${BASE}/sitemap.xml`, `inconsistent origins: ${[...origins].join(", ")}`);
  else siteOrigin = [...origins][0];
  if (siteOrigin && FORBIDDEN.test(siteOrigin)) fail("sitemap-domain", `${BASE}/sitemap.xml`, `forbidden origin ${siteOrigin}`);
  const dupes = sitemapUrls.filter((u, i) => sitemapUrls.indexOf(u) !== i);
  if (dupes.length) fail("sitemap-dupes", `${BASE}/sitemap.xml`, `${dupes.length} duplicate locs`);
  const expectedSitemap = new Set([
    ...STATIC_PATHS.map((p) => siteOrigin + (p === "/" ? "" : p)),
    ...CATEGORY_PATHS.map((p) => `${siteOrigin}${p}`),
    ...liveSlugs.map((s) => `${siteOrigin}/tools/${s}`),
  ]);
  expectedSitemapSize = expectedSitemap.size;
  const got = new Set(sitemapUrls);
  const missing = [...expectedSitemap].filter((u) => !got.has(u));
  const extra = sitemapUrls.filter((u) => !expectedSitemap.has(u));
  if (missing.length) fail("sitemap-missing", `${BASE}/sitemap.xml`, `${missing.length} expected URLs absent: ${missing.slice(0, 5).join(", ")}`);
  if (extra.length) fail("sitemap-extra", `${BASE}/sitemap.xml`, `${extra.length} unexpected URLs: ${extra.slice(0, 8).join(", ")}`);
}
if (!siteOrigin) siteOrigin = BASE;

// --- 2. robots.txt ---
const robots = await get(`${BASE}/robots.txt`);
if (robots.status !== 200) fail("robots-status", `${BASE}/robots.txt`, `HTTP ${robots.status}`);
else {
  if (!/allow:\s*\//i.test(robots.text)) fail("robots-allow", `${BASE}/robots.txt`, "missing Allow: /");
  const sm = robots.text.match(/Sitemap:\s*(\S+)/i)?.[1];
  if (!sm) fail("robots-sitemap", `${BASE}/robots.txt`, "missing Sitemap: directive");
  else if (sm !== `${siteOrigin}/sitemap.xml`) fail("robots-sitemap", `${BASE}/robots.txt`, `sitemap ${sm} != ${siteOrigin}/sitemap.xml`);
}

// --- 3. per-page checks ---
// Sitemap locs use SITE_URL (production origin); fetch them from the target base instead.
const toFetch = (loc) => BASE + new URL(loc).pathname;
const pages = [
  ...sitemapUrls.map((u) => ({ url: toFetch(u), canonical: u, label: u, expectIndex: true })),
  ...soonSlugs.map((s) => ({ url: `${BASE}/tools/${s}`, canonical: `${siteOrigin}/tools/${s}`, label: `${siteOrigin}/tools/${s}`, expectIndex: false })),
];
const titles = new Map(), descs = new Map();
const shortDescs = [], longDescs = [];
let done = 0;
const CONC = 8;
let cursor = 0;

async function worker() {
  while (cursor < pages.length) {
    const p = pages[cursor++];
    try {
      const res = await get(p.url);
      if (res.status !== 200) { fail("http-status", p.label, `HTTP ${res.status}`); continue; }
      if (res.url.replace(/\/+$/, "") !== p.url.replace(/\/+$/, "")) fail("redirect", p.label, `redirected to ${res.url}`);
      const h = parseHead(res.text);
      if (!h.title) fail("missing-title", p.label, "no <title>");
      else {
        if (MOJIBAKE.test(h.title)) fail("mojibake-title", p.label, h.title);
        if (FORBIDDEN.test(h.title)) fail("branding", p.label, `title: ${h.title}`);
        if (titles.has(h.title)) fail("dup-title", p.label, `same as ${titles.get(h.title)}`);
        else titles.set(h.title, p.label);
      }
      if (!h.description) fail("missing-description", p.label, "no meta description");
      else {
        if (MOJIBAKE.test(h.description)) fail("mojibake-description", p.label, h.description.slice(0, 90));
        if (FORBIDDEN.test(h.description)) fail("branding", p.label, `description: ${h.description.slice(0, 90)}`);
        if (descs.has(h.description)) fail("dup-description", p.label, `same as ${descs.get(h.description)}`);
        else descs.set(h.description, p.label);
        if (h.description.length < 70) shortDescs.push(`${p.label} (${h.description.length})`);
        if (h.description.length > 160) longDescs.push(`${p.label} (${h.description.length})`);
      }
      if (h.canonical !== p.canonical) fail("canonical", p.label, `got ${h.canonical}`);
      if (h.h1Count !== 1) fail("h1-count", p.label, `${h.h1Count} <h1> elements`);
      for (const [k, label] of [["ogTitle", "og:title"], ["ogDesc", "og:description"], ["ogUrl", "og:url"], ["ogImage", "og:image"], ["twCard", "twitter:card"]]) {
        if (!h[k]) fail("missing-og-twitter", p.label, `missing ${label}`);
      }
      if (h.ogUrl && h.ogUrl !== p.canonical) fail("og-url", p.label, `og:url ${h.ogUrl}`);
      if (p.label.includes("/tools/")) {
        if (!h.ldTypes.includes("BreadcrumbList")) fail("breadcrumb-ld", p.label, `types: ${JSON.stringify(h.ldTypes)}`);
      }
      const catMatch = p.label.match(/\/categories\/([a-z-]+)$/);
      if (catMatch) {
        const section = catMatch[1];
        for (const t of ["BreadcrumbList", "CollectionPage", "ItemList"]) {
          if (!h.ldTypes.includes(t)) fail("category-ld", p.label, `missing ${t} (types: ${JSON.stringify(h.ldTypes)})`);
        }
        const itemList = h.ldJson.find((j) => j && j["@type"] === "ItemList");
        const expectedCount = liveCountBySection.get(section) ?? 0;
        if (itemList) {
          const n = itemList.itemListElement?.length ?? 0;
          if (n !== expectedCount) fail("category-itemlist-count", p.label, `${n} items, expected ${expectedCount}`);
          if (itemList.numberOfItems !== expectedCount) fail("category-itemlist-count", p.label, `numberOfItems=${itemList.numberOfItems}, expected ${expectedCount}`);
        }
      }
      const robots = (h.robots ?? "").toLowerCase();
      if (p.expectIndex && robots.includes("noindex")) fail("unexpected-noindex", p.label, h.robots);
      if (!p.expectIndex) {
        if (!robots.includes("noindex")) fail("coming-soon-indexable", p.label, `robots=${h.robots ?? "none"}`);
        if (!robots.includes("follow")) fail("coming-soon-nofollow", p.label, `robots=${h.robots ?? "none"}`);
      }
    } catch (e) {
      fail("fetch-error", p.label, String(e).slice(0, 120));
    }
    done++;
    if (done % 100 === 0) console.log(`  … ${done}/${pages.length} pages checked`);
  }
}
await Promise.all(Array.from({ length: CONC }, worker));

// --- report ---
console.log(`\nSEO validation — ${BASE}`);
console.log(`Inventory: ${liveSlugs.length} live tools, ${soonSlugs.length} coming-soon, ${STATIC_PATHS.length} static pages, ${CATEGORY_PATHS.length} categories`);
console.log(`Sitemap URLs: ${sitemapUrls.length} (expected ${expectedSitemapSize})`);
console.log(`Pages checked: ${pages.length}`);
console.log(`Unique titles: ${titles.size} | Unique descriptions: ${descs.size}`);
console.log(`Short descriptions (<70 chars): ${shortDescs.length}`);
console.log(`Long descriptions (>160 chars): ${longDescs.length}`);
if (failures.length) {
  console.log(`\nFAILURES: ${failures.length}`);
  const byCheck = {};
  for (const f of failures) (byCheck[f.check] = byCheck[f.check] || []).push(f);
  for (const [check, list] of Object.entries(byCheck)) {
    console.log(`  ${check}: ${list.length}`);
    list.slice(0, 8).forEach((f) => console.log(`    ${f.url} — ${f.detail}`));
    if (list.length > 8) console.log(`    … and ${list.length - 8} more`);
  }
  process.exit(1);
}
console.log("\nAll SEO checks passed.");
