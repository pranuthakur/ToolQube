import { test as base, expect, type Locator, type Page } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { gotoTool } from "./readiness";
import { liveTools } from "../src/lib/tools";

export const test = base.extend<{ open: (slug: string) => Promise<Locator> }>({
  open: async ({ page, context, browserName, baseURL }, use) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("console", (m) => {
      if (m.type() === "error" || /hydration failed/i.test(m.text())) errors.push(m.text());
    });
    page.on("request", (req) => {
      const url = new URL(req.url());
      if (
        /^https?:/.test(url.protocol) &&
        (url.origin !== new URL(baseURL!).origin ||
          req.method() !== "GET" ||
          url.search.includes("ProbeLocal"))
      )
        errors.push(req.url());
    });
    if (browserName === "chromium") await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await page.addInitScript(() => {
      const original = navigator.clipboard.writeText.bind(navigator.clipboard);
      navigator.clipboard.writeText = async (text) => {
        await original(text);
        Reflect.set(window, "lastCopy", text);
      };
      // Capture programmatic download clicks (downloadBlob creates a transient
      // <a download> and clicks it) so specs can read the exact blob without
      // depending on the browser download pipeline.
      document.addEventListener("click", (e) => {
        const a = (e.target as Element | null)?.closest?.("a[download]");
        if (a) Reflect.set(window, "__tqDl", { url: (a as HTMLAnchorElement).href, name: (a as HTMLAnchorElement).download });
      });
    });
    await use(async (slug) => {
      const response = await gotoTool(page, slug);
      expect([200, 304]).toContain(response?.status());
      await expect(page.locator("h1").first()).toContainText(liveTools().find((t) => t.slug === slug)!.title);
      return page.locator("[data-tool-ready=true]");
    });
    expect(errors).toEqual([]);
  },
});
test.use({ timezoneId: "Asia/Kolkata", locale: "en-US" });
export const btn = (r: Locator, name: string) => r.getByRole("button", { name, exact: true });
export async function fill(r: Locator, values: (string | null)[]) {
  const fields = r.locator(
    "input:not([type=file],[type=checkbox],[type=hidden],[type=radio]),textarea:not([readonly]),select",
  );
  for (const [i, v] of values.entries())
    if (v !== null) {
      const f = fields.nth(i);
      if (await f.evaluate((el) => el.tagName === "SELECT")) await f.selectOption(v);
      else await f.fill(v);
    }
}
export async function copy(page: Page, b: Locator, value: string) {
  await page.evaluate(() => Reflect.deleteProperty(window, "lastCopy"));
  await b.click();
  await expect.poll(() => page.evaluate(() => Reflect.get(window, "lastCopy"))).toBe(value);
  if (page.context().browser()?.browserType().name() === "chromium")
    await expect
      .poll(() => page.evaluate(async () => (await navigator.clipboard.readText()).replaceAll("\r\n", "\n")))
      .toBe(value.replaceAll("\r\n", "\n"));
}
export async function download(page: Page, b: Locator) {
  const [d] = await Promise.all([page.waitForEvent("download"), b.click()]);
  const text = await readFile(await d.path(), "utf8");
  await d.delete();
  return text;
}
export async function evidence(data: unknown) {
  await test.info().attach("reference", { body: JSON.stringify(data), contentType: "application/json" });
}
