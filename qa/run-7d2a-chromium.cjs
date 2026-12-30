const { spawnSync } = require("child_process");
const fs = require("fs");
const r = spawnSync("npx", ["playwright", "test", "--config=qa/playwright.7d2a.config.ts", "video-7d2a.spec.ts", "--project=chromium", "--reporter=json"], { encoding: "utf8", shell: true, env: { ...process.env, TOOLQUBE_BASE_URL: process.env.TOOLQUBE_BASE_URL || "http://localhost:3100" } });
fs.writeFileSync("audit-logs/performance-phase-7d2a/chromium-results.json", r.stdout || "");
if (r.stderr) fs.writeFileSync("audit-logs/performance-phase-7d2a/chromium-results.stderr.log", r.stderr);
console.log("STATUS", r.status, "STDOUT_LEN", (r.stdout || "").length);
if (r.stdout && r.stdout.trim().startsWith("{")) {
  const j = JSON.parse(r.stdout);
  console.log("stats", JSON.stringify(j.stats));
  for (const s of j.suites) for (const sp of s.specs) for (const t of sp.tests) console.log(t.status, sp.title);
} else {
  console.log((r.stdout || "").slice(0, 3000));
  console.log("STDERR", (r.stderr || "").slice(0, 3000));
}
process.exit(r.status ?? 1);