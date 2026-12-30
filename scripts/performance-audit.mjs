// Node 24. LIGHTHOUSE_DIR points at the pinned Lighthouse package, not its bin.
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { createRequire } from "node:module";
import { chromium } from "playwright";
import { liveSections, liveTools } from "../src/lib/tools.ts";
const phase = process.argv[2];
if (!/^[a-z0-9-]+$/.test(phase || ""))
  throw Error("Specify phase, e.g. baseline or final");
const root = path.resolve("qa/results/performance", phase);
fs.mkdirSync(root, { recursive: true });
const base = process.env.TOOLQUBE_BASE_URL || "http://localhost:3100";
const lh = path.resolve(
  process.env.LIGHTHOUSE_DIR || "node_modules/lighthouse",
);
const requireLH = createRequire(path.join(lh, "package.json"));
const { default: lighthouse } = await import(
  pathToFileURL(path.join(lh, "core/index.js"))
);
const { default: desktop } = await import(
  pathToFileURL(path.join(lh, "core/config/desktop-config.js"))
);
const { default: puppeteer } = await import(
  pathToFileURL(requireLH.resolve("puppeteer-core"))
);
const slugs =
  "merge-pdf image-resizer image-compressor word-counter csv-to-json docx-to-text json-formatter audio-trimmer video-trimmer mortgage-calculator pomodoro-timer css-flexbox-generator".split(
    " ",
  );
for (const slug of slugs)
  if (!liveTools().some((t) => t.slug === slug)) throw Error(slug);
const key = [
  "/",
  "/tools",
  "/categories/image",
  "/tools/merge-pdf",
  "/tools/image-resizer",
];
const routes = [
  ...new Set([
    ...key,
    "/features",
    "/about",
    ...liveSections().map((s) => "/categories/" + s),
    ...slugs.map((s) => "/tools/" + s),
  ]),
];
const measures = [];
const browser = await puppeteer.launch({
  executablePath: chromium.executablePath(),
  headless: true,
  defaultViewport: null,
});
try {
  for (const profile of ["mobile", "desktop"]) {
    for (const route of routes) {
      if (process.argv.length > 3 && !process.argv.slice(3).includes(route))
        continue;
      for (let rep = 1; rep <= (key.includes(route) ? 3 : 1); rep++) {
        const name = [
          profile,
          route.slice(1).replaceAll("/", "-") || "home",
          rep,
        ].join("-");
        const file = path.join(root, name + ".json");
        let lhr;
        if (fs.existsSync(file))
          lhr = JSON.parse(fs.readFileSync(file, "utf8"));
        else {
          const context = await browser.createBrowserContext();
          try {
            const page = await context.newPage();
            const res = await lighthouse(
              base + route,
              {
                logLevel: "error",
                output: "json",
                onlyCategories: [
                  "performance",
                  "accessibility",
                  "best-practices",
                  "seo",
                ],
              },
              profile === "desktop" ? desktop : undefined,
              page,
            );
            lhr = res.lhr;
            if (
              lhr.runtimeError ||
              lhr.finalDisplayedUrl !== base + route ||
              lhr.categories.performance.score == null
            )
              throw Error(
                JSON.stringify(lhr.runtimeError || lhr.finalDisplayedUrl),
              );
            fs.writeFileSync(file, JSON.stringify(lhr));
          } finally {
            if (browser.connected) await context.close();
          }
        }
        const a = lhr.audits;
        const value = (id) => a[id]?.numericValue;
        const items = (id) => a[id]?.details?.items || [];
        const network = items("network-requests");
        const bytes = (type) =>
          network
            .filter((x) => !type || x.resourceType === type)
            .reduce((n, x) => n + x.transferSize, 0);
        const scores = Object.fromEntries(
          Object.entries(lhr.categories).map(([k, v]) => [
            k,
            v.score === null ? null : Math.round(v.score * 100),
          ]),
        );
        const row = {
          route,
          profile,
          rep,
          browser: lhr.environment.hostUserAgent,
          lighthouse: lhr.lighthouseVersion,
          settings: lhr.configSettings.throttling,
          method: lhr.configSettings.throttlingMethod,
          ...scores,
          fcp: value("first-contentful-paint"),
          lcp: value("largest-contentful-paint"),
          cls: value("cumulative-layout-shift"),
          tbt: value("total-blocking-time"),
          speedIndex: value("speed-index"),
          ttfb:
            value("server-response-time") ??
            items("network-requests")[0]?.responseReceivedTime,
          html: bytes("Document"),
          js: bytes("Script"),
          css: bytes("Stylesheet"),
          fonts: bytes("Font"),
          transfer: bytes(),
          requests: network.length,
          mainThread: value("mainthread-work-breakdown"),
          longTasks: items("long-tasks").length,
          dom: value("dom-size") ?? value("dom-size-insight"),
          unusedJs: items("unused-javascript").reduce(
            (n, x) => n + x.wastedBytes,
            0,
          ),
        };
        measures.push(row);
        console.log(
          name,
          scores.performance,
          Math.round(row.lcp),
          Math.round(row.tbt),
          row.js,
        );
        fs.writeFileSync(
          path.join(root, "samples.json"),
          JSON.stringify(measures, null, 2),
        );
      }
    }
  }
} finally {
  await browser.close();
}
