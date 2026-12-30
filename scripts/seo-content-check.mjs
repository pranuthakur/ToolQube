#!/usr/bin/env node
/**
 * ToolQube SEO content audit — validates src/lib/seo/categories/*.ts records
 * against the TOOLS registry and writes a machine-readable coverage report.
 *
 * Usage: node scripts/seo-content-check.mjs
 * Output: docs/seo-content-coverage.json + console summary. Exits 1 on failure.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SEO_DIR = path.join(ROOT, "src/lib/seo/categories");
const CATEGORY_FILES = ["pdf", "image", "text", "converter", "document", "developer", "audio", "video", "calculator", "utility", "color"];
const MOJIBAKE = /[ÂÃâ][\u0080-\u00FF\u0152\u0153\u2013-\u201E\u2020-\u2022\u20AC\u2122]/;
const PLACEHOLDER = /\b(todo|lorem ipsum|fixme|xxx+)\b|\[(insert|your|todo)[^\]]*\]/i;
const INJECTION = /<[a-zA-Z!/][^>]*>/;

// --- registry inventory (same parsing approach as seo-validate.mjs) ---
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
const liveSlugs = new Set(live.map((t) => t.slug));

// --- load SEO records: transpile each category module (type-only imports are erased) ---
function loadModule(file) {
  const source = fs.readFileSync(file, "utf8");
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  });
  const module = { exports: {} };
  const fn = new Function("exports", "require", "module", "__filename", "__dirname", outputText);
  fn(module.exports, () => { throw new Error("SEO content modules must not have runtime imports"); }, module, file, path.dirname(file));
  return module.exports;
}

const records = {};
const loadErrors = [];
for (const name of CATEGORY_FILES) {
  const file = path.join(SEO_DIR, `${name}.ts`);
  if (!fs.existsSync(file)) { loadErrors.push(`missing file ${name}.ts`); continue; }
  try {
    const mod = loadModule(file);
    const key = Object.keys(mod)[0];
    const table = mod[key];
    if (!table || typeof table !== "object") { loadErrors.push(`${name}.ts: no exported record table`); continue; }
    for (const [slug, rec] of Object.entries(table)) records[slug] = { ...(rec ?? {}), __category: name };
  } catch (e) {
    loadErrors.push(`${name}.ts: ${String(e).slice(0, 160)}`);
  }
}

// --- checks ---
const failures = [];
const warnings = [];
const fail = (slug, check, detail) => failures.push({ slug, check, detail });
const warn = (slug, check, detail) => warnings.push({ slug, check, detail });

const recordSlugs = Object.keys(records);
const dupRecordSlugs = recordSlugs.filter((s, i) => recordSlugs.indexOf(s) !== i);
if (dupRecordSlugs.length) fail("*", "duplicate-record-slug", dupRecordSlugs.join(", "));

const missing = [...liveSlugs].filter((s) => !records[s]);
const orphan = recordSlugs.filter((s) => !liveSlugs.has(s));
if (missing.length) fail("*", "missing-records", `${missing.length}: ${missing.slice(0, 10).join(", ")}`);
if (orphan.length) fail("*", "orphan-records", `${orphan.length}: ${orphan.slice(0, 10).join(", ")}`);

const seoTitles = new Map(), metaDescs = new Map();
const introMap = new Map();
const descLengths = { short: [], long: [] };
const titleLengths = [];
const coverage = [];

const allText = (rec) => [
  rec.seoTitle, rec.metaDescription, rec.introduction,
  ...(rec.howToUse ?? []), ...(rec.useCases ?? []),
  rec.supportedFormats ?? "", rec.limitations ?? "",
  ...(rec.faqs ?? []).flatMap((f) => [f.q, f.a]),
].filter(Boolean).join(" ");

for (const slug of liveSlugs) {
  const rec = records[slug];
  if (!rec) { coverage.push({ slug, status: "missing" }); continue; }
  const problems = [];
  if (!rec.seoTitle?.trim()) problems.push("empty seoTitle");
  if (!rec.metaDescription?.trim()) problems.push("empty metaDescription");
  if (!rec.introduction?.trim()) problems.push("empty introduction");
  if (!Array.isArray(rec.howToUse) || rec.howToUse.length < 3) problems.push(`howToUse=${rec.howToUse?.length ?? 0}<3`);
  if (!Array.isArray(rec.useCases) || rec.useCases.length < 2) problems.push(`useCases=${rec.useCases?.length ?? 0}<2`);
  if (!Array.isArray(rec.faqs) || rec.faqs.length < 2) problems.push(`faqs=${rec.faqs?.length ?? 0}<2`);
  if (problems.length) fail(slug, "incomplete-record", problems.join("; "));

  const text = allText(rec);
  if (MOJIBAKE.test(text)) fail(slug, "mojibake", "corrupted characters in SEO content");
  if (PLACEHOLDER.test(text)) fail(slug, "placeholder", "placeholder text detected");
  if (INJECTION.test(text)) fail(slug, "html-injection", "markup-like content in text field");

  if (rec.seoTitle) {
    titleLengths.push(rec.seoTitle.length);
    if (seoTitles.has(rec.seoTitle)) fail(slug, "dup-seo-title", `same as ${seoTitles.get(rec.seoTitle)}`);
    else seoTitles.set(rec.seoTitle, slug);
  }
  if (rec.metaDescription) {
    if (metaDescs.has(rec.metaDescription)) fail(slug, "dup-meta-description", `same as ${metaDescs.get(rec.metaDescription)}`);
    else metaDescs.set(rec.metaDescription, slug);
    if (rec.metaDescription.length < 70) descLengths.short.push(slug);
    if (rec.metaDescription.length > 160) descLengths.long.push(slug);
  }
  if (rec.introduction) {
    const norm = rec.introduction.toLowerCase().replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ").trim();
    if (introMap.has(norm)) fail(slug, "dup-introduction", `identical to ${introMap.get(norm)}`);
    else introMap.set(norm, slug);
  }
  coverage.push({
    slug,
    category: live.find((t) => t.slug === slug)?.section ?? "",
    seoTitle: rec.seoTitle ?? "",
    metaDescriptionLength: rec.metaDescription?.length ?? 0,
    hasIntroduction: Boolean(rec.introduction),
    howToSteps: rec.howToUse?.length ?? 0,
    useCases: rec.useCases?.length ?? 0,
    faqCount: rec.faqs?.length ?? 0,
    hasFormats: Boolean(rec.supportedFormats),
    hasLimitations: Boolean(rec.limitations),
    status: problems.length ? "incomplete" : "ok",
  });
}

// --- near-duplicate detection (normalized word 3-gram containment) ---
function shingles(text, n = 3) {
  const words = text.toLowerCase().replace(/[^a-z0-9 ]/g, " ").split(/\s+/).filter(Boolean);
  const set = new Set();
  for (let i = 0; i + n <= words.length; i++) set.add(words.slice(i, i + n).join(" "));
  return set;
}
function similarity(a, b) {
  if (!a.size || !b.size) return 0;
  let inter = 0;
  for (const s of a) if (b.has(s)) inter++;
  return inter / Math.min(a.size, b.size);
}
const introShingles = new Map();
for (const slug of liveSlugs) {
  const rec = records[slug];
  if (!rec?.introduction) continue;
  introShingles.set(slug, shingles(rec.introduction));
}
const similarPairs = [];
const slugs = [...introShingles.keys()];
for (let i = 0; i < slugs.length; i++) {
  for (let j = i + 1; j < slugs.length; j++) {
    const sim = similarity(introShingles.get(slugs[i]), introShingles.get(slugs[j]));
    if (sim >= 0.9) fail(slugs[i], "near-dup-introduction", `${slugs[j]} similarity=${sim.toFixed(2)}`);
    else if (sim >= 0.75) similarPairs.push([sim, slugs[i], slugs[j]]);
  }
}
similarPairs.sort((a, b) => b[0] - a[0]);
for (const [sim, a, b] of similarPairs.slice(0, 15)) warn(a, "similar-introduction", `${b} similarity=${sim.toFixed(2)}`);

// --- report ---
fs.mkdirSync(path.join(ROOT, "docs"), { recursive: true });
const reportPath = path.join(ROOT, "docs/seo-content-coverage.json");
fs.writeFileSync(reportPath, JSON.stringify({
  generatedAt: new Date().toISOString(),
  liveTools: live.length,
  recordsFound: recordSlugs.length,
  coverage: coverage.length,
  ok: coverage.filter((c) => c.status === "ok").length,
  missing: missing.length,
  orphan: orphan.length,
  duplicateSeoTitles: seoTitles.size !== recordSlugs.length ? recordSlugs.length - seoTitles.size : 0,
  shortDescriptions: descLengths.short.length,
  longDescriptions: descLengths.long.length,
  avgTitleLength: titleLengths.length ? Math.round(titleLengths.reduce((a, b) => a + b, 0) / titleLengths.length) : 0,
  similarIntroductionPairs: similarPairs.length,
  failures: failures.length,
  tools: coverage,
}, null, 2));

console.log(`SEO content audit — ${live.length} live tools`);
console.log(`Records: ${recordSlugs.length} | Coverage: ${coverage.filter((c) => c.status === "ok").length}/${live.length} ok`);
console.log(`Missing: ${missing.length} | Orphan: ${orphan.length} | Load errors: ${loadErrors.length}`);
console.log(`Unique seoTitles: ${seoTitles.size} | Unique metaDescriptions: ${metaDescs.size}`);
console.log(`Desc <70: ${descLengths.short.length} | >160: ${descLengths.long.length} | Avg title len: ${titleLengths.length ? Math.round(titleLengths.reduce((a, b) => a + b, 0) / titleLengths.length) : 0}`);
console.log(`Similar intro pairs (>=0.75): ${similarPairs.length} | Failures: ${failures.length} | Warnings: ${warnings.length}`);
if (loadErrors.length) { console.log("LOAD ERRORS:"); loadErrors.forEach((e) => console.log("  " + e)); }
if (failures.length) {
  console.log("\nFAILURES:");
  const byCheck = {};
  for (const f of failures) (byCheck[f.check] = byCheck[f.check] || []).push(f);
  for (const [check, list] of Object.entries(byCheck)) {
    console.log(`  ${check}: ${list.length}`);
    list.slice(0, 8).forEach((f) => console.log(`    ${f.slug} — ${f.detail}`));
    if (list.length > 8) console.log(`    … and ${list.length - 8} more`);
  }
}
if (warnings.length) {
  console.log("\nWARNINGS (similar introductions, review only):");
  warnings.slice(0, 10).forEach((w) => console.log(`  ${w.slug} — ${w.detail}`));
}
if (failures.length || loadErrors.length) process.exit(1);
console.log(`\nCoverage report written to docs/seo-content-coverage.json`);
