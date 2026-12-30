import { loadPapa } from "./lazy-deps";

export const TEXT_MISSION_LIMIT = 500_000;
const MAX_OUTPUT = 2 * 1024 * 1024;
const MAX_ROWS = 100_000;
export type TextArtifact = { text: string; filename: string; mime: string; meta: string };

function limit(input: string) { if (input.length > TEXT_MISSION_LIMIT) throw new Error("Text input is limited to 500,000 UTF-16 code units."); }
function artifact(text: string, filename: string, meta: string, mime = "text/plain;charset=utf-8"): TextArtifact {
  if (text.length > MAX_OUTPUT) throw new Error("Output is limited to 2 MB. Reduce the input or selected columns.");
  return { text, filename, mime, meta };
}
const jsonOut = (data: unknown, name: string, meta: string) => artifact(JSON.stringify(data, null, 2), name, meta, "application/json;charset=utf-8");
const csvCell = (value: unknown) => '"' + String(value ?? "").replaceAll('"', '""') + '"';
const csv = (rows: unknown[][]) => rows.map((row) => row.map(csvCell).join(",")).join("\r\n");

export function convertLineEndings(input: string, ending: "LF" | "CRLF" | "CR") {
  limit(input);
  const crlf = (input.match(/\r\n/g) ?? []).length, lf = (input.match(/(?<!\r)\n/g) ?? []).length, cr = (input.match(/\r(?!\n)/g) ?? []).length;
  const output = input.replace(/\r\n|\r|\n/g, ending === "LF" ? "\n" : ending === "CRLF" ? "\r\n" : "\r");
  return artifact(output, "converted-line-endings.txt", "Detected line endings: CRLF " + crlf + ", LF " + lf + ", CR " + cr + " · output " + ending);
}

export function convertIndentation(input: string, direction: "tabs-to-spaces" | "spaces-to-tabs", width: number, leadingOnly: boolean) {
  limit(input); if (!Number.isInteger(width) || width < 1 || width > 16) throw new Error("Tab width must be from 1 to 16.");
  const lines = input.split(/(\r\n|\n|\r)/g);
  for (let index = 0; index < lines.length; index += 2) {
    const line = lines[index]!;
    if (direction === "tabs-to-spaces") {
      let column = 0, active = true, out = "";
      for (const char of line) {
        if (char === "\t" && (active || !leadingOnly)) { const count = width - column % width; out += " ".repeat(count); column += count; }
        else {
          out += char;
          if (char === " ") column++;
          else if (char === "\t") column += width - column % width;
          else column++;
        }
        if (active && char !== " " && char !== "\t") active = false;
      }
      lines[index] = out;
    } else {
      const prefix = leadingOnly ? (line.match(/^[ \t]*/)?.[0] ?? "") : line, body = leadingOnly ? line.slice(prefix.length) : "";
      let out = "", column = 0, run = 0;
      const flush = () => { while (run > 0) { const step = width - column % width; if (step > 1 && step <= run) { out += "\t"; column += step; run -= step; } else { out += " "; column++; run--; } } };
      for (const char of prefix) { if (char === " ") run++; else { flush(); out += char; column += char === "\t" ? width - column % width : 1; } }
      flush();
      if (leadingOnly) out += body;
      else for (const char of body) { out += char; column += char === "\t" ? width - column % width : 1; }
      lines[index] = out;
    }
  }
  return artifact(lines.join(""), "converted-indentation.txt", direction.replaceAll("-", " ") + " · tab width " + width + " · " + (leadingOnly ? "leading indentation only" : "all whitespace"));
}

export async function transformDelimiters(input: string, from: string, to: string) {
  limit(input); if (!input) throw new Error("Enter delimited text first.");
  const Papa = (await loadPapa()).default;
  if (!from || !to || from === '"' || to === '"') throw new Error("Choose supported separators other than a quote character.");
  const parsed = Papa.parse<string[]>(input, { delimiter: from, quoteChar: '"', escapeChar: '"', dynamicTyping: false });
  if (parsed.errors.length) throw new Error("Could not parse delimited input: " + parsed.errors[0]!.message);
  if (parsed.data.length > MAX_ROWS) throw new Error("Delimited input is limited to 100,000 records.");
  const output = Papa.unparse(parsed.data, { delimiter: to, quoteChar: '"', escapeChar: '"', newline: "\r\n" });
  return artifact(output, "transformed-delimited-text.txt", parsed.data.length + " quoted record(s) parsed and transformed");
}

export function compareCharacterSets(left: string, right: string, form: "none" | "NFC" | "NFD") {
  limit(left); limit(right);
  const normalize = (value: string) => form === "none" ? value : value.normalize(form);
  const a = new Set(Array.from(normalize(left))), b = new Set(Array.from(normalize(right))), cp = (value: string) => value.codePointAt(0) ?? 0;
  const rows = (values: Set<string>, other: Set<string>) => [...values].filter((value) => other.has(value) === false).sort((x, y) => cp(x) - cp(y)).map((character) => ({ character, codePoint: "U+" + cp(character).toString(16).toUpperCase().padStart(4, "0") }));
  const shared = [...a].filter((value) => b.has(value)).sort((x, y) => cp(x) - cp(y)).map((character) => ({ character, codePoint: "U+" + cp(character).toString(16).toUpperCase().padStart(4, "0") }));
  const onlyInFirst = rows(a, b), onlyInSecond = rows(b, a);
  return jsonOut({ normalization: form, shared, onlyInFirst, onlyInSecond }, "character-set-comparison.json", shared.length + " shared · " + onlyInFirst.length + " unique to input 1 · " + onlyInSecond.length + " unique to input 2");
}

function sentenceRows(text: string, locale: string) {
  const Segmenter = (Intl as unknown as { Segmenter?: new (locale?: string, options?: { granularity: "sentence" | "word" }) => { segment: (text: string) => Iterable<{ segment: string; isWordLike?: boolean }> } }).Segmenter;
  if (Segmenter) {
    const splitter = new Segmenter(locale || undefined, { granularity: "sentence" });
    const words = new Segmenter(locale || undefined, { granularity: "word" });
    return Array.from(splitter.segment(text), (item) => item.segment.trim()).filter(Boolean).map((sentence) => {
      return { sentence, words: Array.from(words.segment(sentence)).filter((part) => part.isWordLike).length, characters: Array.from(sentence).length };
    });
  }
  return (text.match(/[^.!?]+[.!?]+["'”’)]*|[^.!?]+$/gu) ?? []).map((sentence) => ({ sentence: sentence.trim(), words: sentence.trim().split(/\s+/).filter(Boolean).length, characters: Array.from(sentence.trim()).length })).filter((row) => row.sentence);
}
export function analyzeSentenceLength(input: string, locale: string, threshold: number) {
  limit(input); if (!Number.isInteger(threshold) || threshold < 1 || threshold > 10_000) throw new Error("Threshold must be from 1 to 10,000 words.");
  const raw = sentenceRows(input, locale); if (raw.length > 50_000) throw new Error("Sentence report is limited to 50,000 entries.");
  const sentences = raw.map((row, index) => ({ index: index + 1, words: row.words, characters: row.characters, exceedsThreshold: row.words > threshold, sentence: row.sentence }));
  const average = raw.length ? raw.reduce((sum, row) => sum + row.words, 0) / raw.length : 0;
  const segmented = typeof (Intl as unknown as { Segmenter?: unknown }).Segmenter === "function";
  const longestWords = raw.reduce((largest, row) => Math.max(largest, row.words), 0);
  return jsonOut({ locale: locale || "browser default", method: segmented ? "Intl.Segmenter" : "punctuation fallback", thresholdWords: threshold, sentenceCount: raw.length, averageWords: Number(average.toFixed(2)), longestWords, sentences }, "sentence-length-analysis.json", raw.length + " sentence(s) · average " + average.toFixed(2) + " words · " + (segmented ? "locale-aware segmentation" : "punctuation fallback"));
}

export function organizeParagraphs(input: string, orderText: string, separator: "blank" | "line" | "none") {
  limit(input);
  const paragraphs = input.split(/\r?\n(?:[ \t]*\r?\n)+/);
  if (paragraphs.length > MAX_ROWS) throw new Error("Paragraph count is limited to 100,000.");
  let order = paragraphs.map((_, index) => index);
  if (orderText.trim()) {
    const requested = orderText.split(/[,\s]+/).filter(Boolean).map(Number);
    if (requested.length !== paragraphs.length || requested.some((value) => !Number.isInteger(value) || value < 1 || value > paragraphs.length) || new Set(requested).size !== paragraphs.length) throw new Error("Enter every paragraph number exactly once, or leave order blank.");
    order = requested.map((value) => value - 1);
  }
  const joiner = separator === "blank" ? "\n\n" : separator === "line" ? "\n" : "";
  return artifact(order.map((index) => paragraphs[index]!).join(joiner), "organized-paragraphs.txt", paragraphs.length + " paragraph(s) · " + (orderText.trim() ? "manual order applied" : "source order retained"));
}

function escapeRegex(value: string) {
  const codes = new Set([46, 43, 42, 63, 94, 36, 40, 41, 124, 91, 93, 123, 125, 92]);
  return Array.from(value, (char) => codes.has(char.charCodeAt(0)) ? "\\" + char : char).join("");
}
export function extractAcronyms(input: string) {
  limit(input);
  const definitions = new Map<string, string[]>(), patterns = [
    { regex: /\b([A-Z][A-Za-z0-9]+(?:\s+[A-Z][A-Za-z0-9]+){1,10})\s*\(([A-Z][A-Z0-9]{1,9})\)/g, reversed: false },
    { regex: /\b([A-Z][A-Z0-9]{1,9})\s*(?:—|–|:|=)\s*([A-Z][A-Za-z0-9]+(?:\s+[A-Z][A-Za-z0-9]+){1,10})/g, reversed: true },
  ];
  for (const pattern of patterns) for (const match of input.matchAll(pattern.regex)) {
    const phrase = pattern.reversed ? match[2]! : match[1]!, acronym = pattern.reversed ? match[1]! : match[2]!;
    const initials = phrase.split(/\s+/).map((word) => word.match(/[A-Z0-9]/)?.[0] ?? "").join("");
    if (!pattern.reversed && initials !== acronym) continue;
    definitions.set(acronym, [...(definitions.get(acronym) ?? []), phrase]);
  }
  const candidates = [...new Set(input.match(/\b[A-Z][A-Z0-9]{1,9}\b/g) ?? [])].sort().slice(0, 10_000);
  const rows = candidates.map((acronym) => {
    const matches = [...input.matchAll(new RegExp("\\b" + escapeRegex(acronym) + "\\b", "g"))], positions = matches.map((match) => match.index ?? 0);
    return { acronym, occurrences: positions.length, definitions: [...new Set(definitions.get(acronym) ?? [])], examples: positions.slice(0, 5).map((index) => input.slice(Math.max(0, index - 50), Math.min(input.length, index + acronym.length + 50)).replace(/\s+/g, " ")) };
  });
  return jsonOut(rows, "acronym-candidates.json", rows.length + " uppercase candidates · only explicitly supported definitions are reported");
}

function maskMarkdownCode(input: string) {
  const chars = input.split("");
  const mask = (start: number, end: number) => { for (let cursor = start; cursor < end; cursor++) if (chars[cursor] !== "\n" && chars[cursor] !== "\r") chars[cursor] = " "; };
  let index = 0;
  while (index < chars.length) {
    const lineStart = index === 0 || chars[index - 1] === "\n";
    if (lineStart) {
      let cursor = index;
      while (cursor - index < 3 && chars[cursor] === " ") cursor++;
      const fenceChar = chars[cursor];
      if (fenceChar === "`" || fenceChar === "~") {
        let markerEnd = cursor; while (chars[markerEnd] === fenceChar) markerEnd++;
        const markerLength = markerEnd - cursor;
        if (markerLength >= 3) {
          let close = markerEnd, closeEnd = -1;
          while (close < chars.length) {
            if (close === 0 || chars[close - 1] === "\n") {
              let marker = close;
              while (marker - close < 3 && chars[marker] === " ") marker++;
              let end = marker; while (chars[end] === fenceChar) end++;
              if (end - marker >= markerLength) { closeEnd = end; break; }
            }
            close++;
          }
          const lineEnd = closeEnd < 0 ? -1 : chars.indexOf("\n", closeEnd);
          const end = closeEnd < 0 || lineEnd < 0 ? chars.length : lineEnd;
          mask(index, end); index = end; continue;
        }
      }
    }
    if (chars[index] === "`") {
      let runEnd = index; while (chars[runEnd] === "`") runEnd++;
      const runLength = runEnd - index; let cursor = runEnd, closingEnd = -1;
      while (cursor < chars.length) {
        if (chars[cursor] === "`") {
          let end = cursor; while (chars[end] === "`") end++;
          if (end - cursor === runLength) { closingEnd = end; break; }
          cursor = end;
        } else cursor++;
      }
      if (closingEnd >= 0) { mask(index, closingEnd); index = closingEnd; continue; }
    }
    index++;
  }
  return chars.join("");
}
export function extractMarkdownLinks(input: string) {
  limit(input);
  const text = maskMarkdownCode(input), definitions = new Map<string, string>();
  const definitionRanges: Array<[number, number]> = [];
  for (const match of text.matchAll(/^ {0,3}\[([^\n\]]{1,300})\]:\s*(?:<([^>\n]*)>|([^\s]+))(?:\s+["'(][^\n]*["')])?\s*$/gm)) {
    definitions.set(match[1]!.trim().toLowerCase(), match[2] ?? match[3] ?? "");
    const start = match.index ?? 0; definitionRanges.push([start, start + match[0].length]);
  }
  const found: Array<{ text: string; destination: string; kind: string }> = [], used: Array<[number, number]> = [];
  const add = (start: number, end: number, label: string, url: string, kind: string) => {
    if (!url || used.some(([a, b]) => start >= a && start < b)) return;
    found.push({ text: label, destination: url, kind }); used.push([start, end]);
  };
  const inline = /(?<!!)\[([^\n\]]{1,1000})\]\(\s*(?:<([^>\n]*)>|((?:\\.|[^\s()])+(?:\([^()]*\)(?:\\.|[^\s()])*)?))(?:\s+["'][^"'\n]*["'])?\s*\)/g;
  for (const match of text.matchAll(inline)) { const at = match.index ?? 0; add(at, at + match[0].length, match[1]!, match[2] ?? match[3] ?? "", "inline"); }
  const refs = /(?<!!)\[([^\n\]]{1,1000})\](?:\[([^\n\]]{0,300})\])?/g;
  for (const match of text.matchAll(refs)) {
    const at = match.index ?? 0, label = match[1]!, id = (match[2] || label).trim().toLowerCase(), target = definitions.get(id);
    if (definitionRanges.some(([start, end]) => at >= start && at < end)) continue;
    if (target) add(at, at + match[0].length, label, target, match[2] ? "reference" : "shortcut reference");
  }
  if (found.length > 20_000) throw new Error("Markdown extraction is limited to 20,000 links.");
  return artifact(csv([["text", "destination", "kind"], ...found.map((link) => [link.text, link.destination, link.kind])]), "markdown-links.csv", found.length + " link(s); code spans and fenced code are ignored", "text/csv;charset=utf-8");
}

function parseJson(input: string): unknown {
  limit(input);
  let value: unknown; try { value = JSON.parse(input); } catch (error) { throw new Error("Invalid JSON: " + (error instanceof Error ? error.message : "syntax error")); }
  let count = 0;
  const visit = (item: unknown, depth: number) => {
    if (depth > 64) throw new Error("JSON nesting exceeds 64 levels.");
    if (++count > 200_000) throw new Error("JSON exceeds 200,000 values.");
    if (Array.isArray(item)) for (const entry of item) visit(entry, depth + 1);
    else if (item && typeof item === "object") for (const [key, entry] of Object.entries(item)) {
      if (["__proto__", "constructor", "prototype"].includes(key)) throw new Error("Unsafe JSON property name: " + key);
      visit(entry, depth + 1);
    }
  };
  visit(value, 0); return value;
}
function flattenObject(value: Record<string, unknown>, prefix = "", output: Record<string, unknown> = Object.create(null), depth = 0) {
  if (depth > 64) throw new Error("JSON nesting exceeds 64 levels.");
  for (const [key, item] of Object.entries(value)) {
    if (["__proto__", "constructor", "prototype"].includes(key)) throw new Error("Unsafe JSON property name: " + key);
    const path = prefix ? prefix + "." + key : key;
    if (item && typeof item === "object" && !Array.isArray(item)) flattenObject(item as Record<string, unknown>, path, output, depth + 1);
    else output[path] = item;
  }
  return output;
}
function cellText(value: unknown) {
  if (value === null) return "null";
  if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") return String(value);
  return JSON.stringify(value);
}
export async function jsonToTsv(input: string, selectedColumns: string, flattenNested: boolean) {
  const Papa = (await loadPapa()).default;
  const root = parseJson(input), source = Array.isArray(root) ? root : [root];
  if (!source.length || source.length > MAX_ROWS || source.some((item) => !item || typeof item !== "object" || Array.isArray(item))) throw new Error("JSON to TSV expects 1–100,000 objects or an array of objects.");
  const rows = source.map((item) => flattenNested ? flattenObject(item as Record<string, unknown>) : item as Record<string, unknown>);
  const allKeys = [...new Set(rows.flatMap((row) => Object.keys(row)))];
  const keys = selectedColumns.trim() ? selectedColumns.split(",").map((key) => key.trim()).filter(Boolean) : allKeys;
  if (!keys.length || keys.some((key) => !allKeys.includes(key))) throw new Error("Selected columns must match JSON keys or flattened dot paths.");
  const text = Papa.unparse({ fields: keys, data: rows.map((row) => keys.map((key) => Object.hasOwn(row, key) ? cellText(row[key]) : "")) }, { delimiter: "\t", quoteChar: '"', escapeChar: '"', newline: "\r\n" });
  return artifact(text, "converted-json.tsv", rows.length + " object(s) · " + keys.length + " column(s) · nested " + (flattenNested ? "flattened by dot paths" : "objects remain JSON cell values"), "text/tab-separated-values;charset=utf-8");
}
function inferCell(value: string) {
  if (value === "true") return true; if (value === "false") return false; if (value === "null") return null;
  if (/^-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?$/.test(value)) {
    const number = Number(value);
    if (Number.isFinite(number) && (Number.isSafeInteger(number) || !Number.isInteger(number))) return number;
  }
  return value;
}
export async function tsvToJson(input: string, hasHeader: boolean, inferTypes: boolean) {
  limit(input); if (!input.trim()) throw new Error("Enter tab-separated data first.");
  const Papa = (await loadPapa()).default;
  const parsed = Papa.parse<string[]>(input, { delimiter: "\t", quoteChar: '"', escapeChar: '"', skipEmptyLines: "greedy", dynamicTyping: false });
  if (parsed.errors.length) throw new Error("Malformed TSV: " + parsed.errors[0]!.message);
  const rows = parsed.data, width = rows[0]?.length ?? 0;
  if (!width || rows.length > MAX_ROWS + 1 || rows.some((row) => row.length !== width)) throw new Error("TSV has inconsistent columns or exceeds 100,000 data rows.");
  const headers = hasHeader ? rows[0]!.map((value) => value.trim()) : Array.from({ length: width }, (_, i) => "column" + (i + 1));
  if (headers.some((header) => !header) || new Set(headers).size !== headers.length) throw new Error("Header names must be non-empty and unique.");
  if (headers.some((header) => ["__proto__", "constructor", "prototype"].includes(header))) throw new Error("TSV contains a prototype-sensitive header.");
  const objects = rows.slice(hasHeader ? 1 : 0).map((row, index) => {
    if (row.length !== headers.length) throw new Error("Malformed TSV row " + (index + 1) + " has an unexpected field count.");
    const record: Record<string, unknown> = Object.create(null);
    headers.forEach((header, column) => { record[header] = inferTypes ? inferCell(row[column]!) : row[column]!; });
    return record;
  });
  if (!objects.length) throw new Error("TSV must contain at least one data record.");
  return jsonOut(objects, "converted-tsv.json", objects.length + " row(s) · " + headers.length + " field(s) · " + (inferTypes ? "safe scalar type inference" : "string values"));
}
