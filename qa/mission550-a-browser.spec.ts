import { test, expect } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { gotoTool } from "./readiness";
import { encodeWavChannels } from "../src/lib/audio-450";

const cases = [
  { slug: "json-mock-data-generator", action: "Generate mock data", fields: { "JSON field template": '{"sample":"boolean"}' }, output: '"sample"', file: "mock-data.json" },
  { slug: "openapi-specification-inspector", action: "Inspect OpenAPI", fields: { "OpenAPI JSON or YAML": "openapi: 3.0.3\ninfo: { title: Demo, version: '1' }\npaths: { /demo: {get: {responses: {'200': {description: OK}}, parameters: [{ $ref: 'https://example.invalid/remote.yaml' }]}} }" }, output: '"/demo"', file: "openapi-inspection.json" },
  { slug: "dockerfile-inspector", action: "Inspect Dockerfile", fields: { "Dockerfile source": "FROM node:22\nENV API_KEY=private\nEXPOSE 8080" }, output: "API_KEY=[masked]", file: "dockerfile-inspection.json" },
  { slug: "docker-compose-validator", action: "Check Compose file", fields: { "Compose YAML": "services: {web: {image: example, depends_on: [db]}}" }, output: "undeclared", file: "compose-check.json" },
  { slug: "sql-create-table-generator", action: "Generate SQL", fields: { "Table name": "orders", "Column name": "id" }, output: 'CREATE TABLE "orders"', file: "create-table.sql" },
  { slug: "sql-query-parameterizer", action: "Parameterize query", fields: { "SELECT statement": "SELECT id FROM users WHERE name = 'test'" }, output: "WHERE name = ?", file: "sql-parameters.json" },
  { slug: "user-agent-parser", action: "Parse user agent", fields: { "User-agent string": "Mozilla/5.0 (Windows NT 10.0) Chrome/135.0 Edg/135.0" }, output: '"Edge"', file: "user-agent.json" },
];

for (const entry of cases) {
  test(entry.slug + " generates a local report, copies, downloads, previews and resets", async ({ page, context, baseURL }) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    const origins = new Set<string>();
    page.on("request", (request) => {
      if (/^https?:/.test(request.url())) origins.add(new URL(request.url()).origin);
    });
    await gotoTool(page, entry.slug);
    for (const [label, value] of Object.entries(entry.fields)) if (value !== undefined) await page.getByRole("textbox", { name: label, exact: true }).fill(value);
    const action = page.getByRole("button", { name: entry.action, exact: true });
    await action.click();
    const output = page.locator('pre[aria-label="Output"]');
    await expect(output).toContainText(entry.output);
    await page.getByRole("button", { name: "Copy output", exact: true }).click();
    await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toContain(entry.output);
    const [download] = await Promise.all([page.waitForEvent("download"), page.getByTestId("result-download").click()]);
    expect(download.suggestedFilename()).toBe(entry.file);
    expect(await readFile((await download.path())!, "utf8")).toContain(entry.output);
    await page.getByRole("button", { name: "Preview Result", exact: true }).click();
    await expect(page.getByRole("dialog")).toBeVisible();
    await page.keyboard.press("Escape");
    await page.getByRole("button", { name: "Reset", exact: true }).click();
    await expect(output).toHaveCount(0);
    expect([...origins]).toEqual([new URL(baseURL!).origin]);
  });
}

test("JWT pages sign and verify a token locally and reject an algorithm mismatch", async ({ page }) => {
  await gotoTool(page, "jwt-generator");
  const secret = "local-key-material-".repeat(4);
  await page.getByLabel("HMAC algorithm").selectOption("HS256");
  await page.getByLabel("Local UTF-8 key").fill(secret);
  await page.getByRole("textbox", { name: "Payload JSON", exact: true }).fill('{"sub":"example"}');
  await page.getByRole("button", { name: "Sign JWT" }).click();
  const output = page.locator('pre[aria-label="Output"]');
  await expect(output).toHaveText(/^[\w-]+\.[\w-]+\.[\w-]+$/);
  const token = await output.innerText();
  await gotoTool(page, "jwt-signature-verifier");
  await page.getByRole("textbox", { name: "Signed JWT", exact: true }).fill(token);
  await page.getByLabel("Local UTF-8 key").fill(secret);
  await page.getByLabel("HMAC algorithm").selectOption("HS512");
  await page.getByRole("button", { name: "Verify JWT" }).click();
  await expect(page.locator('[data-tool-root="jwt-signature-verifier"]').getByRole("alert")).toContainText("does not match");
  await page.getByLabel("HMAC algorithm").selectOption("HS256");
  await page.getByRole("button", { name: "Verify JWT" }).click();
  await expect(output).toContainText('"validSignature": true');
  await page.getByRole("button", { name: "Reset", exact: true }).click();
  await expect(page.getByLabel("Local UTF-8 key")).toHaveValue("");
  await expect(output).toHaveCount(0);
});

test("noise gate exports a decoded WAV with quiet frames attenuated and loud frames retained", async ({ page }) => {
  await gotoTool(page, "audio-noise-gate");
  const audio = new Float32Array(8000).fill(.01);
  audio.fill(.6, 4000);
  const wav = encodeWavChannels([audio], 8000);
  await page.locator("input[type=file]").setInputFiles({ name: "gate.wav", mimeType: "audio/wav", buffer: Buffer.from(await wav.arrayBuffer()) });
  await expect(page.getByText("gate.wav", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Apply noise gate" }).click();
  await expect(page.getByAltText("Processed waveform")).toBeVisible();
  const [download] = await Promise.all([page.waitForEvent("download"), page.getByTestId("result-download").click()]);
  const bytes = await readFile((await download.path())!);
  expect(bytes.toString("ascii", 0, 4)).toBe("RIFF");
  expect(bytes.toString("ascii", 8, 12)).toBe("WAVE");
  expect(bytes.readUInt16LE(22)).toBe(1);
  expect(bytes.readUInt32LE(24)).toBe(8000);
  expect(bytes.readUInt32LE(40)).toBe(16000);
  expect(Math.abs(bytes.readInt16LE(44 + 2000 * 2))).toBeLessThan(2);
  expect(bytes.readInt16LE(44 + 6000 * 2) / 32767).toBeCloseTo(.6, 3);
});
