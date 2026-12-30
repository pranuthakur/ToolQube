"use client";

import { useEffect, useRef, useState } from "react";

type PdfjsLib = typeof import("pdfjs-dist");

const MAX_PAGES = 80;

interface State {
  thumbs: Record<number, string>;
  count: number;
  loading: boolean;
  error: string | null;
}

/** Renders every page of a PDF to JPEG data-URLs for thumbnail grids. */
export function usePdfThumbs(data: ArrayBuffer | null, scale = 0.35) {
  const [state, setState] = useState<State>({ thumbs: {}, count: 0, loading: false, error: null });
  const gen = useRef(0);

  useEffect(() => {
    if (!data) {
      setState({ thumbs: {}, count: 0, loading: false, error: null });
      return;
    }
    const my = ++gen.current;
    let cancelled = false;
    let loadingTask: ReturnType<PdfjsLib["getDocument"]> | null = null;
    let pdf: Awaited<ReturnType<PdfjsLib["getDocument"]>["promise"]> | null = null;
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
    setState({ thumbs: {}, count: 0, loading: true, error: null });

    (async () => {
      try {
        const { ensurePdfWorker, pdfjsLib } = await import("@/lib/pdf-view");
        ensurePdfWorker();
        loadingTask = pdfjsLib.getDocument({ data: new Uint8Array(data.slice(0)) });
        pdf = await loadingTask.promise;
        if (cancelled || gen.current !== my) { await destroyPdf(); return; }
        const count = Math.min(pdf.numPages, MAX_PAGES);
        const thumbs: Record<number, string> = {};
        for (let i = 1; i <= count; i++) {
          if (cancelled || gen.current !== my) return;
          const page = await pdf.getPage(i);
          const vp = page.getViewport({ scale });
          const c = document.createElement("canvas");
          c.width = vp.width; c.height = vp.height;
          try {
            await page.render({ canvasContext: c.getContext("2d")!, viewport: vp }).promise;
            if (!cancelled && gen.current === my) {
              thumbs[i - 1] = c.toDataURL("image/jpeg", 0.82);
              setState((s) => ({ ...s, thumbs: { ...s.thumbs, ...thumbs }, count }));
            }
          } finally {
            try { page.cleanup(); }
            finally { c.width = 0; c.height = 0; }
          }
          if (cancelled || gen.current !== my) { await destroyPdf(); return; }
        }
        await destroyPdf();
        if (!cancelled && gen.current === my) {
          setState((s) => ({ ...s, loading: false, count: (pdf?.numPages ?? 0) > MAX_PAGES ? MAX_PAGES : (pdf?.numPages ?? 0) }));
        }
      } catch (e) {
        await destroyPdf();
        if (!cancelled && gen.current === my) {
          setState({ thumbs: {}, count: 0, loading: false, error: e instanceof Error ? e.message : "Could not render preview" });
        }
      }
    })();

    return () => {
      cancelled = true;
      void destroyPdf();
    };
  }, [data, scale]);

  return state;
}
