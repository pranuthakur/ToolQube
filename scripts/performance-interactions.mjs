/**
 * node scripts/performance-interactions.mjs baseline   # or optimized
 * Use a quiet standalone production server. No Lighthouse or regression runs in parallel.
 * Browser Event Timing entries are local samples, not a field INP estimate.
 */
import { chromium } from "playwright";
import { PDFDocument } from "pdf-lib";
import { mkdir, writeFile, access } from "node:fs/promises";
import path from "node:path";
import assert from "node:assert/strict";
import sharp from "sharp";

const phase = process.argv[2];
if (!/^[a-z0-9_-]+$/i.test(phase || ""))
  throw Error("Specify a phase such as baseline or optimized");
const baseURL = process.env.TOOLQUBE_BASE_URL || "http://localhost:3100";
const out = path.join("qa/results/performance", phase);
await mkdir(out, { recursive: true });
const browser = await chromium.launch();
const report = {
  phase,
  baseURL,
  browser: browser.version(),
  conditions:
    "Unthrottled local Chromium, isolated contexts. Wall times through UI readiness include automation and processing. Event Timing minimum 16 ms, rounded by Chromium. Missing entries do not imply zero latency. Heap snapshots follow explicit GC.",
  scenarios: [],
  failures: [],
};

// Only synthetic local fixtures are used. Store no tool inputs in measurements.
function instrument() {
  const events = [],
    shifts = [],
    lcp = [],
    tasks = [];
  const describe = (node) =>
    node
      ? [
          node.nodeName,
          node.id,
          node.getAttribute?.("role"),
          node.getAttribute?.("data-testid"),
        ]
          .filter(Boolean)
          .join("#")
      : null;
  function observe(type, callback, options = {}) {
    if (PerformanceObserver.supportedEntryTypes.includes(type)) {
      new PerformanceObserver((list) =>
        list.getEntries().forEach(callback),
      ).observe({ type, buffered: true, ...options });
    }
  }
  observe(
    "event",
    (e) => {
      if (e.interactionId)
        events.push({
          name: e.name,
          start: e.startTime,
          duration: e.duration,
          inputDelay: e.processingStart - e.startTime,
          handling: e.processingEnd - e.processingStart,
          id: e.interactionId,
        });
    },
    { durationThreshold: 16 },
  );
  observe("layout-shift", (e) =>
    shifts.push({
      start: e.startTime,
      value: e.value,
      recentInput: e.hadRecentInput,
      sources: e.sources?.map((s) => ({
        node: describe(s.node),
        from: s.previousRect.toJSON(),
        to: s.currentRect.toJSON(),
      })),
    }),
  );
  observe("largest-contentful-paint", (e) =>
    lcp.push({ start: e.startTime, node: describe(e.element), size: e.size }),
  );
  observe("longtask", (e) =>
    tasks.push({ start: e.startTime, duration: e.duration }),
  );

  const urls = new Set(),
    tracks = [],
    contexts = [],
    recorders = [];
  const create = URL.createObjectURL.bind(URL),
    revoke = URL.revokeObjectURL.bind(URL);
  URL.createObjectURL = (blob) => {
    const url = create(blob);
    urls.add(url);
    return url;
  };
  URL.revokeObjectURL = (url) => {
    urls.delete(url);
    revoke(url);
  };
  const track = (stream) =>
    stream.getTracks().forEach((t) => tracks.push(new WeakRef(t)));
  const capture = HTMLCanvasElement.prototype.captureStream;
  HTMLCanvasElement.prototype.captureStream = function (...args) {
    const stream = capture.apply(this, args);
    track(stream);
    return stream;
  };
  const destination = AudioContext.prototype.createMediaStreamDestination;
  AudioContext.prototype.createMediaStreamDestination = function (...args) {
    contexts.push(new WeakRef(this));
    const node = destination.apply(this, args);
    track(node.stream);
    return node;
  };
  const start = MediaRecorder.prototype.start;
  MediaRecorder.prototype.start = function (...args) {
    start.apply(this, args);
    recorders.push(new WeakRef(this));
  };
  const active = (refs, key, ended) =>
    refs.filter((ref) => {
      const item = ref.deref();
      return item && item[key] !== ended;
    }).length;
  window.probe = {
    events,
    shifts,
    lcp,
    tasks,
    resources: () => ({
      objectURLs: urls.size,
      liveTracks: active(tracks, "readyState", "ended"),
      runningRecorders: active(recorders, "state", "inactive"),
      openOutputContexts: active(contexts, "state", "closed"),
      attachedCanvases: document.querySelectorAll("canvas").length,
      attachedPlayers: document.querySelectorAll("video,audio").length,
    }),
  };
}

const ready = (page) =>
  page.locator('[data-app-ready="true"]').waitFor({ state: "attached" });
const toolReady = (page, slug) =>
  page
    .locator('[data-tool-root="' + slug + '"][data-tool-ready="true"]')
    .waitFor({ state: "attached" });
const button = (page, name) => page.getByRole("button", { name, exact: true });
const paint = (page) =>
  page.evaluate(
    () =>
      new Promise((resolve) =>
        requestAnimationFrame(() =>
          requestAnimationFrame(() => resolve(performance.now())),
        ),
      ),
  );
async function scenario(
  name,
  route,
  run,
  viewport = { width: 1280, height: 900 },
) {
  const ctx = await browser.newContext({
    baseURL,
    viewport,
    colorScheme: "light",
  });
  await ctx.addInitScript(instrument);
  const page = await ctx.newPage();
  const cdp = await ctx.newCDPSession(page);
  await cdp.send("Network.enable");
  const data = {
    name,
    route,
    viewport,
    steps: [],
    snapshots: [],
    errors: [],
    network: [],
  };
  report.scenarios.push(data);
  let label = "initial";
  const active = new Map();
  page.on("pageerror", (err) => data.errors.push(err.message));
  cdp.on("Network.requestWillBeSent", ({ requestId, request, type }) => {
    if (!/^https?:/.test(request.url)) return;
    const url = new URL(request.url);
    const headers = Object.fromEntries(
      Object.entries(request.headers).map(([k, v]) => [k.toLowerCase(), v]),
    );
    const item = {
      step: label,
      type,
      path: url.pathname,
      external: url.origin !== new URL(baseURL).origin,
      method: request.method,
      rsc: url.searchParams.has("_rsc") || !!headers.rsc,
      prefetch: !!(
        headers["next-router-prefetch"] ||
        headers["next-router-segment-prefetch"] ||
        headers["purpose"] === "prefetch" ||
        headers["sec-purpose"]?.includes("prefetch")
      ),
    };
    active.set(requestId, item);
    data.network.push(item);
  });
  cdp.on("Network.loadingFinished", ({ requestId, encodedDataLength }) => {
    const item = active.get(requestId);
    if (item) item.transferBytes = encodedDataLength;
    active.delete(requestId);
  });
  cdp.on("Network.loadingFailed", ({ requestId }) => {
    const item = active.get(requestId);
    if (item) item.failed = true;
    active.delete(requestId);
  });
  // A network observation ends after 500 ms without outstanding HTTP requests.
  async function quiet() {
    let since = performance.now(),
      last = data.network.length;
    const deadline = since + 15000;
    while (performance.now() < deadline) {
      if (active.size || last !== data.network.length) {
        since = performance.now();
        last = data.network.length;
      }
      if (performance.now() - since >= 500) return;
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    data.errors.push(label + " did not reach network quiet");
  }
  async function step(title, action, network = false) {
    label = title;
    const start = await page.evaluate(() => performance.now());
    const wall = performance.now();
    await action();
    const end = await paint(page);
    data.steps.push({
      title,
      start,
      end,
      wallMs: Math.round(performance.now() - wall),
    });
    if (network) await quiet();
  }
  async function snapshot(title) {
    await cdp.send("HeapProfiler.collectGarbage");
    const heap = await cdp.send("Runtime.getHeapUsage");
    data.snapshots.push({
      title,
      heapBytes: heap.usedSize,
      backingBytes: heap.backingStorageSize,
      workers: page.workers().length,
      ...(await cdp.send("Memory.getDOMCounters")),
      ...(await page.evaluate(() => window.probe.resources())),
    });
  }
  try {
    const response = await page.goto(route);
    assert.equal(response.status(), 200);
    await ready(page);
    if (route.startsWith("/tools/")) await toolReady(page, route.slice(7));
    await quiet();
    data.initial = await page.evaluate(() => ({
      lcp: window.probe.lcp.at(-1),
      shifts: window.probe.shifts,
      elements: document.querySelectorAll("*").length,
    }));
    await run({ page, step, snapshot });
    await quiet();
    const metrics = await page.evaluate(() => ({
      events: window.probe.events,
      shifts: window.probe.shifts,
      tasks: window.probe.tasks,
    }));
    Object.assign(data, metrics);
    for (const s of data.steps) {
      const durations = data.events
        .filter((e) => e.start >= s.start && e.start < s.end)
        .map((e) => e.duration);
      s.maxEventMs = durations.length ? Math.max(...durations) : null;
    }
    if (data.network.some((n) => n.external || n.method !== "GET"))
      data.errors.push("External or non-GET request observed");
  } catch (err) {
    data.errors.push(label + ": " + err.message);
  } finally {
    const stages = [...new Set(["initial", ...data.steps.map((x) => x.title)])];
    data.traffic = stages.map((step) => {
      const items = data.network.filter((n) => n.step === step);
      return {
        step,
        requests: items.length,
        bytes: items.reduce((sum, n) => sum + (n.transferBytes || 0), 0),
        rsc: items.filter((n) => n.rsc).length,
        prefetch: items.filter((n) => n.prefetch).length,
      };
    });
    if (data.errors.length) report.failures.push({ name, errors: data.errors });
    await ctx.close();
    await writeFile(
      path.join(out, "interactions.json"),
      JSON.stringify(report, null, 2) + "\n",
    );
    console.log(name, data.errors.length ? data.errors : "OK");
  }
}

async function browse({ page, step }) {
  const grid = page.locator('main a[href^="/tools/"]');
  const gridCount = await grid.count();
  await step("focus first card", () => grid.first().focus(), true);
  await step("hover second card", () => grid.nth(1).hover(), true);
  await step(
    "scroll middle",
    () => grid.nth(Math.floor(0.5 * gridCount)).scrollIntoViewIfNeeded(),
    true,
  );
  await step(
    "scroll footer",
    () => page.locator("footer").scrollIntoViewIfNeeded(),
    true,
  );
  await step(
    "return to top",
    () => page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" })),
    true,
  );
}

try {
  await scenario("home", "/", async ({ page, step }) => {
    const search = page.locator('main input[aria-label="Search tools"]');
    await step("open search", async () => {
      await search.fill("merge pdf");
      await page
        .getByRole("button", { name: /Merge PDF/ })
        .first()
        .waitFor();
    });
    await search.press("Escape");
    await step("theme dark", async () => {
      await button(page, "Switch to dark mode").click();
      await page.locator("html.dark").waitFor({ state: "attached" });
    });
    await step(
      "category hover",
      () => page.locator('main a[href="/categories/pdf"]').first().hover(),
      true,
    );
    await step(
      "scroll footer",
      () => page.locator("footer").scrollIntoViewIfNeeded(),
      true,
    );
  });
  await scenario(
    "mobile",
    "/",
    async ({ page, step }) => {
      await step("open menu", async () => {
        await button(page, "Open menu").click();
        await page.locator("#mobile-menu").waitFor();
      });
      await step("close menu", async () => {
        await page.keyboard.press("Escape");
        await page.locator("#mobile-menu").waitFor({ state: "hidden" });
      });
    },
    { width: 390, height: 844 },
  );
  for (const route of ["/tools", "/categories/image", "/categories/pdf"]) {
    await scenario(route, route, async (args) => {
      const { page, step } = args;
      await browse(args);
      const directory = route === "/tools";
      const query = route.endsWith("image") ? "image resizer" : "merge pdf";
      const search = page.locator("main input[aria-label^=Search]").first();
      const status = page.locator('main p[aria-live="polite"]').first();
      for (let i = 1; i <= 3; i++) {
        await step("rapid typing " + i, async () => {
          await search.pressSequentially(query);
          await status.filter({ hasText: query }).waitFor();
        });
        await step("clear search " + i, async () => {
          await button(page, "Clear search").click();
          await status.filter({ hasNotText: query }).waitFor();
        });
      }
      if (directory) {
        await step(
          "switch category",
          async () => {
            await button(page, "PDF Tools").click();
            await button(page, "Optimize").waitFor();
          },
          true,
        );
        await step(
          "switch subcategory",
          async () => {
            await button(page, "Optimize").click();
            await status.filter({ hasText: "in Optimize" }).waitFor();
          },
          true,
        );
        await step(
          "navigate to tool",
          async () => {
            await page
              .locator('main a[href="/tools/compress-pdf"]')
              .first()
              .click();
            await toolReady(page, "compress-pdf");
          },
          true,
        );
      }
    });
  }

  const image = {
    name: "fixture.png",
    mimeType: "image/png",
    buffer: await sharp({
      create: { width: 1024, height: 768, channels: 3, background: "#BC5636" },
    })
      .png()
      .toBuffer(),
  };
  await scenario(
    "image cycles",
    "/tools/image-resizer",
    async ({ page, step, snapshot }) => {
      const upload = page.locator('input[type="file"]');
      await snapshot("initial");
      for (let i = 1; i <= 5; i++) {
        await step("choose file " + i, async () => {
          await upload.setInputFiles(image);
          await page.locator("#resize-w").waitFor();
        });
        await step("change width " + i, async () => {
          await page.locator("#resize-w").fill("512");
          await page.waitForFunction(
            () => document.querySelector("#resize-h")?.value === "384",
          );
        });
        await step("start resize to result " + i, async () => {
          await button(page, "Resize image").click();
          await page.getByTestId("result-download").waitFor();
        });
        await step("open preview " + i, async () => {
          await button(page, "Preview Result").click();
          await page.waitForFunction(
            () =>
              document.querySelector('dialog img[alt="Generated image"]')
                ?.naturalWidth === 512,
          );
        });
        await step("close preview " + i, async () => {
          await button(page, "Close Preview").click();
          await page.getByRole("dialog").waitFor({ state: "hidden" });
        });
        if (i === 5) {
          await step("download", async () => {
            const [dl] = await Promise.all([
              page.waitForEvent("download"),
              page.getByTestId("result-download").click(),
            ]);
            const meta = await sharp(await dl.path()).metadata();
            assert.deepEqual([meta.width, meta.height], [512, 384]);
          });
        }
        await step("reset " + i, async () => {
          await button(page, "Start over").click();
          await page.locator("#resize-w").waitFor({ state: "hidden" });
        });
        // Download URLs deliberately expire on a timer. Wait for the actual cleanup.
        await page.waitForFunction(
          () => window.probe.resources().objectURLs === 0,
        );
        await snapshot("reset " + i);
      }
      for (const name of ["first", "replacement"]) {
        await upload.setInputFiles({ ...image, name: name + ".png" });
        await page.getByAltText(name + ".png", { exact: true }).waitFor();
        await snapshot(name);
      }
      await page.locator('nav[aria-label="Main"] a[href="/about"]').click();
      await page.waitForURL("**/about");
      await page.waitForFunction(
        () => window.probe.resources().objectURLs === 0,
      );
      await snapshot("after navigation");
    },
  );

  await scenario(
    "PDF preview",
    "/tools/merge-pdf",
    async ({ page, step, snapshot }) => {
      const files = [];
      for (const name of ["a.pdf", "b.pdf"]) {
        const pdf = await PDFDocument.create();
        pdf.addPage([300, 400]).drawText(name);
        files.push({
          name,
          mimeType: "application/pdf",
          buffer: Buffer.from(await pdf.save()),
        });
      }
      await page.locator('input[type="file"]').setInputFiles(files);
      await button(page, "Merge PDFs").click();
      await button(page, "Preview Result").waitFor();
      for (let i = 1; i <= 3; i++) {
        let active;
        await step("open PDF " + i, async () => {
          [active] = await Promise.all([
            page.waitForEvent("worker", {
              predicate: (w) => w.url().endsWith("/pdf.worker.min.mjs"),
            }),
            button(page, "Preview Result").click(),
          ]);
          await page
            .getByRole("img", { name: "PDF page 1", exact: true })
            .waitFor();
        });
        await step("close PDF " + i, async () => {
          await Promise.all([
            active.waitForEvent("close"),
            page.keyboard.press("Escape"),
          ]);
          await page.getByRole("dialog").waitFor({ state: "hidden" });
        });
        await snapshot("close " + i);
      }
    },
  );

  await scenario(
    "video cancellation",
    "/tools/video-fade-in-out",
    async ({ page, step, snapshot }) => {
      const fixture = "qa/mission400-colors.webm";
      await access(fixture);
      await page.locator('input[type="file"]').setInputFiles(fixture);
      await page.getByText(path.basename(fixture), { exact: true }).waitFor();
      await step("start recording", async () => {
        await button(page, "Export faded video").click();
        await page.waitForFunction(
          () => window.probe.resources().runningRecorders === 1,
        );
      });
      await step("cancel recording", async () => {
        await button(page, "Cancel").click();
        await page.waitForFunction(() => {
          const r = window.probe.resources();
          return (
            !r.runningRecorders &&
            !r.openOutputContexts &&
            !r.liveTracks &&
            !r.objectURLs
          );
        });
      });
      await snapshot("after cancellation");
    },
  );
} finally {
  await browser.close();
}
if (report.failures.length) process.exitCode = 1;
