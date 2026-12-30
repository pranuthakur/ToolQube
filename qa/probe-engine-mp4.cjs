const pw = require("playwright");
const fs = require("fs");
const path = require("path");
(async () => {
  const engine = process.argv[2] || "chromium";
  const files = process.argv.slice(3);
  const browser = await pw[engine].launch();
  const page = await browser.newPage();
  await page.goto("http://localhost:3100/", { waitUntil: "domcontentloaded" });
  for (const file of files) {
    const buf = fs.readFileSync(file);
    try {
      const parsed = await page.evaluate(async ({ bytes, type }) => {
        const url = URL.createObjectURL(new Blob([bytes], { type }));
        const v = document.createElement("video");
        document.documentElement.appendChild(v);
        v.preload = "metadata";
        v.src = url;
        v.load();
        await new Promise((res, rej) => { v.onloadedmetadata = res; v.onerror = () => rej(new Error((v.error && v.error.message) || "error")); setTimeout(() => rej(new Error("timeout")), 15000); });
        const d = v.duration;
        URL.revokeObjectURL(url);
        return { duration: d, endFixed: d.toFixed(3), roundsUp: Number(d.toFixed(3)) > d, width: v.videoWidth, height: v.videoHeight };
      }, { bytes: buf.toString("base64"), type: file.endsWith(".mp4") ? "video/mp4" : "video/webm" });
      console.log(engine, path.basename(file), JSON.stringify(parsed));
    } catch (e) {
      console.log(engine, path.basename(file), "ERROR", e.message);
    }
  }
  await browser.close();
})();