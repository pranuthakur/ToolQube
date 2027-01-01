"use client";

import { pageError, PdfSummary, usePdfInfo, useLatestRead } from "./pdf-guidance";

import { GuidedInput, InputGuidance } from "./media-guidance";

import { useState } from "react";
import { UploadZone } from "@/components/upload-zone";
import { ResultCard } from "@/components/result-card";
import { toast } from "@/lib/toast";
import { SectionLabel, useProcessor } from "./shared";

type Picked = { name: string; data: ArrayBuffer };
const descriptions: Record<string, string> = {
  namedDestinations: "Inspect named destinations from supported PDF destination dictionaries and name trees. Unresolved targets are reported; embedded actions are never run.",
  listLinks: "Inspect existing link annotations first. External URLs are shown but never opened.",
  viewerPreferences: "Set supported initial page and window preferences. Reader support varies; existing print preferences are retained.",
  compareFields: "Compare supported AcroForm values between two files by fully qualified field name. XFA is not supported.",
  fingerprints: "Hash exact encoded page content-stream bytes, stream dictionaries and page dimensions/rotation with SHA-256. Referenced resources, annotations and metadata are excluded; this is not forensic evidence or a visual-equivalence check.",
};

function Pdf374Panel({ title, action }: { title: string; action: string }) {
  const [first, setFirst] = useState<Picked | null>(null);
  const [second, setSecond] = useState<Picked | null>(null);
  const [format, setFormat] = useState("json");
  const [page, setPage] = useState(1);
  const [annotationIndex, setAnnotationIndex] = useState(0);
  const [destinationType, setDestinationType] = useState("internal");
  const [destinationPage, setDestinationPage] = useState(1);
  const [url, setUrl] = useState("https://example.com/");
  const [pageLayout, setPageLayout] = useState("SinglePage");
  const [pageMode, setPageMode] = useState("UseNone");
  const [hideToolbar, setHideToolbar] = useState(false);
  const [hideMenubar, setHideMenubar] = useState(false);
  const [fitWindow, setFitWindow] = useState(false);
  const [centerWindow, setCenterWindow] = useState(false);
  const [displayTitle, setDisplayTitle] = useState(true);
  const { progress, result, busy, run, reset, setResult } = useProcessor();

  const beginFirst = useLatestRead(), beginSecond = useLatestRead();
  const info = usePdfInfo(action === "editLink" ? first?.data : undefined);
  const sourceError = pageError(page, info.total);
  const destinationError = destinationType === "internal" ? pageError(destinationPage, info.total) : "";
  const indexError = !Number.isInteger(annotationIndex) || annotationIndex < 0 ? "Use a whole annotation index starting at 0." : "";
  const pick = (which: "first" | "second") => async (files: File[]) => {
    const file = files[0];
    if (!file) return;
    if (!/\.pdf$/i.test(file.name) || file.size > 50 * 1024 * 1024) { toast("Choose a PDF file under 50 MB."); return; }
    try {
      const current = which === "first" ? beginFirst() : beginSecond();
      const value = { name: file.name, data: await file.arrayBuffer() };
      if (!current()) return;
      which === "first" ? setFirst(value) : setSecond(value);
      reset();
    } catch { toast("Could not read this PDF locally."); }
  };

  const clear = () => { beginFirst(); beginSecond(); setFirst(null); setSecond(null); reset(); };
  const process = () => run(async (report) => {
    if (!first) throw new Error("Choose a PDF first.");
    if (action === "compareFields" && !second) throw new Error("Choose both PDF files.");
    report(15, "Processing PDF locally…");
    const settings: Record<string, unknown> = { format, page, annotationIndex, destinationType, destinationPage, url, pageLayout, pageMode, HideToolbar: hideToolbar, HideMenubar: hideMenubar, FitWindow: fitWindow, CenterWindow: centerWindow, DisplayDocTitle: displayTitle, second: second?.data };
    const out = await (await import("@/lib/pdf-mission374")).pdf374(first.data, first.name, action, settings);
    setResult({ blob: out.blob, name: out.name, meta: out.meta });
    report(100, "Complete");
  });
  const inspectLinks = () => run(async (report) => {
    if (!first) throw new Error("Choose a PDF first.");
    report(15, "Inspecting supported link annotations…");
    const out = await (await import("@/lib/pdf-mission374")).pdf374(first.data, first.name, "listLinks", { format });
    setResult({ blob: out.blob, name: out.name, meta: out.meta });
    report(100, "Link report ready");
  });

  const picker = (which: "first" | "second", value: Picked | null) => <div className="space-y-2">
    <UploadZone accept={{ "application/pdf": [".pdf"] }} multiple={false} onFiles={pick(which)} title={value ? "Choose another PDF" : which === "first" ? "Drop a PDF file here" : "Drop the comparison PDF here"} subtitle="Processed locally · maximum 50 MB" compact={!!value} />
    {value && <div className="flex items-center gap-3 text-sm"><span className="min-w-0 flex-1 truncate">{value.name}</span><button type="button" className="btn btn-ghost px-3 py-1" onClick={() => { if (which === "first") { beginFirst(); setFirst(null); } else { beginSecond(); setSecond(null); } reset(); }}>Remove</button></div>}
  </div>;

  const checkbox = (label: string, checked: boolean, change: (value: boolean) => void) => <label key={label} className="flex items-center gap-2 text-sm"><input type="checkbox" checked={checked} onChange={(event) => change(event.target.checked)} />{label}</label>;
  return <div className="space-y-5">
    <div className="card space-y-4 p-5">
      <SectionLabel>{title}</SectionLabel>
      <p className="text-sm text-[var(--muted)]">{descriptions[action]}</p>
      {picker("first", first)}
      {first && action === "editLink" && <PdfSummary info={info} />}
      {action === "compareFields" && (!first || !second) && <InputGuidance>Select two PDFs to compare form values.</InputGuidance>}
      {action === "compareFields" && picker("second", second)}
      {action === "compareFields" && <label className="block text-sm">Comparison report format<select className="input mt-1 w-full" value={format} onChange={(event) => setFormat(event.target.value)}><option value="json">JSON</option><option value="csv">CSV</option></select></label>}
      {(action === "namedDestinations" || action === "listLinks" || action === "fingerprints") && <label className="block text-sm">Report format<select className="input mt-1 w-full" value={format} onChange={(event) => setFormat(event.target.value)}><option value="json">JSON</option><option value="csv">CSV</option></select></label>}
      {action === "editLink" && <div className="grid gap-3 sm:grid-cols-2">
        <p className="text-xs text-[var(--muted)] sm:col-span-2">Inspect links to find the one-based page and zero-based annotation index. Only existing link annotations can be edited.</p>
        <label className="block text-sm sm:col-span-2">Link report format<select className="input mt-1 w-full" value={format} onChange={(event) => setFormat(event.target.value)}><option value="json">JSON</option><option value="csv">CSV</option></select></label>
        <label className="block text-sm">Page number<GuidedInput error={sourceError} className="input mt-1 w-full" type="number" min="1" value={page} onChange={(event) => setPage(Number(event.target.value))} /></label>
        <label className="block text-sm">Annotation index<GuidedInput error={indexError} className="input mt-1 w-full" type="number" min="0" value={annotationIndex} onChange={(event) => setAnnotationIndex(Number(event.target.value))} /></label>
        <label className="block text-sm">Destination type<select className="input mt-1 w-full" value={destinationType} onChange={(event) => setDestinationType(event.target.value)}><option value="internal">Internal PDF page</option><option value="external">External web URL</option></select></label>
        {destinationType === "internal" ? <label className="block text-sm">Destination page<GuidedInput error={destinationError} className="input mt-1 w-full" type="number" min="1" value={destinationPage} onChange={(event) => setDestinationPage(Number(event.target.value))} /></label> : <label className="block text-sm">Validated http(s) URL<input className="input mt-1 w-full" type="url" value={url} onChange={(event) => setUrl(event.target.value)} /></label>}
      </div>}
      {action === "viewerPreferences" && <div className="grid gap-3 sm:grid-cols-2">
        <label className="block text-sm">Initial page layout<select className="input mt-1 w-full" value={pageLayout} onChange={(event) => setPageLayout(event.target.value)}>{["SinglePage", "OneColumn", "TwoColumnLeft", "TwoColumnRight", "TwoPageLeft", "TwoPageRight"].map((item) => <option key={item}>{item}</option>)}</select></label>
        <label className="block text-sm">Initial page mode<select className="input mt-1 w-full" value={pageMode} onChange={(event) => setPageMode(event.target.value)}>{["UseNone", "UseOutlines", "UseThumbs", "FullScreen", "UseOC", "UseAttachments"].map((item) => <option key={item}>{item}</option>)}</select></label>
        <div className="space-y-2 sm:col-span-2">{checkbox("Hide toolbar", hideToolbar, setHideToolbar)}{checkbox("Hide menu bar", hideMenubar, setHideMenubar)}{checkbox("Fit viewer window to page", fitWindow, setFitWindow)}{checkbox("Center viewer window", centerWindow, setCenterWindow)}{checkbox("Display document title in title bar", displayTitle, setDisplayTitle)}</div>
      </div>}
      <div className="flex flex-wrap gap-2">{action === "editLink" && <button type="button" className="btn btn-ghost px-4 py-2.5 text-sm" disabled={!first || busy} onClick={inspectLinks}>Inspect existing links</button>}<button type="button" className="btn btn-primary px-5 py-2.5 text-sm" disabled={!first || busy || (action === "editLink" && !!(sourceError || destinationError || indexError)) || (action === "compareFields" && !second)} onClick={process}>{action === "editLink" ? "Update selected link" : "Process PDF"}</button><button type="button" className="btn btn-ghost px-4 py-2.5 text-sm" onClick={clear}>Reset</button></div>
    </div>
    {progress && <div className="card p-4" aria-live="polite">{progress.msg}</div>}
    {result && <ResultCard blob={result.blob} filename={result.name} meta={result.meta} onReset={clear} />}
  </div>;
}

const make = (title: string, action: string) => function Tool() { return <Pdf374Panel title={title} action={action} />; };
export const PdfNamedDestinationInspectorTool = make("PDF Named Destination Inspector", "namedDestinations");
export const PdfLinkDestinationEditorTool = make("PDF Link Destination Editor", "editLink");
export const PdfViewerPreferencesEditorTool = make("PDF Viewer Preferences Editor", "viewerPreferences");
export const PdfFormFieldValueComparatorTool = make("PDF Form Field Value Comparator", "compareFields");
export const PdfPageContentFingerprintExporterTool = make("PDF Page Content Fingerprint Exporter", "fingerprints");
