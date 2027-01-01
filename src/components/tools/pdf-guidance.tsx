"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { InlineValidationMessage, InputGuidance } from "./media-guidance";

export function pageError(value: number, total: number) {
  if (!Number.isInteger(value) || value < 1) return "Enter a whole page number starting at 1.";
  if (total && value > total) return "Page " + value + " does not exist. This PDF has " + total + (total === 1 ? " page." : " pages.");
  return "";
}

// Text and header/footer use document order and collapse duplicates.
// OCR and links accept only one inclusive range, or blank for every page.
export function pageList(value: string, total: number, single = false) {
  const pages = new Set<number>();
  if (single && !value.trim()) return { pages: [], error: "" };
  for (const part of single ? [value] : value.split(",")) {
    const match = /^(\d+)(?:\s*-\s*(\d+))?$/.exec(part.trim());
    if (!match || (single && !match[2])) return { pages: [], error: single
      ? "Enter one range such as 1-1, or leave blank for all pages."
      : "Enter page numbers or ranges separated by commas." };
    const start = Number(match[1]), end = Number(match[2] ?? match[1]);
    const error = pageError(start, total) || pageError(end, total) ||
      (start > end ? "The last page must be at least the first page." : "");
    if (error) return { pages: [], error };
    if (!single && total) for (let n = start; n <= end; n++) pages.add(n);
  }
  return { pages: [...pages].sort((a, b) => a - b), error: "" };
}

export function useLatestRead() {
  const id = useRef(0);
  return useCallback(() => {
    const current = ++id.current;
    return () => id.current === current;
  }, []);
}

async function openPdf(buffer: ArrayBuffer, strict = false) {
  const { PDFDocument } = await import("@/lib/pdf-doc");
  return PDFDocument.load(new Uint8Array(buffer), { ignoreEncryption: !strict });
}

// Hand the preflight document to the first editor only. Subsequent edits must
// start with pristine bytes because pdf-lib operations mutate the document.
const pending = new WeakMap<ArrayBuffer, ReturnType<typeof openPdf>>();
export function takePdf(buffer: ArrayBuffer, strict = false) {
  const doc = pending.get(buffer);
  pending.delete(buffer);
  return doc ?? openPdf(buffer, strict);
}

async function openView(buffer: ArrayBuffer) {
  const { ensurePdfWorker, loadPdfDocument } = await import("@/lib/pdf-view");
  ensurePdfWorker();
  return loadPdfDocument(new Uint8Array(buffer.slice(0)));
}

const views = new WeakMap<ArrayBuffer, ReturnType<typeof openView>>();
export function takeView(buffer: ArrayBuffer) {
  const view = views.get(buffer);
  views.delete(buffer);
  return view ?? openView(buffer);
}

type Info = { buffer: ArrayBuffer; total: number; error: string };
export function usePdfInfo(buffer?: ArrayBuffer, reuse: boolean | "strict" | "view" = false) {
  const [info, setInfo] = useState<Info>();
  useEffect(() => {
    if (!buffer) { setInfo(undefined); return; }
    let active = true;
    if (reuse === "view") {
      const task = openView(buffer);
      views.set(buffer, task);
      void task.then(doc => {
        if (active) setInfo({ buffer, total: doc.numPages, error: "" });
      }).catch(error => {
        if (active) setInfo({ buffer, total: 0, error: error?.name === "PasswordException"
          ? "This PDF needs a password. Choose an unlocked copy."
          : "Unable to read this PDF. Check the file or export a fresh copy." });
      });
      return () => {
        active = false;
        if (views.get(buffer) === task) {
          views.delete(buffer);
          void task.then(doc => doc.destroy()).catch(() => {});
        }
      };
    }
    const task = pending.get(buffer) ?? openPdf(buffer, reuse === "strict");
    pending.set(buffer, task);
    void task.then(doc => {
      if (active) setInfo({ buffer, total: doc.getPageCount(), error: doc.isEncrypted
        ? "This PDF is protected. Use an unlocked copy if the contents are unavailable." : "" });
    }).catch(() => {
      if (active) setInfo({ buffer, total: 0, error: "Could not read the page count. Check the PDF or try a fresh, unlocked copy." });
    }).finally(() => {
      if (!reuse && pending.get(buffer) === task) pending.delete(buffer);
    });
    return () => { active = false; };
  }, [buffer, reuse]);
  return info && info.buffer === buffer ? info : { total: 0, error: "" };
}

export function PdfSummary({ info, limit }: { info: Pick<Info, "total" | "error">; limit?: number }) {
  return <div className="grid min-w-0 gap-1 text-sm" aria-live="polite">
    {info.total > 0 && <InputGuidance>This PDF contains {info.total} {info.total === 1 ? "page" : "pages"}.</InputGuidance>}
    {info.error && <InlineValidationMessage>{info.error}</InlineValidationMessage>}
    {!!limit && info.total > limit && <InlineValidationMessage>This tool accepts up to {limit} pages. Split the PDF first.</InlineValidationMessage>}
    {!info.total && !info.error && "Reading page count..."}
  </div>;
}
