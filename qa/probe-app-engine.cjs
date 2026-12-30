const pw = require("playwright");
const path = require("path");
(async () => {
  const engine = process.argv[2] || "firefox";
  const file = process.argv[3] || "qa/media-fixtures/landscape-av.mp4";
  const browser = await pw[engine].launch();
  const page = await browser.newPage();
  const logs = [];
  page.on("pageerror", (e) => logs.push("pageerror: " + e.message));
  page.on("console", (m) => { if (m.type() === "error") logs.push("console: " + m.text()); });
  await page.goto("http://localhost:3100/tools/video-trimmer", { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(2500);
  await page.locator('input[type="file"]').first().setInputFiles(file);
  let result = null;
  try {
    await page.waitForFunction(() => {
      const v = document.querySelector('video[aria-label="Source video"]');
      const e = [...document.querySelectorAll('input[type="number"]')].find((i) => i.closest("label")?.textContent?.includes("End"));
      return v && isFinite(v.duration) && v.duration > 0 && e && e.value !== "";
    }, null, { timeout: 30000 });
    result = await page.evaluate(() => {
      const v = document.querySelector('video[aria-label="Source video"]');
      const e = [...document.querySelectorAll('input[type="number"]')].find((i) => i.closest("label")?.textContent?.includes("End"));
      return {
        duration: v.duration,
        endValue: e.value,
        endMax: e.max,
        endStep: e.step,
        valid: e.validity.valid,
        rangeOverflow: e.validity.rangeOverflow,
        stepMismatch: e.validity.stepMismatch,
        valueMissing: e.validity.valueMissing,
        validationMessage: e.validationMessage,
        formValid: e.form.checkValidity(),
      };
    });
  } catch (e) {
    result = { error: e.message.slice(0, 300) };
  }
  console.log(engine, path.basename(file), JSON.stringify(result), "logs:", logs.slice(0, 3));
  await browser.close();
})();