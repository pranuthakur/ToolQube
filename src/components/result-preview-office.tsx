"use client";

import { useEffect, useState, type ReactNode } from "react";
import { loadXLSX } from "@/lib/lazy-deps";
import type { DocBlock, DocRun } from "@/lib/docx";
import type { readPptxContent } from "@/lib/office-document-b5";
import type { Workbook } from "@/lib/office-xlsx";

type OfficeKind = "docx" | "xlsx" | "pptx";
type Presentation = Awaited<ReturnType<typeof readPptxContent>>;
type SlideContent = Awaited<ReturnType<Presentation["readSlide"]>>;
type OfficeContent =
  | { kind: "docx"; blocks: DocBlock[] }
  | { kind: "xlsx"; workbook: Workbook; utils: typeof import("xlsx").utils }
  | { kind: "pptx"; presentation: Presentation };

const maxExpandedBytes = 32 * 1024 * 1024;
const sheetRows = 100;
const sheetColumns = 20;
const panelClass = "max-h-[54dvh] min-w-0 overflow-auto rounded-xl border border-line bg-elevated";
const noteClass = "text-sm text-muted";
const cellClass = "border border-line px-3 py-2 text-left align-top";

async function readOffice(blob: Blob, kind: OfficeKind, signal: AbortSignal): Promise<OfficeContent> {
  const bytes = await blob.arrayBuffer();
  signal.throwIfAborted();
  const options = { expandedBytes: maxExpandedBytes, signal };
  switch (kind) {
    case "docx": {
      const { parseDocx } = await import("@/lib/docx");
      signal.throwIfAborted();
      return { kind, blocks: await parseDocx(bytes, options) };
    }
    case "xlsx": {
      const [{ readSafeXlsx }, { utils }] = await Promise.all([import("@/lib/office-xlsx"), loadXLSX()]);
      signal.throwIfAborted();
      return { kind, utils, workbook: await readSafeXlsx(bytes, { ...options, previewRows: sheetRows + 1 }) };
    }
    case "pptx": {
      const { readPptxContent } = await import("@/lib/office-document-b5");
      signal.throwIfAborted();
      return { kind, presentation: await readPptxContent(bytes, options) };
    }
  }
}

function previewError(error: unknown) {
  return error instanceof Error ? error.message : "The Office file could not be read.";
}

export function OfficePreview({ blob, kind }: { blob: Blob; kind: OfficeKind }) {
  const [loaded, setLoaded] = useState<{
    blob: Blob;
    kind: OfficeKind;
    result: OfficeContent | string;
  }>();

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    const publish = (result: OfficeContent | string) => {
      if (!signal.aborted) setLoaded({ blob, kind, result });
    };
    void readOffice(blob, kind, signal).then(publish, (error) => publish(previewError(error)));
    return () => controller.abort();
  }, [blob, kind]);

  if (loaded?.blob !== blob || loaded.kind !== kind) return <p role="status">Loading Office preview…</p>;
  const { result } = loaded;
  if (typeof result === "string") return <p role="alert" className="break-words">Unable to preview this file. {result}</p>;
  switch (result.kind) {
    case "docx": return <DocumentContent blocks={result.blocks} />;
    case "xlsx": return <SpreadsheetContent {...result} />;
    case "pptx": return <PresentationContent presentation={result.presentation} />;
  }
}

function DocumentContent({ blocks }: { blocks: DocBlock[] }) {
  // Formatting and structure also consume a budget, even when the source text is empty.
  let remainingNodes = 1400;
  let remainingCharacters = 40_000;
  let truncated = false;
  function take<T>(items: T[], limit: number, render: (item: T, index: number) => ReactNode) {
    const children: ReactNode[] = [];
    for (let index = 0; index < items.length; index++) {
      if (index >= limit || remainingNodes <= 0 || remainingCharacters <= 0) {
        truncated = true;
        break;
      }
      remainingNodes--;
      children.push(render(items[index], index));
    }
    return children;
  }
  function renderRuns(runs: DocRun[]) {
    return take(runs, 300, (run, index) => {
      const text = run.text.slice(0, remainingCharacters);
      remainingCharacters -= text.length;
      if (text.length < run.text.length) truncated = true;
      let child: ReactNode = text;
      if (run.italic) child = <em>{child}</em>;
      if (run.bold) child = <strong>{child}</strong>;
      // Keep hyperlink text; never use targets embedded in the Office package.
      return <span key={index}>{child}</span>;
    });
  }
  const content = take(blocks, 200, (block, index) => {
    switch (block.type) {
      case "heading": return <p key={index} role="heading" aria-level={Math.min(6, block.level + 2)} className="text-base font-semibold">{renderRuns(block.runs)}</p>;
      case "para": return <p key={index}>{renderRuns(block.runs)}</p>;
      case "list": {
        const List = block.ordered ? "ol" : "ul";
        return <List key={index} className={block.ordered ? "list-decimal ps-5" : "list-disc ps-5"}>{take(block.items, 100, (item, itemIndex) => (
          <li key={itemIndex} style={{ marginInlineStart: `${Math.max(0, Math.min(4, item.level))}rem` }}>{renderRuns(item.para.runs)}</li>
        ))}</List>;
      }
      case "table": return (
        <table key={index} aria-label="Document table" className="border-collapse text-sm">
          <tbody>{take(block.rows, 60, (row, rowIndex) => <tr key={rowIndex}>
            {take(row, 20, (cell, colIndex) => <td key={colIndex} className={cellClass}>{renderRuns(cell.runs)}</td>)}
          </tr>)}</tbody>
        </table>
      );
    }
  });
  return (
    <div className="min-w-0 space-y-3">
      <p className={noteClass}>Word content preview with basic formatting. Page layout may differ from Microsoft Word.</p>
      <div className={`${panelClass} space-y-3 whitespace-pre-wrap break-words p-4 text-sm [overflow-wrap:anywhere]`} role="region" aria-label="Document content" tabIndex={0}>
        {content.length ? content : <p>No supported text or tables were found.</p>}
      </div>
      {truncated && <p role="status" className={noteClass}>Preview is truncated. Download to view the full document.</p>}
    </div>
  );
}

function SpreadsheetContent({ workbook, utils }: Extract<OfficeContent, { kind: "xlsx" }>) {
  const [selected, setSelected] = useState(workbook.SheetNames[0]);
  const sheet = workbook.Sheets[selected];
  const reference = sheet?.["!ref"];
  const range = reference ? utils.decode_range(reference) : undefined;
  const fullRange = sheet?.["!fullref"] ? utils.decode_range(sheet["!fullref"]) : range;
  const columns = range ? Array.from({ length: Math.min(sheetColumns, range.e.c - range.s.c + 1) }, (_, index) => range.s.c + index) : [];
  const rows = range ? Array.from({ length: Math.min(sheetRows, range.e.r - range.s.r + 1) }, (_, index) => range.s.r + index) : [];
  let truncated = !!fullRange && (fullRange.e.r - fullRange.s.r >= sheetRows || fullRange.e.c - fullRange.s.c >= sheetColumns || !rows.length);
  const contents = rows.map((r) => (
    <tr key={r}>
      <th scope="row" className={`${cellClass} bg-surface font-medium`}>{r + 1}</th>
      {columns.map((c) => {
        const cell = sheet[utils.encode_cell({ r, c })];
        const value = String(cell?.w ?? cell?.v ?? "");
        if (value.length > 256) truncated = true;
        return <td key={c} className={`${cellClass} min-w-20 max-w-64 whitespace-pre-wrap [overflow-wrap:anywhere]`}>{value.length > 256 ? value.slice(0, 256) + "…" : value}</td>;
      })}
    </tr>
  ));
  return (
    <div className="min-w-0 space-y-3">
      <label className="flex flex-wrap items-center gap-2 text-sm font-medium">
        Worksheet
        <select aria-label="Worksheet" className="input max-w-full sm:w-auto" value={selected} onChange={(event) => setSelected(event.target.value)}>
          {workbook.SheetNames.map((name) => <option key={name} value={name}>{name}</option>)}
        </select>
      </label>
      <p className={noteClass}>Saved cell values. Formula results reflect the last saved calculation.</p>
      <div className={panelClass} role="region" aria-label="Worksheet cells" tabIndex={0}>
        {rows.length ? <table className="min-w-full border-collapse text-sm">
          <thead className="sticky top-0 bg-surface"><tr>
            <th className={cellClass} aria-label="Row number" />
            {columns.map((c) => <th key={c} scope="col" className={cellClass}>{utils.encode_col(c)}</th>)}
          </tr></thead>
          <tbody>{contents}</tbody>
        </table> : <p className="p-4">No saved values in this preview range.</p>}
      </div>
      {truncated && <p role="status" className={noteClass}>Preview is limited to {sheetRows} rows, {sheetColumns} columns and 256 characters per cell.</p>}
    </div>
  );
}

function PresentationContent({ presentation }: { presentation: Presentation }) {
  const [selected, setSelected] = useState(0);
  const [loaded, setLoaded] = useState<{
    index: number;
    result: SlideContent | string;
  }>();

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    const publish = (result: SlideContent | string) => {
      if (!signal.aborted) setLoaded({ index: selected, result });
    };
    void presentation.readSlide(selected, signal).then(publish, (error) => publish(previewError(error)));
    return () => controller.abort();
  }, [presentation, selected]);

  const result = loaded?.index === selected ? loaded.result : undefined;
  return (
    <div className="min-w-0 space-y-3">
      <label className="flex flex-wrap items-center gap-2 text-sm font-medium">
        Slide
        <select aria-label="Slide" className="input max-w-full sm:w-auto" value={selected} onChange={(event) => setSelected(Number(event.target.value))}>
          {Array.from({ length: presentation.slideCount }, (_, index) => <option key={index} value={index}>Slide {index + 1} of {presentation.slideCount}</option>)}
        </select>
      </label>
      <p className={noteClass}>PowerPoint content preview. Text appears in package order. Artwork and slide layout are omitted.</p>
      <div className={`${panelClass} space-y-2 whitespace-pre-wrap p-4 text-sm [overflow-wrap:anywhere]`} role="region" aria-label="Slide content" tabIndex={0}>
        {result === undefined ? <p role="status">Loading slide…</p>
          : typeof result === "string" ? <p role="alert">Unable to preview this slide. {result}</p>
          : result.lines.length ? result.lines.map((line, index) => <p key={index}>{line}</p>)
          : <p>No supported text was found on this slide.</p>}
      </div>
      {result && typeof result !== "string" && result.truncated && <p role="status" className={noteClass}>Slide text is truncated.</p>}
    </div>
  );
}
