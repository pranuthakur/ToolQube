import { inputText } from "./mission-550-input";

export const SQL_DIALECTS = ["PostgreSQL", "SQLite", "MySQL"];
export const COLUMN_TYPES = ["INTEGER", "BIGINT", "TEXT", "VARCHAR(255)", "BOOLEAN", "DECIMAL(12,2)", "DATE", "TIMESTAMP"];
export type Column = { name: string; type: string; primary: boolean; nullable: boolean; unique: boolean; defaultKind: string; value: string };

export function createTable(dialect: string, table: string, columns: Column[]) {
  if (!SQL_DIALECTS.includes(dialect) || columns.length < 1 || columns.length > 64) throw new Error("Choose a dialect and 1–64 columns.");
  const marker = dialect === "MySQL" ? String.fromCharCode(96) : '"';
  function identifier(name: string) {
    if (!name.trim() || /[\u0000-\u001f\u007f]/.test(name) || new TextEncoder().encode(name).length > 63) throw new Error("Use an identifier of 1–63 UTF-8 bytes without control characters.");
    return marker + name.replaceAll(marker, marker + marker) + marker;
  }
  const keys: string[] = [];
  const names = new Set<string>();
  const definitions = columns.map((column) => {
    const name = identifier(column.name);
    if (names.has(column.name.toLowerCase())) throw new Error("Column names must be unique.");
    names.add(column.name.toLowerCase());
    if (!COLUMN_TYPES.includes(column.type)) throw new Error("Choose a supported column type.");
    if (column.primary) keys.push(name);
    const required = column.primary || !column.nullable;
    let value = "";
    switch (column.defaultKind) {
      case "None": break;
      case "NULL": if (required) throw new Error("Required columns cannot default to NULL."); value = "NULL"; break;
      case "Number":
        if (!/^-?\d+(?:\.\d+)?$/.test(column.value) || column.value.length > 32) throw new Error("Enter a plain numeric literal.");
        if (column.type === "DECIMAL(12,2)") {
          if (!/^-?\d{1,10}(?:\.\d{1,2})?$/.test(column.value)) throw new Error("DECIMAL(12,2) supports ten whole digits and two decimal places.");
        } else if (column.type === "INTEGER" || column.type === "BIGINT") {
          if (!/^-?\d+$/.test(column.value)) throw new Error("Integer columns require whole-number defaults.");
          const value = BigInt(column.value);
          const wide = column.type === "BIGINT" || dialect === "SQLite";
          const max = BigInt(wide ? "9223372036854775807" : "2147483647");
          if (value < -max - BigInt(1) || value > max) throw new Error("The integer default is outside the column range.");
        } else throw new Error("Choose a numeric column type for a number default.");
        value = column.value;
        break;
      case "Boolean":
        if (column.type !== "BOOLEAN") throw new Error("Choose a BOOLEAN column for a boolean default.");
        if (!/^(true|false)$/i.test(column.value)) throw new Error("Enter true or false.");
        value = column.value.toUpperCase();
        break;
      case "Text":
        if (column.value.length > 512 || /[\u0000-\u001f\\]/.test(column.value)) throw new Error("Text defaults are limited to 512 characters without backslashes or control characters.");
        if (dialect === "MySQL" && column.type === "TEXT") throw new Error("Use VARCHAR for a literal MySQL text default.");
        if (column.type === "DATE" || column.type === "TIMESTAMP") {
          const date = column.value.slice(0, 10);
          const parsed = new Date(date + "T00:00:00Z");
          const pattern = column.type === "DATE" ? /^[1-9]\d{3}-\d\d-\d\d$/ : /^[1-9]\d{3}-\d\d-\d\d (?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d$/;
          if (!pattern.test(column.value) || !Number.isFinite(parsed.valueOf()) || parsed.toISOString().slice(0, 10) !== date) {
            throw new Error("Use YYYY-MM-DD for DATE or YYYY-MM-DD HH:MM:SS for TIMESTAMP.");
          }
        } else if (column.type === "VARCHAR(255)") {
          if ([...column.value].length > 255) throw new Error("VARCHAR(255) supports up to 255 characters.");
        } else if (column.type !== "TEXT") throw new Error("Choose a text or date/time column for a text default.");
        value = "'" + column.value.replaceAll("'", "''") + "'";
        break;
      default: throw new Error("Choose a supported default type.");
    }
    return name + " " + column.type + (required ? " NOT NULL" : "") + (column.unique ? " UNIQUE" : "") + (value ? " DEFAULT " + value : "");
  });
  if (keys.length) definitions.push("PRIMARY KEY (" + keys.join(", ") + ")");
  return "CREATE TABLE " + identifier(table) + " (\n  " + definitions.join(",\n  ") + "\n);";
}

// Scope is a portable SELECT subset with ordinary comparison predicates.
// A full match is required so literals in identifier or structural positions stay untouched.
export function parameterizeQuery(source: string, style: string) {
  inputText(source, 8192);
  if (!["?", "$1", ":p1"].includes(style)) throw new Error("Choose a placeholder style.");
  const lexer = /\s+|'(?:[^'\\\r\n]|'')*'|"(?:[^"\r\n]|"")*"|[A-Za-z_][A-Za-z_0-9]*|-?\d+(?:\.\d+)?|<>|!=|<=|>=|[=<>.,;*]/gy;
  const tokens: { text: string; start: number; end: number }[] = [];
  while (lexer.lastIndex < source.length) {
    const token = lexer.exec(source);
    if (!token) throw new Error("Unsupported SQL token.");
    if (!/^\s/.test(token[0])) tokens.push({ text: token[0], start: token.index, end: lexer.lastIndex });
  }
  let index = 0;
  const peek = () => tokens[index]?.text.toUpperCase();
  const consume = (value: string) => peek() === value ? (index++, true) : false;
  const unsupported = () => { throw new Error("Use SELECT columns FROM table WHERE column operator literal, with optional AND/OR comparisons."); };
  const reserved = new Set(["SELECT", "FROM", "WHERE", "AND", "OR", "NULL", "TRUE", "FALSE", "AS", "ORDER", "GROUP", "LIMIT", "JOIN", "UNION", "NOT", "IS", "IN"]);
  const identifier = () => {
    const token = tokens[index++]?.text ?? "";
    if (!(/^"(?:[^"]|"")+"$/.test(token) || (/^[A-Za-z_]\w*$/.test(token) && !reserved.has(token.toUpperCase())))) unsupported();
    if (consume(".")) {
      const name = tokens[index++]?.text ?? "";
      if (!(/^"(?:[^"]|"")+"$/.test(name) || (/^[A-Za-z_]\w*$/.test(name) && !reserved.has(name.toUpperCase())))) unsupported();
    }
  };
  if (!consume("SELECT")) unsupported();
  if (!consume("*")) do { identifier(); } while (consume(","));
  if (!consume("FROM")) unsupported();
  identifier();
  if (!consume("WHERE")) unsupported();
  const parameters: { type: string; value: string | number }[] = [];
  const fragments: string[] = [];
  let cursor = 0;
  do {
    identifier();
    if (!/^(?:=|<>|!=|<|>|<=|>=)$/.test(tokens[index++]?.text ?? "")) unsupported();
    const literal = tokens[index++];
    if (!literal) unsupported();
    const text = literal.text;
    if (text.startsWith("'")) parameters.push({ type: "text", value: text.slice(1, -1).replaceAll("''", "'") });
    else if (/^-?\d+(?:\.\d+)?$/.test(text)) parameters.push({ type: text.includes(".") ? "decimal" : "integer", value: text });
    else unsupported();
    const placeholder = style === "?" ? "?" : style === "$1" ? "$" + parameters.length : ":p" + parameters.length;
    fragments.push(source.slice(cursor, literal.start), placeholder);
    cursor = literal.end;
  } while (consume("AND") || consume("OR"));
  consume(";");
  if (index !== tokens.length) unsupported();
  fragments.push(source.slice(cursor));
  return { query: fragments.join(""), parameters };
}
