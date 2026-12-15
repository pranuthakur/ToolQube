"use client";

import { useState } from "react";
import { OfficeMissionPanel } from "./office-mission-300-panel";
import { extractDocxEndnotes, extractDocxFootnotes, extractDocxHeadersFooters, inspectDocxBookmarks, removeDocxHeadersFooters } from "@/lib/office-mission-300";

function Format({ value, onChange }: { value: "text" | "markdown" | "json"; onChange: (value: "text" | "markdown" | "json") => void }) {
  return <label className="block text-sm">Output format<select aria-label="Output format" className="input mt-1 w-full" value={value} onChange={(event) => onChange(event.target.value as typeof value)}><option value="text">Plain text</option><option value="markdown">Markdown</option><option value="json">JSON</option></select></label>;
}

export function DocxHeaderFooterExtractorTool() {
  const [format, setFormat] = useState<"text" | "json">("json");
  const controls = <label className="block text-sm">Output format<select aria-label="Output format" className="input mt-1 w-full" value={format} onChange={(event) => setFormat(event.target.value as typeof format)}><option value="text">Plain text</option><option value="json">JSON</option></select></label>;
  return <OfficeMissionPanel title="DOCX Header and Footer Extractor" extension="docx" button="Extract header/footer text" operation={(buffer, name) => extractDocxHeadersFooters(buffer, name, format)} note="Uses section references and their internal package relationships; unreferenced orphan parts are not included." controls={controls} />;
}

export function DocxHeaderFooterRemoverTool() {
  const [headers, setHeaders] = useState(true), [footers, setFooters] = useState(true);
  const controls = <div className="grid gap-2 sm:grid-cols-2"><label className="flex items-center gap-2 text-sm"><input type="checkbox" aria-label="Remove headers" checked={headers} onChange={(event) => setHeaders(event.target.checked)} />Remove headers</label><label className="flex items-center gap-2 text-sm"><input type="checkbox" aria-label="Remove footers" checked={footers} onChange={(event) => setFooters(event.target.checked)} />Remove footers</label></div>;
  return <OfficeMissionPanel title="DOCX Header and Footer Remover" extension="docx" button="Remove selected parts" operation={(buffer, name, progress) => removeDocxHeadersFooters(buffer, name, headers, footers, progress)} settings={{ headers, footers }} controls={controls} note="Removes section references, relationships, unreferenced matching parts and content-type overrides for the selected header/footer kinds." />;
}

export function DocxFootnoteExtractorTool() {
  const [format, setFormat] = useState<"text" | "markdown" | "json">("json");
  return <OfficeMissionPanel title="DOCX Footnote Extractor" extension="docx" button="Extract footnotes" operation={(buffer, name) => extractDocxFootnotes(buffer, name, format)} controls={<Format value={format} onChange={setFormat} />} note="Orders stored notes by references in the main document, then appends unreferenced notes in package order." />;
}

export function DocxEndnoteExtractorTool() {
  const [format, setFormat] = useState<"text" | "markdown" | "json">("json");
  return <OfficeMissionPanel title="DOCX Endnote Extractor" extension="docx" button="Extract endnotes" operation={(buffer, name) => extractDocxEndnotes(buffer, name, format)} controls={<Format value={format} onChange={setFormat} />} note="Reports note identifiers and available references in document order; notes not referenced in the main text are listed after referenced notes." />;
}

export function DocxBookmarkInspectorTool() {
  return <OfficeMissionPanel title="DOCX Bookmark Inspector" extension="docx" button="Inspect bookmarks" operation={(buffer, name) => inspectDocxBookmarks(buffer, name)} note="Reports supported bookmark start/end pairs, duplicate names and IDs, unmatched markers and text from the containing paragraph." />;
}
