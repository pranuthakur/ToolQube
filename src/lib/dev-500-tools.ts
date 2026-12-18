/** Developer utilities for Mission 500: JSON diff, type/schema generators,
 *  HTTP request building, cURL parsing, .gitignore and commit helpers.
 *  Nothing here executes user code or makes network requests. */

import { SOURCE_LIMIT } from "./developer-formatting";

function checkJson(source: string): unknown {
  if (!source.trim()) throw new Error("Enter JSON first.");
  if (source.length > SOURCE_LIMIT) throw new Error("JSON is limited to " + SOURCE_LIMIT.toLocaleString() + " characters.");
  try { return JSON.parse(source); }
  catch (error) { throw new Error("Invalid JSON: " + (error instanceof Error ? error.message : "parse error")); }
}

/* ================= JSON tree with exact number literals ================= */

type JsonNode =
  | { type: "object"; entries: { key: string; node: JsonNode }[] }
  | { type: "array"; items: JsonNode[] }
  | { type: "string" | "number" | "boolean" | "null"; raw: string };

/** Recursive-descent JSON parser that preserves numeric literals verbatim so
 *  integers beyond 2^53 compare exactly. */
export function parseJsonTree(source: string): JsonNode {
  if (source.length > SOURCE_LIMIT) throw new Error("JSON is limited to " + SOURCE_LIMIT.toLocaleString() + " characters.");
  let index = 0;
  const fail = (message: string): never => { throw new Error("Invalid JSON at position " + index + ": " + message); };
  const ws = () => { while (index < source.length && " \t\n\r".includes(source[index])) index++; };
  const literal = (text: string) => { if (source.startsWith(text, index)) { index += text.length; return true; } return false; };
  const parseString = (): string => {
    if (source[index] !== '"') fail("expected string");
    index++;
    let out = "";
    while (index < source.length) {
      const ch = source[index++];
      if (ch === '"') return out;
      if (ch === "\\") {
        const esc = source[index++];
        const map: Record<string, string> = { '"': '"', "\\": "\\", "/": "/", b: "\b", f: "\f", n: "\n", r: "\r", t: "\t" };
        if (esc === "u") {
          const hex = source.slice(index, index + 4);
          if (!/^[0-9a-fA-F]{4}$/.test(hex)) fail("bad unicode escape");
          out += String.fromCharCode(parseInt(hex, 16));
          index += 4;
        } else if (esc in map) out += map[esc];
        else fail("bad escape");
      } else out += ch;
    }
    return fail("unterminated string");
  };
  const parseNumber = (): string => {
    const start = index;
    if (source[index] === "-") index++;
    if (source[index] === "0") index++;
    else if (/[1-9]/.test(source[index] ?? "")) while (/[0-9]/.test(source[index] ?? "")) index++;
    else fail("bad number");
    if (source[index] === ".") { index++; if (!/[0-9]/.test(source[index] ?? "")) fail("bad fraction"); while (/[0-9]/.test(source[index] ?? "")) index++; }
    if (source[index] === "e" || source[index] === "E") {
      index++;
      if (source[index] === "+" || source[index] === "-") index++;
      if (!/[0-9]/.test(source[index] ?? "")) fail("bad exponent");
      while (/[0-9]/.test(source[index] ?? "")) index++;
    }
    return source.slice(start, index);
  };
  const parseValue = (depth: number): JsonNode => {
    if (depth > 200) fail("nesting too deep");
    ws();
    const ch = source[index];
    if (ch === "{") {
      index++;
      const entries: { key: string; node: JsonNode }[] = [];
      ws();
      if (source[index] === "}") { index++; return { type: "object", entries }; }
      while (index < source.length) {
        ws();
        const key = parseString();
        ws();
        if (source[index] !== ":") fail("expected ':'");
        index++;
        entries.push({ key, node: parseValue(depth + 1) });
        ws();
        if (source[index] === ",") { index++; continue; }
        if (source[index] === "}") { index++; return { type: "object", entries }; }
        fail("expected ',' or '}'");
      }
      return fail("unterminated object");
    }
    if (ch === "[") {
      index++;
      const items: JsonNode[] = [];
      ws();
      if (source[index] === "]") { index++; return { type: "array", items }; }
      while (index < source.length) {
        items.push(parseValue(depth + 1));
        ws();
        if (source[index] === ",") { index++; continue; }
        if (source[index] === "]") { index++; return { type: "array", items }; }
        fail("expected ',' or ']'");
      }
      return fail("unterminated array");
    }
    if (ch === '"') return { type: "string", raw: JSON.stringify(parseString()) };
    if (ch === "-" || /[0-9]/.test(ch ?? "")) return { type: "number", raw: parseNumber() };
    if (literal("true")) return { type: "boolean", raw: "true" };
    if (literal("false")) return { type: "boolean", raw: "false" };
    if (literal("null")) return { type: "null", raw: "null" };
    return fail("unexpected token");
  };
  const value = parseValue(0);
  ws();
  if (index !== source.length) fail("trailing content");
  return value;
}

function nodeToJson(node: JsonNode): unknown {
  switch (node.type) {
    case "object": {
      const out: Record<string, unknown> = {};
      for (const { key, node: child } of node.entries) out[key] = nodeToJson(child);
      return out;
    }
    case "array": return node.items.map(nodeToJson);
    case "string": return JSON.parse(node.raw);
    case "number": return Number(node.raw);
    default: return node.raw === "true" ? true : node.raw === "false" ? false : null;
  }
}

function sameNumber(a: string, b: string): boolean {
  if (a === b) return true;
  if (/^-?\d+$/.test(a) && /^-?\d+$/.test(b)) return BigInt(a) === BigInt(b);
  return Number(a) === Number(b);
}

function samePrimitive(a: Extract<JsonNode, { raw: string }>, b: Extract<JsonNode, { raw: string }>): boolean {
  if (a.type !== b.type) return false;
  if (a.type === "number") return sameNumber(a.raw, b.raw);
  return a.raw === b.raw;
}

export interface JsonDiffEntry {
  path: string;
  kind: "added" | "removed" | "modified";
  before?: string;
  after?: string;
}

function display(node: JsonNode | undefined): string {
  if (!node) return "—";
  if (node.type === "object" || node.type === "array") {
    try { return JSON.stringify(nodeToJson(node)); } catch { return node.type; }
  }
  return node.raw;
}

export function diffJsonTrees(a: JsonNode, b: JsonNode, base = "$"): JsonDiffEntry[] {
  const out: JsonDiffEntry[] = [];
  const walk = (x: JsonNode, y: JsonNode, path: string) => {
    if (x.type !== y.type) {
      out.push({ path, kind: "modified", before: display(x), after: display(y) });
      return;
    }
    if (x.type === "object" && y.type === "object") {
      const keysX = new Map(x.entries.map((e) => [e.key, e.node]));
      const keysY = new Map(y.entries.map((e) => [e.key, e.node]));
      for (const key of keysX.keys()) if (!keysY.has(key)) out.push({ path: path + "." + key, kind: "removed", before: display(keysX.get(key)) });
      for (const key of keysY.keys()) if (!keysX.has(key)) out.push({ path: path + "." + key, kind: "added", after: display(keysY.get(key)) });
      for (const [key, nx] of keysX) {
        const ny = keysY.get(key);
        if (ny) walk(nx, ny, path + "." + key);
      }
      return;
    }
    if (x.type === "array" && y.type === "array") {
      const shared = Math.min(x.items.length, y.items.length);
      for (let i = 0; i < shared; i++) walk(x.items[i], y.items[i], path + "[" + i + "]");
      for (let i = shared; i < x.items.length; i++) out.push({ path: path + "[" + i + "]", kind: "removed", before: display(x.items[i]) });
      for (let i = shared; i < y.items.length; i++) out.push({ path: path + "[" + i + "]", kind: "added", after: display(y.items[i]) });
      return;
    }
    if (!samePrimitive(x as never, y as never)) {
      out.push({ path, kind: "modified", before: display(x), after: display(y) });
    }
  };
  walk(a, b, base);
  return out;
}

export function compareJsonDocuments(sourceA: string, sourceB: string): { entries: JsonDiffEntry[]; report: string } {
  const a = parseJsonTree(sourceA);
  const b = parseJsonTree(sourceB);
  const entries = diffJsonTrees(a, b);
  const lines = entries.length
    ? entries.map((e) => e.kind.toUpperCase().padEnd(8) + " " + e.path + (e.kind === "modified" ? "  " + e.before + " → " + e.after : e.kind === "added" ? "  " + e.after : "  " + e.before))
    : ["No differences — the documents are structurally identical."];
  const report = JSON.stringify({ differences: entries.length, entries }, null, 2);
  return { entries, report: [lines.join("\n"), "", "JSON report:", report].join("\n") };
}

/* ================= JSON → TypeScript ================= */

function tsIdentifier(key: string): string {
  const cleaned = key.replace(/[^A-Za-z0-9_$]/g, "_");
  const ident = /^[0-9]/.test(cleaned) ? "_" + cleaned : cleaned;
  return ident || "_";
}

export function jsonToTypescript(source: string, rootName = "Root", nullableUnion = false): string {
  const value = checkJson(source);
  const name = /^[A-Za-z_$][A-Za-z0-9_$]*$/.test(rootName.trim()) ? rootName.trim() : "Root";
  const interfaces: string[] = [];
  const seen = new Map<string, number>();

  const uniqueName = (base: string) => {
    const count = (seen.get(base) ?? 0) + 1;
    seen.set(base, count);
    return count === 1 ? base : base + count;
  };

  function typeOf(node: unknown, hint: string): string {
    if (node === null) return nullableUnion ? "null" : "unknown | null";
    if (typeof node === "boolean") return "boolean";
    if (typeof node === "number") return "number";
    if (typeof node === "string") return "string";
    if (Array.isArray(node)) {
      if (!node.length) return "unknown[]";
      const types = [...new Set(node.map((item) => typeOf(item, hint + "Item")))];
      const inner = types.length === 1 ? types[0] : "(" + types.join(" | ") + ")";
      return inner + "[]";
    }
    if (typeof node === "object") {
      const iface = uniqueName(hint);
      interfaces.push(emitInterface(iface, node as Record<string, unknown>));
      return iface;
    }
    return "unknown";
  }

  function emitInterface(iface: string, obj: Record<string, unknown>): string {
    const lines = Object.entries(obj).map(([key, val]) => {
      const propName = /^[A-Za-z_$][A-Za-z0-9_$]*$/.test(key) ? key : JSON.stringify(key);
      const hint = iface + "_" + tsIdentifier(key).replace(/^_/, "").replace(/^[0-9]/, "_");
      return "  " + propName + ": " + typeOf(val, hint) + ";";
    });
    return "export interface " + iface + " {\n" + lines.join("\n") + "\n}";
  }

  const header = "/** Generated from JSON — inferred types are approximate.\n *  Review unions, optional fields and formats before use. */\n";
  if (value === null || typeof value !== "object") {
    const primitive = value === null ? "null" : typeof value === "number" ? "number" : typeof value === "boolean" ? "boolean" : typeof value === "string" ? "string" : "unknown";
    return header + "export type " + name + " = " + primitive + ";\n";
  }
  if (Array.isArray(value)) {
    const itemType = value.length ? typeOf(value[0], name + "Item") : "unknown";
    return header + "export type " + name + " = " + itemType + "[];\n\n" + interfaces.join("\n\n") + "\n";
  }
  const root = emitInterface(name, value as Record<string, unknown>);
  interfaces.unshift(root);
  return header + interfaces.join("\n\n") + "\n";
}

/* ================= JSON → JSON Schema ================= */

export function jsonToJsonSchema(source: string, options: { required: "all" | "none" | "nonNull" } = { required: "all" }): string {
  const value = checkJson(source);

  function schemaOf(node: unknown): Record<string, unknown> {
    if (node === null) return { type: "null" };
    if (typeof node === "boolean") return { type: "boolean" };
    if (typeof node === "number") return { type: Number.isInteger(node) ? "integer" : "number" };
    if (typeof node === "string") return { type: "string" };
    if (Array.isArray(node)) {
      const items = node.slice(0, 5);
      const merged = mergeSchemas(items.map((item) => schemaOf(item)));
      const schema: Record<string, unknown> = { type: "array" };
      if (merged) schema.items = merged;
      return schema;
    }
    const obj = node as Record<string, unknown>;
    const properties: Record<string, unknown> = {};
    const keys = Object.keys(obj);
    for (const key of keys) properties[key] = schemaOf(obj[key]);
    const schema: Record<string, unknown> = { type: "object", properties };
    const requiredKeys = options.required === "all" ? keys
      : options.required === "none" ? []
      : keys.filter((key) => obj[key] !== null);
    if (requiredKeys.length) schema.required = requiredKeys;
    if (!keys.length) schema.additionalProperties = true;
    return schema;
  }

  function mergeSchemas(schemas: Record<string, unknown>[]): Record<string, unknown> | undefined {
    if (!schemas.length) return undefined;
    const types = new Set(schemas.map((s) => s.type));
    if (types.size === 1) {
      const type = [...types][0];
      if (type === "object") {
        // Merge properties across sampled elements.
        const merged: Record<string, Record<string, unknown>> = {};
        for (const s of schemas) {
          const props = (s.properties ?? {}) as Record<string, Record<string, unknown>>;
          for (const [key, sub] of Object.entries(props)) {
            merged[key] = merged[key] ? (mergeSchemas([merged[key], sub]) ?? sub) : sub;
          }
        }
        return { type: "object", properties: merged };
      }
      return { type };
    }
    return { anyOf: schemas };
  }

  // Wrap the root with a top-level sample merge for arrays.
  const root = Array.isArray(value)
    ? (() => {
        const merged = mergeSchemas((value as unknown[]).slice(0, 5).map((item) => schemaOf(item)));
        const schema: Record<string, unknown> = { type: "array" };
        if (merged) schema.items = merged;
        return schema;
      })()
    : schemaOf(value);

  return JSON.stringify({ $schema: "https://json-schema.org/draft/2020-12/schema", ...root }, null, 2) + "\n";
}

/* ================= HTTP Request Builder ================= */

export interface RequestHeader { name: string; value: string }
export interface RequestSpec {
  method: string;
  url: string;
  headers: RequestHeader[];
  query: RequestHeader[];
  body: string;
  bodyType: "none" | "json" | "text" | "form";
}

const HTTP_METHODS = ["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE", "OPTIONS", "TRACE"];
const HEADER_NAME = /^[!#$%&'*+\-.^_`|~0-9A-Za-z]+$/;

export function buildHttpRequest(spec: RequestSpec): { display: string; curl: string; warnings: string[] } {
  const method = spec.method.toUpperCase();
  if (!HTTP_METHODS.includes(method)) throw new Error("Choose a supported HTTP method.");
  if (!spec.url.trim()) throw new Error("Enter a URL.");
  let parsed: URL;
  try { parsed = new URL(spec.url.trim()); }
  catch { throw new Error("Enter an absolute URL like https://api.example.com/path."); }
  if (!["http:", "https:"].includes(parsed.protocol)) throw new Error("Only http and https URLs are supported.");

  const warnings: string[] = [];
  const headers = spec.headers.filter((h) => h.name.trim());
  const query = spec.query.filter((q) => q.name.trim());
  for (const h of headers) {
    if (!HEADER_NAME.test(h.name.trim())) throw new Error("Invalid header name: " + h.name);
    if (/^authorization$|^cookie$|^proxy-authorization$/i.test(h.name.trim())) warnings.push("Sensitive header '" + h.name.trim() + "' will be visible in the generated cURL command — keep it private.");
  }
  const hasBody = spec.bodyType !== "none" && spec.body.trim().length > 0;
  if (hasBody && (method === "GET" || method === "HEAD")) warnings.push(method + " requests typically do not carry a body.");

  const finalUrl = new URL(parsed.toString());
  for (const q of query) {
    const key = q.name.trim();
    if (!key) continue;
    finalUrl.searchParams.append(key, q.value);
  }

  // Display representation.
  const lines: string[] = [method + " " + finalUrl.pathname + finalUrl.search + " HTTP/1.1", "Host: " + finalUrl.host];
  const seen = new Set<string>();
  for (const h of headers) {
    const name = h.name.trim();
    if (seen.has(name.toLowerCase())) continue;
    seen.add(name.toLowerCase());
    lines.push(name + ": " + h.value);
  }
  if (hasBody) {
    if (!seen.has("content-type")) lines.push("Content-Type: " + (spec.bodyType === "json" ? "application/json" : spec.bodyType === "form" ? "application/x-www-form-urlencoded" : "text/plain"));
    lines.push("", spec.body);
  }

  // cURL command with POSIX single-quote escaping.
  const q = (value: string) => "'" + value.replace(/'/g, "'\\''") + "'";
  const curlParts = ["curl", "-X " + method];
  for (const h of headers) {
    const name = h.name.trim();
    if (!seen.has("h-" + name.toLowerCase())) { /* keep all headers in curl */ }
    curlParts.push("-H " + q(name + ": " + h.value));
  }
  if (hasBody) {
    curlParts.push("--data-raw " + q(spec.body));
    if (!headers.some((h) => /^content-type$/i.test(h.name.trim()))) {
      curlParts.push("-H " + q("Content-Type: " + (spec.bodyType === "json" ? "application/json" : spec.bodyType === "form" ? "application/x-www-form-urlencoded" : "text/plain")));
    }
  }
  curlParts.push(q(finalUrl.toString()));
  const curl = curlParts.join(" \\\n  ");

  return { display: lines.join("\n"), curl, warnings };
}

/* ================= cURL parser ================= */

export interface ParsedCurl {
  url: string;
  method: string;
  headers: { name: string; value: string; masked: boolean }[];
  data: string;
  flags: Record<string, string | true>;
  unsupported: string[];
  errors: string[];
}

const SENSITIVE_HEADERS = /^(authorization|proxy-authorization|cookie|set-cookie|x-api-key|x-auth-token)$/i;

function tokenizeShell(input: string): string[] {
  const tokens: string[] = [];
  let current = "", quote: string | null = null;
  for (let i = 0; i < input.length; i++) {
    const ch = input[i];
    if (quote) {
      if (ch === quote) quote = null;
      else if (ch === "\\" && quote === '"' && i + 1 < input.length) current += input[++i];
      else current += ch;
    } else if (ch === '"' || ch === "'") quote = ch;
    else if (ch === "\\" && i + 1 < input.length) current += input[++i];
    else if (/\s/.test(ch)) { if (current) { tokens.push(current); current = ""; } }
    else current += ch;
  }
  if (current) tokens.push(current);
  return tokens;
}

export function parseCurlCommand(input: string): ParsedCurl {
  if (!input.trim()) throw new Error("Paste a cURL command first.");
  if (input.length > SOURCE_LIMIT) throw new Error("Command is limited to " + SOURCE_LIMIT.toLocaleString() + " characters.");
  const tokens = tokenizeShell(input.trim());
  if (!tokens.length || tokens[0] !== "curl") throw new Error("Expected a command starting with 'curl'.");

  const result: ParsedCurl = { url: "", method: "GET", headers: [], data: "", flags: {}, unsupported: [], errors: [] };
  const valueFlags = new Set(["-X", "--request", "-H", "--header", "-d", "--data", "--data-raw", "--data-binary", "--data-ascii", "--data-urlencode", "--json", "-u", "--user", "-A", "--user-agent", "-e", "--referer", "-o", "--output", "-w", "--write-out", "--url", "-F", "--form", "-T", "--upload-file", "-b", "--cookie", "-x", "--proxy", "-m", "--max-time", "--connect-timeout", "--retry", "-K", "--config"]);
  const booleanFlags = new Set(["-I", "--head", "-L", "--location", "-k", "--insecure", "-s", "--silent", "-S", "--show-error", "-v", "--verbose", "-i", "--include", "-g", "--globoff", "-G", "--get", "-N", "--no-buffer", "--compressed", "-O", "--remote-name", "-J", "--remote-header-name", "-n", "--netrc", "-f", "--fail", "-0", "--http1.0", "--http1.1", "--http2", "--http3", "-4", "--ipv4", "-6", "--ipv6", "--path-as-is", "--http0.9"]);
  const unsupported = new Set(["--aws-sigv4", "--cert", "--key", "--cacert", "--capath", "--interface", "--resolve", "--connect-to", "--proto", "--proto-redir", "--ciphers", "--curves", "--tlsv1.2", "--tlsv1.3", "--ssl", "--sslv2", "--sslv3", "-E", "--cert-type", "--key-type", "--pass", "--engine", "--limit-rate", "--max-filesize", "--max-redirs", "--post301", "--post302", "--post303", "--post307", "--post308", "--sasl-ir", "--service-name", "--unix-socket", "--abstract-unix-socket"]);

  for (let i = 1; i < tokens.length; i++) {
    let token = tokens[i];
    if (token.startsWith("--") && token.includes("=")) {
      const eq = token.indexOf("=");
      const flag = token.slice(0, eq);
      const inline = token.slice(eq + 1);
      token = flag;
      if (valueFlags.has(flag)) { tokens.splice(i + 1, 0, inline); i--; continue; }
      if (booleanFlags.has(flag)) { result.flags[flag] = true; continue; }
      if (unsupported.has(flag)) { result.unsupported.push(flag); continue; }
      result.unsupported.push(flag);
      continue;
    }
    if (token.startsWith("--")) {
      if (valueFlags.has(token)) {
        const value = tokens[++i];
        if (value === undefined) result.errors.push("Missing value for " + token);
        else applyFlag(token, value, result);
      } else if (booleanFlags.has(token)) result.flags[token] = true;
      else result.unsupported.push(token);
      continue;
    }
    if (token.startsWith("-") && token.length > 1 && !/^https?:/i.test(token)) {
      // Combined short flags like -skL or -dVALUE
      const flag = token.slice(0, 2);
      const rest = token.slice(2);
      if (valueFlags.has(flag)) {
        const value = rest || tokens[++i] || "";
        if (!rest && i >= tokens.length) result.errors.push("Missing value for " + flag);
        applyFlag(flag, value, result);
      } else if (booleanFlags.has(flag)) {
        result.flags[flag] = true;
        if (rest) { // remaining chars are more flags
          tokens.splice(i, 1, ...("-" + rest).split("").map((c) => "-" + c));
          i--;
        }
      } else if (unsupported.has(flag)) result.unsupported.push(flag);
      else result.unsupported.push(token);
      continue;
    }
    if (!token.startsWith("-")) {
      if (!result.url) result.url = token;
      else result.errors.push("Unexpected extra argument: " + token);
      continue;
    }
  }
  // --url may appear anywhere; URL flag handled in applyFlag.
  if (!result.url) result.errors.push("No URL found in the command.");
  else {
    try { new URL(result.url); } catch { result.errors.push("The URL '" + result.url + "' is not absolute."); }
  }
  if (result.flags["-I"] || result.flags["--head"]) result.method = "HEAD";
  return result;
}

function applyFlag(flag: string, value: string, result: ParsedCurl) {
  result.flags[flag] = value;
  switch (flag) {
    case "-X": case "--request": result.method = value.toUpperCase(); break;
    case "-H": case "--header": {
      const idx = value.indexOf(":");
      if (idx > 0) {
        const name = value.slice(0, idx).trim();
        const val = value.slice(idx + 1).trim();
        result.headers.push({ name, value: SENSITIVE_HEADERS.test(name) ? "(masked)" : val, masked: SENSITIVE_HEADERS.test(name) });
      } else result.errors.push("Malformed header: " + value);
      break;
    }
    case "-d": case "--data": case "--data-raw": case "--data-binary": case "--data-ascii": case "--data-urlencode": case "--json":
      result.data = result.data ? result.data + "&" + value : value;
      if (flag === "--json") result.method = "POST";
      else if (result.method === "GET") result.method = "POST";
      break;
    case "--url": if (!result.url) result.url = value; break;
    default: break;
  }
}

/* ================= .gitignore templates ================= */

export interface GitignoreTemplate { id: string; label: string; group: string; patterns: string[] }

export const GITIGNORE_TEMPLATES: GitignoreTemplate[] = [
  { id: "node", label: "Node.js", group: "Languages & frameworks", patterns: ["node_modules/", "npm-debug.log*", "yarn-debug.log*", "yarn-error.log*", ".pnpm-debug.log*", "dist/", "build/", ".next/", ".nuxt/", "coverage/"] },
  { id: "python", label: "Python", group: "Languages & frameworks", patterns: ["__pycache__/", "*.py[cod]", "*.egg-info/", ".venv/", "venv/", "env/", ".pytest_cache/", ".mypy_cache/", ".ruff_cache/", "*.egg", "dist/", "build/"] },
  { id: "java", label: "Java / Gradle / Maven", group: "Languages & frameworks", patterns: ["target/", "build/", "out/", "*.class", "*.jar", "!gradle/wrapper/gradle-wrapper.jar", ".gradle/", ".mvn/"] },
  { id: "go", label: "Go", group: "Languages & frameworks", patterns: ["*.exe", "*.exe~", "*.dll", "*.so", "*.dylib", "*.test", "*.out", "vendor/"] },
  { id: "rust", label: "Rust", group: "Languages & frameworks", patterns: ["target/", "Cargo.lock.bak", "**/*.rs.bk", "*.pdb"] },
  { id: "ruby", label: "Ruby", group: "Languages & frameworks", patterns: ["*.gem", ".bundle/", "log/", "tmp/", "*.rbc", "*.swp", ".byebug_history", "coverage/", "pkg/"] },
  { id: "php", label: "PHP", group: "Languages & frameworks", patterns: ["/vendor/", "composer.lock.bak", ".env", "*.log", "storage/*.key", "public/storage"] },
  { id: "dotnet", label: ".NET / C#", group: "Languages & frameworks", patterns: ["bin/", "obj/", "*.user", "*.suo", "*.userosscache", "*.sln.docstates", "TestResults/", "packages/", "*.nupkg", ".vs/"] },
  { id: "swift", label: "Swift / iOS", group: "Languages & frameworks", patterns: ["*.hmap", "*.ipa", "*.dSYM.zip", "*.dSYM", "DerivedData/", "xcuserdata/", "*.moved-aside", "*.xcuserstate", "*.ipa", "Pods/", "*.xcworkspace/xcuserdata/"] },
  { id: "kotlin", label: "Kotlin / Android", group: "Languages & frameworks", patterns: ["*.iml", ".gradle/", "local.properties", ".idea/", "*.ipr", "*.iws", "build/", "captures/", "*.keystore", "!debug.keystore"] },
  { id: "react", label: "React", group: "Frameworks", patterns: ["build/", "dist/", ".env.local", ".env.development.local", ".env.test.local", ".env.production.local", "npm-debug.log*"] },
  { id: "vue", label: "Vue", group: "Frameworks", patterns: ["dist/", "node_modules/", ".env.local", ".env.*.local"] },
  { id: "angular", label: "Angular", group: "Frameworks", patterns: ["/dist/", "/tmp/", "/out-tsc/", "/coverage/", "/e2e/", ".angular/", ".env", "*.log", ".DS_Store"] },
  { id: "nextjs", label: "Next.js", group: "Frameworks", patterns: ["node_modules/", ".next/", "out/", "build/", "dist/", ".env*.local", "*.tsbuildinfo", "next-env.d.ts"] },
  { id: "docker", label: "Docker", group: "DevOps", patterns: [".docker/", "docker-compose.override.yml"] },
  { id: "terraform", label: "Terraform", group: "DevOps", patterns: [".terraform/", "*.tfstate", "*.tfstate.*", "*.tfvars", "!*.example.tfvars", "crash.log", "crash.*.log", "override.tf", "override.tf.json", ".terraformrc", "terraform.rc", "*.tfplan"] },
  { id: "k8s", label: "Kubernetes", group: "DevOps", patterns: ["*.secret.yaml", "secrets.yaml", "*.kubeconfig"] },
  { id: "windows", label: "Windows", group: "Operating systems", patterns: ["Thumbs.db", "ehthumbs.db", "Desktop.ini", "$RECYCLE.BIN/", "*.lnk", "nul"] },
  { id: "macos", label: "macOS", group: "Operating systems", patterns: [".DS_Store", ".AppleDouble", ".LSOverride", "Icon?", "._*", ".Spotlight-V100", ".Trashes", ".AppleDB", ".AppleDesktop", "Network Trash Folder", "Temporary Items", ".apdisk", "*.icloud"] },
  { id: "linux", label: "Linux", group: "Operating systems", patterns: ["*~", ".fuse_hidden*", ".directory", ".Trash-*", ".nfs*", ".selinux", "lost+found/", ".org.chromium.Chromium.*"] },
  { id: "vscode", label: "VS Code", group: "Editors", patterns: [".vscode/*", "!.vscode/settings.json", "!.vscode/tasks.json", "!.vscode/launch.json", "!.vscode/extensions.json", "*.code-workspace"] },
  { id: "jetbrains", label: "JetBrains IDEs", group: "Editors", patterns: [".idea/", "*.iml", "*.ipr", "*.iws", "out/", ".fleet/"] },
  { id: "vim", label: "Vim", group: "Editors", patterns: ["*.swp", "*.swo", "*~", ".netrwhist", ".viminfo", "Session.vim", "Sessionx.vim", "tags", ".tags", ".tags.sorted"] },
  { id: "env", label: "Environment & secrets", group: "Security", patterns: [".env", ".env.*", "!.env.example", "!.env.sample", "*.pem", "*.key", "*.p12", "*.keystore", "secrets.json", "credentials.json"] },
];

export function buildGitignore(selected: string[], custom: string): { content: string; count: number } {
  const chosen = new Set<string>();
  for (const id of selected) {
    const template = GITIGNORE_TEMPLATES.find((t) => t.id === id);
    if (!template) continue;
    chosen.add("# " + template.label);
    for (const pattern of template.patterns) {
      const cleaned = pattern.trim();
      if (cleaned) chosen.add(cleaned);
    }
    chosen.add("");
  }
  const customLines = custom.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (customLines.length) {
    chosen.add("# Custom patterns");
    for (const line of customLines) chosen.add(line);
    chosen.add("");
  }
  // Dedupe while preserving order.
  const seen = new Set<string>();
  const lines = [...chosen].filter((line) => {
    if (!line || seen.has(line)) return false;
    seen.add(line);
    return true;
  });
  return { content: lines.join("\n").replace(/\n{3,}/g, "\n\n").trimEnd() + "\n", count: lines.filter((l) => l && !l.startsWith("#")).length };
}

/* ================= Git commit message builder ================= */

export const COMMIT_TYPES = ["feat", "fix", "docs", "style", "refactor", "perf", "test", "build", "ci", "chore", "revert"] as const;

export function buildCommitMessage(input: { type: string; scope: string; description: string; body: string; breaking: boolean }): { message: string; issues: string[] } {
  const issues: string[] = [];
  const type = input.type.trim();
  const description = input.description.trim().replace(/\.$/, "");
  const scope = input.scope.trim();
  const body = input.body.trim();
  if (!COMMIT_TYPES.includes(type as never)) issues.push("Choose a commit type.");
  if (!description) issues.push("Description is required.");
  if (description.length > 72) issues.push("Description exceeds 72 characters — keep the summary concise.");
  if (/^[A-Z]/.test(description)) issues.push("Conventional commits use lowercase descriptions.");
  const header = type + (scope ? "(" + scope + ")" : "") + (input.breaking ? "!" : "") + ": " + description;
  const sections = [header];
  if (body) sections.push("", body);
  if (input.breaking) sections.push("", "BREAKING CHANGE: " + (body ? "" : "describes the breaking change"));
  return { message: sections.join("\n") + "\n", issues };
}
