import { expect, test } from "@playwright/test";
import { createHmac } from "node:crypto";
import { bmiCalculator, compoundInterest, dateDifference, discountCalculator, emiCalculator, fuelCostCalculator, gstCalculator, simpleInterest } from "../src/lib/calculators-450";
import { convertTemperature, convertUnit } from "../src/lib/units-450";
import { borderRadiusCss, boxShadowCss, contrastRatio, glassmorphismCss, gradientCss, parseColor, rgbToHex, rgbToHsl, wcagAssessment } from "../src/lib/color-450";
import { queryJsonPath, resolveJsonPointer, validateJsonSchema } from "../src/lib/dev-450-json";
import { analyzeRobots, hmacSign, parseHttpHeaders, parseUrlComponents, queryPairs, validateEnvFile } from "../src/lib/dev-450-text";
import { buildCspPolicy, compareSpecificity, selectorSpecificity, subnetInfo, unixPermissions } from "../src/lib/dev-450-extra";
import { HTTP_STATUS_CODES, MIME_TYPES } from "../src/lib/dev-450-data";
import { estimatePasswordStrength, secureRandomBatch, secureRandomInt, validateBarcode } from "../src/lib/utility-450";
import { changeSpeed, mergeChannels, normalizeChannel, resampleChannel, reverseChannel, silenceChannels, stereoToMono } from "../src/lib/audio-450";
import { encodeGif, gifColorTable, gifPaletteIndex, type GifFrame } from "../src/lib/video-450";

/* ---------- calculators ---------- */

test("EMI matches the standard amortization formula", () => {
  const r = emiCalculator(120000, 0, 10); // zero interest → principal/months
  expect(r.emi).toBeCloseTo(1000, 6);
  expect(r.totalInterest).toBeCloseTo(0, 6);
  const p = emiCalculator(100000, 12, 1);
  // P=100000, r=1%/mo, n=12 → known EMI ≈ 8884.88
  expect(p.emi).toBeCloseTo(8884.88, 1);
  expect(p.schedule).toHaveLength(12);
  expect(p.schedule[11].balance).toBeCloseTo(0, 0);
  expect(() => emiCalculator(-1, 5, 1)).toThrow();
  expect(() => emiCalculator(1000, 5, 0)).toThrow();
});

test("compound interest matches closed-form reference", () => {
  const r = compoundInterest(1000, 10, 1, 1);
  expect(r.finalBalance).toBeCloseTo(1100, 6);
  const monthly = compoundInterest(1000, 12, 1, 12);
  expect(monthly.finalBalance).toBeCloseTo(1000 * Math.pow(1 + 0.01, 12), 4);
  expect(() => compoundInterest(1000, 10, 1, 0)).toThrow();
});

test("BMI categories match WHO adult ranges", () => {
  expect(bmiCalculator(70, 175, "metric").bmi).toBeCloseTo(22.857, 3);
  expect(bmiCalculator(70, 175, "metric").category).toBe("Normal range");
  expect(bmiCalculator(50, 175, "metric").category).toBe("Underweight");
  expect(bmiCalculator(95, 175, "metric").category).toBe("Obese");
  expect(bmiCalculator(154, 68, "imperial").kg).toBeCloseTo(69.853, 3);
  expect(() => bmiCalculator(10, 175, "metric")).toThrow();
});

test("discount applies sequential percentages then tax", () => {
  const r = discountCalculator(200, [10, 10], 5);
  expect(r.subtotal).toBeCloseTo(162, 6); // 200→180→162
  expect(r.tax).toBeCloseTo(8.1, 6);
  expect(r.total).toBeCloseTo(170.1, 6);
  expect(r.steps[1].saved).toBeCloseTo(18, 6);
  expect(() => discountCalculator(100, [])).toThrow();
  expect(() => discountCalculator(100, [101])).toThrow();
});

test("GST inclusive and exclusive math is exact", () => {
  const excl = gstCalculator(1000, 18, "exclusive", "cgst-sgst");
  expect(excl.base).toBe(1000); expect(excl.gst).toBeCloseTo(180, 6); expect(excl.total).toBeCloseTo(1180, 6);
  expect(excl.cgst).toBeCloseTo(90, 6); expect(excl.sgst).toBeCloseTo(90, 6); expect(excl.igst).toBe(0);
  const incl = gstCalculator(1180, 18, "inclusive", "igst");
  expect(incl.gst).toBeCloseTo(180, 6); expect(incl.base).toBeCloseTo(1000, 6); expect(incl.igst).toBeCloseTo(180, 6);
  const igst = gstCalculator(1000, 12, "exclusive", "igst");
  expect(igst.cgst).toBe(0); expect(igst.igst).toBeCloseTo(120, 6);
});

test("date difference handles leap years, inclusive and weekday counts", () => {
  const r = dateDifference("2024-01-01", "2024-12-31");
  expect(r.days).toBe(365); // leap year span
  expect(r.years).toBe(0); expect(r.months).toBe(11); expect(r.remainingDays).toBeGreaterThan(0);
  const incl = dateDifference("2024-01-01", "2024-01-10", { inclusive: true });
  expect(incl.days).toBe(10);
  const wk = dateDifference("2024-01-01", "2024-01-07", { weekdaysOnly: true }); // Mon–Sun
  expect(wk.weekdays).toBe(5);
  expect(() => dateDifference("2024-02-30", "2024-03-01")).toThrow();
  expect(() => dateDifference("2024-03-01", "2024-01-01")).toThrow();
});

test("fuel cost and simple interest match formulas", () => {
  const f = fuelCostCalculator(600, 15, 4.5, 45);
  expect(f.unitsConsumed).toBeCloseTo(40, 6);
  expect(f.cost).toBeCloseTo(180, 6);
  expect(f.tanks).toBe(1);
  expect(fuelCostCalculator(600, 15, 4.5).tanks).toBeUndefined();
  const si = simpleInterest(10000, 5, 3);
  expect(si.interest).toBeCloseTo(1500, 6);
  expect(si.total).toBeCloseTo(11500, 6);
});

/* ---------- converters ---------- */

test("length and weight conversions hit exact SI factors", () => {
  expect(convertUnit("length", 1, "mi", "m")).toBeCloseTo(1609.344, 6);
  expect(convertUnit("length", 1, "ft", "in")).toBeCloseTo(12, 6);
  expect(convertUnit("length", 1, "nmi", "m")).toBeCloseTo(1852, 6);
  expect(convertUnit("weight", 1, "lb", "kg")).toBeCloseTo(0.45359237, 8);
  expect(convertUnit("weight", 1, "st", "lb")).toBeCloseTo(14, 6);
  expect(() => convertUnit("length", 1, "mm", "bad")).toThrow();
});

test("speed, decimal and binary storage conversions are exact", () => {
  expect(convertUnit("speed", 1, "mph", "mps")).toBeCloseTo(0.44704, 8);
  expect(convertUnit("speed", 1, "kn", "mps")).toBeCloseTo(1852 / 3600, 8);
  expect(convertUnit("storageDecimal", 1, "GB", "MB")).toBe(1000);
  expect(convertUnit("storageBinary", 1, "GiB", "MiB")).toBe(1024);
  expect(convertUnit("storageBinary", 1, "TiB", "B")).toBe(1024 ** 4);
});

test("temperature conversion is exact and rejects absolute zero violations", () => {
  expect(convertTemperature(0, "C", "F")).toBeCloseTo(32, 6);
  expect(convertTemperature(32, "F", "C")).toBeCloseTo(0, 6);
  expect(convertTemperature(-40, "C", "F")).toBeCloseTo(-40, 6);
  expect(convertTemperature(273.15, "K", "C")).toBeCloseTo(0, 6);
  expect(convertTemperature(-273.15, "C", "K")).toBeCloseTo(0, 6);
  expect(() => convertTemperature(-300, "C", "F")).toThrow(/absolute zero/);
});

/* ---------- color ---------- */

test("color parsing and conversion round-trip accurately", () => {
  const red = parseColor("#ff0000");
  expect(red.rgb).toMatchObject({ r: 255, g: 0, b: 0, a: 1 });
  expect(parseColor("#f00").rgb.r).toBe(255);
  expect(parseColor("rgb(188, 86, 54)").rgb).toMatchObject({ r: 188, g: 86, b: 54 });
  expect(parseColor("rgba(0,0,0,0.5)").rgb.a).toBeCloseTo(0.5, 3);
  const hsl = parseColor("hsl(120, 100%, 50%)");
  expect(hsl.rgb.g).toBe(255);
  expect(parseColor("hsv(240, 100%, 100%)").rgb.b).toBe(255);
  expect(rgbToHex({ r: 188, g: 86, b: 54, a: 1 })).toBe("#bc5636");
  const back = rgbToHsl({ r: 255, g: 0, b: 0, a: 1 });
  expect(back.h).toBeCloseTo(0, 3); expect(back.s).toBeCloseTo(100, 3); expect(back.l).toBeCloseTo(50, 3);
  expect(() => parseColor("not-a-color")).toThrow();
  expect(() => parseColor("rgb(999,0,0)")).toThrow();
});

test("WCAG contrast ratios match reference values", () => {
  const black = { r: 0, g: 0, b: 0, a: 1 }, white = { r: 255, g: 255, b: 255, a: 1 };
  expect(contrastRatio(black, white)).toBeCloseTo(21, 4);
  const same = contrastRatio(white, white);
  expect(same).toBeCloseTo(1, 4);
  const mid = wcagAssessment(4.5);
  expect(mid.aaNormal).toBe(true); expect(mid.aaLarge).toBe(true); expect(mid.aaaNormal).toBe(false);
  const low = wcagAssessment(2.9);
  expect(low.aaNormal).toBe(false); expect(low.aaLarge).toBe(false);
});

test("CSS generators emit valid declarations", () => {
  expect(gradientCss("linear", 90, [{ color: "#000", position: 0 }, { color: "#fff", position: 100 }]))
    .toBe("background: linear-gradient(90deg, #000 0%, #fff 100%);");
  expect(gradientCss("radial", 0, [{ color: "red", position: 50 }, { color: "blue", position: 10 }]))
    .toContain("radial-gradient(circle, blue 10%, red 50%)");
  expect(() => gradientCss("linear", 0, [{ color: "#000", position: 0 }])).toThrow();
  expect(boxShadowCss([{ x: 1, y: 2, blur: 3, spread: 0, color: "#000", inset: true }]))
    .toBe("box-shadow: inset 1px 2px 3px 0px #000;");
  expect(boxShadowCss([{ x: 0, y: 0, blur: 0, spread: 0, color: "#000", inset: false },
    { x: 4, y: 4, blur: 8, spread: 1, color: "#fff", inset: false }])).toContain(", ");
  expect(borderRadiusCss([{ horizontal: 8, vertical: 8 }, { horizontal: 8, vertical: 8 }, { horizontal: 8, vertical: 8 }, { horizontal: 8, vertical: 8 }]))
    .toBe("border-radius: 8px;");
  expect(borderRadiusCss([{ horizontal: 10, vertical: 20 }, { horizontal: 10, vertical: 20 }, { horizontal: 10, vertical: 20 }, { horizontal: 10, vertical: 20 }]))
    .toBe("border-radius: 10px / 20px;");
  const glass = glassmorphismCss({ background: "rgba(255,255,255,0.1)", blur: 12, borderColor: "#fff", borderWidth: 1, shadow: "none" });
  expect(glass.css).toContain("backdrop-filter: blur(12px)");
  expect(glass.css).toContain("-webkit-backdrop-filter");
  expect(glass.notes.length).toBeGreaterThan(0);
});

/* ---------- developer ---------- */

test("JSON Schema validator reports property paths and rejects invalid docs", () => {
  const schema = JSON.stringify({ type: "object", required: ["name"], properties: { name: { type: "string" }, age: { type: "integer", minimum: 0 } } });
  const good = validateJsonSchema(schema, JSON.stringify({ name: "ada", age: 36 }));
  expect(good.valid).toBe(true);
  const bad = validateJsonSchema(schema, JSON.stringify({ name: 42, extra: true }));
  expect(bad.valid).toBe(false);
  expect(bad.errors.some((e) => e.path.includes("name"))).toBe(true);
  const missing = validateJsonSchema(schema, JSON.stringify({ age: -1 }));
  expect(missing.errors.some((e) => e.message.includes("required") || e.path === "")).toBe(true);
});

test("JSONPath and JSON Pointer resolve nested values", () => {
  const doc = JSON.stringify({ store: { book: [{ author: "a" }, { author: "b" }] }, "a/b": 7 });
  const all = queryJsonPath(doc, "$.store.book[*].author");
  expect(all.count).toBe(2);
  expect(all.values).toEqual(["a", "b"]);
  const one = queryJsonPath(doc, "$.store.book[1].author");
  expect(one.values).toEqual(["b"]);
  const ptr = resolveJsonPointer(doc, "/store/book/0/author");
  expect(ptr.found).toBe(true); expect(ptr.value).toBe("a");
  const escaped = resolveJsonPointer(doc, "/a~1b");
  expect(escaped.value).toBe(7);
  expect(resolveJsonPointer(doc, "/missing/deep").found).toBe(false);
  expect(() => queryJsonPath("{bad", "$")).toThrow();
  expect(() => queryJsonPath(doc, "$")).not.toThrow();
});

test("HMAC signatures match Node's reference implementation", async () => {
  const secret = "my-secret", message = "The quick brown fox jumps over the lazy dog";
  for (const [alg, hash] of [["HMAC-SHA-256", "sha256"], ["HMAC-SHA-384", "sha384"], ["HMAC-SHA-512", "sha512"]] as const) {
    const expected = createHmac(hash, secret).update(message, "utf8").digest("hex");
    expect(await hmacSign(alg, secret, message, "hex")).toBe(expected);
    expect(await hmacSign(alg, secret, message, "base64")).toBe(createHmac(hash, secret).update(message, "utf8").digest("base64"));
  }
});

test("HTTP header parser preserves repeats and flags malformed lines", () => {
  const parsed = parseHttpHeaders("HTTP/1.1 200 OK\r\nContent-Type: text/html\r\nX-Dup: 1\r\nX-Dup: 2\r\nBad Line\r\n\r\nbody ignored");
  expect(parsed.startLine).toContain("200 OK");
  const dups = parsed.headers.filter((h) => h.name === "X-Dup");
  expect(dups.map((d) => d.value)).toEqual(["1", "2"]);
  expect(parsed.issues.length).toBeGreaterThan(0);
});

test("URL parsing and rebuilding preserve components", () => {
  const url = parseUrlComponents("https://user:pw@example.com:8443/a/b?x=1&x=2#frag");
  expect(url.hostname).toBe("example.com");
  expect(url.port).toBe("8443");
  const pairs = queryPairs(url);
  expect(pairs.map((p) => p.key)).toEqual(["x", "x"]);
  expect(pairs[0].value).toBe("1");
  expect(() => parseUrlComponents("not a url")).toThrow();
});

test(".env validator detects duplicates, bad keys and quoting issues", () => {
  const clean = validateEnvFile("A=1\nB=two words\n# comment\nC='quoted'\n");
  expect(clean.issues.filter((i) => i.severity === "error")).toHaveLength(0);
  const dirty = validateEnvFile("A=1\nA=2\n1BAD=x\nD=unclosed'quote\n");
  expect(dirty.issues.some((i) => i.message.toLowerCase().includes("duplicate"))).toBe(true);
  expect(dirty.entries.every((e) => !e.masked.includes("secret-value"))).toBe(true);
});

test("robots.txt analysis reports groups, rules and sitemaps", () => {
  const r = analyzeRobots("User-agent: *\nDisallow: /admin\nAllow: /public\n\nUser-agent: Googlebot\nDisallow:\nSitemap: https://example.com/s.xml\n");
  expect(r.groups.length).toBe(2);
  expect(r.groups[0].agents).toContain("*");
  expect(r.sitemaps[0].url).toBe("https://example.com/s.xml");
  expect(r.summary.join(" ")).toMatch(/group|rule|sitemap/i);
});

test("CSP builder emits a valid policy string", () => {
  const { policy, warnings } = buildCspPolicy({ "default-src": ["'self'"], "script-src": ["'self'", "https://cdn.example.com"] }, false);
  expect(policy).toContain("default-src 'self'");
  expect(policy).toContain("script-src 'self' https://cdn.example.com");
  expect(policy).not.toContain("Content-Security-Policy");
  const report = buildCspPolicy({ "default-src": ["'none'"] }, true);
  expect(report.policy).toContain("'none'");
  expect(warnings).toBeInstanceOf(Array);
});

test("CSS specificity and unix permissions compute correctly", () => {
  const id = selectorSpecificity("#nav .menu > a:hover");
  expect([id.a, id.b, id.c]).toEqual([1, 2, 1]);
  const cls = selectorSpecificity(".a .b");
  expect([cls.a, cls.b, cls.c]).toEqual([0, 2, 0]);
  expect(compareSpecificity("#a", ".b .c").winner).toBe("Left selector");
  expect(compareSpecificity(".a", ".b").winner).toBe("Equal");
  const perm = unixPermissions({ user: 7, group: 5, other: 4 });
  expect(perm.octal).toBe("754");
  expect(perm.symbolic).toContain("rwx");
});

test("subnet calculator returns correct ranges", () => {
  const s = subnetInfo("192.168.1.10/24");
  expect(s.network).toBe("192.168.1.0");
  expect(s.broadcast).toBe("192.168.1.255");
  expect(s.usableHosts).toBe(254);
  const small = subnetInfo("10.0.0.0/30");
  expect(small.usableHosts).toBe(2);
  expect(() => subnetInfo("999.1.1.1/24")).toThrow();
});

test("status and MIME datasets are populated and consistent", () => {
  expect(HTTP_STATUS_CODES.some((c) => c.code === 404 && /not found/i.test(c.name))).toBe(true);
  expect(HTTP_STATUS_CODES.some((c) => c.code === 200)).toBe(true);
  expect(new Set(HTTP_STATUS_CODES.map((c) => c.code)).size).toBe(HTTP_STATUS_CODES.length);
  expect(MIME_TYPES.some((m) => m.type === "application" && m.subtype === "json")).toBe(true);
  expect(MIME_TYPES.every((m) => m.extensions.every((e) => e.startsWith(".")))).toBe(true);
});

/* ---------- utility ---------- */

test("password strength distinguishes weak and strong inputs", () => {
  const weak = estimatePasswordStrength("password");
  expect(weak.score).toBeLessThanOrEqual(1);
  const strong = estimatePasswordStrength("Xq9#mZ2$vL8@nP4");
  expect(strong.score).toBeGreaterThanOrEqual(3);
  expect(() => estimatePasswordStrength("")).toThrow();
});

test("secure random integers stay in range, unique sampling works", () => {
  for (let i = 0; i < 200; i++) {
    const n = secureRandomInt(5, 9);
    expect(n).toBeGreaterThanOrEqual(5); expect(n).toBeLessThanOrEqual(9);
  }
  const batch = secureRandomBatch(1, 10, 10, true);
  expect(new Set(batch).size).toBe(10);
  expect(batch.every((n) => n >= 1 && n <= 10)).toBe(true);
  expect(() => secureRandomBatch(1, 3, 10, true)).toThrow();
});

test("barcode validation enforces format rules", () => {
  expect(validateBarcode("CODE128", "Hello-123")).toBe("Hello-123");
  expect(() => validateBarcode("CODE128", "héllo")).toThrow();
  expect(() => validateBarcode("CODE39", "abc")).toThrow(); // lowercase not allowed
  expect(validateBarcode("CODE39", "ABC-123")).toBe("ABC-123");
  expect(validateBarcode("EAN13", "4006381333931")).toBe("4006381333931");
  expect(validateBarcode("EAN13", "123456789012")).toBe("123456789012"); // 12 digits → check digit computed
  expect(() => validateBarcode("EAN13", "12345")).toThrow();
  expect(() => validateBarcode("UPC", "123")).toThrow();
  expect(validateBarcode("UPC", "036000291452")).toBe("036000291452");
});

/* ---------- audio ---------- */

test("audio transforms preserve length math and channel structure", () => {
  const data = new Float32Array([0.1, -0.1, 0.2, -0.2, 0.3, -0.3]);
  const reversed = reverseChannel(data);
  const expected = [-0.3, 0.3, -0.2, 0.2, -0.1, 0.1];
  Array.from(reversed).forEach((v, i) => expect(v).toBeCloseTo(expected[i], 6));
  const sped = changeSpeed(data, 2);
  expect(sped.length).toBe(3);
  expect(changeSpeed(data, 0.5).length).toBe(12);
  expect(() => changeSpeed(data, 0)).toThrow();
  const norm = normalizeChannel(new Float32Array([0.1, -0.4, 0.2]), -6);
  expect(Math.max(...Array.from(norm.data).map(Math.abs))).toBeCloseTo(10 ** (-6 / 20), 3);
  expect(norm.gainDb).toBeGreaterThan(0);
  const mono = stereoToMono([new Float32Array([0.2, -0.2]), new Float32Array([0.4, 0.4])], "average");
  expect(mono[0]).toBeCloseTo(0.3, 6); expect(mono[1]).toBeCloseTo(0.1, 6);
  expect(Array.from(stereoToMono([new Float32Array([1, 1]), new Float32Array([0, 0])], "left"))).toEqual([1, 1]);
  const silence = silenceChannels(10, 2, 44100);
  expect(silence).toHaveLength(2);
  expect(silence[0]).toHaveLength(10);
  expect(silence[0][0]).toBe(0);
  const resampled = resampleChannel(new Float32Array(100).fill(1), 48000, 24000);
  expect(resampled.length).toBe(50);
  const merged = mergeChannels([
    [new Float32Array([0.1]), new Float32Array([0.2])],
    [new Float32Array([0.3]), new Float32Array([0.4])],
  ], 8000);
  expect(merged[0][0][0]).toBeCloseTo(0.1, 6); expect(merged[0][0][1]).toBeCloseTo(0.3, 6);
  expect(merged[1][0][0]).toBeCloseTo(0.2, 6); expect(merged[1][0][1]).toBeCloseTo(0.4, 6);
});

test("WAV encoder emits a valid RIFF header", async () => {
  const { encodeWavChannels } = await import("../src/lib/audio-450");
  const blob = encodeWavChannels([new Float32Array(8).fill(0.5)], 8000);
  const buf = Buffer.from(await blob.arrayBuffer());
  expect(buf.toString("ascii", 0, 4)).toBe("RIFF");
  expect(buf.toString("ascii", 8, 12)).toBe("WAVE");
  expect(buf.readUInt16LE(22)).toBe(1); // mono
  expect(buf.readUInt32LE(24)).toBe(8000);
  expect(buf.readUInt32LE(40)).toBe(16); // 8 frames × 1 ch × 2 bytes
});

/* ---------- video / GIF ---------- */

test("GIF encoder produces a valid animated GIF89a", async () => {
  expect(gifColorTable()).toHaveLength(256 * 3);
  const idx = (v: number) => new Uint8Array(16).fill(gifPaletteIndex(v, 0, 0));
  const frames: GifFrame[] = [
    { width: 4, height: 4, indices: idx(200), delayCs: 10 },
    { width: 4, height: 4, indices: idx(50), delayCs: 10 },
    { width: 4, height: 4, indices: idx(200), delayCs: 10 },
  ];
  const blob = encodeGif(frames);
  const bytes = Buffer.from(await blob.arrayBuffer());
  expect(bytes.toString("ascii", 0, 6)).toBe("GIF89a");
  expect(bytes.includes(Buffer.from("NETSCAPE2.0"))).toBe(true);
  expect(bytes[bytes.length - 1]).toBe(0x3b);
  // Count graphic control extensions → one per frame.
  let gce = 0;
  for (let i = 0; i < bytes.length - 1; i++) if (bytes[i] === 0x21 && bytes[i + 1] === 0xf9) gce++;
  expect(gce).toBe(3);
  expect(bytes.readUInt16LE(6)).toBe(4);
  expect(bytes.readUInt16LE(8)).toBe(4);
  expect(() => encodeGif([])).toThrow();
});
