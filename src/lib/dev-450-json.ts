/** JSON tooling for Mission 450: a bounded JSON Schema subset validator,
 *  a safe JSONPath subset evaluator and an RFC 6901 JSON Pointer resolver.
 *  All functions are pure and never evaluate arbitrary JavaScript. */

export const JSON_LIMIT = 1_048_576;
const MAX_DEPTH = 64;
const MAX_ERRORS = 50;
const MAX_RESULTS = 1000;

export function parseJsonBounded(source: string) {
  if (source.length > JSON_LIMIT) throw new Error("JSON input exceeds 1 MiB.");
  return JSON.parse(source);
}

export interface SchemaError {
  path: string;
  message: string;
}

function typeOf(value: unknown): string {
  if (value === null) return "null";
  if (Array.isArray(value)) return "array";
  if (Number.isInteger(value)) return "number"; // integer is checked separately
  return typeof value;
}

function isInteger(value: unknown): boolean {
  return typeof value === "number" && Number.isInteger(value);
}

function matchesType(value: unknown, expected: string): boolean {
  switch (expected) {
    case "null": return value === null;
    case "array": return Array.isArray(value);
    case "object": return typeof value === "object" && value !== null && !Array.isArray(value);
    case "integer": return isInteger(value);
    case "number": return typeof value === "number" && Number.isFinite(value);
    case "string": return typeof value === "string";
    case "boolean": return typeof value === "boolean";
    default: return false;
  }
}

const FORMATS: Record<string, (value: string) => boolean> = {
  email: (v) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v) && v.length <= 254,
  date: (v) => /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v + "T00:00:00Z")),
  "date-time": (v) => /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:?\d{2})$/.test(v) && !Number.isNaN(Date.parse(v)),
  uri: (v) => { try { new URL(v); return /^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(v); } catch { return false; } },
  "uri-reference": (v) => { try { new URL(v, "https://example.invalid/"); return true; } catch { return false; } },
  uuid: (v) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v),
  ipv4: (v) => /^(\d{1,3}\.){3}\d{1,3}$/.test(v) && v.split(".").every((n) => Number(n) <= 255),
};

function validateValue(schema: unknown, value: unknown, path: string, errors: SchemaError[], depth: number) {
  if (errors.length >= MAX_ERRORS || depth > MAX_DEPTH) return;
  if (typeof schema !== "object" || schema === null || Array.isArray(schema)) {
    errors.push({ path, message: "Schema node must be an object or boolean." });
    return;
  }
  const s = schema as Record<string, unknown>;
  if (s.const !== undefined && JSON.stringify(s.const) !== JSON.stringify(value)) {
    errors.push({ path, message: "Value does not match the required constant." });
  }
  if (Array.isArray(s.enum) && !s.enum.some((entry) => JSON.stringify(entry) === JSON.stringify(value))) {
    errors.push({ path, message: "Value is not one of the allowed enum values." });
  }
  if (typeof s.type === "string") {
    if (!matchesType(value, s.type)) {
      errors.push({ path, message: "Expected type " + s.type + ", found " + typeOf(value) + "." });
      return; // type mismatch: skip deeper checks
    }
  } else if (Array.isArray(s.type)) {
    if (!s.type.some((t) => typeof t === "string" && matchesType(value, t))) {
      errors.push({ path, message: "Value type does not match any allowed type." });
      return;
    }
  }
  if (typeof value === "number") {
    if (typeof s.minimum === "number" && value < s.minimum) errors.push({ path, message: "Value is below minimum " + s.minimum + "." });
    if (typeof s.maximum === "number" && value > s.maximum) errors.push({ path, message: "Value is above maximum " + s.maximum + "." });
    if (typeof s.exclusiveMinimum === "number" && value <= s.exclusiveMinimum) errors.push({ path, message: "Value must be greater than " + s.exclusiveMinimum + "." });
    if (typeof s.exclusiveMaximum === "number" && value >= s.exclusiveMaximum) errors.push({ path, message: "Value must be less than " + s.exclusiveMaximum + "." });
    if (typeof s.multipleOf === "number" && s.multipleOf > 0 && Math.abs(value / s.multipleOf - Math.round(value / s.multipleOf)) > 1e-9) {
      errors.push({ path, message: "Value is not a multiple of " + s.multipleOf + "." });
    }
  }
  if (typeof value === "string") {
    if (typeof s.minLength === "number" && [...value].length < s.minLength) errors.push({ path, message: "String is shorter than minLength " + s.minLength + "." });
    if (typeof s.maxLength === "number" && [...value].length > s.maxLength) errors.push({ path, message: "String exceeds maxLength " + s.maxLength + "." });
    if (typeof s.pattern === "string") {
      try {
        const re = new RegExp(s.pattern, "u");
        if (!re.test(value)) errors.push({ path, message: "String does not match pattern /" + s.pattern + "/." });
      } catch { errors.push({ path, message: "Schema pattern is not a valid regular expression." }); }
    }
    if (typeof s.format === "string") {
      const check = FORMATS[s.format];
      if (check && !check(value)) errors.push({ path, message: "String does not satisfy format " + s.format + "." });
    }
  }
  if (Array.isArray(value)) {
    if (typeof s.minItems === "number" && value.length < s.minItems) errors.push({ path, message: "Array has fewer than minItems " + s.minItems + "." });
    if (typeof s.maxItems === "number" && value.length > s.maxItems) errors.push({ path, message: "Array exceeds maxItems " + s.maxItems + "." });
    if (Array.isArray(s.items)) {
      const tuple = s.items as unknown[];
      value.forEach((item, index) => {
        const sub = tuple[index] ?? s.additionalItems;
        if (sub !== undefined && sub !== false) validateValue(sub, item, path + "[" + index + "]", errors, depth + 1);
        else if (sub === false) errors.push({ path: path + "[" + index + "]", message: "Tuple position is not allowed." });
      });
    } else if (s.items !== undefined && s.items !== false) {
      value.forEach((item, index) => validateValue(s.items, item, path + "[" + index + "]", errors, depth + 1));
    }
    if (s.uniqueItems === true) {
      const seen = new Set(value.map((item) => JSON.stringify(item)));
      if (seen.size !== value.length) errors.push({ path, message: "Array items are not unique." });
    }
  }
  if (typeof value === "object" && value !== null && !Array.isArray(value)) {
    const record = value as Record<string, unknown>;
    const properties = (typeof s.properties === "object" && s.properties !== null ? s.properties : {}) as Record<string, unknown>;
    if (Array.isArray(s.required)) {
      for (const key of s.required) {
        if (typeof key === "string" && !Object.hasOwn(record, key)) errors.push({ path, message: "Missing required property \"" + key + "\"." });
      }
    }
    if (typeof s.minProperties === "number" && Object.keys(record).length < s.minProperties) errors.push({ path, message: "Object has fewer than minProperties." });
    if (typeof s.maxProperties === "number" && Object.keys(record).length > s.maxProperties) errors.push({ path, message: "Object exceeds maxProperties." });
    for (const [key, sub] of Object.entries(properties)) {
      if (Object.hasOwn(record, key) && sub !== undefined && sub !== false) {
        validateValue(sub, record[key], path === "$" ? "$." + key : path + "." + key, errors, depth + 1);
      }
    }
    if (s.additionalProperties === false) {
      for (const key of Object.keys(record)) {
        if (!Object.hasOwn(properties, key)) errors.push({ path, message: "Unexpected property \"" + key + "\"." });
      }
    } else if (typeof s.additionalProperties === "object" && s.additionalProperties !== null) {
      for (const [key, sub] of Object.entries(record)) {
        if (!Object.hasOwn(properties, key)) validateValue(s.additionalProperties, sub, path === "$" ? "$." + key : path + "." + key, errors, depth + 1);
      }
    }
  }
  if (Array.isArray(s.allOf)) for (const sub of s.allOf) validateValue(sub, value, path, errors, depth + 1);
  if (Array.isArray(s.anyOf)) {
    const before = errors.length;
    const anyErrors = s.anyOf.map((sub) => { const trial: SchemaError[] = []; validateValue(sub, value, path, trial, depth + 1); return trial.length === 0; });
    errors.length = before;
    if (!anyErrors.some(Boolean)) errors.push({ path, message: "Value does not match any allowed schema (anyOf)." });
  }
  if (Array.isArray(s.oneOf)) {
    const matches = s.oneOf.filter((sub) => { const trial: SchemaError[] = []; validateValue(sub, value, path, trial, depth + 1); return trial.length === 0; }).length;
    if (matches !== 1) errors.push({ path, message: matches === 0 ? "Value does not match any allowed schema (oneOf)." : "Value matches more than one schema (oneOf)." });
  }
  if (errors.length >= MAX_ERRORS) errors.length = MAX_ERRORS;
}

export function validateJsonSchema(schemaSource: string, dataSource: string): { valid: boolean; errors: SchemaError[]; schema: unknown } {
  const schema = parseJsonBounded(schemaSource);
  const data = parseJsonBounded(dataSource);
  const errors: SchemaError[] = [];
  validateValue(schema, data, "$", errors, 0);
  return { valid: errors.length === 0, errors, schema };
}

/** JSONPath subset: $ ..child .child ['key'] [index] [*] ..key and [?(...)] filters
 *  supporting @.path comparisons (=, !=, <, <=, >, >=) against numbers, strings or booleans. */

type JsonPathToken =
  | { kind: "root" }
  | { kind: "child"; key: string }
  | { kind: "descendant"; key: string }
  | { kind: "index"; index: number }
  | { kind: "wildcard" }
  | { kind: "filter"; key: string; op: string; value: unknown };

function parseJsonPath(expression: string): JsonPathToken[] {
  if (expression.length > 2048 || !expression.startsWith("$")) throw new Error("Enter a JSONPath starting with $.");
  const tokens: JsonPathToken[] = [{ kind: "root" }];
  let i = 1;
  const readName = (raw: string) => {
    const key = raw.replace(/~1/g, "/").replace(/~0/g, "~");
    if (!key) throw new Error("Empty property name in JSONPath.");
    return key;
  };
  while (i < expression.length) {
    if (expression.startsWith("..", i)) {
      i += 2;
      if (expression[i] === "*") { tokens.push({ kind: "descendant", key: "*" }); i++; continue; }
      const bracket = expression.indexOf("[", i);
      const dot = expression.slice(i).search(/[.\[]/);
      const end = bracket === -1 ? (dot === -1 ? expression.length : i + dot) : Math.min(bracket === -1 ? Infinity : bracket, dot === -1 ? Infinity : i + dot);
      tokens.push({ kind: "descendant", key: readName(expression.slice(i, end)) });
      i = end;
      continue;
    }
    const char = expression[i];
    if (char === ".") {
      i++;
      if (expression[i] === "*") { tokens.push({ kind: "wildcard" }); i++; continue; }
      const bracket = expression.indexOf("[", i);
      const dot = expression.slice(i).search(/[.\[]/);
      const end = bracket === -1 ? (dot === -1 ? expression.length : i + dot) : Math.min(bracket === -1 ? Infinity : bracket, dot === -1 ? Infinity : i + dot);
      tokens.push({ kind: "child", key: readName(expression.slice(i, end)) });
      i = end;
      continue;
    }
    if (char === "[") {
      const close = expression.indexOf("]", i);
      if (close === -1) throw new Error("Unclosed bracket in JSONPath.");
      const inner = expression.slice(i + 1, close).trim();
      i = close + 1;
      if (inner === "*") { tokens.push({ kind: "wildcard" }); continue; }
      if (/^-?\d+$/.test(inner)) { tokens.push({ kind: "index", index: Number(inner) }); continue; }
      const quoted = /^'(.*)'$|^"(.*)"$/.exec(inner);
      if (quoted) { tokens.push({ kind: "child", key: readName(quoted[1] ?? quoted[2]) }); continue; }
      const filter = /^@\.?([A-Za-z0-9_.-]+)\s*(==|!=|<=|>=|<|>)\s*(.+)$/.exec(inner);
      if (filter) {
        let raw = filter[3].trim();
        let value: unknown = raw;
        if (/^'.*'$/.test(raw) || /^".*"$/.test(raw)) value = raw.slice(1, -1);
        else if (raw === "true" || raw === "false") value = raw === "true";
        else if (raw === "null") value = null;
        else if (/^-?\d+(\.\d+)?([eE][+-]?\d+)?$/.test(raw)) value = Number(raw);
        else throw new Error("Unsupported filter value in JSONPath.");
        tokens.push({ kind: "filter", key: filter[1], op: filter[2], value });
        continue;
      }
      throw new Error("Unsupported JSONPath selector [" + inner + "].");
    }
    throw new Error("Unexpected character in JSONPath.");
  }
  return tokens;
}

function applyFilter(item: unknown, token: Extract<JsonPathToken, { kind: "filter" }>): boolean {
  let current: unknown = item;
  for (const part of token.key.split(".")) {
    if (typeof current !== "object" || current === null) return false;
    current = (current as Record<string, unknown>)[part];
  }
  const a = current, b = token.value;
  switch (token.op) {
    case "==": return a === b || JSON.stringify(a) === JSON.stringify(b);
    case "!=": return !(a === b || JSON.stringify(a) === JSON.stringify(b));
    case "<": return typeof a === "number" && typeof b === "number" ? a < b : String(a) < String(b);
    case "<=": return typeof a === "number" && typeof b === "number" ? a <= b : String(a) <= String(b);
    case ">": return typeof a === "number" && typeof b === "number" ? a > b : String(a) > String(b);
    case ">=": return typeof a === "number" && typeof b === "number" ? a >= b : String(a) >= String(b);
    default: return false;
  }
}

function descendants(value: unknown, key: string, out: unknown[]) {
  if (out.length >= MAX_RESULTS) return;
  if (Array.isArray(value)) {
    for (const item of value) descendants(item, key, out);
    if (key === "*") out.push(...value.slice(0, MAX_RESULTS - out.length));
  } else if (typeof value === "object" && value !== null) {
    const record = value as Record<string, unknown>;
    if (key === "*") {
      for (const child of Object.values(record)) { out.push(child); if (out.length >= MAX_RESULTS) return; }
    } else if (Object.hasOwn(record, key)) {
      out.push(record[key]);
      descendants(record[key], key, out);
    }
    for (const child of Object.values(record)) descendants(child, key, out);
  }
}

function evaluatePath(root: unknown, tokens: JsonPathToken[]): unknown[] {
  let current: unknown[] = [root];
  for (const token of tokens.slice(1)) {
    const next: unknown[] = [];
    for (const value of current) {
      if (next.length >= MAX_RESULTS) break;
      switch (token.kind) {
        case "child":
          if (typeof value === "object" && value !== null && !Array.isArray(value) && Object.hasOwn(value, token.key)) next.push((value as Record<string, unknown>)[token.key]);
          break;
        case "index":
          if (Array.isArray(value) && token.index >= -value.length && token.index < value.length) next.push(value[token.index < 0 ? value.length + token.index : token.index]);
          break;
        case "wildcard":
          if (Array.isArray(value)) next.push(...value);
          else if (typeof value === "object" && value !== null) next.push(...Object.values(value as Record<string, unknown>));
          break;
        case "descendant":
          descendants(value, token.key, next);
          break;
        case "filter":
          if (Array.isArray(value)) for (const item of value) if (applyFilter(item, token)) next.push(item);
          break;
      }
      if (next.length > MAX_RESULTS) next.length = MAX_RESULTS;
    }
    current = next;
  }
  return current;
}

export function queryJsonPath(dataSource: string, expression: string): { count: number; values: unknown[] } {
  const data = parseJsonBounded(dataSource);
  const tokens = parseJsonPath(expression);
  const values = evaluatePath(data, tokens);
  return { count: values.length, values: values.slice(0, MAX_RESULTS) };
}

/** RFC 6901 JSON Pointer resolution with ~0/~1 unescaping. */
export function resolveJsonPointer(dataSource: string, pointer: string): { found: boolean; value?: unknown } {
  if (dataSource.length > JSON_LIMIT) throw new Error("JSON input exceeds 1 MiB.");
  if (pointer !== "" && !pointer.startsWith("/")) throw new Error("A JSON Pointer must be empty or start with /.");
  let value: unknown = JSON.parse(dataSource);
  if (pointer === "") return { found: true, value };
  for (const raw of pointer.slice(1).split("/")) {
    const key = raw.replace(/~1/g, "/").replace(/~0/g, "~");
    if (Array.isArray(value)) {
      if (!/^0$|^[1-9]\d*$/.test(key) || Number(key) >= value.length) return { found: false };
      value = value[Number(key)];
    } else if (typeof value === "object" && value !== null) {
      if (!Object.hasOwn(value, key)) return { found: false };
      value = (value as Record<string, unknown>)[key];
    } else return { found: false };
  }
  return { found: true, value };
}
