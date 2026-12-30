"use client";

import { useMemo } from "react";
import Papa from "papaparse";

const tableRows = 80;
const tableColumns = 24;

export default function DelimitedTable({ text, format, truncated }: {
  text: string;
  format: "csv" | "tsv";
  truncated: boolean;
}) {
  const { data, errors } = useMemo(() => Papa.parse<string[]>(text, {
    delimiter: format === "tsv" ? "\t" : "",
    preview: tableRows + 1,
    skipEmptyLines: "greedy",
  }), [format, text]);
  const columns = Math.min(tableColumns, Math.max(0, ...data.map((row) => row.length)));
  if (!columns) return <p role="status">There are no rows to display.</p>;
  const limited = truncated || data.length > tableRows
    || data.some((row) => row.length > tableColumns || row.some((cell) => cell.length > 500));
  return (
    <div className="min-w-0 space-y-2">
      {(limited || errors.some((error) => error.code === "MissingQuotes")) && (
        <p className="text-xs text-[var(--muted)]">The table display is limited. Use Source or Download to inspect the original data.</p>
      )}
      <div className="max-h-[55dvh] overflow-auto rounded-xl border border-[var(--line)]" tabIndex={0} aria-label="Data table">
        <table className="w-full text-left text-sm">
          <thead className="bg-[var(--elevated)]">
            <tr><th scope="col" className="p-2">Row</th>{Array.from({ length: columns }, (_, column) => (
              <th key={column} scope="col" className="p-2">Column {column + 1}</th>
            ))}</tr>
          </thead>
          <tbody>{data.slice(0, tableRows).map((row, index) => (
            <tr key={index} className="border-t border-[var(--line)]">
              <th scope="row" className="p-2 font-mono text-xs">{index + 1}</th>
              {Array.from({ length: columns }, (_, column) => (
                <td key={column} className="min-w-24 max-w-72 p-2 wrap-anywhere whitespace-pre-wrap">
                  {row[column]?.slice(0, 500)}{(row[column]?.length ?? 0) > 500 && "…"}
                </td>
              ))}
            </tr>
          ))}</tbody>
        </table>
      </div>
    </div>
  );
}
