"use client";

import { useId, useRef, useState } from "react";
import { ResultCard } from "@/components/result-card";
import { Actions, Field, Output, Select, ToolError, useOperation } from "./expansion-shared";
import { INPUT_LIMIT } from "@/lib/mission-550-input";

export type Input = {
  name: string; label: string; initial?: string; checked?: boolean; choices?: string[]; suggestions?: string[];
  type?: "area" | "number" | "password" | "checkbox" | "date" | "datetime-local" | "color" | "time";
  min?: number; max?: number; step?: string; limit?: number; rows?: number;
};

export type Values = Record<string, string>;
export type TextResult = { text: string; filename?: string; copy?: string; attachments?: { filename: string; text: string; type: string }[] };
export const jsonResult = (name: string, value: unknown) => ({ text: JSON.stringify(value, null, 2), filename: name + ".json" });

export function Control({ field, value, change }: { field: Input; value: string; change: (value: string) => void }) {
  const optionsId = useId();
  if (field.choices) return <Select label={field.label} choices={field.choices} value={value} change={change} />;
  return <Field label={field.label}>{field.type === "area" ?
    <textarea className="input w-full font-mono" rows={field.rows ?? 6} spellCheck={false} maxLength={field.limit ?? INPUT_LIMIT} value={value} onChange={(e) => change(e.target.value)} />
    : <input className={field.type === "checkbox" ? "size-5" : "input w-full min-w-0"} type={field.type ?? "text"} list={field.suggestions ? optionsId : undefined}
      autoComplete={field.type === "password" ? "off" : undefined} min={field.min} max={field.max} step={field.step ?? (field.type === "number" ? "any" : undefined)}
      maxLength={field.limit ?? 1024} value={field.type === "checkbox" ? undefined : value} checked={field.type === "checkbox" ? value === "true" : undefined}
      onChange={(e) => change(field.type === "checkbox" ? String(e.target.checked) : e.target.value)} />}
    {field.suggestions && <datalist id={optionsId}>{field.suggestions.map((choice) => <option key={choice} value={choice} />)}</datalist>}
  </Field>;
}

export function initialValues(fields: Input[]): Values {
  return Object.fromEntries(fields.map((field) => [field.name, field.initial ?? field.choices?.[0] ?? (field.checked ? "true" : "")]));
}

export function TextWorkspace({ fields, action, note, run, importSource }: {
  fields: Input[]; action: string; note?: string; run: (values: Values, signal: AbortSignal) => TextResult | Promise<TextResult>;
  importSource?: string;
}) {
  const [values, setValues] = useState(() => initialValues(fields));
  const output = useOperation<TextResult>();
  const importer = useOperation<string>();
  const upload = useRef<HTMLInputElement>(null);
  function change(name: string, value: string) {
    output.reset();
    importer.reset();
    setValues((previous) => ({ ...previous, [name]: value }));
  }
  return <form className="card grid min-w-0 gap-4 p-4 sm:p-6" onSubmit={(e) => {
    e.preventDefault();
    void output.run((signal) => run(values, signal));
  }}>
    {importSource && <Field label="Import local JSON or YAML">
      <input ref={upload} type="file" accept=".yaml,.yml,.json" disabled={importer.busy} className="input w-full min-w-0"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (!file) return;
          output.reset();
          void importer.run(async (signal) => {
            if (!file.size || file.size > INPUT_LIMIT * 4) throw new Error("Choose a non-empty configuration file up to 128 KiB.");
            const value = await file.text();
            signal.throwIfAborted();
            if (value.length > INPUT_LIMIT) throw new Error("Configuration exceeds 32,768 characters.");
            setValues((previous) => ({ ...previous, [importSource]: value }));
            return value;
          });
        }} />
    </Field>}
    <div className="grid min-w-0 gap-4 sm:grid-cols-2">
      {fields.map((field) => <div className={field.type === "area" ? "min-w-0 sm:col-span-2" : "min-w-0"} key={field.name}>
        <Control field={field} value={values[field.name]} change={(value) => change(field.name, value)} />
      </div>)}
    </div>
    {note && <p className="text-sm text-[var(--desc)]">{note}</p>}
    <Actions label={action} busy={output.busy || importer.busy} reset={() => {
      output.reset(); importer.reset(); setValues(initialValues(fields));
      if (upload.current) upload.current.value = "";
    }} />
    <ToolError message={output.error || importer.error} />
    {output.result && <Output value={output.result.text} filename={output.result.filename} copyValue={output.result.copy} />}
    {output.result?.attachments?.map((file) => <ResultCard key={file.filename}
      filename={file.filename} blob={new Blob([file.text], { type: file.type })} />)}
  </form>;
}
