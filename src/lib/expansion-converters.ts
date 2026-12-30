import { parseSafeXml } from "@/lib/safe-xml";
import { loadPapa } from "./lazy-deps";

const MAX_CONVERTER_INPUT = 1_000_000;
const MAX_XML_ROWS = 20_000;
const MAX_XML_NODES = 100_000;
const MAX_XML_FIELDS = 100;
const MAX_OUTPUT = 3_000_000;

function checkInput(value: string) {
  if (value.length > MAX_CONVERTER_INPUT) throw new Error("Input is limited to 1,000,000 characters.");
  if (!value.trim()) throw new Error("Enter input data to convert.");
}

export function jsonLinesToArray(input: string): string {
  checkInput(input);
  const values: unknown[] = [];
  for (const [index, line] of input.split(/\r?\n/).entries()) {
    if (!line.trim()) continue;
    try { values.push(JSON.parse(line)); }
    catch { throw new Error(`Invalid JSON on line ${index + 1}.`); }
    if (values.length > 100_000) throw new Error("JSON Lines input is limited to 100,000 records.");
  }
  if (!values.length) throw new Error("No non-empty JSON Lines records were found.");
  return JSON.stringify(values, null, 2);
}

function yamlScalar(value: unknown): string {
  if (value === null) return "null";
  if (typeof value === "string") return JSON.stringify(value);
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  throw new Error("Unsupported JSON scalar.");
}

function yamlEmit(value: unknown, depth = 0): string[] {
  const indent = "  ".repeat(depth);
  if (value === null || typeof value !== "object") return [`${indent}${yamlScalar(value)}`];
  if (Array.isArray(value)) {
    if (!value.length) return [`${indent}[]`];
    const lines: string[] = [];
    for (const item of value) {
      if (item !== null && typeof item === "object" && (Array.isArray(item) ? item.length > 0 : Object.keys(item).length > 0)) {
        lines.push(`${indent}-`);
        lines.push(...yamlEmit(item, depth + 1));
      } else {
        const scalar = item !== null && typeof item === "object" ? Array.isArray(item) ? "[]" : "{}" : yamlScalar(item);
        lines.push(`${indent}- ${scalar}`);
      }
    }
    return lines;
  }
  const entries = Object.entries(value as Record<string, unknown>);
  if (!entries.length) return [`${indent}{}`];
  const lines: string[] = [];
  for (const [key, child] of entries) {
    const label = `${indent}${JSON.stringify(key)}:`;
    if (child !== null && typeof child === "object" && (Array.isArray(child) ? child.length > 0 : Object.keys(child).length > 0)) {
      lines.push(label);
      lines.push(...yamlEmit(child, depth + 1));
    } else {
      const scalar = child !== null && typeof child === "object" ? Array.isArray(child) ? "[]" : "{}" : yamlScalar(child);
      lines.push(`${label} ${scalar}`);
    }
  }
  return lines;
}

export function jsonToYaml(input: string): string {
  checkInput(input);
  let value: unknown;
  try { value = JSON.parse(input); }
  catch (error) { throw new Error(`Invalid JSON: ${error instanceof Error ? error.message : "check the syntax"}`); }
  const result = yamlEmit(value).join("\n");
  if (result.length > MAX_OUTPUT) throw new Error("Converted output exceeds the 3,000,000 character limit.");
  return `${result}\n`;
}

export function jsonArrayToLines(input: string): string {
  checkInput(input);
  let value: unknown;
  try { value = JSON.parse(input); }
  catch (error) { throw new Error(`Invalid JSON: ${error instanceof Error ? error.message : "check the syntax"}`); }
  if (!Array.isArray(value)) throw new Error("The top-level JSON value must be an array.");
  if (!value.length) throw new Error("The JSON array is empty, so it has no JSON Lines records to write.");
  if (value.length > 100_000) throw new Error("JSON arrays are limited to 100,000 records.");
  return value.map((item) => JSON.stringify(item)).join("\n");
}

function xmlName(value: string, label: string): string {
  if (!/^[A-Za-z_][A-Za-z0-9_.-]{0,63}$/.test(value)) throw new Error(`${label} must be a valid XML name of at most 64 characters.`);
  return value;
}

function xmlEscape(value: string) {
  return value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
}

function fieldName(value: string, index: number, existing: Set<string>) {
  let name = value.trim().replace(/[^A-Za-z0-9_.-]/g, "_");
  if (!/^[A-Za-z_]/.test(name)) name = `field_${name}`;
  if (!name || name === "field_") name = `field_${index + 1}`;
  name = name.slice(0, 64);
  const root = name;
  let suffix = 2;
  while (existing.has(name)) name = `${root.slice(0, 64 - String(suffix).length)}${suffix++}`;
  existing.add(name);
  return name;
}

export async function csvToXml(input: string, rootValue: string, rowValue: string, firstRowIsHeader: boolean): Promise<string> {
  checkInput(input);
  const Papa = (await loadPapa()).default;
  if (input.length > MAX_CONVERTER_INPUT) throw new Error("CSV input is limited to 1,000,000 characters.");
  const root = xmlName(rootValue.trim(), "Root element");
  const row = xmlName(rowValue.trim(), "Row element");
  const parsed = Papa.parse<string[]>(input, { skipEmptyLines: "greedy", dynamicTyping: false, worker: false });
  const firstError = parsed.errors[0];
  if (firstError) throw new Error(`CSV parse error on row ${(firstError.row ?? 0) + 1}: ${firstError.message}`);
  const rows = parsed.data;
  if (!rows.length || !rows.some((line) => line.some((cell) => cell !== ""))) throw new Error("No non-empty CSV rows were found.");
  if (rows.length > MAX_XML_ROWS + 1) throw new Error("CSV conversion is limited to 20,000 data rows.");
  const columnCount = Math.max(...rows.map((line) => line.length));
  if (columnCount > MAX_XML_FIELDS) throw new Error("CSV conversion is limited to 100 columns.");
  if (rows.some((line) => line.length !== columnCount)) throw new Error("CSV rows have different column counts.");
  const names = new Set<string>();
  const headers = Array.from({ length: columnCount }, (_, index) => fieldName(firstRowIsHeader ? rows[0][index] ?? "" : `field_${index + 1}`, index, names));
  const dataRows = firstRowIsHeader ? rows.slice(1) : rows;
  const xmlRows = dataRows.map((values) => `  <${row}>\n${headers.map((header, index) => `    <${header}>${xmlEscape(values[index] ?? "")}</${header}>`).join("\n")}\n  </${row}>`);
  const result = `<?xml version="1.0" encoding="UTF-8"?>\n<${root}>\n${xmlRows.join("\n")}\n</${root}>`;
  if (result.length > MAX_OUTPUT) throw new Error("Converted XML exceeds the 3,000,000 character limit.");
  return result;
}

type FlatRow = Map<string, string[]>;
function flattenXmlRecord(record: Element, nodeCounter: { value: number }) {
  const fields: FlatRow = new Map();
  const add = (name: string, value: string) => { const values = fields.get(name) ?? []; values.push(value); fields.set(name, values); };
  for (const attribute of Array.from(record.attributes)) add(`@${attribute.localName}`, attribute.value);
  const walk = (element: Element, path: string[], depth: number) => {
    if (depth > 20) throw new Error("Nested XML records are limited to 20 levels.");
    if (++nodeCounter.value > MAX_XML_NODES) throw new Error("XML conversion is limited to 100,000 elements.");
    for (const attribute of Array.from(element.attributes)) add([...path, `@${attribute.localName}`].join("/"), attribute.value);
    const children = Array.from(element.children);
    if (!children.length) {
      add(path.join("/"), element.textContent ?? "");
      return;
    }
    for (const child of children) walk(child, [...path, child.localName], depth + 1);
  };
  for (const child of Array.from(record.children)) walk(child, [child.localName], 1);
  return fields;
}

function csvEscape(value: string) { return `"${value.replaceAll('"', '""')}"`; }

export function xmlToCsv(input: string, fieldSelection = ""): string {
  checkInput(input);
  if (input.length > MAX_CONVERTER_INPUT) throw new Error("XML input is limited to 1,000,000 characters.");
  const document = parseSafeXml(input, "XML input");
  const root = document.documentElement;
  if (!root || root.localName === "parsererror") throw new Error("XML has no document element.");
  const children = Array.from(root.children);
  if (!children.length) throw new Error("XML needs repeated child elements to form CSV records.");
  const recordName = children[0].localName;
  const records = children.filter((element) => element.localName === recordName);
  if (records.length > MAX_XML_ROWS) throw new Error("XML conversion is limited to 20,000 records.");
  const nodeCounter = { value: 0 };
  const flattened = records.map((record) => flattenXmlRecord(record, nodeCounter));
  const available = [...new Set(flattened.flatMap((fields) => [...fields.keys()]))].sort();
  if (available.length > MAX_XML_FIELDS) throw new Error("XML conversion is limited to 100 flattened fields.");
  const requested = fieldSelection.split(",").map((field) => field.trim()).filter(Boolean);
  if (requested.length > MAX_XML_FIELDS) throw new Error("Select no more than 100 fields.");
  const fields = requested.length ? [...new Set(requested)] : available;
  if (!fields.length) throw new Error("No leaf fields were found in the XML records.");
  for (const field of fields) if (!available.includes(field)) throw new Error(`Selected XML field “${field}” was not found.`);
  const rows = [fields, ...flattened.map((record) => fields.map((field) => (record.get(field) ?? []).join("; ")))];
  const output = rows.map((row) => row.map(csvEscape).join(",")).join("\r\n");
  if (output.length > MAX_OUTPUT) throw new Error("Converted CSV exceeds the 3,000,000 character limit.");
  return output;
}

const NAMED_ENTITIES: Record<string, string> = {
  amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: "\u00a0", copy: "©", reg: "®", trade: "™",
  ndash: "–", mdash: "—", hellip: "…", lsquo: "‘", rsquo: "’", ldquo: "“", rdquo: "”", euro: "€", cent: "¢",
  pound: "£", yen: "¥", sect: "§", para: "¶", middot: "·", times: "×", divide: "÷", plusmn: "±", bull: "•",
  laquo: "«", raquo: "»", deg: "°", micro: "µ", acute: "´", uml: "¨",
};
const namedEntityCache = new Map<string, string>();

function decodeNamedEntity(entity: string, name: string) {
  const common = NAMED_ENTITIES[name.toLowerCase()];
  if (common !== undefined) return common;
  const cached = namedEntityCache.get(name);
  if (cached !== undefined) return cached;
  if (namedEntityCache.size >= 5_000) return entity;
  // Only the matched entity token is parsed in an inert textarea context.
  // Decoded markup stays a string and is never inserted into the live page.
  const parsed = new DOMParser().parseFromString(`<textarea>${entity}</textarea>`, "text/html");
  const decoded = parsed.querySelector("textarea")?.textContent ?? entity;
  namedEntityCache.set(name, decoded);
  return decoded;
}

export function encodeHtmlEntities(input: string, encodeNonAscii: boolean, numericStyle: "decimal" | "hexadecimal"): string {
  checkInput(input);
  return Array.from(input, (character) => {
    if (character === "&") return "&amp;";
    if (character === "<") return "&lt;";
    if (character === ">") return "&gt;";
    if (character === '"') return "&quot;";
    if (character === "'") return "&apos;";
    const point = character.codePointAt(0)!;
    if (!encodeNonAscii || point <= 0x7e) return character;
    return numericStyle === "hexadecimal" ? `&#x${point.toString(16).toUpperCase()};` : `&#${point};`;
  }).join("");
}

export function decodeHtmlEntities(input: string): string {
  checkInput(input);
  return input.replace(/&(#(?:x[\da-f]{1,6}|\d{1,7})|[a-z][a-z\d]+);/gi, (whole, token: string) => {
    if (token[0] !== "#") return decodeNamedEntity(whole, token);
    const hex = token[1]?.toLowerCase() === "x";
    const value = Number.parseInt(token.slice(hex ? 2 : 1), hex ? 16 : 10);
    if (!Number.isInteger(value) || value < 0 || value > 0x10ffff || (value >= 0xd800 && value <= 0xdfff)) return whole;
    try { return String.fromCodePoint(value); } catch { return whole; }
  });
}
