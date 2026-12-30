const pw = require("playwright");
const fs = require("fs");
const path = require("path");
const FIX = path.resolve(__dirname, "..", "qa", "media-fixtures", "landscape-av.mp4");
const BASE = process.env.TOOLQUBE_BASE_URL || "http://localhost:3100";

(async () => {
  const browser = await pw.chromium.launch();
  const out = [];
  for (const iterations of [3]) {
    for (const c of [{ label: "full-3", end: "3.977733", loops: "3" }, { label: "full-2", end: "3.977733", loops: "2" }, { label: "short-3", end: "3", loops: "3" }]) {
      for (let i = 0; i < iterations; i++) {
        const page = await browser.newPage();
        const logs = [];
        page.on("pageerror", (e) => logs.push("pageerror: " + e.message));
        page.on("console", (m) => { if (m.type() === "error") logs.push("console: " + m.text().slice(0, 500)); });
        await page.goto(`${BASE}/tools/video-loop-maker`, { waitUntil: "domcontentloaded" });
        await page.waitForTimeout(1800);
        await page.locator('input[type="file"]').first().setInputFiles(FIX);
        await page.waitForFunction(() => {
          const v = document.querySelector('video[aria-label="Source video"]');
          const end = [...document.querySelectorAll('input[type="number"]')].find((x) => x.closest("label")?.textContent?.includes("End (seconds)"));
          return v && isFinite(v.duration) && v.duration > 0 && end && end.value !== "";
        }, null, { timeout: 60000 });
        await page.getByLabel("End (seconds)").fill(c.end);
        await page.getByLabel(/Repetitions/).fill(c.loops);
        const t0 = Date.now();
        await page.getByRole("button", { name: "Create loop", exact: true }).click().catch(() => {});
        let result = null;
        const deadline = Date.now() + 90000;
        while (Date.now() < deadline) {
          if (await page.locator("[data-testid='result-download']").first().isVisible().catch(() => false)) { result = "result"; break; }
          await page.waitForTimeout(400);
        }
        const err = await page.locator('[role="alert"]').allTextContents().catch(() => []);
        out.push({ case: c.label, iteration: i + 1, ms: Date.now() - t0, result, errors: err.filter(Boolean).slice(0, 2), logs: logs.slice(0, 4) });
        console.log(c.label, i + 1, result, Date.now() - t0, JSON.stringify(err.filter(Boolean).slice(0, 1)));
        await page.close();
      }
    }
  }
  fs.writeFileSync(path.join(__dirname, "..", "audit-logs", "performance-phase-7d2a", "loop-repro.json"), JSON.stringify(out, null, 2));
  await browser.close();
  console.log("LOOP_REPRO_DONE");
})();