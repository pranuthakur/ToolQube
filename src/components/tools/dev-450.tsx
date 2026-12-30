"use client";

import { useMemo, useState } from "react";
import { ResultCard } from "@/components/result-card";
import { parseCron } from "@/lib/cron";
import { HTTP_STATUS_CODES, MIME_TYPES } from "@/lib/dev-450-data";
import { queryJsonPath, resolveJsonPointer, validateJsonSchema } from "@/lib/dev-450-json";
import { analyzeRobots, hmacSign, parseHttpHeaders, parseUrlComponents, queryPairs, validateEnvFile, type EnvIssue } from "@/lib/dev-450-text";
import { buildCspPolicy, compareSpecificity, CSP_DIRECTIVES, selectorSpecificity, subnetInfo, unixPermissions } from "@/lib/dev-450-extra";
import { SOURCE_LIMIT } from "@/lib/developer-formatting";
import { Actions, Copy, Field, Output, Select, ToolError, useOperation } from "./expansion-shared";

function Issues({ issues }: { issues: EnvIssue[] }) {
  if (!issues.length) return <p className="text-sm font-semibold text-emerald-600">No issues found.</p>;
  return <ul className="grid gap-1 text-sm">
    {issues.map((issue, index) => <li key={index} className={issue.severity === "error" ? "font-semibold text-red-600" : "text-[var(--desc)]"}>
      Line {issue.line}: {issue.message}
    </li>)}
  </ul>;
}

function JsonArea({ label, value, change, rows = 8 }: { label: string; value: string; change: (v: string) => void; rows?: number }) {
  return <Field label={label}><textarea className="input w-full font-mono" rows={rows} spellCheck={false} maxLength={SOURCE_LIMIT}
    value={value} onChange={(event) => change(event.target.value)} /></Field>;
}

/* 401 — JSON Schema Validator */
export function JsonSchemaValidator() {
  const [schema, setSchema] = useState("");
  const [data, setData] = useState("");
  const operation = useOperation<{ valid: boolean; text: string; report: string }>();
  return <form className="card grid gap-4 p-4 sm:p-6" onSubmit={(event) => {
    event.preventDefault();
    void operation.run(() => {
      const result = validateJsonSchema(schema, data);
      const lines = result.valid ? ["Valid: the document conforms to the schema."]
        : ["Invalid: " + result.errors.length + " error(s) found.", ...result.errors.map((e) => e.path + " — " + e.message)];
      return { valid: result.valid, text: lines.join("\n"), report: JSON.stringify({ valid: result.valid, errors: result.errors }, null, 2) };
    });
  }}>
    <JsonArea label="JSON Schema" value={schema} change={(v) => { operation.reset(); setSchema(v); }} rows={10} />
    <JsonArea label="JSON document" value={data} change={(v) => { operation.reset(); setData(v); }} />
    <p className="text-sm text-[var(--desc)]">Supports a practical subset: type, enum, const, properties, required, items, additionalProperties, string/number bounds, pattern, format, allOf/anyOf/oneOf. Remote $ref fetching is disabled.</p>
    <Actions label="Validate" busy={operation.busy} reset={() => { operation.reset(); setSchema(""); setData(""); }} />
    <ToolError message={operation.error} />
    {operation.result && <>
      <p className={operation.result.valid ? "font-semibold text-emerald-600" : "font-semibold text-red-600"}>{operation.result.valid ? "Valid" : "Invalid"}</p>
      <Output value={operation.result.text} />
      <ResultCard blob={new Blob([operation.result.report], { type: "application/json" })} filename="validation-report.json" />
    </>}
  </form>;
}

/* 402 — JSONPath Explorer */
export function JsonPathExplorer() {
  const [data, setData] = useState("");
  const [expression, setExpression] = useState("$");
  const operation = useOperation<string>();
  return <form className="card grid gap-4 p-4 sm:p-6" onSubmit={(event) => {
    event.preventDefault();
    void operation.run(() => {
      const result = queryJsonPath(data, expression);
      return "Matches: " + result.count + "\n\n" + JSON.stringify(result.values, null, 2);
    });
  }}>
    <JsonArea label="JSON document" value={data} change={(v) => { operation.reset(); setData(v); }} />
    <Field label="JSONPath expression"><input className="input w-full font-mono" spellCheck={false} maxLength={2048}
      placeholder="$.store.book[*].author" value={expression} onChange={(event) => { operation.reset(); setExpression(event.target.value); }} /></Field>
    <p className="text-sm text-[var(--desc)]">Supports $, .child, ['key'], [index], [*], ..descendant and simple [?(@.field == value)] filters. No script execution.</p>
    <Actions label="Evaluate" busy={operation.busy} reset={() => { operation.reset(); setData(""); setExpression("$"); }} />
    <ToolError message={operation.error} />
    {operation.result && <Output value={operation.result} filename="jsonpath-results.json" />}
  </form>;
}

/* 403-substitute — HMAC Generator */
export function HmacGenerator() {
  const [algorithm, setAlgorithm] = useState("HMAC-SHA-256");
  const [secret, setSecret] = useState("");
  const [message, setMessage] = useState("");
  const [encoding, setEncoding] = useState("hex");
  const operation = useOperation<string>();
  return <form className="card grid gap-4 p-4 sm:p-6" autoComplete="off" onSubmit={(event) => {
    event.preventDefault();
    void operation.run(() => hmacSign(algorithm, secret, message, encoding as "hex" | "base64"));
  }}>
    <div className="grid gap-3 sm:grid-cols-2">
      <Select label="Algorithm" value={algorithm} choices={["HMAC-SHA-256", "HMAC-SHA-384", "HMAC-SHA-512"]} change={(v) => { operation.reset(); setAlgorithm(v); }} />
      <Select label="Output encoding" value={encoding} choices={["hex", "base64"]} change={(v) => { operation.reset(); setEncoding(v); }} />
    </div>
    <Field label="Secret key"><input className="input w-full font-mono" type="password" autoComplete="off" maxLength={4096}
      value={secret} onChange={(event) => { operation.reset(); setSecret(event.target.value); }} /></Field>
    <Field label="Message"><textarea className="input w-full font-mono" rows={4} spellCheck={false} maxLength={SOURCE_LIMIT}
      value={message} onChange={(event) => { operation.reset(); setMessage(event.target.value); }} /></Field>
    <p className="text-sm text-[var(--desc)]">The secret key stays in this page's memory only and is never stored or transmitted.</p>
    <Actions label="Sign" busy={operation.busy} reset={() => { operation.reset(); setSecret(""); setMessage(""); setAlgorithm("HMAC-SHA-256"); setEncoding("hex"); }} />
    <ToolError message={operation.error} />
    {operation.result && <Output value={operation.result} />}
  </form>;
}

/* 404 — Cron Expression Builder */
const CRON_MODES = ["Every minute", "Every N minutes", "Hourly", "Daily", "Weekly", "Monthly", "Custom"];
export function CronExpressionBuilder() {
  const [mode, setMode] = useState("Daily");
  const [minute, setMinute] = useState("0");
  const [hour, setHour] = useState("9");
  const [step, setStep] = useState("15");
  const [dom, setDom] = useState("1");
  const [dow, setDow] = useState("1");
  const [customExpression, setCustomExpression] = useState("");
  const operation = useOperation<string>();
  const built = useMemo(() => {
    switch (mode) {
      case "Every minute": return "* * * * *";
      case "Every N minutes": return "*/" + (step || "1") + " * * * *";
      case "Hourly": return minute + " * * * *";
      case "Daily": return minute + " " + hour + " * * *";
      case "Weekly": return minute + " " + hour + " * * " + dow;
      case "Monthly": return minute + " " + hour + " " + dom + " * *";
      default: return "";
    }
  }, [mode, minute, hour, step, dom, dow]);
  const expression = mode === "Custom" ? customExpression : built;
  return <form className="card grid gap-4 p-4 sm:p-6" onSubmit={(event) => {
    event.preventDefault();
    void operation.run(() => {
      const result = parseCron(expression, new Date(), 5);
      return [
        "Expression: " + expression,
        "",
        ...result.explanation,
        "",
        "Next runs (UTC):",
        ...result.occurrences,
      ].join("\n");
    });
  }}>
    <Select label="Schedule" value={mode} choices={CRON_MODES} change={(v) => { operation.reset(); setMode(v); }} />
    <div className="grid gap-3 sm:grid-cols-2">
      {mode === "Every N minutes" && <Field label="Interval (minutes)"><input className="input w-full" type="number" min="1" max="59" value={step} onChange={(e) => { operation.reset(); setStep(e.target.value); }} /></Field>}
      {mode === "Hourly" && <Field label="Minute (0–59)"><input className="input w-full" type="number" min="0" max="59" value={minute} onChange={(e) => { operation.reset(); setMinute(e.target.value); }} /></Field>}
      {mode !== "Every minute" && mode !== "Every N minutes" && <Field label="Minute (0–59)"><input className="input w-full" type="number" min="0" max="59" value={minute} onChange={(e) => { operation.reset(); setMinute(e.target.value); }} /></Field>}
      {["Daily", "Weekly", "Monthly"].includes(mode) && <Field label="Hour (0–23)"><input className="input w-full" type="number" min="0" max="23" value={hour} onChange={(e) => { operation.reset(); setHour(e.target.value); }} /></Field>}
      {mode === "Weekly" && <Field label="Weekday (0=Sunday … 6=Saturday)"><input className="input w-full" type="number" min="0" max="6" value={dow} onChange={(e) => { operation.reset(); setDow(e.target.value); }} /></Field>}
      {mode === "Monthly" && <Field label="Day of month (1–31)"><input className="input w-full" type="number" min="1" max="31" value={dom} onChange={(e) => { operation.reset(); setDom(e.target.value); }} /></Field>}
    </div>
    {mode === "Custom" && <Field label="Cron expression"><input className="input w-full font-mono" spellCheck={false} maxLength={256}
      placeholder="*/5 9-17 * * 1-5" value={customExpression} onChange={(e) => { operation.reset(); setCustomExpression(e.target.value); }} /></Field>}
    <div className="rounded-xl bg-[var(--elevated)] p-3 font-mono text-sm">{expression || "—"}</div>
    <p className="text-sm text-[var(--desc)]">Preview times are computed in UTC. Most cron implementations use the server's local timezone — adjust for your environment.</p>
    <Actions label="Preview schedule" busy={operation.busy} reset={() => { operation.reset(); setMode("Daily"); setMinute("0"); setHour("9"); setStep("15"); setDom("1"); setDow("1"); setCustomExpression(""); }} />
    <ToolError message={operation.error} />
    {operation.result && <Output value={operation.result} filename="cron-schedule.txt" />}
  </form>;
}

/* URL Parser & Builder */
export function UrlParserBuilder() {
  const [url, setUrl] = useState("");
  const [path, setPath] = useState("");
  const [hash, setHash] = useState("");
  const [params, setParams] = useState<Array<{ key: string; value: string }>>([]);
  const [loaded, setLoaded] = useState<URL | null>(null);
  const operation = useOperation<string>();
  function parse() {
    let parsed: URL;
    try { parsed = parseUrlComponents(url); }
    catch (error) {
      setLoaded(null);
      void operation.run(() => { throw error; });
      return;
    }
    setLoaded(parsed);
    setPath(parsed.pathname);
    setHash(parsed.hash.replace(/^#/, ""));
    setParams(queryPairs(parsed).map((p) => ({ key: p.key, value: p.value })));
    operation.reset();
  }
  function rebuild() {
    if (!loaded) return;
    void operation.run(() => {
      const kept = params.filter((p) => p.key.trim());
      const query = kept.map((p) => encodeURIComponent(p.key.trim()) + "=" + encodeURIComponent(p.value)).join("&");
      const next = new URL(loaded.origin + (path.startsWith("/") ? path : "/" + path));
      if (query) next.search = "?" + query;
      next.hash = hash ? "#" + hash.replace(/^#/, "") : "";
      if (loaded.port) next.port = loaded.port;
      if (loaded.username || loaded.password) { next.username = loaded.username; next.password = loaded.password; }
      return next.toString();
    });
  }
  return <div className="card grid gap-4 p-4 sm:p-6">
    <Field label="URL"><input className="input w-full font-mono" spellCheck={false} maxLength={8192} placeholder="https://example.com/path?x=1"
      value={url} onChange={(e) => { operation.reset(); setLoaded(null); setUrl(e.target.value); }} /></Field>
    <button type="button" className="btn btn-soft justify-self-start px-4 py-2" onClick={parse}>Parse URL</button>
    <ToolError message={operation.error} />
    {loaded && <>
      <dl className="grid gap-1 text-sm sm:grid-cols-2">
        {[["Protocol", loaded.protocol], ["Host", loaded.host], ["Hostname", loaded.hostname], ["Port", loaded.port || "(default)"], ["Username", loaded.username ? "(set)" : ""], ["Path", loaded.pathname], ["Hash", loaded.hash]].map(([k, v]) =>
          <div key={k} className="flex gap-2"><dt className="w-24 shrink-0 font-semibold">{k}</dt><dd className="break-all font-mono">{v}</dd></div>)}
      </dl>
      <Field label="Path"><input className="input w-full font-mono" value={path} onChange={(e) => { operation.reset(); setPath(e.target.value); }} /></Field>
      <Field label="Fragment (without #)"><input className="input w-full font-mono" value={hash} onChange={(e) => { operation.reset(); setHash(e.target.value); }} /></Field>
      <fieldset className="grid gap-2">
        <legend className="font-semibold">Query parameters</legend>
        {params.map((param, index) => <div className="flex gap-2" key={index}>
          <input className="input w-full font-mono" aria-label={"Parameter " + (index + 1) + " name"} value={param.key}
            onChange={(e) => { operation.reset(); setParams(params.map((p, i) => i === index ? { ...p, key: e.target.value } : p)); }} />
          <input className="input w-full font-mono" aria-label={"Parameter " + (index + 1) + " value"} value={param.value}
            onChange={(e) => { operation.reset(); setParams(params.map((p, i) => i === index ? { ...p, value: e.target.value } : p)); }} />
          <button type="button" className="btn btn-soft px-3" aria-label={"Remove parameter " + (index + 1)}
            onClick={() => { operation.reset(); setParams(params.filter((_, i) => i !== index)); }}>×</button>
        </div>)}
        <button type="button" className="btn btn-soft justify-self-start px-3 py-1.5 text-sm"
          onClick={() => { operation.reset(); setParams([...params, { key: "", value: "" }]); }}>Add parameter</button>
      </fieldset>
      <form onSubmit={(event) => { event.preventDefault(); rebuild(); }}>
        <Actions label="Rebuild URL" busy={operation.busy} reset={() => { operation.reset(); setUrl(""); setLoaded(null); setParams([]); setPath(""); setHash(""); }} />
      </form>
      {operation.result && <Output value={operation.result} filename="rebuilt-url.txt" />}
    </>}
  </div>;
}

/* 409 — HTTP Status Code Explorer */
export function HttpStatusExplorer() {
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("All");
  const categories = ["All", ...new Set(HTTP_STATUS_CODES.map((c) => c.category))];
  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    return HTTP_STATUS_CODES.filter((entry) =>
      (category === "All" || entry.category === category) &&
      (!q || entry.code.toString().includes(q) || entry.name.toLowerCase().includes(q) || entry.description.toLowerCase().includes(q)));
  }, [query, category]);
  return <div className="card grid gap-4 p-4 sm:p-6">
    <div className="grid gap-3 sm:grid-cols-2">
      <Field label="Search"><input className="input w-full" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="404, not found, redirect…" /></Field>
      <Select label="Category" value={category} choices={categories} change={setCategory} />
    </div>
    <p className="text-sm text-[var(--desc)]">{results.length} of {HTTP_STATUS_CODES.length} status codes</p>
    <ul className="grid gap-2">
      {results.map((entry) => <li key={entry.code} className="rounded-xl border border-[var(--line)] p-3">
        <div className="flex flex-wrap items-baseline gap-2">
          <code className="rounded bg-[var(--elevated)] px-2 py-0.5 font-mono font-bold">{entry.code}</code>
          <strong>{entry.name}</strong>
          <span className="text-xs text-[var(--desc)]">{entry.category}</span>
        </div>
        <p className="mt-1 text-sm text-[var(--desc)]">{entry.description}</p>
      </li>)}
    </ul>
    {!results.length && <p className="text-sm text-[var(--desc)]">No status codes match.</p>}
  </div>;
}

/* 410 — MIME Type Explorer */
export function MimeTypeExplorer() {
  const [query, setQuery] = useState("");
  const results = useMemo(() => {
    const q = query.trim().toLowerCase().replace(/^\./, "");
    if (!q) return [];
    return MIME_TYPES.filter((entry) =>
      (entry.type + "/" + entry.subtype).includes(q) || entry.extensions.some((ext) => ext.slice(1).startsWith(q) || q.startsWith(ext.slice(1)))).slice(0, 60);
  }, [query]);
  return <div className="card grid gap-4 p-4 sm:p-6">
    <Field label="Search by type or extension"><input className="input w-full font-mono" value={query}
      onChange={(e) => setQuery(e.target.value)} placeholder="image/png, .pdf, json…" /></Field>
    <p className="text-sm text-[var(--desc)]">Common extension mappings from a bundled reference list — not content detection. A file's real type depends on its bytes and server headers.</p>
    <ul className="grid gap-2">
      {results.map((entry) => <li key={entry.type + "/" + entry.subtype} className="flex flex-wrap items-baseline gap-2 rounded-xl border border-[var(--line)] p-3 text-sm">
        <code className="font-mono font-semibold">{entry.type}/{entry.subtype}</code>
        <span className="text-xs text-[var(--desc)]">{entry.category}</span>
        <span className="text-[var(--desc)]">{entry.extensions.join(", ") || "—"}</span>
      </li>)}
    </ul>
    {query.trim() && !results.length && <p className="text-sm text-[var(--desc)]">No matches in the bundled dataset.</p>}
  </div>;
}

/* 412 — HTTP Header Parser */
export function HttpHeaderParser() {
  const [source, setSource] = useState("");
  const operation = useOperation<{ startLine: string; headers: ReturnType<typeof parseHttpHeaders>["headers"]; report: string }>();
  return <form className="card grid gap-4 p-4 sm:p-6" onSubmit={(event) => {
    event.preventDefault();
    void operation.run(() => {
      const result = parseHttpHeaders(source);
      return {
        startLine: result.startLine,
        headers: result.headers,
        report: JSON.stringify({ startLine: result.startLine, headers: result.headers.map(({ name, value }) => ({ name, value })), issues: result.issues }, null, 2),
      };
    });
  }}>
    <JsonArea label="Raw header block" value={source} change={(v) => { operation.reset(); setSource(v); }} rows={10} />
    <p className="text-sm text-[var(--desc)]">Paste a request or response header block. Repeated fields are preserved; malformed lines are reported.</p>
    <Actions label="Parse headers" busy={operation.busy} reset={() => { operation.reset(); setSource(""); }} />
    <ToolError message={operation.error} />
    {operation.result && <>
      {operation.result.startLine && <p className="font-mono text-sm">{operation.result.startLine}</p>}
      <ul className="grid gap-1 text-sm">
        {operation.result.headers.map((header, index) => <li key={index} className="flex flex-wrap gap-2 rounded-lg bg-[var(--elevated)] px-3 py-1.5">
          <strong className="font-mono">{header.name}:</strong><span className="break-all">{header.value}</span>
        </li>)}
      </ul>
      <ResultCard blob={new Blob([operation.result.report], { type: "application/json" })} filename="headers.json" />
    </>}
  </form>;
}

/* 413 — JSON Pointer Explorer */
export function JsonPointerExplorer() {
  const [data, setData] = useState("");
  const [pointer, setPointer] = useState("");
  const operation = useOperation<string>();
  return <form className="card grid gap-4 p-4 sm:p-6" onSubmit={(event) => {
    event.preventDefault();
    void operation.run(() => {
      const result = resolveJsonPointer(data, pointer);
      return result.found ? JSON.stringify(result.value, null, 2) : "Not found: no value exists at that pointer.";
    });
  }}>
    <JsonArea label="JSON document" value={data} change={(v) => { operation.reset(); setData(v); }} />
    <Field label="JSON Pointer (RFC 6901)"><input className="input w-full font-mono" spellCheck={false} maxLength={2048}
      placeholder="/store/book/0/author" value={pointer} onChange={(e) => { operation.reset(); setPointer(e.target.value); }} /></Field>
    <p className="text-sm text-[var(--desc)]">Use ~0 for ~ and ~1 for / inside key names. An empty pointer returns the whole document.</p>
    <Actions label="Resolve" busy={operation.busy} reset={() => { operation.reset(); setData(""); setPointer(""); }} />
    <ToolError message={operation.error} />
    {operation.result && <Output value={operation.result} filename="pointer-result.json" />}
  </form>;
}

/* 414 — .env File Validator */
export function EnvFileValidator() {
  const [source, setSource] = useState("");
  const result = useMemo(() => {
    if (!source.trim()) return null;
    try { return validateEnvFile(source); } catch { return null; }
  }, [source]);
  return <div className="card grid gap-4 p-4 sm:p-6">
    <JsonArea label=".env content" value={source} change={setSource} rows={10} />
    <p className="text-sm text-[var(--desc)]">Values are masked in the preview. Nothing is stored or transmitted — analysis happens entirely in your browser.</p>
    {result && <>
      <Issues issues={result.issues} />
      {result.entries.length > 0 && <ul className="grid gap-1 text-sm">
        {result.entries.map((entry, index) => <li key={index} className="flex gap-3 rounded-lg bg-[var(--elevated)] px-3 py-1.5">
          <code className="font-semibold">{entry.key}</code><code className="text-[var(--desc)]">{entry.masked}</code>
        </li>)}
      </ul>}
    </>}
  </div>;
}

/* 415 — robots.txt Validator */
export function RobotsTxtValidator() {
  const [source, setSource] = useState("");
  const result = useMemo(() => {
    if (!source.trim()) return null;
    try { return analyzeRobots(source); } catch { return null; }
  }, [source]);
  return <div className="card grid gap-4 p-4 sm:p-6">
    <JsonArea label="robots.txt content" value={source} change={setSource} rows={10} />
    <p className="text-sm text-[var(--desc)]">Syntax analysis only — warnings do not guarantee any particular crawler behavior.</p>
    {result && <>
      <p className="text-sm text-[var(--desc)]">{result.summary.join(" · ")}</p>
      <Issues issues={result.issues} />
      {result.sitemaps.length > 0 && <div>
        <h3 className="text-sm font-semibold">Sitemaps</h3>
        <ul className="grid gap-1 text-sm">{result.sitemaps.map((s) => <li key={s.line} className="break-all font-mono">{s.url} <span className="text-[var(--desc)]">(line {s.line})</span></li>)}</ul>
      </div>}
      <div>
        <h3 className="text-sm font-semibold">Groups</h3>
        <ul className="grid gap-2 text-sm">
          {result.groups.map((group, index) => <li key={index} className="rounded-xl border border-[var(--line)] p-3">
            <strong>Agents: {group.agents.join(", ")}</strong>
            <ul className="mt-1 grid gap-0.5 font-mono text-xs text-[var(--desc)]">
              {group.rules.slice(0, 20).map((rule, i) => <li key={i}>line {rule.line}: {rule.type} {rule.path || "(empty)"}</li>)}
              {group.rules.length > 20 && <li>… {group.rules.length - 20} more</li>}
            </ul>
          </li>)}
        </ul>
      </div>
    </>}
  </div>;
}

/* 10-substitute — CSP Builder */
const CSP_SOURCE_CHOICES = ["'self'", "'none'", "'unsafe-inline'", "'unsafe-eval'", "'strict-dynamic'", "data:", "blob:", "https:", "http:"];
export function CspBuilder() {
  const [directives, setDirectives] = useState<Record<string, string[]>>({ "default-src": ["'self'"], "object-src": ["'none'"], "base-uri": ["'self'"] });
  const [reportOnly, setReportOnly] = useState(false);
  const [custom, setCustom] = useState("");
  const result = useMemo(() => buildCspPolicy({ ...directives }, reportOnly), [directives, reportOnly]);
  const toggle = (name: string, source: string, checked: boolean) => {
    setDirectives((prev) => {
      const list = new Set(prev[name] ?? []);
      if (checked) list.add(source); else list.delete(source);
      const next = { ...prev };
      if (list.size) next[name] = [...list]; else delete next[name];
      return next;
    });
  };
  return <div className="card grid gap-4 p-4 sm:p-6">
    <fieldset className="grid gap-3 sm:grid-cols-2">
      <legend className="mb-2 font-semibold">Directives and sources</legend>
      {CSP_DIRECTIVES.filter((d) => !["upgrade-insecure-requests", "block-all-mixed-content"].includes(d)).map((name) => (
        <div key={name} className="rounded-xl border border-[var(--line)] p-3">
          <p className="mb-2 font-mono text-xs font-semibold">{name}</p>
          <div className="grid gap-1">
            {CSP_SOURCE_CHOICES.map((source) => <label key={source} className="flex items-center gap-2 text-xs">
              <input type="checkbox" checked={(directives[name] ?? []).includes(source)} onChange={(e) => toggle(name, source, e.target.checked)} />
              <code>{source}</code>
            </label>)}
          </div>
        </div>
      ))}
    </fieldset>
    <div className="flex flex-wrap gap-4 text-sm">
      <label className="flex items-center gap-2"><input type="checkbox" checked={reportOnly} onChange={(e) => setReportOnly(e.target.checked)} /> Report-Only header</label>
      <label className="flex items-center gap-2"><input type="checkbox" checked={Boolean(directives["upgrade-insecure-requests"]?.length)} onChange={(e) => setDirectives((p) => { const n = { ...p }; if (e.target.checked) n["upgrade-insecure-requests"] = ["1"]; else delete n["upgrade-insecure-requests"]; return n; })} /> upgrade-insecure-requests</label>
      <label className="flex items-center gap-2"><input type="checkbox" checked={Boolean(directives["block-all-mixed-content"]?.length)} onChange={(e) => setDirectives((p) => { const n = { ...p }; if (e.target.checked) n["block-all-mixed-content"] = ["1"]; else delete n["block-all-mixed-content"]; return n; })} /> block-all-mixed-content</label>
    </div>
    <form className="flex gap-2" onSubmit={(event) => {
      event.preventDefault();
      const tokens = custom.trim().split(/\s+/).filter(Boolean);
      if (tokens.length >= 1 && CSP_DIRECTIVES.includes(tokens[0] as typeof CSP_DIRECTIVES[number])) {
        setDirectives((p) => ({ ...p, [tokens[0]]: tokens.slice(1) }));
        setCustom("");
      }
    }}>
      <Field label="Custom directive"><input className="input w-full font-mono" value={custom}
        onChange={(e) => setCustom(e.target.value)} placeholder="script-src 'self' https://cdn.example.com" /></Field>
      <button type="submit" className="btn btn-soft self-end px-4 py-2">Add</button>
    </form>
    <div>
      <p className="mb-1 text-sm font-semibold">{reportOnly ? "Content-Security-Policy-Report-Only" : "Content-Security-Policy"}</p>
      <pre className="overflow-auto whitespace-pre-wrap break-all rounded-xl bg-[var(--elevated)] p-3 font-mono text-xs">{result.policy}</pre>
      <div className="mt-2"><Copy value={result.policy} label="Copy policy" /></div>
    </div>
    {result.warnings.length > 0 && <ul className="grid gap-1 text-sm text-amber-600">
      {result.warnings.map((w, i) => <li key={i}>⚠ {w}</li>)}
    </ul>}
  </div>;
}

/* 11-substitute — CSS Specificity Calculator */
export function CssSpecificityCalculator() {
  const [selectors, setSelectors] = useState("");
  const [compare, setCompare] = useState("");
  const [versus, setVersus] = useState("");
  const computed = useMemo<{ list: ReturnType<typeof selectorSpecificity>[] } | { error: string } | null>(() => {
    if (!selectors.trim()) return null;
    try { return { list: selectors.split(",").map((s) => selectorSpecificity(s)).filter((s) => s.selector) }; }
    catch (error) { return { error: error instanceof Error ? error.message : "Invalid selector" }; }
  }, [selectors]);
  const comparison = useMemo(() => {
    if (!versus.trim() || !compare.trim()) return null;
    try { return compareSpecificity(compare, versus); } catch { return null; }
  }, [compare, versus]);
  return <div className="card grid gap-4 p-4 sm:p-6">
    <Field label="Selectors (comma-separated)"><textarea className="input w-full font-mono" rows={3} spellCheck={false}
      placeholder="#nav .menu > a:hover, .card" value={selectors} onChange={(e) => setSelectors(e.target.value)} /></Field>
    {computed && "error" in computed && <p role="alert" className="text-sm font-semibold text-red-600">{computed.error}</p>}
    {computed && "list" in computed && <ul className="grid gap-1 text-sm">
      {computed.list.map((sp, i) => <li key={i} className="flex flex-wrap items-baseline gap-3 rounded-lg bg-[var(--elevated)] px-3 py-2">
        <code className="font-semibold">{sp.selector}</code>
        <span className="font-mono text-[var(--desc)]">({sp.a}, {sp.b}, {sp.c})</span>
        <span className="text-xs text-[var(--desc)]">{sp.a} ID{sp.a === 1 ? "" : "s"}, {sp.b} class/attr/pseudo-class{sp.b === 1 ? "" : "es"}, {sp.c} type/pseudo-element{sp.c === 1 ? "" : "s"}</span>
      </li>)}
    </ul>}
    <div className="grid gap-3 sm:grid-cols-2">
      <Field label="Compare selector A"><input className="input w-full font-mono" value={compare} onChange={(e) => setCompare(e.target.value)} placeholder="#id .class" /></Field>
      <Field label="Compare selector B"><input className="input w-full font-mono" value={versus} onChange={(e) => setVersus(e.target.value)} placeholder="div#id.class" /></Field>
    </div>
    {comparison && <p className="text-sm">Winner: <strong>{comparison.winner}</strong> — compare the highest-specificity selector in each list.</p>}
    <p className="text-sm text-[var(--desc)]">Specificity is (IDs, classes/attributes/pseudo-classes, types/pseudo-elements). :where() contributes zero; :is()/:not()/:has() take their most specific argument.</p>
  </div>;
}

/* 13-substitute — Unix Permission Calculator */
const PERM_CHOICES = ["0", "1", "2", "3", "4", "5", "6", "7"];
const PERM_RWX = ["---", "--x", "-w-", "-wx", "r--", "r-x", "rw-", "rwx"];
export function UnixPermissionCalculator() {
  const [user, setUser] = useState("6");
  const [group, setGroup] = useState("4");
  const [other, setOther] = useState("4");
  const result = useMemo(() => {
    try { return unixPermissions({ user: Number(user), group: Number(group), other: Number(other) }); } catch { return null; }
  }, [user, group, other]);
  return <div className="card grid gap-4 p-4 sm:p-6">
    <div className="grid gap-3 sm:grid-cols-3">
      {([["Owner", user, setUser], ["Group", group, setGroup], ["Others", other, setOther]] as const).map(([label, value, setter]) =>
        <Field key={label} label={label + " (" + PERM_RWX[Number(value)] + ")"}>
          <select className="input w-full" value={value} onChange={(e) => setter(e.target.value)}>
            {PERM_CHOICES.map((choice) => <option key={choice} value={choice}>{choice} — {PERM_RWX[Number(choice)]}</option>)}
          </select>
        </Field>)}
    </div>
    {result && <>
      <div className="grid gap-2 sm:grid-cols-2">
        <div className="rounded-xl bg-[var(--elevated)] p-4 text-center">
          <p className="text-xs text-[var(--desc)]">Octal</p>
          <p className="font-mono text-3xl font-bold">{result.octal}</p>
        </div>
        <div className="rounded-xl bg-[var(--elevated)] p-4 text-center">
          <p className="text-xs text-[var(--desc)]">Symbolic</p>
          <p className="font-mono text-xl font-bold">{result.symbolic}</p>
        </div>
      </div>
      <p className="text-sm text-[var(--desc)]">{result.special} This describes permission bits only — it does not set permissions on any file.</p>
      <Copy value={result.octal + " (" + result.symbolic + ")"} label="Copy permissions" />
    </>}
  </div>;
}

/* 15-substitute — Subnet Calculator */
export function SubnetCalculator() {
  const [cidr, setCidr] = useState("");
  const result = useMemo(() => {
    if (!cidr.trim()) return null;
    try { return subnetInfo(cidr); } catch { return null; }
  }, [cidr]);
  const invalid = cidr.trim() && !result;
  return <div className="card grid gap-4 p-4 sm:p-6">
    <Field label="IPv4 CIDR"><input className="input w-full font-mono" value={cidr} onChange={(e) => setCidr(e.target.value)} placeholder="192.168.1.10/24" /></Field>
    {invalid && <p role="alert" className="text-sm font-semibold text-red-600">Enter a valid IPv4 CIDR like 10.0.0.0/8.</p>}
    {result && <dl className="grid gap-2 text-sm sm:grid-cols-2">
      {([["Network address", result.network], ["Broadcast address", result.broadcast], ["Subnet mask", result.subnetMask], ["Wildcard mask", result.wildcard], ["First usable host", result.firstUsable], ["Last usable host", result.lastUsable], ["Usable hosts", String(result.usableHosts)], ["Address class", result.className + " (informational)"]] as const).map(([k, v]) =>
        <div key={k} className="flex justify-between gap-3 rounded-lg bg-[var(--elevated)] px-3 py-2">
          <dt className="text-[var(--desc)]">{k}</dt><dd className="font-mono font-semibold">{v}</dd>
        </div>)}
    </dl>}
    <p className="text-sm text-[var(--desc)]">Calculations use the network portion of the address; host bits in the input are masked out. /31 and /32 subnets have special host rules.</p>
  </div>;
}
