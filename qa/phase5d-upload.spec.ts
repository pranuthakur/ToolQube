import { expect, test } from "@playwright/test";

test("Image Resizer accepts the same file again after starting over", async ({ page }) => {
  await page.goto("/tools/image-resizer");
  const input = page.locator('input[data-upload-ready="true"]');
  for (let pass = 0; pass < 2; pass++) {
    await input.setInputFiles("qa/fixtures/img1.png");
    await expect(input).toHaveValue("");
    await page.getByRole("button", { name: "Resize image", exact: true }).click();
    await expect(page.getByTestId("result-download")).toBeVisible();
    await page.getByRole("button", { name: "Start over" }).click();
    await expect(page.getByTestId("result-download")).toHaveCount(0);
  }
});

test("Merge PDF accepts selections without starting a preview worker", async ({ page }) => {
  const workers: string[] = [];
  page.on("worker", worker => workers.push(worker.url()));
  await page.goto("/tools/merge-pdf");
  const input = page.locator('input[data-upload-ready="true"]');
  await input.setInputFiles(["qa/fixtures/doc2.pdf", "qa/fixtures/doc3.pdf"]);
  await expect(page.getByRole("button", { name: "Merge PDFs", exact: true })).toBeEnabled();
  await expect(input).toHaveValue("");
  expect(workers).toEqual([]);
  await page.getByRole("button", { name: "Clear all" }).click();
  await expect(page.getByRole("button", { name: "Clear all" })).toHaveCount(0);
});

