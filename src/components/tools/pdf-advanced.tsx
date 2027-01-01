"use client";

import { takeView, pageList, PdfSummary, usePdfInfo, takePdf, useLatestRead } from "./pdf-guidance";

import { GuidedInput, InputGuidance } from "./media-guidance";

import { useState } from "react";
import { loadJSZip } from "@/lib/lazy-deps";
import type { PDFObject, PDFName as PDFNameType } from "pdf-lib";
import { UploadZone } from "@/components/upload-zone";
import { Shell } from "./shell";
import { useProcessor, SectionLabel, type PdfFile } from "./shared";
import { OcrLanguages, useOcrLanguages } from "./ocr-languages";
import { PDF_ACCEPT, baseName, fmtSize } from "@/lib/utils";
import { toast } from "@/lib/toast";

const tick = () => new Promise((r) => setTimeout(r, 20));

function usePdfFile() {
  const [file, setFile] = useState<PdfFile | null>(null);
  const begin = useLatestRead();
  const addFile = async (fs: File[]) => {
    const f = fs.find((x) => x.type === "application/pdf" || /\.pdf$/i.test(x.name));
    if (!f) { toast("⚠ Please drop a PDF file."); return; }
    const current = begin();
    const buf = await f.arrayBuffer();
    if (!current()) return;
    setFile({ id: 1, name: f.name, size: f.size, buf });
  };
  return { file, addFile };
}

/* ============================================================
   1 · PDF OCR  (local worker and on-demand language models)
   ============================================================ */
export function PdfOcrTool() {
  const { file, addFile } = usePdfFile();
  const info = usePdfInfo(file?.buf, "view");
  const [pages, setPages] = useState("");
  const rangeError = pageList(pages, info.total, true).error;
  const languages = useOcrLanguages();
  const [output, setOutput] = useState("");
  const { progress, result, setResult, busy, run, reset, error } = useProcessor();

  const process = () =>
    run(async (setP) => {
      if (!file) return;
      const { ensurePdfWorker } = await import("@/lib/pdf-view");
      const { startOcr } = await import("@/lib/ocr");
      ensurePdfWorker();
      setP(3, "Opening PDF…");
      const pdf = await takeView(file.buf);
      try {
        const n = pdf.numPages;
        let range: number[] = [];
        if (pages.trim()) {
          const m = /^\s*(\d+)\s*-\s*(\d+)\s*$/.exec(pages);
          if (!m) throw new Error("Pages must look like “1-5” or leave blank for all.");
          const a = +m[1], b = +m[2];
          if (a < 1 || b > n) throw new Error("Choose pages from 1 to " + n + ".");
          if (a > b) throw new Error("Start page is after end page.");
          range = Array.from({ length: b - a + 1 }, (_, i) => a + i);
        } else {
          range = Array.from({ length: n }, (_, i) => i + 1);
        }
        const worker = await startOcr(languages.selected, setP);
        try {
          const parts: string[] = [];
          let confSum = 0, confN = 0;
          for (let i = 0; i < range.length; i++) {
            const pno = range[i];
            setP(45 + (i / range.length) * 50, `Rendering page ${pno}/${n}…`);
            const page = await pdf.getPage(pno);
            const vp = page.getViewport({ scale: 2 });
            const c = document.createElement("canvas");
            c.width = vp.width; c.height = vp.height;
            await page.render({ canvasContext: c.getContext("2d")!, viewport: vp }).promise;
            page.cleanup();
            setP(45 + ((i + 0.2) / range.length) * 50, `OCR page ${pno}…`);
            const { data } = await worker.recognize(c);
            confSum += data.confidence || 0; confN++;
            parts.push(`—— Page ${pno} ——\n${data.text.trim()}\n`);
            await tick();
          }
          const text = parts.join("\n");
          setOutput(text);
          setP(95, "Saving…");
          setResult({
            blob: new Blob([text], { type: "text/plain;charset=utf-8" }),
            name: `${baseName(file.name)}_ocr.txt`,
            meta: `${range.length} page${range.length > 1 ? "s" : ""} · avg confidence ${confN ? Math.round(confSum / confN) : 0}% · ${languages.codes.join("+")}`,
          });
          setP(100);
        } finally {
          await worker.terminate();
        }
      } finally {
        await pdf.destroy();
      }
    });

  return (
    <div className="space-y-4">
    <Shell
      upload={!busy && <UploadZone accept={PDF_ACCEPT} multiple={false} onFiles={files => { reset(); return addFile(files); }} title="Drop a scanned PDF" subtitle="Recognition runs on your device" />}
      preview={file && <p className="text-sm">Document: <span className="font-semibold">{file.name}</span> · {fmtSize(file.size)}</p>}
      options={file && (
        <fieldset disabled={busy} className="card min-w-0 space-y-2 p-4">
          <PdfSummary info={info} /><SectionLabel>Pages (optional)</SectionLabel><InputGuidance>Blur, skew, handwriting and complex layouts can cause errors. Review the text before using it. Choose a short range first to reduce OCR time and memory use.</InputGuidance>
          <GuidedInput optional error={rangeError} className="input max-w-xs" placeholder="e.g. 1-5 — blank = all pages" value={pages} onChange={(e) => setPages(e.target.value)} aria-label="Page range" />
          <OcrLanguages {...languages} />
        </fieldset>
      )}
      action={{ label: "Run OCR", disabled: !languages.codes.length || !file || !!rangeError || (!info.total && !info.error), busy, onClick: process }}
      progress={progress} result={result} onReset={reset}
    />
    {error && <p role="alert" className="text-sm">{error}</p>}
    {result && <div className="space-y-2">
      <textarea aria-label="Recognized text" readOnly dir="auto" style={{ unicodeBidi: "plaintext" }}
        className="input min-h-60 w-full" value={output} />
      <button className="btn btn-soft px-4 py-2" onClick={async () => {
        try { await navigator.clipboard.writeText(output); toast("Text copied."); }
        catch { toast("Select and copy the recognized text manually."); }
      }}>Copy text</button>
    </div>}
    </div>
  );
}

/* ============================================================
   2 · PDF BOOKLET MAKER
   ============================================================ */
export function PdfBookletTool() {
  const { file, addFile } = usePdfFile();
  const info = usePdfInfo(file?.buf, true);
  const { progress, result, setResult, busy, run, reset } = useProcessor();

  const process = () =>
    run(async (setP) => {
      if (!file) return;
      const { PDFDocument } = await import("@/lib/pdf-doc");
      setP(10, "Loading document…");
      const src = await takePdf(file.buf);
      const n = src.getPageCount();
      const total = Math.ceil(n / 4) * 4; // pad to whole sheets
      // per sheet i: slots [total-2i, 2i+1, 2i+2, total-2i-1] (1-based; blanks for p>n)
      const slots: (number | null)[] = [];
      for (let i = 0; i < total / 4; i++) {
        for (const p of [total - 2 * i, 2 * i + 1, 2 * i + 2, total - 2 * i - 1]) {
          slots.push(p <= n ? p - 1 : null);
        }
      }
      const real = slots.filter((x): x is number => x !== null);
      setP(35, `Imposing ${n} pages onto ${total / 4} sheet${total / 4 > 1 ? "s" : ""}…`);
      const out = await PDFDocument.create();
      const copied = await out.copyPages(src, real);
      const pageMap = new Map(real.map((idx, i) => [idx, copied[i]]));
      const { width, height } = src.getPage(0).getSize();
      for (const idx of slots) {
        if (idx === null) out.addPage([width, height]);
        else out.addPage(pageMap.get(idx)!);
      }
      setP(92, "Saving…");
      const bytes = await out.save();
      setResult({
        blob: new Blob([bytes as BlobPart], { type: "application/pdf" }),
        name: `${baseName(file.name)}_booklet.pdf`,
        meta: `${total} imposed pages (${total / 4} sheets) · print double-sided, flip on short edge`,
      });
      setP(100);
    });

  return (
    <Shell
      upload={<UploadZone accept={PDF_ACCEPT} multiple={false} onFiles={addFile} title="Drop a PDF here" subtitle="Pages are reordered into booklet imposition order — vector content preserved" />}
      preview={file && <><p className="break-all text-sm">Document: <span className="font-semibold">{file.name}</span></p><PdfSummary info={info} /></>}
      action={{ label: "Make booklet", disabled: !file, busy, onClick: process }}
      progress={progress} result={result} onReset={reset}
    />
  );
}

/* ============================================================
   3 · PDF PAGE LABELS
   ============================================================ */
const LABEL_STYLES: Record<string, string> = {
  D: "Decimal — 1, 2, 3…",
  R: "Upper-roman — I, II, III…",
  r: "Lower-roman — i, ii, iii…",
  A: "Upper-alpha — A, B, C…",
  a: "Lower-alpha — a, b, c…",
};

export function PdfPageLabelsTool() {
  const { file, addFile } = usePdfFile();
  const info = usePdfInfo(file?.buf, true);
  const [prefix, setPrefix] = useState("");
  const [start, setStart] = useState(1);
  const [style, setStyle] = useState("D");
  const [removeOnly, setRemoveOnly] = useState(false);
  const { progress, result, setResult, busy, run, reset } = useProcessor();

  const process = () =>
    run(async (setP) => {
      if (!file) return;
      const { PDFDocument, PDFName, PDFArray, PDFDict, PDFNumber, PDFHexString } = await import("pdf-lib");
      setP(15, "Loading document…");
      const doc = await takePdf(file.buf);
      const n = doc.getPageCount();
      const catalog = doc.catalog;
      if (removeOnly) {
        catalog.delete(PDFName.of("PageLabels"));
      } else {
        const nums = PDFArray.withContext(doc.context);
        for (let i = 0; i < n; i++) {
          const map = new Map<PDFNameType, PDFObject>([
            [PDFName.of("S"), PDFName.of(style)],
            [PDFName.of("St"), PDFNumber.of(start + i)],
          ]);
          if (prefix.trim()) map.set(PDFName.of("P"), PDFHexString.fromText(prefix.trim()));
          nums.push(PDFNumber.of(i));
          nums.push(PDFDict.fromMapWithContext(map, doc.context));
        }
        const tree = PDFDict.fromMapWithContext(new Map([[PDFName.of("Nums"), nums]]), doc.context);
        catalog.set(PDFName.of("PageLabels"), doc.context.register(tree));
      }
      setP(90, "Saving…");
      const bytes = await doc.save();
      setResult({
        blob: new Blob([bytes as BlobPart], { type: "application/pdf" }),
        name: `${baseName(file.name)}_labels.pdf`,
        meta: removeOnly ? "Page labels removed" : `${n} pages · prefix “${prefix.trim() || "—"}” · start ${start} · ${style}`,
      });
      setP(100);
    });

  return (
    <Shell
      upload={<UploadZone accept={PDF_ACCEPT} multiple={false} onFiles={addFile} title="Drop a PDF here" subtitle="Set or clear viewer page labels (e.g. i, ii, iii front matter)" />}
      preview={file && <><p className="break-all text-sm">Document: <span className="font-semibold">{file.name}</span></p><PdfSummary info={info} /></>}
      options={file && (
        <div className="card space-y-4 p-4">
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={removeOnly} onChange={(e) => setRemoveOnly(e.target.checked)} className="h-4 w-4 accent-[var(--primary)]" />
            Only remove existing page labels
          </label>
          {!removeOnly && (
            <div className="grid gap-4 sm:grid-cols-3">
              <div className="space-y-2">
                <SectionLabel>Prefix</SectionLabel>
                <input className="input w-full" value={prefix} onChange={(e) => setPrefix(e.target.value)} placeholder="e.g. A-" aria-label="Label prefix" />
              </div>
              <div className="space-y-2">
                <SectionLabel>Start at</SectionLabel>
                <input type="number" className="input w-full" value={start} onChange={(e) => setStart(Math.trunc(+e.target.value || 0))} aria-label="Start number" />
              </div>
              <div className="space-y-2">
                <SectionLabel>Number style</SectionLabel>
                <select className="input w-full" value={style} onChange={(e) => setStyle(e.target.value)} aria-label="Number style">
                  {Object.entries(LABEL_STYLES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                </select>
              </div>
            </div>
          )}
        </div>
      )}
      action={{ label: removeOnly ? "Remove labels" : "Apply labels", disabled: !file, busy, onClick: process }}
      progress={progress} result={result} onReset={reset}
    />
  );
}

/* ============================================================
   4 · PDF BATES NUMBERING
   ============================================================ */
const BATES_POSITIONS: Record<string, [number, number, "left" | "center" | "right"]> = {
  "bottom-right": [0.94, 0.05, "right"], "bottom-center": [0.5, 0.05, "center"], "bottom-left": [0.06, 0.05, "left"],
  "top-right": [0.94, 0.95, "right"], "top-center": [0.5, 0.95, "center"], "top-left": [0.06, 0.95, "left"],
};

export function PdfBatesTool() {
  const { file, addFile } = usePdfFile();
  const info = usePdfInfo(file?.buf, true);
  const [prefix, setPrefix] = useState("CONF");
  const [start, setStart] = useState(1);
  const [digits, setDigits] = useState(6);
  const [pos, setPos] = useState("bottom-right");
  const [size, setSize] = useState(9);
  const { progress, result, setResult, busy, run, reset } = useProcessor();

  const process = () =>
    run(async (setP) => {
      if (!file) return;
      const { PDFDocument, StandardFonts, rgb } = await import("@/lib/pdf-doc");
      setP(15, "Loading document…");
      const doc = await takePdf(file.buf);
      const { labelWriter } = await import("@/lib/pdf-label");
      const writer = await labelWriter(doc, StandardFonts.Courier);
      const [fx, fy, align] = BATES_POSITIONS[pos];
      const pages = doc.getPages();
      for (let i = 0; i < pages.length; i++) {
        setP(15 + (i / pages.length) * 75, `Stamping page ${i + 1}/${pages.length}…`);
        const { width, height } = pages[i].getSize();
        const num = String(start + i).padStart(Math.max(1, digits), "0");
        const label = prefix.trim() ? `${prefix.trim()}-${num}` : num;
        const line = await writer.layout(label, size);
        const w = line.width;
        const x = align === "center" ? fx * width - w / 2 : align === "right" ? fx * width - w : fx * width;
        line.draw(pages[i], x, fy * height, rgb(0.2, 0.2, 0.2));
        await tick();
      }
      setP(95, "Saving…");
      writer.embed();
      const bytes = await doc.save();
      setResult({
        blob: new Blob([bytes as BlobPart], { type: "application/pdf" }),
        name: `${baseName(file.name)}_bates.pdf`,
        meta: `${pages.length} pages · ${prefix.trim() || ""}-${String(start).padStart(digits, "0")} →`,
      });
      setP(100);
    });

  return (
    <Shell
      upload={<UploadZone accept={PDF_ACCEPT} multiple={false} onFiles={addFile} title="Drop a PDF here" subtitle="Legal-style sequential numbering stamped on every page" />}
      preview={file && <><p className="break-all text-sm">Document: <span className="font-semibold">{file.name}</span></p><PdfSummary info={info} /></>}
      options={file && (
        <div className="card space-y-4 p-4">
          <div className="grid gap-4 sm:grid-cols-4">
            <div className="space-y-2">
              <SectionLabel>Prefix</SectionLabel>
              <input className="input w-full" value={prefix} onChange={(e) => setPrefix(e.target.value)} placeholder="e.g. CONF" aria-label="Bates prefix" />
            </div>
            <div className="space-y-2">
              <SectionLabel>Start at</SectionLabel>
              <input type="number" className="input w-full" value={start} onChange={(e) => setStart(Math.max(0, Math.trunc(+e.target.value || 0)))} aria-label="Start number" />
            </div>
            <div className="space-y-2">
              <SectionLabel>Digits</SectionLabel>
              <input type="number" min={1} max={12} className="input w-full" value={digits} onChange={(e) => setDigits(Math.max(1, Math.min(12, Math.trunc(+e.target.value || 6))))} aria-label="Digits" />
            </div>
            <div className="space-y-2">
              <SectionLabel>Size</SectionLabel>
              <select className="input w-full" value={size} onChange={(e) => setSize(+e.target.value)} aria-label="Font size">
                <option value={7}>Small</option><option value={9}>Medium</option><option value={12}>Large</option><option value={16}>XL</option>
              </select>
            </div>
          </div>
          <div className="space-y-2">
            <SectionLabel>Position</SectionLabel>
            <div className="grid max-w-md grid-cols-3 gap-1.5">
              {Object.keys(BATES_POSITIONS).map((p) => (
                <button key={p} onClick={() => setPos(p)} className={`rounded-lg border px-2 py-1.5 text-[11px] font-semibold ${pos === p ? "border-[var(--primary)] bg-[rgba(var(--primary-rgb),0.12)] text-[var(--primary)]" : "border-[var(--line)] text-[var(--muted)]"}`}>
                  {p.replace("-", " ")}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
      action={{ label: "Stamp Bates numbers", disabled: !file, busy, onClick: process }}
      progress={progress} result={result} onReset={reset}
    />
  );
}

/* ============================================================
   5 · EXTRACT IMAGES FROM PDF
   ============================================================ */
export function PdfExtractImagesTool() {
  const { file, addFile } = usePdfFile();
  const info = usePdfInfo(file?.buf, true);
  const { progress, result, setResult, busy, run, reset } = useProcessor();

  const process = () =>
    run(async (setP) => {
      if (!file) return;
      const { PDFDocument, PDFName, PDFDict, PDFStream } = await import("pdf-lib");
      setP(10, "Loading document…");
      const doc = await takePdf(file.buf);
      const pages = doc.getPages();
      const { default: JSZip } = await loadJSZip();
      const zip = new JSZip();
      let found = 0, skipped = 0;
      for (let pi = 0; pi < pages.length; pi++) {
        setP(10 + (pi / pages.length) * 80, `Scanning page ${pi + 1}/${pages.length}…`);
        const resources = pages[pi].node.Resources();
        if (!resources) continue;
        const xobj = resources.lookupMaybe(PDFName.of("XObject"), PDFDict);
        if (!xobj) continue;
        for (const [, ref] of xobj.entries()) {
          const stream = doc.context.lookupMaybe(ref, PDFStream);
          if (!stream) { skipped++; continue; }
          const subtype = stream.dict.lookupMaybe(PDFName.of("Subtype"), PDFName);
          if (subtype?.toString() !== "/Image") continue;
          const filter = stream.dict.lookup(PDFName.of("Filter"));
          const fname = filter?.toString();
          if (fname !== "/DCTDecode") { skipped++; continue; } // only raw JPEG extractable without a decoder
          const bytes = stream.getContents();
          found++;
          zip.file(`${baseName(file.name)}_p${pi + 1}_img${found}.jpg`, bytes);
          await tick();
        }
      }
      if (!found) throw new Error(`No extractable JPEG images found (${skipped} embedded image objects use unsupported filters or are inline).`);
      setP(92, "Packaging ZIP…");
      const blob = await zip.generateAsync({ type: "blob" });
      setResult({
        blob,
        name: `${baseName(file.name)}_images.zip`,
        meta: `${found} JPEG image${found > 1 ? "s" : ""} extracted${skipped ? ` · ${skipped} skipped (non-JPEG/inline)` : ""}`,
      });
      setP(100);
    });

  return (
    <Shell
      upload={<UploadZone accept={PDF_ACCEPT} multiple={false} onFiles={addFile} title="Drop a PDF here" subtitle="Pulls embedded JPEG images out into a ZIP" />}
      preview={file && <><p className="break-all text-sm">Document: <span className="font-semibold">{file.name}</span></p><PdfSummary info={info} /></>}
      action={{ label: "Extract images", disabled: !file, busy, onClick: process }}
      progress={progress} result={result} onReset={reset}
    />
  );
}

/* ============================================================
   6 · REMOVE PDF ANNOTATIONS
   ============================================================ */
export function PdfRemoveAnnotationsTool() {
  const { file, addFile } = usePdfFile();
  const info = usePdfInfo(file?.buf, true);
  const { progress, result, setResult, busy, run, reset } = useProcessor();

  const process = () =>
    run(async (setP) => {
      if (!file) return;
      const { PDFDocument, PDFName } = await import("pdf-lib");
      setP(15, "Loading document…");
      const doc = await takePdf(file.buf);
      const pages = doc.getPages();
      let removed = 0;
      for (let i = 0; i < pages.length; i++) {
        setP(15 + (i / pages.length) * 70, `Cleaning page ${i + 1}/${pages.length}…`);
        const annots = pages[i].node.Annots();
        if (annots) removed += annots.size();
        pages[i].node.delete(PDFName.of("Annots"));
        await tick();
      }
      setP(92, "Saving…");
      const bytes = await doc.save();
      setResult({
        blob: new Blob([bytes as BlobPart], { type: "application/pdf" }),
        name: `${baseName(file.name)}_clean.pdf`,
        meta: `${pages.length} pages cleaned · ${removed} annotation${removed === 1 ? "" : "s"} removed`,
      });
      setP(100);
    });

  return (
    <Shell
      upload={<UploadZone accept={PDF_ACCEPT} multiple={false} onFiles={addFile} title="Drop a PDF here" subtitle="Strips sticky notes, highlights, links and popup annotations" />}
      preview={file && <><p className="break-all text-sm">Document: <span className="font-semibold">{file.name}</span></p><PdfSummary info={info} /></>}
      options={file && (
        <p className="text-xs text-[var(--muted)]">
          Removes page-level annotations (notes, highlights, links, comments). AcroForm form fields are kept — use PDF Flatten for those.
        </p>
      )}
      action={{ label: "Remove annotations", disabled: !file, busy, onClick: process }}
      progress={progress} result={result} onReset={reset}
    />
  );
}

/* ============================================================
   7 · ADD LINKS TO PDF
   ============================================================ */
const LINK_POSITIONS: Record<string, [number, number, number, number]> = {
  "bottom-center": [0.35, 0.02, 0.65, 0.06],
  "top-center": [0.35, 0.94, 0.65, 0.98],
  "bottom-left": [0.05, 0.02, 0.35, 0.06],
  "bottom-right": [0.65, 0.02, 0.95, 0.06],
  "center": [0.3, 0.45, 0.7, 0.55],
};

export function PdfAddLinksTool() {
  const { file, addFile } = usePdfFile();
  const info = usePdfInfo(file?.buf, true);
  const [url, setUrl] = useState("https://example.com");
  const [pos, setPos] = useState("bottom-center");
  const [pages, setPages] = useState("");
  const rangeError = pageList(pages, info.total, true).error; // blank = all, or "2-4"
  const { progress, result, setResult, busy, run, reset } = useProcessor();

  const process = () =>
    run(async (setP) => {
      if (!file) return;
      const u = url.trim();
      if (!u) throw new Error("Enter a URL to link to.");
      if (!/^https?:\/\/|^mailto:|^\//i.test(u)) throw new Error("URL must start with http://, https://, mailto: or /");
      const { PDFDocument, PDFName, PDFDict, PDFHexString } = await import("pdf-lib");
      setP(15, "Loading document…");
      const doc = await takePdf(file.buf);
      const all = doc.getPages();
      let targets = all.map((_, i) => i);
      if (pages.trim()) {
        const m = /^\s*(\d+)\s*-\s*(\d+)\s*$/.exec(pages);
        if (!m) throw new Error("Pages must look like “2-4” or leave blank for all.");
        const a = +m[1], b = +m[2];
        if (a < 1 || b > all.length) throw new Error("Choose pages from 1 to " + all.length + ".");
        if (a > b) throw new Error("Start page is after end page.");
        targets = Array.from({ length: b - a + 1 }, (_, i) => a - 1 + i);
      }
      const [fx1, fy1, fx2, fy2] = LINK_POSITIONS[pos];
      for (let i = 0; i < targets.length; i++) {
        setP(15 + (i / targets.length) * 75, `Linking page ${targets[i] + 1}…`);
        const page = all[targets[i]];
        const { width, height } = page.getSize();
        const action = PDFDict.fromMapWithContext(new Map<PDFNameType, PDFObject>([
          [PDFName.of("Type"), PDFName.of("Action")],
          [PDFName.of("S"), PDFName.of("URI")],
          [PDFName.of("URI"), PDFHexString.fromText(u)],
        ]), doc.context);
        const annot = PDFDict.fromMapWithContext(new Map<PDFNameType, PDFObject>([
          [PDFName.of("Type"), PDFName.of("Annot")],
          [PDFName.of("Subtype"), PDFName.of("Link")],
          [PDFName.of("Rect"), doc.context.obj([fx1 * width, fy1 * height, fx2 * width, fy2 * height])],
          [PDFName.of("Border"), doc.context.obj([0, 0, 0])],
          [PDFName.of("A"), action],
        ]), doc.context);
        page.node.addAnnot(doc.context.register(annot));
        await tick();
      }
      setP(95, "Saving…");
      const bytes = await doc.save();
      setResult({
        blob: new Blob([bytes as BlobPart], { type: "application/pdf" }),
        name: `${baseName(file.name)}_linked.pdf`,
        meta: `URI link “${u.length > 40 ? u.slice(0, 37) + "…" : u}” on ${targets.length} page${targets.length > 1 ? "s" : ""}`,
      });
      setP(100);
    });

  return (
    <Shell
      upload={<UploadZone accept={PDF_ACCEPT} multiple={false} onFiles={addFile} title="Drop a PDF here" subtitle="Adds clickable URI link annotations" />}
      preview={file && <><p className="break-all text-sm">Document: <span className="font-semibold">{file.name}</span></p><PdfSummary info={info} /></>}
      options={file && (
        <div className="card space-y-4 p-4">
          <div className="space-y-2">
            <SectionLabel>Link URL</SectionLabel>
            {!url.trim() && <InputGuidance>Enter the destination URL to add links.</InputGuidance>}
            <input className="input max-w-md" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://…" aria-label="Link URL" />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <SectionLabel>Position</SectionLabel>
              <select className="input w-full" value={pos} onChange={(e) => setPos(e.target.value)} aria-label="Link position">
                {Object.keys(LINK_POSITIONS).map((p) => <option key={p} value={p}>{p.replace("-", " ")}</option>)}
              </select>
            </div>
            <div className="space-y-2">
              <SectionLabel>Pages (blank = all)</SectionLabel>
              <GuidedInput optional error={rangeError} className="input w-full" placeholder="e.g. 2-4" value={pages} onChange={(e) => setPages(e.target.value)} aria-label="Page range" />
            </div>
          </div>
        </div>
      )}
      action={{ label: "Add links", disabled: !file || !!rangeError || (!info.total && !info.error) || !url.trim(), busy, onClick: process }}
      progress={progress} result={result} onReset={reset}
    />
  );
}
