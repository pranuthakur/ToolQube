// Phase 7D.2A defect reproduction / post-fix verification probe.
// Usage: node qa/probe-7d2a-defect.cjs <output.json> [label]
// Runs all five segment tools with the original 3.977733 s fixture, records
// default validity, submit behaviour, the manual workaround, and invalid input.
const pw = require("playwright");
const fs = require("fs");
const path = require("path");

const ROOT = path.resolve(__dirname, "..");
const FIX = path.join(ROOT, "qa", "media-fixtures", "landscape-av.mp4");
const BASE = process.env.TOOLQUBE_BASE_URL || "http://localhost:3100";
const OUT = process.argv[2] || path.join(ROOT, "audit-logs", "performance-phase-7d2a", "defect-reproduction.json");
const LABEL = process.argv[3] || "unlabeled";
const SAVE = path.join(ROOT, "qa", "results", "7d2a", LABEL);
fs.mkdirSync(SAVE, { recursive: true });

const TOOLS = [
  { slug: "video-trimmer", action: "Trim video", kind: "video" },
  { slug: "video-to-gif", action: "Convert to GIF", kind: "gif" },
  { slug: "video-speed-changer", action: "Change speed", kind: "video" },
  { slug: "video-audio-extractor", action: "Extract audio", kind: "audio" },
  { slug: "video-loop-maker", action: "Create loop", kind: "video" },
];

const endInput = (page) => page.getByLabel("End (seconds)");

async function state(page) {
  return page.evaluate(() => {
    const videos = [...document.querySelectorAll('video[aria-label="Source video"]')];
    const v = videos[0];
    const inputs = [...document.querySelectorAll('input[type="number"]')];
    const end = inputs.find((i) => i.closest("label")?.textContent?.includes("End (seconds)"));
    const start = inputs.find((i) => i.closest("label")?.textContent?.includes("Start (seconds)"));
    const form = end?.form;
    const validity = end ? {
        valid: end.validity.valid,
        rangeOverflow: end.validity.rangeOverflow,
        stepMismatch: end.validity.stepMismatch,
        valueMissing: end.validity.valueMissing,
        validationMessage: end.validationMessage,
      } : null;
    return {
      sourceDuration: v ? v.duration : null,
      startValue: start ? start.value : null,
      endValue: end ? end.value : null,
      endMin: end ? end.min : null,
      endMax: end ? end.max : null,
      endStep: end ? end.step : null,
      validity,
      formValid: form ? form.checkValidity() : null,
      endWillValidate: end ? end.willValidate : null,
      unsupported: document.body.innerText.includes("cannot encode video locally"),
    };
  });
}

async function waitForReady(page, timeout = 60000) {
  await page.waitForFunction(() => {
    const v = document.querySelector('video[aria-label="Source video"]');
    const end = [...document.querySelectorAll('input[type="number"]')].find((i) => i.closest("label")?.textContent?.includes("End (seconds)"));
    return v && isFinite(v.duration) && v.duration > 0 && end && end.value !== "";
  }, null, { timeout });
}

async function upload(page) {
  await page.locator('input[type="file"]').first().setInputFiles(FIX);
  await waitForReady(page);
}

async function clickAndWait(page, action, waitMs) {
  const submits = [];
  page.once("submit", (e) => submits.push("submit"));
  page.once("invalid", () => submits.push("invalid"));
  const t0 = Date.now();
  await page.getByRole("button", { name: action, exact: true }).first().click().catch(() => {});
  let result = null;
  const deadline = Date.now() + waitMs;
  while (Date.now() < deadline) {
    if (await page.locator("[data-testid='result-download']").first().isVisible().catch(() => false)) { result = "result"; break; }
    if (await page.locator('video[aria-label="Exported"],audio[aria-label="Extracted"],audio[aria-label="Processed"]').first().isVisible().catch(() => false)) { result = "media"; break; }
    await page.waitForTimeout(250);
  }
  return { outcome: result, ms: Date.now() - t0, events: submits };
}

async function downloadOutput(page) {
  const [download] = await Promise.all([
    page.waitForEvent("download", { timeout: 30000 }),
    page.getByTestId("result-download").first().click(),
  ]);
  const p = await download.path();
  const bytes = fs.readFileSync(p);
  const name = download.suggestedFilename();
  fs.writeFileSync(path.join(SAVE, name), bytes);
  return { name, bytes: bytes.length, head: bytes.subarray(0, 16).toString("hex") };
}

async function decodeOutput(page, kind, file) {
  return page.evaluate(async ({ kind, b64 }) => {
    const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
    if (kind === "audio") {
      const ac = new OfflineAudioContext(1, 1, 8000);
      const buf = await ac.decodeAudioData(bytes.buffer);
      return { kind: "audio", duration: buf.duration, channels: buf.numberOfChannels, sampleRate: buf.sampleRate };
    }
    const url = URL.createObjectURL(new Blob([bytes], { type: kind === "gif" ? "image/gif" : "video/webm" }));
    if (kind === "gif") {
      const img = new Image();
      await new Promise((res, rej) => { img.onload = res; img.onerror = () => rej(new Error("gif decode error")); setTimeout(() => rej(new Error("timeout")), 20000); });
      img.src = url;
      const out = { kind: "image/gif", width: img.naturalWidth, height: img.naturalHeight };
      URL.revokeObjectURL(url);
      return out;
    }
    const v = document.createElement("video");
    v.preload = "metadata";
    v.src = url;
    await new Promise((res, rej) => { v.onloadedmetadata = res; v.onerror = () => rej(new Error("decode error")); setTimeout(() => rej(new Error("timeout")), 20000); });
    const out = { kind: kind === "gif" ? "image/gif" : "video", duration: v.duration, width: v.videoWidth, height: v.videoHeight };
    URL.revokeObjectURL(url);
    return out;
  }, { kind, b64: bytesToB64(file) });
}
function bytesToB64(buf) {
  let bin = "";
  for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode(...buf.subarray(i, i + 0x8000));
  return btoa(bin);
}

(async () => {
  const browser = await pw.chromium.launch();
  const context = await browser.newContext();
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const out = { label: LABEL, baseURL: BASE, fixture: path.basename(FIX), collectedAt: new Date().toISOString(), tools: [] };
  for (const tool of TOOLS) {
    const rec = { slug: tool.slug, action: tool.action, defaults: null, workaround: null, invalid: null };
    await page.goto(`${BASE}/tools/${tool.slug}`, { waitUntil: "domcontentloaded" });
    await page.waitForTimeout(1800);
    await upload(page);
    rec.defaults = await state(page);
    const d = rec.defaults.sourceDuration;
    rec.defaults.endExceedsMax = rec.defaults.endValue !== "" && Number(rec.defaults.endValue) > Number(rec.defaults.endMax);
    rec.defaults.toFixed3 = d ? d.toFixed(3) : null;
    rec.defaults.toFixed3ExceedsMax = rec.defaults.toFixed3 !== null && Number(rec.defaults.toFixed3) > Number(rec.defaults.endMax);

    rec.defaults.submit = await clickAndWait(page, tool.action, 20000);

    await page.getByRole("button", { name: "Reset", exact: true }).click().catch(() => {});
    await upload(page);
    await endInput(page).fill(String(Number(rec.defaults.endMax)));
    const workaround = await clickAndWait(page, tool.action, 120000);
    workaround.state = await state(page);
    if (workaround.outcome) {
      try { workaround.output = await downloadOutput(page); workaround.decoded = await decodeOutput(page, tool.kind, fs.readFileSync(path.join(SAVE, workaround.output.name))); }
      catch (e) { workaround.outputError = e.message.slice(0, 200); }
    }
    rec.workaround = workaround;

    await page.getByRole("button", { name: "Reset", exact: true }).click().catch(() => {});
    await upload(page);
    await endInput(page).fill(String(Number(rec.defaults.endMax) + 1));
    rec.invalid = await clickAndWait(page, tool.action, 5000);
    rec.invalid.state = await state(page);
    rec.invalid.resultVisible = await page.locator("[data-testid='result-download']").first().isVisible().catch(() => false);

    out.tools.push(rec);
    console.log(tool.slug, "defaults:", rec.defaults.endValue, "/ max", rec.defaults.endMax, "valid", rec.defaults.validity?.valid, "rangeOverflow", rec.defaults.validity?.rangeOverflow, "| submit:", rec.defaults.submitAttempt, "| workaround:", workaround.outcome, workaround.ms, "| invalid:", rec.invalid.outcome);
  }
  out.pageErrors = errors;
  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  fs.writeFileSync(OUT, JSON.stringify(out, null, 2));
  await browser.close();
  console.log("PROBE_DONE", OUT);
})();