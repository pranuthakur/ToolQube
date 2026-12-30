"use client";

import * as pdfjsLib from "pdfjs-dist";
import type { DocumentInitParameters } from "pdfjs-dist/types/src/display/api";

let workerSet = false;
export function ensurePdfWorker() {
  if (workerSet || typeof window === "undefined") return;
  workerSet = true;
  pdfjsLib.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";
}

export { pdfjsLib };

// Opens a PDF document and guarantees the loading task is destroyed when the
// initial load fails, so a rejected parse cannot retain a PDF.js worker.
// On success ownership of the returned document passes to the caller, which
// must still call doc.destroy() when finished.
export async function loadPdfDocument(data: Uint8Array, params?: Omit<DocumentInitParameters, "data">) {
  const task = pdfjsLib.getDocument({ ...(params ?? {}), data });
  try {
    return await task.promise;
  } catch (error) {
    await task.destroy().catch(() => {});
    throw error;
  }
}
