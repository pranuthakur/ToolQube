import { PDFDocument, drawObject, scale, pushGraphicsState, popGraphicsState } from "pdf-lib";
import { ensurePdfWorker, loadPdfDocument } from "./pdf-view";

function selection(value: string, count: number) {
  const selected = new Set<number>();
  for (const part of value.trim().toLowerCase() === "all" ? ["1-" + count] : value.split(",")) {
    const match = /^(\d+)(?:\s*-\s*(\d+))?$/.exec(part.trim());
    const first = Number(match?.[1]);
    const last = Number(match?.[2] ?? first);
    if (!first || first > last || last > count) {
      throw new Error(`Select pages from 1 to ${count}, or enter all.`);
    }
    for (let n = first; n <= last; n++) selected.add(n);
  }
  return selected;
}

// Rebuild to exclude the original resource trees of replaced pages.
export async function imagePages(input: ArrayBuffer, range: string, progress: (pct: number, msg: string) => void) {
  const source = await PDFDocument.load(input, { updateMetadata: false });
  const selected = selection(range, source.getPageCount());
  const output = await PDFDocument.create();
  const keep = source.getPageIndices().filter(i => !selected.has(i + 1));
  const copied = await output.copyPages(source, keep);
  let next = 0;
  ensurePdfWorker();
  const pdf = await loadPdfDocument(new Uint8Array(input.slice(0)), {
    standardFontDataUrl: new URL("/pdfa-fonts/", location.href).href,
    useSystemFonts: false, stopAtErrors: true,
  });
  try {
    if (pdf.numPages !== source.getPageCount()) throw new Error("Inconsistent PDF page count.");
    let total = 0;
    for (let n = 1; n <= pdf.numPages; n++) {
      if (!selected.has(n)) {
        output.addPage(copied[next++]);
        continue;
      }
      progress(10 + Math.floor(70 * n / pdf.numPages), `Rendering page ${n} of ${pdf.numPages}…`);
      const page = await pdf.getPage(n);
      const viewport = page.getViewport({ scale: 4 });
      const w = Math.ceil(viewport.width), h = Math.ceil(viewport.height);
      total += w * h;
      if (w > 16384 || h > 16384 || w * h > 16_000_000 || total > 64_000_000) {
        throw new Error("Image mode exceeds the 16 MP per page or 64 MP total limit. Select fewer or smaller pages.");
      }
      const canvas = document.createElement("canvas");
      try {
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext("2d", { alpha: false });
        if (!ctx) throw new Error("Canvas unavailable for image mode.");
        await page.render({ canvasContext: ctx, viewport, background: "white",
          transform: [w / viewport.width, 0, 0, h / viewport.height, 0, 0] }).promise;
        // Store opaque RGB directly. Avoid an alpha mask and a PNG encode/decode round trip.
        const rgb = new Uint8Array(w * h * 3);
        let pos = 0;
        for (let y = 0; y < h; y += 128) {
          const row = ctx.getImageData(0, y, w, Math.min(128, h - y)).data;
          for (let i = 0; i < row.length; i += 4) {
            rgb[pos++] = row[i];
            rgb[pos++] = row[i + 1];
            rgb[pos++] = row[i + 2];
          }
        }
        const width = viewport.width / 4, height = viewport.height / 4;
        const target = output.addPage([width, height]);
        const image = output.context.flateStream(rgb, {
          Type: "XObject", Subtype: "Image", Width: w, Height: h,
          ColorSpace: "DeviceRGB", BitsPerComponent: 8,
        });
        const name = target.node.newXObject("Page", output.context.register(image));
        target.pushOperators(pushGraphicsState(), scale(width, height), drawObject(name), popGraphicsState());
      } finally {
        canvas.width = canvas.height = 0;
        page.cleanup();
      }
    }
  } finally {
    await pdf.destroy();
  }
  progress(85, "Preparing archival copy…");
  return (await output.save()).buffer as ArrayBuffer;
}
