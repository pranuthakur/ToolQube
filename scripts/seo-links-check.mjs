#!/usr/bin/env node
/**
 * ToolQube internal link graph audit — crawls the production standalone build
 * and validates the related-tools / contextual-link architecture.
 *
 * Usage:
 *   node scripts/seo-links-check.mjs                      # http://localhost:3100
 *   TOOLQUBE_BASE_URL=http://localhost:3100 node scripts/seo-links-check.mjs
 *   node scripts/seo-links-check.mjs --before             # skip relationship-module checks
 *
 * Outputs docs/seo-internal-link-coverage.json + console summary. Exits 1 on failure.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const args = process.argv.slice(2);
const BASE = (args.find((a) => a.startsWith("--base="))?.slice(7)
  ?? process.env.TOOLQUBE_BASE_URL ?? "http://localhost:3100").replace(/\/$/, "");
const SKIP_MODULE = args.includes("--before");

// ---------- registry ----------
const toolsSrc = fs.readFileSync(path.join(ROOT, "src/lib/tools.ts"), "utf8");
const slugPositions = [...toolsSrc.matchAll(/slug: "([^"]+)"/g)].map((m) => ({ slug: m[1], index: m.index }));
const registry = slugPositions.map(({ slug, index }, k) => {
  const end = slugPositions[k + 1]?.index ?? toolsSrc.length;
  const block = toolsSrc.slice(index, Math.min(end, index + 4000));
  return {
    slug,
    section: block.match(/section: "([^"]+)"/)?.[1] ?? "",
    status: block.match(/status: "([^"]+)"/)?.[1] ?? "",
  };
});
const live = registry.filter((t) => t.status === "live");
const soon = registry.filter((t) => t.status !== "live");
const liveSlugs = new Set(live.map((t) => t.slug));
const soonSlugs = new Set(soon.map((t) => t.slug));
const sectionOf = new Map(registry.map((t) => [t.slug, t.section]));
const CATEGORIES = ["pdf", "image", "document", "converter", "text", "developer", "audio", "video", "calculator", "utility", "color"];

// ---------- relationship module (optional, post-Phase-5) ----------
function transpile(file) {
  const source = fs.readFileSync(file, "utf8");
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  });
  return outputText;
}
const moduleCache = new Map();
function loadTsModule(file) {
  if (moduleCache.has(file)) return moduleCache.get(file).exports;
  const module = { exports: {} };
  moduleCache.set(file, module);
  const fn = new Function("exports", "require", "module", "__filename", "__dirname", transpile(file));
  const requireShim = (id) => {
    if (id === "@/lib/tools") return loadTsModule(path.join(ROOT, "src/lib/tools.ts"));
    if (id.startsWith("@/")) return loadTsModule(path.join(ROOT, "src", id.slice(2)));
    throw new Error(`unexpected import ${id}`);
  };
  fn(module.exports, requireShim, module, file, path.dirname(file));
  return module.exports;
}

const failures = [];
const fail = (check, detail) => failures.push({ check, detail });
let relModule = null;
const relFile = path.join(ROOT, "src/lib/seo/tool-relationships.ts");
if (!SKIP_MODULE) {
  if (!fs.existsSync(relFile)) fail("missing-module", "src/lib/seo/tool-relationships.ts not found");
  else {
    try { relModule = loadTsModule(relFile); }
    catch (e) { fail("module-load", String(e).slice(0, 200)); }
  }
}

// ---------- crawl ----------
const pages = ["/", "/tools", "/features", "/about", "/sitemap.xml".replace("sitemap.xml", "tools"),
  ...CATEGORIES.map((c) => `/categories/${c}`),
  ...live.map((t) => `/tools/${t.slug}`),
  ...soon.map((t) => `/tools/${t.slug}`)];
const uniqPages = [...new Set(pages)];

async function fetchPage(p) {
  const res = await fetch(BASE + p, { redirect: "follow" });
  const html = res.status === 200 ? await res.text() : "";
  return { path: p, status: res.status, html };
}

const CONCURRENCY = 10;
const results = [];
for (let i = 0; i < uniqPages.length; i += CONCURRENCY) {
  results.push(...await Promise.all(uniqPages.slice(i, i + CONCURRENCY).map(fetchPage)));
  if ((i / CONCURRENCY) % 10 === 0) process.stdout.write(`  … ${Math.min(i + CONCURRENCY, uniqPages.length)}/${uniqPages.length}\n`);
}

const byPath = new Map(results.map((r) => [r.path, r]));
const badStatus = results.filter((r) => r.status !== 200);
if (badStatus.length) fail("page-status", badStatus.slice(0, 10).map((r) => `${r.path}=${r.status}`).join(", "));

// extract internal links + related-section links + contextual seo links
const HREF_RE = /href="(\/[^"#]*)"/g;
const graph = new Map(); // page -> Set(internal paths)
const relatedMap = new Map(); // tool slug -> [related slugs]
const contextualMap = new Map(); // tool slug -> [link targets inside seo content]
const allInternalTargets = new Set();

function sectionSlice(html, anchor) {
  const i = html.indexOf(anchor);
  if (i < 0) return "";
  const j = html.indexOf("</section>", i);
  return html.slice(i, j > i ? j : i + 20000);
}

for (const r of results) {
  if (r.status !== 200 || !r.html) continue;
  const links = new Set();
  for (const m of r.html.matchAll(HREF_RE)) {
    let href = m[1];
    if (href.startsWith("//")) continue;
    href = href.split("?")[0].replace(/\/$/, "") || "/";
    links.add(href);
    allInternalTargets.add(href);
  }
  graph.set(r.path, links);
  const tm = r.path.match(/^\/tools\/([^/]+)$/);
  if (tm && liveSlugs.has(tm[1])) {
    const slug = tm[1];
    const rel = sectionSlice(r.html, 'id="related-tools"');
    const relSlugs = [...rel.matchAll(/href="\/tools\/([^"]+)"/g)].map((x) => x[1]);
    if (!SKIP_MODULE && (r.html.split('id="related-tools"').length !== 2 ||
        relSlugs.length !== 6 || (rel.match(/<a /g) ?? []).length !== 7))
      fail("related-section", slug);
    relatedMap.set(slug, relSlugs);
    // contextual links: anchors tagged class*="seo-link" anywhere in page
    const ctx = [...r.html.matchAll(/<a[^>]*class="[^"]*seo-link[^"]*"[^>]*href="\/tools\/([^"]+)"/g)]
      .concat([...r.html.matchAll(/<a[^>]*href="\/tools\/([^"]+)"[^>]*class="[^"]*seo-link[^"]*"/g)]);
    contextualMap.set(slug, ctx.map((x) => x[1]));
  }
}

// ---------- graph metrics ----------
const inCount = new Map();
for (const [from, links] of graph) {
  for (const to of links) inCount.set(to, (inCount.get(to) ?? 0) + 1);
}
// BFS depth from /
const depth = new Map([["/", 0]]);
const queue = ["/"];
while (queue.length) {
  const cur = queue.shift();
  for (const next of graph.get(cur) ?? []) {
    if (!graph.has(next) || depth.has(next)) continue;
    depth.set(next, depth.get(cur) + 1);
    queue.push(next);
  }
}

// broken internal links: targets that are neither crawled pages nor known non-page routes
const NON_PAGE = /^\/(tools|categories|features|about|icon|apple|sitemap|robots|pdf\.worker|_next|favicon)/;
const broken = [...allInternalTargets].filter((t) => {
  if (t === "/" || graph.has(t)) return false;
  // allow asset-ish or known dynamic routes; flag tool/category slugs that 404
  const tm = t.match(/^\/tools\/([^/]+)$/);
  if (tm) return !liveSlugs.has(tm[1]) && !soonSlugs.has(tm[1]);
  const cm = t.match(/^\/categories\/([^/]+)$/);
  if (cm) return !CATEGORIES.includes(cm[1]);
  return false; // other paths (assets handled separately) not flagged here
});
if (broken.length) fail("broken-links", broken.slice(0, 15).join(", "));

// ---------- per-tool related validation ----------
const toolsOut = [];
let relCoverage = 0, selfRec = 0, dupRec = 0, soonRec = 0, badSlugRec = 0, nonCanonRec = 0;
const incoming = new Map();

for (const t of live) {
  const slug = t.slug;
  const rel = relatedMap.get(slug) ?? [];
  const uniq = new Set(rel);
  if (rel.length) relCoverage++;
  if (rel.includes(slug)) selfRec++;
  if (uniq.size !== rel.length) dupRec++;
  for (const rs of rel) {
    if (soonSlugs.has(rs)) soonRec++;
    if (!liveSlugs.has(rs)) badSlugRec++;
  }
  const ctx = contextualMap.get(slug) ?? [];
  for (const cs of ctx) if (!liveSlugs.has(cs)) badSlugRec++;
  toolsOut.push({
    slug,
    category: t.section,
    canonical: `/tools/${slug}`,
    relatedSlugs: rel,
    relatedCount: rel.length,
    contextualLinks: ctx,
    incomingFromOtherPages: (inCount.get(`/tools/${slug}`) ?? 0) - Number(graph.get(`/tools/${slug}`)?.has(`/tools/${slug}`) ?? false),
    incomingInternalLinks: inCount.get(`/tools/${slug}`) ?? 0,
    outgoingInternalLinks: graph.get(`/tools/${slug}`)?.size ?? 0,
    minClickDepth: depth.get(`/tools/${slug}`) ?? null,
    status: "ok",
  });
  incoming.set(slug, inCount.get(`/tools/${slug}`) ?? 0);
}
if (selfRec) fail("self-recommendation", `${selfRec} tool pages recommend themselves`);
if (dupRec) fail("duplicate-recommendation", `${dupRec} tool pages have duplicate related slugs`);
if (soonRec) fail("coming-soon-recommendation", `${soonRec} recommendations point at coming-soon tools`);
if (badSlugRec) fail("invalid-link-target", `${badSlugRec} links point at non-live slugs`);
if (relModule) {
  const missingRel = live.filter((t) => (relatedMap.get(t.slug) ?? []).length === 0).map((t) => t.slug);
  if (missingRel.length) fail("related-coverage", `${missingRel.length} live tools without related section: ${missingRel.slice(0, 10).join(", ")}`);
}

// ---------- relationship module integrity ----------
if (relModule) {
  const GROUPS = relModule.REL_GROUPS ?? [];
  const PAIRS = relModule.REL_PAIRS ?? [];
  const groupSlugs = new Set(GROUPS.flat());
  const pairSlugs = new Set(PAIRS.flat());
  for (const s of [...groupSlugs, ...pairSlugs]) {
    if (!liveSlugs.has(s)) fail("rel-invalid-slug", `${s} in REL_GROUPS/REL_PAIRS is not a live tool`);
  }
  // determinism: resolve twice, compare
  if (typeof relModule.getRelatedSlugs === "function") {
    const probe = live.slice(0, 25);
    for (const t of probe) {
      const a = relModule.getRelatedSlugs(t.slug);
      const b = relModule.getRelatedSlugs(t.slug);
      if (JSON.stringify(a) !== JSON.stringify(b)) fail("rel-nondeterministic", t.slug);
      if (a.includes(t.slug)) fail("rel-self", t.slug);
      if (new Set(a).size !== a.length) fail("rel-dup", t.slug);
      for (const r of a) if (!liveSlugs.has(r)) fail("rel-bad-target", `${t.slug} -> ${r}`);
    }
  }
}

// ---------- aggregates ----------
const inc = toolsOut.map((t) => t.incomingInternalLinks).sort((a, b) => a - b);
const relCounts = toolsOut.map((t) => t.relatedCount);
const depths = toolsOut.map((t) => t.minClickDepth).filter((d) => d != null);
const median = (arr) => arr.length ? (arr.length % 2 ? arr[(arr.length - 1) / 2] : (arr[arr.length / 2 - 1] + arr[arr.length / 2]) / 2) : 0;
const orphans = toolsOut.filter((t) => t.incomingInternalLinks === 0).map((t) => t.slug);

const summary = {
  generatedAt: new Date().toISOString(),
  base: BASE,
  liveTools: live.length,
  pagesCrawled: results.length,
  relatedToolCoverage: `${toolsOut.filter((t) => t.relatedCount > 0).length}/${live.length}`,
  relatedCountMin: Math.min(...relCounts), relatedCountMax: Math.max(...relCounts),
  relatedCountAvg: +(relCounts.reduce((a, b) => a + b, 0) / relCounts.length).toFixed(2),
  incomingLinks: {
    min: inc[0], max: inc[inc.length - 1],
    avg: +(inc.reduce((a, b) => a + b, 0) / inc.length).toFixed(2),
    median: median(inc),
  },
  clickDepth: { min: Math.min(...depths), max: Math.max(...depths) },
  orphanLiveTools: orphans.length,
  brokenInternalLinks: broken.length,
  selfRecommendations: selfRec,
  duplicateRecommendations: dupRec,
  comingSoonRecommendations: soonRec,
  pagesWithoutRelatedSection: toolsOut.filter((t) => t.relatedCount === 0).length,
  failures: failures.length,
};

fs.mkdirSync(path.join(ROOT, "docs"), { recursive: true });
fs.writeFileSync(path.join(ROOT, "docs/seo-internal-link-coverage.json"), JSON.stringify({
  ...summary, tools: toolsOut,
}, null, 2));

console.log(`Internal link audit — ${BASE}`);
console.log(`Pages crawled: ${results.length} | Live tools: ${live.length}`);
console.log(`Related coverage: ${summary.relatedToolCoverage} | Pages w/o section: ${summary.pagesWithoutRelatedSection}`);
console.log(`Related count: min ${summary.relatedCountMin} / max ${summary.relatedCountMax} / avg ${summary.relatedCountAvg}`);
console.log(`Incoming links/tool: min ${summary.incomingLinks.min} / max ${summary.incomingLinks.max} / avg ${summary.incomingLinks.avg} / median ${summary.incomingLinks.median}`);
console.log(`Click depth: min ${summary.clickDepth.min} / max ${summary.clickDepth.max} | Orphans: ${orphans.length} | Broken links: ${broken.length}`);
console.log(`Self-rec: ${selfRec} | Dup-rec: ${dupRec} | Soon-rec: ${soonRec}`);
if (failures.length) {
  console.log("\nFAILURES:");
  failures.slice(0, 30).forEach((f) => console.log(`  ${f.check}: ${f.detail}`));
  if (failures.length > 30) console.log(`  … and ${failures.length - 30} more`);
}
console.log(`\nCoverage report written to docs/seo-internal-link-coverage.json`);
if (failures.length) process.exit(1);
