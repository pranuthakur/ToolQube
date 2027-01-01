"use client";

import { pageList, useLatestRead } from "./pdf-guidance";

import { GuidedInput, InputGuidance } from "./media-guidance";

import { useCallback, useMemo, useState } from "react";
import { Copy, Download, Eraser } from "lucide-react";
import { UploadZone } from "@/components/upload-zone";
import { ResultCard } from "@/components/result-card";
import { PDF_ACCEPT, baseName, downloadBlob, fmtSize } from "@/lib/utils";
import { toast } from "@/lib/toast";
import { SectionLabel, useProcessor, type PdfFile } from "./shared";

type PageText = { page: number; text: string; chars: number };
function parseRange(value: string, pages: PageText[]) {
  return value.trim().toLowerCase() === "all" ? { pages: pages.map(p => p.page), error: "" } : pageList(value, pages.length);
}

export function PdfToTextTool() {
  const [file, setFile] = useState<PdfFile | null>(null); const [pages, setPages] = useState<PageText[]>([]); const [range, setRange] = useState("all"); const [text, setText] = useState(""); const { result, setResult, reset } = useProcessor();
  const { pages: selected, error } = useMemo(() => parseRange(range, pages), [range, pages]);
  const begin = useLatestRead();
  const rebuild = (which: number[], source = pages) => setText(which.map((n) => { const p = source.find((x) => x.page === n)!; return `--- Page ${n} ---\n${p.text}`; }).join("\n\n").trim());
  const addFile = useCallback(async (fs: File[]) => { const f = fs[0]; if (!f) return; const current = begin(); try { const { ensurePdfWorker, loadPdfDocument } = await import("@/lib/pdf-view"); ensurePdfWorker(); const buf = await f.arrayBuffer(); const pdf = await loadPdfDocument(new Uint8Array(buf.slice(0))); const out: PageText[] = []; try { for (let n = 1; n <= pdf.numPages; n++) { if (!current()) return; const content = await (await pdf.getPage(n)).getTextContent(); const lines: string[] = []; let line = ""; for (const item of content.items) { if (!("str" in item)) continue; line += item.str; if (item.hasEOL) { lines.push(line.trim()); line = ""; } else if (item.str.trim()) line += " "; } if (line.trim()) lines.push(line.trim()); const value = lines.join("\n").replace(/\n{3,}/g, "\n\n"); out.push({ page: n, text: value, chars: value.length }); } } finally { await pdf.destroy(); } if (!current()) return; setFile({ id: 1, name: f.name, size: f.size, buf }); setPages(out); setRange("all"); rebuild(out.map((p) => p.page), out); setResult(null); if (!out.some((p) => p.chars)) toast("⚠ No selectable text found. Scanned PDFs require OCR."); } catch { if (!current()) return; toast("⚠ Could not read that PDF. It may be corrupted or password-protected."); } }, [setResult]);
  const makeResult = () => { if (!text.trim()) { toast("⚠ There is no extracted text to download."); return; } const blob = new Blob([text], { type: "text/plain;charset=utf-8" }); setResult({ blob, name: `${baseName(file?.name ?? "document")}.txt`, meta: `${selected.length} page${selected.length === 1 ? "" : "s"} · ${text.length.toLocaleString()} characters` }); };
  const clear = () => { begin(); setFile(null); setPages([]); setText(""); setRange("all"); reset(); };
  return <div className="space-y-6">{!file ? <UploadZone accept={PDF_ACCEPT} multiple={false} onFiles={(f) => void addFile(f)} title="Drop a PDF here" subtitle="Selectable text is extracted locally — scanned PDFs need OCR" /> : <><div className="card flex flex-wrap items-center gap-3 p-4"><div className="min-w-0 flex-1"><p className="truncate font-semibold">{file.name}</p><p className="text-xs text-[var(--muted)]">{fmtSize(file.size)} · {pages.length} pages · {pages.reduce((n, p) => n + p.chars, 0).toLocaleString()} extracted characters</p></div><label className="label-mono">Pages<GuidedInput error={error} className="input ml-2 w-40 py-2" value={range} onChange={(e) => { setRange(e.target.value); reset(); const r = parseRange(e.target.value, pages); if (!r.error) rebuild(r.pages); }} aria-label="Page range" placeholder="all or 1-3,5" /></label><button className="btn btn-ghost px-3 py-2 text-xs" onClick={clear}><Eraser size={14} /> Start over</button></div><InputGuidance>Enter all or pages from 1 to {pages.length}. Duplicates appear once in document order.</InputGuidance><div className="card space-y-3 p-5"><div className="flex flex-wrap items-center gap-2"><SectionLabel>Editable extracted text</SectionLabel><button className="btn btn-soft ml-auto px-3 py-2 text-xs" disabled={!!error} onClick={() => void navigator.clipboard.writeText(text).then(() => toast("📋 Copied to clipboard.")).catch(() => toast("⚠ Clipboard is unavailable."))}><Copy size={14} /> Copy</button><button className="btn btn-primary px-3 py-2 text-xs" disabled={!!error} onClick={makeResult}><Download size={14} /> Prepare .txt</button></div><textarea className="input min-h-[360px] w-full resize-y font-mono text-sm leading-relaxed" value={text} onChange={(e) => setText(e.target.value)} aria-label="Extracted text" />{pages.some((p) => !p.chars) && <p className="text-xs text-[var(--muted)]">Some pages contain no selectable text. If this is a scan, OCR is required; this tool does not invent text from images.</p>}</div>{result && <ResultCard preview={false} blob={result.blob} filename={result.name} meta={result.meta} onReset={reset} />}</>}</div>;
}
