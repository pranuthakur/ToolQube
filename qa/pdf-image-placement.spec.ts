import { expect, test } from "@playwright/test";
import { PDFDocument, degrees } from "pdf-lib";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { gotoTool } from "./readiness";

test("PDF image auditor computes effective resolution from actual placement on each page", async ({ page }) => {
  const doc = await PDFDocument.create();
  const image = await doc.embedJpg(await readFile(join(__dirname, "pdf-samples", "placement.jpg")));
  for (const angle of [0,90]) {
    doc.addPage([400,400]).drawImage(image, { x: 160, y: 80, width: 144, height: 72, rotate: degrees(angle) });
  }
  await gotoTool(page, "pdf-image-resolution-auditor");
  await page.locator("input[data-upload-ready=true]").first().setInputFiles({
    name: "placement.pdf", mimeType: "application/pdf", buffer: Buffer.from(await doc.save()),
  });
  await page.getByRole("button", { name: "Audit embedded image resolution" }).click();
  const [dl] = await Promise.all([page.waitForEvent("download"), page.getByTestId("result-download").click()]);
  const csv = await readFile(await dl.path(), "utf8");
  for (const n of [1,2]) {
    expect(csv).toContain([n,1,image.width,image.height,"144.00","72.00",(image.width/2).toFixed(1),image.height.toFixed(1)].map(v => '"' + v + '"').join(","));
  }
});
