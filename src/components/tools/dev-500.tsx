"use client";

import { useState } from "react";
import { ResultCard } from "@/components/result-card";
import { SOURCE_LIMIT } from "@/lib/developer-formatting";
import { formatXml, formatYaml, minifyCss, minifyHtml, minifyJavaScript, type MinifyResult } from "@/lib/dev-500-format";
import {
  buildCommitMessage, buildGitignore, buildHttpRequest, COMMIT_TYPES, compareJsonDocuments,
  GITIGNORE_TEMPLATES, jsonToJsonSchema, jsonToTypescript, parseCurlCommand,
  type RequestHeader, type RequestSpec,
} from "@/lib/dev-500-tools";
import { Actions, Copy, Field, Output, Select, ToolError, useOperation } from "./expansion-shared";

function SourceArea({ label, value, change, rows = 9 }: { label: string; value: string; change: (v: string) => void; rows?: number }) {
  return <Field label={label}><textarea className="input w-full font-mono" rows={rows} spellCheck={false} maxLength={SOURCE_LIMIT}
    value={value} onChange={(event) => change(event.target.value)} /></Field>;
}

function MinifyStats({ result }: { result: MinifyResult }) {
  return <p className="text-sm tabular-nums text-[var(--desc)]">
    {result.originalBytes.toLocaleString()} → {result.outputBytes.toLocaleString()} bytes · {result.savedPercent}% smaller
  </p>;
}

/* Shared minifier shell for JavaScript, CSS and HTML. */
function Minifier({ kind }: { kind: "js" | "css" | "html" }) {
  const [source, setSource] = useState("");
  const [keepComments, setKeepComments] = useState(false);
  const operation = useOperation<MinifyResult>();
  const filename = { js: "minified.js", css: "minified.css", html: "minified.html" }[kind];
  return <form className="card grid gap-4 p-4 sm:p-6" onSubmit={(event) => {
    event.preventDefault();
    void operation.run(async () => {
      if (kind === "js") return minifyJavaScript(source, keepComments);
      if (kind === "css") return minifyCss(source);
      return minifyHtml(source, !keepComments);
    });
  }}>
    <SourceArea label={kind === "js" ? "JavaScript source" : kind === "css" ? "CSS source" : "HTML source"} value={source} change={(v) => { operation.reset(); setSource(v); }} />
    <div className="flex flex-wrap gap-4 text-sm">
      {kind === "js" && <label className="flex items-center gap-2"><input type="checkbox" checked={keepComments} onChange={(e) => { operation.reset(); setKeepComments(e.target.checked); }} /> Keep license/preserve comments</label>}
      {kind === "html" && <label className="flex items-center gap-2"><input type="checkbox" checked={keepComments} onChange={(e) => { operation.reset(); setKeepComments(e.target.checked); }} /> Keep HTML comments</label>}
      {kind === "css" && <p className="text-[var(--desc)]">Comments are removed during minification.</p>}
    </div>
    <p className="text-sm text-[var(--desc)]">
      {kind === "js" ? "Parsed and minified with Terser — semantics are preserved and the code is never executed."
        : kind === "css" ? "Parsed with css-tree and regenerated without decorative whitespace."
        : "Whitespace is collapsed conservatively; pre/textarea/script/style content is preserved and markup is never rendered."}
    </p>
    <Actions label={"Minify " + kind.toUpperCase()} busy={operation.busy} reset={() => { operation.reset(); setSource(""); setKeepComments(false); }} />
    <ToolError message={operation.error} />
    {operation.result && <>
      <MinifyStats result={operation.result} />
      <Output value={operation.result.output} filename={filename} />
    </>}
  </form>;
}
export const JavascriptMinifier = () => <Minifier kind="js" />;
export const CssMinifier = () => <Minifier kind="css" />;
export const HtmlMinifier = () => <Minifier kind="html" />;

/* XML / YAML formatters share a shell. */
function MarkupFormatter({ kind }: { kind: "xml" | "yaml" }) {
  const [source, setSource] = useState("");
  const [indent, setIndent] = useState("2");
  const operation = useOperation<string>();
  const filename = kind === "xml" ? "formatted.xml" : "formatted.yaml";
  return <form className="card grid gap-4 p-4 sm:p-6" onSubmit={(event) => {
    event.preventDefault();
    void operation.run(async () => {
      const result = kind === "xml" ? await formatXml(source, Number(indent)) : await formatYaml(source, Number(indent));
      return result.output;
    });
  }}>
    <SourceArea label={kind === "xml" ? "XML source" : "YAML source"} value={source} change={(v) => { operation.reset(); setSource(v); }} rows={10} />
    <Field label="Indent (spaces)"><input className="input w-full" type="number" min="1" max="8" step="1" value={indent}
      onChange={(e) => { operation.reset(); setIndent(e.target.value); }} /></Field>
    <p className="text-sm text-[var(--desc)]">
      {kind === "xml"
        ? "Validated and formatted locally. DTDs and external entities are rejected; nothing is fetched."
        : "Parsed with safe YAML limits: unique keys enforced, aliases capped at 100, input bounded."}
    </p>
    <Actions label={"Format " + kind.toUpperCase()} busy={operation.busy} reset={() => { operation.reset(); setSource(""); setIndent("2"); }} />
    <ToolError message={operation.error} />
    {operation.result && <Output value={operation.result} filename={filename} />}
  </form>;
}
export const XmlFormatter = () => <MarkupFormatter kind="xml" />;
export const YamlFormatter = () => <MarkupFormatter kind="yaml" />;

/* JSON Diff */
export function JsonDiff() {
  const [left, setLeft] = useState("");
  const [right, setRight] = useState("");
  const operation = useOperation<{ report: string; json: string }>();
  return <form className="card grid gap-4 p-4 sm:p-6" onSubmit={(event) => {
    event.preventDefault();
    void operation.run(() => {
      const result = compareJsonDocuments(left, right);
      return { report: result.report, json: result.report.slice(result.report.indexOf("JSON report:") + 13).trim() };
    });
  }}>
    <div className="grid gap-3 sm:grid-cols-2">
      <SourceArea label="Document A" value={left} change={(v) => { operation.reset(); setLeft(v); }} />
      <SourceArea label="Document B" value={right} change={(v) => { operation.reset(); setRight(v); }} />
    </div>
    <p className="text-sm text-[var(--desc)]">Structural comparison — object key order is ignored, arrays compare by index, and large integers keep full precision. Distinct from the plain-text diff tool.</p>
    <Actions label="Compare JSON" busy={operation.busy} reset={() => { operation.reset(); setLeft(""); setRight(""); }} />
    <ToolError message={operation.error} />
    {operation.result && <>
      <Output value={operation.result.report} />
      <ResultCard blob={new Blob([operation.result.json], { type: "application/json" })} filename="json-diff-report.json" />
    </>}
  </form>;
}

/* JSON → TypeScript */
export function JsonToTypescript() {
  const [source, setSource] = useState("");
  const [root, setRoot] = useState("Root");
  const [nullable, setNullable] = useState(false);
  const operation = useOperation<string>();
  return <form className="card grid gap-4 p-4 sm:p-6" onSubmit={(event) => {
    event.preventDefault();
    void operation.run(() => jsonToTypescript(source, root, nullable));
  }}>
    <SourceArea label="JSON sample" value={source} change={(v) => { operation.reset(); setSource(v); }} />
    <div className="grid gap-3 sm:grid-cols-2">
      <Field label="Root interface name"><input className="input w-full font-mono" maxLength={64} value={root}
        onChange={(e) => { operation.reset(); setRoot(e.target.value); }} /></Field>
      <label className="flex items-end gap-2 pb-2 text-sm"><input type="checkbox" checked={nullable} onChange={(e) => { operation.reset(); setNullable(e.target.checked); }} /> Emit explicit null unions</label>
    </div>
    <p className="text-sm text-[var(--desc)]">Types are inferred from the sample — optional fields, unions and formats cannot be detected from a single example. Review before use.</p>
    <Actions label="Generate TypeScript" busy={operation.busy} reset={() => { operation.reset(); setSource(""); setRoot("Root"); setNullable(false); }} />
    <ToolError message={operation.error} />
    {operation.result && <Output value={operation.result} filename="types.ts" />}
  </form>;
}

/* JSON → JSON Schema */
export function JsonSchemaGenerator() {
  const [source, setSource] = useState("");
  const [required, setRequired] = useState("all");
  const operation = useOperation<string>();
  return <form className="card grid gap-4 p-4 sm:p-6" onSubmit={(event) => {
    event.preventDefault();
    void operation.run(() => jsonToJsonSchema(source, { required: required as "all" | "none" | "nonNull" }));
  }}>
    <SourceArea label="JSON sample" value={source} change={(v) => { operation.reset(); setSource(v); }} />
    <Select label="Required properties" value={required} choices={["all", "nonNull", "none"]} change={(v) => { operation.reset(); setRequired(v); }} />
    <p className="text-sm text-[var(--desc)]">Infers a Draft 2020-12 schema from the example. Array items are merged from up to five samples; mixed types become anyOf.</p>
    <Actions label="Generate schema" busy={operation.busy} reset={() => { operation.reset(); setSource(""); setRequired("all"); }} />
    <ToolError message={operation.error} />
    {operation.result && <Output value={operation.result} filename="schema.json" />}
  </form>;
}

/* HTTP Request Builder */
function KeyValueEditor({ label, rows, change }: { label: string; rows: RequestHeader[]; change: (rows: RequestHeader[]) => void }) {
  return <fieldset className="grid gap-2">
    <legend className="font-semibold">{label}</legend>
    {rows.map((row, index) => <div className="flex gap-2" key={index}>
      <input className="input w-full font-mono" aria-label={label + " " + (index + 1) + " name"} placeholder="Name" value={row.name}
        onChange={(e) => change(rows.map((r, i) => i === index ? { ...r, name: e.target.value } : r))} />
      <input className="input w-full font-mono" aria-label={label + " " + (index + 1) + " value"} placeholder="Value" value={row.value}
        onChange={(e) => change(rows.map((r, i) => i === index ? { ...r, value: e.target.value } : r))} />
      <button type="button" className="btn btn-soft px-3" aria-label={"Remove " + label + " " + (index + 1)} onClick={() => change(rows.filter((_, i) => i !== index))}>×</button>
    </div>)}
    <button type="button" className="btn btn-soft justify-self-start px-3 py-1.5 text-sm" onClick={() => change([...rows, { name: "", value: "" }])}>Add row</button>
  </fieldset>;
}

export function HttpRequestBuilder() {
  const [spec, setSpec] = useState<RequestSpec>({ method: "GET", url: "", headers: [], query: [], body: "", bodyType: "none" });
  const operation = useOperation<{ display: string; curl: string; warnings: string[] }>();
  const set = (patch: Partial<RequestSpec>) => { operation.reset(); setSpec({ ...spec, ...patch }); };
  return <form className="card grid gap-4 p-4 sm:p-6" onSubmit={(event) => {
    event.preventDefault();
    void operation.run(() => buildHttpRequest(spec));
  }}>
    <div className="grid gap-3 sm:grid-cols-[10rem_1fr]">
      <Select label="Method" value={spec.method} choices={["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE", "OPTIONS", "TRACE"]} change={(v) => set({ method: v })} />
      <Field label="URL"><input className="input w-full font-mono" spellCheck={false} placeholder="https://api.example.com/path" value={spec.url}
        onChange={(e) => set({ url: e.target.value })} /></Field>
    </div>
    <KeyValueEditor label="Query parameters" rows={spec.query} change={(rows: RequestHeader[]) => set({ query: rows })} />
    <KeyValueEditor label="Headers" rows={spec.headers} change={(rows: RequestHeader[]) => set({ headers: rows })} />
    <Select label="Body type" value={spec.bodyType} choices={["none", "json", "text", "form"]} change={(v) => set({ bodyType: v as RequestSpec["bodyType"] })} />
    {spec.bodyType !== "none" && <SourceArea label="Body" value={spec.body} change={(v) => set({ body: v })} rows={5} />}
    <p className="text-sm text-[var(--desc)]">Builds a request representation and equivalent cURL command only — nothing is sent. Authorization and cookie values stay in page memory; avoid pasting secrets you do not control.</p>
    <Actions label="Build request" busy={operation.busy} reset={() => { operation.reset(); setSpec({ method: "GET", url: "", headers: [], query: [], body: "", bodyType: "none" }); }} />
    <ToolError message={operation.error} />
    {operation.result && <>
      {operation.result.warnings.map((w, i) => <p key={i} className="text-sm font-semibold text-amber-600">{w}</p>)}
      <Field label="Request"><pre aria-label="Request preview" className="max-h-64 overflow-auto whitespace-pre-wrap break-all rounded-xl bg-[var(--elevated)] p-4 font-mono text-sm">{operation.result.display}</pre></Field>
      <Field label="cURL command"><pre aria-label="cURL command" className="max-h-64 overflow-auto whitespace-pre-wrap break-all rounded-xl bg-[var(--elevated)] p-4 font-mono text-sm">{operation.result.curl}</pre></Field>
      <Copy value={operation.result.curl} label="Copy cURL" />
    </>}
  </form>;
}

/* cURL parser */
export function CurlParser() {
  const [command, setCommand] = useState("");
  const operation = useOperation<ReturnType<typeof parseCurlCommand>>();
  return <form className="card grid gap-4 p-4 sm:p-6" onSubmit={(event) => {
    event.preventDefault();
    void operation.run(() => parseCurlCommand(command));
  }}>
    <SourceArea label="cURL command" value={command} change={(v) => { operation.reset(); setCommand(v); }} rows={6} />
    <p className="text-sm text-[var(--desc)]">Parses common flags (-X, -H, -d/--data*, -u, -A, -e, -o, -I, -L, -k, -s, -v, -G, --url, -F). The command is never executed; sensitive header values are masked.</p>
    <Actions label="Parse command" busy={operation.busy} reset={() => { operation.reset(); setCommand(""); }} />
    <ToolError message={operation.error} />
    {operation.result && <>
      {operation.result.errors.map((e, i) => <p key={i} className="text-sm font-semibold text-red-600">{e}</p>)}
      {operation.result.unsupported.length > 0 && <p className="text-sm text-[var(--desc)]">Unsupported flags ignored: {operation.result.unsupported.join(", ")}</p>}
      <pre aria-label="Parsed request" className="max-h-96 overflow-auto whitespace-pre-wrap break-all rounded-xl bg-[var(--elevated)] p-4 font-mono text-sm">{JSON.stringify({
        method: operation.result.method, url: operation.result.url,
        headers: operation.result.headers, data: operation.result.data || undefined,
        flags: operation.result.flags,
      }, null, 2)}</pre>
      <ResultCard blob={new Blob([JSON.stringify(operation.result, null, 2)], { type: "application/json" })} filename="curl-parsed.json" />
    </>}
  </form>;
}

/* .gitignore generator */
export function GitignoreGenerator() {
  const [selected, setSelected] = useState<string[]>(["node", "env"]);
  const [custom, setCustom] = useState("");
  const operation = useOperation<{ content: string; count: number }>();
  const groups = [...new Set(GITIGNORE_TEMPLATES.map((t) => t.group))];
  const toggle = (id: string) => {
    operation.reset();
    setSelected(selected.includes(id) ? selected.filter((s) => s !== id) : [...selected, id]);
  };
  return <form className="card grid gap-4 p-4 sm:p-6" onSubmit={(event) => {
    event.preventDefault();
    void operation.run(() => buildGitignore(selected, custom));
  }}>
    {groups.map((group) => <fieldset key={group} className="grid gap-2">
      <legend className="font-semibold">{group}</legend>
      <div className="flex flex-wrap gap-2">
        {GITIGNORE_TEMPLATES.filter((t) => t.group === group).map((t) =>
          <label key={t.id} className="flex items-center gap-1.5 rounded-lg border border-[var(--line)] px-2.5 py-1.5 text-sm">
            <input type="checkbox" checked={selected.includes(t.id)} onChange={() => toggle(t.id)} />{t.label}
          </label>)}
      </div>
    </fieldset>)}
    <SourceArea label="Custom patterns (one per line)" value={custom} change={(v) => { operation.reset(); setCustom(v); }} rows={4} />
    <p className="text-sm text-[var(--desc)]">Bundled templates — no remote fetching. Duplicate entries are removed automatically.</p>
    <Actions label="Generate .gitignore" busy={operation.busy} reset={() => { operation.reset(); setSelected(["node", "env"]); setCustom(""); }} />
    <ToolError message={operation.error} />
    {operation.result && <>
      <p className="text-sm text-[var(--desc)]">{operation.result.count} ignore patterns</p>
      <Output value={operation.result.content} filename=".gitignore" />
    </>}
  </form>;
}

/* Git commit message builder (replaces Chmod Command Builder — see docs) */
export function GitCommitBuilder() {
  const [type, setType] = useState("feat");
  const [scope, setScope] = useState("");
  const [description, setDescription] = useState("");
  const [body, setBody] = useState("");
  const [breaking, setBreaking] = useState(false);
  const operation = useOperation<{ message: string; issues: string[] }>();
  return <form className="card grid gap-4 p-4 sm:p-6" onSubmit={(event) => {
    event.preventDefault();
    void operation.run(() => buildCommitMessage({ type, scope, description, body, breaking }));
  }}>
    <div className="grid gap-3 sm:grid-cols-2">
      <Select label="Type" value={type} choices={[...COMMIT_TYPES]} change={(v) => { operation.reset(); setType(v); }} />
      <Field label="Scope (optional)"><input className="input w-full font-mono" maxLength={64} placeholder="auth, api…" value={scope}
        onChange={(e) => { operation.reset(); setScope(e.target.value); }} /></Field>
    </div>
    <Field label="Description"><input className="input w-full" maxLength={200} placeholder="add user login flow" value={description}
      onChange={(e) => { operation.reset(); setDescription(e.target.value); }} /></Field>
    <SourceArea label="Body (optional)" value={body} change={(v) => { operation.reset(); setBody(v); }} rows={4} />
    <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={breaking} onChange={(e) => { operation.reset(); setBreaking(e.target.checked); }} /> Breaking change</label>
    <p className="text-sm text-[var(--desc)]">Generates a Conventional Commits message. Nothing is executed — copy the text into your own git workflow.</p>
    <Actions label="Build message" busy={operation.busy} reset={() => { operation.reset(); setType("feat"); setScope(""); setDescription(""); setBody(""); setBreaking(false); }} />
    <ToolError message={operation.error} />
    {operation.result && <>
      {operation.result.issues.map((issue, i) => <p key={i} className="text-sm font-semibold text-amber-600">{issue}</p>)}
      <Output value={operation.result.message} filename="commit-message.txt" />
    </>}
  </form>;
}
