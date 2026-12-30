import type { PDFDocument, PDFField } from "pdf-lib";

// pdf-lib can delete child widgets without removing their page annotation
// references. Capture those refs before flatten/remove destroys the objects.
export function captureWidgetCleanup(doc: PDFDocument, fields: PDFField[]) {
  const refs = new Set(fields.flatMap(field => field.acroField.Kids()?.asArray() ?? [field.ref]));
  return () => {
    if (!refs.size) return;
    for (const page of doc.getPages()) {
      const annots = page.node.Annots();
      if (!annots) continue;
      for (let i = annots.size() - 1; i >= 0; i--) {
        const ref = annots.get(i);
        if (refs.has(ref)) annots.remove(i);
      }
    }
  };
}
