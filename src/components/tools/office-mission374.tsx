"use client";

import { useState } from "react";
import { OfficeMissionPanel } from "./office-mission-300-panel";
import { office374 } from "@/lib/office-mission374";

function Input({ label, value, onChange, placeholder = "" }: { label: string; value: string; onChange: (value: string) => void; placeholder?: string }) {
  return <label className="block text-sm">{label}<input className="input mt-1 w-full" value={value} onChange={(event) => onChange(event.target.value)} placeholder={placeholder} /></label>;
}
function OfficeTool({ title, extension, action, note, controls, settings, button = "Process file" }: { title: string; extension: "docx" | "xlsx" | "pptx"; action: string; note: string; controls?: React.ReactNode; settings?: unknown; button?: string }) {
  return <OfficeMissionPanel title={title} extension={extension} button={button} note={note} controls={controls} settings={settings} operation={(buffer, name, _progress, options) => office374(buffer, name, action, options ?? settings)} />;
}

export function DocxTrackedChangesAcceptorTool() { return <OfficeTool title="DOCX Tracked Changes Acceptor" extension="docx" action="acceptTrackedChanges" note="Accepts supported insertion/deletion revision markup in document, header, footer, footnote and endnote parts. Other revision types are rejected." />; }
export function DocxTrackedChangesRejectorTool() { return <OfficeTool title="DOCX Tracked Changes Rejector" extension="docx" action="rejectTrackedChanges" note="Rejects supported insertion/deletion revision markup and restores deleted text. Other revision types are rejected." />; }
export function DocxListNumberingInspectorTool() { return <OfficeTool title="DOCX List Numbering Inspector" extension="docx" action="numbering" note="Reports numbering definitions, levels and direct paragraph numbering references. Style-inherited list assignments are not inferred." />; }
export function XlsxCellFormatInspectorTool() {
  const [sheetName, setSheetName] = useState(""), [range, setRange] = useState("");
  return <OfficeTool title="XLSX Cell Format Inspector" extension="xlsx" action="cellFormats" note="Inspects stored number formats, fonts, fills, borders and alignment for selected cells. Up to 5,000 cells are reported; unsupported style inheritance is not expanded." controls={<div className="grid gap-3 sm:grid-cols-2"><Input label="Worksheet name (blank uses first sheet)" value={sheetName} onChange={setSheetName} /><Input label="Cell or range (blank scans used cells)" value={range} onChange={setRange} placeholder="A1:C20" /></div>} settings={{ sheetName, range }} />;
}
export function XlsxWorkbookProtectionInspectorTool() { return <OfficeTool title="XLSX Workbook Protection Inspector" extension="xlsx" action="protection" note="Reports workbook and worksheet protection flags. Protection metadata is not encryption; encrypted files are rejected and passwords are never guessed." />; }
export function PptxSlideDimensionsEditorTool() {
  const [mode, setMode] = useState("inspect"), [preset, setPreset] = useState("wide"), [width, setWidth] = useState("13.333333"), [height, setHeight] = useState("7.5");
  return <OfficeTool title="PPTX Slide Dimensions Editor" extension="pptx" action="slideSize" button={mode === "inspect" ? "Inspect current dimensions" : "Update slide dimensions"} note="Inspect the current dimensions or edit slide-size metadata. PowerPoint or another editor may not automatically reflow existing content." controls={<div className="grid gap-3 sm:grid-cols-2"><label className="block text-sm">Action<select className="input mt-1 w-full" value={mode} onChange={(event) => setMode(event.target.value)}><option value="inspect">Inspect current dimensions</option><option value="edit">Change dimensions</option></select></label>{mode === "edit" && <><label className="block text-sm">Slide size<select className="input mt-1 w-full" value={preset} onChange={(event) => setPreset(event.target.value)}><option value="wide">Widescreen 16:9</option><option value="standard">Standard 4:3</option><option value="letter">Letter landscape</option><option value="a4">A4 landscape</option><option value="portrait">Widescreen portrait</option><option value="custom">Custom dimensions</option></select></label>{preset === "custom" && <><Input label="Width in inches (1–56)" value={width} onChange={setWidth} /><Input label="Height in inches (1–56)" value={height} onChange={setHeight} /></>}</>}</div>} settings={{ mode, preset, width: Number(width), height: Number(height) }} />;
}
export function PptxThemeInspectorTool() { return <OfficeTool title="PPTX Theme Inspector" extension="pptx" action="theme" note="Reports supported theme colors and major/minor font references reached through slide-master relationships. System colors are not resolved through operating-system settings." />; }
