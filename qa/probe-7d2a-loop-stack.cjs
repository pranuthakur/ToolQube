const pw = require("playwright");
const path = require("path");
const FIX = path.resolve(__dirname, "..", "qa", "media-fixtures", "landscape-av.mp4");
const BASE = process.env.TOOLQUBE_BASE_URL || "http://localhost:3100";
const END = process.argv[2] || "3.977733";
const LOOPS = process.argv[3] || "3";
const ATTEMPTS = Number(process.argv[4] || 6);

(async () => {
  const browser = await pw.chromium.launch();
  const results = [];
  for (let i = 0; i < ATTEMPTS; i++) {
    const page = await browser.newPage();
    const logs = [];
    page.on("console", (m) => { if (m.type() === "error") logs.push({ text: m.text(), loc: m.location() }); });
    page.on("pageerror", (e) => logs.push({ pageerror: e.message, stack: e.stack }));
    await page.goto(`${BASE}/tools/video-loop-maker`, { waitUntil: "domcontentloaded" });
    await page.waitForTimeout(1800);
    await page.locator('input[type="file"]').first().setInputFiles(FIX);
    await page.waitForFunction(() => {
      const v = document.querySelector('video[aria-label="Source video"]');
      const end = [...document.querySelectorAll('input[type="number"]')].find((x) => x.closest("label")?.textContent?.includes("End (seconds)"));
      return v && isFinite(v.duration) && v.duration > 0 && end && end.value !== "";
    }, null, { timeout: 60000 });
    await page.getByLabel("End (seconds)").fill(END);
    await page.getByLabel(/Repetitions/).fill(LOOPS);
    const t0 = Date.now();
    await page.getByRole("button", { name: "Create loop", exact: true }).click().catch(() => {});
    let result = null;
    const deadline = Date.now() + 90000;
    while (Date.now() < deadline) {
      if (await page.locator("[data-testid='result-download']").first().isVisible().catch(() => false)) { result = "result"; break; }
      await page.waitForTimeout(400);
    }
    results.push({ attempt: i + 1, result, ms: Date.now() - t0, logs: logs.slice(0, 6) });
    console.log(i + 1, result, Date.now() - t0, JSON.stringify(logs.slice(0, 2)));
    if (result) { await page.close(); continue; }
    await page.close();
  }
  await browser.close();
  console.log("LOOP_STACK_DONE", JSON.stringify(results));
})();