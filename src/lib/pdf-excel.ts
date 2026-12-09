import { ensurePdfWorker, pdfjsLib } from "./pdf";

export interface ExcelSheet {
  name: string;
  rows: string[][];
}

export interface PdfExcelResult {
  sheets: ExcelSheet[];
  pagesTotal: number;
  pagesWithText: number;
  charsExtracted: number;
}

interface Item {
  str: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

interface Cell {
  x0: number;
  x1: number;
  text: string;
}

const MAX_SHEET_NAME = 31;

function sanitizeSheetName(name: string, used: Set<string>): string {
  let s = name.replace(/[:\\/?*[\]]/g, "-").trim() || "Sheet";
  if (s.length > MAX_SHEET_NAME) s = s.slice(0, MAX_SHEET_NAME);
  let candidate = s;
  let i = 2;
  while (used.has(candidate.toLowerCase())) {
    const suffix = ` (${i++})`;
    candidate = s.slice(0, MAX_SHEET_NAME - suffix.length) + suffix;
  }
  used.add(candidate.toLowerCase());
  return candidate;
}

function median(nums: number[]): number {
  if (!nums.length) return 0;
  const s = [...nums].sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)];
}

/* Split a single text run that contains column gaps (2+ spaces) into
   pseudo-cells with estimated x positions based on character offsets. */
function splitSpacedText(cell: Cell): Cell[] {
  const text = cell.text;
  if (!/\S {2,}\S/.test(text)) return [cell];
  const parts: { text: string; offset: number }[] = [];
  let last = 0;
  for (const m of text.matchAll(/ {2,}/g)) {
    const t = text.slice(last, m.index).trim();
    if (t) parts.push({ text: t, offset: last });
    last = m.index + m[0].length;
  }
  const tail = text.slice(last).trim();
  if (tail) parts.push({ text: tail, offset: last });
  if (parts.length < 2) return [cell];
  const charW = Math.max((cell.x1 - cell.x0) / Math.max(text.length, 1), 1);
  return parts.map((p) => ({
    x0: cell.x0 + p.offset * charW,
    x1: cell.x0 + (p.offset + p.text.length) * charW,
    text: p.text,
  }));
}

/* Group text items into visual lines (rows), then split each row into
   cells by horizontal gaps. Column x-positions are clustered across all
   rows of a page so values line up under shared headers. */
function itemsToGrid(items: Item[]): string[][] {
  if (!items.length) return [];

  const medH = median(items.map((i) => i.h)) || 10;
  const rowTol = Math.max(2.5, medH * 0.45);

  // --- rows: cluster by y (descending = top of page first) ---
  const sorted = [...items].sort((a, b) => b.y - a.y || a.x - b.x);
  const rows: Item[][] = [];
  let cur: Item[] = [];
  let curY = 0;
  for (const it of sorted) {
    if (!cur.length || Math.abs(it.y - curY) <= rowTol) {
      cur.push(it);
      if (cur.length === 1) curY = it.y;
    } else {
      rows.push(cur);
      cur = [it];
      curY = it.y;
    }
  }
  if (cur.length) rows.push(cur);

  // --- cells within each row ---
  const cellGap = Math.max(10, medH * 1.1);
  const rowCells: Cell[][] = rows.map((row) => {
    const rs = [...row].sort((a, b) => a.x - b.x);
    const cells: Cell[] = [];
    let endX = -Infinity;
    for (const it of rs) {
      const gap = it.x - endX;
      const prev = cells[cells.length - 1];
      const piece = it.str.trim();
      if (!piece) continue;
      const right = it.x + Math.max(it.w, 0);
      if (prev && gap <= cellGap) {
        prev.text += (prev.text.endsWith(" ") || piece.startsWith(" ") ? "" : " ") + piece;
        prev.x1 = Math.max(prev.x1, right);
      } else {
        cells.push({ x0: it.x, x1: right, text: piece });
      }
      endX = Math.max(endX, right);
    }
    // a lone run with wide internal gaps → recover columns from spaces
    return cells.flatMap((c) => (cells.length === 1 ? splitSpacedText(c) : [c]));
  });

  // --- cluster column x positions across rows ---
  const allX = rowCells.flat().map((c) => c.x0).sort((a, b) => a - b);
  const colTol = Math.max(14, medH * 1.6);
  const colStarts: number[] = [];
  for (const x of allX) {
    if (!colStarts.length || x - colStarts[colStarts.length - 1] > colTol) {
      colStarts.push(x);
    } else {
      colStarts[colStarts.length - 1] = (colStarts[colStarts.length - 1] + x) / 2;
    }
  }
  const nCols = colStarts.length;
  if (!nCols) return [];

  const grid: string[][] = [];
  for (const cells of rowCells) {
    const row = new Array<string>(nCols).fill("");
    for (const c of cells) {
      let best = 0;
      let bestD = Infinity;
      for (let i = 0; i < nCols; i++) {
        const d = Math.abs(c.x0 - colStarts[i]);
        if (d < bestD) { bestD = d; best = i; }
      }
      row[best] = row[best] ? `${row[best]} ${c.text}` : c.text;
    }
    grid.push(row);
  }

  // --- trim fully-empty trailing columns ---
  let lastCol = nCols - 1;
  while (lastCol >= 0 && grid.every((r) => !r[lastCol])) lastCol--;
  const trimmed = grid.map((r) => r.slice(0, lastCol + 1));

  // drop rows that are entirely empty (shouldn't happen, safety)
  return trimmed.filter((r) => r.some((c) => c.trim() !== ""));
}

export async function pdfToExcelSheets(
  buf: ArrayBuffer,
  onProgress?: (pct: number, msg: string) => void
): Promise<PdfExcelResult> {
  ensurePdfWorker();
  const pdf = await pdfjsLib.getDocument({ data: new Uint8Array(buf.slice(0)) }).promise;
  try {
    const sheets: ExcelSheet[] = [];
    const usedNames = new Set<string>();
    let pagesWithText = 0;
    let charsExtracted = 0;

    for (let i = 1; i <= pdf.numPages; i++) {
      onProgress?.(5 + (i / pdf.numPages) * 85, `Reading page ${i}/${pdf.numPages}…`);
      const page = await pdf.getPage(i);
      const tc = await page.getTextContent();
      const items: Item[] = [];
      for (const it of tc.items) {
        if (!("str" in it) || !it.str || !it.str.trim()) continue;
        const t = it.transform as number[];
        items.push({
          str: it.str,
          x: t[4],
          y: t[5],
          w: typeof it.width === "number" ? it.width : 0,
          h: typeof it.height === "number" && it.height > 0 ? it.height : Math.abs(t[3]) || 10,
        });
      }
      charsExtracted += items.reduce((n, it) => n + it.str.trim().length, 0);
      if (items.length) {
        pagesWithText++;
        const rows = itemsToGrid(items);
        if (rows.length) {
          sheets.push({ name: sanitizeSheetName(`Page ${i}`, usedNames), rows });
        }
      }
      page.cleanup();
    }

    if (!charsExtracted) {
      throw new Error(
        "No extractable text found. This PDF is likely scanned/image-only — OCR is not supported yet."
      );
    }
    onProgress?.(95, "Building workbook…");
    return { sheets, pagesTotal: pdf.numPages, pagesWithText, charsExtracted };
  } finally {
    await pdf.destroy();
  }
}

export async function buildXlsx(sheets: ExcelSheet[]): Promise<Uint8Array> {
  const XLSX = await import("xlsx");
  const wb = XLSX.utils.book_new();
  for (const s of sheets) {
    const ws = XLSX.utils.aoa_to_sheet(s.rows);
    // readable column widths from content
    const widths = s.rows[0]?.map((_, c) => {
      let max = 8;
      for (const r of s.rows) {
        const len = String(r[c] ?? "").length;
        if (len > max) max = len;
      }
      return { wch: Math.min(Math.max(max + 2, 10), 50) };
    }) ?? [];
    ws["!cols"] = widths;
    XLSX.utils.book_append_sheet(wb, ws, s.name.slice(0, MAX_SHEET_NAME));
  }
  return XLSX.write(wb, { type: "array", bookType: "xlsx" }) as Uint8Array;
}
