import { loadPapa } from "./lazy-deps";

const MAX_INPUT = 1_000_000;
const MAX_ROWS = 100_000;
const MAX_OUTPUT = 5 * 1024 * 1024;
export type ConverterArtifact = { text: string; filename: string; mime: string; meta: string };

function guard(input: string) {
  if (input.length > MAX_INPUT) throw new Error("Input is limited to 1,000,000 characters.");
}
function output(text: string, filename: string, meta: string, mime = "text/plain;charset=utf-8"): ConverterArtifact {
  if (text.length > MAX_OUTPUT) throw new Error("Generated output exceeds the 5 MB limit.");
  return { text, filename, mime, meta };
}
async function csvRows(input: string): Promise<string[][]> {
  guard(input);
  const Papa = (await loadPapa()).default;
  const parsed = Papa.parse<string[]>(input, { delimiter: ",", quoteChar: '"', escapeChar: '"', dynamicTyping: false, skipEmptyLines: "greedy" });
  if (parsed.errors.length) throw new Error("CSV could not be parsed: " + parsed.errors[0]!.message);
  if (!parsed.data.length || parsed.data.length > MAX_ROWS) throw new Error("CSV must contain 1 to 100,000 rows.");
  const width = parsed.data[0]!.length;
  if (!width || parsed.data.some((row) => row.length !== width)) throw new Error("CSV rows must all contain the same number of columns.");
  return parsed.data;
}

function markdownCell(value: string) {
  return value.replaceAll("\\", "\\\\").replaceAll("|", "\\|").replace(/\r\n|\r|\n/g, "<br>");
}
export async function csvToMarkdownTable(input: string, alignment: "left" | "center" | "right" = "left") {
  const rows = await csvRows(input), width = rows[0]!.length;
  const align = alignment === "center" ? ":---:" : alignment === "right" ? "---:" : ":---";
  const lines = [
    "| " + rows[0]!.map(markdownCell).join(" | ") + " |",
    "| " + Array.from({ length: width }, () => align).join(" | ") + " |",
    ...rows.slice(1).map((row) => "| " + row.map(markdownCell).join(" | ") + " |"),
  ];
  return output(lines.join("\n"), "converted-table.md", rows.length + " row(s) converted to a Markdown table");
}

function splitMarkdownRow(line: string): string[] {
  let value = line.trim();
  if (value.startsWith("|")) value = value.slice(1);
  if (value.endsWith("|") && !value.endsWith("\\|")) value = value.slice(0, -1);
  const cells: string[] = []; let cell = "", escaped = false;
  for (const character of value) {
    if (escaped) { cell += character === "|" || character === "\\" ? character : "\\" + character; escaped = false; }
    else if (character === "\\") escaped = true;
    else if (character === "|") { cells.push(cell.trim()); cell = ""; }
    else cell += character;
  }
  if (escaped) cell += "\\";
  cells.push(cell.trim());
  return cells;
}
function markdownAlignmentRow(cells: string[]) {
  return cells.length > 0 && cells.every((cell) => /^:?-{3,}:?$/.test(cell));
}
export async function markdownTableToCsv(input: string) {
  guard(input);
  const Papa = (await loadPapa()).default;
  const lines = input.split(/\r\n|\n|\r/).filter((line) => line.trim());
  let start = -1;
  for (let index = 0; index + 1 < lines.length; index++) {
    const header = splitMarkdownRow(lines[index]!);
    if (header.length > 1 && markdownAlignmentRow(splitMarkdownRow(lines[index + 1]!)) && splitMarkdownRow(lines[index + 1]!).length === header.length) { start = index; break; }
  }
  if (start < 0) throw new Error("Could not find a Markdown table with a matching alignment row.");
  const rows: string[][] = [];
  for (let index = start; index < lines.length && (index === start || lines[index]!.includes("|")); index++) {
    const cells = splitMarkdownRow(lines[index]!);
    if (index === start + 1 && markdownAlignmentRow(cells)) continue;
    if (cells.length !== rows[0]?.length && rows.length) throw new Error("Markdown table rows have inconsistent column counts.");
    rows.push(cells);
    if (rows.length > MAX_ROWS) throw new Error("Markdown table is limited to 100,000 rows.");
  }
  if (rows.length < 1 || rows[0]!.length < 2) throw new Error("Markdown table must contain at least two columns.");
  const text = Papa.unparse(rows, { quotes: true, quoteChar: '"', escapeChar: '"', newline: "\r\n" });
  return output(text, "converted-table.csv", rows.length + " Markdown table row(s) converted to CSV", "text/csv;charset=utf-8");
}

const SAFE_KEY = /^[A-Za-z0-9_-]{1,128}$/;
const UNSAFE_KEY = new Set(["__proto__", "prototype", "constructor"]);
function validateJsonTree(value: unknown, depth = 0, counter = { value: 0 }): asserts value is Record<string, unknown> {
  if (depth > 32) throw new Error("JSON nesting is limited to 32 levels.");
  if (++counter.value > 100_000) throw new Error("JSON is limited to 100,000 values.");
  if (Array.isArray(value)) throw new Error("JSON arrays are not supported by the INI conversion convention.");
  if (value && typeof value === "object") {
    for (const [key, child] of Object.entries(value)) {
      if (!SAFE_KEY.test(key) || UNSAFE_KEY.has(key)) throw new Error("JSON keys must use letters, digits, underscore or hyphen; unsafe or ambiguous keys are rejected.");
      if (typeof child === "number" && !Number.isFinite(child)) throw new Error("Non-finite numeric values are not supported.");
      if (child && typeof child === "object") validateJsonTree(child, depth + 1, counter);
    }
  }
}
export function jsonToIni(input: string) {
  guard(input);
  let root: unknown; try { root = JSON.parse(input); } catch (error) { throw new Error("Invalid JSON: " + (error instanceof Error ? error.message : "syntax error")); }
  if (!root || typeof root !== "object" || Array.isArray(root)) throw new Error("JSON to INI expects a top-level object; arrays and scalar roots are ambiguous.");
  validateJsonTree(root);
  const groups = new Map<string, Array<[string, string]>>();
  const walk = (record: Record<string, unknown>, section: string) => {
    const scalars: Array<[string, string]> = [];
    for (const [key, value] of Object.entries(record)) {
      if (section === "root" && key === "root" && value && typeof value === "object") throw new Error("A nested top-level key named root conflicts with the reserved [root] scalar section.");
      if (value && typeof value === "object") walk(value as Record<string, unknown>, section === "root" ? key : section + "." + key);
      else scalars.push([key, JSON.stringify(value)]);
    }
    if (scalars.length) {
      if (groups.has(section)) throw new Error("Nested section names conflict with top-level scalar keys and cannot be represented unambiguously.");
      groups.set(section, scalars);
    }
  };
  walk(root as Record<string, unknown>, "root");
  const text = [...groups].map(([section, pairs]) => `[${section}]\n` + pairs.map(([key, value]) => `${key} = ${value}`).join("\n")).join("\n\n");
  return output(text, "converted.ini", groups.size + " INI section(s); strings use JSON quoting, nested objects become dot-path sections, arrays are rejected");
}

function safeObject(): Record<string, unknown> { return Object.create(null) as Record<string, unknown>; }
function setNested(root: Record<string, unknown>, path: string[], key: string, value: unknown) {
  const all = [...path, key]; let current = root;
  for (const part of all.slice(0, -1)) {
    if (UNSAFE_KEY.has(part)) throw new Error("Prototype-sensitive INI names are not allowed.");
    const existing = current[part];
    if (existing !== undefined && (!existing || typeof existing !== "object" || Array.isArray(existing))) throw new Error("INI section/key path conflict at " + part + ".");
    if (!existing) current[part] = safeObject();
    current = current[part] as Record<string, unknown>;
  }
  const final = all[all.length - 1]!;
  if (UNSAFE_KEY.has(final)) throw new Error("Prototype-sensitive INI names are not allowed.");
  if (Object.hasOwn(current, final)) throw new Error("Duplicate INI key or section path: " + all.join("."));
  current[final] = value;
}
function parseIniValue(value: string, inferTypes: boolean, lineNumber: number): unknown {
  if (value.startsWith('"')) {
    try { const decoded: unknown = JSON.parse(value); if (typeof decoded !== "string") throw new Error(); return decoded; }
    catch { throw new Error(`INI line ${lineNumber} contains an invalid JSON-quoted string.`); }
  }
  if (!inferTypes) return value;
  if (value === "true") return true;
  if (value === "false") return false;
  if (value === "null") return null;
  if (/^-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?$/.test(value)) {
    const number = Number(value); if (Number.isFinite(number)) return number;
  }
  return value;
}
export function iniToJson(input: string, inferTypes = false) {
  guard(input);
  if (!input.trim()) throw new Error("Enter INI content first.");
  const root = safeObject(), sections = new Set<string>(); let section: string[] = [];
  for (const [index, original] of input.split(/\r\n|\n|\r/).entries()) {
    const line = original.trim(); if (!line || line.startsWith(";") || line.startsWith("#")) continue;
    if (line.startsWith("[") || line.endsWith("]")) {
      const match = line.match(/^\[([A-Za-z0-9_.-]{1,128})\]$/);
      if (!match) throw new Error(`Malformed INI section on line ${index + 1}.`);
      const name = match[1]!, path = name.split(".");
      if (path.some((part) => !SAFE_KEY.test(part) || UNSAFE_KEY.has(part))) throw new Error("Unsafe INI section name.");
      const normalized = name.toLocaleLowerCase();
      if (sections.has(normalized)) throw new Error(`Duplicate INI section on line ${index + 1}: ${name}.`);
      sections.add(normalized); section = path; continue;
    }
    const separator = original.indexOf("=");
    if (separator < 0) throw new Error(`Expected key = value on INI line ${index + 1}.`);
    const key = original.slice(0, separator).trim(), value = original.slice(separator + 1).trim();
    if (!SAFE_KEY.test(key) || UNSAFE_KEY.has(key)) throw new Error(`Invalid or unsafe INI key on line ${index + 1}.`);
    const objectPath = section.length === 1 && section[0] === "root" ? [] : section;
    setNested(root, objectPath, key, parseIniValue(value, inferTypes, index + 1));
  }
  const text = JSON.stringify(root, null, 2);
  return output(text, "converted.json", Object.keys(root).length + " top-level JSON entr(y/ies); duplicate sections/keys and prototype-sensitive names are rejected", "application/json;charset=utf-8");
}

function timestampMs(value: string, lineNumber: number) {
  const match = value.match(/^(?:(\d{2,}):)?(\d{2}):(\d{2}),(\d{3})$/);
  if (!match) throw new Error(`Invalid subtitle timestamp on cue line ${lineNumber}.`);
  const hours = Number(match[1] ?? 0), minutes = Number(match[2]), seconds = Number(match[3]), ms = Number(match[4]);
  if (minutes > 59 || seconds > 59 || ms > 999) throw new Error(`Subtitle timestamp is out of range on line ${lineNumber}.`);
  return ((hours * 60 + minutes) * 60 + seconds) * 1000 + ms;
}
export function srtToWebVtt(input: string) {
  guard(input);
  if (!input.trim()) throw new Error("Enter SRT subtitle content first.");
  const blocks = input.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n").trim().split(/\n[ \t]*\n+/);
  if (blocks.length > 50_000) throw new Error("Subtitle input is limited to 50,000 cues.");
  const cues: string[] = []; let previousStart = -1;
  for (const [blockIndex, block] of blocks.entries()) {
    const lines = block.split("\n"), timeIndex = lines[0]!.includes("-->") ? 0 : 1;
    if (!lines[timeIndex]) throw new Error(`Cue ${blockIndex + 1} is missing a timestamp line.`);
    const match = lines[timeIndex]!.match(/^\s*(\d{2,}:)?\d{2}:\d{2},\d{3}\s+-->\s+(\d{2,}:)?\d{2}:\d{2},\d{3}(?:\s+(.+))?\s*$/);
    if (!match) throw new Error(`Cue ${blockIndex + 1} has a malformed SRT time range.`);
    const range = lines[timeIndex]!.match(/^\s*((?:\d{2,}:)?\d{2}:\d{2},\d{3})\s+-->\s+((?:\d{2,}:)?\d{2}:\d{2},\d{3})(?:\s+(.+))?\s*$/)!;
    const start = timestampMs(range[1]!, blockIndex + 1), end = timestampMs(range[2]!, blockIndex + 1);
    if (end <= start) throw new Error(`Cue ${blockIndex + 1} must end after it starts.`);
    if (start < previousStart) throw new Error("Subtitle cues are not in nondecreasing start-time order.");
    previousStart = start;
    const id = timeIndex === 1 && /^\d{1,9}$/.test(lines[0]!.trim()) ? lines[0]!.trim() : "";
    if (id) cues.push(id);
    const toVtt = (stamp: string) => stamp.replace(",", ".");
    cues.push(`${toVtt(range[1]!)} --> ${toVtt(range[2]!)}${range[3] ? " " + range[3] : ""}`);
    cues.push(...lines.slice(timeIndex + 1)); cues.push("");
  }
  const text = "WEBVTT\n\n" + cues.join("\n").trimEnd() + "\n";
  return output(text, "converted.vtt", blocks.length + " cue(s) converted; cue text/markup is preserved as inert subtitle data", "text/vtt;charset=utf-8");
}
