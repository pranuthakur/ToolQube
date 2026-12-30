import { expect, test } from "@playwright/test";
import Papa from "papaparse";
import {
  analyzeSentenceLength,
  compareCharacterSets,
  convertIndentation,
  convertLineEndings,
  extractAcronyms,
  extractMarkdownLinks,
  jsonToTsv,
  organizeParagraphs,
  transformDelimiters,
  tsvToJson,
} from "../src/lib/text-mission-300";
import { gotoTool } from "./readiness";

test("line ending converter counts mixed input and changes only line breaks", () => {
  const output = convertLineEndings("a\r\nb\nc\rd", "LF");
  expect(output.text).toBe("a\nb\nc\nd");
  expect(output.meta).toContain("CRLF 1, LF 1, CR 1");
});

test("indentation converter respects tab stops and leading-only scope", () => {
  expect(convertIndentation("    x = a  b", "spaces-to-tabs", 4, true).text).toBe("\tx = a  b");
  expect(convertIndentation("a\tb", "tabs-to-spaces", 4, false).text).toBe("a   b");
});

test("delimiter transformation preserves quoted separators, quotes and embedded newlines", async () => {
  const input = 'name,note\r\nAda,"hello, ""world"""\r\nLin,"line 1\nline 2"';
  const transformed = await transformDelimiters(input, ",", "\t");
  const parsed = Papa.parse<string[]>(transformed.text, { delimiter: "\t", quoteChar: '"', escapeChar: '"' });
  expect(parsed.errors).toHaveLength(0);
  expect(parsed.data).toEqual([["name", "note"], ["Ada", 'hello, "world"'], ["Lin", "line 1\nline 2"]]);
});

test("character comparison uses Unicode code points and optional normalization", () => {
  const report = JSON.parse(compareCharacterSets("e\u0301🙂a", "é🙂b", "NFC").text);
  expect(report.shared.map((item: { character: string }) => item.character)).toEqual(["é", "🙂"]);
  expect(report.onlyInFirst[0].codePoint).toBe("U+0061");
  expect(report.onlyInSecond[0].character).toBe("b");
});

test("sentence analysis reports per-sentence counts and threshold flags", () => {
  const report = JSON.parse(analyzeSentenceLength("Hi, Bob! This sentence has six useful words.", "en", 3).text);
  expect(report.sentenceCount).toBe(2);
  expect(report.sentences[0].words).toBe(2);
  expect(report.sentences[1].exceedsThreshold).toBe(true);
  expect(report.longestWords).toBeGreaterThan(3);
});

test("paragraph organizer reorders without trimming paragraph content", () => {
  expect(organizeParagraphs("A  \n\nB\n\nC", "3,1,2", "blank").text).toBe("C\n\nA  \n\nB");
});

test("acronym extractor reports only explicit definitions and actual occurrences", () => {
  const rows = JSON.parse(extractAcronyms("Application Programming Interface (API) supports an API. NASA is mentioned.").text);
  expect(rows.find((row: { acronym: string }) => row.acronym === "API")).toMatchObject({ occurrences: 2, definitions: ["Application Programming Interface"] });
  expect(rows.find((row: { acronym: string }) => row.acronym === "NASA").definitions).toEqual([]);
});

test("Markdown link extraction handles references and masks code spans with spaces", () => {
  const source = "Inline `ignore [fake](https://fake.test)` [real](https://real.test).\n\n[ref]: <https://ref.test>\n[reference][ref]\n\n```md\n[hidden](https://hidden.test)\n```";
  const parsed = Papa.parse<string[]>(extractMarkdownLinks(source).text, { delimiter: ",", quoteChar: '"', escapeChar: '"' });
  const rows = parsed.data.slice(1);
  expect(rows).toEqual([["real", "https://real.test", "inline"], ["reference", "https://ref.test", "reference"]]);
});

test("JSON to TSV flattens nested fields and round-trips tabs, newlines and quotes", async () => {
  const output = await jsonToTsv(JSON.stringify([{ name: "Ada", profile: { city: "Paris" }, note: 'tab\tline\nquote "ok"' }]), "", true);
  const parsed = Papa.parse<Record<string, string>>(output.text, { delimiter: "\t", header: true, quoteChar: '"', escapeChar: '"' });
  expect(parsed.errors).toHaveLength(0);
  expect(parsed.data[0]).toMatchObject({ name: "Ada", "profile.city": "Paris", note: 'tab\tline\nquote "ok"' });
  await expect(jsonToTsv('{"__proto__":{"polluted":true}}', "", true)).rejects.toThrow(/prototype-sensitive|unsafe/i);
});

test("TSV to JSON parses quoted cells, infers safe scalars and rejects unsafe headers", async () => {
  const output = JSON.parse((await tsvToJson('name\tcount\tactive\nAda\t36\ttrue\nLin\t"has\ttab"\tfalse', true, true)).text);
  expect(output).toEqual([{ name: "Ada", count: 36, active: true }, { name: "Lin", count: "has\ttab", active: false }]);
  await expect(tsvToJson("__proto__\nvalue", true, false)).rejects.toThrow(/prototype-sensitive/i);
});

test("line-ending tool route hydrates and returns a real downloadable result", async ({ page }) => {
  await gotoTool(page, "text-line-ending-converter");
  await page.getByRole("button", { name: "Process text" }).click();
  await expect(page.getByTestId("result-download")).toBeVisible();
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.getByTestId("result-download").click(),
  ]);
  const stream = await download.createReadStream();
  expect(stream).not.toBeNull();
  let content = "";
  for await (const chunk of stream!) content += chunk.toString("utf8");
  expect(content).toContain("first\nsecond\nthird\nfourth");
});
