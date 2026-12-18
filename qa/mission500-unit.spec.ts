import { expect, test } from "@playwright/test";
import { formatXml, formatYaml, hasXmlDtd, minifyCss, minifyHtml, minifyJavaScript } from "../src/lib/dev-500-format";
import {
  buildCommitMessage, buildGitignore, buildHttpRequest, compareJsonDocuments,
  jsonToJsonSchema, jsonToTypescript, parseCurlCommand,
} from "../src/lib/dev-500-tools";
import {
  detectSilence, encodeWavPcm, extractChannel, loopChannels, monoToStereo,
  removeSilence, toneChannels, BIT_DEPTHS,
} from "../src/lib/audio-500";
import { paddedDimensions, aspectCanvas } from "../src/lib/video-500";
import {
  ACTIVITY_LEVELS, addDurations, averageCalculator, calorieCalculator,
  inflationCalculator, loanAffordability, salaryCalculator, sipCalculator, timeDifference,
} from "../src/lib/calculators-500";
import {
  buildTeams, buildVCard, normalizeChecksum, pickNames, pickOption,
  verifyChecksum, wifiPayload,
} from "../src/lib/utility-500";
import { animationCss, textShadowCss, transformCss } from "../src/lib/color-500";

/* ---------- developer: minifiers & formatters ---------- */

test("javascript minifier preserves semantics and reports savings", async () => {
  const source = "function add(a, b) {\n  // a comment\n  return a + b;\n}\nconsole.log(add(1, 2));\n";
  const result = await minifyJavaScript(source, false);
  expect(result.output).not.toContain("a comment");
  expect(result.output).toContain("add");
  expect(result.outputBytes).toBeLessThan(result.originalBytes);
  expect(result.savedPercent).toBeGreaterThan(0);
  const kept = await minifyJavaScript("/*! license */\nvar x = 1;", true);
  expect(kept.output).toContain("license");
  await expect(minifyJavaScript("function {", false)).rejects.toThrow(/parse error/i);
  await expect(minifyJavaScript("", false)).rejects.toThrow();
});

test("css minifier compacts declarations and rejects invalid css", async () => {
  const result = await minifyCss(".a {\n  color: red;\n  margin: 0px;\n}\n");
  expect(result.output).toContain(".a");
  expect(result.output).toContain("color:red");
  expect(result.outputBytes).toBeLessThan(result.originalBytes);
  await expect(minifyCss(".a { !!! }")).rejects.toThrow(/parse error/i);
});

test("html minifier preserves whitespace-sensitive elements", async () => {
  const source = '<div>  hello   world  </div>\n<pre>  keep   this  </pre>\n<!-- gone -->\n<script>var x = 1;</' + "script>";
  const result = await minifyHtml(source, true);
  expect(result.output).toContain("<pre>  keep   this  </pre>");
  expect(result.output).not.toContain("gone");
  expect(result.output).toContain("var x = 1;"); // inert text preserved
  await expect(minifyHtml("", true)).rejects.toThrow();
});

test("html minifier keeps inline spacing and honors comment toggle", async () => {
  const kept = await minifyHtml('<span>a</span>   <span>b</span><!-- c -->', false);
  expect(kept.output).toContain("</span> <span>");
  expect(kept.output).toContain("<!-- c -->");
  const stripped = await minifyHtml('<div>a</div>\n\n<div>b</div>', true);
  expect(stripped.output).toBe("<div>a</div><div>b</div>");
  const attrs = await minifyHtml('<a   href = "x"   title=\'a > b\'>go</a>', true);
  expect(attrs.output).toContain('title=\'a > b\'');
  const unterminated = await minifyHtml("<div>ok <span", true);
  expect(unterminated.output).toContain("<span");
});

test("xml formatter validates, indents and rejects DTDs", async () => {
  const flat = "<root><a>1</a><b x='2'>text</b></root>";
  const out = await formatXml(flat, 2);
  expect(out.valid).toBe(true);
  expect(out.output).toContain("\n  <a>1</a>");
  expect(hasXmlDtd("<!DOCTYPE x><x/>")).toBe(true);
  await expect(formatXml("<!DOCTYPE x [<!ENTITY e 'v'>]><x>&e;</x>", 2)).rejects.toThrow(/DTD|ENTITY/i);
  await expect(formatXml("<root><unclosed>", 2)).rejects.toThrow(/Invalid XML/i);
  await expect(formatXml("", 2)).rejects.toThrow();
});

test("yaml formatter validates and bounds aliases", async () => {
  const out = await formatYaml("a: 1\nb:\n  - x\n  - y\n", 2);
  expect(out.output).toContain("a: 1");
  expect(out.output).toContain("- x");
  await expect(formatYaml("a: [unclosed", 2)).rejects.toThrow(/YAML/i);
  // Exponential alias bomb must be rejected by the alias bound.
  let bomb = "a: &a [\"x\"]\n";
  for (let i = 0; i < 12; i++) bomb += "b" + i + ": &b" + i + " [*a, *a, *a, *a, *a, *a, *a, *a, *a, *a]\n";
  await expect(formatYaml(bomb, 2)).rejects.toThrow(/alias/i);
});

/* ---------- developer: json diff / typescript / schema ---------- */

test("json diff reports added, removed and modified paths", () => {
  const a = JSON.stringify({ name: "ada", age: 36, tags: ["a"], old: true });
  const b = JSON.stringify({ name: "ada", age: 37, tags: ["a", "b"], extra: { x: 1 } });
  const { entries, report } = compareJsonDocuments(a, b);
  const kinds = Object.fromEntries(entries.map((e) => [e.path, e.kind]));
  expect(kinds["$.age"]).toBe("modified");
  expect(kinds["$.tags[1]"]).toBe("added");
  expect(kinds["$.old"]).toBe("removed");
  expect(kinds["$.extra"]).toBe("added");
  expect(report).toContain("MODIFIED");
  expect(compareJsonDocuments(a, a).entries).toHaveLength(0);
  expect(() => compareJsonDocuments("{bad", "{}")).toThrow();
});

test("json to typescript emits valid nested interfaces", () => {
  const ts = jsonToTypescript(JSON.stringify({
    user: { name: "ada", age: 36, tags: ["x", "y"], address: null },
    active: true,
  }), "ApiResponse");
  expect(ts).toContain("export interface ApiResponse");
  expect(ts).toContain("name: string");
  expect(ts).toContain("tags: string[]");
  expect(ts).toContain("address:");
  expect(ts).toContain("active: boolean");
  // Primitive and array roots produce type aliases.
  expect(jsonToTypescript('"hi"', "T")).toContain("export type T = string");
  expect(jsonToTypescript("[1,2]", "Nums")).toContain("export type Nums = number[]");
  expect(() => jsonToTypescript("{bad", "T")).toThrow();
});

test("json schema generator infers object, array and required fields", () => {
  const schema = JSON.parse(jsonToJsonSchema(JSON.stringify({
    name: "ada", age: 36, tags: ["a", "b"], meta: { verified: true },
  }), { required: "all" }));
  expect(schema.$schema).toContain("json-schema.org");
  expect(schema.type).toBe("object");
  expect(schema.properties.name.type).toBe("string");
  expect(schema.properties.age.type).toBe("integer");
  expect(schema.properties.tags.type).toBe("array");
  expect(schema.properties.meta.type).toBe("object");
  expect(schema.required).toContain("name");
  const none = JSON.parse(jsonToJsonSchema('{"a":1,"b":null}', { required: "none" }));
  expect(none.required).toBeUndefined();
});

/* ---------- developer: http request builder & curl parser ---------- */

test("http request builder emits display and curl with query params", () => {
  const out = buildHttpRequest({
    method: "post", url: "https://api.example.com/items",
    headers: [{ name: "Accept", value: "application/json" }, { name: "Authorization", value: "Bearer x" }],
    query: [{ name: "page", value: "2" }],
    body: '{"a":1}', bodyType: "json",
  });
  expect(out.display).toContain("POST /items?page=2 HTTP/1.1");
  expect(out.display).toContain("Authorization: Bearer x");
  expect(out.curl).toContain("-X POST");
  expect(out.curl).toContain("page=2");
  expect(out.curl).toContain("--data-raw '{\"a\":1}'");
  expect(out.warnings.some((w) => /sensitive/i.test(w))).toBe(true);
  expect(() => buildHttpRequest({ method: "GET", url: "notaurl", headers: [], query: [], body: "", bodyType: "none" })).toThrow();
  expect(() => buildHttpRequest({ method: "GET", url: "ftp://x", headers: [], query: [], body: "", bodyType: "none" })).toThrow();
});

test("curl parser extracts method, url, headers and masks secrets", () => {
  const parsed = parseCurlCommand(`curl -X PUT 'https://api.example.com/u/1' -H 'Authorization: Bearer sekrit' -H 'X-Test: yes' --data-raw '{"a":1}' -s`);
  expect(parsed.method).toBe("PUT");
  expect(parsed.url).toBe("https://api.example.com/u/1");
  expect(parsed.data).toBe('{"a":1}');
  const auth = parsed.headers.find((h) => h.name === "Authorization")!;
  expect(auth.masked).toBe(true);
  expect(auth.value).toBe("(masked)");
  expect(parsed.headers.find((h) => h.name === "X-Test")!.value).toBe("yes");
  expect(parsed.flags["-s"]).toBe(true);
  // Long flags without '=' must parse correctly.
  const long = parseCurlCommand("curl --request DELETE --header 'X-A: 1' --url https://example.com/x");
  expect(long.method).toBe("DELETE");
  expect(long.url).toBe("https://example.com/x");
  expect(long.headers[0].name).toBe("X-A");
  const get = parseCurlCommand("curl https://example.com");
  expect(get.method).toBe("GET");
  const post = parseCurlCommand("curl -d 'a=1' https://example.com");
  expect(post.method).toBe("POST");
  expect(() => parseCurlCommand("wget https://x")).toThrow();
  expect(parseCurlCommand("curl --unknown-flag https://x").unsupported.length).toBeGreaterThan(0);
});

/* ---------- developer: gitignore & commit builder ---------- */

test("gitignore builder merges templates and dedupes", () => {
  const out = buildGitignore(["node", "env"], "custom.log\n.env");
  expect(out.content).toContain("node_modules/");
  expect(out.content).toContain("# Node.js");
  expect(out.content).toContain("custom.log");
  const envLines = out.content.split("\n").filter((l) => l === ".env");
  expect(envLines.length).toBe(1); // template + custom dedupe? (template adds "# Environment" + ".env"; custom ".env" deduped)
  expect(out.count).toBeGreaterThan(0);
  expect(buildGitignore([], "").content.trim()).toBe("");
});

test("commit message builder enforces conventional format", () => {
  const ok = buildCommitMessage({ type: "feat", scope: "api", description: "add login flow", body: "details here", breaking: true });
  expect(ok.message).toContain("feat(api)!: add login flow");
  expect(ok.message).toContain("BREAKING CHANGE:");
  expect(ok.issues).toHaveLength(0);
  const bad = buildCommitMessage({ type: "nope", scope: "", description: "Bad description.", body: "", breaking: false });
  expect(bad.issues.length).toBeGreaterThanOrEqual(2);
});

/* ---------- audio ---------- */

test("channel extract and mono-to-stereo preserve samples", () => {
  const left = new Float32Array([0.1, -0.2, 0.3]);
  const right = new Float32Array([0.9, 0.8, 0.7]);
  const extracted = extractChannel([left, right], 1);
  expect(extracted).toHaveLength(1);
  expect(Array.from(extracted[0])).toEqual(Array.from(right));
  expect(() => extractChannel([left], 1)).toThrow();
  const stereo = monoToStereo([new Float32Array([0.5, -0.5])], 0.5, 1);
  expect(Array.from(stereo[0])).toEqual([0.25, -0.25]);
  expect(Array.from(stereo[1])).toEqual([0.5, -0.5]);
  expect(() => monoToStereo([left, right], 1, 1)).toThrow();
  expect(() => monoToStereo([left], 3, 1)).toThrow();
});

test("silence detection and removal respect thresholds and padding", () => {
  // 1000 frames @ 1000 Hz: loud, then 0.4 s silent, then loud.
  const rate = 1000;
  const data = new Float32Array(rate);
  for (let i = 400; i < 800; i++) data[i] = 0.5;
  const regions = detectSilence([data], rate, -40, 0.2);
  expect(regions).toHaveLength(2); // head silence 0–0.4 and tail 0.8–1.0
  expect(regions[0].start).toBe(0);
  expect(regions[0].end).toBeCloseTo(0.4, 2);
  const removed = removeSilence([data], rate, -40, 0.2, 0.05);
  expect(removed.keptRegions).toBe(1);
  expect(removed.channels[0].length).toBeLessThan(data.length);
  expect(removed.removedSeconds).toBeGreaterThan(0);
  const none = removeSilence([data.fill(0.5)], rate, -40, 0.2, 0);
  expect(none.channels[0].length).toBe(data.length);
});

test("loop maker produces the documented total length", () => {
  const src = [new Float32Array(8000).fill(0.25)]; // 1 s @ 8 kHz
  const out = loopChannels(src, 3, 0, 8000);
  expect(out[0].length).toBe(24000);
  const faded = loopChannels(src, 4, 0.01, 8000); // fade = 80 samples
  expect(faded[0].length).toBe(8000 + 3 * (8000 - 80));
  expect(() => loopChannels(src, 1, 0, 8000)).toThrow();
  expect(() => loopChannels(src, 3, 1, 8000)).toThrow(); // fade exceeds 25%
});

test("wav pcm encoder writes correct headers for every bit depth", async () => {
  const samples = [new Float32Array([0.5, -0.5, 0.25, -0.25])];
  for (const bits of BIT_DEPTHS) {
    const { blob } = encodeWavPcm(samples, 8000, bits as 8 | 16 | 24 | 32, false);
    const buf = Buffer.from(await blob.arrayBuffer());
    expect(buf.toString("ascii", 0, 4)).toBe("RIFF");
    expect(buf.toString("ascii", 8, 12)).toBe("WAVE");
    expect(buf.readUInt16LE(22)).toBe(1);
    expect(buf.readUInt16LE(34)).toBe(bits);
    expect(buf.readUInt32LE(24)).toBe(8000);
    const bytesPer = bits / 8;
    expect(buf.readUInt32LE(40)).toBe(4 * bytesPer);
    expect(buf.length).toBe(44 + 4 * bytesPer);
  }
  // 8-bit WAV is unsigned offset binary.
  const eight = encodeWavPcm([new Float32Array([1])], 8000, 8, false);
  const buf8 = Buffer.from(await eight.blob.arrayBuffer());
  expect(buf8[44]).toBe(255); // 1.0 → 255
  const clipped = encodeWavPcm([new Float32Array([2])], 8000, 16, false);
  expect(clipped.clipped).toBe(1);
});

test("tone generator produces bounded, enveloped waveforms", () => {
  const opts = { duration: 0.1, amplitude: 0.25, fadeIn: 0.01, fadeOut: 0.01, sampleRate: 8000, channels: 1 };
  const sine = toneChannels({ ...opts, shape: "sine", frequency: 440 });
  expect(sine).toHaveLength(1);
  expect(sine[0].length).toBe(800);
  expect(Math.abs(sine[0][0])).toBeLessThan(0.01); // fade-in starts near zero
  const max = Math.max(...Array.from(sine[0]).map(Math.abs));
  expect(max).toBeGreaterThan(0.2);
  expect(max).toBeLessThanOrEqual(0.25 + 1e-6);
  const noFade = { ...opts, fadeIn: 0, fadeOut: 0 };
  const square = toneChannels({ ...noFade, shape: "square", frequency: 100 });
  expect(square[0][10]).toBeCloseTo(0.25, 3); // phase 0.125 → +1
  expect(square[0][50]).toBeCloseTo(-0.25, 3); // phase 0.625 → -1
  const stereo = toneChannels({ ...opts, shape: "triangle", frequency: 220, channels: 2 });
  expect(stereo).toHaveLength(2);
  expect(() => toneChannels({ ...opts, shape: "sine", frequency: 5 })).toThrow();
  expect(() => toneChannels({ ...opts, shape: "sine", frequency: 440, amplitude: 0.9 })).toThrow();
  expect(() => toneChannels({ ...opts, shape: "sine", frequency: 440, fadeIn: 0.09, fadeOut: 0.09 })).toThrow();
});

/* ---------- video (pure geometry) ---------- */

test("video border padding and aspect canvas math", () => {
  const p = paddedDimensions(160, 90, 10, 4);
  expect(p.width).toBe(160 + 20 + 8);
  expect(p.height).toBe(90 + 20 + 8);
  const wide = aspectCanvas("9:16", 160, 90);
  expect(wide.height).toBeGreaterThan(wide.width);
  const square = aspectCanvas("1:1", 160, 90);
  expect(square.width).toBe(square.height);
  expect(aspectCanvas("original", 160, 90).width).toBe(160);
});

/* ---------- calculators ---------- */

test("loan affordability inverts the annuity formula", () => {
  // $2,500/mo at 0% for 20 years → $600,000 principal.
  const r = loanAffordability(2500, 0, 20);
  expect(r.principal).toBeCloseTo(600000, 2);
  expect(r.totalInterest).toBeCloseTo(0, 2);
  const withInterest = loanAffordability(2500, 6, 20);
  expect(withInterest.principal).toBeLessThan(600000);
  expect(withInterest.totalInterest).toBeGreaterThan(0);
  expect(() => loanAffordability(0, 5, 10)).toThrow();
});

test("sip calculator matches annuity-due reference", () => {
  const r = sipCalculator(10000, 1, 0);
  expect(r.futureValue).toBeCloseTo(120000, 2);
  expect(r.growth).toBeCloseTo(0, 2);
  const grow = sipCalculator(10000, 1, 12);
  const monthly = 0.01;
  const expected = 10000 * ((Math.pow(1 + monthly, 12) - 1) / monthly) * (1 + monthly);
  expect(grow.futureValue).toBeCloseTo(expected, 0);
  expect(grow.invested).toBe(120000);
  expect(grow.disclaimer).toMatch(/not guaranteed/i);
});

test("inflation calculator compounds correctly", () => {
  const r = inflationCalculator(10000, 5, 10);
  expect(r.futureCost).toBeCloseTo(16288.95, 1);
  expect(r.factor).toBeCloseTo(1.6289, 3);
  expect(r.formula).toContain("(1 + 5%/100)^10");
  expect(() => inflationCalculator(-5, 5, 10)).toThrow();
});

test("salary calculator converts across periods", () => {
  const r = salaryCalculator(52000, { hoursPerWeek: 40, daysPerWeek: 5, deductionPercent: 10 });
  expect(r.monthly).toBeCloseTo(4333.33, 1);
  expect(r.weekly).toBeCloseTo(1000, 1);
  expect(r.daily).toBeCloseTo(200, 1);
  expect(r.hourly).toBeCloseTo(25, 1);
  expect(r.estimatedNetMonthly).toBeCloseTo(3900, 0);
  expect(() => salaryCalculator(50000, { hoursPerWeek: 200 })).toThrow();
});

test("time duration handles overnight and sums", () => {
  expect(timeDifference("09:00", "17:30", false).text).toContain("8h 30m");
  expect(timeDifference("22:00", "02:00", true).totalSeconds).toBe(4 * 3600);
  expect(() => timeDifference("09:00", "08:00", false)).toThrow();
  expect(() => timeDifference("25:00", "26:00", false)).toThrow();
  expect(addDurations(["1:30:00", "45:00", "900"]).totalSeconds).toBe(5400 + 2700 + 900);
  expect(addDurations([]).totalSeconds).toBe(0);
  expect(() => addDurations(["abc"])).toThrow();
});

test("average calculator computes mean, median and weighted mean", () => {
  const r = averageCalculator([10, 20, 30, 40]);
  expect(r.mean).toBe(25); expect(r.median).toBe(25); expect(r.min).toBe(10); expect(r.max).toBe(40);
  expect(r.sum).toBe(100);
  const odd = averageCalculator([3, 1, 2]);
  expect(odd.median).toBe(2);
  const w = averageCalculator([10, 20, 30], [1, 1, 2]);
  expect(w.weightedMean).toBeCloseTo((10 + 20 + 60) / 4, 6);
  expect(() => averageCalculator([])).toThrow();
  expect(() => averageCalculator([1, 2], [1])).toThrow();
  expect(() => averageCalculator([1, 2], [0, 0])).toThrow();
  expect(() => averageCalculator([NaN])).toThrow();
});

test("calorie calculator implements Mifflin-St Jeor", () => {
  const r = calorieCalculator({ sex: "male", age: 30, heightCm: 175, weightKg: 70, activity: "moderate" });
  const bmr = 10 * 70 + 6.25 * 175 - 5 * 30 + 5;
  expect(r.bmr).toBe(Math.round(bmr));
  const level = ACTIVITY_LEVELS.find((l) => l.id === "moderate")!;
  expect(r.tdee).toBe(Math.round(bmr * level.factor));
  const female = calorieCalculator({ sex: "female", age: 30, heightCm: 175, weightKg: 70, activity: "sedentary" });
  expect(female.bmr).toBe(Math.round(10 * 70 + 6.25 * 175 - 5 * 30 - 161));
  expect(r.disclaimer).toMatch(/not medical/i);
  expect(() => calorieCalculator({ sex: "male", age: 10, heightCm: 175, weightKg: 70, activity: "moderate" })).toThrow();
  expect(() => calorieCalculator({ sex: "male", age: 30, heightCm: 175, weightKg: 70, activity: "ultra" })).toThrow();
});

/* ---------- utility ---------- */

test("name picker respects replacement rules", () => {
  const names = ["a", "b", "c"];
  const unique = pickNames(names, 3, true);
  expect(new Set(unique).size).toBe(3);
  expect(() => pickNames(names, 4, true)).toThrow();
  const withRep = pickNames(names, 10, false);
  expect(withRep).toHaveLength(10);
  withRep.forEach((n) => expect(names).toContain(n));
  expect(() => pickNames([], 1, false)).toThrow();
});

test("team generator balances sizes deterministically", () => {
  const names = Array.from({ length: 10 }, (_, i) => "p" + i);
  const { teams, counts } = buildTeams(names, 3);
  expect(teams.flat()).toHaveLength(10);
  expect(Math.max(...counts) - Math.min(...counts)).toBeLessThanOrEqual(1);
  const sized = buildTeams(names, 10, 4);
  expect(sized.teams.every((t) => t.length <= 4)).toBe(true);
  expect(() => buildTeams(names, 1)).toThrow();
  expect(() => buildTeams([], 2)).toThrow();
});

test("decision wheel picks valid options and removes when asked", () => {
  const options = ["a", "b", "c"];
  const pick = pickOption(options, true);
  expect(options).toContain(pick.option);
  expect(pick.remaining).toHaveLength(2);
  expect(pick.remaining).not.toContain(pick.option);
  const keep = pickOption(options, false);
  expect(keep.remaining).toHaveLength(3);
  expect(() => pickOption([], false)).toThrow();
});

test("wifi payload escapes special characters correctly", () => {
  const payload = wifiPayload('My "Net", 5GHz', "p@ss;word", "WPA", true);
  expect(payload).toBe('WIFI:T:WPA;S:My \\"Net\\"\\, 5GHz;P:p@ss\\;word;H:true;');
  const open = wifiPayload("cafe", "", "nopass", false);
  expect(open).toBe("WIFI:T:nopass;S:cafe;H:false;");
  expect(() => wifiPayload("", "x", "WPA", false)).toThrow();
  expect(() => wifiPayload("net", "", "WPA", false)).toThrow();
});

test("vcard escapes fields and folds long lines", () => {
  const vcf = buildVCard({
    firstName: "Ada", lastName: "Lovelace", organization: "Analytical Engines, Inc",
    title: "Engineer", phone: "+1 555", email: "ada@example.com", website: "https://example.com",
    street: "1 Main St", city: "London", region: "", postalCode: "EC1", country: "UK",
    notes: "Line one\nLine two; with semicolon",
  });
  expect(vcf).toContain("BEGIN:VCARD");
  expect(vcf).toContain("VERSION:4.0");
  expect(vcf).toContain("FN:Ada Lovelace");
  expect(vcf).toContain("ORG:Analytical Engines\\, Inc");
  expect(vcf).toContain("NOTE:Line one\\nLine two\\; with semicolon");
  expect(vcf).toContain("END:VCARD");
  const lines = vcf.split("\r\n");
  lines.forEach((l) => expect(l.length).toBeLessThanOrEqual(75)); // 74 + leading space fold
  expect(buildVCard({ firstName: "", lastName: "", organization: "", title: "", phone: "", email: "", website: "", street: "", city: "", region: "", postalCode: "", country: "", notes: "" })).toContain("FN:Contact");
});

test("checksum verification normalizes and compares digests", () => {
  const actual = "9f86d081884c7d659a2feaa0c55ad015a3bf4f1b2b0b822cd15d6c15b0f00a08";
  expect(verifyChecksum(actual, "9F86D081884C7D659A2FEAA0C55AD015A3BF4F1B2B0B822CD15D6C15B0F00A08").match).toBe(true);
  expect(verifyChecksum(actual, "sha256:9f86d081884c7d659a2feaa0c55ad015a3bf4f1b2b0b822cd15d6c15b0f00a08").match).toBe(true);
  expect(verifyChecksum(actual, "0x" + actual).match).toBe(true);
  expect(verifyChecksum(actual, "deadbeef").match).toBe(false);
  expect(normalizeChecksum("SHA-256:AB-CD")).toBe("abcd");
  expect(() => verifyChecksum(actual, "not-hex!")).toThrow();
});

/* ---------- color & design ---------- */

test("text shadow css composes multiple layers with opacity", () => {
  const css = textShadowCss([
    { offsetX: 2, offsetY: 2, blur: 4, color: "#000000" },
    { offsetX: -1, offsetY: 3, blur: 0, color: "#ff0000" },
  ], 0.5);
  expect(css).toContain("text-shadow:");
  expect(css).toContain("2px 2px 4px rgba(0, 0, 0, 0.5)");
  expect(css).toContain("-1px 3px 0px rgba(255, 0, 0, 0.5)");
  expect(() => textShadowCss([], 1)).toThrow();
  expect(() => textShadowCss([{ offsetX: 0, offsetY: 0, blur: 0, color: "#000" }], 2)).toThrow();
});

test("transform css orders translate rotate scale skew", () => {
  const css = transformCss({ translateX: 10, translateY: -5, rotate: 45, scaleX: 1.5, scaleY: 0.5, skewX: 10, skewY: 0, originX: 25, originY: 75 });
  expect(css).toContain("transform: translate(10px, -5px) rotate(45deg) scale(1.5, 0.5) skew(10deg, 0deg);");
  expect(css).toContain("transform-origin: 25% 75%;");
});

test("animation css emits keyframes and shorthand", () => {
  const { keyframes, animation } = animationCss({
    name: "fade-in", duration: 0.5, delay: 0.1, timing: "ease-in-out",
    iterations: "infinite", direction: "alternate", fill: "both", preset: "custom",
    keyframes: "0% { opacity: 0; }\n100% { opacity: 1; }",
  });
  expect(keyframes).toContain("@keyframes fade-in");
  expect(keyframes).toContain("opacity: 0");
  expect(animation).toBe("animation: fade-in 0.5s 0.1s ease-in-out infinite alternate both;");
  const preset = animationCss({ name: "my-spin", duration: 2, delay: 0, timing: "linear", iterations: 1, direction: "normal", fill: "none", preset: "spin", keyframes: "" });
  expect(preset.keyframes).toContain("@keyframes my-spin");
  expect(preset.keyframes).toContain("rotate(360deg)");
  expect(() => animationCss({ name: "bad name!", duration: 1, delay: 0, timing: "linear", iterations: 1, direction: "normal", fill: "none", preset: "fade", keyframes: "" })).toThrow();
  expect(() => animationCss({ name: "ok", duration: 500, delay: 0, timing: "linear", iterations: 1, direction: "normal", fill: "none", preset: "fade", keyframes: "" })).toThrow();
});
