import { expect, test } from "@playwright/test";
import { PDFDocument, PDFName, PDFDict } from "pdf-lib";
import { readFile } from "node:fs/promises";
import { gotoTool } from "./readiness";

for (const slug of ["pdf-flatten", "pdf-form-field-remover"]) {
  test(slug + " removes child widget references but keeps other annotations", async ({ page }) => {
    const doc = await PDFDocument.create();
    const field = doc.getForm().createTextField("Proof");
    field.setText("Retain on flatten");
    for (const width of [400, 480]) {
      const sheet = doc.addPage([width, 500]);
      sheet.drawText("PROOF " + width, { x: 30, y: 360 });
      sheet.node.addAnnot(doc.context.register(doc.context.obj({
        Type: "Annot", Subtype: "Text", Rect: [30, 30, 50, 50], Contents: "Note",
      })));
      field.addToPage(sheet, { x: 50, y: 200, width: 200, height: 40 });
    }
    await gotoTool(page, slug);
    await page.locator("input[data-upload-ready=true]").first().setInputFiles({
      name: "fields.pdf", mimeType: "application/pdf", buffer: Buffer.from(await doc.save()),
    });
    const flatten = slug === "pdf-flatten";
    if (!flatten) await page.getByRole("checkbox", { name: "Proof" }).check();
    await page.getByRole("button", { name: flatten ? "Flatten supported form fields" : "Remove selected fields" }).click();
    const [dl] = await Promise.all([page.waitForEvent("download"), page.getByTestId("result-download").click()]);
    const saved = await PDFDocument.load(await readFile(await dl.path()));
    expect(saved.getPageCount()).toBe(2);
    expect(saved.getForm().getFields()).toHaveLength(0);
    for (const sheet of saved.getPages()) {
      const annots = sheet.node.Annots()!;
      expect(annots.size()).toBe(1);
      expect(annots.lookup(0, PDFDict).get(PDFName.of("Subtype"))?.toString()).toBe("/Text");
    }
  });
}
