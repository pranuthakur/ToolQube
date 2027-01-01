"use client";

import { useCallback, useEffect, useRef, useState } from "react";

type PdfjsLib = typeof import("pdfjs-dist");
type PdfDocument = Awaited<ReturnType<PdfjsLib["getDocument"]>["promise"]>;

const MAX_PAGES = 80;
// Render thumbnails shortly before they scroll into view instead of all at
// once — page order, scrolling and selection are unchanged.
const ROOT_MARGIN = "100%";

interface State {
  thumbs: Record<number, string>;
  count: number;
  total?: number;
  loading: boolean;
  error: string | null;
}

/** Renders PDF pages to JPEG data-URLs for thumbnail grids, on demand. */
export function usePdfThumbs(data: ArrayBuffer | null, scale = 0.35) {
  const [state, setState] = useState<State>({ thumbs: {}, count: 0, loading: false, error: null });
  const gen = useRef(0);
  const attachRef = useRef<(index: number, el: Element | null) => void>(() => {});
  // Ref callbacks can fire before the effect installs attachRef; record the
  // latest element per index here and let the effect drain it.
  const pendingEls = useRef(new Map<number, Element | null>());

  const observe = useCallback((index: number, el: Element | null) => {
    pendingEls.current.set(index, el);
    attachRef.current(index, el);
  }, []);

  useEffect(() => {
    // NOTE: pendingEls is intentionally not cleared here — ref callbacks for
    // the commit that triggered this effect run before passive effects, so
    // clearing would drop the registrations the drain below depends on.
    const my = ++gen.current;
    let cancelled = false;
    let loadingTask: ReturnType<PdfjsLib["getDocument"]> | null = null;
    let pdf: PdfDocument | null = null;
    let destroyed = false;
    const destroyPdf = async () => {
      if (destroyed) return;
      destroyed = true;
      try {
        if (pdf) await pdf.destroy();
        else if (loadingTask) await loadingTask.destroy();
      } catch {
        // Cancellation may race with PDF.js finishing or rejecting its task.
      }
    };

    if (!data) {
      setState({ thumbs: {}, count: 0, loading: false, error: null });
      attachRef.current = () => {};
      return () => { cancelled = true; };
    }
    setState({ thumbs: {}, count: 0, loading: true, error: null });

    const elements = new Map<number, Element>();
    const elIndex = new Map<Element, number>();
    const queued = new Set<number>();
    const rendered = new Set<number>();
    const queue: number[] = [];
    let pumping = false;
    let observer: IntersectionObserver | null = null;

    const enqueue = (index: number) => {
      if (cancelled || gen.current !== my) return;
      if (index < 0 || index >= MAX_PAGES || rendered.has(index) || queued.has(index)) return;
      queued.add(index);
      queue.push(index);
      pump();
    };

    const pump = () => {
      if (pumping || cancelled || gen.current !== my) return;
      pumping = true;
      void (async () => {
        try {
          const doc = await pdfReady;
          if (!doc || cancelled || gen.current !== my) return;
          while (queue.length && !cancelled && gen.current === my) {
            const index = queue.shift()!;
            queued.delete(index);
            if (rendered.has(index)) continue;
            try {
              const page = await doc.getPage(index + 1);
              const vp = page.getViewport({ scale });
              const c = document.createElement("canvas");
              c.width = vp.width; c.height = vp.height;
              try {
                await page.render({ canvasContext: c.getContext("2d")!, viewport: vp }).promise;
                if (!cancelled && gen.current === my) {
                  // Encode eagerly — the canvas is released in `finally` and a
                  // setState updater may run after that.
                  const url = c.toDataURL("image/jpeg", 0.82);
                  rendered.add(index);
                  setState((s) => ({ ...s, thumbs: { ...s.thumbs, [index]: url } }));
                }
              } finally {
                try { page.cleanup(); }
                finally { c.width = 0; c.height = 0; }
              }
            } catch {
              // A single unreadable page must not stall the rest of the grid.
            }
            await new Promise((r) => setTimeout(r, 0));
          }
        } finally {
          pumping = false;
          if (queue.length && !cancelled && gen.current === my) pump();
        }
      })();
    };

    const attach = (index: number, el: Element | null) => {
      const prev = elements.get(index);
      if (prev === el) return;
      if (prev) {
        observer?.unobserve(prev);
        elIndex.delete(prev);
      }
      elements.delete(index);
      if (!el) return;
      elements.set(index, el);
      elIndex.set(el, index);
      observer?.observe(el);
    };
    attachRef.current = attach;

    observer = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        const index = elIndex.get(entry.target);
        if (index === undefined) continue;
        observer?.unobserve(entry.target);
        enqueue(index);
      }
    }, { rootMargin: ROOT_MARGIN });

    // Elements registered by ref callbacks before this effect ran.
    for (const [index, el] of pendingEls.current) if (el) attach(index, el);

    const pdfReady: Promise<PdfDocument | null> = (async () => {
      try {
        const { ensurePdfWorker, pdfjsLib } = await import("@/lib/pdf-view");
        ensurePdfWorker();
        loadingTask = pdfjsLib.getDocument({ data: new Uint8Array(data.slice(0)) });
        const doc = await loadingTask.promise;
        if (cancelled || gen.current !== my) { await destroyPdf(); return null; }
        pdf = doc;
        const count = Math.min(doc.numPages, MAX_PAGES);
        setState({ thumbs: {}, count, total: doc.numPages, loading: false, error: null });
        return doc;
      } catch (e) {
        await destroyPdf();
        if (!cancelled && gen.current === my) {
          setState({ thumbs: {}, count: 0, loading: false, error: e instanceof Error ? e.message : "Could not render preview" });
        }
        return null;
      }
    })();

    return () => {
      cancelled = true;
      attachRef.current = () => {};
      observer?.disconnect();
      elements.clear();
      elIndex.clear();
      void destroyPdf();
    };
  }, [data, scale]);

  return { ...state, observe };
}
