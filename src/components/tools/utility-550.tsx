"use client";

import { useEffect, useState } from "react";
import { ResultCard } from "@/components/result-card";
import { UploadZone } from "@/components/upload-zone";
import { businessDays, calendarEvent, resolveWallTime, TIME_ZONES, zonedTime } from "@/lib/calendar-550";
import { FILE_BATCH_LIMIT, fileSignature, planRename, renameZip } from "@/lib/files-550";
import { numberIn } from "@/lib/mission-550-input";
import { Actions, Output, ToolError, useOperation } from "./expansion-shared";
import { Control, initialValues, jsonResult, TextWorkspace, type Input } from "./mission-550-shared";

const timeZone = (name: string, label: string, initial: string): Input => ({ name, label, initial, suggestions: TIME_ZONES, limit: 80 });
const ambiguity: Input = { name: "choice", label: "If a time occurs twice", choices: ["Earlier occurrence", "Later occurrence"] };

const worldFields: Input[] = [
  timeZone("source", "Source time zone", "UTC"), timeZone("target", "Target time zone", "America/New_York"),
  { name: "date", label: "Meeting date and time in source zone", type: "datetime-local" }, ambiguity,
];
export function WorldClockPlanner() {
  const [values, setValues] = useState(() => initialValues(worldFields));
  const [now, setNow] = useState(() => Date.now());
  const output = useOperation<string>();
  useEffect(() => {
    const update = () => setNow(Date.now());
    const interval = window.setInterval(update, 1000);
    document.addEventListener("visibilitychange", update);
    return () => { window.clearInterval(interval); document.removeEventListener("visibilitychange", update); };
  }, []);
  function clock(zone: string) {
    try { return zonedTime(zone, now); }
    catch { return null; }
  }
  const zones = [clock(values.source), clock(values.target)];
  return <form className="card grid min-w-0 gap-4 p-4 sm:p-6" onSubmit={(event) => {
    event.preventDefault();
    void output.run(() => {
      const { instant, ambiguous } = resolveWallTime(values.date, values.source, values.choice);
      const source = zonedTime(values.source, instant);
      const target = zonedTime(values.target, instant);
      const sourceDay = Date.parse(source.date + "T00:00Z");
      const targetDay = Date.parse(target.date + "T00:00Z");
      const difference = (targetDay - sourceDay) / 86_400_000;
      return [source.zone + "\t" + source.date + " " + source.time, target.zone + "\t" + target.date + " " + target.time,
        "Target date difference: " + difference + " day(s)", "UTC instant: " + new Date(instant).toISOString(),
        ...(ambiguous ? ["Repeated local time: " + values.choice.toLowerCase()] : []),
      ].join("\n");
    });
  }}>
    <div className="grid gap-2 rounded-xl bg-[var(--elevated)] p-4 sm:grid-cols-2">
      {zones.map((zone, index) => <div key={index} className="min-w-0">
        <p className="break-words text-sm text-[var(--desc)]">{zone?.zone ?? "Enter an IANA zone"}</p>
        {zone && <p className="break-words text-lg font-semibold tabular-nums">{zone.date} {zone.time}</p>}
      </div>)}
    </div>
    <div className="grid gap-3 sm:grid-cols-2">{worldFields.map((field) => <Control key={field.name} field={field} value={values[field.name]} change={(value) => {
      output.reset(); setValues((old) => ({ ...old, [field.name]: value }));
    }} />)}</div>
    <Actions label="Compare meeting times" busy={output.busy} reset={() => { output.reset(); setValues(initialValues(worldFields)); }} />
    <ToolError message={output.error} />
    {output.result && <Output value={output.result} />}
  </form>;
}

export const BusinessDaysCalculator = () => <TextWorkspace action="Calculate business days" fields={[
  { name: "mode", label: "Operation", choices: ["Count dates", "Add or subtract business days"] },
  { name: "start", label: "Start date", type: "date" }, { name: "end", label: "End date (count mode)", type: "date" },
  { name: "days", label: "Business-day offset (add or subtract mode)", type: "number", min: -2000, max: 2000, step: "1", initial: "5" },
  { name: "weekend", label: "Weekend days", initial: "Sat, Sun", limit: 40 },
  { name: "holidays", label: "Holiday dates (YYYY-MM-DD)", type: "area", limit: 6000 },
]} note="Count mode includes both dates. Offset mode excludes the start day. Enter weekend abbreviations and any holidays for your calendar."
  run={(values) => {
    const report = businessDays(values);
    const csv = ["date,day,status", ...report.rows.map((row) => [row.date, row.day, row.status].join(","))].join("\r\n");
    return { text: "Business days: " + report.business + "\nNon-business days: " + report.nonBusiness + "\nResult date: " + report.finalDate, copy: undefined,
      attachments: [{ filename: "business-days.csv", text: csv, type: "text/csv" }] };
  }} />;

export const CalendarEventGenerator = () => <TextWorkspace action="Generate calendar file" fields={[
  { name: "title", label: "Event title", limit: 256 },
  { name: "location", label: "Location (optional)", limit: 256 },
  { name: "start", label: "Local start", type: "datetime-local" }, { name: "end", label: "Local end", type: "datetime-local" },
  timeZone("zone", "Event time zone", "UTC"), ambiguity,
  { name: "reminder", label: "Reminder minutes before start (optional)", type: "number", min: 0, max: 10080, step: "1" },
  { name: "description", label: "Description (optional)", type: "area", limit: 4096 },
]} note="Exports a local calendar file with UTC event times. Your calendar app controls event import and reminder delivery."
  run={(values) => ({ text: calendarEvent(values), filename: "calendar-event.ics" })} />;

export const SecurePassphrase = () => <TextWorkspace action="Generate passphrase" fields={[
  { name: "count", label: "Number of words", initial: "6", type: "number", min: 4, max: 16, step: "1" },
  { name: "separator", label: "Separator", choices: ["Hyphen", "Space", "Period", "Underscore"] },
  { name: "cap", label: "Capitalize each word", type: "checkbox" }, { name: "suffix", label: "Append two random digits", type: "checkbox" },
]} note="Words are sampled independently using browser cryptography from the 2,048-word BIP-39 English list. These passphrases are for passwords."
  run={async (values) => {
    const separators: Record<string, string> = { Hyphen: "-", Space: " ", Period: ".", Underscore: "_" };
    const { passphrase } = await import("@/lib/passphrase-550");
    const result = passphrase(numberIn(values.count, 4, 16, "Word count", true), separators[values.separator], values.cap === "true", values.suffix === "true");
    return { text: result.value + "\n\nEstimated entropy: " + result.entropy.toFixed(1) + " bits", copy: result.value };
  }} />;

export function FileSignatureInspector() {
  const [file, setFile] = useState<File>();
  const output = useOperation<{ text: string; filename: string }>();
  return <form className="card grid min-w-0 gap-4 p-4 sm:p-6" onSubmit={(event) => {
    event.preventDefault();
    void output.run(async (signal) => {
      if (!file) throw new Error("Choose a file to inspect.");
      const header = new Uint8Array(await file.slice(0, 512).arrayBuffer());
      signal.throwIfAborted();
      return jsonResult("file-signature", fileSignature(header, file.name, file.size));
    });
  }}>
    <UploadZone accept={{}} multiple={false} autoSavePdf={false} onFiles={(files) => { output.reset(); setFile(files[0]); }} />
    {file && <p className="break-all text-sm">{file.name}</p>}
    <p className="text-sm text-[var(--desc)]">Reads only the first 512 bytes. A recognized header gives a probable container type. This check cannot establish file safety.</p>
    <Actions label="Inspect file signature" busy={output.busy} reset={() => { output.reset(); setFile(undefined); }} />
    <ToolError message={output.error} />
    {output.result && <Output value={output.result.text} filename={output.result.filename} />}
  </form>;
}

const renameFields: Input[] = [
  { name: "prefix", label: "Prefix", limit: 80 }, { name: "suffix", label: "Suffix", limit: 80 },
  { name: "search", label: "Find literal text", limit: 80 }, { name: "replacement", label: "Replace with", limit: 80 },
  { name: "casing", label: "Basename case", choices: ["Leave as entered", "Lowercase", "Uppercase"] },
  { name: "numbering", label: "Add sequential numbers", type: "checkbox" },
  { name: "start", label: "First sequence number", type: "number", initial: "1", min: 0, max: 999999, step: "1" },
];

export function BulkFileRenamer() {
  const [files, setFiles] = useState<File[]>([]);
  const [values, setValues] = useState(() => initialValues(renameFields));
  const [progress, setProgress] = useState(0);
  const output = useOperation<Blob>();
  let rows: ReturnType<typeof planRename> = [];
  let issue = "";
  if (files.length) {
    try {
      if (files.reduce((sum, file) => sum + file.size, 0) > FILE_BATCH_LIMIT) throw new Error("Files must total 64 MiB or less.");
      rows = planRename(files.map((file) => file.name), {
        prefix: values.prefix, suffix: values.suffix, search: values.search, replacement: values.replacement,
        casing: values.casing, numbering: values.numbering === "true", start: values.start ? Number(values.start) : NaN,
      });
    } catch (error) { issue = error instanceof Error ? error.message : "Could not prepare filenames."; }
  }
  return <form className="card grid min-w-0 gap-4 p-4 sm:p-6" onSubmit={(event) => {
    event.preventDefault(); setProgress(0);
    void output.run((signal) => {
      if (!files.length || issue) throw new Error(issue || "Choose files first.");
      return renameZip(files, rows, signal, setProgress);
    });
  }}>
    <UploadZone accept={{}} multiple autoSavePdf={false} onFiles={(selection) => { output.reset(); setFiles(selection); }} />
    <div className="grid gap-3 sm:grid-cols-2">{renameFields.filter((field) => field.name !== "start" || values.numbering === "true").map((field) =>
      <Control key={field.name} field={field} value={values[field.name]} change={(value) => {
        output.reset(); setValues((old) => ({ ...old, [field.name]: value }));
      }} />)}</div>
    <p className="text-sm text-[var(--desc)]">Exports up to 100 renamed copies in a ZIP. Original file bytes and filenames stay as they are on disk.</p>
    {rows.length > 0 && <div className="max-h-80 overflow-auto" tabIndex={0} aria-label="Filename preview">
      <table className="w-full text-left text-sm">
        <thead><tr><th scope="col" className="p-2">Original</th><th scope="col" className="p-2">ZIP filename</th></tr></thead>
        <tbody>{rows.map((row, index) => <tr key={index}><td className="break-all p-2">{row.original}</td>
          <td className="break-all p-2">{row.name}{row.collision && <strong className="block">Name collision</strong>}</td></tr>)}</tbody>
      </table>
    </div>}
    <Actions label="Downloadable ZIP" busy={output.busy} reset={() => { output.reset(); setFiles([]); setValues(initialValues(renameFields)); }} />
    {output.busy && <progress className="w-full" max={1} value={progress} aria-label="ZIP export progress" />}
    <ToolError message={output.error || issue} />
    {output.result && <ResultCard blob={output.result} filename="renamed-files.zip" preview={false} />}
  </form>;
}
