// Lightweight PDF helpers that must stay usable without pulling in pdf-lib.
export function parsePdfPageRange(spec: string, pageCount: number): number[] {
  if (!Number.isInteger(pageCount) || pageCount < 1) throw new Error("PDF has no pages.");
  const pages: number[] = [];
  for (const part of spec.split(",")) {
    const token = part.trim(); if (!token) continue;
    const match = token.match(/^(\d+)(?:\s*-\s*(\d+))?$/);
    if (!match) throw new Error(`Invalid page range: ${token}`);
    const start = Number(match[1]), end = Number(match[2] ?? match[1]);
    if (start < 1 || end < start || end > pageCount || end - start > 1000) throw new Error(`Page range ${token} is outside the document or too large.`);
    for (let page = start; page <= end; page++) pages.push(page - 1);
    if (pages.length > 2_000) throw new Error("Selection is limited to 2,000 page instances.");
  }
  if (!pages.length) throw new Error("Enter at least one page or range, such as 1,3-5.");
  return pages;
}
