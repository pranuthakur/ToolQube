const pw = require("playwright");
const fs = require("fs");
const path = require("path");
(async () => {
  const files = process.argv.slice(2);
  const browser = await pw.chromium.launch({ headless: true });
  const page = await browser.newPage();
  for (const file of files) {
    const buf = fs.readFileSync(file);
    const magic = buf.subarray(0, 12).toString("hex");
    const type = buf.subarray(4, 8).toString("ascii");
    try {
      const parsed = await page.evaluate(async ({ bytes, type }) => {
        const url = URL.createObjectURL(new Blob([bytes], { type }));
        const v = document.createElement("video");
        v.preload = "metadata";
        v.src = url;
        await new Promise((res, rej) => { v.onloadedmetadata = res; v.onerror = () => rej(new Error((v.error && v.error.message) || "error")); setTimeout(() => rej(new Error("timeout")), 15000); });
        const d = v.duration;
        URL.revokeObjectURL(url);
        return { duration: d, endFixed: d.toFixed(3), roundsUp: Number(d.toFixed(3)) > d, width: v.videoWidth, height: v.videoHeight };
      }, { bytes: buf.toString("base64"), type: file.endsWith(".mp4") ? "video/mp4" : "video/webm" });
      console.log(path.basename(file), "magic", magic, "brand", type, JSON.stringify(parsed));
    } catch (e) {
      console.log(path.basename(file), "magic", magic, "brand", type, "ERROR", e.message);
    }
  }
  await browser.close();
})();