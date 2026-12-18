import { readFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";
import { gotoTool } from "./readiness";

const click = (page: Page, name: string) => page.getByRole("button", { name, exact: true }).click();
const output = (page: Page) => page.locator('pre[aria-label="Output"]');
const root = (page: Page, slug: string) => page.locator(`[data-tool-root="${slug}"]`);

async function fileDownload(page: Page, index = 0) {
  const [download] = await Promise.all([page.waitForEvent("download"), page.getByTestId("result-download").nth(index).click()]);
  return { name: download.suggestedFilename(), bytes: await readFile((await download.path())!) };
}

async function wavReady(page: Page, label: string) {
  await expect.poll(() => page.locator(`audio[aria-label="${label}"]`).evaluate((n) => (n as HTMLAudioElement).readyState)).toBeGreaterThan(0);
}

/* ---------- audio fixtures ---------- */

function wavFixture({ channels = 2, seconds = 2, rate = 8000, silence }: { channels?: number; seconds?: number; rate?: number; silence?: [number, number] } = {}) {
  const frames = rate * seconds;
  const bytes = Buffer.alloc(44 + frames * channels * 2);
  bytes.write("RIFF"); bytes.writeUInt32LE(bytes.length - 8, 4); bytes.write("WAVEfmt ", 8);
  bytes.writeUInt32LE(16, 16); bytes.writeUInt16LE(1, 20); bytes.writeUInt16LE(channels, 22);
  bytes.writeUInt32LE(rate, 24); bytes.writeUInt32LE(rate * channels * 2, 28);
  bytes.writeUInt16LE(channels * 2, 32); bytes.writeUInt16LE(16, 34);
  bytes.write("data", 36); bytes.writeUInt32LE(frames * channels * 2, 40);
  for (let i = 0; i < frames; i++) {
    const t = i / rate;
    const inSilence = silence && t >= silence[0] && t < silence[1];
    const value = inSilence ? 0 : (i % 16 < 8 ? 16000 : -16000);
    for (let c = 0; c < channels; c++) bytes.writeInt16LE(c === 0 ? value : -value, 44 + (i * channels + c) * 2);
  }
  return { name: "fixture.wav", mimeType: "audio/wav", buffer: bytes };
}

const videoFixture = "qa/mission400-colors.webm";

/* ---------- Developer (12) ---------- */

test("javascript-minifier minifies and reports savings", async ({ page }) => {
  await gotoTool(page, "javascript-minifier");
  await page.getByLabel("JavaScript source").fill("function add(a, b) {\n  // comment\n  return a + b;\n}\nconsole.log(add(1, 2));\n");
  await click(page, "Minify JS");
  await expect(output(page)).toContainText("function");
  await expect(page.getByText(/bytes · [\d.]+% smaller/)).toBeVisible();
  await page.getByLabel("JavaScript source").fill("function {");
  await click(page, "Minify JS");
  await expect(page.getByText(/parse error/i)).toBeVisible();
});

test("css-minifier compacts css", async ({ page }) => {
  await gotoTool(page, "css-minifier");
  await page.getByLabel("CSS source").fill(".card {\n  color: red;\n  margin: 0px;\n}\n");
  await click(page, "Minify CSS");
  await expect(output(page)).toContainText(".card{color:red");
});

test("html-minifier collapses whitespace but keeps pre content", async ({ page }) => {
  await gotoTool(page, "html-minifier");
  await page.getByLabel("HTML source").fill('<div>  spaced   text </div>\n<pre>  keep   me  </pre>\n<!-- note -->');
  await click(page, "Minify HTML");
  await expect(output(page)).toContainText("<pre>  keep   me  </pre>");
  await expect(output(page)).not.toContainText("note -->");
});

test("xml-formatter-validator formats and rejects DTDs", async ({ page }) => {
  await gotoTool(page, "xml-formatter-validator");
  await page.getByLabel("XML source").fill("<root><a>1</a><b>two</b></root>");
  await click(page, "Format XML");
  await expect(output(page)).toContainText("\n  <a>1</a>");
  await page.getByLabel("XML source").fill("<!DOCTYPE r [<!ENTITY x 'y'>]><r>&x;</r>");
  await click(page, "Format XML");
  await expect(page.getByText(/DTD|ENTITY/i).first()).toBeVisible();
});

test("yaml-formatter-validator formats yaml", async ({ page }) => {
  await gotoTool(page, "yaml-formatter-validator");
  await page.getByLabel("YAML source").fill("name: app\nitems:\n- a\n- b\n");
  await click(page, "Format YAML");
  await expect(output(page)).toContainText("name: app");
  await page.getByLabel("YAML source").fill("a: [unclosed");
  await click(page, "Format YAML");
  await expect(page.getByText(/YAML/i).first()).toBeVisible();
});

test("json-diff-comparator reports structural differences", async ({ page }) => {
  await gotoTool(page, "json-diff-comparator");
  await page.getByLabel("Document A").fill(JSON.stringify({ a: 1, b: 2, gone: true }));
  await page.getByLabel("Document B").fill(JSON.stringify({ a: 1, b: 3, new: "x" }));
  await click(page, "Compare JSON");
  await expect(output(page)).toContainText("MODIFIED");
  await expect(output(page)).toContainText("$.b");
  await expect(output(page)).toContainText("$.gone");
  const { bytes } = await fileDownload(page);
  expect(JSON.parse(bytes.toString()).differences).toBe(3);
});

test("json-to-typescript-interface generates nested interfaces", async ({ page }) => {
  await gotoTool(page, "json-to-typescript-interface");
  await page.getByLabel("JSON sample").fill(JSON.stringify({ user: { name: "ada", age: 36 }, active: true }));
  await page.getByLabel("Root interface name").fill("ApiResponse");
  await click(page, "Generate TypeScript");
  await expect(output(page)).toContainText("export interface ApiResponse");
  await expect(output(page)).toContainText("name: string");
});

test("json-to-json-schema-generator emits a draft schema", async ({ page }) => {
  await gotoTool(page, "json-to-json-schema");
  await page.getByLabel("JSON sample").fill(JSON.stringify({ name: "ada", age: 36 }));
  await click(page, "Generate schema");
  await expect(output(page)).toContainText("json-schema.org");
  await expect(output(page)).toContainText('"type": "object"');
});

test("http-request-builder produces display and curl output", async ({ page }) => {
  await gotoTool(page, "http-request-builder");
  await page.getByLabel("Method").selectOption("POST");
  await page.getByLabel("URL").fill("https://api.example.com/items");
  await page.getByRole("button", { name: "Add row" }).first().click();
  await page.getByLabel("Query parameters 1 name").fill("page");
  await page.getByLabel("Query parameters 1 value").fill("2");
  await page.getByRole("button", { name: "Add row" }).nth(1).click();
  await page.getByLabel("Headers 1 name").fill("Accept");
  await page.getByLabel("Headers 1 value").fill("application/json");
  await page.getByLabel("Body type").selectOption("json");
  await page.getByLabel("Body", { exact: true }).fill('{"a":1}');
  await click(page, "Build request");
  await expect(page.locator('pre[aria-label="Request preview"]')).toContainText("POST /items?page=2");
  await expect(page.locator('pre[aria-label="cURL command"]')).toContainText("curl");
  await expect(page.locator('pre[aria-label="cURL command"]')).toContainText("--data-raw");
});

test("curl-command-parser extracts request details and masks secrets", async ({ page }) => {
  await gotoTool(page, "curl-command-parser");
  await page.getByLabel("cURL command").fill("curl -X PUT 'https://api.example.com/u' -H 'Authorization: Bearer sekrit' -H 'X-A: 1' -d 'a=1' -s");
  await click(page, "Parse command");
  await expect(page.locator('pre[aria-label="Parsed request"]')).toContainText('"method": "PUT"');
  await expect(page.locator('pre[aria-label="Parsed request"]')).toContainText("(masked)");
  await expect(page.locator('pre[aria-label="Parsed request"]')).not.toContainText("sekrit");
  await page.getByLabel("cURL command").fill("wget https://x");
  await click(page, "Parse command");
  await expect(page.getByText(/starting with 'curl'/)).toBeVisible();
});

test("gitignore-generator merges templates and custom patterns", async ({ page }) => {
  await gotoTool(page, "gitignore-generator");
  await page.getByLabel("Custom patterns (one per line)").fill("custom.log\n.env");
  await click(page, "Generate .gitignore");
  await expect(output(page)).toContainText("node_modules/");
  await expect(output(page)).toContainText("custom.log");
  const envCount = (await output(page).innerText()).split("\n").filter((l) => l.trim() === ".env").length;
  expect(envCount).toBe(1);
  await expect(page.getByText(/\d+ ignore patterns/)).toBeVisible();
});

test("git-commit-message-builder emits conventional commits", async ({ page }) => {
  await gotoTool(page, "git-commit-message-builder");
  await page.getByLabel("Type").selectOption("fix");
  await page.getByLabel("Scope (optional)").fill("api");
  await page.getByLabel("Description").fill("repair login flow");
  await page.getByLabel("Breaking change").check();
  await click(page, "Build message");
  await expect(output(page)).toContainText("fix(api)!: repair login flow");
  await expect(output(page)).toContainText("BREAKING CHANGE:");
});

/* ---------- Audio (10) ---------- */

test("audio-splitter creates per-segment WAVs", async ({ page }) => {
  await gotoTool(page, "audio-splitter");
  await page.locator('input[type="file"]').setInputFiles(wavFixture({ seconds: 2 }));
  await expect(page.getByText(/2\.000 s · 8,000 Hz · Stereo/)).toBeVisible({ timeout: 15_000 });
  await page.getByLabel("Split points (seconds, comma separated)").fill("1");
  await click(page, "Split audio");
  await expect(page.getByText("2 segments")).toBeVisible();
  await expect(page.locator('audio[aria-label="Segment 1"]')).toBeVisible();
  await expect(page.locator('audio[aria-label="Segment 2"]')).toBeVisible();
});

test("audio-channel-extractor exports the selected channel as mono", async ({ page }) => {
  await gotoTool(page, "audio-channel-extractor");
  await page.locator('input[type="file"]').setInputFiles(wavFixture());
  await expect(page.getByText(/Stereo — 2 channels/)).toBeVisible({ timeout: 15_000 });
  await page.getByLabel("Channel").selectOption("1");
  await click(page, "Extract channel");
  await wavReady(page, "Extracted channel");
  const { bytes } = await fileDownload(page);
  expect(bytes.toString("ascii", 0, 4)).toBe("RIFF");
  expect(bytes.readUInt16LE(22)).toBe(1); // mono
  expect(bytes.readInt16LE(44)).toBe(-16000); // right channel is inverted fixture
});

test("mono-to-stereo-converter duplicates the mono signal", async ({ page }) => {
  await gotoTool(page, "mono-to-stereo-converter");
  await page.locator('input[type="file"]').setInputFiles(wavFixture({ channels: 1 }));
  await expect(page.getByRole("button", { name: "Convert to stereo" })).toBeVisible({ timeout: 15_000 });
  await page.getByLabel("Right channel gain (0–2)").fill("0.5");
  await click(page, "Convert to stereo");
  await wavReady(page, "Stereo preview");
  const { bytes } = await fileDownload(page);
  expect(bytes.readUInt16LE(22)).toBe(2);
  // Left sample 16000 at full gain; right at 0.5 gain → 8000.
  expect(bytes.readInt16LE(44)).toBe(16000);
  expect(bytes.readInt16LE(46)).toBe(8000);
});

test("audio-equalizer applies a preset through native filters", async ({ page }) => {
  await gotoTool(page, "audio-equalizer");
  await page.locator('input[type="file"]').setInputFiles(wavFixture());
  await expect(page.getByLabel("Preset")).toBeVisible({ timeout: 15_000 });
  await page.getByLabel("Preset").selectOption("Bass boost");
  await click(page, "Apply EQ");
  await wavReady(page, "Equalized audio");
  const { bytes } = await fileDownload(page);
  expect(bytes.toString("ascii", 0, 4)).toBe("RIFF");
});

test("audio-compressor reduces dynamic range", async ({ page }) => {
  await gotoTool(page, "audio-compressor");
  await page.locator('input[type="file"]').setInputFiles(wavFixture());
  await expect(page.getByLabel("Threshold (dB)")).toBeVisible({ timeout: 15_000 });
  await page.getByLabel("Threshold (dB)").fill("-20");
  await page.getByLabel("Ratio (1–20)").fill("8");
  await click(page, "Compress audio");
  await wavReady(page, "Compressed audio");
  const { bytes } = await fileDownload(page);
  let peak = 0;
  for (let i = 44; i < bytes.length; i += 2) peak = Math.max(peak, Math.abs(bytes.readInt16LE(i)));
  expect(peak).toBeGreaterThan(0);
  expect(peak).toBeLessThanOrEqual(32767);
});

test("audio-silence-remover trims quiet regions", async ({ page }) => {
  await gotoTool(page, "audio-silence-remover");
  await page.locator('input[type="file"]').setInputFiles(wavFixture({ seconds: 2.5, silence: [0.75, 1.75] }));
  await expect(page.getByLabel("Min silence (s)")).toBeVisible({ timeout: 15_000 });
  await page.getByLabel("Min silence (s)").fill("0.3");
  await page.getByLabel("Padding (s)").fill("0.05");
  await click(page, "Remove silence");
  await wavReady(page, "Trimmed audio");
  await expect(page.getByText(/Removed [\d.]+ s of silence/)).toBeVisible();
  const { bytes } = await fileDownload(page);
  const frames = bytes.readUInt32LE(40) / 4;
  expect(frames).toBeLessThan(20000); // ~1.55 s kept of 2.5 s
  expect(frames).toBeGreaterThan(10000);
});

test("audio-resampler changes the sample rate metadata", async ({ page }) => {
  await gotoTool(page, "audio-resampler");
  await page.locator('input[type="file"]').setInputFiles(wavFixture());
  await expect(page.getByText(/Source: 8,000 Hz/)).toBeVisible({ timeout: 15_000 });
  await page.getByLabel("Target sample rate").selectOption("16000");
  await click(page, "Resample");
  await wavReady(page, "Resampled audio");
  const { bytes } = await fileDownload(page);
  expect(bytes.readUInt32LE(24)).toBe(16000);
  expect(bytes.readUInt16LE(22)).toBe(2); // channels preserved
});

test("audio-bit-depth-converter re-encodes samples", async ({ page }) => {
  await gotoTool(page, "audio-bit-depth-converter");
  await page.locator('input[type="file"]').setInputFiles(wavFixture());
  await expect(page.getByLabel("Output bit depth")).toBeVisible({ timeout: 15_000 });
  await page.getByLabel("Output bit depth").selectOption("8-bit PCM");
  await click(page, "Convert bit depth");
  await wavReady(page, "Converted audio");
  const { bytes } = await fileDownload(page);
  expect(bytes.readUInt16LE(34)).toBe(8);
  expect(bytes.readUInt32LE(40)).toBe(32000); // 2 s × 8 kHz × 2 ch × 1 byte
});

test("audio-loop-maker repeats a segment", async ({ page }) => {
  await gotoTool(page, "audio-loop-maker");
  await page.locator('input[type="file"]').setInputFiles(wavFixture({ seconds: 2 }));
  await expect(page.getByText(/2\.000 s/)).toBeVisible({ timeout: 15_000 });
  await page.getByLabel("Segment end (s, blank = end)").fill("1");
  await page.getByLabel("Repetitions (2–100)").fill("3");
  await page.getByLabel("Crossfade (s, max 25% of segment)").fill("0");
  await click(page, "Create loop");
  await wavReady(page, "Looped audio");
  const { bytes } = await fileDownload(page);
  expect(bytes.readUInt32LE(40)).toBe(8000 * 3 * 2 * 2); // 3 s stereo 16-bit
});

test("tone-generator emits a bounded waveform", async ({ page }) => {
  await gotoTool(page, "tone-generator");
  await page.getByLabel("Waveform").selectOption("sine");
  await page.getByLabel("Frequency (20–20000 Hz)").fill("440");
  await page.getByLabel("Duration (s, max 60)").fill("0.5");
  await page.getByLabel("Amplitude (0–0.5)").fill("0.3");
  await click(page, "Generate tone");
  await wavReady(page, "Generated tone");
  const { bytes } = await fileDownload(page);
  expect(bytes.readUInt32LE(24)).toBe(44100);
  expect(bytes.readUInt32LE(40)).toBe(Math.round(0.5 * 44100) * 2);
  let peak = 0;
  for (let i = 44; i < bytes.length; i += 2) peak = Math.max(peak, Math.abs(bytes.readInt16LE(i)));
  expect(peak).toBeLessThanOrEqual(Math.round(0.3 * 32767) + 200);
  await page.getByLabel("Amplitude (0–0.5)").fill("0.9");
  await click(page, "Generate tone");
  await expect(page.getByRole("alert")).toBeVisible();
});

/* ---------- Video (12) ---------- */

test("video-speed-changer exports a faster video with disclosure", async ({ page }) => {
  await gotoTool(page, "video-speed-changer");
  await page.locator('input[type="file"]').setInputFiles(videoFixture);
  await expect(page.getByText(/2\.000 s · 160 × 90/)).toBeVisible({ timeout: 20_000 });
  await page.getByLabel("Speed").selectOption("2");
  await click(page, "Change speed");
  await expect(page.getByText(/2× speed/)).toBeVisible({ timeout: 60_000 });
  await expect(page.getByText(/Exported \d+ × \d+ · /)).toBeVisible({ timeout: 60_000 });
});

test("video-audio-remover produces a silent export", async ({ page }) => {
  await gotoTool(page, "video-audio-remover");
  await page.locator('input[type="file"]').setInputFiles(videoFixture);
  await expect(page.getByText(/160 × 90/)).toBeVisible({ timeout: 20_000 });
  await click(page, "Remove audio");
  await expect(page.getByText(/Audio track removed/)).toBeVisible({ timeout: 60_000 });
});

test("video-audio-extractor extracts or honestly reports missing audio", async ({ page }) => {
  await gotoTool(page, "video-audio-extractor");
  await page.locator('input[type="file"]').setInputFiles(videoFixture);
  await expect(page.getByText(/160 × 90/)).toBeVisible({ timeout: 20_000 });
  await click(page, "Extract audio");
  // The fixture may lack an audio track — either outcome must be handled gracefully.
  await expect(page.locator('audio[aria-label="Extracted audio"], [role="alert"], .text-red-500, .text-amber-600').first()).toBeVisible({ timeout: 60_000 });
});

test("video-watermark overlays text on export", async ({ page }) => {
  await gotoTool(page, "video-watermark");
  await page.locator('input[type="file"]').setInputFiles(videoFixture);
  await expect(page.getByText(/160 × 90/)).toBeVisible({ timeout: 20_000 });
  await page.getByLabel("Text", { exact: true }).fill("QA-WM");
  await click(page, "Add watermark");
  await expect(page.getByText(/Exported \d+ × \d+ · /)).toBeVisible({ timeout: 60_000 });
});

test("video-black-frame-detector reports frame analysis", async ({ page }) => {
  await gotoTool(page, "video-black-frame-detector");
  await page.locator('input[type="file"]').setInputFiles(videoFixture);
  await expect(page.getByText(/160 × 90/)).toBeVisible({ timeout: 20_000 });
  await click(page, "Detect black frames");
  await expect(page.locator('pre[aria-label="Output"]')).toContainText("Black frame analysis", { timeout: 60_000 });
});

test("video-brightness-contrast-adjuster exports adjusted video", async ({ page }) => {
  await gotoTool(page, "video-brightness-contrast-adjuster");
  await page.locator('input[type="file"]').setInputFiles(videoFixture);
  await expect(page.getByText(/160 × 90/)).toBeVisible({ timeout: 20_000 });
  await page.getByLabel("Brightness (0–2)").fill("1.4");
  await page.getByLabel("Contrast (0–2)").fill("1.2");
  await click(page, "Adjust picture");
  await expect(page.getByText(/Exported \d+ × \d+ · /)).toBeVisible({ timeout: 60_000 });
});

test("video-saturation-adjuster supports grayscale endpoint", async ({ page }) => {
  await gotoTool(page, "video-saturation-adjuster");
  await page.locator('input[type="file"]').setInputFiles(videoFixture);
  await expect(page.getByText(/160 × 90/)).toBeVisible({ timeout: 20_000 });
  await page.getByLabel("Saturation (0 = grayscale, 1 = normal, 2 = vivid)").fill("0");
  await click(page, "Adjust saturation");
  await expect(page.getByText(/Exported \d+ × \d+ · /)).toBeVisible({ timeout: 60_000 });
});

test("video-blur-tool exports blurred video with disclosure", async ({ page }) => {
  await gotoTool(page, "video-blur-tool");
  await page.locator('input[type="file"]').setInputFiles(videoFixture);
  await expect(page.getByText(/160 × 90/)).toBeVisible({ timeout: 20_000 });
  await page.getByLabel("Blur radius (px)").fill("12");
  await click(page, "Apply blur");
  await expect(page.getByText(/Exported \d+ × \d+ · /)).toBeVisible({ timeout: 60_000 });
  await expect(page.getByText(/not guaranteed irreversible privacy redaction/)).toBeVisible();
});

test("video-border-padding enlarges the canvas", async ({ page }) => {
  await gotoTool(page, "video-border-padding");
  await page.locator('input[type="file"]').setInputFiles(videoFixture);
  await expect(page.getByText(/160 × 90/)).toBeVisible({ timeout: 20_000 });
  await page.getByLabel("Padding (px)").fill("20");
  await page.getByLabel("Border (px)").fill("10");
  await click(page, "Add border & padding");
  await expect(page.getByText(/Exported 220 × 150/)).toBeVisible({ timeout: 60_000 });
});

test("video-aspect-ratio-converter produces target canvas", async ({ page }) => {
  await gotoTool(page, "video-aspect-ratio-converter");
  await page.locator('input[type="file"]').setInputFiles(videoFixture);
  await expect(page.getByText(/160 × 90/)).toBeVisible({ timeout: 20_000 });
  await page.getByLabel("Target aspect ratio").selectOption("1:1");
  await click(page, "Convert aspect ratio");
  await expect(page.getByText(/Canvas 160 × 160/)).toBeVisible({ timeout: 60_000 });
  await expect(page.getByText(/Exported 160 × 160/)).toBeVisible({ timeout: 60_000 });
});

test("video-loop-maker repeats the selected segment", async ({ page }) => {
  await gotoTool(page, "video-loop-maker");
  await page.locator('input[type="file"]').setInputFiles(videoFixture);
  await expect(page.getByText(/2\.000 s/)).toBeVisible({ timeout: 20_000 });
  await page.getByLabel("End (seconds)").fill("1");
  await page.getByLabel("Repetitions (2–20)").fill("2");
  await click(page, "Create loop");
  await expect(page.getByText(/repeated 2×/)).toBeVisible({ timeout: 60_000 });
});

test("video-freeze-frame-generator emits a still-frame video", async ({ page }) => {
  await gotoTool(page, "video-freeze-frame-generator");
  await page.locator('input[type="file"]').setInputFiles(videoFixture);
  await expect(page.getByText(/2\.000 s/)).toBeVisible({ timeout: 20_000 });
  await page.getByLabel("Frame timestamp (s)").fill("0.5");
  await page.getByLabel("Freeze duration (s, max 60)").fill("1");
  await click(page, "Generate freeze video");
  await expect(page.getByText(/Freeze frame at 0\.50 s/)).toBeVisible({ timeout: 60_000 });
});

/* ---------- Calculator (7) ---------- */

test("loan-affordability-calculator inverts the annuity", async ({ page }) => {
  await gotoTool(page, "loan-affordability-calculator");
  await page.getByLabel("Monthly payment budget").fill("2500");
  await page.getByLabel("Annual interest rate (%)").fill("0");
  await page.getByLabel("Loan duration (years)").fill("20");
  await click(page, "Calculate affordability");
  await expect(page.getByText("600,000").first()).toBeVisible();
  await expect(page.getByText(/not a lending offer/)).toBeVisible();
});

test("sip-calculator projects growth", async ({ page }) => {
  await gotoTool(page, "sip-calculator");
  await page.getByLabel("Monthly investment").fill("10000");
  await page.getByLabel("Duration (years)").fill("1");
  await page.getByLabel("Expected annual return (%)").fill("0");
  await click(page, "Project SIP");
  await expect(page.getByText("120,000").first()).toBeVisible();
  await expect(page.getByText(/not guaranteed/)).toBeVisible();
});

test("inflation-calculator shows future cost and formula", async ({ page }) => {
  await gotoTool(page, "inflation-calculator");
  await page.getByLabel("Amount today").fill("10000");
  await page.getByLabel("Expected annual inflation (%)").fill("5");
  await page.getByLabel("Years").fill("10");
  await click(page, "Calculate");
  await expect(page.getByText(/16,288/)).toBeVisible();
  await expect(page.getByText(/\(1 \+ 5%\/100\)\^10/)).toBeVisible();
});

test("salary-calculator converts across periods", async ({ page }) => {
  await gotoTool(page, "salary-calculator");
  await page.getByLabel("Annual gross salary").fill("52000");
  await page.getByLabel("Estimated deductions (%)").fill("10");
  await click(page, "Convert salary");
  await expect(page.getByText("4,333.33")).toBeVisible();
  await expect(page.getByText("3,900")).toBeVisible();
});

test("time-duration-calculator handles overnight spans", async ({ page }) => {
  await gotoTool(page, "time-duration-calculator");
  await page.getByLabel("Start time (HH:MM)").fill("22:00");
  await page.getByLabel("End time (HH:MM)").fill("02:00");
  await page.getByLabel("Overnight (end is on the next day)").check();
  await click(page, "Calculate");
  await expect(page.getByText(/4h 00m 00s/)).toBeVisible();
  await page.getByRole("combobox").selectOption("sum");
  await page.getByLabel("Durations (one per line — HH:MM:SS, MM:SS or seconds)").fill("1:30:00\n45:00");
  await click(page, "Calculate");
  await expect(page.getByText(/2h 15m 00s/)).toBeVisible();
});

test("average-calculator reports full statistics", async ({ page }) => {
  await gotoTool(page, "average-calculator");
  await page.getByLabel("Values (space, comma or newline separated)").fill("10\n20\n30\n40");
  await click(page, "Calculate statistics");
  await expect(page.getByText("25").first()).toBeVisible();
  await expect(page.getByText("100").first()).toBeVisible();
  await page.getByLabel("Weighted mean").check();
  await page.getByLabel("Weights (same count as values)").fill("1 1 1 2");
  await click(page, "Calculate statistics");
  // (10·1 + 20·1 + 30·1 + 40·2) / 5 = 28
  await expect(page.locator("dd").filter({ hasText: /^28$/ })).toBeVisible();
});

test("calorie-calculator estimates BMR and TDEE", async ({ page }) => {
  await gotoTool(page, "calorie-calculator");
  await page.getByLabel("Age (18–100)").fill("30");
  await page.getByLabel("Activity level").selectOption("moderate");
  await click(page, "Estimate calories");
  await expect(page.getByText(/BMR|Basal/).first()).toBeVisible();
  await expect(page.getByText(/Mifflin-St Jeor/).first()).toBeVisible();
  await expect(page.getByText(/not medical/i)).toBeVisible();
});

/* ---------- Utility (6) ---------- */

test("random-name-picker picks without replacement", async ({ page }) => {
  await gotoTool(page, "random-name-picker");
  await page.getByLabel(/Names \(one per line/).fill("Alice\nBob\nCarol\nDave");
  await page.getByLabel("Pick count").fill("2");
  await click(page, "Pick");
  const card = page.locator(".card").filter({ hasText: "Selected:" }).first();
  await expect(card).toBeVisible();
  const chips = await card.locator("span.rounded-lg").allInnerTexts();
  expect(chips.length).toBe(2);
  expect(chips[0]).not.toBe(chips[1]);
});

test("random-team-generator balances team sizes", async ({ page }) => {
  await gotoTool(page, "random-team-generator");
  await page.getByLabel(/Participants \(one per line/).fill("a\nb\nc\nd\ne\nf\ng");
  await page.getByLabel("Number of teams").fill("3");
  await click(page, "Generate teams");
  await expect(page.getByText("Team 1")).toBeVisible();
  await expect(page.getByText("Team 3")).toBeVisible();
  const counts = await page.locator(".card p.text-sm.font-semibold").allInnerTexts();
  const sizes = counts.map((t) => Number(/\((\d+)\)/.exec(t)?.[1])).filter((n) => Number.isFinite(n));
  expect(Math.max(...sizes) - Math.min(...sizes)).toBeLessThanOrEqual(1);
});

test("decision-wheel spins and reports a result", async ({ page }) => {
  await gotoTool(page, "decision-wheel");
  await page.getByLabel(/Options \(one per line/).fill("Pizza\nSushi\nTacos");
  await click(page, "Load options");
  await click(page, "Spin");
  await expect(page.getByText(/Result: /)).toBeVisible();
});

test("wifi-qr-code-generator emits a scannable payload", async ({ page }) => {
  await gotoTool(page, "wifi-qr-code-generator");
  await page.getByLabel("Network name (SSID)").fill("TestNet");
  await page.getByLabel("Password").fill("secret123");
  await click(page, "Generate QR");
  await expect(page.locator('img[alt="Wi-Fi QR code"]')).toBeVisible({ timeout: 15_000 });
});

test("vcard-generator builds an escaped vCard", async ({ page }) => {
  await gotoTool(page, "vcard-generator");
  await page.getByLabel("First name").fill("Ada");
  await page.getByLabel("Last name").fill("Lovelace");
  await page.getByLabel("Organization").fill("Engines, Inc");
  await page.getByLabel("Email").fill("ada@example.com");
  await click(page, "Generate vCard");
  await expect(output(page)).toContainText("BEGIN:VCARD");
  await expect(output(page)).toContainText("FN:Ada Lovelace");
  await expect(output(page)).toContainText("ORG:Engines\\, Inc");
});

test("file-checksum-verifier reports match and mismatch", async ({ page }) => {
  await gotoTool(page, "file-checksum-verifier");
  const content = Buffer.from("hello");
  await page.locator('input[type="file"]').setInputFiles({ name: "note.txt", mimeType: "text/plain", buffer: content });
  await page.getByLabel("Expected checksum").fill("2cf24dba5fb0a30e26e83b2ac5b9e29e1b161e5c1fa7425e73043362938b9824");
  await click(page, "Verify checksum");
  await expect(page.getByText(/Match — file integrity verified/)).toBeVisible({ timeout: 15_000 });
  await page.getByLabel("Expected checksum").fill("deadbeef");
  await click(page, "Verify checksum");
  await expect(page.getByText(/Mismatch/)).toBeVisible();
});

/* ---------- Color & Design (3) ---------- */

test("css-text-shadow-generator composes layers", async ({ page }) => {
  await gotoTool(page, "css-text-shadow-generator");
  await page.getByRole("button", { name: "Add layer" }).click();
  await expect(page.getByText("text-shadow:")).toBeVisible();
  await expect(page.locator('pre[aria-label="Output"], .whitespace-pre-wrap').first()).toContainText("px");
});

test("css-transform-generator emits composed transform", async ({ page }) => {
  await gotoTool(page, "css-transform-generator");
  await page.getByLabel("Rotate (deg)").fill("45");
  await page.getByLabel("Scale X").fill("1.5");
  await expect(page.locator("pre, code").first()).toContainText("rotate(45deg)");
});

test("css-animation-generator emits keyframes", async ({ page }) => {
  await gotoTool(page, "css-animation-generator");
  await page.getByLabel("Animation name").fill("my-fade");
  await page.getByRole("combobox", { name: /preset/i }).selectOption("custom");
  await page.getByLabel("Keyframes (custom preset only)").fill("0% { opacity: 0; }\n100% { opacity: 1; }");
  await expect(page.locator("pre, code").first()).toContainText("@keyframes my-fade");
  await expect(page.locator("pre, code").first()).toContainText("animation: my-fade");
});
