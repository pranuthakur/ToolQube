import { test, expect } from "@playwright/test";
import { join } from "node:path";
import { readFile } from "node:fs/promises";
import { PDFDocument } from "pdf-lib";
import JSZip from "jszip";
import { gotoTool } from "./readiness";
import cases from "./pdf-reuse-cases.json";

// Two mixed-size pages, each containing text, vectors and a JPEG. Page one
// has a link, comment and text field. The document also has a TOC and attachment.
const proof = join(__dirname, "pdf-samples", "pdf-proof-2.pdf");
const other = join(__dirname, "pdf-samples", "pdf-proof-3.pdf");
const counts: Record<string, number> = {
  "pdf-booklet": 4, "pdf-poster-tiler": 8, "pdf-n-up": 1,
  "pdf-contact-sheet": 1, "pdf-blank-page-inserter": 3,
  "pdf-toc-generator": 3, "pdf-page-interleaver": 5,
};

for (const [slug, [action, extension]] of Object.entries(cases)) {
  test(slug + " rejects unsupported input, processes and reuses the same file", async ({ page }) => {
    await gotoTool(page, slug);
    const root = page.locator("[data-tool-ready=true]");
    const files = root.locator("input[data-upload-ready=true]");
    const button = (name: string) => root.getByRole("button", { name, exact: true }).first();
    const download = page.getByTestId("result-download").first();
    await files.first().setInputFiles({ name: "unsupported.txt", mimeType: "text/plain", buffer: Buffer.from("wrong type") });
    await expect(page.locator(".toast").first()).toContainText(/unsupported file type/i);
    await expect(download).toHaveCount(0);

    for (let turn = 0; turn < 2; turn++) {
      await files.first().setInputFiles(slug === "pdf-page-interleaver" ? [proof, other] : proof);
      if (slug === "pdf-metadata-comparator") await files.last().setInputFiles(other);
      if (slug === "pdf-crop") await button("Preview crop").click();
      if (slug === "pdf-header-footer") await button("Preview header and footer").click();
      if (slug === "pdf-ocr") await root.getByRole("textbox").first().fill("1-1");
      if (slug === "pdf-text-search-locator") await root.getByRole("textbox").first().fill("PROOF");
      if (slug === "pdf-form-data-importer") await root.locator("textarea").fill('{"Proof":"Updated"}');
      if (slug === "pdf-bookmark-editor") {
        await expect(button(action)).toBeEnabled();
        await root.locator("textarea").fill('[{"title":"Proof outline","page":2}]');
      }
      if (slug === "pdf-form-field-renamer") {
        await root.locator("select").first().selectOption({ label: "Proof" });
        await root.getByRole("textbox").last().fill("Renamed");
      }
      if (slug === "pdf-form-field-remover") await root.getByRole("checkbox", { name: "Proof" }).check();
      await button(action).click();
      const [event] = await Promise.all([page.waitForEvent("download"), download.click()]);
      expect(event.suggestedFilename()).toMatch(new RegExp("\\." + extension + "$", "i"));
      const bytes = await readFile(await event.path());
      expect(bytes.length).toBeGreaterThan(0);
      if (extension === "pdf") {
        const doc = await PDFDocument.load(bytes);
        expect(doc.getPageCount()).toBe(counts[slug] ?? 2);
        if (slug === "pdf-form-data-importer") expect(doc.getForm().getTextField("Proof").getText()).toBe("Updated");
        if (slug === "pdf-form-field-renamer") expect(doc.getForm().getTextField("Renamed").getText()).toBe("Value 2");
      } else if (extension === "zip") {
        const zip = await JSZip.loadAsync(bytes, { checkCRC32: true });
        if (slug === "pdf-attachment-extractor") expect(await zip.file("marker.txt")?.async("string")).toBe("local proof");
        else expect(Object.values(zip.files).filter(entry => !entry.dir)).toHaveLength(2);
      } else if (extension === "json") {
        const data = JSON.parse(bytes.toString());
        if (slug === "pdf-form-data-exporter") expect(data).toEqual([{ name: "Proof", value: "Value 2" }]);
        else if (slug === "pdf-named-destination-inspector") expect(data.count).toBe(0);
        else expect(data.pages).toHaveLength(2);
      } else if (extension === "txt") expect(bytes.toString()).toContain("PROOF 1 of 2");
      else {
        const rows = bytes.toString().trim().split(/\r?\n/);
        expect(rows[0]).toContain(",");
        const empty = ["pdf-ocg-inspector", "pdf-javascript-action-inspector", "pdf-duplicate-page-detector"].includes(slug);
        expect(rows.length === 1).toBe(empty);
      }

      // These two editors offer only document navigation to start a fresh workflow.
      if (slug === "pdf-crop" || slug === "pdf-header-footer") await gotoTool(page, slug);
      else await root.getByRole("button", { name: /^(Start over|Reset|Process another|Try another|New PDF)/i }).first().click();
      if (slug === "pdf-metadata-comparator") {
        await button("Replace PDF 1").click();
        await button("Replace PDF 2").click();
      }
      await expect(download).toBeHidden();
      await expect.poll(() => page.workers().length).toBe(0);
    }
  });
}
