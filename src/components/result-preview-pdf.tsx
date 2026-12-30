"use client";

import { useEffect, useRef, useState } from "react";
import type { PDFDocumentLoadingTask, PDFDocumentProxy, RenderTask } from "pdfjs-dist";

const THUMBNAILS_PER_GROUP = 5;
const MAX_PAGE_PIXELS = 4_000_000;
const MAX_PAGE_EDGE = 4096;
const CONTROL = "btn btn-soft px-3 py-2 text-xs aria-pressed:ring-1 aria-pressed:ring-[var(--primary)]";

type Fit = "width" | "page";

async function renderPage(
  pdf: PDFDocumentProxy,
  number: number,
  canvas: HTMLCanvasElement,
  dimensions: { width: number; height: number },
  zoom: number,
  density: number,
  signal: AbortSignal,
) {
  const page = await pdf.getPage(number);
  let task: RenderTask | undefined;
  const cancel = () => task?.cancel();
  try {
    if (signal.aborted) return;
    const { width, height } = page.getViewport({ scale: 1 });
    if (!Number.isFinite(width * height) || width <= 0 || height <= 0) {
      throw new Error("Invalid PDF page dimensions.");
    }

    const fit = Math.min(dimensions.width / width, dimensions.height / height);
    const displayScale = Math.min(fit * zoom, 16_000 / Math.max(width, height));
    const pixelScale = Math.min(
      displayScale * density,
      MAX_PAGE_EDGE / Math.max(width, height),
      Math.sqrt(MAX_PAGE_PIXELS / (width * height)),
    );
    const viewport = page.getViewport({ scale: pixelScale });
    canvas.width = Math.max(1, Math.floor(viewport.width));
    canvas.height = Math.max(1, Math.floor(viewport.height));
    canvas.style.width = `${Math.max(1, width * displayScale)}px`;
    canvas.style.height = `${Math.max(1, height * displayScale)}px`;
    const ctx = canvas.getContext("2d", { alpha: false });
    if (!ctx) throw new Error("Canvas is unavailable.");

    // Render static page appearances only. The preview never mounts annotation or form layers.
    task = page.render({ canvasContext: ctx, viewport });
    signal.addEventListener("abort", cancel, { once: true });
    await task.promise;
  } finally {
    signal.removeEventListener("abort", cancel);
    page.cleanup();
  }
}

export function PdfPreview({ blob, expanded = false }: { blob: Blob; expanded?: boolean }) {
  const [loaded, setLoaded] = useState<{ blob: Blob; pdf: PDFDocumentProxy } | null>(null);
  const [failed, setFailed] = useState<Blob | null>(null);

  useEffect(() => {
    let active = true;
    let task: PDFDocumentLoadingTask | undefined;

    async function open() {
      try {
        const { ensurePdfWorker, pdfjsLib } = await import("@/lib/pdf-view");
        if (!active) return;
        const data = new Uint8Array(await blob.arrayBuffer());
        if (!active) return;
        if (!new TextDecoder().decode(data.subarray(0, 1024)).includes("%PDF-")) {
          throw new Error("Invalid PDF signature.");
        }
        ensurePdfWorker();
        task = pdfjsLib.getDocument({
          data,
          isEvalSupported: false,
          enableXfa: false,
          useWorkerFetch: false,
          maxImageSize: 12_000_000,
          canvasMaxAreaInBytes: 24 * 1024 * 1024,
        });
        const pdf = await task.promise;
        if (active) setLoaded({ blob, pdf });
      } catch {
        if (active) setFailed(blob);
        const failedTask = task;
        task = undefined;
        if (active) void failedTask?.destroy().catch(() => {});
      }
    }

    void open();
    return () => {
      active = false;
      void task?.destroy().catch(() => {});
    };
  }, [blob]);

  if (failed === blob) return <p role="alert" className="p-4">Could not open this PDF. It may be damaged or password protected.</p>;
  if (loaded?.blob !== blob) return <p role="status" className="p-4">Loading PDF preview…</p>;
  return <PdfPages key={loaded.pdf.loadingTask.docId} pdf={loaded.pdf} expanded={expanded} />;
}

function PdfPages({ pdf, expanded }: { pdf: PDFDocumentProxy; expanded: boolean }) {
  const [page, setPage] = useState(1);
  const [pageEntry, setPageEntry] = useState("1");
  const [fit, setFit] = useState<Fit>("page");
  const [zoom, setZoom] = useState(1);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [renderState, setRenderState] = useState<"loading" | "ready" | "error">("loading");
  const view = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const thumbnails = useRef<HTMLDivElement>(null);
  const groupStart = Math.floor((page - 1) / THUMBNAILS_PER_GROUP) * THUMBNAILS_PER_GROUP + 1;
  const groupLength = Math.min(THUMBNAILS_PER_GROUP, pdf.numPages - groupStart + 1);

  useEffect(() => {
    const element = view.current;
    if (!element) return;
    const measure = () => {
      const width = Math.max(0, element.clientWidth - 24);
      const height = Math.max(0, element.clientHeight - 24);
      setSize((old) => old.width === width && old.height === height ? old : { width, height });
    };
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    measure();
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    view.current?.scrollTo(0, 0);
  }, [page]);

  useEffect(() => {
    const target = canvas.current;
    if (!target || !size.width || !size.height) return;
    const abort = new AbortController();
    setRenderState("loading");
    const dimensions = { width: size.width, height: fit === "page" ? size.height : Infinity };
    const density = Math.min(window.devicePixelRatio || 1, 2);
    void renderPage(pdf, page, target, dimensions, zoom, density, abort.signal).then(() => {
      if (!abort.signal.aborted) setRenderState("ready");
    }).catch(() => {
      if (!abort.signal.aborted) setRenderState("error");
    });

    return () => {
      abort.abort();
      target.width = 0;
      target.height = 0;
    };
  }, [pdf, page, fit, zoom, size]);

  useEffect(() => {
    const targets = Array.from(thumbnails.current?.querySelectorAll("canvas") ?? []);
    const abort = new AbortController();

    async function renderThumbnails() {
      // Keep at most one thumbnail render in flight, independent of the main page.
      for (let index = 0; index < targets.length && !abort.signal.aborted; index++) {
        const target = targets[index];
        try {
          await renderPage(pdf, groupStart + index, target, { width: 48, height: 44 }, 1, 1, abort.signal);
          if (!abort.signal.aborted) target.style.visibility = "visible";
        } catch {
          // The numbered navigation button is still usable if its thumbnail fails.
        }
      }
    }

    void renderThumbnails();
    return () => {
      abort.abort();
      for (const target of targets) {
        target.width = 0;
        target.height = 0;
        target.style.visibility = "hidden";
      }
    };
  }, [pdf, groupStart]);

  const changeFit = (mode: Fit) => { setFit(mode); setZoom(1); };
  function changePage(next: number) {
    const number = Math.min(pdf.numPages, Math.max(1, next));
    setPage(number);
    setPageEntry(String(number));
  }

  return (
    <div className="min-w-0 space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <div role="group" aria-label="Page navigation" className="flex flex-wrap items-center gap-2">
          <button type="button" className={CONTROL} aria-label="Previous page" disabled={page <= 1} onClick={() => changePage(page - 1)}>Previous</button>
          <form className="flex items-center gap-1" onSubmit={(event) => {
            event.preventDefault();
            const number = Number(pageEntry);
            if (Number.isInteger(number) && number >= 1 && number <= pdf.numPages) changePage(number);
          }}>
            <input aria-label="Page number" name="page" type="number" className="input w-16! px-2! py-1.5! text-sm" min={1} max={pdf.numPages}
              value={pageEntry} onChange={(event) => setPageEntry(event.currentTarget.value)} required />
            <button type="submit" className={CONTROL}>Go</button>
          </form>
          <button type="button" className={CONTROL} aria-label="Next page" disabled={page >= pdf.numPages} onClick={() => changePage(page + 1)}>Next</button>
        </div>
        <p className="text-xs text-[var(--muted)]" role="status">Page {page} of {pdf.numPages}</p>
      </div>

      <div role="group" aria-label="PDF zoom" className="flex flex-wrap items-center gap-2">
        <button type="button" className={CONTROL} aria-label="Zoom out" disabled={zoom <= 0.5} onClick={() => setZoom((old) => old - 0.25)}>−</button>
        <span className="min-w-10 text-center text-xs tabular-nums" aria-label="Zoom level">{Math.round(zoom * 100)}%</span>
        <button type="button" className={CONTROL} aria-label="Zoom in" disabled={zoom >= 3} onClick={() => setZoom((old) => old + 0.25)}>+</button>
        <button type="button" className={CONTROL} aria-pressed={zoom === 1 && fit === "width"} onClick={() => changeFit("width")}>Fit to width</button>
        <button type="button" className={CONTROL} aria-pressed={zoom === 1 && fit === "page"} onClick={() => changeFit("page")}>Fit to page</button>
      </div>

      <div className="relative rounded-xl border border-[var(--line)] bg-[var(--elevated)]">
        <div ref={view} role="region" aria-label="PDF page view" tabIndex={0} className={`overflow-auto overscroll-contain [scrollbar-gutter:stable] ${expanded ? "h-[clamp(12rem,63dvh,55rem)]" : "h-[clamp(12rem,48dvh,40rem)]"}`}>
          <div className="flex w-max min-w-full justify-center p-3">
            <canvas ref={canvas} width={0} height={0} role="img" aria-label={`PDF page ${page}`} className={`shrink-0 shadow ${renderState !== "ready" ? "invisible" : ""}`} />
          </div>
        </div>
        {renderState === "loading" && <p role="status" className="pointer-events-none absolute inset-0 grid place-items-center p-4 text-sm">Rendering page…</p>}
        {renderState === "error" && <p role="alert" className="absolute inset-0 grid place-items-center p-4 text-sm">Could not render this page.</p>}
      </div>

      {pdf.numPages > 1 && (
        <div role="group" aria-label="Page thumbnails" className="flex flex-wrap items-center gap-2">
          <button type="button" className={CONTROL} aria-label="Previous thumbnails" disabled={groupStart === 1} onClick={() => changePage(groupStart - THUMBNAILS_PER_GROUP)}>‹</button>
          <div ref={thumbnails} className="flex flex-wrap gap-1">
            {Array.from({ length: groupLength }, (_, index) => {
              const number = groupStart + index;
              return (
                <button key={index} type="button" className="grid w-12 gap-0.5 rounded-lg border border-[var(--line)] p-0.5 text-xs aria-[current=page]:border-[var(--primary)] aria-[current=page]:bg-[var(--surface)]" aria-label={`Open page ${number}`} aria-current={page === number ? "page" : undefined} onClick={() => changePage(number)}>
                  <span className="grid h-11 place-items-center overflow-hidden">
                    <canvas width={0} height={0} aria-hidden="true" className="invisible" />
                  </span>
                  <span>{number}</span>
                </button>
              );
            })}
          </div>
          <button type="button" className={CONTROL} aria-label="Next thumbnails" disabled={groupStart + groupLength > pdf.numPages} onClick={() => changePage(groupStart + groupLength)}>›</button>
        </div>
      )}
    </div>
  );
}
