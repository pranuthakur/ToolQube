"use client";

import { useState } from "react";
import { OfficeMissionPanel } from "./office-mission-300-panel";
import { inspectDocxFieldCodes, inspectDocxToc, inspectPptxHyperlinks, inspectXlsxConditionalFormatting, inspectXlsxDataValidations, inspectXlsxExternalLinks, inspectXlsxHiddenSheets, inspectXlsxMergedCells, setPptxSlideVisibility, setXlsxSheetVisibility } from "@/lib/office-mission-300";

export function DocxFieldCodeInspectorTool() {
  return <OfficeMissionPanel title="DOCX Field Code Inspector" extension="docx" button="Inspect field codes" operation={(buffer, name) => inspectDocxFieldCodes(buffer, name)} note="Lists supported simple and complex field instructions with cached result text. Fields are not recalculated and incomplete markers are identified." />;
}

export function DocxTocInspectorTool() {
  return <OfficeMissionPanel title="DOCX Table of Contents Inspector" extension="docx" button="Inspect table of contents" operation={(buffer, name) => inspectDocxToc(buffer, name)} note="Reports stored TOC field instructions and detectable TOC-style or anchored paragraphs. Word pagination is not reproduced." />;
}

export function XlsxHiddenSheetInspectorTool() {
  return <OfficeMissionPanel title="XLSX Hidden Sheet Inspector" extension="xlsx" button="Inspect sheet visibility" operation={(buffer, name) => inspectXlsxHiddenSheets(buffer, name)} note="Reads workbook sheet visibility metadata for visible, hidden and very hidden worksheets. It does not open or calculate formulas." />;
}

export function XlsxSheetVisibilityEditorTool() {
  const [sheet, setSheet] = useState(""), [state, setState] = useState<"visible" | "hidden" | "veryHidden">("hidden");
  const controls = <div className="grid gap-3 sm:grid-cols-2"><label className="block text-sm">Worksheet name<input aria-label="Worksheet name" className="input mt-1 w-full" maxLength={31} value={sheet} onChange={(event) => setSheet(event.target.value)} placeholder="Enter exact worksheet name" /></label><label className="block text-sm">Visibility<select aria-label="Worksheet visibility" className="input mt-1 w-full" value={state} onChange={(event) => setState(event.target.value as typeof state)}><option value="visible">Visible</option><option value="hidden">Hidden</option><option value="veryHidden">Very hidden</option></select></label></div>;
  return <OfficeMissionPanel title="XLSX Sheet Visibility Editor" extension="xlsx" button="Update worksheet visibility" operation={(buffer, name) => setXlsxSheetVisibility(buffer, name, sheet.trim(), state)} settings={{ sheet, state }} controls={controls} note="Enter the exact worksheet name. The workbook package is edited directly to preserve unrelated parts; at least one sheet must remain visible." />;
}

export function XlsxDataValidationInspectorTool() {
  return <OfficeMissionPanel title="XLSX Data Validation Inspector" extension="xlsx" button="Inspect validation rules" operation={(buffer, name) => inspectXlsxDataValidations(buffer, name)} note="Lists supported validation types, cell ranges, formulas and prompts. Formulas are reported as stored and are not evaluated." />;
}

export function XlsxConditionalFormattingInspectorTool() {
  return <OfficeMissionPanel title="XLSX Conditional Formatting Inspector" extension="xlsx" button="Inspect formatting rules" operation={(buffer, name) => inspectXlsxConditionalFormatting(buffer, name)} note="Reports standard rule types, priorities, formulas and ranges. Vendor extension-based formats may not be represented completely." />;
}

export function XlsxExternalLinkInspectorTool() {
  return <OfficeMissionPanel title="XLSX External Link Inspector" extension="xlsx" button="Inspect external references" operation={(buffer, name) => inspectXlsxExternalLinks(buffer, name)} note="Reports stored external workbook targets and supported formulas. External links are never opened or fetched." />;
}

export function XlsxMergedCellInspectorTool() {
  return <OfficeMissionPanel title="XLSX Merged Cell Inspector" extension="xlsx" button="Inspect merged ranges" operation={(buffer, name) => inspectXlsxMergedCells(buffer, name)} note="Reports worksheet ranges and the number of cells covered by each merge without changing the workbook." />;
}

export function PptxHyperlinkInspectorTool() {
  return <OfficeMissionPanel title="PPTX Hyperlink Inspector" extension="pptx" button="Inspect slide hyperlinks" operation={(buffer, name) => inspectPptxHyperlinks(buffer, name)} note="Lists slide hyperlink annotations, linked text and local package relationship targets. No hyperlink target is opened." />;
}

export function PptxSlideVisibilityEditorTool() {
  const [slide, setSlide] = useState(1), [visible, setVisible] = useState(false);
  const controls = <div className="grid gap-3 sm:grid-cols-2"><label className="block text-sm">Slide number<input aria-label="Slide number" className="input mt-1 w-full" type="number" min="1" step="1" value={slide} onChange={(event) => setSlide(Math.max(1, Number(event.target.value) || 1))} /></label><label className="flex items-center gap-2 self-end pb-2 text-sm"><input type="checkbox" aria-label="Make slide visible" checked={visible} onChange={(event) => setVisible(event.target.checked)} />Make selected slide visible</label></div>;
  return <OfficeMissionPanel title="PPTX Slide Visibility Editor" extension="pptx" button="Update slide visibility" operation={(buffer, name) => setPptxSlideVisibility(buffer, name, slide, visible)} settings={{ slide, visible }} controls={controls} note="Changes the selected slide's hidden setting while preserving slide order, relationships and media. At least one slide must remain visible." />;
}
