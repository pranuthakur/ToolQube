/** Source-code minifiers and markup formatters for Mission 500.
 *  All parsers run locally; nothing is executed or rendered as active markup.
 *  Inputs are bounded by SOURCE_LIMIT. */

import { SOURCE_LIMIT } from "./developer-formatting";

export interface MinifyResult {
  output: string;
  originalBytes: number;
  outputBytes: number;
  savedPercent: number;
}

function checkSource(source: string) {
  if (!source.trim()) throw new Error("Enter some source code first.");
  if (source.length > SOURCE_LIMIT) throw new Error("Source is limited to " + SOURCE_LIMIT.toLocaleString() + " characters.");
}

function report(source: string, output: string): MinifyResult {
  const encoder = new TextEncoder();
  const originalBytes = encoder.encode(source).length;
  const outputBytes = encoder.encode(output).length;
  return {
    output,
    originalBytes,
    outputBytes,
    savedPercent: originalBytes ? Math.max(0, Math.round((1 - outputBytes / originalBytes) * 1000) / 10) : 0,
  };
}

/* ---------------- JavaScript (terser) ---------------- */

export async function minifyJavaScript(source: string, keepComments: boolean): Promise<MinifyResult> {
  checkSource(source);
  const terser = await import("terser");
  let result;
  try {
    result = await terser.minify(source, {
      compress: { passes: 2, drop_console: false },
      mangle: true,
      format: {
        comments: keepComments ? /@license|@preserve|^!/ : false,
        ascii_only: false,
      },
    });
  } catch (error) {
    throw new Error("JavaScript parse error: " + (error instanceof Error ? error.message.split("\n")[0] : "invalid syntax"));
  }
  if (!result.code) throw new Error("The minifier produced no output. Check the syntax.");
  return report(source, result.code);
}

/* ---------------- CSS (css-tree) ---------------- */

export async function minifyCss(source: string): Promise<MinifyResult> {
  checkSource(source);
  const csstree = await import("css-tree");
  let ast;
  let parseError: string | null = null;
  try {
    ast = csstree.parse(source, {
      positions: false,
      onParseError: (error) => { if (!parseError) parseError = error.message || "invalid syntax"; },
    });
  } catch (error) {
    throw new Error("CSS parse error: " + (error instanceof Error ? error.message : "invalid syntax"));
  }
  const cssError = parseError as string | null;
  if (cssError) throw new Error("CSS parse error: " + cssError.split("\n")[0]);
  // css-tree's generator emits compact CSS without decorative whitespace.
  const output = csstree.generate(ast);
  return report(source, output);
}

/* ---------------- HTML (dependency-free conservative minifier) ----------------
 * A single-pass scanner — markup is never parsed into a DOM or executed.
 * Whitespace is collapsed only where it cannot affect rendering:
 * raw-text elements (pre/script/style/textarea/…) are copied verbatim and
 * whitespace adjacent to block-level boundaries is dropped. */

const HTML_RAW_TEXT = new Set([
  "script", "style", "textarea", "title", "pre", "xmp", "iframe", "noembed", "noframes", "listing", "plaintext",
]);
const HTML_BLOCK = new Set([
  "address", "article", "aside", "blockquote", "body", "caption", "center", "col", "colgroup", "dd", "details",
  "dialog", "dir", "div", "dl", "dt", "fieldset", "figcaption", "figure", "footer", "form", "frame", "frameset",
  "h1", "h2", "h3", "h4", "h5", "h6", "head", "header", "hgroup", "hr", "html", "legend", "li", "main", "menu",
  "nav", "ol", "optgroup", "option", "p", "pre", "section", "select", "summary", "table", "tbody", "td", "tfoot",
  "th", "thead", "tr", "ul", "xmp", "datalist",
]);
const HTML_WS = /[\t\n\f\r ]+/g;

interface HtmlToken {
  kind: "text" | "open" | "close" | "raw" | "comment" | "decl";
  /** lowercased element name for open/close tokens */
  name?: string;
  /** serialized output */
  text: string;
  /** true when this token is a tag boundary that swallows adjacent whitespace */
  block?: boolean;
}

function scanTagEnd(source: string, start: number): number {
  // start points just after '<'; returns index of the closing '>' or -1.
  // Quote-aware so '>' inside attribute values does not end the tag.
  let quote: string | null = null;
  for (let i = start; i < source.length; i++) {
    const c = source[i];
    if (quote) { if (c === quote) quote = null; continue; }
    if (c === '"' || c === "'") { quote = c; continue; }
    if (c === ">") return i;
  }
  return -1;
}

function tokenizeHtml(source: string): HtmlToken[] {
  const tokens: HtmlToken[] = [];
  const n = source.length;
  let i = 0;
  let textStart = 0;
  const flushText = (end: number) => {
    if (end > textStart) tokens.push({ kind: "text", text: source.slice(textStart, end) });
    textStart = end;
  };
  while (i < n) {
    if (source[i] !== "<") { i++; continue; }
    const next = source[i + 1];
    const isTagStart = next !== undefined && /[a-zA-Z/!]/.test(next);
    if (!isTagStart) { i++; continue; } // stray '<' stays inside the text run
    flushText(i);
    if (source.startsWith("<!--", i)) {
      const end = source.indexOf("-->", i + 4);
      const stop = end === -1 ? n : end + 3;
      tokens.push({ kind: "comment", text: source.slice(i, stop) });
      i = stop; textStart = i; continue;
    }
    if (next === "!" || next === "?") {
      if (source.startsWith("<![CDATA[", i)) {
        const end = source.indexOf("]]>", i + 9);
        const stop = end === -1 ? n : end + 3;
        tokens.push({ kind: "decl", text: source.slice(i, stop) });
        i = stop; textStart = i; continue;
      }
      const end = source.indexOf(">", i + 2);
      const stop = end === -1 ? n : end + 1;
      tokens.push({ kind: "decl", text: source.slice(i, stop) });
      i = stop; textStart = i; continue;
    }
    const close = next === "/";
    const nameMatch = /^<\/?([a-zA-Z][a-zA-Z0-9:_-]*)/.exec(source.slice(i, i + 100));
    if (!nameMatch) { i++; continue; }
    const gt = scanTagEnd(source, i + nameMatch[0].length);
    if (gt === -1) { i = n; break; } // unterminated tag — rest stays as trailing text
    const raw = source.slice(i, gt + 1);
    const name = nameMatch[1].toLowerCase();
    if (close) {
      tokens.push({ kind: "close", name, block: HTML_BLOCK.has(name), text: raw.replace(HTML_WS, " ").replace(/\s+>/, ">") });
      i = gt + 1; textStart = i; continue;
    }
    // Re-serialize the open tag with collapsed attribute whitespace.
    const innerEnd = raw.endsWith("/>") ? raw.length - 2 : raw.length - 1;
    const inner = raw.slice(nameMatch[0].length, innerEnd).replace(HTML_WS, " ").trim();
    const selfClose = raw.endsWith("/>");
    const serialized = "<" + nameMatch[1] + (inner ? " " + inner : "") + (selfClose ? "/>" : ">");
    tokens.push({ kind: "open", name, block: HTML_BLOCK.has(name), text: serialized });
    i = gt + 1; textStart = i;
    if (!selfClose && HTML_RAW_TEXT.has(name)) {
      if (name === "plaintext") {
        tokens.push({ kind: "raw", text: source.slice(i) });
        i = n; textStart = n; continue;
      }
      const closeRe = new RegExp("</" + name + "(?=[\\s>/])", "i");
      const rest = source.slice(i);
      const m = closeRe.exec(rest);
      const stop = m ? i + m.index : n;
      tokens.push({ kind: "raw", text: source.slice(i, stop) });
      i = stop; textStart = i; continue;
    }
  }
  flushText(n);
  return tokens;
}

export async function minifyHtml(source: string, removeComments: boolean): Promise<MinifyResult> {
  checkSource(source);
  const tokens = tokenizeHtml(source);
  // Whitespace decisions look through comments and whitespace-only text —
  // neither renders, so the effective neighbours decide whether a space survives.
  const boundaryBlock = (index: number, dir: -1 | 1): boolean => {
    for (let j = index + dir; j >= 0 && j < tokens.length; j += dir) {
      const t = tokens[j];
      if (t.kind === "comment") continue;
      if (t.kind === "text" && t.text.trim() === "") continue;
      if (t.kind === "open" || t.kind === "close") return !!t.block;
      return false; // raw/decl/non-ws text are inline boundaries
    }
    return false;
  };
  let out = "";
  for (let s = 0; s < tokens.length; s++) {
    const token = tokens[s];
    if (token.kind === "comment") { if (!removeComments) out += token.text; continue; }
    if (token.kind === "text") {
      let text = token.text.replace(HTML_WS, " ");
      const prevBlock = boundaryBlock(s, -1);
      const nextBlock = boundaryBlock(s, 1);
      if (prevBlock) text = text.replace(/^ /, "");
      if (nextBlock) text = text.replace(/ $/, "");
      if (text.trim() === "") {
        // Whitespace-only node survives only between two inline boundaries.
        if (!prevBlock && !nextBlock && s > 0 && s < tokens.length - 1 && !out.endsWith(" ")) out += " ";
        continue;
      }
      out += text;
      continue;
    }
    out += token.text;
  }
  return report(source, out);
}

/* ---------------- XML (fast-xml-parser) ---------------- */

const XML_LIMIT = SOURCE_LIMIT;

export function hasXmlDtd(source: string): boolean {
  return /<!DOCTYPE|<!ENTITY/i.test(source);
}

export async function formatXml(source: string, indent: number): Promise<{ output: string; valid: boolean }> {
  if (!source.trim()) throw new Error("Enter XML source first.");
  if (source.length > XML_LIMIT) throw new Error("XML is limited to " + XML_LIMIT.toLocaleString() + " characters.");
  if (hasXmlDtd(source)) throw new Error("DTDs and external entities are not supported. Remove <!DOCTYPE> and <!ENTITY> declarations.");
  const fxp = await import("fast-xml-parser");
  const validation = fxp.XMLValidator.validate(source);
  if (validation !== true) {
    const detail = typeof validation === "object" && validation !== null && "err" in validation
      ? (validation as { err: { msg?: string; line?: number } }).err
      : null;
    throw new Error("Invalid XML" + (detail?.line ? " at line " + detail.line : "") + ": " + (detail?.msg ?? "parse error"));
  }
  const parser = new fxp.XMLParser({
    ignoreAttributes: false,
    attributeNamePrefix: "@_",
    parseTagValue: false,
    parseAttributeValue: false,
    trimValues: true,
    processEntities: false,
    isArray: () => false,
  });
  const parsed = parser.parse(source);
  const builder = new fxp.XMLBuilder({
    ignoreAttributes: false,
    attributeNamePrefix: "@_",
    format: true,
    indentBy: " ".repeat(Math.min(8, Math.max(1, indent))),
    suppressEmptyNode: true,
  });
  const output = builder.build(parsed);
  if (output.length > XML_LIMIT * 4) throw new Error("Formatted output exceeds the size limit.");
  return { output: output.endsWith("\n") ? output : output + "\n", valid: true };
}

/* ---------------- YAML (yaml) ---------------- */

const YAML_ALIAS_LIMIT = 100;

export async function formatYaml(source: string, indent: number): Promise<{ output: string }> {
  if (!source.trim()) throw new Error("Enter YAML source first.");
  if (source.length > XML_LIMIT) throw new Error("YAML is limited to " + XML_LIMIT.toLocaleString() + " characters.");
  const { parseDocument } = await import("yaml");
  let doc;
  try {
    doc = parseDocument(source, { uniqueKeys: true, strict: true });
  } catch (error) {
    throw new Error("YAML parse error: " + (error instanceof Error ? error.message.split("\n")[0] : "invalid syntax"));
  }
  const first = doc.errors[0];
  if (first) throw new Error("YAML error" + (first.linePos?.[0]?.line ? " at line " + first.linePos[0].line : "") + ": " + first.message.split("\n")[0]);
  try {
    // Force alias resolution with a bounded alias count to block expansion attacks.
    doc.toJS({ maxAliasCount: YAML_ALIAS_LIMIT });
  } catch (error) {
    throw new Error("YAML alias limit exceeded (" + YAML_ALIAS_LIMIT + "): " + (error instanceof Error ? error.message.split("\n")[0] : "too many aliases"));
  }
  const output = doc.toString({ indent: Math.min(8, Math.max(1, indent)), lineWidth: 0 });
  if (output.length > XML_LIMIT * 4) throw new Error("Formatted output exceeds the size limit.");
  return { output };
}
