import { test, expect } from "@playwright/test";
import { gotoTool } from "./readiness";

test.describe("bounded user regex execution", () => {
  test("regex tester preserves capture groups and replacement behavior", async ({ page }) => {
    await gotoTool(page, "regex-tester");
    await page.getByLabel("Regex pattern").fill("(\\w+):(\\d+)");
    await page.locator("textarea").first().fill("a:1 b:22");
    await page.getByLabel("Replacement").fill("$2-$1");
    await expect(page.getByText("2 matches")).toBeVisible();
    await expect(page.getByText("a · 1")).toBeVisible();
    await expect(page.locator(".card").last()).toContainText("1-a 22-b");
  });

  test("invalid patterns show a useful error instead of breaking the page", async ({ page }) => {
    await gotoTool(page, "regex-tester");
    await page.getByLabel("Regex pattern").fill("[");
    await expect(page.getByRole("status")).toContainText(/regular expression|character class/i);
    await expect(page.getByLabel("Regex pattern")).toBeEnabled();
  });

  test("catastrophic backtracking is stopped in a worker while the UI stays responsive", async ({ page }) => {
    await page.addInitScript(() => {
      const stats = { created: 0, terminated: 0 };
      (window as any).__regexWorkerStats = stats;
      const OriginalWorker = window.Worker;
      window.Worker = new Proxy(OriginalWorker, {
        construct(target, args, newTarget) {
          const worker = Reflect.construct(target, args, newTarget) as Worker;
          stats.created++;
          const terminate = worker.terminate.bind(worker);
          worker.terminate = () => { stats.terminated++; terminate(); };
          return worker;
        },
      });
    });
    await gotoTool(page, "regex-tester");
    await page.getByLabel("Regex pattern").fill("^(a+)+$");
    await page.locator("textarea").first().fill(`${"a".repeat(80_000)}!`);
    await expect(page.getByRole("button", { name: "Cancel analysis" })).toBeVisible({ timeout: 3000 });
    await expect(page.getByRole("status")).toContainText("2.5 second safety limit", { timeout: 7000 });
    await expect(page.getByLabel("Regex pattern")).toBeEnabled();
    const afterTimeout = await page.evaluate(() => (window as any).__regexWorkerStats as { created: number; terminated: number });
    expect(afterTimeout.created).toBeGreaterThan(0);
    expect(afterTimeout.terminated).toBe(afterTimeout.created);

    await page.getByLabel("Regex pattern").fill("a+");
    await page.locator("textarea").first().fill("aa!");
    await expect(page.getByText("1 match", { exact: true })).toBeVisible();
  });

  test("find and replace cancellation terminates its active worker", async ({ page }) => {
    await gotoTool(page, "text-find-replace");
    await page.locator("textarea").first().fill(`${"a".repeat(40_000)}!`);
    await page.getByLabel("Find").fill("^(a+)+$");
    await page.getByLabel("Regular expression").check();
    const cancel = page.getByRole("button", { name: "Cancel operation" });
    await expect(cancel).toBeVisible({ timeout: 3000 });
    await cancel.click();
    await expect(page.getByRole("status")).toContainText("cancelled");
    await expect(page.locator("textarea").first()).toBeEnabled();
  });

  test("replacement expansion is bounded before the output can exhaust browser memory", async ({ page }) => {
    await gotoTool(page, "text-find-replace");
    await page.locator("textarea").first().fill("a".repeat(60));
    await page.getByLabel("Find").fill("a");
    await page.getByLabel("Replace with").fill("x".repeat(20_000));
    await expect(page.getByRole("status")).toContainText("1,000,000 character safety limit", { timeout: 10000 });
    await expect(page.locator("textarea").first()).toBeEnabled();
  });
});
