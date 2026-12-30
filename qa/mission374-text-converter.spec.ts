import { expect, test } from "@playwright/test";
import { DOMParser } from "@xmldom/xmldom";
import { wrapText, validateBracketPairs, findDuplicateParagraphs, validateMarkdownReferences, convertCmykToRgb, fractionToDecimal, convertRoman, csvToSqlInsert, xmlDocumentToYaml, xmlToYaml } from "../src/lib/mission374-text-converter";

const json = (text: string) => JSON.parse(text);

test("word wrapping preserves paragraph breaks and Unicode graphemes", () => {
  expect(wrapText("one two three\r\n\r\n👩‍👩‍👧‍👦x", 5).text).toBe("one\ntwo\nthree\r\n\r\n👩‍👩‍👧‍👦x");
  expect(wrapText("abcd", 2, "hard").text).toBe("ab\ncd");
  expect(() => wrapText("x", 0)).toThrow(/width/);
});

test("bracket validator ignores bracket-like string content and reports offsets", () => {
  const report = json(validateBracketPairs("call({value: \"[ignored]\"})").text);
  expect(report.balanced).toBe(true);
  expect(json(validateBracketPairs("([)]").text).issues).toHaveLength(2);
  expect(json(validateBracketPairs("(").text).issues[0]).toMatchObject({ kind: "unclosed opening pair", offset: 0, expected: ")" });
});

test("duplicate paragraph finder groups normalized text and can keep first copies", () => {
  const report = json(findDuplicateParagraphs("First  paragraph\nline\n\nsecond\n\n first paragraph line ", "normalized", true).text);
  expect(report.duplicates[0].count).toBe(2);
  expect(report.removedCount).toBe(1);
  expect(report.cleanedText).toContain("First  paragraph\nline");
  expect(report.cleanedText).not.toContain(" first paragraph line ");
  const selected = json(findDuplicateParagraphs("A\n\nB\n\nA\n\nB", "exact", true, ["A"]).text);
  expect(selected.removedCount).toBe(1);
  expect(selected.cleanedText).toBe("A\n\nB\n\nB");
});

test("Markdown reference validation finds missing, duplicate and unused definitions outside code", () => {
  const report = json(validateMarkdownReferences("[good][id] [bad][missing] [inline](https://example.test)\n\n[id]: https://a.test\n[id]: https://b.test\n[unused]: https://c.test\n```md\n[x][code-only]\n```").text);
  expect(report.missingReferences).toHaveLength(1);
  expect(report.missingReferences[0].label).toBe("missing");
  expect(report.duplicateDefinitions).toHaveLength(1);
  expect(report.unusedDefinitions).toHaveLength(1);
});

test("CMYK conversion supports batches and validates channel percentages", () => {
  const colors = json(convertCmykToRgb("0,100,100,0\n0,0,0,100").text).colors;
  expect(colors.map((color: any) => color.hex)).toEqual(["#FF0000", "#000000"]);
  expect(colors[0].css).toBe("rgb(255 0 0)");
  expect(() => convertCmykToRgb("0,0,101,0")).toThrow(/0 to 100/);
});

test("fraction conversion handles negatives, mixed values, rounding and zero denominators", () => {
  expect(json(fractionToDecimal("1/3", 4).text)).toMatchObject({ decimal: "0.3333", repeatingDecimal: "0.(3)", exactTermination: false });
  expect(json(fractionToDecimal("-1/3", 4).text).repeatingDecimal).toBe("-0.(3)");
  expect(json(fractionToDecimal("-3/4", 2).text).decimal).toBe("-0.75");
  expect(json(fractionToDecimal("-1 1/2", 3).text).decimal).toBe("-1.500");
  expect(json(fractionToDecimal("1/8", 2).text).decimal).toBe("0.13");
  expect(() => fractionToDecimal("4/0")).toThrow(/denominator/);
});

test("Roman numeral conversion rejects noncanonical forms and range overflow", () => {
  expect(convertRoman("1994", "integerToRoman").text).toBe("MCMXCIV");
  expect(convertRoman("mcmxciv", "romanToInteger").text).toBe("1994");
  expect(() => convertRoman("IIII", "romanToInteger")).toThrow(/canonical/);
  expect(() => convertRoman("4000", "integerToRoman")).toThrow(/3,999/);
});

test("CSV-to-SQL validates identifiers, escapes literals and emits explicit NULL", async () => {
  const sql = (await csvToSqlInsert("id,name,note\n1,O'Neil,\n2,Null,\"said \"\"yes\"\"\"", "public.people", true)).text;
  expect(sql).toContain('INSERT INTO "public"."people" ("id", "name", "note")');
  expect(sql).toContain("'O''Neil', NULL");
  expect(sql).toContain("'said \"yes\"'");
  await expect(csvToSqlInsert("x); DROP TABLE users;--\n1", "users")).rejects.toThrow(/identifier/);
  await expect(csvToSqlInsert("a,a\n1,2", "t")).rejects.toThrow(/unique/);
});

test("XML-to-YAML preserves attributes, repeated elements and rejects mixed content/DTD", () => {
  const document = new DOMParser().parseFromString('<root id="7"><item>A</item><item>B</item><empty/><text>value</text></root>', "application/xml") as unknown as Document;
  const yaml = xmlDocumentToYaml(document).text;
  expect(yaml).toContain('"@id": "7"');
  expect(yaml).toContain('"item":\n    - "A"\n    - "B"');
  expect(yaml).toContain('"empty": ""');
  const mixed = new DOMParser().parseFromString("<root>before<child/>after</root>", "application/xml") as unknown as Document;
  expect(() => xmlDocumentToYaml(mixed)).toThrow(/Mixed XML content/);
  expect(() => xmlToYaml('<!DOCTYPE root [<!ENTITY x "bad">]><root>&x;</root>')).toThrow(/DTD and entity/);
});
