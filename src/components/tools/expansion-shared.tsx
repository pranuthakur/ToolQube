"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { ResultCard } from "@/components/result-card";
import { toast } from "@/lib/toast";

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return <label className="grid min-w-0 gap-2 text-sm font-semibold"><span>{label}</span>{children}</label>;
}

export function Select({ label, value, choices, change }: { label: string; value: string; choices: string[]; change: (value: string) => void }) {
  return <Field label={label}><select className="input w-full" value={value} onChange={(event) => change(event.target.value)}>
    {choices.map((choice) => <option key={choice}>{choice}</option>)}
  </select></Field>;
}

export function Copy({ value, label = "Copy output" }: { value: string; label?: string }) {
  return <button type="button" className="btn btn-soft px-4 py-2" onClick={async () => {
    try { await navigator.clipboard.writeText(value); toast("Copied to clipboard."); }
    catch { toast("Clipboard access is unavailable."); }
  }}>{label}</button>;
}

const outputTypes = new Map([["json", "application/json"], ["csv", "text/csv"], ["ics", "text/calendar"], ["css", "text/css"]]);

export function Output({ value, filename, copyValue = value }: { value: string; filename?: string; copyValue?: string }) {
  const blob = useMemo(() => filename ? new Blob([value], {
    type: outputTypes.get(filename.split(".").at(-1) ?? "") ?? "text/plain",
  }) : null, [filename, value]);
  return <div className="grid min-w-0 gap-3">
    <pre aria-label="Output" className="max-h-96 overflow-auto whitespace-pre-wrap break-all rounded-xl bg-[var(--elevated)] p-4 text-sm">{value}</pre>
    <div><Copy value={copyValue} /></div>
    {filename && <ResultCard blob={blob} filename={filename} />}
  </div>;
}

export function useOperation<T>() {
  const current = useRef<AbortController | null>(null);
  const [result, setResult] = useState<T | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => () => current.current?.abort(), []);
  function reset() {
    current.current?.abort();
    current.current = null;
    setResult(null);
    setError("");
    setBusy(false);
  }
  async function run(task: (signal: AbortSignal) => Promise<T> | T) {
    current.current?.abort();
    const controller = new AbortController();
    current.current = controller;
    setBusy(true);
    setError("");
    setResult(null);
    try {
      const next = await task(controller.signal);
      if (!controller.signal.aborted) setResult(next);
    } catch (error) {
      if (!controller.signal.aborted) setError(error instanceof Error ? error.message : "Processing failed.");
    } finally {
      if (!controller.signal.aborted) {
        current.current = null;
        setBusy(false);
      }
    }
  }
  return { run, reset, busy, error, result };
}

export function useObjectUrl(blob: Blob | null) {
  const [resource, setResource] = useState<{ blob: Blob; url: string } | null>(null);
  useEffect(() => {
    if (!blob) { setResource(null); return; }
    const url = URL.createObjectURL(blob);
    setResource({ blob, url });
    return () => URL.revokeObjectURL(url);
  }, [blob]);
  return resource?.blob === blob ? resource.url : undefined;
}

export function Actions({ label, busy, reset }: { label: string; busy: boolean; reset: () => void }) {
  return <div className="flex flex-wrap gap-2">
    <button className="btn btn-primary px-5 py-2.5" disabled={busy}>{busy ? "Processing…" : label}</button>
    <button className="btn btn-soft px-4 py-2" type="button" onClick={reset}>{busy ? "Cancel" : "Reset"}</button>
  </div>;
}

export function ToolError({ message }: { message: string }) {
  return message && <p role="alert" className="whitespace-pre-wrap break-words text-sm font-semibold">{message}</p>;
}
