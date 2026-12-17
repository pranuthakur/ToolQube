"use client";

import { useState } from "react";
import { UploadZone } from "@/components/upload-zone";
import { compareVersions, decodeBase64, decodeJwt, encodeBase64, formatJson, generateHash, HASH_LIMIT, SOURCE_LIMIT } from "@/lib/developer-formatting";
import { formatSourceInWorker } from "@/lib/format-source-client";
import { Actions, Field, Output, Select, ToolError, useOperation } from "./expansion-shared";

type Kind = "json" | "js" | "css" | "html" | "sql" | "base64" | "jwt" | "uuid" | "hash" | "semver";

function DeveloperTool({ kind }: { kind: Kind }) {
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
  return <form className="card grid gap-4 p-4 sm:p-6" onSubmit={(event) => { event.preventDefault(); void execute(); }}>
    {kind === "jwt" && <p className="text-sm text-[var(--desc)]">Decoding alone cannot verify a signature or establish token authenticity.</p>}
    {kind === "semver" && <p className="text-sm text-[var(--desc)]">Compares SemVer 2.0 prerelease precedence. Build metadata is ignored.</p>}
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
    {kind === "hash" && <p className="text-sm text-[var(--desc)]">SHA-1 is unsuitable for modern security-sensitive applications. Blank text produces the digest of zero bytes.</p>}
    <Actions label={kind === "uuid" || kind === "hash" ? "Generate" : kind === "semver" ? "Compare" : kind === "jwt" ? "Decode" : kind === "sql" || formatter ? (kind === "json" ? mode : "Format") : mode} busy={operation.busy} reset={reset} />
    <ToolError message={operation.error} />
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
