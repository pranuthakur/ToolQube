import { loadPapa } from "./lazy-deps";

export type Mission374Result = { text: string; meta: string; filename: string };
const MAX_TEXT = 1_000_000;
const GRAPHEME_SEGMENTER = typeof (Intl as any).Segmenter === "function" ? new (Intl as any).Segmenter(undefined, { granularity: "grapheme" }) : null;
function bounded(input: string, maximum = MAX_TEXT) {
  if (typeof input !== "string" || input.length > maximum) throw new Error(`Input is limited to ${maximum.toLocaleString()} characters.`);
}
const result = (text: string, meta: string, filename = "output.txt"): Mission374Result => {
  if (text.length > 5_000_000) throw new Error("Output exceeds the 5 MB text limit.");
  return { text, meta, filename };
};

function graphemes(input: string): string[] {
  if (!GRAPHEME_SEGMENTER) return Array.from(input);
  return [...GRAPHEME_SEGMENTER.segment(input)].map((part: any) => part.segment);
}

export function wrapText(input: string, width = 80, mode: "words" | "hard" = "words"): Mission374Result {
  bounded(input);
  if (!Number.isInteger(width) || width < 1 || width > 10_000) throw new Error("Line width must be an integer from 1 to 10,000.");
  const wrapLine = (line: string) => {
    if (!line) return "";
    if (mode === "hard") {
      const parts = graphemes(line), lines: string[] = [];
      for (let i = 0; i < parts.length; i += width) lines.push(parts.slice(i, i + width).join(""));
      return lines.join("\n");
    }
    const words = line.trim().split(/\s+/u).filter(Boolean);
    const lines: string[] = [];
    let current = "", currentLength = 0;
    for (const word of words) {
      const wordParts = graphemes(word), wordLength = wordParts.length;
      if (wordLength > width) {
        if (current) lines.push(current);
        current = ""; currentLength = 0;
        for (let i = 0; i < wordLength; i += width) {
          const part = wordParts.slice(i, i + width).join("");
          if (i + width < wordLength) lines.push(part); else { current = part; currentLength = wordLength - i; }
        }
      } else if (!current) { current = word; currentLength = wordLength; }
      else if (currentLength + 1 + wordLength <= width) { current += ` ${word}`; currentLength += 1 + wordLength; }
      else { lines.push(current); current = word; currentLength = wordLength; }
    }
    if (current) lines.push(current);
    return lines.join("\n");
  };
  const parts = input.split(/(\r\n|\r|\n)/);
  const output = parts.map((part, index) => index % 2 ? part : wrapLine(part)).join("");
  return result(output, `Wrapped at ${width} ${mode === "hard" ? "graphemes" : "graphemes per line"}; existing paragraph line breaks were preserved.`, "wrapped-text.txt");
}

export function validateBracketPairs(input: string, ignoreQuotes = true): Mission374Result {
  bounded(input, 500_000);
  const open: Record<string, string> = { "(": ")", "[": "]", "{": "}" };
  const closing = new Set(Object.values(open));
  const stack: { character: string; offset: number }[] = [];
  const issues: { kind: string; character: string; offset: number; expected?: string }[] = [];
  let quote = "", quoteStart = -1, escaped = false;
  for (let offset = 0; offset < input.length;) {
    const cp = String.fromCodePoint(input.codePointAt(offset)!);
    if (quote) {
      if (escaped) escaped = false;
      else if (cp === "\\") escaped = true;
      else if (cp === quote) quote = "";
      offset += cp.length; continue;
    }
    if (ignoreQuotes && ["'", "\"", "`"].includes(cp)) { quote = cp; quoteStart = offset; offset += cp.length; continue; }
    if (Object.hasOwn(open, cp)) stack.push({ character: cp, offset });
    else if (closing.has(cp)) {
      const top = stack.at(-1);
      if (top && open[top.character] === cp) stack.pop();
      else issues.push({ kind: "unexpected closing pair", character: cp, offset, expected: top ? open[top.character] : undefined });
    }
    offset += cp.length;
  }
  for (const item of stack) issues.push({ kind: "unclosed opening pair", character: item.character, offset: item.offset, expected: open[item.character] });
  if (quote) issues.push({ kind: "unclosed quote (heuristic)", character: quote, offset: quoteStart });
  return result(JSON.stringify({ balanced: issues.length === 0, issues, pairTypes: Object.keys(open), quotesIgnoredAsContent: ignoreQuotes, note: "A delimiter heuristic only; programming-language comments, templates and grammar are not parsed." }, null, 2), `${issues.length} unmatched delimiter or quote issue(s).`, "bracket-pair-report.json");
}

export function findDuplicateParagraphs(input: string, mode: "exact" | "normalized" = "exact", removeDuplicates = false, selectedGroups?: string[]): Mission374Result {
  bounded(input);
  const splitParts = input.split(/((?:\r\n|\r|\n)[\t ]*(?:\r\n|\r|\n)+)/u);
  const rawParagraphs = splitParts.filter((_, index) => index % 2 === 0);
  let sourceOffset = 0;
  const rows = rawParagraphs.map((text, index) => {
    const start = sourceOffset;
    sourceOffset += text.length + (splitParts[index * 2 + 1]?.length ?? 0);
    const normalized = text.trim().normalize("NFC").replace(/\s+/gu, " ").toLocaleLowerCase();
    return { index: index + 1, text, key: mode === "normalized" ? normalized : text, start };
  }).filter((row) => row.text.trim());
  const groups = new Map<string, typeof rows>();
  for (const row of rows) {
    const group = groups.get(row.key);
    if (group) group.push(row);
    else groups.set(row.key, [row]);
  }
  const duplicates = [...groups.values()].filter((group) => group.length > 1).map((group) => ({ text: group[0].text, count: group.length, paragraphs: group.map(({ index, start }) => ({ index, start })) }));
  const repeatedKeys = new Set(duplicates.map((group) => mode === "normalized" ? group.text.trim().normalize("NFC").replace(/\s+/gu, " ").toLocaleLowerCase() : group.text));
  const selectedKeys = selectedGroups === undefined ? repeatedKeys : new Set(selectedGroups.map((text) => mode === "normalized" ? text.trim().normalize("NFC").replace(/\s+/gu, " ").toLocaleLowerCase() : text));
  let cleaned = input;
  let removedCount = 0;
  if (removeDuplicates) {
    const seen = new Set<string>(), cleanedParts: string[] = [];
    for (let index = 0; index < rawParagraphs.length; index++) {
      const text = rawParagraphs[index];
      let keep = true;
      const key = mode === "normalized" ? text.trim().normalize("NFC").replace(/\s+/gu, " ").toLocaleLowerCase() : text;
      if (text.trim()) {
        if (repeatedKeys.has(key) && selectedKeys.has(key) && seen.has(key)) { removedCount++; keep = false; }
        else seen.add(key);
      }
      if (keep) {
        cleanedParts.push(text);
        if (index * 2 + 1 < splitParts.length) cleanedParts.push(splitParts[index * 2 + 1]);
      }
    }
    cleaned = cleanedParts.join("");
  }
  return result(JSON.stringify({ mode, duplicates, removedCount, cleanedText: removeDuplicates ? cleaned : undefined }, null, 2), `${duplicates.length} repeated paragraph group(s)${removeDuplicates ? `; ${removedCount} selected duplicate(s) removed while keeping the first.` : " found."}`, "duplicate-paragraphs.json");
}

function normalizeReference(value: string) { return value.trim().replace(/\s+/gu, " ").toLocaleLowerCase(); }
function withoutCode(input: string): string {
  const lines = input.split(/\r\n|\r|\n/);
  let fence = "";
  return lines.map((line) => {
    const marker = line.match(/^\s{0,3}(`{3,}|~{3,})/);
    if (marker) { if (!fence) fence = marker[1][0]; else if (marker[1][0] === fence) fence = ""; return ""; }
    if (fence) return "";
    return line.replace(/(`+)[^`]*?\1/g, (match) => " ".repeat(match.length));
  }).join("\n");
}

export function validateMarkdownReferences(input: string): Mission374Result {
  bounded(input);
  const source = withoutCode(input);
  const definitions = new Map<string, { label: string; target: string; line: number }[]>();
  const definition = /^ {0,3}\[([^\]]+)\]:\s*(\S+)(?:\s+(?:"[^"]*"|'[^']*'|\([^)]*\)))?\s*$/u;
  const lines = source.split("\n");
  lines.forEach((line, index) => { const match = line.match(definition); if (match) { const key = normalizeReference(match[1]); definitions.set(key, [...(definitions.get(key) ?? []), { label: match[1], target: match[2], line: index + 1 }]); } });
  const used = new Set<string>(), missing: { label: string; line: number; offset: number }[] = [];
  let offset = 0;
  lines.forEach((line, lineIndex) => {
    if (!definition.test(line)) {
      const pattern = /(?<!!)\[([^\]]+)\](?:\[([^\]]*)\])?(?!\()/gu;
      for (const match of line.matchAll(pattern)) {
        if (match.index !== undefined && line[match.index - 1] === "\\") continue;
        const label = match[1], reference = normalizeReference(match[2] || label);
        if (!reference) continue;
        used.add(reference);
        if (!definitions.has(reference)) missing.push({ label: match[2] || label, line: lineIndex + 1, offset: offset + (match.index ?? 0) });
      }
    }
    offset += line.length + 1;
  });
  const duplicateDefinitions = [...definitions].filter(([, items]) => items.length > 1).map(([id, items]) => ({ id, lines: items.map((item) => item.line) }));
  const unusedDefinitions = [...definitions].filter(([id]) => !used.has(id)).map(([id, items]) => ({ id, line: items[0].line, target: items[0].target }));
  return result(JSON.stringify({ missingReferences: missing, duplicateDefinitions, unusedDefinitions, definitionCount: definitions.size, note: "Checks reference labels and definitions only. It does not open or verify link destinations; inline-link parsing is intentionally excluded." }, null, 2), `${missing.length} missing reference(s), ${duplicateDefinitions.length} duplicate definition(s), ${unusedDefinitions.length} unused definition(s).`, "markdown-reference-report.json");
}

export function convertCmykToRgb(input: string): Mission374Result {
  bounded(input, 200_000);
  let rows: unknown[];
  try { rows = input.trimStart().startsWith("[") ? JSON.parse(input) : input.split(/\r?\n/).filter((line) => line.trim()).map((line) => line.split(/[\s,;]+/)); }
  catch { throw new Error("Enter CMYK percentages as one JSON array or one C,M,Y,K row per line."); }
  if (!Array.isArray(rows) || !rows.length || rows.length > 10_000) throw new Error("Provide between 1 and 10,000 CMYK colors.");
  const colors = rows.map((row, index) => {
    if (!Array.isArray(row) || row.length !== 4) throw new Error(`Color ${index + 1} must contain four CMYK percentage values.`);
    const values = row.map(Number);
    if (values.some((value) => !Number.isFinite(value) || value < 0 || value > 100)) throw new Error(`Color ${index + 1} values must be from 0 to 100 percent.`);
    const [c, m, y, k] = values.map((value) => value / 100);
    const rgb = [Math.round(255 * (1 - c) * (1 - k)), Math.round(255 * (1 - m) * (1 - k)), Math.round(255 * (1 - y) * (1 - k))];
    const hex = `#${rgb.map((value) => value.toString(16).padStart(2, "0")).join("").toUpperCase()}`;
    return { cmykPercent: values, rgb, hex, css: `rgb(${rgb.join(" ")})` };
  });
  return result(JSON.stringify({ colors, method: "R=255(1-C)(1-K), G=255(1-M)(1-K), B=255(1-Y)(1-K)", note: "Mathematical conversion only; not an ICC-profile-managed print conversion." }, null, 2), `${colors.length} CMYK color(s) converted; no ICC profile is applied.`, "cmyk-to-rgb.json");
}

function gcd(a: bigint, b: bigint): bigint { while (b) [a, b] = [b, a % b]; return a < BigInt(0) ? -a : a; }
export function fractionToDecimal(input: string, precision = 12): Mission374Result {
  bounded(input, 100_000);
  if (!Number.isInteger(precision) || precision < 0 || precision > 100) throw new Error("Decimal precision must be an integer from 0 to 100.");
  const match = input.trim().match(/^([+-]?\d+)(?:\s+(\d+)\s*\/\s*(\d+)|\s*\/\s*(\d+))$/u);
  if (!match) throw new Error("Enter a fraction like -3/4 or a mixed fraction like 2 1/3.");
  if (match[0].length > 100) throw new Error("Fraction values are limited to 100 characters.");
  const whole = BigInt(match[1]), numerator = match[2] ? BigInt(match[2]) : BigInt(match[1]), denominator = BigInt(match[3] ?? match[4]);
  if (denominator === BigInt(0)) throw new Error("The denominator cannot be zero.");
  if (match[2] && numerator >= denominator) throw new Error("The fractional part of a mixed fraction must be less than one.");
  const sign = whole < BigInt(0) ? BigInt(-1) : BigInt(1), absoluteWhole = whole < BigInt(0) ? -whole : whole;
  let top = match[2] ? sign * (absoluteWhole * denominator + numerator) : numerator;
  let bottom = denominator;
  const divisor = gcd(top, bottom); top /= divisor; bottom /= divisor;
  const negative = top < BigInt(0), magnitude = negative ? -top : top;
  const integer = magnitude / bottom, remainder = magnitude % bottom;
  const digits: string[] = [], seen = new Map<string, number>(); let rem = remainder, repeatAt: number | null = null;
  while (rem && digits.length < Math.max(precision, 1000)) {
    const key = rem.toString(); if (seen.has(key)) { repeatAt = seen.get(key)!; break; }
    seen.set(key, digits.length); rem *= BigInt(10); digits.push(String(rem / bottom)); rem %= bottom;
  }
  const factorized = (() => { let d = bottom; while (d % BigInt(2) === BigInt(0)) d /= BigInt(2); while (d % BigInt(5) === BigInt(0)) d /= BigInt(5); return d === BigInt(1); })();
  const truncated = digits.slice(0, precision).join("").padEnd(precision, "0");
  const roundedValue = precision ? (() => { const scale = BigInt(10) ** BigInt(precision), scaled = magnitude * scale / bottom, next = (magnitude * scale * BigInt(2) / bottom) % BigInt(2); return (scaled + next).toString().padStart(precision + 1, "0"); })() : String((magnitude * BigInt(2) / bottom));
  let decimal = precision ? `${roundedValue.slice(0, -precision) || "0"}.${roundedValue.slice(-precision)}` : roundedValue;
  if (negative) decimal = `-${decimal}`;
  let repeating: string | null = null;
  if (repeatAt !== null && repeatAt < 1000) repeating = `${negative ? "-" : ""}${integer.toString()}.${digits.slice(0, repeatAt).join("")}(${digits.slice(repeatAt).join("")})`;
  else if (!factorized && rem) repeating = `not found within ${digits.length} digits`;
  return result(JSON.stringify({ numerator: top.toString(), denominator: bottom.toString(), decimal, requestedPrecision: precision, repeatingDecimal: repeating, exactTermination: factorized, note: "Displayed decimal is rounded half-up to the selected precision; repeating detection is bounded to 1,000 digits." }, null, 2), `Fraction converted to ${precision} decimal place(s).`, "fraction-to-decimal.json");
}

const ROMAN = [[1000, "M"], [900, "CM"], [500, "D"], [400, "CD"], [100, "C"], [90, "XC"], [50, "L"], [40, "XL"], [10, "X"], [9, "IX"], [5, "V"], [4, "IV"], [1, "I"]] as const;
export function convertRoman(input: string, direction: "integerToRoman" | "romanToInteger"): Mission374Result {
  bounded(input, 100_000);
  if (direction === "integerToRoman") {
    const number = Number(input.trim());
    if (!Number.isInteger(number) || number < 1 || number > 3999) throw new Error("Enter an integer from 1 to 3,999; zero and negative values have no standard Roman numeral.");
    let left = number, roman = "";
    for (const [value, numeral] of ROMAN) while (left >= value) { roman += numeral; left -= value; }
    return result(roman, `Integer ${number} converted using canonical Roman numerals (1–3,999).`, "roman-numeral.txt");
  }
  const roman = input.trim().toUpperCase();
  if (!/^[IVXLCDM]+$/u.test(roman)) throw new Error("Enter Roman numeral letters I, V, X, L, C, D or M only.");
  let value = 0;
  const values: Record<string, number> = { I: 1, V: 5, X: 10, L: 50, C: 100, D: 500, M: 1000 };
  for (let i = 0; i < roman.length; i++) { const current = values[roman[i]] ?? 0; value += current < (values[roman[i + 1]] ?? 0) ? -current : current; }
  if (value < 1 || value > 3999) throw new Error("Supported Roman numerals represent integers 1 through 3,999.");
  let left = value, canonical = "";
  for (const [unit, numeral] of ROMAN) while (left >= unit) { canonical += numeral; left -= unit; }
  if (canonical !== roman) throw new Error("Roman numeral is not in canonical form.");
  return result(String(value), `${roman} equals ${value}; canonical forms from I to MMMCMXCIX are supported.`, "roman-integer.txt");
}

const safeIdentifier = /^[A-Za-z_][A-Za-z0-9_]*$/u;
function quoteSqlString(value: string) { return `'${value.replaceAll("'", "''")}'`; }
export async function csvToSqlInsert(input: string, table: string, emptyAsNull = false): Promise<Mission374Result> {
  bounded(input, 2_000_000);
  const Papa = (await loadPapa()).default;
  if (!table.split(".").every((part) => safeIdentifier.test(part))) throw new Error("Table name must use simple ASCII identifiers, optionally schema-qualified with dots.");
  const parsed = Papa.parse<string[]>(input, { delimiter: ",", quoteChar: '"', escapeChar: '"', skipEmptyLines: "greedy", dynamicTyping: false });
  if (parsed.errors.length) { const firstError = parsed.errors[0]!; throw new Error(`CSV parse error on row ${(firstError.row ?? 0) + 1}: ${firstError.message}`); }
  if (!parsed.data.length || parsed.data.length > 10_001) throw new Error("CSV requires a header and at most 10,000 data rows.");
  const [rawHeaders, ...rows] = parsed.data;
  const headers = rawHeaders.map((header) => header.trim());
  if (!headers.length || headers.some((header) => !safeIdentifier.test(header))) throw new Error("Every CSV header must be a valid ASCII SQL column identifier.");
  if (new Set(headers.map((header) => header.toLowerCase())).size !== headers.length) throw new Error("CSV column identifiers must be unique, ignoring case.");
  const tableName = table.split(".").map((part) => `"${part}"`).join(".");
  const columns = headers.map((header) => `"${header}"`).join(", ");
  const statements = rows.map((row, index) => {
    if (row.length !== headers.length) throw new Error(`CSV row ${index + 2} has ${row.length} cells; expected ${headers.length}.`);
    const values = row.map((cell) => {
      if (cell.length > 100_000) throw new Error(`CSV row ${index + 2} contains a cell over 100,000 characters.`);
      return cell === "NULL" || (emptyAsNull && cell === "") ? "NULL" : quoteSqlString(cell);
    });
    return `INSERT INTO ${tableName} (${columns}) VALUES (${values.join(", ")});`;
  });
  return result(statements.join("\n"), `${rows.length} SQL INSERT statement(s) generated as text only. Values are quoted; explicit NULL tokens and the optional empty-as-NULL setting emit SQL NULL. Generated SQL is never executed.`, "generated-inserts.sql");
}

function xmlElementValue(element: Element, depth: number, count: { value: number }): any {
  if (depth > 64 || ++count.value > 50_000) throw new Error("XML exceeds the supported 64-level/50,000-node conversion limit.");
  const attrs = Array.from({ length: element.attributes.length }, (_, index) => element.attributes.item(index)!).filter((attr) => attr.name !== "xmlns" && !attr.name.startsWith("xmlns:")).sort((a, b) => a.name.localeCompare(b.name));
  const nodes = Array.from({ length: element.childNodes.length }, (_, index) => element.childNodes.item(index)!);
  const children = nodes.filter((node): node is Element => node.nodeType === 1);
  const text = nodes.filter((node) => node.nodeType === 3 || node.nodeType === 4).map((node) => node.nodeValue ?? "").join("").trim();
  if (children.length && text) throw new Error("Mixed XML content containing both child elements and text is unsupported because YAML mapping would lose node order.");
  if (!children.length && !attrs.length) return text;
  const value: Record<string, any> = Object.create(null);
  for (const attr of attrs) value[`@${attr.name}`] = attr.value;
  for (const child of children) {
    const name = child.nodeName, childValue = xmlElementValue(child, depth + 1, count);
    if (Object.hasOwn(value, name)) value[name] = Array.isArray(value[name]) ? [...value[name], childValue] : [value[name], childValue];
    else value[name] = childValue;
  }
  if (text) value["#text"] = text;
  return value;
}

function yamlQuote(value: string) { return JSON.stringify(value); }
function yamlValue(value: any, indent: number): string {
  if (value === null || value === undefined) return "null";
  if (typeof value === "string") return yamlQuote(value);
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  if (Array.isArray(value)) return value.length ? value.map((item) => `${" ".repeat(indent)}- ${typeof item === "object" && item !== null ? `\n${yamlValue(item, indent + 2)}` : yamlValue(item, indent + 2)}`).join("\n") : "[]";
  const entries = Object.entries(value);
  if (!entries.length) return "{}";
  return entries.map(([key, item]) => {
    const head = `${" ".repeat(indent)}${yamlQuote(key)}:`;
    const complex = typeof item === "object" && item !== null;
    return complex ? `${head}\n${yamlValue(item, indent + 2)}` : `${head} ${yamlValue(item, indent + 2)}`;
  }).join("\n");
}

export function xmlDocumentToYaml(document: Document): Mission374Result {
  const root = document.documentElement;
  if (!root || root.localName === "parsererror") throw new Error("Enter a well-formed XML document.");
  const value = Object.create(null); value[root.nodeName] = xmlElementValue(root, 0, { value: 0 });
  return result(yamlValue(value, 0), "Mapping convention: root and child names become quoted YAML keys; attributes use @name; repeated child elements become arrays; non-mixed text becomes a scalar or #text. Comments and processing instructions are ignored. Mixed text and child-element content is rejected to avoid losing order.", "xml-to-yaml.yaml");
}

export function xmlToYaml(input: string): Mission374Result {
  bounded(input, 1_000_000);
  if (/<!\s*(?:DOCTYPE|ENTITY)\b/i.test(input)) throw new Error("DTD and entity declarations are not supported.");
  if (typeof DOMParser === "undefined") throw new Error("XML conversion requires a browser XML parser.");
  const document = new DOMParser().parseFromString(input, "application/xml");
  if (document.getElementsByTagName("parsererror").length) throw new Error("Enter well-formed XML. Parser errors are not converted.");
  return xmlDocumentToYaml(document);
}
