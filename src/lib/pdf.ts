"use client";

// Compatibility barrel: document model (pdf-lib) + rendering (pdfjs-dist).
// Import the narrow module instead when you only need one side:
//   "@/lib/pdf-doc"  — PDFDocument manipulation
//   "@/lib/pdf-view" — pdfjs rendering / text extraction
export * from "./pdf-doc";
export * from "./pdf-view";
