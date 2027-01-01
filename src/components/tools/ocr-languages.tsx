"use client";

import { useEffect, useState } from "react";
import { models } from "@/lib/ocr-models.json";
import { fmtSize } from "@/lib/file-download";

const preference = "toolqube.ocr.languages";
const byCode = new Map(models.map(m => [m.code, m]));

export function useOcrLanguages() {
  const [codes, setCodes] = useState(["eng"]);
  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(preference) ?? "null");
      if (Array.isArray(saved) && saved.length && saved.every(c => byCode.has(c))) {
        setCodes([...new Set<string>(saved)]);
      }
    } catch { /* Private browsing or malformed preference */ }
  }, []);
  function choose(next: string[]) {
    setCodes(next);
    try {
      if (next.length) localStorage.setItem(preference, JSON.stringify(next));
      else localStorage.removeItem(preference);
    } catch { /* Keep the current session selection */ }
  }
  return { codes, choose, selected: codes.map(code => byCode.get(code)!) };
}

export function OcrLanguages({ codes, choose, selected }: ReturnType<typeof useOcrLanguages>) {
  const [search, setSearch] = useState("");
  const matches = models.filter(m => [m.name, m.native, m.code].some(value =>
    value.toLowerCase().includes(search.toLowerCase().trim())));
  return <div className="space-y-2 pt-3 text-sm">
    <div className="flex flex-wrap items-center gap-2">
      <strong>OCR languages</strong>
      <button type="button" className="btn btn-soft px-3 py-1" onClick={() => choose(["hin", "eng"])}>Hindi + English</button>
      <button type="button" className="btn btn-ghost px-3 py-1" onClick={() => choose(["eng"])}>English only</button>
    </div>
    <div className="flex flex-wrap gap-2">{selected.map(m =>
      <button type="button" key={m.code} aria-label={"Remove " + m.name} className="btn btn-soft px-3 py-1" onClick={() => choose(codes.filter(c => c !== m.code))}>{m.name} ×</button>
    )}</div>
    <details className="rounded-lg border border-[var(--line)] p-3">
      <summary className="cursor-pointer">Choose languages ({models.length} models)</summary>
      <input type="search" aria-label="Search languages" placeholder="Search by English or native name" dir="auto"
        className="input my-2 w-full" value={search} onChange={e => setSearch(e.target.value)} />
      <div className="max-h-60 overflow-y-auto">
        {matches.map(m => <label key={m.code} className="flex cursor-pointer items-center gap-2 py-2">
          <input type="checkbox" checked={codes.includes(m.code)} onChange={e =>
            choose(e.target.checked ? [...codes, m.code] : codes.filter(c => c !== m.code))} />
          <span>{m.name} · <bdi>{m.native}</bdi></span>
          <span className="ml-auto whitespace-nowrap text-xs">{fmtSize(m.size)}</span>
        </label>)}
        {!matches.length && <p>No matching languages.</p>}
      </div>
    </details>
    <p>{selected.length ? "Selected models · " + fmtSize(selected.reduce((s,m) => s+m.size, 0)) : "Choose at least one language."}</p>
    <p className="text-xs text-[var(--muted)]">English is included. Other models download from GitHub when you run OCR and are cached when storage allows. Your PDF stays on this device. Select only the languages on the page to reduce memory use and recognition errors.</p>
  </div>;
}
