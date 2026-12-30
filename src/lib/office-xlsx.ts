import type * as XLSX from "xlsx";
import { loadXLSX } from "./lazy-deps";
import { loadCheckedOfficeZip } from "@/lib/office-secure";
import type { OfficeReadOptions } from "@/lib/office-zip";
import type { OfficeOutput } from "@/lib/office-expansion";

const XLSX_MIME = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
const MAX_OUTPUT_BYTES = 150 * 1024 * 1024;
const MAX_CELLS = 1_000_000;

export type Workbook = XLSX.WorkBook;

export async function readSafeXlsx(input: ArrayBuffer, options?: OfficeReadOptions & { previewRows?: number }): Promise<Workbook> {
  const XLSX = await loadXLSX();
  const { zip } = await loadCheckedOfficeZip(input, options);
  if (!zip.file("xl/workbook.xml")) throw new Error("This package does not contain an XLSX workbook.");
  if (zip.file("xl/vbaProject.bin") || zip.file("xl/macrosheets/sheet1.xml")) throw new Error("Macro-enabled or macro-sheet workbooks are not supported. Macros are never run.");
  let workbook: Workbook;
  options?.signal?.throwIfAborted();
  const previewRows = options?.previewRows;
  try {
    workbook = XLSX.read(new Uint8Array(input.slice(0)), {
      type: "array", cellFormula: !previewRows, cellStyles: !previewRows, cellDates: false, bookVBA: false,
      ...(previewRows ? { sheetRows: previewRows, cellHTML: false } : {}),
    });
  }
  catch { throw new Error("The XLSX workbook is malformed or unsupported."); }
  if (!workbook.SheetNames.length) throw new Error("The XLSX workbook has no worksheets.");
  return workbook;
}

type XlsxModule = typeof import("xlsx");

function xlsxBlob(workbook: Workbook, filename: string, xlsx: XlsxModule, meta: string): OfficeOutput {
  const output = xlsx.write(workbook, { type: "array", bookType: "xlsx", cellStyles: true }) as ArrayBuffer;
  if (output.byteLength > MAX_OUTPUT_BYTES) throw new Error("Generated workbook exceeds the 150 MB output limit.");
  const bytes = new Uint8Array(output.byteLength); bytes.set(new Uint8Array(output));
  return { blob: new Blob([bytes], { type: XLSX_MIME }), name: filename, meta };
}

function columnLettersToIndex(value: string) {
  let result = 0;
  for (const char of value.toUpperCase()) { if (char < "A" || char > "Z") throw new Error(`Invalid Excel column “${value}”.`); result = result * 26 + char.charCodeAt(0) - 64; }
  return result - 1;
}

function quoteSheet(name: string) { return `'${name.replaceAll("'", "''")}'`; }

function renameFormulaSheetReferences(formula: string, oldSheet: string, newSheet: string) {
  if (/\bINDIRECT\s*\(/i.test(formula)) throw new Error("A formula uses INDIRECT, whose text-based sheet reference cannot be safely rewritten.");
  let output = "", index = 0;
  const updateQualifiedName = (name: string) => {
    const parts = name.split(":");
    if (parts.length > 2) throw new Error("A formula contains a sheet qualifier that cannot be safely rewritten.");
    return parts.map((part) => part.toLocaleLowerCase() === oldSheet.toLocaleLowerCase() ? newSheet : part).join(":");
  };
  while (index < formula.length) {
    const char = formula[index]!;
    if (char === '"') {
      const start = index++;
      while (index < formula.length) { if (formula[index] === '"') { index++; if (formula[index] === '"') { index++; continue; } break; } index++; }
      output += formula.slice(start, index); continue;
    }
    if (char === "[") throw new Error("External or structured workbook references are not rewritten; remove them or rename in a compatible editor.");
    let name = "", end = index, quoted = false;
    if (char === "'") {
      let cursor = index + 1, content = "", closed = false;
      while (cursor < formula.length) {
        if (formula[cursor] === "'") {
          if (formula[cursor + 1] === "'") { content += "'"; cursor += 2; continue; }
          closed = true; cursor++; break;
        }
        content += formula[cursor]!; cursor++;
      }
      if (closed && formula[cursor] === "!") {
        if (/[\[\]]/.test(content)) throw new Error("External workbook references cannot be safely rewritten.");
        name = content; end = cursor + 1; quoted = true;
      }
    } else if (/[A-Za-z0-9_.]/.test(char) && (index === 0 || !/[A-Za-z0-9_.]/.test(formula[index - 1]!))) {
      let cursor = index;
      while (/[A-Za-z0-9_.:]/.test(formula[cursor] ?? "")) cursor++;
      if (formula[cursor] === "!") { name = formula.slice(index, cursor); end = cursor + 1; }
    }
    if (end > index && formula[end - 1] === "!") {
      const updated = updateQualifiedName(name);
      if (updated.toLocaleLowerCase() !== name.toLocaleLowerCase()) output += `${quoteSheet(updated)}!`;
      else output += formula.slice(index, end);
      index = end; continue;
    }
    output += char; index++;
  }
  return output;
}

export async function renameWorksheet(workbook: Workbook, oldSheet: string, newSheetValue: string, fileName: string): Promise<OfficeOutput> {
  const XLSX = await loadXLSX();
  const newSheet = newSheetValue.trim();
  if (!workbook.SheetNames.includes(oldSheet)) throw new Error("Choose an existing worksheet.");
  if (!newSheet || newSheet.length > 31 || /[\[\]:*?\/\\\u0000-\u001f]/.test(newSheet) || /^'|'$/.test(newSheet)) throw new Error("Worksheet names must be 1–31 characters and cannot contain [ ] : * ? / \\ or begin/end with an apostrophe.");
  if (workbook.SheetNames.some((name) => name !== oldSheet && name.toLocaleLowerCase() === newSheet.toLocaleLowerCase())) throw new Error("Another worksheet already uses that name (names are case-insensitive). ");
  let formulasUpdated = 0;
  for (const sheetName of workbook.SheetNames) {
    const sheet = workbook.Sheets[sheetName] as Record<string, any>;
    for (const address of Object.keys(sheet)) {
      if (address.startsWith("!") || !sheet[address]?.f) continue;
      const before = String(sheet[address].f);
      const after = renameFormulaSheetReferences(before, oldSheet, newSheet);
      if (after !== before) { sheet[address].f = after; formulasUpdated++; }
    }
  }
  const definedNames = (workbook.Workbook as any)?.Names as Array<{ Name?: string; Ref?: string; Sheet?: number }> | undefined;
  for (const defined of definedNames ?? []) {
    if (!defined.Ref) continue;
    const before = defined.Ref, after = renameFormulaSheetReferences(before, oldSheet, newSheet);
    if (after !== before) { defined.Ref = after; formulasUpdated++; }
  }
  const sheet = workbook.Sheets[oldSheet];
  delete workbook.Sheets[oldSheet]; workbook.Sheets[newSheet] = sheet;
  workbook.SheetNames[workbook.SheetNames.indexOf(oldSheet)] = newSheet;
  return xlsxBlob(workbook, `${fileName.replace(/\.xlsx$/i, "")}-renamed.xlsx`, XLSX, `Renamed “${oldSheet}” to “${newSheet}” · updated ${formulasUpdated} supported formula/name reference(s). Formulas are stored, not evaluated. INDIRECT, external workbook and structured references are rejected if present in formula text.`);
}

function cellIsMeaningful(cell: any) {
  const style = cell?.s;
  const styled = !!style && typeof style === "object" && Object.keys(style).some((key) => key !== "patternType" || style[key] !== "none");
  return !!cell && (cell.v !== undefined && cell.v !== null && cell.v !== "" || typeof cell.f === "string" && cell.f.length > 0 || cell.F || cell.c?.length || cell.l || styled);
}

type CleanupPreview = { rows: number; columns: number; emptyRows: number; emptyColumns: number; formulaCount: number; mode: "compact-empty-ranges" | "trailing-only"; area: number };

function inspectCleanup(workbook: Workbook, sheetName: string, xlsx: XlsxModule): { worksheet: any; range: XLSX.Range; preview: CleanupPreview; rowEmpty: boolean[]; colEmpty: boolean[] } {
  const worksheet = workbook.Sheets[sheetName];
  if (!worksheet) throw new Error("Choose an existing worksheet.");
  if (!worksheet["!ref"]) return { worksheet, range: { s: { r: 0, c: 0 }, e: { r: -1, c: -1 } }, rowEmpty: [], colEmpty: [], preview: { rows: 0, columns: 0, emptyRows: 0, emptyColumns: 0, formulaCount: 0, mode: "compact-empty-ranges", area: 0 } };
  const range = xlsx.utils.decode_range(worksheet["!ref"] as string), rows = range.e.r - range.s.r + 1, columns = range.e.c - range.s.c + 1, area = rows * columns;
  if (area > MAX_CELLS) throw new Error("The selected worksheet is limited to 1,000,000 cells for blank-range analysis.");
  const rowEmpty = Array.from({ length: rows }, () => true), colEmpty = Array.from({ length: columns }, () => true);
  for (let r = range.s.r; r <= range.e.r; r++) for (let c = range.s.c; c <= range.e.c; c++) {
    const cell = worksheet[xlsx.utils.encode_cell({ r, c })];
    if (cellIsMeaningful(cell)) { rowEmpty[r - range.s.r] = false; colEmpty[c - range.s.c] = false; }
  }
  for (const merge of (worksheet["!merges"] ?? []) as XLSX.Range[]) {
    for (let r = Math.max(range.s.r, merge.s.r); r <= Math.min(range.e.r, merge.e.r); r++) rowEmpty[r - range.s.r] = false;
    for (let c = Math.max(range.s.c, merge.s.c); c <= Math.min(range.e.c, merge.e.c); c++) colEmpty[c - range.s.c] = false;
  }
  let formulaCount = 0;
  for (const name of workbook.SheetNames) for (const address of Object.keys(workbook.Sheets[name] as object)) {
    if (!address.startsWith("!") && typeof (workbook.Sheets[name] as any)[address]?.f === "string") formulaCount++;
  }
  const hasNames = ((workbook.Workbook as any)?.Names?.length ?? 0) > 0;
  const mode = formulaCount || hasNames ? "trailing-only" : "compact-empty-ranges";
  const removableRows = mode === "trailing-only" ? trailingCount(rowEmpty) : rowEmpty.filter(Boolean).length;
  const removableColumns = mode === "trailing-only" ? trailingCount(colEmpty) : colEmpty.filter(Boolean).length;
  return { worksheet, range, rowEmpty, colEmpty, preview: { rows, columns, emptyRows: removableRows, emptyColumns: removableColumns, formulaCount, mode, area } };
}

function trailingCount(items: boolean[]) { let count = 0; for (let index = items.length - 1; index >= 0 && items[index]; index--) count++; return count; }

export async function previewXlsxCleanup(input: ArrayBuffer, sheetName: string): Promise<CleanupPreview> {
  const workbook = await readSafeXlsx(input);
  return inspectCleanup(workbook, sheetName, await loadXLSX()).preview;
}

function compactBlankRanges(worksheet: any, range: XLSX.Range, rowEmpty: boolean[], colEmpty: boolean[], xlsx: XlsxModule) {
  const rowMap = new Map<number, number>(), colMap = new Map<number, number>();
  let next = range.s.r;
  for (let r = range.s.r; r <= range.e.r; r++) if (!rowEmpty[r - range.s.r]) rowMap.set(r, next++);
  next = range.s.c;
  for (let c = range.s.c; c <= range.e.c; c++) if (!colEmpty[c - range.s.c]) colMap.set(c, next++);
  const cells = new Map<string, any>();
  for (const address of Object.keys(worksheet)) {
    if (address.startsWith("!")) continue;
    if (!/^[A-Z]{1,3}\d+$/i.test(address)) continue;
    const decoded = xlsx.utils.decode_cell(address), newRow = rowMap.get(decoded.r), newCol = colMap.get(decoded.c);
    if (newRow === undefined || newCol === undefined) continue;
    cells.set(xlsx.utils.encode_cell({ r: newRow, c: newCol }), worksheet[address]);
    delete worksheet[address];
  }
  for (const [address, cell] of cells) worksheet[address] = cell;
  const merges = worksheet["!merges"] as XLSX.Range[] | undefined;
  if (merges) worksheet["!merges"] = merges.map((merge) => ({ s: { r: rowMap.get(merge.s.r) ?? merge.s.r, c: colMap.get(merge.s.c) ?? merge.s.c }, e: { r: rowMap.get(merge.e.r) ?? merge.e.r, c: colMap.get(merge.e.c) ?? merge.e.c } }));
  let minRow = Number.POSITIVE_INFINITY, minColumn = Number.POSITIVE_INFINITY, maxRow = -1, maxColumn = -1;
  for (const address of cells.keys()) {
    const cell = xlsx.utils.decode_cell(address);
    minRow = Math.min(minRow, cell.r); minColumn = Math.min(minColumn, cell.c); maxRow = Math.max(maxRow, cell.r); maxColumn = Math.max(maxColumn, cell.c);
  }
  if (maxRow < 0) delete worksheet["!ref"];
  else worksheet["!ref"] = xlsx.utils.encode_range({ s: { r: minRow, c: minColumn }, e: { r: maxRow, c: maxColumn } });
}

function trimTrailingBlankRanges(worksheet: any, range: XLSX.Range, rowEmpty: boolean[], colEmpty: boolean[], xlsx: XlsxModule) {
  const rows = trailingCount(rowEmpty), columns = trailingCount(colEmpty);
  for (let r = range.e.r; r > range.e.r - rows; r--) for (let c = range.s.c; c <= range.e.c; c++) delete worksheet[xlsx.utils.encode_cell({ r, c })];
  for (let c = range.e.c; c > range.e.c - columns; c--) for (let r = range.s.r; r <= range.e.r - rows; r++) delete worksheet[xlsx.utils.encode_cell({ r, c })];
  if (rows === range.e.r - range.s.r + 1 || columns === range.e.c - range.s.c + 1) delete worksheet["!ref"];
  else worksheet["!ref"] = xlsx.utils.encode_range({ s: range.s, e: { r: range.e.r - rows, c: range.e.c - columns } });
  return { rows, columns };
}

export async function cleanXlsxWorksheet(input: ArrayBuffer, sheetName: string, fileName: string): Promise<OfficeOutput> {
  const XLSX = await loadXLSX();
  const workbook = await readSafeXlsx(input), inspected = inspectCleanup(workbook, sheetName, XLSX), { worksheet, range, preview } = inspected;
  let removed: { rows: number; columns: number };
  if (preview.mode === "trailing-only") removed = trimTrailingBlankRanges(worksheet, range, inspected.rowEmpty, inspected.colEmpty, XLSX);
  else { compactBlankRanges(worksheet, range, inspected.rowEmpty, inspected.colEmpty, XLSX); removed = { rows: preview.emptyRows, columns: preview.emptyColumns }; }
  const modeText = preview.mode === "trailing-only" ? "Only trailing blank ranges were removed because formulas or named ranges are present; internal blank lines were retained to avoid changing references." : "Empty rows and columns were compacted; formulas and named ranges were absent, so references could not be shifted.";
  return xlsxBlob(workbook, `${fileName.replace(/\.xlsx$/i, "")}-cleaned.xlsx`, XLSX, `${sheetName}: removed ${removed.rows} empty row(s) and ${removed.columns} empty column(s). ${modeText}`);
}

export async function extractXlsxColumns(input: ArrayBuffer, sheetName: string, columnsValue: string, format: "csv" | "json", fileName: string): Promise<OfficeOutput> {
  const XLSX = await loadXLSX();
  const workbook = await readSafeXlsx(input), worksheet = workbook.Sheets[sheetName];
  if (!worksheet) throw new Error("Choose an existing worksheet.");
  if (!worksheet["!ref"]) throw new Error("The selected worksheet is empty.");
  const range = XLSX.utils.decode_range(worksheet["!ref"] as string);
  if ((range.e.r - range.s.r + 1) > 100_000 || (range.e.c - range.s.c + 1) > 10_000) throw new Error("Column export is limited to 100,000 rows and 10,000 source columns.");
  const columns = columnsValue.split(",").map((value) => columnLettersToIndex(value.trim()));
  if (!columns.length || columns.length > 100 || columns.some((column) => column < 0 || column > range.e.c)) throw new Error("Choose 1–100 existing columns, for example A,C or AA.");
  if (new Set(columns).size !== columns.length) throw new Error("Each source column may be selected only once.");
  const rows = XLSX.utils.sheet_to_json(worksheet, { header: 1, raw: true, defval: "", blankrows: true, range }) as unknown[][];
  const selected = rows.map((row) => columns.map((column) => row[column] ?? ""));
  const text = format === "json" ? JSON.stringify(selected, null, 2) : selected.map((row) => row.map((value) => `"${String(value).replaceAll('"', '""')}"`).join(",")).join("\r\n");
  if (text.length > 10_000_000) throw new Error("Column export exceeds the 10,000,000 character output limit.");
  const mime = format === "json" ? "application/json" : "text/csv;charset=utf-8";
  return { blob: new Blob([text], { type: mime }), name: `${fileName.replace(/\.xlsx$/i, "")}-columns.${format}`, meta: `${selected.length} rows · columns ${columnsValue.toUpperCase()} · cached cell values exported; formulas are not recalculated.` };
}

function csv(rows: unknown[][]) { return rows.map((row) => row.map((value) => `"${String(value ?? "").replaceAll('"', '""')}"`).join(",")).join("\r\n"); }

export async function inspectXlsxNames(input: ArrayBuffer, fileName: string): Promise<OfficeOutput> {
  const workbook = await readSafeXlsx(input);
  const names = ((workbook.Workbook as any)?.Names ?? []) as Array<{ Name?: string; Ref?: string; Sheet?: number; Comment?: string; Hidden?: boolean }>;
  const records = names.map((entry) => ({ name: entry.Name ?? "", scope: Number.isInteger(entry.Sheet) ? workbook.SheetNames[entry.Sheet!] ?? "unknown" : "workbook", reference: entry.Ref ?? "", hidden: !!entry.Hidden, comment: entry.Comment ?? "" }));
  const output = csv([["name", "scope", "reference", "hidden", "comment"], ...records.map((row) => [row.name, row.scope, row.reference, row.hidden, row.comment])]);
  return { blob: new Blob([output], { type: "text/csv;charset=utf-8" }), name: `${fileName.replace(/\.xlsx$/i, "")}-named-ranges.csv`, meta: `${records.length} defined name(s) · references are inspected as stored and are not evaluated`, preview: output };
}

export async function inspectXlsxFormulas(input: ArrayBuffer, fileName: string): Promise<OfficeOutput> {
  const workbook = await readSafeXlsx(input), records: Array<[string, string, string, string]> = [];
  for (const sheetName of workbook.SheetNames) {
    const worksheet = workbook.Sheets[sheetName] as Record<string, any>;
    for (const address of Object.keys(worksheet)) {
      if (address.startsWith("!") || typeof worksheet[address]?.f !== "string") continue;
      records.push([sheetName, address, worksheet[address].f, worksheet[address].v === undefined ? "" : String(worksheet[address].v)]);
      if (records.length > 200_000) throw new Error("Formula inventory is limited to 200,000 formula cells.");
    }
  }
  const output = csv([["worksheet", "cell", "formula", "cachedValue"], ...records]);
  return { blob: new Blob([output], { type: "text/csv;charset=utf-8" }), name: `${fileName.replace(/\.xlsx$/i, "")}-formulas.csv`, meta: `${records.length} formula(s) inventoried · formula expressions are not evaluated; cached values may be stale`, preview: output };
}

export { XLSX_MIME };
