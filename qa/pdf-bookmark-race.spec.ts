import { test, expect } from "@playwright/test";
import { PDFDocument, PDFDict, PDFName, PDFString, PDFArray } from "pdf-lib";
import { readFile } from "node:fs/promises";
import { gotoTool } from "./readiness";

test("PDF bookmark editor preserves edits made during outline import", async ({ page }) => {
  const doc = await PDFDocument.create();
  const first = doc.addPage();
  doc.addPage();
  const tree = doc.context.obj({ Type: "Outlines", Count: 1 });
  const parent = doc.context.register(tree);
  const bookmark = doc.context.register(doc.context.obj({
    Parent: parent, Title: PDFString.of("Old"), Dest: [first.ref, "Fit"],
  }));
  tree.set(PDFName.of("First"), bookmark);
  tree.set(PDFName.of("Last"), bookmark);
  doc.catalog.set(PDFName.of("Outlines"), parent);
  await gotoTool(page, "pdf-bookmark-editor");
  const input = page.locator("input[data-upload-ready=true]").first();
  await page.evaluate(() => {
    const read = File.prototype.arrayBuffer;
    const gate = new Promise<void>(resolve => { (window as any).finishReading = resolve; });
    File.prototype.arrayBuffer = async function () {
      if (this.name === "outline.pdf") {
        (window as any).reading = true;
        await gate;
      }
      return read.call(this);
    };
  });
  await input.setInputFiles({ name: "outline.pdf", mimeType: "application/pdf", buffer: Buffer.from(await doc.save()) });
  await page.waitForFunction(() => (window as any).reading);
  const editor = page.getByLabel("Bookmark outline JSON");
  const desired = JSON.stringify([{ title: "Updated", page: 2 }]);
  await editor.fill(desired);
  await page.evaluate(() => (window as any).finishReading());
  const save = page.getByRole("button", { name: "Save bookmarks" });
  await expect(save).toBeEnabled();
  await page.waitForLoadState("networkidle");
  await expect(editor).toHaveValue(desired);
  await save.click();
  const [dl] = await Promise.all([page.waitForEvent("download"), page.getByTestId("result-download").click()]);
  const output = await PDFDocument.load(await readFile(await dl.path()));
  const item = output.catalog.lookup(PDFName.of("Outlines"), PDFDict).lookup(PDFName.of("First"), PDFDict);
  expect(item.lookup(PDFName.of("Title"), PDFString).decodeText()).toBe("Updated");
  expect(item.lookup(PDFName.of("Dest"), PDFArray).get(0)).toEqual(output.getPage(1).ref);
});
