// Aggregates Lighthouse JSON reports into median tables + per-page diagnostics.
const fs = require("fs");
const path = require("path");
const DIR = path.join(__dirname, "..", "audit-logs", "lighthouse-baseline");

const files = fs.readdirSync(DIR).filter((f) => f.endsWith(".json"));
const groups = new Map(); // key: "<page>|<preset>" -> [reports]
for (const f of files) {
  const m = f.match(/^(.*)-(mobile|desktop)-(\d+)\.json$/);
  if (!m) continue;
  const key = `${m[1]}|${m[2]}`;
  if (!groups.has(key)) groups.set(key, []);
  groups.get(key).push({ file: f, report: JSON.parse(fs.readFileSync(path.join(DIR, f), "utf8")) });
}

const med = (a) => {
  const s = [...a].filter((v) => typeof v === "number" && isFinite(v)).sort((x, y) => x - y);
  if (!s.length) return null;
  const mid = s.length >> 1;
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
};
const r1 = (v) => (v == null ? "—" : typeof v === "number" ? v.toFixed(1) : v);

const num = (r, id) => {
  const a = r.audits[id];
  return a && a.numericValue != null ? a.numericValue : null;
};

// JS transfer bytes + script eval ms from network-requests / mainthread-work-breakdown
function jsStats(r) {
  const nr = r.audits["network-requests"];
  let jsBytes = 0, totalBytes = 0;
  if (nr && nr.details && nr.details.items) {
    for (const i of nr.details.items) {
      const sz = i.transferSize || 0;
      totalBytes += sz;
      if (i.resourceType === "Script") jsBytes += sz;
    }
  }
  const mt = r.audits["mainthread-work-breakdown"];
  let evalMs = null, mainMs = null;
  if (mt && mt.details && mt.details.items) {
    mainMs = mt.details.items.reduce((s, i) => s + (i.duration || 0), 0);
    const se = mt.details.items.find((i) => /script evaluation/i.test(i.groupLabel || ""));
    evalMs = se ? se.duration : null;
  }
  return { jsBytes, totalBytes, evalMs, mainMs };
}

const rows = [];
for (const [key, runs] of groups) {
  const [page, preset] = key.split("|");
  const rs = runs.map((x) => x.report);
  const scores = rs.map((r) => r.categories.performance.score);
  const g = (id) => med(rs.map((r) => num(r, id)));
  const js = med(runs.map((x) => jsStats(x.report).jsBytes));
  const ev = med(runs.map((x) => jsStats(x.report).evalMs));
  const mm = med(runs.map((x) => jsStats(x.report).mainMs));
  const tb = med(rs.map((r) => num(r, "total-byte-weight")));
  rows.push({
    page, preset,
    score: med(scores),
    lcp: g("largest-contentful-paint"),
    fcp: g("first-contentful-paint"),
    tbt: g("total-blocking-time"),
    cls: g("cumulative-layout-shift"),
    si: g("speed-index"),
    ttfb: g("server-response-time"),
    jsKB: js == null ? null : js / 1024,
    evalMs: ev,
    mainMs: mm,
    totalKB: tb == null ? null : tb / 1024,
    runs: rs.length,
    files: runs.map((x) => x.file),
  });
}

const order = { mobile: 0, desktop: 1 };
rows.sort((a, b) => order[a.preset] - order[b.preset] || (a.page < b.page ? -1 : 1));

const fmt = (v, d = 0) => (v == null ? "—" : typeof v === "number" ? v.toFixed(d) : v);
console.log("page".padEnd(34), "preset".padEnd(8), "score".padStart(6), "LCP".padStart(8), "FCP".padStart(8), "TBT".padStart(8), "CLS".padStart(6), "SI".padStart(8), "TTFB".padStart(7), "JS KB".padStart(7), "Eval ms".padStart(8), "Main ms".padStart(8), "runs");
for (const r of rows) {
  console.log(
    r.page.padEnd(34), r.preset.padEnd(8),
    fmt(r.score, 2).padStart(6), fmt(r.lcp).padStart(8), fmt(r.fcp).padStart(8),
    fmt(r.tbt).padStart(8), fmt(r.cls, 3).padStart(6), fmt(r.si).padStart(8),
    fmt(r.ttfb).padStart(7), fmt(r.jsKB, 0).padStart(7), fmt(r.evalMs, 0).padStart(8),
    fmt(r.mainMs, 0).padStart(8), String(r.runs).padStart(4)
  );
}
fs.writeFileSync(path.join(DIR, "summary.json"), JSON.stringify(rows, null, 2));
console.log("\nWrote summary.json");
