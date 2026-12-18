import { test, expect } from "@playwright/test";
import { createHmac } from "node:crypto";
import { mockRecords, parseUserAgent, signJwt, verifyJwt } from "../src/lib/developer-550";
import { inspectCompose, inspectDockerfile, inspectOpenApi } from "../src/lib/inspectors-550";
import { createTable, parameterizeQuery } from "../src/lib/sql-550";
import { noiseGate } from "../src/lib/audio-550";
import { encodeWavChannels } from "../src/lib/audio-450";

test("mock dataset expands nested types and reproduces a seed", () => {
  const schema = '{"text":"string","meta":{"date":"date"},"checks":["boolean"]}';
  const sample = mockRecords(schema, 3, "repeat");
  expect(mockRecords(schema, 3, "repeat")).toBe(sample);
  const records = JSON.parse(sample);
  expect(records).toHaveLength(3);
  expect(records[0].meta.date).toMatch(/^\d{4}-\d\d-\d\d$/);
  expect(records[0].checks).toHaveLength(3);
  expect(() => mockRecords(schema, 1001, "seed")).toThrow();
  expect(() => mockRecords('{"__proto__":"string"}', 1, "")).toThrow();
});

test("OpenAPI keeps references inert and surfaces operation definitions", async () => {
  const remote = "https://example.invalid/parameters";
  const result = await inspectOpenApi(JSON.stringify({
    openapi: "3.1.0", info: { title: "Example" },
    paths: { "/items": { parameters: [{ $ref: remote }], get: { responses: { "200": { description: "Okay" } } } } },
  }));
  expect(result.referenceCount).toBe(1);
  expect(result.operations[0]).toMatchObject({ method: "GET", pathParameters: [{ $ref: remote }], responses: { "200": { description: "Okay" } } });
  expect(result.issues).toContain("Missing info.version");
  await expect(inspectOpenApi("openapi: 2.0")).rejects.toThrow();
});

test("Dockerfile inspector tracks stages without returning secret values", () => {
  const result = inspectDockerfile("FROM node:22 AS builder\nARG API_TOKEN=secret-value\nFROM scratch\nEXPOSE 8443/tcp\nUSER 1001");
  expect(result.stages).toHaveLength(2);
  expect(result.stages[0].environment).toEqual(["API_TOKEN=[masked]"]);
  expect(result.stages[1].ports).toEqual(["8443/tcp"]);
  expect(JSON.stringify(result)).not.toContain("secret-value");
  expect(() => inspectDockerfile("RUN echo hi")).toThrow();
});

test("Compose checks named references and rejects duplicate mappings and aliases", async () => {
  const result = await inspectCompose("services:\n  api:\n    image: test\n    depends_on: [db]\n    volumes: [cache:/var/cache]\n    networks: [private]");
  expect(result.services).toEqual(["api"]);
  expect(result.issues).toHaveLength(3);
  await expect(inspectCompose("services:\n  api: {}\n  api: {}")).rejects.toThrow();
  await expect(inspectCompose("services: &s {api: *s}")).rejects.toThrow(/alias/);
});

test("CREATE TABLE escapes identifiers and literals and validates duplicate names", () => {
  const column = { name: 'note"line', type: "TEXT", primary: false, nullable: false, unique: true, defaultKind: "Text", value: "it's ready" };
  expect(createTable("PostgreSQL", 'my"tab', [column])).toBe('CREATE TABLE "my""tab" (\n  "note""line" TEXT NOT NULL UNIQUE DEFAULT \'it\'\'s ready\'\n);');
  expect(() => createTable("SQLite", "notes", [column, column])).toThrow(/unique/);
  expect(() => createTable("PostgreSQL", "notes", [{ ...column, type: "INTEGER", defaultKind: "Number", value: "2147483648" }])).toThrow(/range/);
  expect(() => createTable("PostgreSQL", "notes", [{ ...column, type: "DATE", value: "2026-02-30" }])).toThrow(/YYYY-MM-DD/);
});

test("SQL parameterizer extracts only supported comparison literals and preserves exact numeric text", () => {
  const result = parameterizeQuery("SELECT id, name FROM users WHERE name = 'O''Neil' AND id >= 9007199254740993;", "$1");
  expect(result).toEqual({ query: "SELECT id, name FROM users WHERE name = $1 AND id >= $2;", parameters: [
    { type: "text", value: "O'Neil" }, { type: "integer", value: "9007199254740993" },
  ] });
  for (const statement of ["DELETE FROM users WHERE id=1", "SELECT id FROM users WHERE id = 1 OR (id = 2)", "SELECT id FROM users WHERE id = 1 -- comment"]) {
    expect(() => parameterizeQuery(statement, "?")).toThrow();
  }
});

test("JWT generator matches independent HMAC and verifier separates time-claim failures", async () => {
  const secret = "sample-key-".repeat(3);
  const token = await signJwt("HS256", secret, "{}", '{"nbf":99,"subject":"sample"}', true, "60", 100);
  const parts = token.split(".");
  expect(parts[2]).toBe(createHmac("sha256", secret).update(parts.slice(0, 2).join(".")).digest("base64url"));
  expect((await verifyJwt(token, "HS256", secret, 160)).claimChecks.expiration).toBe("expired");
  expect((await verifyJwt(token, "HS256", secret, 98)).claimChecks.notBefore).toBe("too early");
  expect((await verifyJwt(token, "HS256", "x".repeat(32), 100)).validSignature).toBe(false);
  await expect(verifyJwt(token, "HS512", "x".repeat(64))).rejects.toThrow(/match/);
  await expect(signJwt("HS256", "small", "{}", "{}", false, "")).rejects.toThrow();
});

test("user agent uses specific families ahead of Chromium and handles unknown agents", () => {
  expect(parseUserAgent("Mozilla/5.0 (Windows NT 10.0) Chrome/135.0 Safari/537.36 Edg/135.0")).toMatchObject({
    browser: { family: "Edge", version: "135.0" }, system: { family: "Windows NT", version: "10.0" }, probableDevice: "desktop",
  });
  expect(parseUserAgent("custom")).toMatchObject({ browser: null, system: null, probableDevice: "unknown" });
  expect(() => parseUserAgent(" ")).toThrow();
});

test("noise gate applies floor, attack and hold to linked PCM channels and writes RIFF", async () => {
  const channels = [Float32Array.of(.02, .8, .02, .02, .02), Float32Array.of(.01, .05, .01, .01, .01)];
  const gated = await noiseGate(channels, 8000, { threshold: "-20", floor: "-40", attack: ".125", hold: ".125", release: "0" }, new AbortController().signal);
  expect(Array.from(gated[0])).toEqual([expect.closeTo(.0002, 6), expect.closeTo(.8, 6), expect.closeTo(.02, 6), expect.closeTo(.0002, 6), expect.closeTo(.0002, 6)]);
  expect(gated[1][1]).toBeCloseTo(.05);
  const wav = new DataView(await encodeWavChannels(gated, 8000).arrayBuffer());
  expect(wav.getUint32(0)).toBe(0x52494646);
  expect(wav.getUint32(8)).toBe(0x57415645);
  expect(wav.getUint16(22, true)).toBe(2);
  expect(wav.getUint32(24, true)).toBe(8000);
  expect(wav.getUint16(34, true)).toBe(16);
  expect(wav.getUint32(40, true)).toBe(20);
  expect(wav.getInt16(48, true) / 32767).toBeCloseTo(.8, 4);
});
