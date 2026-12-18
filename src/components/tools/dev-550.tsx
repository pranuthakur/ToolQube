"use client";

import { useState } from "react";
import { mockRecords, parseUserAgent, signJwt, verifyJwt, JWT_ALGORITHMS } from "@/lib/developer-550";
import { inspectCompose, inspectDockerfile, inspectOpenApi } from "@/lib/inspectors-550";
import { COLUMN_TYPES, createTable, parameterizeQuery, SQL_DIALECTS, type Column } from "@/lib/sql-550";
import { numberIn } from "@/lib/mission-550-input";
import { Actions, Field, Output, Select, ToolError, useOperation } from "./expansion-shared";
import { Control, jsonResult, TextWorkspace, type Input } from "./mission-550-shared";

const area = (name: string, label: string, initial?: string): Input => ({ name, label, initial, type: "area" });
export const JsonMockData = () => <TextWorkspace action="Generate mock data" fields={[
  area("schema", "JSON field template", '{\n  "id": "number",\n  "active": "boolean",\n  "profile": {"name": "string", "created": "date"},\n  "labels": ["string"]\n}'),
  { name: "count", label: "Record count", initial: "10", min: 1, max: 1000, step: "1", type: "number" },
  { name: "seed", label: "Optional seed", limit: 128 },
]} note="Use string, number, boolean or date as field types. A single-item array template generates three items per record. Results are synthetic."
  run={({ schema, count, seed }) => ({ text: mockRecords(schema, numberIn(count, 1, 1000, "Records", true), seed), filename: "mock-data.json" })} />;

export const OpenApiInspector = () => <TextWorkspace action="Inspect OpenAPI" importSource="source" fields={[area("source", "OpenAPI JSON or YAML")]}
  note="Inspects OpenAPI 3.0 and 3.1 paths, parameters and responses. References remain unresolved. This is a structural report with limited validation."
  run={async ({ source }) => jsonResult("openapi-inspection", await inspectOpenApi(source))} />;
export const DockerfileInspector = () => <TextWorkspace action="Inspect Dockerfile" fields={[area("source", "Dockerfile source")]}
  note="Inspects stages and literal ports. Declaration values and command arguments are masked. Uses standard backslash continuations."
  run={({ source }) => jsonResult("dockerfile-inspection", inspectDockerfile(source))} />;
export const ComposeValidator = () => <TextWorkspace action="Check Compose file" importSource="source" fields={[area("source", "Compose YAML")]}
  note="Checks local service, volume and network mappings and direct references. External files, interpolation and full schema validation are outside this check."
  run={async ({ source }) => jsonResult("compose-check", await inspectCompose(source))} />;

const newColumn = (): Column => ({ name: "", type: "INTEGER", primary: false, unique: false, nullable: true, defaultKind: "None", value: "" });
export function SqlTableGenerator() {
  const [table, setTable] = useState("");
  const [dialect, setDialect] = useState(SQL_DIALECTS[0]);
  const [columns, setColumns] = useState([newColumn()]);
  const output = useOperation<string>();
  function update(index: number, change: Partial<Column>) {
    output.reset();
    setColumns((old) => old.map((column, i) => i === index ? { ...column, ...change } : column));
  }
  return <form className="card grid gap-4 p-4 sm:p-6" onSubmit={(e) => { e.preventDefault(); void output.run(() => createTable(dialect, table, columns)); }}>
    <div className="grid gap-4 sm:grid-cols-2">
      <Control field={{ name: "table", label: "Table name", limit: 63 }} value={table} change={(value) => { output.reset(); setTable(value); }} />
      <Select label="SQL dialect" choices={SQL_DIALECTS} value={dialect} change={(value) => { output.reset(); setDialect(value); }} />
    </div>
    {columns.map((column, index) => <fieldset className="grid min-w-0 gap-3 rounded-xl border p-3" key={index}>
      <legend className="px-2 text-sm font-semibold">Column {index + 1}</legend>
      <div className="grid gap-3 sm:grid-cols-2">
        <Control field={{ name: "name", label: "Column name", limit: 63 }} value={column.name} change={(name) => update(index, { name })} />
        <Select label="Column type" choices={COLUMN_TYPES} value={column.type} change={(type) => update(index, { type })} />
        <Select label="Default type" choices={["None", "NULL", "Number", "Boolean", "Text"]} value={column.defaultKind} change={(defaultKind) => update(index, { defaultKind })} />
        {["Number", "Boolean", "Text"].includes(column.defaultKind) && <Control field={{ name: "value", label: "Default value", limit: 512 }} value={column.value} change={(value) => update(index, { value })} />}
      </div>
      <div className="flex flex-wrap gap-4">
        {(["primary", "nullable", "unique"] as const).map((constraint) => <label key={constraint} className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={column[constraint]} onChange={(e) => update(index, { [constraint]: e.target.checked })} />
          {{ primary: "Primary key", nullable: "Allow NULL", unique: "Unique" }[constraint]}
        </label>)}
      </div>
      <div><button className="btn btn-soft px-4 py-2" type="button" disabled={columns.length === 1} onClick={() => {
        output.reset(); setColumns((old) => old.filter((_, i) => i !== index));
      }}>Remove column {index + 1}</button></div>
    </fieldset>)}
    <div><button className="btn btn-soft px-4 py-2" type="button" disabled={columns.length === 64} onClick={() => {
      output.reset(); setColumns((old) => [...old, newColumn()]);
    }}>Add column</button></div>
    <Actions label="Generate SQL" busy={output.busy} reset={() => {
      output.reset(); setTable(""); setDialect(SQL_DIALECTS[0]); setColumns([newColumn()]);
    }} />
    <ToolError message={output.error} />
    {output.result && <Output value={output.result} filename="create-table.sql" />}
  </form>;
}

export const SqlParameterizer = () => <TextWorkspace action="Parameterize query" fields={[
  area("source", "SELECT statement"), { name: "style", label: "Placeholder style", choices: ["?", "$1", ":p1"] },
]} note="Supports simple SELECT statements with a single table and WHERE comparisons joined by AND or OR. Integer and decimal values are shown as exact text for binding with the appropriate driver type."
  run={({ source, style }) => {
    const result = parameterizeQuery(source, style);
    return { ...jsonResult("sql-parameters", result), copy: result.query };
  }} />;

const jwtFields: Input[] = [
  { name: "algorithm", label: "HMAC algorithm", choices: ["Select algorithm", ...JWT_ALGORITHMS] },
  { name: "secret", label: "Local UTF-8 key", type: "password", limit: 1024 },
];
export const JwtGenerator = () => <TextWorkspace action="Sign JWT" fields={[
  ...jwtFields, area("header", "Custom header JSON", "{}"), area("payload", "Payload JSON", "{}"),
  { name: "iat", label: "Include issued-at claim", type: "checkbox" },
  { name: "ttl", label: "Expiration in seconds (optional)", type: "number", min: 1, max: 31_536_000, step: "1" },
]} note="A signed JWT is readable by anyone with the token. Use a high-entropy key of at least 32, 48 or 64 bytes for HS256, HS384 or HS512, respectively."
  run={async ({ algorithm, secret, header, payload, iat, ttl }) => ({ text: await signJwt(algorithm, secret, header, payload, iat === "true", ttl) })} />;
export const JwtVerifier = () => <TextWorkspace action="Verify JWT" fields={[...jwtFields, { ...area("token", "Signed JWT"), limit: 100_000 }]}
  note="Choose the algorithm expected by your application. This checks the HMAC signature and evaluates expiration and not-before separately. Application-specific claims need separate checks."
  run={async ({ token, algorithm, secret }) => ({ text: JSON.stringify(await verifyJwt(token, algorithm, secret), null, 2) })} />;
export const UserAgentParser = () => <TextWorkspace action="Parse user agent" fields={[{ ...area("agent", "User-agent string"), limit: 2048 }]}
  note="Browser, OS and device results are heuristic. The string may be reduced, spoofed or unavailable."
  run={({ agent }) => jsonResult("user-agent", parseUserAgent(agent))} />;
