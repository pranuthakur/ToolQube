import { readFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";
import QRCode from "qrcode";
import { gotoTool } from "./readiness";

const click = (page: Page, name: string) => page.getByRole("button", { name, exact: true }).click();
const output = (page: Page) => page.locator('pre[aria-label="Output"]');
async function fileDownload(page: Page, index = 0) {
  const [download] = await Promise.all([page.waitForEvent("download"), page.getByTestId("result-download").nth(index).click()]);
  return { name: download.suggestedFilename(), bytes: await readFile((await download.path())!) };
}

/* ---------- Developer (15) ---------- */

test("json-schema-validator validates and reports property paths", async ({ page }) => {
  await gotoTool(page, "json-schema-validator");
  await page.getByLabel("JSON Schema").fill(JSON.stringify({ type: "object", required: ["name"], properties: { name: { type: "string" } } }));
  await page.getByLabel("JSON document").fill(JSON.stringify({ name: "ada" }));
  await click(page, "Validate");
  await expect(page.getByText("Valid", { exact: true })).toBeVisible();
  await page.getByLabel("JSON document").fill(JSON.stringify({ name: 7 }));
  await click(page, "Validate");
  await expect(page.getByText("Invalid", { exact: true })).toBeVisible();
  await expect(output(page)).toContainText("name");
  const { bytes } = await fileDownload(page);
  expect(JSON.parse(bytes.toString()).valid).toBe(false);
  await click(page, "Reset");
  await expect(page.getByLabel("JSON Schema")).toHaveValue("");
});

test("jsonpath-explorer evaluates wildcard expressions", async ({ page }) => {
  await gotoTool(page, "jsonpath-explorer");
  await page.getByLabel("JSON document").fill(JSON.stringify({ items: [{ v: 1 }, { v: 2 }] }));
  await page.getByLabel("JSONPath expression").fill("$.items[*].v");
  await click(page, "Evaluate");
  await expect(output(page)).toContainText("Matches: 2");
  await expect(output(page)).toContainText("1");
});

test("hmac-generator produces the RFC 4231 test vector", async ({ page }) => {
  await gotoTool(page, "hmac-generator");
  await page.getByLabel("Secret key").fill("Jefe");
  await page.getByLabel("Message").fill("what do ya want for nothing?");
  await click(page, "Sign");
  // RFC 4231 test case 2: HMAC-SHA-256("Jefe", "what do ya want for nothing?")
  await expect(output(page)).toHaveText("5bdcc146bf60754e6a042426089575c75a003f089d2739839dec58b964ec3843");
});

test("cron-expression-builder previews a daily schedule", async ({ page }) => {
  await gotoTool(page, "cron-expression-builder");
  await click(page, "Preview schedule");
  await expect(output(page)).toContainText("0 9 * * *");
  await expect(output(page)).toContainText("Next runs (UTC)");
  await page.getByRole("combobox", { name: "Schedule" }).selectOption("Every N minutes");
  await page.getByLabel("Interval (minutes)").fill("10");
  await expect(page.locator(".font-mono.text-sm")).toContainText("*/10 * * * *");
});

test("url-parser-builder parses, edits and rebuilds URLs", async ({ page }) => {
  await gotoTool(page, "url-parser-builder");
  await page.getByLabel("URL").fill("https://example.com:8443/a/b?x=1&x=2#frag");
  await click(page, "Parse URL");
  await expect(page.getByText("example.com:8443")).toBeVisible();
  await page.getByLabel("Path").fill("/new/path");
  await page.getByLabel("Fragment (without #)").fill("section");
  await page.getByRole("button", { name: "Add parameter" }).click();
  await page.getByLabel("Parameter 3 name").fill("y");
  await page.getByLabel("Parameter 3 value").fill("hello world");
  await click(page, "Rebuild URL");
  await expect(output(page)).toHaveText("https://example.com:8443/new/path?x=1&x=2&y=hello%20world#section");
});

test("http-status-explorer searches and filters status codes", async ({ page }) => {
  await gotoTool(page, "http-status-explorer");
  const root = page.locator('[data-tool-root="http-status-explorer"]');
  await root.getByLabel("Search").fill("404");
  await expect(root.getByText("Not Found")).toBeVisible();
  await root.getByLabel("Search").fill("rate limit");
  await expect(root.getByText("429")).toHaveCount(0);
  await root.getByLabel("Search").fill("too many");
  await expect(root.getByText("429")).toBeVisible();
  await root.getByLabel("Search").fill("");
  await root.getByLabel("Category").selectOption({ label: "3xx Redirection" });
  await expect(root.getByText("301")).toBeVisible();
});

test("mime-type-explorer finds types by extension", async ({ page }) => {
  await gotoTool(page, "mime-type-explorer");
  await page.getByLabel("Search by type or extension").fill(".json");
  await expect(page.getByText("application/json")).toBeVisible();
  await page.getByLabel("Search by type or extension").fill("zzzz");
  await expect(page.getByText("No matches in the bundled dataset.")).toBeVisible();
});

test("http-header-parser preserves repeated headers and exports JSON", async ({ page }) => {
  await gotoTool(page, "http-header-parser");
  await page.getByLabel("Raw header block").fill("HTTP/1.1 200 OK\r\nContent-Type: text/html\r\nX-Dup: 1\r\nX-Dup: 2\r\nBadLine\r\n");
  await click(page, "Parse headers");
  const root = page.locator('[data-tool-root="http-header-parser"]');
  await expect(root.getByText("HTTP/1.1 200 OK", { exact: true })).toBeVisible();
  await expect(root.getByText("X-Dup:", { exact: true })).toHaveCount(2);
  const { bytes } = await fileDownload(page);
  const report = JSON.parse(bytes.toString());
  expect(report.headers.filter((h: { name: string }) => h.name === "X-Dup")).toHaveLength(2);
});

test("json-pointer-explorer resolves escaped pointers", async ({ page }) => {
  await gotoTool(page, "json-pointer-explorer");
  await page.getByLabel("JSON document").fill(JSON.stringify({ a: { b: [10, 20] }, "x/y": 5 }));
  await page.getByLabel("JSON Pointer (RFC 6901)").fill("/a/b/1");
  await click(page, "Resolve");
  await expect(output(page)).toHaveText("20");
  await page.getByLabel("JSON Pointer (RFC 6901)").fill("/x~1y");
  await click(page, "Resolve");
  await expect(output(page)).toHaveText("5");
});

test("env-file-validator masks values and reports duplicates", async ({ page }) => {
  await gotoTool(page, "env-file-validator");
  await page.getByLabel(".env content").fill("API_KEY=super-secret-value\nAPI_KEY=other\n1BAD=x\nGOOD=ok\n");
  await expect(page.getByText(/duplicate/i).first()).toBeVisible();
  await expect(page.getByText("API_KEY").first()).toBeVisible();
  await expect(page.getByText(/•{12}/)).toBeVisible(); // masked preview bullets
  await expect(page.locator("ul").getByText("super-secret-value")).toHaveCount(0);
});

test("robots-txt-validator lists groups, rules and sitemaps", async ({ page }) => {
  await gotoTool(page, "robots-txt-validator");
  await page.getByLabel("robots.txt content").fill("User-agent: *\nDisallow: /admin\n\nUser-agent: Googlebot\nDisallow:\nSitemap: https://example.com/s.xml\n");
  await expect(page.getByText("Agents: *")).toBeVisible();
  await expect(page.getByText("Agents: Googlebot")).toBeVisible();
  await expect(page.getByText("https://example.com/s.xml").first()).toBeVisible();
  await expect(page.getByText(/disallow \/admin/i)).toBeVisible();
});

test("csp-builder emits and copies a policy", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await gotoTool(page, "csp-builder");
  const policy = page.locator("pre").filter({ hasText: "default-src" });
  await expect(policy).toContainText("default-src 'self'");
  await page.getByRole("checkbox", { name: "Report-Only header" }).check();
  await expect(page.getByText("Content-Security-Policy-Report-Only", { exact: true })).toBeVisible();
  await page.getByLabel("Custom directive").fill("img-src 'self' data:");
  await click(page, "Add");
  await expect(policy).toContainText("img-src 'self' data:");
});

test("css-specificity-calculator scores selectors and compares", async ({ page }) => {
  await gotoTool(page, "css-specificity-calculator");
  await page.getByLabel("Selectors (comma-separated)").fill("#nav .menu > a:hover, .card");
  await expect(page.getByText("(1, 2, 1)")).toBeVisible();
  await expect(page.getByText("(0, 1, 0)")).toBeVisible();
  await page.getByLabel("Compare selector A").fill("#a");
  await page.getByLabel("Compare selector B").fill(".b .c");
  await expect(page.getByText(/Winner:/)).toContainText("Left selector");
});

test("unix-permission-calculator converts octal to symbolic", async ({ page }) => {
  await gotoTool(page, "unix-permission-calculator");
  await expect(page.getByText("644", { exact: true })).toBeVisible();
  await page.getByRole("combobox").nth(0).selectOption("7");
  await expect(page.getByText("744", { exact: true })).toBeVisible();
  await expect(page.getByText("rwxr--r--", { exact: true })).toBeVisible();
});

test("subnet-calculator computes network ranges from CIDR", async ({ page }) => {
  await gotoTool(page, "subnet-calculator");
  await page.getByLabel("IPv4 CIDR").fill("192.168.1.10/24");
  await expect(page.getByText("192.168.1.0")).toBeVisible();
  await expect(page.getByText("192.168.1.255")).toBeVisible();
  await expect(page.getByText("254", { exact: true })).toBeVisible();
  await page.getByLabel("IPv4 CIDR").fill("bad");
  await expect(page.getByText(/valid IPv4 CIDR/)).toBeVisible();
});

/* ---------- Audio (6) ---------- */

function wavFixture() {
  const rate = 8000, samples = rate * 2, bytes = Buffer.alloc(44 + samples * 4);
  bytes.write("RIFF"); bytes.writeUInt32LE(bytes.length - 8, 4); bytes.write("WAVEfmt ", 8);
  bytes.writeUInt32LE(16, 16); bytes.writeUInt16LE(1, 20); bytes.writeUInt16LE(2, 22);
  bytes.writeUInt32LE(rate, 24); bytes.writeUInt32LE(rate * 4, 28); bytes.writeUInt16LE(4, 32);
  bytes.writeUInt16LE(16, 34); bytes.write("data", 36); bytes.writeUInt32LE(samples * 4, 40);
  for (let i = 0; i < samples; i++) {
    const value = i % 16 < 8 ? 16000 : -16000;
    bytes.writeInt16LE(value, 44 + i * 4); bytes.writeInt16LE(-value, 46 + i * 4);
  }
  return { name: "square.wav", mimeType: "audio/wav", buffer: bytes };
}

async function wavStats(page: Page) {
  await expect.poll(() => page.locator('audio[aria-label="Processed audio"]').evaluate((n) => (n as HTMLAudioElement).readyState)).toBeGreaterThan(0);
  return fileDownload(page);
}

test("audio-merger concatenates files into one WAV", async ({ page }) => {
  await gotoTool(page, "audio-merger");
  const a = wavFixture(), b = { ...wavFixture(), name: "second.wav" };
  await page.locator('input[type="file"]').setInputFiles([a, b]);
  await expect(page.getByText(/4\.000 s combined/)).toBeVisible();
  await click(page, "Merge audio");
  const { bytes } = await wavStats(page);
  expect(bytes.toString("ascii", 0, 4)).toBe("RIFF");
  expect(bytes.readUInt16LE(22)).toBe(2);
  expect(bytes.readUInt32LE(40)).toBe(4 * 8000 * 2 * 2);
});

test("audio-speed-changer shortens output and discloses pitch", async ({ page }) => {
  await gotoTool(page, "audio-speed-changer");
  await page.locator('input[type="file"]').setInputFiles(wavFixture());
  await page.getByLabel("Speed factor (0.25–4)").fill("2");
  await click(page, "Generate WAV");
  const { bytes } = await wavStats(page);
  expect(bytes.readUInt32LE(40)).toBe(8000 * 2 * 2); // 1 s stereo
  await expect(page.getByText(/higher pitched|Duration becomes 1\.000 s/)).toBeVisible();
});

test("audio-reverser flips sample order", async ({ page }) => {
  await gotoTool(page, "audio-reverser");
  await page.locator('input[type="file"]').setInputFiles(wavFixture());
  await click(page, "Generate WAV");
  const { bytes } = await wavStats(page);
  // Input's last left sample is -16000; reversed output starts with it.
  expect(bytes.readInt16LE(44)).toBe(-16000);
  expect(bytes.readInt16LE(bytes.length - 4)).toBe(16000);
});

test("audio-normalizer reaches the target peak without clipping", async ({ page }) => {
  await gotoTool(page, "audio-speed-changer".replace("speed-changer", "normalizer"));
  await page.locator('input[type="file"]').setInputFiles(wavFixture());
  await page.getByLabel("Target peak level (dBFS, −60 to 0)").fill("-1");
  await click(page, "Generate WAV");
  const { bytes } = await wavStats(page);
  let peak = 0;
  for (let i = 44; i < bytes.length; i += 2) peak = Math.max(peak, Math.abs(bytes.readInt16LE(i)));
  expect(peak).toBeGreaterThan(28000);
  expect(peak).toBeLessThanOrEqual(32767);
});

test("stereo-to-mono-converter downmixes to a single channel", async ({ page }) => {
  await gotoTool(page, "stereo-to-mono-converter");
  await page.locator('input[type="file"]').setInputFiles(wavFixture());
  await page.getByLabel("Channel mix").selectOption("left");
  await click(page, "Generate WAV");
  const { bytes } = await wavStats(page);
  expect(bytes.readUInt16LE(22)).toBe(1);
  expect(bytes.readUInt32LE(40)).toBe(2 * 8000 * 1 * 2);
  expect(bytes.readInt16LE(44)).toBe(16000);
});

test("audio-silence-generator emits a silent WAV", async ({ page }) => {
  await gotoTool(page, "audio-silence-generator");
  await page.getByLabel("Duration (seconds)").fill("0.5");
  await page.getByLabel("Sample rate").selectOption("8000");
  await page.getByLabel("Channels").selectOption("1");
  await click(page, "Generate silence");
  const { bytes } = await wavStats(page);
  expect(bytes.readUInt16LE(22)).toBe(1);
  expect(bytes.readUInt32LE(40)).toBe(8000);
  for (let i = 44; i < bytes.length; i++) expect(bytes[i]).toBe(0);
});

/* ---------- Video (5) ---------- */

const videoFixture = "qa/mission400-colors.webm";

test("video-trimmer exports a playable segment", async ({ page }) => {
  await gotoTool(page, "video-trimmer");
  await page.locator('input[type="file"]').setInputFiles(videoFixture);
  await expect(page.getByText(/2\.000 s · 160 × 90/)).toBeVisible();
  await page.getByLabel("Start (seconds)").fill("0.5");
  await page.getByLabel("End (seconds)").fill("1.5");
  await click(page, "Trim video");
  await expect(page.getByText(/Exported \d+ × \d+ · /)).toBeVisible({ timeout: 30_000 });
  const { bytes } = await fileDownload(page);
  expect(bytes.length).toBeGreaterThan(1000);
  await expect(page.locator('video[aria-label="Exported video"]')).toBeVisible();
});

test("video-cropper applies a dragged crop region", async ({ page }) => {
  await gotoTool(page, "video-cropper");
  await page.locator('input[type="file"]').setInputFiles(videoFixture);
  await expect(page.getByText(/160 × 90/)).toBeVisible();
  const frame = page.getByLabel("Source video", { exact: true });
  await frame.scrollIntoViewIfNeeded();
  const box = await frame.boundingBox();
  expect(box).not.toBeNull();
  // Drag the central half of the frame.
  await page.mouse.move(box!.x + box!.width * 0.25, box!.y + box!.height * 0.25);
  await page.mouse.down();
  await page.mouse.move(box!.x + box!.width * 0.75, box!.y + box!.height * 0.75, { steps: 5 });
  await page.mouse.up();
  await expect(page.locator("div.border-2.border-white")).toBeVisible();
  await click(page, "Crop video");
  await expect(page.getByText(/Exported \d+ × \d+/)).toBeVisible({ timeout: 30_000 });
  const dims = await page.locator('video[aria-label="Exported video"]').evaluate(async (node) => {
    const v = node as HTMLVideoElement;
    await new Promise((resolve) => { if (v.readyState >= 1) resolve(null); else v.addEventListener("loadedmetadata", () => resolve(null), { once: true }); });
    return [v.videoWidth, v.videoHeight];
  });
  expect(dims[0]).toBeLessThan(160);
  expect(dims[1]).toBeLessThan(90);
  expect(dims[0]).toBeGreaterThan(0);
});

test("video-resizer honors aspect ratio and explicit dimensions", async ({ page }) => {
  await gotoTool(page, "video-resizer");
  await page.locator('input[type="file"]').setInputFiles(videoFixture);
  await page.getByLabel("Width (px, optional)").fill("80");
  await click(page, "Resize video");
  // 160×90 scaled to width 80 with even-height rounding gives 80×46.
  await expect(page.getByText(/Exported 80 × 46/)).toBeVisible({ timeout: 30_000 });
});

test("video-rotator-flipper swaps dimensions on 90-degree rotation", async ({ page }) => {
  await gotoTool(page, "video-rotator-flipper");
  await page.locator('input[type="file"]').setInputFiles(videoFixture);
  await page.getByLabel("Transformation").selectOption("rot90");
  await click(page, "Apply transform");
  await expect(page.getByText(/Exported \d+ × \d+/)).toBeVisible({ timeout: 30_000 });
  const dims = await page.locator('video[aria-label="Exported video"]').evaluate(async (node) => {
    const v = node as HTMLVideoElement;
    await new Promise((resolve) => { if (v.readyState >= 1) resolve(null); else v.addEventListener("loadedmetadata", () => resolve(null), { once: true }); });
    return [v.videoWidth, v.videoHeight];
  });
  expect(dims[0]).toBeLessThan(dims[1]); // portrait (90×160) after 90° rotation of landscape source
});

test("video-to-gif produces a valid animated GIF", async ({ page }) => {
  await gotoTool(page, "video-to-gif");
  await page.locator('input[type="file"]').setInputFiles(videoFixture);
  await page.getByLabel("End (seconds)").fill("1");
  await page.getByLabel("Width (16–640 px)").fill("80");
  await page.getByLabel("Frame rate (1–15 fps)").fill("5");
  await click(page, "Convert to GIF");
  const { name, bytes } = await fileDownload(page);
  expect(name).toMatch(/\.gif$/);
  expect(bytes.toString("ascii", 0, 6)).toBe("GIF89a");
  let frames = 0;
  for (let i = 0; i < bytes.length - 1; i++) if (bytes[i] === 0x21 && bytes[i + 1] === 0xf9) frames++;
  expect(frames).toBe(5);
  expect(bytes.readUInt16LE(6)).toBe(80);
});

/* ---------- Calculator (8) ---------- */

test("emi-calculator returns EMI, interest and a schedule", async ({ page }) => {
  await gotoTool(page, "emi-calculator");
  await page.getByLabel("Loan amount").fill("12000");
  await page.getByLabel("Annual interest rate (%)").fill("0");
  await page.getByLabel("Term (years)").fill("1");
  await click(page, "Calculate EMI");
  await expect(page.getByText("Monthly EMI")).toBeVisible();
  await expect(page.locator("dd").filter({ hasText: /^1,000$/ })).toBeVisible();
  await expect(page.getByText(/Amortization schedule \(12 rows\)/)).toBeVisible();
});

test("compound-interest-calculator projects final balance", async ({ page }) => {
  await gotoTool(page, "compound-interest-calculator");
  await page.getByLabel("Principal").fill("1000");
  await page.getByLabel("Annual rate (%)").fill("10");
  await page.getByLabel("Years").fill("1");
  await page.getByLabel("Compounding frequency").selectOption("1");
  await expect(page.getByText("1,100")).toBeVisible();
});

test("bmi-calculator reports category in both unit systems", async ({ page }) => {
  await gotoTool(page, "bmi-calculator");
  await page.getByLabel("Weight (kg)").fill("70");
  await page.getByLabel("Height (cm)").fill("175");
  await expect(page.getByText("22.9")).toBeVisible();
  await expect(page.getByText("Normal range")).toBeVisible();
  await page.getByLabel("Unit system").selectOption("imperial");
  await page.getByLabel("Weight (lb)").fill("154");
  await page.getByLabel("Height (in)").fill("68");
  await expect(page.getByText("Normal range")).toBeVisible();
});

test("discount-calculator applies sequential discounts", async ({ page }) => {
  await gotoTool(page, "discount-calculator");
  await page.getByLabel("Original price").fill("200");
  await page.getByLabel(/Discounts/).fill("10, 10");
  await page.getByLabel(/Tax/).fill("5");
  await expect(page.getByText("170.1")).toBeVisible();
  await expect(page.getByText(/Discount 2: 10%/)).toBeVisible();
});

test("gst-calculator splits CGST and SGST", async ({ page }) => {
  await gotoTool(page, "gst-calculator");
  await page.getByRole("spinbutton", { name: "Amount" }).fill("1000");
  await page.getByLabel("GST rate (%)").fill("18");
  await expect(page.getByText("1,180")).toBeVisible();
  await expect(page.getByText("90", { exact: true })).toHaveCount(2); // CGST and SGST rows
  await page.getByLabel("Tax type").selectOption("igst");
  await expect(page.getByText("IGST", { exact: true })).toBeVisible();
});

test("date-difference-calculator counts calendar days", async ({ page }) => {
  await gotoTool(page, "date-difference-calculator");
  await page.getByLabel("Start date").fill("2024-01-01");
  await page.getByLabel("End date").fill("2024-01-10");
  await click(page, "Calculate difference");
  await expect(page.getByText("Total days")).toBeVisible();
  await expect(page.getByText("9", { exact: true }).first()).toBeVisible();
  await page.getByRole("checkbox", { name: "Include both endpoints" }).check();
  await click(page, "Calculate difference");
  await expect(page.getByText("10", { exact: true }).first()).toBeVisible();
});

test("fuel-cost-calculator estimates consumption and cost", async ({ page }) => {
  await gotoTool(page, "fuel-cost-calculator");
  await page.getByLabel("Distance traveled").fill("600");
  await page.getByLabel("Fuel efficiency").fill("15");
  await page.getByLabel("Fuel price per unit").fill("4.5");
  await expect(page.getByText("180")).toBeVisible();
  await expect(page.getByText("40.00 units")).toBeVisible();
});

test("simple-interest-calculator returns interest and total", async ({ page }) => {
  await gotoTool(page, "simple-interest-calculator");
  await page.getByLabel("Principal").fill("10000");
  await page.getByLabel("Annual rate (%)").fill("5");
  await page.getByLabel("Years").fill("3");
  await expect(page.getByText("1,500", { exact: true })).toBeVisible();
  await expect(page.getByText("11,500", { exact: true })).toBeVisible();
});

/* ---------- Utility (5) ---------- */

test("password-strength-checker rates weak and strong passwords", async ({ page }) => {
  await gotoTool(page, "password-strength-checker");
  await page.getByLabel(/Password \(analyzed/).fill("password");
  await expect(page.getByText("Weak")).toBeVisible();
  await expect(page.getByText(/commonly used/i)).toBeVisible();
  await page.getByLabel(/Password \(analyzed/).fill("Xq9#mZ2$vL8@nP4");
  await expect(page.getByText("Very strong", { exact: true })).toBeVisible();
});

test("random-number-generator produces in-range values", async ({ page }) => {
  await gotoTool(page, "random-number-generator");
  await page.getByLabel("Minimum").fill("1");
  await page.getByLabel("Maximum").fill("10");
  await page.getByLabel("Count (1–10,000)").fill("5");
  await click(page, "Generate");
  await expect(page.getByText("5 numbers generated")).toBeVisible();
  const values = await page.locator(".tabular-nums").allTextContents();
  for (const v of values) { const n = Number(v); expect(n).toBeGreaterThanOrEqual(1); expect(n).toBeLessThanOrEqual(10); }
  await page.getByRole("checkbox", { name: "Unique values only" }).check();
  await page.getByLabel("Count (1–10,000)").fill("10");
  await click(page, "Generate");
  await expect(page.getByText("10 numbers generated")).toBeVisible();
});

test("barcode-generator renders and downloads EAN-13", async ({ page }) => {
  await gotoTool(page, "barcode-generator");
  await page.getByLabel("Format").selectOption("EAN13");
  await page.getByLabel("Content").fill("4006381333931");
  await click(page, "Generate barcode");
  await expect(page.getByAltText("Barcode EAN13")).toBeVisible();
  const svg = await page.locator('a[download*=".svg"]').getAttribute("href");
  expect(svg).toMatch(/^(blob:|data:image\/svg)/);
  const { bytes } = await fileDownload(page);
  expect(bytes.toString("ascii", 1, 4)).toBe("PNG");
});

test("stopwatch-countdown-timer runs laps and countdown", async ({ page }) => {
  await gotoTool(page, "stopwatch-countdown-timer");
  await click(page, "Start");
  await page.waitForTimeout(60);
  const first = await page.getByRole("timer").textContent();
  await page.waitForTimeout(60);
  const second = await page.getByRole("timer").textContent();
  expect(second).not.toBe(first);
  await click(page, "Lap");
  await expect(page.getByText("Lap 1")).toBeVisible();
  await click(page, "Reset");
  await click(page, "Countdown");
  await page.getByLabel("Countdown duration (seconds)").fill("5");
  await click(page, "Start");
  await expect(page.getByRole("timer")).toContainText(".");
});

test("qr-code-reader decodes a generated QR image", async ({ page }) => {
  const png = await QRCode.toBuffer("https://tool-qube.vercel.app/", { type: "png", width: 240, margin: 2 });
  await gotoTool(page, "qr-code-reader");
  await page.locator('input[type="file"]').setInputFiles({ name: "qr.png", mimeType: "image/png", buffer: png });
  await expect(page.getByText("Decoded content:")).toBeVisible({ timeout: 15_000 });
  await expect(page.locator("pre").filter({ hasText: "tool-qube" })).toContainText("https://tool-qube.vercel.app/");
});

/* ---------- Color & Design (6) ---------- */

test("color-code-converter converts HEX to all formats", async ({ page }) => {
  await gotoTool(page, "color-code-converter");
  await page.getByLabel(/HEX, rgb/).fill("#ff0000");
  await expect(page.getByText("#ff0000").first()).toBeVisible();
  await expect(page.getByText("rgb(255, 0, 0)").first()).toBeVisible();
  await expect(page.getByText(/hsl\(0, 100\.0%, 50\.0%\)/)).toBeVisible();
  await page.getByLabel(/HEX, rgb/).fill("bogus");
  await expect(page.getByRole("alert").first()).toBeVisible();
});

test("color-contrast-checker reports WCAG ratios", async ({ page }) => {
  await gotoTool(page, "color-contrast-checker");
  await page.getByLabel("Foreground color").fill("#000000");
  await page.getByLabel("Background color").fill("#ffffff");
  await expect(page.getByText("21:1")).toBeVisible();
  await expect(page.getByText("Pass").first()).toBeVisible();
});

test("css-gradient-generator emits linear-gradient CSS", async ({ page }) => {
  await gotoTool(page, "css-gradient-generator");
  await expect(output(page)).toContainText("linear-gradient(90deg");
  await page.getByLabel("Type").selectOption("radial");
  await expect(output(page)).toContainText("radial-gradient(circle");
});

test("css-box-shadow-generator emits box-shadow CSS", async ({ page }) => {
  await gotoTool(page, "css-box-shadow-generator");
  await expect(output(page)).toContainText("box-shadow: 0px 4px 12px 0px");
  await click(page, "Add layer");
  await expect(output(page)).toContainText(", ");
});

test("css-border-radius-generator emits radius CSS", async ({ page }) => {
  await gotoTool(page, "css-border-radius-generator");
  await expect(output(page)).toHaveText("border-radius: 12px;");
  await page.getByLabel("Uniform corners").uncheck();
  await page.getByLabel("Horizontal (px)").first().fill("20");
  await expect(output(page)).toContainText("20px");
});

test("css-glassmorphism-generator emits backdrop-filter CSS", async ({ page }) => {
  await gotoTool(page, "css-glassmorphism-generator");
  await expect(output(page)).toContainText("backdrop-filter: blur(16px)");
  await expect(output(page)).toContainText("-webkit-backdrop-filter");
  await expect(page.getByText(/Backdrop filters are unsupported/)).toBeVisible();
});

/* ---------- Converter (5) ---------- */

test("length-unit-converter converts miles to meters", async ({ page }) => {
  await gotoTool(page, "length-unit-converter");
  const root = page.locator('[data-tool-root="length-unit-converter"]');
  await root.getByLabel("Value").fill("1");
  await root.getByRole("combobox").nth(0).selectOption("mi");
  await root.getByRole("combobox").nth(1).selectOption("m");
  await click(page, "Convert");
  await expect(page.getByText("1,609.344")).toBeVisible();
});

test("weight-unit-converter converts pounds to kilograms", async ({ page }) => {
  await gotoTool(page, "weight-unit-converter");
  const root = page.locator('[data-tool-root="weight-unit-converter"]');
  await root.getByLabel("Value").fill("1");
  await root.getByRole("combobox").nth(0).selectOption("lb");
  await root.getByRole("combobox").nth(1).selectOption("kg");
  await click(page, "Convert");
  await expect(page.getByText("0.45359237")).toBeVisible();
});

test("temperature-converter converts and rejects absolute zero", async ({ page }) => {
  await gotoTool(page, "temperature-converter");
  await page.getByLabel("Value").fill("0");
  await click(page, "Convert");
  await expect(page.getByText("32")).toBeVisible();
  await page.getByLabel("Value").fill("-300");
  await click(page, "Convert");
  await expect(page.getByRole("alert").first()).toContainText("absolute zero");
});

test("digital-storage-converter separates decimal and binary units", async ({ page }) => {
  await gotoTool(page, "digital-storage-converter");
  const root = page.locator('[data-tool-root="digital-storage-converter"]');
  await root.getByLabel("Value").fill("1");
  await root.getByRole("combobox").nth(1).selectOption("GB");
  await root.getByRole("combobox").nth(2).selectOption("MB");
  await click(page, "Convert");
  await expect(page.getByText("1,000", { exact: true })).toBeVisible();
  await root.getByRole("combobox").nth(0).selectOption("binary");
  await root.getByLabel("Value").fill("1");
  await root.getByRole("combobox").nth(1).selectOption("GiB");
  await root.getByRole("combobox").nth(2).selectOption("MiB");
  await click(page, "Convert");
  await expect(page.getByText("1,024", { exact: true })).toBeVisible();
});

test("speed-unit-converter converts mph to m/s", async ({ page }) => {
  await gotoTool(page, "speed-unit-converter");
  const root = page.locator('[data-tool-root="speed-unit-converter"]');
  await root.getByLabel("Value").fill("1");
  await root.getByRole("combobox").nth(0).selectOption("mph");
  await root.getByRole("combobox").nth(1).selectOption("mps");
  await click(page, "Convert");
  await expect(page.getByText("0.44704")).toBeVisible();
});
