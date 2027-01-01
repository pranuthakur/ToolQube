"use client";

import { pageList } from "./pdf-guidance";

import { GuidedInput, InputGuidance } from "./media-guidance";

import { useCallback, useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { ResultCard } from "@/components/result-card";
import { UploadZone } from "@/components/upload-zone";
import { toast } from "@/lib/toast";
import { baseName, fmtSize, PDF_ACCEPT } from "@/lib/utils";
import { SectionLabel } from "./shared";

type TextSlots = { headerLeft: string; headerCenter: string; headerRight: string; footerLeft: string; footerCenter: string; footerRight: string };
type PdfInput = { name: string; size: number; bytes: Uint8Array; pages: number };
type PdfOutput = { bytes: Uint8Array; selected: number[] };
const EMPTY_SLOTS: TextSlots = { headerLeft: "", headerCenter: "", headerRight: "", footerLeft: "", footerCenter: "{{page}} / {{pages}}", footerRight: "" };

async function renderPage(bytes: Uint8Array, pageNumber: number): Promise<string> {
  const { ensurePdfWorker, loadPdfDocument } = await import("@/lib/pdf-view");
  ensurePdfWorker();
  const pdf = await loadPdfDocument(bytes.slice());
  try {
    const page = await pdf.getPage(pageNumber);
    const viewport = page.getViewport({ scale: 0.85 });
    const canvas = document.createElement("canvas");
    canvas.width = Math.ceil(viewport.width); canvas.height = Math.ceil(viewport.height);
    await page.render({ canvasContext: canvas.getContext("2d")!, viewport }).promise;
    page.cleanup();
    return canvas.toDataURL("image/png");
  } finally { await pdf.destroy(); }
}

function parsePageRange(value: string, count: number) {
  const result = pageList(value.split(",").filter(part => part.trim()).join(","), count);
  if (result.error) throw new Error("Page ranges must be between 1 and " + count + ". " + result.error);
  return result.pages;
}

async function stampPdf(input: PdfInput, selected: number[], slots: TextSlots, size: number, color: string, margin: number): Promise<Uint8Array> {
  if (!Number.isFinite(size) || size < 6 || size > 72) throw new Error("Font size must be between 6 and 72 points.");
  if (!Number.isFinite(margin) || margin < 0 || margin > 500) throw new Error("Margin must be between 0 and 500 points.");
  const { PDFDocument, StandardFonts, rgb } = await import("@/lib/pdf-doc");
  const doc = await PDFDocument.load(input.bytes.slice(), { ignoreEncryption: true });
  const { labelWriter } = await import("@/lib/pdf-label");
  const writer = await labelWriter(doc, StandardFonts.Helvetica);
  const [r, g, b] = [1, 3, 5].map((offset) => Number.parseInt(color.slice(offset, offset + 2), 16) / 255);
  const ink = rgb(r, g, b), pages = doc.getPages();
  for (const number of selected) {
    const page = pages[number - 1];
    if (!page) throw new Error("Page " + number + " is not available.");
    const { width, height } = page.getSize();
    if (margin + size + 6 > height / 2) throw new Error("The margin and font are too large for page " + number + ".");
    for (const region of ["header", "footer"] as const) {
      const y = region === "header" ? height - margin - size : margin;
      for (const align of ["Left", "Center", "Right"] as const) {
        const key = (region + align) as keyof TextSlots, template = slots[key].trim();
        if (!template) continue;
        const text = template.replaceAll("{{page}}", String(number)).replaceAll("{{pages}}", String(pages.length));
        const line = await writer.layout(text, size);
        const textWidth = line.width;
        if (textWidth > width - margin * 2) throw new Error("The " + region + " " + align.toLowerCase() + " text is too wide for page " + number + ".");
        const x = align === "Left" ? margin : align === "Center" ? (width - textWidth) / 2 : width - margin - textWidth;
        line.draw(page, x, y, ink);
      }
    }
  }
  writer.embed();
  return doc.save();
}

export function PdfHeaderFooterTool() {
  const [session, setSession] = useState(0);
  return <Editor key={session} onReset={() => setSession((value) => value + 1)} />;
}

function Editor({ onReset }: { onReset: () => void }) {
  const [input, setInput] = useState<PdfInput | null>(null);
  const [page, setPage] = useState(1), [allPages, setAllPages] = useState(true), [range, setRange] = useState("1-1");
  const [slots, setSlots] = useState<TextSlots>(EMPTY_SLOTS);
  const [fontSize, setFontSize] = useState(10), [margin, setMargin] = useState(30), [color, setColor] = useState("#302b27");
  const [before, setBefore] = useState(""), [after, setAfter] = useState("");
  const [output, setOutput] = useState<PdfOutput | null>(null);
  const [pdfResult, setPdfResult] = useState<{ blob: Blob; name: string; meta: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const requests = useRef(0);
  useEffect(() => () => { requests.current++; }, []);

  const addFile = useCallback(async (files: File[]) => {
    const file = files[0];
    if (!file || (file.type !== "application/pdf" && !/\.pdf$/i.test(file.name))) { toast("Choose a PDF file."); return; }
    if (!file.size) { toast("This PDF is empty."); return; }
    if (file.size > 200 * 1024 * 1024) { toast("This PDF is larger than the 200 MB limit."); return; }
    const id = ++requests.current; setBusy(true);
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      const { ensurePdfWorker, loadPdfDocument } = await import("@/lib/pdf-view");
      ensurePdfWorker();
      const pdf = await loadPdfDocument(bytes.slice()), pages = pdf.numPages;
      await pdf.destroy();
      if (id !== requests.current) return;
      setInput({ name: file.name, size: file.size, bytes, pages });
      setPage(1); setRange("1-" + pages); setAllPages(true); setOutput(null); setPdfResult(null); setAfter("");
    } catch (error) { if (id === requests.current) toast(error instanceof Error ? "Could not read this PDF: " + error.message : "Could not read this PDF. It may be damaged or password-protected."); }
    finally { if (id === requests.current) setBusy(false); }
  }, []);

  useEffect(() => {
    let live = true;
    if (input) void renderPage(input.bytes, page).then((preview) => { if (live) setBefore(preview); }).catch(() => { if (live) setBefore(""); });
    return () => { live = false; };
  }, [input, page]);

  const updateSlot = (key: keyof TextSlots, value: string) => { setSlots((old) => ({ ...old, [key]: value })); setOutput(null); setAfter(""); setPdfResult(null); };
  const prepare = async () => {
    if (!input || busy) return;
    const id = ++requests.current;
    setBusy(true); setOutput(null); setPdfResult(null); setAfter("");
    try {
      const selected = allPages ? Array.from({ length: input.pages }, (_, index) => index + 1) : parsePageRange(range, input.pages);
      if (!Object.values(slots).some((text) => text.trim())) throw new Error("Enter at least one header or footer value.");
      const bytes = await stampPdf(input, selected, slots, fontSize, color, margin);
      const image = selected.includes(page) ? await renderPage(bytes, page) : "";
      if (id !== requests.current) return;
      setOutput({ bytes, selected });
      setAfter(image);
    } catch (error) { if (id === requests.current) toast(error instanceof Error ? error.message : "Could not add the header and footer."); }
    finally { if (id === requests.current) setBusy(false); }
  };
  const exportPdf = () => {
    if (!input || !output) return;
    const buffer = output.bytes.slice().buffer as ArrayBuffer;
    const blob = new Blob([buffer], { type: "application/pdf" });
    setPdfResult({ blob, name: baseName(input.name) + "_header-footer.pdf", meta: output.selected.length + " page(s) stamped · original page dimensions preserved" });
  };
  let rangeError = "";
  if (input && !allPages) {
    try { parsePageRange(range, input.pages); }
    catch (error) { if (error instanceof Error) rangeError = error.message.replace(/^Page ranges must be between 1 and \d+\. /, ""); }
  }
  if (!input) return <UploadZone accept={PDF_ACCEPT} multiple={false} onFiles={addFile} title="Drop a PDF to add headers or footers" subtitle="Text is added locally; page size and original content are preserved" />;

  const slotFields: { key: keyof TextSlots; label: string }[] = [
    { key: "headerLeft", label: "Header left" }, { key: "headerCenter", label: "Header center" }, { key: "headerRight", label: "Header right" },
    { key: "footerLeft", label: "Footer left" }, { key: "footerCenter", label: "Footer center" }, { key: "footerRight", label: "Footer right" },
  ];
  return <div className="space-y-5">
    <button type="button" className="btn btn-ghost" onClick={onReset}>Start over</button>
    <fieldset disabled={busy} className="min-w-0 space-y-5">
    <div className="card flex flex-wrap items-center gap-3 p-4"><div className="min-w-0 flex-1"><p className="truncate text-sm font-semibold">{input.name}</p><p className="text-xs text-[var(--muted)]">{input.pages} pages · {fmtSize(input.size)}</p></div><button className="btn btn-ghost p-2" aria-label="Previous page" disabled={page <= 1} onClick={() => { setPage((value) => value - 1); setAfter(""); }}><ChevronLeft /></button><label className="label-mono">Preview page<input aria-label="Preview page number" className="input ml-2 w-20" type="number" min="1" max={input.pages} value={page} onChange={(event) => { setPage(Math.max(1, Math.min(input.pages, +event.target.value || 1))); setAfter(""); }} /></label><button className="btn btn-ghost p-2" aria-label="Next page" disabled={page >= input.pages} onClick={() => { setPage((value) => value + 1); setAfter(""); }}><ChevronRight /></button></div>
    <div className="card grid gap-4 p-4 md:grid-cols-2"><div><SectionLabel>Original · page {page}</SectionLabel>{before ? <img src={before} alt={"Original PDF page " + page} className="mx-auto block max-h-[60vh] max-w-full bg-white object-contain shadow-sm" /> : <p className="p-8 text-sm text-[var(--muted)]">Rendering page…</p>}</div><div><SectionLabel>Stamped preview · page {page}</SectionLabel>{after ? <img src={after} alt={"PDF header footer preview page " + page} className="mx-auto block max-h-[60vh] max-w-full bg-white object-contain shadow-sm" /> : <p className="grid min-h-48 place-items-center rounded-xl border border-dashed border-[var(--line)] p-6 text-center text-sm text-[var(--muted)]">Prepare a preview to see the header and footer on this page.</p>}</div></div>
    <div className="card space-y-4 p-5"><div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{slotFields.map(({ key, label }) => <label className="label-mono" key={key}>{label}<input aria-label={label} className="input mt-1 w-full" value={slots[key]} onChange={(event) => updateSlot(key, event.target.value)} placeholder="Optional text" /></label>)}</div><p className="text-xs text-[var(--muted)]">Use <code>{"{{page}}"}</code> and <code>{"{{pages}}"}</code> for the current page and total page count.</p>
    <div className="flex flex-wrap items-end gap-4"><label className="label-mono">Font size (pt)<input aria-label="Font size" className="input mt-1 block w-28" type="number" min="6" max="72" value={fontSize} onChange={(event) => { setFontSize(+event.target.value); setOutput(null); setAfter(""); setPdfResult(null); }} /></label><label className="label-mono">Text color<input aria-label="Text color" className="mt-1 block h-10 w-20" type="color" value={color} onChange={(event) => { setColor(event.target.value); setOutput(null); setAfter(""); setPdfResult(null); }} /></label><label className="label-mono">Top/bottom margin (pt)<input aria-label="Header footer margin" className="input mt-1 block w-36" type="number" min="0" max="500" value={margin} onChange={(event) => { setMargin(+event.target.value); setOutput(null); setAfter(""); setPdfResult(null); }} /></label></div>
    <label className="flex items-center gap-2 text-sm"><input type="checkbox" aria-label="Apply to all pages" checked={allPages} onChange={(event) => { setAllPages(event.target.checked); setOutput(null); setAfter(""); setPdfResult(null); }} />Apply to all {input.pages} pages</label>{!allPages && <label className="label-mono block">Page range<GuidedInput error={rangeError} aria-label="Page range" className="input mt-1 block w-full sm:max-w-sm" value={range} onChange={(event) => { setRange(event.target.value); setOutput(null); setAfter(""); setPdfResult(null); }} placeholder="1-3,5" /></label>}
    {!allPages && <InputGuidance>Use pages 1 to {input.pages}. Overlapping ranges apply once per page.</InputGuidance>}
    <p className="text-xs text-[var(--muted)]">Headers and footers are placed within the page margins. Increase the margin to keep them away from the main content.</p><div className="flex flex-wrap gap-2"><button className="btn btn-primary px-5 py-2.5" disabled={busy} onClick={() => void prepare()}>{busy ? "Preparing…" : "Preview header and footer"}</button>{output && <button className="btn btn-soft px-5 py-2.5" onClick={exportPdf}>Prepare PDF download</button>}</div></div>
    </fieldset>
    {pdfResult && <ResultCard blob={pdfResult.blob} filename={pdfResult.name} meta={pdfResult.meta} />}
  </div>;
}
