import { test, expect } from "@playwright/test";
import { PDFDocument } from "pdf-lib";
import { readFile } from "node:fs/promises";
import { gotoTool } from "./readiness";

test("PDF blank detector uses the displayed threshold and distinguishes a marked page from a blank one", async ({ page }) => {
  const doc = await PDFDocument.create();
  doc.addPage([400,400]).drawRectangle({ x: 80, y: 80, width: 100, height: 120 });
  doc.addPage([400,400]);
  await gotoTool(page, "pdf-blank-page-detector");
  await page.locator("input[data-upload-ready=true]").first().setInputFiles({
    name: "marked.pdf", mimeType: "application/pdf", buffer: Buffer.from(await doc.save()),
  });
  const slider = page.getByLabel("Blank page threshold");
  await expect(slider).toBeVisible();
  const ratio = Number(await slider.inputValue()) / 100;
  const label = await slider.locator("..").innerText();
  await page.getByRole("button", { name: "Analyze pages" }).click();
  const [download] = await Promise.all([page.waitForEvent("download"), page.getByTestId("result-download").click()]);
  const csv = await readFile(await download.path(), "utf8");
  expect.soft(label).toContain(ratio.toFixed(1) + "%");
  expect(csv).toMatch(/"1","[\d.]+","no"/);
  expect(csv).toContain('"2","0.000","yes"');
});
