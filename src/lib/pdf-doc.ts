"use client";

import { PDFDocument, degrees, rgb, StandardFonts, type PDFPage, type PDFImage } from "pdf-lib";

export async function loadPdf(bytes: ArrayBuffer | Uint8Array) {
  return PDFDocument.load(bytes, { ignoreEncryption: true });
}

export { PDFDocument, degrees, rgb, StandardFonts };
export type { PDFPage, PDFImage };
