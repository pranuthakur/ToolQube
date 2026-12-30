"use client";

import { useCallback, useState } from "react";
import type JSZip from "jszip";
import { loadJSZip, loadXLSX } from "@/lib/lazy-deps";
import type * as XLSX from "xlsx";
import { UploadZone } from "@/components/upload-zone";
import { toast } from "@/lib/toast";
import { fmtSize } from "@/lib/utils";
import { ProcessingProgress } from "@/components/processing-progress";
import { ResultCard } from "@/components/result-card";
import { SectionLabel, useProcessor } from "./shared";
import { Shell } from "./shell";
import { loadSafeOfficeZip } from "@/lib/office-zip";

type OfficeKind = "docx-inspector" | "docx-image-extractor" | "docx-metadata-cleaner" | "docx-hyperlink-extractor" | "docx-table-extractor" | "xlsx-inspector" | "xlsx-duplicate-row-remover" | "xlsx-sheet-splitter" | "xlsx-sheet-merger" | "pptx-media-extractor";
interface OfficeFile { name: string; size: number; buffer: ArrayBuffer }
interface OfficeResult { blob: Blob; name: string; meta: string; preview: string }
const MAX_FILE_BYTES = 50 * 1024 * 1024;
const XLSX_MAX_CELLS = 1_000_000;
const WORD_NS = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
const CORE_NS = "http://schemas.openxmlformats.org/package/2006/metadata/core-properties";
const DC_NS = "http://purl.org/dc/elements/1.1/";
const DCTERMS_NS = "http://purl.org/dc/terms/";
const APP_NS = "http://schemas.openxmlformats.org/officeDocument/2006/extended-properties";
const REL_NS = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";

const CONFIG: Record<OfficeKind, { title: string; extension: string; mime: string; action: string; description: string }> = {
  "docx-inspector": { title: "DOCX Document Inspector", extension: ".docx", mime: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", action: "Inspect document", description: "Read supported Word metadata, sections, paragraphs, tables and embedded media locally." },
  "docx-image-extractor": { title: "DOCX Image Extractor", extension: ".docx", mime: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", action: "Extract images", description: "Package embedded Word images for download while keeping their available media filenames." },
  "docx-metadata-cleaner": { title: "DOCX Metadata Cleaner", extension: ".docx", mime: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", action: "Clean metadata", description: "Clear supported personal and document properties from a copy of a Word document." },
  "docx-hyperlink-extractor": { title: "DOCX Hyperlink Extractor", extension: ".docx", mime: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", action: "Extract hyperlinks", description: "List visible hyperlink text, relationship targets and internal anchors from Word content." },
  "docx-table-extractor": { title: "DOCX Table Extractor", extension: ".docx", mime: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", action: "Extract tables", description: "Export detected Word tables as structured JSON or a combined CSV report." },
  "xlsx-inspector": { title: "XLSX Workbook Inspector", extension: ".xlsx", mime: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", action: "Inspect workbook", description: "Report worksheet names, dimensions, cell types, formulas and workbook structure." },
  "xlsx-duplicate-row-remover": { title: "XLSX Duplicate Row Remover", extension: ".xlsx", mime: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", action: "Remove duplicate rows", description: "Remove repeated worksheet rows using all columns or selected 1-based key columns." },
  "xlsx-sheet-splitter": { title: "XLSX Sheet Splitter", extension: ".xlsx", mime: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", action: "Split selected sheets", description: "Export selected worksheets into separate valid Excel workbooks in a ZIP archive." },
  "xlsx-sheet-merger": { title: "XLSX Sheet Merger", extension: ".xlsx", mime: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", action: "Merge selected sheets", description: "Combine selected worksheet rows with configurable header handling into a new workbook." },
  "pptx-media-extractor": { title: "PPTX Media Extractor", extension: ".pptx", mime: "application/vnd.openxmlformats-officedocument.presentationml.presentation", action: "Extract presentation media", description: "Package supported embedded images, audio and video from a PowerPoint presentation." },
};

function safeBaseName(name: string) { return name.replace(/\.[^.]*$/, "").replace(/[^\p{L}\p{N} ._-]+/gu, "_").replace(/^[ .]+|[ .]+$/g, "").slice(0, 100) || "document"; }
function safeLeaf(name: string) { return name.replace(/\\/g, "/").split("/").pop()!.replace(/[<>:"/\\|?*\u0000-\u001f]/g, "_").replace(/^[ .]+|[ .]+$/g, "").slice(0, 140) || "file"; }
function pause() { return new Promise<void>((resolve) => setTimeout(resolve, 0)); }
function csvCell(value: unknown) { return `"${String(value ?? "").replaceAll('"', '""')}"`; }
function toCsv(rows: unknown[][]) { return rows.map((row) => row.map(csvCell).join(",")).join("\r\n"); }

async function loadZip(buffer: ArrayBuffer, kind: OfficeKind) {
  if (buffer.byteLength > MAX_FILE_BYTES) throw new Error("Choose a supported Office file from 22 bytes to 50 MB.");
  const loaded = await loadSafeOfficeZip(buffer);
  if (kind.startsWith("xlsx-") && loaded.zip.file("xl/vbaProject.bin")) throw new Error("Macro-enabled workbooks are not supported. Macros are never executed.");
  return loaded;
}

async function readXml(zip: JSZip, path: string, maxBytes = 15 * 1024 * 1024) {
  const entry = zip.file(path);
  if (!entry) return null;
  const metadata = (entry as unknown as { _data?: { uncompressedSize?: number } })._data;
  if ((metadata?.uncompressedSize ?? 0) > maxBytes) throw new Error(`XML part ${safeLeaf(path)} exceeds its supported size.`);
  const source = await entry.async("string");
  const doc = new DOMParser().parseFromString(source, "application/xml");
  if (doc.querySelector("parsererror")) throw new Error(`Could not parse XML part ${safeLeaf(path)}.`);
  return doc;
}

function xmlText(doc: Document | null, namespace: string, localName: string) {
  return doc?.getElementsByTagNameNS(namespace, localName)[0]?.textContent?.trim() ?? "";
}

function directChildren(element: Element, localName: string) {
  return Array.from(element.children).filter((child) => child.localName === localName);
}

function wordText(element: Element) {
  const values: string[] = [];
  const walk = (current: Element) => {
    for (const child of Array.from(current.children)) {
      if (child.namespaceURI === WORD_NS && child.localName === "tbl") continue;
      if (child.namespaceURI === WORD_NS && child.localName === "t") values.push(child.textContent ?? "");
      else walk(child);
    }
  };
  walk(element);
  return values.join("");
}

function docxMediaPaths(zip: JSZip) {
  return Object.keys(zip.files).filter((name) => !zip.files[name].dir && /^word\/media\/[^/]+$/i.test(name)).sort((a, b) => a.localeCompare(b));
}

async function inspectDocx(zip: JSZip, originalName: string, expandedBytes: number) {
  if (!zip.file("[Content_Types].xml")) throw new Error("This ZIP is missing the Office content types manifest.");
  const document = await readXml(zip, "word/document.xml");
  if (!document) throw new Error("This package does not contain a Word document body.");
  const props = await readXml(zip, "docProps/core.xml", 2 * 1024 * 1024);
  const app = await readXml(zip, "docProps/app.xml", 2 * 1024 * 1024);
  const media = docxMediaPaths(zip).map((path) => ({ name: safeLeaf(path), size: (zip.files[path] as unknown as { _data?: { uncompressedSize?: number } })._data?.uncompressedSize ?? 0 }));
  const sectionCount = document.getElementsByTagNameNS(WORD_NS, "sectPr").length;
  const report = {
    source: safeLeaf(originalName),
    expandedPackageBytes: expandedBytes,
    metadata: { title: xmlText(props, DC_NS, "title"), subject: xmlText(props, DC_NS, "subject"), creator: xmlText(props, DC_NS, "creator"), lastModifiedBy: xmlText(props, CORE_NS, "lastModifiedBy"), created: xmlText(props, DCTERMS_NS, "created"), modified: xmlText(props, DCTERMS_NS, "modified"), application: xmlText(app, APP_NS, "Application"), company: xmlText(app, APP_NS, "Company") },
    structure: { sections: Math.max(1, sectionCount), paragraphs: document.getElementsByTagNameNS(WORD_NS, "p").length, tables: document.getElementsByTagNameNS(WORD_NS, "tbl").length, mediaCount: media.length },
    media,
  };
  return report;
}

async function extractDocxImages(zip: JSZip) {
  const paths = docxMediaPaths(zip);
  if (!paths.length) throw new Error("No embedded Word media files were found.");
  if (paths.length > 500) throw new Error("Image extraction is limited to 500 embedded media files.");
  const { default: JSZip } = await loadJSZip();
  const out = new JSZip();
  const used = new Set<string>();
  for (const path of paths) {
    const source = zip.file(path)!;
    let name = safeLeaf(path), stem = name.replace(/\.[^.]*$/, ""), ext = name.match(/\.[^.]+$/)?.[0] ?? "";
    let serial = 2;
    while (used.has(name.toLowerCase())) name = `${stem}-${serial++}${ext}`;
    used.add(name.toLowerCase());
    out.file(name, await source.async("uint8array"), { binary: true });
  }
  return { blob: await out.generateAsync({ type: "blob", compression: "DEFLATE", compressionOptions: { level: 5 } }), names: [...used] };
}

async function cleanDocxMetadata(zip: JSZip) {
  const serializer = new XMLSerializer();
  const cleared: string[] = [];
  const core = await readXml(zip, "docProps/core.xml", 2 * 1024 * 1024);
  if (core) {
    const properties: Array<[string, string]> = [[DC_NS, "title"], [DC_NS, "subject"], [DC_NS, "creator"], [DC_NS, "description"], [DC_NS, "identifier"], [DC_NS, "language"], [CORE_NS, "lastModifiedBy"], [CORE_NS, "revision"], [CORE_NS, "keywords"], [CORE_NS, "category"], [CORE_NS, "contentStatus"], [DCTERMS_NS, "created"], [DCTERMS_NS, "modified"]];
    for (const [namespace, local] of properties) for (const node of Array.from(core.getElementsByTagNameNS(namespace, local))) { node.textContent = ""; cleared.push(`${node.prefix ?? "property"}:${local}`); }
    zip.file("docProps/core.xml", serializer.serializeToString(core));
  }
  const app = await readXml(zip, "docProps/app.xml", 2 * 1024 * 1024);
  if (app) {
    for (const local of ["Company", "Manager", "HyperlinkBase", "AppVersion"]) for (const node of Array.from(app.getElementsByTagNameNS(APP_NS, local))) { node.textContent = ""; cleared.push(`app:${local}`); }
    zip.file("docProps/app.xml", serializer.serializeToString(app));
  }
  if (!core && !app) throw new Error("This document has no supported core or application properties to clean.");
  const bytes = await zip.generateAsync({ type: "blob", mimeType: CONFIG["docx-metadata-cleaner"].mime, compression: "DEFLATE", compressionOptions: { level: 5 } });
  return { blob: bytes, cleared };
}

async function extractDocxLinks(zip: JSZip) {
  const doc = await readXml(zip, "word/document.xml");
  if (!doc) throw new Error("This package does not contain a Word document body.");
  const rels = await readXml(zip, "word/_rels/document.xml.rels", 5 * 1024 * 1024);
  const targets = new Map<string, { target: string; mode: string }>();
  for (const rel of Array.from(rels?.getElementsByTagNameNS("*", "Relationship") ?? [])) {
    const id = rel.getAttribute("Id"), target = rel.getAttribute("Target"), mode = rel.getAttribute("TargetMode") ?? "Internal";
    if (id && target) targets.set(id, { target, mode });
  }
  const links = Array.from(doc.getElementsByTagNameNS(WORD_NS, "hyperlink")).map((link) => {
    const relation = link.getAttributeNS(REL_NS, "id") ?? link.getAttribute("r:id"), anchor = link.getAttributeNS(WORD_NS, "anchor") ?? link.getAttribute("w:anchor") ?? "";
    const target = relation ? targets.get(relation) : null;
    return [wordText(link), target?.target ?? (anchor ? `#${anchor}` : ""), target?.mode ?? (anchor ? "Internal anchor" : "")];
  }).filter((row) => row[0] || row[1]);
  return links;
}

async function extractDocxTables(zip: JSZip) {
  const doc = await readXml(zip, "word/document.xml");
  if (!doc) throw new Error("This package does not contain a Word document body.");
  const tables = Array.from(doc.getElementsByTagNameNS(WORD_NS, "tbl")).map((table) => {
    const rows = directChildren(table, "tr").map((row) => directChildren(row, "tc").map((cell) => wordText(cell)));
    return rows;
  }).filter((rows) => rows.length > 0);
  if (!tables.length) throw new Error("No Word tables were found.");
  return tables;
}

async function loadWorkbook(buffer: ArrayBuffer, kind: OfficeKind) {
  const loaded = await loadZip(buffer, kind);
  if (!loaded.zip.file("xl/workbook.xml") || !loaded.zip.file("[Content_Types].xml")) throw new Error("This package is missing required XLSX workbook parts.");
  const xlsx = await loadXLSX();
  let workbook: XLSX.WorkBook;
  try { workbook = xlsx.read(new Uint8Array(buffer), { type: "array", cellDates: true, cellStyles: true, bookVBA: false }); }
  catch { throw new Error("The workbook is malformed or uses unsupported Excel features."); }
  if (!workbook.SheetNames.length) throw new Error("The workbook does not contain any worksheets.");
  return { workbook, expandedBytes: loaded.expandedBytes };
}

async function workbookReport(workbook: XLSX.WorkBook, name: string, expandedBytes: number) {
  const xlsx = await loadXLSX();
  let totalCells = 0;
  const sheets = workbook.SheetNames.map((sheetName) => {
    const sheet = workbook.Sheets[sheetName], range = sheet["!ref"] ? xlsx.utils.decode_range(sheet["!ref"]!) : null;
    const keys = Object.keys(sheet).filter((key) => /^[A-Z]{1,3}[1-9]\d*$/i.test(key));
    totalCells += keys.length;
    if (totalCells > XLSX_MAX_CELLS) throw new Error("Workbook inspection is limited to 1,000,000 populated cells.");
    const cellTypes: Record<string, number> = {};
    let formulas = 0;
    for (const key of keys) {
      const cell = sheet[key] as XLSX.CellObject;
      const kind = cell.t ?? "unknown";
      cellTypes[kind] = (cellTypes[kind] ?? 0) + 1;
      if (cell.f) formulas++;
    }
    const hidden = Boolean(workbook.Workbook?.Sheets?.[workbook.SheetNames.indexOf(sheetName)]?.Hidden);
    return { name: sheetName, hidden, dimensions: range ? { rows: range.e.r - range.s.r + 1, columns: range.e.c - range.s.c + 1, address: sheet["!ref"] } : { rows: 0, columns: 0, address: null }, populatedCells: keys.length, formulaCells: formulas, cellTypes };
  });
  return { source: safeLeaf(name), sheetCount: sheets.length, expandedPackageBytes: expandedBytes, populatedCells: totalCells, sheets };
}

function stableCell(cell: XLSX.CellObject | undefined) {
  if (!cell) return "null";
  if (cell.f) return JSON.stringify(["formula", cell.f, cell.v ?? null]);
  const value = cell.v;
  if (value instanceof Date) return JSON.stringify(["date", value.toISOString()]);
  return JSON.stringify([cell.t ?? typeof value, value ?? null]);
}

async function removeDuplicateRows(workbook: XLSX.WorkBook, sheetName: string, columnText: string, header: boolean) {
  const xlsx = await loadXLSX();
  const sheet = workbook.Sheets[sheetName];
  if (!sheet?.["!ref"]) throw new Error("The selected worksheet is empty.");
  const range = xlsx.utils.decode_range(sheet["!ref"]);
  const selectedColumns = columnText.trim() === "*" ? Array.from({ length: range.e.c - range.s.c + 1 }, (_, i) => range.s.c + i) : columnText.split(",").map((value) => {
    const number = Number(value.trim());
    if (!Number.isInteger(number) || number < 1 || number > 16384) throw new Error("Enter * or 1-based column numbers such as 1,3.");
    return number - 1;
  });
  if (!selectedColumns.length || new Set(selectedColumns).size !== selectedColumns.length) throw new Error("Choose one or more unique columns.");
  if (range.e.r - range.s.r + 1 > 250_000 || range.e.c - range.s.c + 1 > 16_384) throw new Error("Worksheet exceeds the supported row or column limit.");
  const rows: number[] = [];
  const seen = new Set<string>();
  for (let r = range.s.r; r <= range.e.r; r++) {
    const key = JSON.stringify(selectedColumns.map((c) => stableCell(sheet[xlsx.utils.encode_cell({ r, c })] as XLSX.CellObject | undefined)));
    if (header && r === range.s.r) { rows.push(r); seen.add(key); continue; }
    if (!seen.has(key)) { seen.add(key); rows.push(r); }
  }
  const removed = range.e.r - range.s.r + 1 - rows.length;
  if (!removed) return { removed, kept: rows.length };
  const merged = (sheet["!merges"] ?? []) as XLSX.Range[];
  const keptRows = new Set(rows);
  for (const merge of merged) for (let r = merge.s.r; r <= merge.e.r; r++) if (!keptRows.has(r)) throw new Error("Duplicate rows intersect merged cells. Unmerge those cells first to preserve their layout.");
  const newRowByOld = new Map(rows.map((oldRow, i) => [oldRow, i]));
  const cells = Object.keys(sheet).filter((key) => /^[A-Z]{1,3}[1-9]\d*$/i.test(key));
  const original = new Map<string, XLSX.CellObject>();
  for (const key of cells) original.set(key, sheet[key] as XLSX.CellObject);
  for (const key of cells) delete sheet[key];
  for (const oldRow of rows) {
    const newRow = newRowByOld.get(oldRow)!;
    for (let c = range.s.c; c <= range.e.c; c++) {
      const oldAddress = xlsx.utils.encode_cell({ r: oldRow, c }), cell = original.get(oldAddress);
      if (cell) sheet[xlsx.utils.encode_cell({ r: newRow, c })] = { ...cell };
    }
  }
  sheet["!ref"] = xlsx.utils.encode_range({ s: { r: 0, c: range.s.c }, e: { r: rows.length - 1, c: range.e.c } });
  if (merged.length) sheet["!merges"] = merged.map((merge) => ({ s: { ...merge.s, r: newRowByOld.get(merge.s.r) ?? merge.s.r }, e: { ...merge.e, r: newRowByOld.get(merge.e.r) ?? merge.e.r } }));
  if (sheet["!rows"]) sheet["!rows"] = rows.map((r) => sheet["!rows"]![r]);
  return { removed, kept: rows.length };
}

async function workbookArrayBuffer(workbook: XLSX.WorkBook) {
  const xlsx = await loadXLSX();
  const output = xlsx.write(workbook, { bookType: "xlsx", type: "array", compression: true, cellStyles: true });
  return output instanceof ArrayBuffer ? output : output.buffer.slice(output.byteOffset, output.byteOffset + output.byteLength) as ArrayBuffer;
}

async function splitWorkbook(workbook: XLSX.WorkBook, selectedSheets: string[]) {
  if (!selectedSheets.length) throw new Error("Select at least one worksheet to export.");
  const { default: JSZip } = await loadJSZip();
  const output = new JSZip(), used = new Set<string>();
  for (const name of selectedSheets) {
    const sheet = workbook.Sheets[name];
    if (!sheet) throw new Error(`Worksheet “${name}” was not found.`);
    let fileName = `${safeLeaf(name)}.xlsx`, suffix = 2;
    while (used.has(fileName.toLowerCase())) fileName = `${safeLeaf(name)}-${suffix++}.xlsx`;
    used.add(fileName.toLowerCase());
    const part: XLSX.WorkBook = { SheetNames: [name], Sheets: { [name]: sheet }, Props: workbook.Props, Custprops: workbook.Custprops, Workbook: { Sheets: [{ name, Hidden: 0 }] } };
    output.file(fileName, new Uint8Array(await workbookArrayBuffer(part)));
  }
  return { blob: await output.generateAsync({ type: "blob", compression: "DEFLATE", compressionOptions: { level: 5 } }), names: [...used] };
}

async function mergeWorkbook(workbook: XLSX.WorkBook, selectedSheets: string[], keepHeader: boolean, includeSource: boolean) {
  const xlsx = await loadXLSX();
  if (selectedSheets.length < 2) throw new Error("Select at least two worksheets to merge.");
  const rows: unknown[][] = [];
  let headerCreated = false;
  for (const name of selectedSheets) {
    const sheet = workbook.Sheets[name];
    if (!sheet) throw new Error(`Worksheet “${name}” was not found.`);
    const sourceRows = xlsx.utils.sheet_to_json<unknown[]>(sheet, { header: 1, raw: true, defval: "", blankrows: false });
    const start = keepHeader && headerCreated ? 1 : 0;
    for (let index = start; index < sourceRows.length; index++) {
      const source = sourceRows[index];
      rows.push(includeSource ? [index === 0 && keepHeader ? "Source sheet" : name, ...source] : source);
    }
    if (sourceRows.length && !headerCreated) {
      if (includeSource && keepHeader) rows[0][0] = "Source sheet";
      headerCreated = true;
    }
  }
  if (!rows.length) throw new Error("The selected worksheets contain no rows to merge.");
  if (rows.length > XLSX_MAX_CELLS) throw new Error("Merged output is limited to 1,000,000 rows.");
  const out = xlsx.utils.book_new();
  xlsx.utils.book_append_sheet(out, xlsx.utils.aoa_to_sheet(rows), "Merged");
  return { workbook: out, rows: rows.length };
}

async function processOffice(kind: OfficeKind, file: OfficeFile, options: { selectedSheet: string; selectedSheets: string[]; columns: string; header: boolean; outputFormat: "json" | "csv"; keepHeader: boolean; includeSource: boolean }, setP: (pct: number, message?: string) => void): Promise<OfficeResult> {
  await pause(); setP(12, "Checking the Office package…");
  if (kind.startsWith("docx-")) {
    const { zip, expandedBytes } = await loadZip(file.buffer, kind);
    if (kind === "docx-inspector") {
      const report = await inspectDocx(zip, file.name, expandedBytes), json = JSON.stringify(report, null, 2);
      return { blob: new Blob([json], { type: "application/json;charset=utf-8" }), name: `${safeBaseName(file.name)}-inspection.json`, meta: `${report.structure.paragraphs} paragraphs · ${report.structure.tables} tables · ${report.structure.mediaCount} media files`, preview: json };
    }
    if (kind === "docx-image-extractor") {
      setP(40, "Extracting embedded image data…");
      const { blob, names } = await extractDocxImages(zip);
      return { blob, name: `${safeBaseName(file.name)}-images.zip`, meta: `${names.length} media files extracted · content remains inert`, preview: names.join("\n") };
    }
    if (kind === "docx-metadata-cleaner") {
      setP(40, "Clearing supported document properties…");
      const { blob, cleared } = await cleanDocxMetadata(zip);
      return { blob, name: `${safeBaseName(file.name)}-metadata-cleaned.docx`, meta: `${cleared.length} supported property values cleared · custom properties are retained`, preview: cleared.join("\n") || "No supported values were populated." };
    }
    if (kind === "docx-hyperlink-extractor") {
      const links = await extractDocxLinks(zip), csv = toCsv([["visibleText", "target", "targetMode"], ...links]);
      return { blob: new Blob([csv], { type: "text/csv;charset=utf-8" }), name: `${safeBaseName(file.name)}-hyperlinks.csv`, meta: `${links.length} hyperlink or internal anchor entries · links were not opened`, preview: csv.slice(0, 12_000) };
    }
    const tables = await extractDocxTables(zip);
    if (options.outputFormat === "json") {
      const json = JSON.stringify(tables.map((rows, index) => ({ table: index + 1, rows })), null, 2);
      return { blob: new Blob([json], { type: "application/json;charset=utf-8" }), name: `${safeBaseName(file.name)}-tables.json`, meta: `${tables.length} tables · cell text only; table formatting is not included`, preview: json.slice(0, 12_000) };
    }
    const maxColumns = Math.max(...tables.flatMap((table) => table.map((row) => row.length)));
    const rows: unknown[][] = [["table", "row", ...Array.from({ length: maxColumns }, (_, i) => `column_${i + 1}`)]];
    tables.forEach((table, t) => table.forEach((row, r) => rows.push([t + 1, r + 1, ...row])));
    const csv = toCsv(rows);
    return { blob: new Blob([csv], { type: "text/csv;charset=utf-8" }), name: `${safeBaseName(file.name)}-tables.csv`, meta: `${tables.length} tables exported · cell text only; formatting and merged-cell layout are not included`, preview: csv.slice(0, 12_000) };
  }

  if (kind === "pptx-media-extractor") {
    const { zip } = await loadZip(file.buffer, kind);
    if (!zip.file("[Content_Types].xml") || !zip.file("ppt/presentation.xml")) throw new Error("This package does not contain a PowerPoint presentation.");
    const paths = Object.keys(zip.files).filter((name) => !zip.files[name].dir && /^ppt\/media\/[^/]+$/i.test(name)).sort((a, b) => a.localeCompare(b));
    if (!paths.length) throw new Error("No embedded images, audio or video media were found.");
    if (paths.length > 500) throw new Error("Media extraction is limited to 500 files.");
    const { default: JSZip } = await loadJSZip();
    const out = new JSZip(), used = new Set<string>();
    for (const path of paths) {
      let name = safeLeaf(path), stem = name.replace(/\.[^.]*$/, ""), ext = name.match(/\.[^.]+$/)?.[0] ?? "", index = 2;
      while (used.has(name.toLowerCase())) name = `${stem}-${index++}${ext}`;
      used.add(name.toLowerCase()); out.file(name, await zip.file(path)!.async("uint8array"));
    }
    const blob = await out.generateAsync({ type: "blob", compression: "DEFLATE", compressionOptions: { level: 5 } });
    return { blob, name: `${safeBaseName(file.name)}-media.zip`, meta: `${paths.length} embedded media files extracted · files are never executed or opened`, preview: [...used].join("\n") };
  }

  const { workbook, expandedBytes } = await loadWorkbook(file.buffer, kind);
  setP(40, "Reading worksheet data…");
  if (kind === "xlsx-inspector") {
    const report = await workbookReport(workbook, file.name, expandedBytes), json = JSON.stringify(report, null, 2);
    return { blob: new Blob([json], { type: "application/json;charset=utf-8" }), name: `${safeBaseName(file.name)}-inspection.json`, meta: `${report.sheetCount} worksheets · ${report.populatedCells} populated cells`, preview: json };
  }
  if (kind === "xlsx-duplicate-row-remover") {
    const changed = await removeDuplicateRows(workbook, options.selectedSheet, options.columns, options.header);
    const out = await workbookArrayBuffer(workbook), blob = new Blob([out], { type: CONFIG[kind].mime });
    return { blob, name: `${safeBaseName(file.name)}-deduplicated.xlsx`, meta: `${changed.removed} duplicate rows removed · formulas and cell objects are carried through; review formulas that reference shifted rows; advanced Excel features may be simplified by the XLSX writer`, preview: `${options.selectedSheet}\n${changed.kept} rows retained\n${changed.removed} duplicate rows removed` };
  }
  if (kind === "xlsx-sheet-splitter") {
    const { blob, names } = await splitWorkbook(workbook, options.selectedSheets);
    return { blob, name: `${safeBaseName(file.name)}-sheets.zip`, meta: `${names.length} single-sheet workbooks · ZIP package`, preview: names.join("\n") };
  }
  const merged = await mergeWorkbook(workbook, options.selectedSheets, options.keepHeader, options.includeSource), out = await workbookArrayBuffer(merged.workbook), blob = new Blob([out], { type: CONFIG[kind].mime });
  return { blob, name: `${safeBaseName(file.name)}-merged.xlsx`, meta: `${merged.rows} merged rows in a new worksheet · formula results are exported as cached values and cell formatting is not retained`, preview: `${options.selectedSheets.join(" + ")}\n${merged.rows} output rows\nFormula cells use their last saved values; formatting is simplified.` };
}

function fileType(kind: OfficeKind) { const ext = CONFIG[kind].extension; return ext === ".docx" ? "wordprocessingml.document" : ext === ".xlsx" ? "spreadsheetml.sheet" : "presentationml.presentation"; }

function ToolOptions({ kind, sheetNames, selectedSheet, setSelectedSheet, selectedSheets, setSelectedSheets, columns, setColumns, header, setHeader, outputFormat, setOutputFormat, keepHeader, setKeepHeader, includeSource, setIncludeSource }: {
  kind: OfficeKind; sheetNames: string[]; selectedSheet: string; setSelectedSheet: (v: string) => void; selectedSheets: string[]; setSelectedSheets: (fn: (v: string[]) => string[]) => void; columns: string; setColumns: (v: string) => void; header: boolean; setHeader: (v: boolean) => void; outputFormat: "json" | "csv"; setOutputFormat: (v: "json" | "csv") => void; keepHeader: boolean; setKeepHeader: (v: boolean) => void; includeSource: boolean; setIncludeSource: (v: boolean) => void;
}) {
  if (kind === "docx-table-extractor") return <label className="block max-w-sm text-sm">Output format<select aria-label="Output format" className="input mt-1 w-full" value={outputFormat} onChange={(e) => setOutputFormat(e.target.value as "json" | "csv")}><option value="json">JSON table arrays</option><option value="csv">Combined CSV</option></select></label>;
  if (kind === "xlsx-duplicate-row-remover") return <div className="card space-y-3 p-4"><label className="block text-sm">Worksheet<select aria-label="Worksheet" className="input mt-1 w-full" value={selectedSheet} onChange={(e) => setSelectedSheet(e.target.value)}>{sheetNames.map((name) => <option key={name}>{name}</option>)}</select></label><label className="block text-sm">Duplicate key columns (1-based)<input aria-label="Duplicate key columns" className="input mt-1 w-full" value={columns} onChange={(e) => setColumns(e.target.value)} placeholder="* or 1,3" /><span className="mt-1 block text-xs text-[var(--muted)]">Use * for whole-row comparison. The first row is treated as headers by default.</span></label><label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={header} onChange={(e) => setHeader(e.target.checked)} className="h-4 w-4 accent-[var(--primary)]" />Keep the first row as a header</label><p className="text-xs text-[var(--muted)]">Formula cells are carried through. Review formulas that reference shifted rows; unsupported advanced Excel features may be simplified when the workbook is written.</p></div>;
  if (kind === "xlsx-sheet-splitter" || kind === "xlsx-sheet-merger") return <div className="card space-y-3 p-4"><SectionLabel>Select worksheets</SectionLabel><div className="grid gap-2 sm:grid-cols-2">{sheetNames.map((name) => <label className="flex items-center gap-2 text-sm" key={name}><input type="checkbox" checked={selectedSheets.includes(name)} onChange={() => setSelectedSheets((current) => current.includes(name) ? current.filter((v) => v !== name) : [...current, name])} className="h-4 w-4 accent-[var(--primary)]" />{name}</label>)}</div>{kind === "xlsx-sheet-merger" && <><label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={keepHeader} onChange={(e) => setKeepHeader(e.target.checked)} className="h-4 w-4 accent-[var(--primary)]" />Use the first selected sheet's header; skip repeated headers on later sheets</label><label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={includeSource} onChange={(e) => setIncludeSource(e.target.checked)} className="h-4 w-4 accent-[var(--primary)]" />Add a source worksheet column</label><p className="text-xs text-[var(--muted)]">Merged output uses saved cell values; formulas become their last cached values and cell formatting is not retained. The source workbook stays unchanged.</p></>}</div>;
  return null;
}

function DocumentTool({ kind }: { kind: OfficeKind }) {
  const [file, setFile] = useState<OfficeFile | null>(null), [sheetNames, setSheetNames] = useState<string[]>([]), [loading, setLoading] = useState(false), [preview, setPreview] = useState("");
  const [selectedSheet, setSelectedSheet] = useState(""), [selectedSheets, setSelectedSheets] = useState<string[]>([]), [columns, setColumns] = useState("*"), [header, setHeader] = useState(true), [outputFormat, setOutputFormat] = useState<"json" | "csv">("json"), [keepHeader, setKeepHeader] = useState(true), [includeSource, setIncludeSource] = useState(false);
  const { progress, result, setResult, busy, run, reset } = useProcessor();
  const clear = () => { setFile(null); setSheetNames([]); setSelectedSheet(""); setSelectedSheets([]); setPreview(""); reset(); };
  const onFiles = useCallback(async (files: File[]) => {
    const candidate = files[0];
    if (!candidate) return;
    const extension = CONFIG[kind].extension;
    if (!candidate.name.toLowerCase().endsWith(extension)) { toast(`Choose a ${extension} file.`); return; }
    if (candidate.size < 22 || candidate.size > MAX_FILE_BYTES) { toast("Office files must be between 22 bytes and 50 MB."); return; }
    setLoading(true);
    try {
      const buffer = await candidate.arrayBuffer();
      const loadedFile = { name: candidate.name, size: candidate.size, buffer };
      let names: string[] = [];
      if (kind.startsWith("xlsx-")) {
        const opened = await loadWorkbook(buffer, kind); names = opened.workbook.SheetNames;
      } else {
        await loadZip(buffer, kind);
      }
      setFile(loadedFile); setSheetNames(names); setSelectedSheet(names[0] ?? ""); setSelectedSheets(names.slice(0, kind === "xlsx-sheet-splitter" ? names.length : 2)); setPreview(""); reset();
    } catch (error) { toast(error instanceof Error ? error.message : "Could not read this Office file."); }
    finally { setLoading(false); }
  }, [kind, reset]);
  const process = () => {
    if (!file) return;
    void run(async (setP) => {
      const output = await processOffice(kind, file, { selectedSheet, selectedSheets, columns, header, outputFormat, keepHeader, includeSource }, setP);
      setPreview(output.preview); setResult({ blob: output.blob, name: output.name, meta: output.meta }); setP(100, "Ready to download.");
    });
  };
  const config = CONFIG[kind];
  const canProcess = Boolean(file) && !loading && (kind === "xlsx-sheet-splitter" ? selectedSheets.length > 0 : kind === "xlsx-sheet-merger" ? selectedSheets.length >= 2 : true);
  const displayFile = file ? <div className="card flex flex-col gap-3 p-4 sm:flex-row sm:items-center"><div className="min-w-0 flex-1"><p className="truncate text-sm font-semibold">{file.name}</p><p className="text-xs text-[var(--muted)]">{fmtSize(file.size)} · local processing · {fileType(kind)}</p></div><button className="btn btn-ghost px-3 py-2 text-xs" onClick={clear}>Choose different file</button></div> : <UploadZone accept={{ [config.mime]: [config.extension] }} multiple={false} onFiles={onFiles} title={`Drop a ${config.extension} file here`} subtitle="or click to browse · processed on this device" />;
  const options = <div className="space-y-4">{loading && <p className="text-sm text-[var(--muted)]" role="status">Checking package structure…</p>}<ToolOptions kind={kind} sheetNames={sheetNames} selectedSheet={selectedSheet} setSelectedSheet={setSelectedSheet} selectedSheets={selectedSheets} setSelectedSheets={setSelectedSheets} columns={columns} setColumns={setColumns} header={header} setHeader={setHeader} outputFormat={outputFormat} setOutputFormat={setOutputFormat} keepHeader={keepHeader} setKeepHeader={setKeepHeader} includeSource={includeSource} setIncludeSource={setIncludeSource} />{kind === "docx-metadata-cleaner" && <p className="text-xs text-[var(--muted)]">Clears common core and application property values. Custom document properties and embedded metadata inside media are not changed.</p>}{kind === "docx-hyperlink-extractor" && <p className="text-xs text-[var(--muted)]">Reports document-body hyperlinks and anchors only. External targets are listed as text and never opened.</p>}{kind === "pptx-media-extractor" && <p className="text-xs text-[var(--muted)]">Extracts package media files without executing macros, scripts, links or embedded content. Maximum 500 assets.</p>}<p className="text-xs text-[var(--muted)]">Safety limits: 50 MB input, 2,000 package entries, 50 MB per expanded file and 150 MB total expanded package.</p></div>;
  const previewNode = preview ? <div className="card space-y-2 p-4" aria-live="polite"><SectionLabel>Result preview</SectionLabel><pre className="max-h-80 overflow-auto whitespace-pre-wrap break-all rounded-lg border border-[var(--line)] bg-[var(--elevated)] p-3 font-mono text-xs">{preview}</pre></div> : null;
  return <Shell upload={displayFile} preview={previewNode} options={options} action={{ label: config.action, disabled: !canProcess, busy: busy || loading, onClick: process }} progress={progress} result={result} onReset={clear} />;
}

export function DocxInspectorTool() { return <DocumentTool kind="docx-inspector" />; }
export function DocxImageExtractorTool() { return <DocumentTool kind="docx-image-extractor" />; }
export function DocxMetadataCleanerTool() { return <DocumentTool kind="docx-metadata-cleaner" />; }
export function DocxHyperlinkExtractorTool() { return <DocumentTool kind="docx-hyperlink-extractor" />; }
export function DocxTableExtractorTool() { return <DocumentTool kind="docx-table-extractor" />; }
export function XlsxInspectorTool() { return <DocumentTool kind="xlsx-inspector" />; }
export function XlsxDuplicateRowRemoverTool() { return <DocumentTool kind="xlsx-duplicate-row-remover" />; }
export function XlsxSheetSplitterTool() { return <DocumentTool kind="xlsx-sheet-splitter" />; }
export function XlsxSheetMergerTool() { return <DocumentTool kind="xlsx-sheet-merger" />; }
export function PptxMediaExtractorTool() { return <DocumentTool kind="pptx-media-extractor" />; }
