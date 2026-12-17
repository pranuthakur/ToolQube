"use client";

import { useState } from "react";
import { parseCron } from "@/lib/cron";
import { Actions, Field, Output, Select, ToolError, useOperation } from "./expansion-shared";

export function UrlCodec() {
  const [source, setSource] = useState("");
  const [mode, setMode] = useState("URL component");
  const [action, setAction] = useState("Encode");
  const operation = useOperation<string>();
  return <form className="card grid gap-4 p-4 sm:p-6" onSubmit={(event) => {
    event.preventDefault();
    void operation.run(() => {
      if (!source) throw new Error("Enter text or a URL.");
      try {
        if (action === "Encode") return mode === "Full URL" ? encodeURI(source) : encodeURIComponent(source);
        return mode === "Full URL" ? decodeURI(source) : decodeURIComponent(source);
      } catch { throw new Error("Invalid Unicode or percent encoding."); }
    });
  }}>
    <Field label="Input"><textarea spellCheck={false} autoComplete="off" rows={6} className="input w-full font-mono" maxLength={32768} value={source} onChange={(event) => { operation.reset(); setSource(event.target.value); }} /></Field>
    <div className="grid gap-3 sm:grid-cols-2">
      <Select label="Mode" value={mode} choices={["URL component", "Full URL"]} change={(next) => { operation.reset(); setMode(next); }} />
      <Select label="Operation" value={action} choices={["Encode", "Decode"]} change={(next) => { operation.reset(); setAction(next); }} />
    </div>
    <p className="text-sm text-[var(--desc)]">Full URL mode preserves reserved URL delimiters. A plus sign is treated literally.</p>
    <Actions label={action} busy={operation.busy} reset={() => { operation.reset(); setSource(""); setMode("URL component"); setAction("Encode"); }} />
    <ToolError message={operation.error} />
    {operation.result !== null && <Output value={operation.result} />}
  </form>;
}

export function CronParser() {
  const [source, setSource] = useState("");
  const [reference, setReference] = useState("");
  const [count, setCount] = useState("5");
  const operation = useOperation<string>();
  return <form className="card grid gap-4 p-4 sm:p-6" onSubmit={(event) => {
    event.preventDefault();
    void operation.run(() => {
      const { explanation, occurrences, eitherDay } = parseCron(source, reference ? new Date(reference + "Z") : new Date(), Number(count));
      return [...explanation, eitherDay ? "Either day field may match." : "Both day fields must match.", "", "Upcoming times (UTC)", ...occurrences,
        ...(occurrences.length < Number(count) ? ["Search reached its eight-year limit."] : [])].join("\n");
    });
  }}>
    <p className="text-sm text-[var(--desc)]">Five numeric fields in UTC: minute, hour, day of month, month and weekday. Supports wildcards, lists, ranges and steps on wildcards or ranges. Sunday is 0 or 7.</p>
    <Field label="Cron expression"><input className="input w-full font-mono" placeholder="*/15 9-17 * * 1-5" maxLength={256} value={source} onChange={(event) => { operation.reset(); setSource(event.target.value); }} /></Field>
    <div className="grid gap-3 sm:grid-cols-2">
      <Field label="Reference time (UTC, defaults to now)"><input type="datetime-local" className="input w-full" value={reference} onChange={(event) => { operation.reset(); setReference(event.target.value); }} /></Field>
      <Field label="Number of occurrences"><input type="number" min="1" max="20" className="input w-full" value={count} onChange={(event) => { operation.reset(); setCount(event.target.value); }} /></Field>
    </div>
    <Actions label="Parse schedule" busy={operation.busy} reset={() => { operation.reset(); setSource(""); setReference(""); setCount("5"); }} />
    <ToolError message={operation.error} />
    {operation.result && <Output value={operation.result} />}
  </form>;
}
