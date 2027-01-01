import { expect } from "@playwright/test";
import { createHmac, createHash } from "node:crypto";
import { test, fill, btn, copy, download, evidence } from "./phase6b5";

const unicode = "ProbeLocal नमस्ते मराठी 😀\n café ";
const key = "local-key-material-".repeat(4);
const token = (n: string) => {
  const body = [{ alg: "HS256", typ: "JWT" }, { sub: n }]
    .map((v) => Buffer.from(JSON.stringify(v)).toString("base64url"))
    .join(".");
  return body + "." + createHmac("sha256", key).update(body).digest("base64url");
};
const json = (n: string) => JSON.stringify({ n, rows: [null, true, false, 1.25, 'a"b', {}, [], unicode] });
type Fields = (string | null)[];
type Check = string | RegExp;
type Row = [string, string, Fields | null, (n: string) => [Fields, Check], string?];
const rows: Row[] = [
  ["css-beautifier", "Format", [""], (n) => [["a{color:red;/*" + n + "*/}", "4"], "    color: red;"]],
  [
    "html-beautifier",
    "Format",
    [""],
    (n) => [
      ["<div><script>globalThis.probeExecuted=1</script><b>" + n + "&amp;é</b></div>", "4"],
      n + "&amp;é",
    ],
  ],
  [
    "sql-formatter",
    "Format",
    [""],
    (n) => [["select '" + n + "' from demo where id=1", "4", "sql", "upper"], "FROM"],
  ],
  [
    "base64-encoder-decoder",
    "Encode",
    ["===", "Decode"],
    (n) => [[unicode + n, "Encode"], Buffer.from(unicode + n).toString("base64")],
  ],
  [
    "json-formatter",
    "Format",
    ["{"],
    (n) => [[json(n), "Format", "4"], JSON.stringify(JSON.parse(json(n)), null, 4)],
  ],
  [
    "javascript-beautifier",
    "Format",
    [""],
    (n) => [["globalThis.probeExecuted=1;const s='" + n + "';", "4"], "globalThis.probeExecuted = 1;"],
  ],
  ["jwt-decoder", "Decode", ["bad"], (n) => [[token(n)], n]],
  [
    "uuid-generator",
    "Generate",
    ["lower", "0"],
    (n) => [["upper", n === "alpha" ? "2" : "3"], /^[A-F0-9]{8}-[A-F0-9]{4}-4[A-F0-9]{3}-[89AB]/],
  ],
  ["hash-generator", "Generate", null, (n) => [[n], createHash("sha256").update(n).digest("hex")]],
  [
    "semantic-version-comparator",
    "Compare",
    ["bad", "1.0.0"],
    (n) => [
      [n === "alpha" ? "1.0.0" : "3.0.0", "2.0.0"],
      n === "alpha" ? "First version precedes second" : "First version follows second",
    ],
  ],
  [
    "url-encoder-decoder",
    "Encode",
    ["%GG", "URL component", "Decode"],
    (n) => [[unicode + n, null, "Encode"], encodeURIComponent(unicode + n)],
  ],
  [
    "cron-expression-parser",
    "Parse schedule",
    ["bad"],
    (n) => [
      [(n === "alpha" ? "30" : "45") + " 9 * * *", "2024-02-28T11:00"],
      "2024-02-29T09:" + (n === "alpha" ? "30" : "45"),
    ],
  ],
  [
    "json-schema-validator",
    "Validate",
    ["{", "{}"],
    (n) => [['{"type":"string"}', JSON.stringify(n)], /valid|matches|passed/i],
  ],
  ["jsonpath-explorer", "Evaluate", ["{", "$"], (n) => [[json(n), "$.n"], n]],
  [
    "hmac-generator",
    "Sign",
    [null, null, "", "test"],
    (n) => [[null, null, key, n], createHmac("sha256", key).update(n).digest("hex")],
  ],
  [
    "cron-expression-builder",
    "Preview schedule",
    null,
    (n) => [[null, n === "alpha" ? "12" : "15"], n === "alpha" ? "12 9 * * *" : "15 9 * * *"],
  ],
  ["json-pointer-explorer", "Resolve", ["{", "/missing"], (n) => [[json(n), "/n"], n]],
  ["javascript-minifier", "Minify JS", [""], (n) => [["globalThis.probeExecuted='" + n + "';"], n]],
  ["css-minifier", "Minify CSS", [""], (n) => [["." + n + " { color: red; }"], "." + n + "{color:red"]],
  ["html-minifier", "Minify HTML", [""], (n) => [["<p>" + n + "</p>   <b>é</b>"], "<p>" + n + "</p>"]],
  [
    "xml-formatter-validator",
    "Format XML",
    ["<a>"],
    (n) => [["<a><b>" + n + "</b></a>", "4"], "<b>" + n + "</b>"],
  ],
  ["yaml-formatter-validator", "Format YAML", ["a: ["], (n) => [["name: " + n], "name: " + n]],
  ["json-diff-comparator", "Compare JSON", ["{", "{}"], (n) => [["{}", JSON.stringify({ [n]: 1 })], n]],
  [
    "json-to-typescript-interface",
    "Generate TypeScript",
    ["{"],
    (n) => [[JSON.stringify({ [n]: 42 })], n + ": number"],
  ],
  ["json-to-json-schema", "Generate schema", ["{"], (n) => [[JSON.stringify({ [n]: 42 })], '"' + n + '"']],
  [
    "http-request-builder",
    "Build request",
    [null, "bad"],
    (n) => [[null, "https://example.org/" + n], "https://example.org/" + n],
    'pre[aria-label="cURL command"]',
  ],
  [
    "curl-command-parser",
    "Parse command",
    ["bad"],
    (n) => [["curl https://example.org/" + n], "https://example.org/" + n],
    'pre[aria-label="Parsed request"]',
  ],
  ["gitignore-generator", "Generate .gitignore", null, (n) => [["*." + n], "*." + n]],
  [
    "git-commit-message-builder",
    "Build message",
    [null, "", ""],
    (n) => [[null, "core", n], "feat(core): " + n],
  ],
  [
    "json-mock-data-generator",
    "Generate mock data",
    ["{"],
    (n) => [[JSON.stringify({ [n]: "boolean" }), "2", "seed"], '"' + n + '"'],
  ],
  [
    "openapi-specification-inspector",
    "Inspect OpenAPI",
    ["{"],
    (n) => [
      [
        'openapi: 3.0.3\ninfo: {title: Demo, version: "1"}\npaths: {/' +
          n +
          ': {get: {responses: {"200": {description: OK}}}}}',
      ],
      "/" + n,
    ],
  ],
  [
    "dockerfile-inspector",
    "Inspect Dockerfile",
    [""],
    (n) => [
      ["FROM node:22\nENV API_KEY=private\nEXPOSE " + (n === "alpha" ? 8080 : 9000)],
      n === "alpha" ? "8080" : "9000",
    ],
  ],
  [
    "docker-compose-validator",
    "Check Compose file",
    ["{"],
    (n) => [["services: {" + n + ": {image: example}}"], n],
  ],
  ["sql-create-table-generator", "Generate SQL", [""], (n) => [[n, null, "id"], 'CREATE TABLE "' + n + '"']],
  [
    "sql-query-parameterizer",
    "Parameterize query",
    ["bad"],
    (n) => [["SELECT id FROM " + n + " WHERE name = 'test'"], "WHERE name = ?"],
  ],
  [
    "jwt-generator",
    "Sign JWT",
    ["HS256", ""],
    (n) => [["HS256", key, "{}", JSON.stringify({ sub: n })], /^[\w-]+\.[\w-]+\.[\w-]+$/],
  ],
  [
    "jwt-signature-verifier",
    "Verify JWT",
    ["HS256", key, "bad"],
    (n) => [["HS256", key, token(n)], '"validSignature": true'],
  ],
  [
    "user-agent-parser",
    "Parse user agent",
    [""],
    (n) => [
      [
        n === "alpha"
          ? "Mozilla/5.0 (Windows NT 10.0) Chrome/135.0 Edg/135.0"
          : "Mozilla/5.0 (X11; Linux x86_64) Firefox/134.0",
      ],
      n === "alpha" ? '"Edge"' : '"Firefox"',
    ],
  ],
];

for (const [slug, action, bad, reference, selector] of rows)
  test(slug + " local reference", async ({ open, page }) => {
    await page.clock.setFixedTime(new Date("2024-02-28T11:00:00Z"));
    const r = await open(slug),
      output = r.locator(selector ?? 'pre[aria-label="Output"]');
    if (bad) {
      await fill(r, bad);
      const run = btn(r, slug.includes("encoder") ? "Decode" : action);
      await run.click();
      if (slug === "uuid-generator") await expect(r.locator("input:invalid")).toHaveCount(1);
      else if (slug === "git-commit-message-builder")
        await expect(r).toContainText(/Description required|A short description is required/);
      else await expect(r.getByRole("alert").first()).toContainText(/\S/);
      if (slug !== "git-commit-message-builder") await expect(output).toHaveCount(0);
    }
    let previous = "";
    for (const n of ["alpha", "alpha", "beta"]) {
      const [inputs, expected] = reference(n);
      await fill(r, inputs);
      await btn(r, action).click();
      await expect(output).toContainText(expected);
      const actual = (await output.textContent())!;
      if (slug === "json-formatter") expect(JSON.parse(actual)).toEqual(JSON.parse(json(n)));
      if (slug === "json-mock-data-generator") {
        const data = JSON.parse(actual);
        expect(data).toHaveLength(2);
        expect(typeof data[0][n]).toBe("boolean");
      }
      if (slug === "jwt-generator")
        expect(JSON.parse(Buffer.from(actual.split(".")[1], "base64url").toString()).sub).toBe(n);
      if (slug === "dockerfile-inspector") {
        expect(actual).toContain("API_KEY=[masked]");
        expect(actual).not.toContain("private");
      }
      if (slug === "sql-query-parameterizer") expect(actual).toContain(n);
      if (slug === "uuid-generator") expect(actual.split("\n")).toHaveLength(n === "alpha" ? 2 : 3);
      if (previous && n === "alpha" && !/uuid|cron-expression-builder|jwt-generator/.test(slug))
        expect(actual).toBe(previous);
      if (previous && n === "beta" && !/json-schema-validator|jwt-signature-verifier/.test(slug))
        expect(actual).not.toBe(previous);
      if (n === "beta" || !previous) {
        const c = r.getByRole("button", { name: /^Copy (output|cURL)$/ });
        if (await c.count())
          await copy(page, c, slug === "sql-query-parameterizer" ? JSON.parse(actual).query : actual);
        const d = r.getByTestId("result-download");
        if (await d.count()) {
          const saved = await download(page, d);
          if (slug === "json-diff-comparator" || slug === "json-schema-validator") {
            expect(JSON.parse(saved)).toBeTruthy();
            if (slug === "json-diff-comparator") expect(saved).toContain(n);
          } else if (slug === "curl-command-parser")
            expect(JSON.parse(saved)).toMatchObject(JSON.parse(actual));
          else expect(saved).toBe(actual);
        }
        await evidence({
          inputs,
          expected: String(expected),
          actual,
          copy: await c.count(),
          download: await d.count(),
        });
      }
      previous = actual;
    }
    expect(await page.evaluate(() => Reflect.get(window, "probeExecuted"))).toBeUndefined();
    if (slug.includes("encoder")) {
      await fill(r, slug.startsWith("url") ? [previous, null, "Decode"] : [previous, "Decode"]);
      await btn(r, "Decode").click();
      await expect(output).toHaveText(unicode + "beta");
    }
    await btn(r, "Reset").click();
    await expect(output).toHaveCount(0);
    await expect(r.getByRole("alert")).toHaveCount(0);
  });
