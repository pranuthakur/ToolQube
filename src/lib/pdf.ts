"use client";

import * as pdfjsLib from "pdfjs-dist";
import { PDFDocument, degrees, rgb, StandardFonts, type PDFPage, type PDFImage } from "pdf-lib";

let workerSet = false;
export function ensurePdfWorker() {
  if (workerSet || typeof window === "undefined") return;
  workerSet = true;
  pdfjsLib.GlobalWorkerOptions.workerSrc =
    `https://unpkg.com/pdfjs-dist@${pdfjsLib.version}/build/pdf.worker.min.mjs`;
}

export async function loadPdf(bytes: ArrayBuffer | Uint8Array) {
  return PDFDocument.load(bytes, { ignoreEncryption: true });
}

export { pdfjsLib, PDFDocument, degrees, rgb, StandardFonts };
export type { PDFPage, PDFImage };
