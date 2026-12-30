// Verify the parsed duration of the 7D.2A fixtures and classify rounding.
const pw = require("playwright");
const fs = require("fs");
const path = require("path");
const DIR = path.join(__dirname, "media-fixtures-7d2a");
const files = fs.readdirSync(DIR).filter((f) => f.endsWith(".webm")).sort();

(async () => {
  const browser = await pw.chromium.launch({ headless: true });
  const page = await browser.newPage();
  const results = [];
  for (const file of files) {
    const buffer = fs.readFileSync(path.join(DIR, file));
    const info = await page.evaluate(async ({ buffer, type }) => {
      const bytes = Uint8Array.from(atob(buffer), (c) => c.charCodeAt(0));
      const url = URL.createObjectURL(new Blob([bytes], { type }));
      const v = document.createElement("video");
      v.preload = "metadata";
      v.src = url;
      await new Promise((resolve, reject) => {
        v.onloadedmetadata = resolve;
        v.onerror = () => reject(new Error(v.error?.message || "metadata error"));
        setTimeout(() => reject(new Error("metadata timeout")), 15000);
      });
      const duration = v.duration;
      const end = duration.toFixed(3);
      URL.revokeObjectURL(url);
      return {
        duration,
        durationString: String(duration),
        endValue: end,
        roundsUp: Number(end) > duration,
        roundsDown: Number(end) < duration,
        exact: Number(end) === duration,
        width: v.videoWidth,
        height: v.videoHeight,
      };
    }, { buffer: buffer.toString("base64"), type: "video/webm" });
    results.push({ file, ...info });
    console.log(file, info.durationString, info.endValue, info.roundsUp ? "UP" : info.roundsDown ? "DOWN" : "EXACT");
  }
  await browser.close();
  fs.writeFileSync(path.join(__dirname, "..", "audit-logs", "performance-phase-7d2a", "fixture-parsed.json"), JSON.stringify({ collectedAt: new Date().toISOString(), browser: "chromium", results }, null, 2));
  console.log("FIXTURES_DONE");
})();