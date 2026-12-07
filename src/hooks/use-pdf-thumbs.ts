"use client";

import { useEffect, useRef, useState } from "react";
import { ensurePdfWorker, pdfjsLib } from "@/lib/pdf";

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
    setState({ thumbs: {}, count: 0, loading: true, error: null });

    (async () => {
      try {
        ensurePdfWorker();
        const pdf = await pdfjsLib.getDocument({ data: new Uint8Array(data.slice(0)) }).promise;
        const count = Math.min(pdf.numPages, MAX_PAGES);
        const thumbs: Record<number, string> = {};
        for (let i = 1; i <= count; i++) {
          if (cancelled || gen.current !== my) return;
          const page = await pdf.getPage(i);
          const vp = page.getViewport({ scale });
          const c = document.createElement("canvas");
          c.width = vp.width; c.height = vp.height;
          await page.render({ canvasContext: c.getContext("2d")!, viewport: vp }).promise;
          thumbs[i - 1] = c.toDataURL("image/jpeg", 0.82);
          if (gen.current === my && !cancelled) {
            setState((s) => ({ ...s, thumbs: { ...s.thumbs, ...thumbs }, count }));
          }
          page.cleanup();
        }
        await pdf.destroy();
        if (!cancelled && gen.current === my) {
          setState((s) => ({ ...s, loading: false, count: pdf.numPages > MAX_PAGES ? MAX_PAGES : pdf.numPages }));
        }
      } catch (e) {
        if (!cancelled && gen.current === my) {
          setState({ thumbs: {}, count: 0, loading: false, error: e instanceof Error ? e.message : "Could not render preview" });
        }
      }
    })();

    return () => { cancelled = true; };
  }, [data, scale]);

  return state;
}
