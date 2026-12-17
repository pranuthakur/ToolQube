import { expect, test } from "@playwright/test";
import { compareVersions, decodeBase64, decodeJwt, encodeBase64, formatJson, formatSource, generateHash } from "../src/lib/developer-formatting";
import { parseCron } from "../src/lib/cron";
import { calendarAge, percentage, scientific } from "../src/lib/calculators";
import { encodeWav } from "../src/lib/local-audio";
import { generatePasswords, passwordGroups, randomIndex } from "../src/lib/secure-random";
import { generatePalette } from "../src/lib/color-palettes";

test("JSON retains exact tokens and rejects malformed input", () => {
  const source = '{"n":123456789012345678901,"n":1e400,"x":[{},[]," a  b "]}';
  expect(formatJson(source, 0)).toBe(source);
  expect(formatJson(source, 4)).toContain('\n    "n": 123456789012345678901');
  expect(() => formatJson("{")).toThrow();
  expect(() => formatJson("")).toThrow();
  expect(() => formatJson("[".repeat(129) + "]".repeat(129))).toThrow("128");
});

const formatCases = [
  ["js", "const a={x:1};", "const a = { x: 1 };", "const ="],
  ["css", "@layer utilities{a{color:red;/* note */}}", "/* note */", "a { color:"],
  ["html", "<p><b>a</b> b</p>", " b", "<div"],
  ["sql", "select name from users where id = 2", "WHERE", "SELECT §"],
] as const;
for (const [kind, source, fragment, malformed] of formatCases) {
  test(kind + " formatter handles grammar and rejects malformed input", async () => {
    const output = await formatSource(kind, source, 4, "postgresql", "upper");
    expect(output).toContain(fragment);
    expect(await formatSource(kind, output, 4, "postgresql", "upper")).toBe(output);
    await expect(formatSource(kind, malformed, 2, "sql", "upper")).rejects.toThrow();
  });
}

test("Base64 handles UTF-8, both alphabets and malformed input", () => {
  const input = "\uFEFFカフェ😀";
  for (const urlSafe of [true, false]) expect(decodeBase64(encodeBase64(input, urlSafe), urlSafe)).toBe(input);
  expect(encodeBase64("foobar", false)).toBe("Zm9vYmFy");
  for (const input of ["", "a", "Zh==", "a===", "!!!!", "/w=="]) expect(() => decodeBase64(input, false)).toThrow();
});

test("JWT decodes claims with exact numerals and expiry boundary", () => {
  const token = encodeBase64('{"alg":"HS256"}', true) + "." + encodeBase64('{"exp":1,"iat":0,"n":90071992547409930}', true) + ".sig";
  expect(decodeJwt(token, 1000)).toContain("1970-01-01T00:00:01.000Z (expired)");
  expect(decodeJwt(token, 999)).toContain("90071992547409930");
  expect(decodeJwt(token, 999)).toContain("(not expired)");
  for (const input of ["", "a.b", "a.b.c.d", "e30.W10.sig"]) expect(() => decodeJwt(input)).toThrow();
});

test("Web Crypto matches standard digests", async () => {
  const data = new TextEncoder().encode("abc").buffer;
  const expected = {
    "SHA-1": "a9993e364706816aba3e25717850c26c9cd0d89d",
    "SHA-256": "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
    "SHA-384": "cb00753f45a35e8bb5a03d699ac65007272c32ab0eded1631a8b605a43ff5bed8086072ba1e7cc2358baeca134c825a7",
    "SHA-512": "ddaf35a193617abacc417349ae20413112e6fa4e89a97ea20a9eeee64b55d39a2192992a274fc1a836ba3c23a3feebbd454d4423643ce80e2a9ac94fa54ca49f",
  };
  for (const [algorithm, value] of Object.entries(expected)) expect(await generateHash(algorithm, data)).toBe(value);
  await expect(generateHash("MD5", data)).rejects.toThrow();
});

test("SemVer precedence handles numeric identifiers and ignores build metadata", () => {
  expect(compareVersions("1.0.0-rc.2", "1.0.0-rc.10")).toBe(-1);
  expect(compareVersions("1.0.0-1", "1.0.0-alpha")).toBe(-1);
  expect(compareVersions("1.0.0+first", "1.0.0+last")).toBe(0);
  expect(compareVersions("9007199254740993.0.0", "9007199254740992.0.0")).toBe(1);
  expect(() => compareVersions("1.0.0-01", "1.0.0")).toThrow();
});

test("cron supports five-field UTC steps, OR days and leap dates", () => {
  expect(parseCron("0 0 29 2 *", new Date("2024-03-01Z"), 1).occurrences).toEqual(["2028-02-29T00:00:00.000Z"]);
  const next = parseCron("0 9 13 * 1", new Date("2026-12-12T00:00Z"), 2);
  expect(next.eitherDay).toBe(true);
  expect(next.occurrences).toEqual(["2026-12-13T09:00:00.000Z", "2026-12-14T09:00:00.000Z"]);
  expect(parseCron("0 0 31 2 *", new Date("2026-01-01Z")).occurrences).toEqual([]);
  for (const cron of ["", "99 * * * *", "*/0 * * * *", "0 0 * * MON", "0 * * * * *"]) expect(() => parseCron(cron, new Date())).toThrow();
});

test("WAV interleaves stereo and applies trim, gain, clipping and fades", async () => {
  const samples = [Float32Array.from([0.25, 0.5, 0.5, 1, 1, 0.5, 0.5, 0.25]), new Float32Array(8).fill(-0.25)];
  const buffer = { sampleRate: 8, duration: 1, numberOfChannels: 2, getChannelData: (channel: number) => samples[channel] } as AudioBuffer;
  const settings = { start: 0.25, end: 0.75, gain: 2, fadeIn: 0, fadeOut: 0 };
  const result = encodeWav(buffer, settings);
  expect(result.clipped).toBe(2);
  const bytes = new DataView(await result.blob.arrayBuffer());
  expect(bytes.getUint32(0)).toBe(0x52494646);
  expect(bytes.getUint16(22, true)).toBe(2);
  expect(bytes.getUint32(24, true)).toBe(8);
  expect(bytes.getUint32(40, true)).toBe(16);
  expect(bytes.getInt16(44, true)).toBe(32767);
  expect(bytes.getInt16(46, true)).toBe(-16384);
  const fade = new DataView(await encodeWav(buffer, { ...settings, gain: 1, fadeIn: 0.25, fadeOut: 0.25 }).blob.arrayBuffer());
  expect([44, 48, 52, 56].map((offset) => fade.getInt16(offset, true))).toEqual([0, 16384, 16384, 0]);
  expect(() => encodeWav(buffer, { ...settings, end: 2 })).toThrow();
});

test("percentage formulas and zero divisors are defined", () => {
  expect(percentage("Percentage of a number", 25, 80).value).toBe(20);
  expect(percentage("Percentage increase", 100, 25).value).toBe(125);
  expect(percentage("Percentage decrease", 100, 25).value).toBe(75);
  expect(percentage("Percentage difference", 30, 50).value).toBe(50);
  expect(percentage("Reverse percentage", 25, 20).value).toBe(125);
  expect(() => percentage("Reverse percentage", 5, 0)).toThrow();
  expect(() => percentage("Percentage difference", 0, 0)).toThrow();
});

test("scientific grammar enforces precedence, modes and domain checks", () => {
  expect(scientific("-2^2 + 2^3^2", false)).toBe(508);
  expect(scientific("sqrt(9) + cbrt(-8) + log(100)", false)).toBe(3);
  expect(scientific("sin(30)", true)).toBeCloseTo(0.5);
  expect(scientific("sin(pi/2)", false)).toBe(1);
  expect(scientific("2^-2", false)).toBe(0.25);
  for (const input of ["", "1/0", "tan(90)", "sqrt(-1)", "constructor(1)", "2(3)", "1+"]) expect(() => scientific(input, true)).toThrow();
});

test("calendar ages clamp short months and define leap birthdays", () => {
  expect(calendarAge("2000-02-29", "2025-02-28")).toEqual({ years: 25, months: 0, days: 0, totalDays: 9131, birthday: "2025-02-28", daysUntilBirthday: 0 });
  expect(calendarAge("2024-01-31", "2024-03-01")).toMatchObject({ years: 0, months: 1, days: 1, totalDays: 30 });
  expect(() => calendarAge("2025-02-29", "2025-03-01")).toThrow();
  expect(() => calendarAge("2026-01-01", "2025-03-01")).toThrow();
});

test("secure selection discards biased bytes and passwords satisfy all groups", () => {
  const original = crypto.getRandomValues.bind(crypto);
  const values = [255, 5];
  const spy = (target: Uint8Array) => { target[0] = values.shift()!; return target; };
  const mock = Object.getOwnPropertyDescriptor(crypto, "getRandomValues");
  Object.defineProperty(crypto, "getRandomValues", { configurable: true, value: spy });
  try { expect(randomIndex(3)).toBe(2); expect(values).toHaveLength(0); }
  finally {
    if (mock) Object.defineProperty(crypto, "getRandomValues", mock);
    else Reflect.deleteProperty(crypto, "getRandomValues");
  }
  expect(crypto.getRandomValues).toBeDefined();
  expect(original).toBeDefined();
  const { passwords } = generatePasswords(8, 20, passwordGroups, true);
  for (const password of passwords) {
    expect(password).toHaveLength(8);
    for (const group of [/[A-Z]/, /[a-z]/, /\d/, /[^A-Za-z0-9]/]) expect(password).toMatch(group);
    expect(password).not.toMatch(/[0O1Il]/);
  }
  expect(() => generatePasswords(8, 1, [], false)).toThrow();
});

test("palette uses standard HSL relationships and validates HEX", () => {
  expect(generatePalette("#FF0000", "Triadic")).toEqual([
    { hex: "#FF0000", rgb: [255, 0, 0], hsl: [0, 100, 50] },
    { hex: "#00FF00", rgb: [0, 255, 0], hsl: [120, 100, 50] },
    { hex: "#0000FF", rgb: [0, 0, 255], hsl: [240, 100, 50] },
  ]);
  expect(generatePalette("#FF0000", "Complementary")[1].hex).toBe("#00FFFF");
  expect(generatePalette("#FF0000", "Analogous").map((color) => color.hsl[0])).toEqual([330, 0, 30]);
  const lightness = generatePalette("#FF0000", "Monochromatic").map((color) => color.hsl[2]);
  expect(lightness).toEqual([...lightness].sort((a, b) => a - b));
  expect(() => generatePalette("red", "Triadic")).toThrow();
});
