import { test, expect } from "@playwright/test";
import { memoize } from "../src/lib/lazy-deps";
import { TOOLS } from "../src/lib/tools";

test("a failed shared import can be retried explicitly and success is cached", async () => {
  let attempts = 0;
  const load = memoize(async () => {
    if (++attempts === 1) throw new Error("chunk unavailable");
    return { loaded: true };
  });
  const first = load();
  expect(load()).toBe(first);
  await expect(first).rejects.toThrow("try again");
  expect(attempts).toBe(1);
  const retry = load();
  expect(await retry).toEqual({ loaded: true });
  expect(load()).toBe(retry);
  expect(attempts).toBe(2);
});

test("directory matches the original search across sections, including disabled entries", async ({ page }) => {
  await page.goto("/tools");
  await page.locator('[data-app-ready=true]').waitFor({ state: "attached" });
  const input = page.getByRole("textbox", { name: "Search tools" });
  const sections = new Set(TOOLS.map(t => t.section));
  const queries = ["MERGE PDF", "  jpg ", "pdf to", "C++", "°", "no-result-xyz", "छ", ...Array.from(sections, s =>
    TOOLS.find(t => t.section === s)!.keywords[0]), ""];
  for (const query of queries) {
    await input.fill(query);
    const expected = TOOLS.filter(t => [t.title, t.short, t.description, ...t.keywords]
      .join(" ").toLowerCase().includes(query.trim().toLowerCase()));
    await expect(page.locator("main .card h3")).toHaveText(expected.map(t => t.title));
  }
  await expect(page.locator('main a[href^="/tools/"]').filter({ has: page.locator("h3") })).toHaveCount(552);
  await expect(page.locator('main [aria-disabled=true] h3')).toHaveCount(0);
  for (const slug of ["protect-pdf", "unlock-pdf"]) {
    await expect(page.locator(`main a.card[href="/tools/${slug}"]`)).toHaveCount(1);
  }
});

test("DOCX chunk outage reports a loading error and retries without losing the selected file", async ({ page }) => {
  await page.goto("/tools/docx-to-text");
  await page.locator('input[data-upload-ready="true"]').setInputFiles("qa/fixtures/sample.docx");
  const extract = page.getByRole("button", { name: "Extract text" });
  await expect(extract).toBeEnabled();
  await page.route("**/*.js", route => route.abort("failed"));
  await extract.click();
  await expect(page.getByText(/Could not load a processing component/)).toBeVisible();
  await expect(page.getByText(/Office package is malformed/)).toHaveCount(0);
  await page.unroute("**/*.js");
  await extract.click();
  await expect(page.getByLabel("Extracted text")).not.toHaveValue("");
});

test("offscreen directory links are findable and keyboard accessible", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/tools");
  await page.locator('[data-app-ready=true]').waitFor({ state: "attached" });
  const links = page.locator('main a[href^="/tools/"]').filter({ has: page.locator("h3") });
  const last = TOOLS.filter(t => t.status === "live").at(-1)!;
  await expect(links.last()).toHaveAccessibleName(new RegExp(last.title));
  expect(await page.evaluate(title => (window as unknown as { find(text: string): boolean }).find(title), last.title)).toBe(true);
  await links.nth((await links.count()) - 2).focus();
  await page.keyboard.press("Tab");
  await expect(links.last()).toBeFocused();
  await expect(links.last()).toBeInViewport();
  const height = await page.evaluate(() => document.documentElement.scrollHeight);
  await page.keyboard.press("Enter");
  // Keyboard-activated client navigations from the deepest scroll position
  // showed the worst commit latency in WebKit under suite load (one observed
  // commit exceeded 20s; the destination always renders correctly), so this
  // single site gets a wider bounded window.
  await expect(page).toHaveURL(new RegExp("/tools/" + last.slug + "$"), { timeout: 30_000 });
  await page.goBack();
  await expect(links.last()).toBeInViewport({ timeout: 20_000 });
  expect(await page.evaluate(() => document.documentElement.scrollHeight)).toBe(height);
});
