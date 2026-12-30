import { expect, test } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { degrees, PDFDocument } from "pdf-lib";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";
import { gotoTool } from "./readiness";

for (const count of [1, 2, 3, 5, 10]) {
  test(`PDF Page Size Changer preserves ${count} ordered pages and their artwork`, async ({ page }) => {
    const source = await PDFDocument.create();
    const labels: string[] = [];
    for (let index = 0; index < count; index++) {
      const sheet = source.addPage(index % 2 ? [480, 320] : [320, 480]);
      const blank = count === 10 && index === 4;
      const label = blank ? "" : `Café page ${index + 1} of ${count}`;
      labels.push(label);
      if (!blank) sheet.drawText(label, { x: 40, y: 120, size: 15 });
      if (count === 10 && index === 2) sheet.setRotation(degrees(90));
    }
    await gotoTool(page, "pdf-page-size-changer");
    await page.locator('input[data-upload-ready="true"]').setInputFiles({
      name: "ordered.pdf", mimeType: "application/pdf", buffer: Buffer.from(await source.save()),
    });
    await expect(page.getByAltText("Original PDF first page")).toBeVisible();
    await page.getByRole("button", { name: "Create resized PDF" }).click();
    const downloadButton = page.getByTestId("result-download");
    await expect(page.locator(".toast").or(downloadButton).first()).toBeVisible();
    expect(await page.locator(".toast").allTextContents()).toEqual([]);
    const [download] = await Promise.all([page.waitForEvent("download"), downloadButton.click()]);
    const bytes = await readFile(await download.path());
    expect(bytes.length).toBeGreaterThan(0);
    const result = await getDocument({ data: new Uint8Array(bytes), useSystemFonts: true }).promise;
    try {
      expect(result.numPages).toBe(count);
      for (const [index, expected] of labels.entries()) {
        const sheet = await result.getPage(index + 1);
        const viewport = sheet.getViewport({ scale: 1 });
        expect(viewport.width).toBeCloseTo(595.28, 1);
        expect(viewport.height).toBeCloseTo(841.89, 1);
        const content = await sheet.getTextContent();
        expect(content.items.map(item => "str" in item ? item.str : "").join("")).toBe(expected);
        if (count === 10 && index === 2) {
          const text = content.items.find(item => "str" in item);
          expect(text && "transform" in text && text.transform[1]).toBeLessThan(0);
        }
      }
    } finally {
      await result.destroy();
    }
  });
}
