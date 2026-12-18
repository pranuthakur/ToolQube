import { readFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";
import JSZip from "jszip";
import jsQR from "jsqr";
import { gotoTool, waitForAppReady } from "./readiness";
import { liveTools, SECTION_LABELS } from "../src/lib/tools";

const output = (page: Page) => page.locator('pre[aria-label="Output"]');
const click = (page: Page, name: string) => page.getByRole("button", { name, exact: true }).click();
async function fileDownload(page: Page, index = 0) {
  const [download] = await Promise.all([page.waitForEvent("download"), page.getByTestId("result-download").nth(index).click()]);
  return { name: download.suggestedFilename(), bytes: await readFile((await download.path())!) };
}
function pngDimensions(bytes: Buffer) {
  expect(bytes.subarray(0, 8).toString("hex")).toBe("89504e470d0a1a0a");
  return [bytes.readUInt32BE(16), bytes.readUInt32BE(20)];
}

const developer = [
  ["json-formatter", '{ "n": 90071992547409939 }', "Format", "90071992547409939"],
  ["javascript-beautifier", "globalThis.mission400Marker = 1;const a={x:1}", "Format", "const a = { x: 1 };"],
  ["css-beautifier", "a{color:red;/*keep*/}", "Format", "color: red"],
  ["html-beautifier", '<div><script>globalThis.mission400Marker = 1</script><b>a</b> b</div>', "Format", " b"],
  ["sql-formatter", "select name from customers where id=1", "Format", "WHERE"],
  ["base64-encoder-decoder", "café", "Encode", "Y2Fmw6k="],
  ["jwt-decoder", "eyJhbGciOiJIUzI1NiJ9.eyJleHAiOjEsImlhdCI6MH0.sig", "Decode", "(expired)"],
  ["hash-generator", "abc", "Generate", "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad"],
  ["url-encoder-decoder", "é /🐈", "Encode", "%C3%A9%20%2F%F0%9F%90%88"],
  ["cron-expression-parser", "30 9 * * 1", "Parse schedule", "2026-12-14T09:30:00.000Z"],
] as const;

for (const [slug, input, action, fragment] of developer) {
  test(slug + " handles valid input and reset", async ({ page }) => {
    await gotoTool(page, slug);
    const label = slug === "jwt-decoder" ? "JWT" : slug === "cron-expression-parser" ? "Cron expression" : "Input";
    if (slug === "cron-expression-parser") await page.getByLabel(/Reference time/).fill("2026-12-14T09:00");
    await click(page, action);
    if (slug === "hash-generator") await expect(output(page)).toContainText("e3b0c44298fc1c149afbf4c8996fb924");
    else await expect(page.getByRole("alert").filter({ hasText: /enter|expected/i })).toBeVisible();
    await page.getByLabel(label, { exact: true }).fill(input);
    await click(page, action);
    await expect(output(page)).toContainText(fragment);
    expect(await page.evaluate(() => Reflect.get(globalThis, "mission400Marker"))).toBeUndefined();
    if (action === "Format") {
      await click(page, "Preview Result");
      await expect(page.getByRole("dialog")).toBeVisible();
      expect(await page.evaluate(() => Reflect.get(globalThis, "mission400Marker"))).toBeUndefined();
      await click(page, "Close Preview");
      const file = await fileDownload(page);
      expect(file.bytes.toString()).toContain(fragment);
    }
    await click(page, "Reset");
    await expect(page.getByLabel(label, { exact: true })).toBeEmpty();
    await expect(output(page)).toHaveCount(0);
  });
}

test("malformed JSON, JWT, percent encoding and Base64 surface errors", async ({ page }) => {
  const cases = [
    ["json-formatter", "Input", "{", "Format"],
    ["jwt-decoder", "JWT", "invalid", "Decode"],
    ["url-encoder-decoder", "Input", "%GG", "Decode"],
    ["base64-encoder-decoder", "Input", "===", "Decode"],
  ];
  for (const [slug, label, value, action] of cases) {
    await gotoTool(page, slug);
    const selector = page.getByRole("combobox", { name: "Operation", exact: true });
    if (action === "Decode" && await selector.count()) await selector.selectOption(action);
    await page.getByLabel(label, { exact: true }).fill(value);
    await click(page, action);
    await expect(page.getByRole("alert").filter({ hasText: /JSON|encode|JWT|Base64|percent|property/i })).toBeVisible();
    await expect(output(page)).toHaveCount(0);
  }
});

test("UUIDs have v4 version and variant bits and support copy and download", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await gotoTool(page, "uuid-generator");
  await page.getByLabel("UUID count").fill("3");
  await page.getByLabel("Letter casing").selectOption("upper");
  await click(page, "Generate");
  await expect(output(page)).toContainText(/^[A-F0-9-]{36}/);
  const value = (await output(page).textContent())!;
  const ids = value.split("\n");
  expect(new Set(ids).size).toBe(3);
  for (const id of ids) expect(id).toMatch(/^[0-9A-F]{8}-[0-9A-F]{4}-4[0-9A-F]{3}-[89AB][0-9A-F]{3}-[0-9A-F]{12}$/);
  await click(page, "Copy output");
  await expect.poll(async () => (await page.evaluate(() => navigator.clipboard.readText())).replaceAll("\r\n", "\n")).toBe(value);
  const form = page.locator('[data-tool-root="uuid-generator"] form');
  await form.evaluate((node) => {
    node.addEventListener("submit", () => node.setAttribute("data-resubmitted", "true"));
  });
  expect((await fileDownload(page)).bytes.toString()).toBe(value);
  await click(page, "Save");
  await expect(page.getByRole("button", { name: "Saved", exact: true })).toBeDisabled();
  expect(await form.getAttribute("data-resubmitted")).toBeNull();
  expect(await output(page).textContent()).toBe(value);
});

test("SemVer compares releases, prereleases and invalid values", async ({ page }) => {
  await gotoTool(page, "semantic-version-comparator");
  await page.getByLabel("First version").fill("2.0.0-rc.1");
  await page.getByLabel("Second version").fill("2.0.0");
  await click(page, "Compare");
  await expect(output(page)).toHaveText("First version precedes second");
  await page.getByLabel("Second version").fill("02.0.0");
  await click(page, "Compare");
  await expect(page.getByRole("alert").filter({ hasText: /Semantic Versioning/ })).toBeVisible();
});

test("source formatting terminates its worker on reset and preserves source privacy", async ({ page }) => {
  await page.addInitScript(() => {
    const NativeWorker = Worker;
    const events: string[] = [];
    Reflect.set(window, "mission400Workers", events);
    window.Worker = class extends NativeWorker {
      constructor(url: string | URL, options?: WorkerOptions) {
        super(url, options);
        events.push("started");
      }
      terminate() {
        events.push("terminated");
        super.terminate();
      }
    };
  });
  const submitted = 'const privateMarker = "mission400-test-value";';
  const submittedRequests: string[] = [];
  page.on("request", (request) => {
    if ([request.url(), request.postData() ?? ""].some((value) => value.includes("mission400-test-value"))) submittedRequests.push(request.url());
  });
  await gotoTool(page, "javascript-beautifier");
  await page.getByLabel("Input", { exact: true }).fill(submitted);
  await page.locator('[data-tool-root="javascript-beautifier"] form').evaluate((form) => {
    (form as HTMLFormElement).requestSubmit();
    const reset = Array.from(form.querySelectorAll("button")).find((button) => button.type === "button");
    reset?.click();
  });
  await expect.poll(() => page.evaluate(() => Reflect.get(window, "mission400Workers"))).toEqual(["started", "terminated"]);
  await expect(output(page)).toHaveCount(0);
  expect(submittedRequests).toEqual([]);
});

test("file hashing and full URL mode use the intended bytes and delimiters", async ({ page }) => {
  await gotoTool(page, "hash-generator");
  await page.locator('input[type="file"]').setInputFiles({ name: "vector.txt", mimeType: "text/plain", buffer: Buffer.from("abc") });
  await expect(page.getByText("Hashing vector.txt", { exact: true })).toBeVisible();
  await click(page, "Generate");
  await expect(output(page)).toHaveText("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
  await gotoTool(page, "url-encoder-decoder");
  await page.getByRole("combobox", { name: "Mode", exact: true }).selectOption("Full URL");
  await page.getByLabel("Input", { exact: true }).fill("https://example.com/café?a=b#c");
  await click(page, "Encode");
  await expect(output(page)).toHaveText("https://example.com/caf%C3%A9?a=b#c");
});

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

for (const slug of ["audio-trimmer", "audio-volume-adjuster", "audio-fade-in-out", "audio-waveform-visualizer"]) {
  test(slug + " decodes stereo, previews, exports and resets", async ({ page }) => {
    await gotoTool(page, slug);
    await page.locator('input[type="file"]').setInputFiles(wavFixture());
    await expect(page.getByText(/2\.000 s.*8,000 Hz.*Stereo/)).toBeVisible();
    if (slug === "audio-trimmer") {
      await page.getByLabel("Start (seconds)").fill("1.25");
      await page.getByLabel("End (seconds)").fill("1");
      await click(page, "Generate WAV");
      await expect(page.getByRole("alert").filter({ hasText: /boundaries/ })).toBeVisible();
      await page.getByLabel("Start (seconds)").fill("0.5");
      await page.getByLabel("End (seconds)").fill("1.25");
    }
    if (slug === "audio-volume-adjuster") await page.getByLabel("Gain (%)").fill("400");
    const waveform = slug === "audio-waveform-visualizer";
    await click(page, waveform ? "Generate waveform" : "Generate WAV");
    if (!waveform) {
      await expect.poll(() => page.locator('audio[aria-label="Processed audio"]').evaluate((node) => (node as HTMLAudioElement).readyState)).toBeGreaterThan(0);
      await click(page, "Preview Result");
      await expect(page.getByLabel("Audio result", { exact: true })).toHaveAttribute("controls", "");
      await click(page, "Close Preview");
    }
    const { bytes } = await fileDownload(page);
    if (waveform) expect(pngDimensions(bytes)).toEqual([1200, 320]);
    else {
      expect(bytes.toString("ascii", 0, 4)).toBe("RIFF");
      expect(bytes.readUInt16LE(22)).toBe(2);
      expect(bytes.readUInt32LE(24)).toBe(8000);
      expect(bytes.readUInt32LE(40)).toBe((slug === "audio-trimmer" ? 6000 : 16000) * 4);
      if (slug === "audio-volume-adjuster") {
        expect(bytes.readInt16LE(44)).toBe(32767);
        await expect(page.getByText(/Clipping occurred/)).toBeVisible();
      }
      if (slug === "audio-fade-in-out") {
        expect(bytes.readInt16LE(44)).toBe(0);
        expect(Math.abs(bytes.readInt16LE(44 + 7999 * 4))).toBeGreaterThan(15900);
        expect(bytes.readInt16LE(bytes.length - 4)).toBe(0);
      }
    }
    await click(page, "Reset");
    await expect(page.getByTestId("result-download")).toHaveCount(0);
    await page.locator('input[type="file"]').setInputFiles({ name: "bad.wav", mimeType: "audio/wav", buffer: Buffer.from("invalid") });
    await expect(page.getByRole("alert").filter({ hasText: /decode|timed out/ })).toBeVisible();
  });
}

const fixture = "qa/mission400-colors.webm";
for (const slug of ["video-thumbnail-extractor", "video-frame-extractor", "video-metadata-inspector", "video-contact-sheet-generator"]) {
  test(slug + " decodes the fixture and exports accurate results", async ({ page }) => {
    await page.addInitScript(() => {
      const urls = new Set<string>();
      Reflect.set(window, "mission400Urls", urls);
      const create = URL.createObjectURL.bind(URL), revoke = URL.revokeObjectURL.bind(URL);
      URL.createObjectURL = (blob) => { const url = create(blob); urls.add(url); return url; };
      URL.revokeObjectURL = (url) => { urls.delete(url); revoke(url); };
    });
    await gotoTool(page, slug);
    await page.locator('input[type="file"]').setInputFiles(fixture);
    await expect(page.getByText(/2\.000 s.*160 × 90/)).toBeVisible();
    if (slug === "video-thumbnail-extractor") {
      await page.getByLabel("Timestamp (seconds)").fill("1.5");
      await click(page, "Extract thumbnail");
      await expect(page.getByAltText("Extracted thumbnail")).toBeVisible();
      const pixel = await page.getByAltText("Extracted thumbnail").evaluate(async (element) => {
        const image = element as HTMLImageElement;
        await image.decode();
        const canvas = document.createElement("canvas");
        const ctx = canvas.getContext("2d")!;
        ctx.drawImage(image, 0, 0);
        return Array.from(ctx.getImageData(40, 40, 1, 1).data);
      });
      expect(pixel[2]).toBeGreaterThan(200);
    }
    if (slug === "video-frame-extractor") {
      await page.getByLabel(/Timestamps/).fill("0,1.5");
      await click(page, "Extract frames");
      await expect(page.getByAltText("frame-2-1.500s.png")).toBeVisible();
      const [single] = await Promise.all([page.waitForEvent("download"), click(page, "Download frame-2-1.500s.png")]);
      expect(pngDimensions(await readFile((await single.path())!))).toEqual([160, 90]);
    }
    if (slug === "video-contact-sheet-generator") await click(page, "Generate contact sheet");
    const { bytes } = await fileDownload(page);
    if (slug === "video-thumbnail-extractor") expect(pngDimensions(bytes)).toEqual([160, 90]);
    if (slug === "video-contact-sheet-generator") expect(pngDimensions(bytes)).toEqual([480, 232]);
    if (slug === "video-frame-extractor") {
      const zip = await JSZip.loadAsync(bytes);
      expect(Object.keys(zip.files)).toEqual(["frame-1-0.000s.png", "frame-2-1.500s.png"]);
      expect(pngDimensions(await zip.files["frame-2-1.500s.png"].async("nodebuffer"))).toEqual([160, 90]);
    }
    if (slug === "video-metadata-inspector") {
      const data = JSON.parse(bytes.toString());
      expect(data).toMatchObject({ width: 160, height: 90, aspectRatio: "16:9", durationSeconds: 2, mimeType: "video/webm" });
      expect(data).not.toHaveProperty("frameRate");
      expect(data).not.toHaveProperty("codec");
    }
    await click(page, "Reset");
    await expect(page.getByTestId("result-download")).toHaveCount(0);
    await expect.poll(() => page.evaluate(() => (Reflect.get(window, "mission400Urls") as Set<string>).size), { timeout: 12_000 }).toBe(0);
    await page.locator('input[type="file"]').setInputFiles({ name: "bad.webm", mimeType: "video/webm", buffer: Buffer.from("invalid") });
    await expect(page.getByRole("alert").filter({ hasText: /decode|timed out/ })).toBeVisible();
  });
}

test("percentage calculator shows formula and rejects division by zero", async ({ page }) => {
  await gotoTool(page, "percentage-calculator");
  await click(page, "Calculate");
  await expect(page.getByRole("alert").filter({ hasText: /both/ })).toBeVisible();
  await page.getByLabel("Percentage", { exact: true }).fill("25");
  await page.getByLabel("Number", { exact: true }).fill("80");
  await click(page, "Calculate");
  await expect(output(page)).toHaveText(/20[\s\S]*Formula/);
  await page.getByLabel("Calculation").selectOption("Reverse percentage");
  await page.getByLabel("Part", { exact: true }).fill("20");
  await page.getByLabel("Percentage", { exact: true }).fill("0");
  await click(page, "Calculate");
  await expect(page.getByRole("alert").filter({ hasText: /nonzero/ })).toBeVisible();
});

test("scientific calculator supports keyboard submission, modes and history", async ({ page }) => {
  await gotoTool(page, "scientific-calculator");
  const input = page.getByLabel("Expression", { exact: true });
  await input.fill("2^3^2+sin(90)");
  await input.press("Enter");
  await expect(output(page)).toHaveText("513");
  await expect(page.getByRole("listitem").filter({ hasText: /513 \(degrees\)/ })).toBeVisible();
  await page.getByLabel("Angle mode").selectOption("Radians");
  await input.fill("cos(pi)");
  await input.press("Enter");
  await expect(output(page)).toHaveText("-1");
  await click(page, "Reset");
  await expect(page.getByRole("heading", { name: "Calculation history" })).toHaveCount(0);
});

test("age calculator displays leap day policy and rejects future births", async ({ page }) => {
  await gotoTool(page, "age-calculator");
  await page.getByLabel("Date of birth").fill("2000-02-29");
  await page.getByLabel(/Reference date/).fill("2025-02-28");
  await click(page, "Calculate age");
  await expect(output(page)).toContainText("25 years, 0 months, 0 days");
  await expect(output(page)).toContainText("9131");
  await page.getByLabel("Date of birth").fill("2026-01-01");
  await click(page, "Calculate age");
  await expect(page.getByRole("alert").filter({ hasText: /reference date/ })).toBeVisible();
});

test("password generator supports configured sets, copy and reset without export", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await gotoTool(page, "password-generator");
  await page.getByLabel("Password length").fill("8");
  await page.getByLabel("Number of passwords").fill("2");
  await page.getByText("Exclude ambiguous", { exact: false }).click();
  await click(page, "Generate passwords");
  await expect(page.getByText(/bits of entropy/)).toBeVisible();
  const first = (await page.locator('code[aria-label="Password 1"]').textContent())!;
  expect(first).toHaveLength(8);
  expect(first).not.toMatch(/[0O1Il]/);
  await click(page, "Copy password 1");
  await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toBe(first);
  expect(await page.evaluate((password) => JSON.stringify(localStorage).includes(password), first)).toBe(false);
  await click(page, "Reset");
  await expect(page.locator('code[aria-label="Password 1"]')).toHaveCount(0);
});

test("QR exports a decodable PNG and script-free SVG with quiet zone", async ({ page }) => {
  await gotoTool(page, "qr-code-generator");
  await click(page, "Generate QR code");
  await expect(page.getByRole("alert").filter({ hasText: /text or a URL/ })).toBeVisible();
  const message = "https://example.com/?city=東京";
  await page.getByLabel("Text or URL").fill(message);
  await page.getByLabel("Error correction").selectOption("H");
  await page.getByLabel("Size (pixels)").fill("256");
  await click(page, "Generate QR code");
  await expect(page.getByAltText("Generated QR code")).toBeVisible();
  const result = await page.getByAltText("Generated QR code").evaluate(async (element) => {
    const image = element as HTMLImageElement;
    await image.decode();
    const canvas = document.createElement("canvas");
    canvas.width = image.naturalWidth; canvas.height = image.naturalHeight;
    const ctx = canvas.getContext("2d")!;
    ctx.drawImage(image, 0, 0);
    return { width: canvas.width, height: canvas.height, bytes: Array.from(ctx.getImageData(0, 0, canvas.width, canvas.height).data) };
  });
  expect(jsQR(Uint8ClampedArray.from(result.bytes), result.width, result.height)?.data).toBe(message);
  expect(result.bytes.slice(0, 4)).toEqual([255, 255, 255, 255]);
  const png = (await fileDownload(page)).bytes;
  expect(pngDimensions(png)).toEqual([256, 256]);
  const svg = (await fileDownload(page, 1)).bytes.toString();
  expect(svg).toContain("<svg");
  expect(svg).toContain('width="256"');
  expect(svg).not.toMatch(/<script|<foreignObject|href=/i);
  for (const url of [
    "data:image/png;base64," + png.toString("base64"),
    "data:image/svg+xml;base64," + Buffer.from(svg).toString("base64"),
  ]) {
    const pixels = await page.evaluate(async (src) => {
      const image = new Image();
      image.src = src;
      await image.decode();
      const canvas = document.createElement("canvas");
      canvas.width = image.naturalWidth;
      canvas.height = image.naturalHeight;
      const ctx = canvas.getContext("2d")!;
      ctx.drawImage(image, 0, 0);
      return { width: canvas.width, height: canvas.height, rgba: Array.from(ctx.getImageData(0, 0, canvas.width, canvas.height).data) };
    }, url);
    expect([pixels.width, pixels.height]).toEqual([256, 256]);
    expect(jsQR(Uint8ClampedArray.from(pixels.rgba), pixels.width, pixels.height)?.data).toBe(message);
  }
});

test("palette exports JSON, CSS and PNG with the selected harmony", async ({ page }) => {
  await gotoTool(page, "color-palette-generator");
  await page.getByLabel("Base color").fill("#ff0000");
  await page.getByLabel("Color harmony").selectOption("Triadic");
  await click(page, "Generate palette");
  await expect(page.getByText("#00FF00", { exact: true })).toBeVisible();
  const json = JSON.parse((await fileDownload(page)).bytes.toString());
  expect(json.map((entry: { hex: string }) => entry.hex)).toEqual(["#FF0000", "#00FF00", "#0000FF"]);
  expect((await fileDownload(page, 1)).bytes.toString()).toContain("--palette-2: #00FF00;");
  expect(pngDimensions((await fileDownload(page, 2)).bytes)).toEqual([600, 240]);
});

const added = liveTools().filter((tool) => ["developer", "audio", "video", "calculator", "utility", "color"].includes(tool.section));
for (const section of new Set(added.map((tool) => tool.section))) {
  test(section + " category counts, filters and search follow the registry", async ({ page }) => {
    const tools = added.filter((tool) => tool.section === section);
    await page.goto("/");
    await waitForAppReady(page);
    await page.locator("main").locator('a[href="/tools?cat=' + section + '"]').first().click();
    await expect(page).toHaveURL(new RegExp("cat=" + section));
    for (const tool of tools) await expect(page.getByRole("heading", { name: tool.title, exact: true })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Merge PDF", exact: true })).toHaveCount(0);
    await page.goto("/tools");
    await waitForAppReady(page);
    await page.getByPlaceholder(/search tools/i).fill(tools[0].title);
    await expect(page.getByRole("heading", { name: tools[0].title, exact: true })).toBeVisible();
  });
}

for (const theme of ["light", "dark"]) {
  test("all new-category routes fit a mobile viewport in " + theme + " mode and have breadcrumbs", async ({ page }) => {
    test.setTimeout(360_000);
    expect(added).toHaveLength(171);
    await page.setViewportSize({ width: 360, height: 800 });
    await gotoTool(page, added[0].slug);
    const toggle = page.getByRole("button", { name: "Switch to " + theme + " mode", exact: true }).first();
    if (await toggle.count()) await toggle.click();
    for (const tool of added) {
      const response = await gotoTool(page, tool.slug);
      expect(response?.status()).toBe(200);
      await expect(page.getByRole("heading", { level: 1, name: tool.title })).toBeVisible();
      await expect(page.getByRole("navigation", { name: /breadcrumb/i }).getByRole("link", { name: SECTION_LABELS[tool.section] }))
        .toHaveAttribute("href", "/tools?cat=" + tool.section);
      await expect.poll(() => page.evaluate(() => ({ fits: document.documentElement.scrollWidth <= window.innerWidth, dark: document.documentElement.classList.contains("dark") })))
        .toEqual({ fits: true, dark: theme === "dark" });
    }
  });
}
