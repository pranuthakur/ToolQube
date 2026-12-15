import { expect, type Page } from "@playwright/test";

export async function waitForAppReady(page: Page) {
  await expect(page.locator('[data-app-ready="true"]')).toHaveCount(1, { timeout: 20_000 });
}

export async function waitForToolReady(page: Page, slug: string) {
  await waitForAppReady(page);
  const toolRoot = page.locator(`[data-tool-root="${slug}"]`);
  await expect(toolRoot).toHaveAttribute("data-tool-ready", "true", { timeout: 30_000 });
}

export async function gotoTool(page: Page, slug: string) {
  const response = await page.goto(`/tools/${slug}`, { waitUntil: "domcontentloaded" });
  await waitForToolReady(page, slug);
  return response;
}
