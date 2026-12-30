import { execSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const OUT = path.resolve(process.cwd(), "audit-logs/performance-phase-7c1/raw");
fs.mkdirSync(OUT, { recursive: true });

const BASE = process.env.TOOLQUBE_BASE_URL || "http://localhost:3100";
const LH = "C:\\Users\\Jatin Thakur\\AppData\\Roaming\\npm\\lighthouse.cmd";
const CHROME = "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe";

const routes = [
  "/",
  "/features",
  "/categories/pdf",
  "/categories/image",
  "/categories/document",
  "/categories/converter",
  "/categories/text",
  "/categories/developer",
  "/categories/audio",
  "/categories/video",
  "/categories/calculator",
  "/categories/utility",
  "/categories/color",
  "/tools/merge-pdf",
  "/tools/image-resizer",
  "/tools/video-trimmer",
  "/tools/protect-pdf",
  "/tools/unlock-pdf",
  "/tools/docx-to-text",
];

const results = [];
for (const route of routes) {
  const safe = route.slice(1).replaceAll("/", "-") || "home";
  const outPath = path.join(OUT, `mobile-${safe}-1.json`);
  const url = BASE + route;
  const start = Date.now();
  try {
    const cmd = `"${LH}" "${url}" --output=json --output-path="${outPath}" --quiet --chrome-flags="--headless=new --no-sandbox --disable-gpu"`;
    execSync(cmd, {
      env: { ...process.env, CHROME_PATH: CHROME },
      maxBuffer: 100 * 1024 * 1024,
      timeout: 180000,
      shell: "cmd.exe",
    });
    const raw = JSON.parse(fs.readFileSync(outPath, "utf8"));
    const cat = raw.categories.performance;
    const row = {
      route,
      score: cat === null ? null : Math.round(cat.score * 100),
      lcp: raw.audits["largest-contentful-paint"]?.numericValue,
      tbt: raw.audits["total-blocking-time"]?.numericValue,
      fcp: raw.audits["first-contentful-paint"]?.numericValue,
      si: raw.audits["speed-index"]?.numericValue,
      tti: raw.audits["interactive"]?.numericValue,
      cls: raw.audits["cumulative-layout-shift"]?.numericValue,
      ttfb: raw.audits["server-response-time"]?.numericValue,
      transferKb: Math.round(
        (raw.audits["network-requests"]?.details?.items || [])
          .reduce((n, r) => n + (r.transferSize || 0), 0) / 1024,
      ),
      requests: (raw.audits["network-requests"]?.details?.items || []).length,
      runtimeError: raw.runtimeError || null,
      elapsedMs: Date.now() - start,
    };
    results.push(row);
    console.log(
      `${route.padEnd(30)} score=${row.score} LCP=${row.lcp} TBT=${row.tbt} OK`,
    );
  } catch (e) {
    const err = { route, error: String(e).slice(0, 200), elapsedMs: Date.now() - start };
    results.push(err);
    console.log(`${route.padEnd(30)} FAILED ${String(e).slice(0, 120)}`);
  }
  fs.writeFileSync(
    path.join(OUT, "00-summary.json"),
    JSON.stringify(results, null, 2),
  );
}
console.log("DONE");
console.log(JSON.stringify(results, null, 2));
