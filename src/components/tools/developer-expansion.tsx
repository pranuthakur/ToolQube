"use client";

import { useState, type ReactNode } from "react";
import { UploadZone } from "@/components/upload-zone";
import { compareVersions, decodeBase64, decodeJwt, encodeBase64, formatJson, generateHash, HASH_LIMIT, SOURCE_LIMIT } from "@/lib/developer-formatting";
import { formatSourceInWorker } from "@/lib/format-source-client";
import { Actions, Field, Output, Select, ToolError, useOperation } from "./expansion-shared";
import { Alert, EmptyState, InputGuidance, parseJsonSafely } from "./guidance";

type Kind = "json" | "js" | "css" | "html" | "sql" | "base64" | "jwt" | "uuid" | "hash" | "semver";

const KIND_GUIDANCE: Record<Kind, { text: string; example?: string }> = {
  json: {
    text: "Paste JSON to format, minify or validate. The input must be one JSON value; comments and trailing commas are not valid JSON.",
    example: '{"name":"Ada","tags":["developer","tool"]}',
  },
  js: {
    text: "Paste JavaScript to format with Prettier's Babel parser. Unsupported syntax or a parse error will be shown; formatting is local.",
    example: "const x={a:1,b:[2,3]};console.log(x);",
  },
  css: {
    text: "Paste CSS to format with the PostCSS parser. Unsupported at-rules or syntax errors will be shown.",
    example: ".card{color:#fff;padding:1rem;}",
  },
  html: {
    text: "Paste HTML to format with the HTML parser. Scripts and styles are formatted as authored; no network requests are made.",
    example: "<div><p>Hello</p><ul><li>One</li></ul></div>",
  },
  sql: {
    text: "Paste a SQL statement and choose a dialect. The formatter supports SQL, PostgreSQL, MySQL and SQLite.",
    example: "select id,name from users where active = 1;",
  },
  base64: {
    text: "Encode text to Base64 or decode Base64 back to UTF-8. Standard uses + and /; URL-safe uses - and _ and omits padding.",
    example: "SGVsbG8sIFdvcmxk",
  },
  jwt: {
    text: "Decode a compact three-part JWT (header.payload.signature). Decoding does not verify the signature or establish authenticity.",
    example: "eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJhZGEifQ.signature",
  },
  uuid: {
    text: "Generate cryptographically random UUIDv4 values. Each value is unique with negligible collision risk; choose 1–1,000 per run.",
  },
  hash: {
    text: "Hash text or a file locally with SHA-1, SHA-256, SHA-384 or SHA-512. Files are limited to 32 MiB. SHA-1 is unsuitable for new security-sensitive use.",
  },
  semver: {
    text: "Compare two Semantic Versioning 2.0 versions. Build metadata after + is ignored; prerelease identifiers follow SemVer precedence.",
    example: "1.2.3 vs 1.10.0",
  },
};

function jwtIssue(token: string): string {
  if (!token) return "JWT input is required.";
  const parts = token.split(".");
  if (parts.length !== 3) return `Expected a three-part compact JWT (header.payload.signature), but found ${parts.length} part${parts.length === 1 ? "" : "s"}.`;
  try {
    const decode = (part: string, label: string) => {
      if (part.includes("=")) throw new Error(`${label} must be unpadded Base64url.`);
      const json = decodeBase64(part, true);
      const value = JSON.parse(json);
      if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error(`${label} must contain a JSON object.`);
      return value;
    };
    decode(parts[0], "Header");
    decode(parts[1], "Payload");
    return "";
  } catch (error) {
    return `Invalid JWT: ${error instanceof Error ? error.message : String(error)}.`;
  }
}

function base64Issue(value: string, urlSafe: boolean): string {
  if (!value) return "Base64 input is required.";
  const alphabet = urlSafe ? /^[A-Za-z0-9_-]+={0,2}$/ : /^[A-Za-z0-9+/]+={0,2}$/;
  if (!alphabet.test(value)) {
    const index = [...value].findIndex((char) => !/[A-Za-z0-9+/_=|-]/.test(char) && !(urlSafe && /[-_]/.test(char)));
    return `Invalid Base64 character at position ${index + 1}. Use only ${urlSafe ? "A–Z, a–z, 0–9, - and _" : "A–Z, a–z, 0–9, + and /"}${value.includes("=") ? " with correct = padding" : ""}.`;
  }
  if (value.length % 4 === 1) return "Base64 length cannot be 1 more than a multiple of 4; check the input and padding.";
  if (value.includes("=") && value.length % 4 !== 0) return "Base64 padding (=) must make the total length a multiple of 4.";
  try {
    decodeBase64(value, urlSafe);
    return "";
  } catch (error) {
    return `Invalid Base64: ${error instanceof Error ? error.message : String(error)}`;
  }
}

function semverIssue(left: string, right: string): string {
  try {
    compareVersions(left, right);
    return "";
  } catch (error) {
    return `Invalid SemVer 2.0 version: ${error instanceof Error ? error.message : String(error)} Use MAJOR.MINOR.PATCH, for example 1.2.3, with an optional -prerelease and/or +build.`;
  }
}

export function DeveloperTool({ kind }: { kind: Kind }) {
  const [source, setSource] = useState("");
  const [target, setTarget] = useState("");
  const [indent, setIndent] = useState("2");
  const [dialect, setDialect] = useState("sql");
  const [casing, setCasing] = useState(kind === "uuid" ? "lower" : "upper");
  const [mode, setMode] = useState(kind === "json" ? "Format" : "Encode");
  const [variant, setVariant] = useState("Standard");
  const [algorithm, setAlgorithm] = useState("SHA-256");
  const [file, setFile] = useState<File | null>(null);
  const [count, setCount] = useState("1");
  const operation = useOperation<string>();
  const formatter = ["json", "js", "css", "html", "sql"].includes(kind);
  const filename = formatter && mode !== "Validate" ? "formatted." + kind : kind === "uuid" ? "uuids.txt" : undefined;
  const reset = () => {
    operation.reset(); setSource(""); setTarget(""); setFile(null); setCount("1"); setIndent("2");
    setDialect("sql"); setCasing(kind === "uuid" ? "lower" : "upper"); setMode(kind === "json" ? "Format" : "Encode");
    setVariant("Standard"); setAlgorithm("SHA-256");
  };
  const jsonCheck = kind === "json" && source.trim() ? parseJsonSafely(source) : null;
  const jsonError = jsonCheck && !jsonCheck.ok ? jsonCheck.error : "";
  const base64Error = kind === "base64" && mode === "Decode" && source.trim() ? base64Issue(source.trim(), variant === "URL-safe") : "";
  const jwtError = kind === "jwt" && source.trim() ? jwtIssue(source.trim()) : "";
  const semverError = kind === "semver" && (source.trim() || target.trim()) ? semverIssue(source.trim(), target.trim()) : "";
  const fieldError = jsonError || base64Error || jwtError || semverError;
  const guidance = KIND_GUIDANCE[kind];
  function execute() {
    return operation.run(async (signal) => {
      if (kind === "uuid") {
        const size = Number(count);
        if (!Number.isInteger(size) || size < 1 || size > 1000) throw new Error("Choose between 1 and 1,000 UUIDs.");
        return Array.from({ length: size }, () => casing === "upper" ? crypto.randomUUID().toUpperCase() : crypto.randomUUID()).join("\n");
      }
      if (kind === "hash") {
        if (file && file.size > HASH_LIMIT) throw new Error("Choose a file up to 32 MiB.");
        return generateHash(algorithm, file ? await file.arrayBuffer() : new TextEncoder().encode(source).buffer);
      }
      if (!(kind === "base64" && mode === "Encode" ? source : source.trim())) throw new Error("Enter input to continue.");
      if (source.length > SOURCE_LIMIT) throw new Error("Input exceeds 32,768 characters.");
      if (kind === "json") {
        const parsed = parseJsonSafely(source);
        if (!parsed.ok) throw new Error(parsed.error);
        const output = formatJson(source, mode === "Format" ? Number(indent) : 0);
        return mode === "Validate" ? "Valid JSON" : output;
      }
      if (kind === "base64") return mode === "Encode" ? encodeBase64(source, variant === "URL-safe") : decodeBase64(source.trim(), variant === "URL-safe");
      if (kind === "jwt") return decodeJwt(source.trim());
      if (kind === "semver") {
        const order = compareVersions(source.trim(), target.trim());
        return order === 0 ? "Equal precedence" : order < 0 ? "First version precedes second" : "First version follows second";
      }
      return formatSourceInWorker(signal, kind, source, Number(indent), dialect, casing);
    });
  }
  const actions: ReactNode = <Actions label={kind === "uuid" || kind === "hash" ? "Generate" : kind === "semver" ? "Compare" : kind === "jwt" ? "Decode" : kind === "sql" || formatter ? (kind === "json" ? mode : "Format") : mode} busy={operation.busy} reset={reset} />;
  return <form className="card grid gap-4 p-4 sm:p-6" onSubmit={(event) => { event.preventDefault(); void execute(); }}>
    <InputGuidance>{guidance.text}{guidance.example ? ` Example: ${guidance.example}` : ""}</InputGuidance>
    {kind === "jwt" && <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-sm text-amber-800 dark:text-amber-300"><strong>Decoding is not verification.</strong> A JWT signature proves integrity only when verified with the expected key. This tool decodes and displays claims; it does not authenticate the token.</div>}
    {kind === "semver" && <InputGuidance>Use SemVer 2.0: MAJOR.MINOR.PATCH, an optional -prerelease, and an ignored +build suffix. Example: 1.2.3-beta.1 vs 1.2.3.</InputGuidance>}
    {kind === "json" && source.trim() && !jsonCheck?.ok && <Alert tone="error" title="Invalid JSON">{jsonError}</Alert>}
    {kind === "jwt" && source.trim() && jwtError && <Alert tone="error" title="Invalid JWT">{jwtError}</Alert>}
    {kind === "base64" && mode === "Decode" && source.trim() && base64Error && <Alert tone="error" title="Invalid Base64">{base64Error}</Alert>}
    {kind === "semver" && (source.trim() || target.trim()) && semverError && <Alert tone="error" title="Invalid Semantic Version">{semverError}</Alert>}
    {kind === "hash" && <p className="text-sm text-[var(--desc)]">SHA-1 is unsuitable for modern security-sensitive applications. Blank text produces the digest of zero bytes. Files are limited to 32 MiB.</p>}
    {kind !== "uuid" && <Field label={kind === "semver" ? "First version" : kind === "jwt" ? "JWT" : "Input"}>
      <textarea className="input w-full font-mono" rows={kind === "semver" || kind === "jwt" ? 2 : 8}
        maxLength={kind === "semver" ? 256 : SOURCE_LIMIT} spellCheck={false} autoComplete="off" value={source} onChange={(event) => { operation.reset(); setFile(null); setSource(event.target.value); }} />
    </Field>}
    {kind === "semver" && <Field label="Second version"><input className="input w-full" maxLength={256} value={target} onChange={(event) => { operation.reset(); setTarget(event.target.value); }} /></Field>}
    {kind === "hash" && <UploadZone accept={{}} multiple={false} autoSavePdf={false} onFiles={([next]) => { operation.reset(); setFile(next); }} title="Drop a file to hash" subtitle="Any file type, up to 32 MiB" />}
    {file && <p className="break-all text-sm">Hashing {file.name}</p>}
    <div className="grid gap-3 sm:grid-cols-2">
      {(kind === "json" || kind === "base64") && <Select label="Operation" value={mode} choices={kind === "json" ? ["Format", "Minify", "Validate"] : ["Encode", "Decode"]} change={(value) => { operation.reset(); setMode(value); }} />}
      {formatter && (kind !== "json" || mode === "Format") && <Select label="Indentation (spaces)" value={indent} choices={["2", "4", "8"]} change={(value) => { operation.reset(); setIndent(value); }} />}
      {kind === "sql" && <Select label="SQL dialect" value={dialect} choices={["sql", "postgresql", "mysql", "sqlite"]} change={(value) => { operation.reset(); setDialect(value); }} />}
      {(kind === "sql" || kind === "uuid") && <Select label={kind === "sql" ? "Keyword casing" : "Letter casing"} value={casing} choices={kind === "sql" ? ["upper", "lower", "preserve"] : ["lower", "upper"]} change={(value) => { operation.reset(); setCasing(value); }} />}
      {kind === "base64" && <Select label="Alphabet" value={variant} choices={["Standard", "URL-safe"]} change={(value) => { operation.reset(); setVariant(value); }} />}
      {kind === "uuid" && <Field label="UUID count"><input className="input w-full" type="number" min="1" max="1000" value={count} onChange={(event) => { operation.reset(); setCount(event.target.value); }} /></Field>}
      {kind === "hash" && <Select label="Algorithm" value={algorithm} choices={["SHA-256", "SHA-384", "SHA-512", "SHA-1"]} change={(value) => { operation.reset(); setAlgorithm(value); }} />}
    </div>
    {kind !== "hash" && kind !== "json" && kind !== "uuid" && !source.trim() && <EmptyState title="Enter input to continue" text="The input is empty. Provide the text, token or version required by this tool." />}
    {actions}
    {!fieldError && <ToolError message={operation.error} />}
    {operation.result !== null && <Output value={operation.result} filename={filename} />}
  </form>;
}

export const JsonFormatter = () => <DeveloperTool kind="json" />;
export const JavaScriptBeautifier = () => <DeveloperTool kind="js" />;
export const CssBeautifier = () => <DeveloperTool kind="css" />;
export const HtmlBeautifier = () => <DeveloperTool kind="html" />;
export const SqlFormatter = () => <DeveloperTool kind="sql" />;
export const Base64Codec = () => <DeveloperTool kind="base64" />;
export const JwtDecoder = () => <DeveloperTool kind="jwt" />;
export const UuidGenerator = () => <DeveloperTool kind="uuid" />;
export const HashGenerator = () => <DeveloperTool kind="hash" />;
export const SemverComparator = () => <DeveloperTool kind="semver" />;