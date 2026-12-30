const pw = require("playwright");
const fs = require("fs");
const path = require("path");
const FIX = path.resolve(__dirname, "..", "qa", "media-fixtures", "landscape-av.mp4");
const BASE = process.env.TOOLQUBE_BASE_URL || "http://localhost:3100";
const OUT = process.argv[2] || path.join(__dirname, "..", "audit-logs", "performance-phase-7d2a", "loop-diagnosis.json");

(async () => {
  const browser = await pw.chromium.launch();
  const page = await browser.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  const cases = [
    { label: "full-3", end: "3.977733", loops: "3" },
    { label: "full-2", end: "3.977733", loops: "2" },
    { label: "short-3", end: "3", loops: "3" },
    { label: "short-2", end: "3", loops: "2" },
  ];
  const out = { baseURL: BASE, fixture: path.basename(FIX), cases: [], errors };
  for (const c of cases) {
    const rec = { label: c.label, end: c.end, loops: c.loops };
    await page.goto(`${BASE}/tools/video-loop-maker`, { waitUntil: "domcontentloaded" });
    await page.waitForTimeout(2000);
    await page.locator('input[type="file"]').first().setInputFiles(FIX);
    await page.waitForFunction(() => {
      const v = document.querySelector('video[aria-label="Source video"]');
      const end = [...document.querySelectorAll('input[type="number"]')].find((i) => i.closest("label")?.textContent?.includes("End (seconds)"));
      return v && isFinite(v.duration) && v.duration > 0 && end && end.value !== "";
    }, null, { timeout: 60000 });
    await page.getByLabel("End (seconds)").fill(c.end);
    await page.getByLabel(/Repetitions/).fill(c.loops);
    rec.before = await page.evaluate(() => {
      const i = [...document.querySelectorAll('input[type="number"]')].find((x) => x.closest("label")?.textContent?.includes("End (seconds)"));
      return { value: i.value, max: i.max, valid: i.validity.valid, form: i.form.checkValidity() };
    });
    const t0 = Date.now();
    await page.getByRole("button", { name: "Create loop", exact: true }).click().catch(() => {});
    let result = null;
    const deadline = Date.now() + 100000;
    while (Date.now() < deadline) {
      if (await page.locator("[data-testid='result-download']").first().isVisible().catch(() => false)) { result = "result"; break; }
      if (await page.locator('video[aria-label="Exported"]').first().isVisible().catch(() => false)) { result = "media"; break; }
      await page.waitForTimeout(500);
    }
    rec.ms = Date.now() - t0;
    rec.result = result;
    rec.errorText = await page.locator('[role="alert"]').allTextContents().catch(() => []);
    if (result) {
      rec.preview = await page.evaluate(() => {
        const v = document.querySelector('video[aria-label="Exported"]');
        return v ? { duration: v.duration, width: v.videoWidth, height: v.videoHeight } : null;
      });
      try {
        const [dl] = await Promise.all([page.waitForEvent("download", { timeout: 30000 }), page.getByTestId("result-download").first().click()]);
        const p = await dl.path();
        const bytes = fs.readFileSync(p);
        const name = dl.suggestedFilename();
        fs.writeFileSync(path.join(__dirname, "..", "qa", "results", "7d2a", "loop-" + c.label + "-" + name), bytes);
        rec.download = { name, bytes: bytes.length };
      } catch (e) { rec.downloadError = e.message.slice(0, 200); }
    }
    out.cases.push(rec);
    console.log(c.label, JSON.stringify(rec));
  }
  fs.writeFileSync(OUT, JSON.stringify(out, null, 2));
  await browser.close();
  console.log("LOOP_DONE", OUT);
})();