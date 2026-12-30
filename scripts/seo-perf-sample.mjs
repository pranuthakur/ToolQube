import { liveTools, liveSections } from "../src/lib/tools.ts";
import { chromium } from "playwright";
const base = process.env.TOOLQUBE_BASE_URL || "http://localhost:3100";
const b = await chromium.launch();
for (const s of liveSections()) {
  const p = await b.newPage();
  let n = 0,
    js = 0,
    html = 0;
  await p.addInitScript(() => {
    window.metrics = { lcp: 0, cls: 0, tbt: 0 };
    for (const type of ["largest-contentful-paint", "layout-shift", "longtask"])
      new PerformanceObserver((l) => {
        for (const e of l.getEntries()) {
          if (type === "layout-shift" && !e.hadRecentInput)
            metrics.cls += e.value;
          if (type === "longtask") metrics.tbt += e.duration - 50;
          if (type.startsWith("largest")) metrics.lcp = e.startTime;
        }
      }).observe({ type, buffered: true });
  });
  const c = await p.context().newCDPSession(p);
  await c.send("Network.enable");
  let types = {};
  c.on("Network.responseReceived", (e) => (types[e.requestId] = e.type));
  c.on("Network.loadingFinished", (e) => {
    n++;
    if (types[e.requestId] === "Script") js += e.encodedDataLength;
    if (types[e.requestId] === "Document") html += e.encodedDataLength;
  });
  const slug = liveTools().find((t) => t.section === s).slug;
  await p.goto(base + "/tools/" + slug);
  await p.waitForTimeout(1500);
  console.log(
    JSON.stringify({
      s,
      slug,
      n,
      js,
      html,
      ...(await p.evaluate(() => metrics)),
    }),
  );
  await p.close();
}
await b.close();
