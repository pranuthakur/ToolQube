import { expect, test } from "@playwright/test";
import { liveTools } from "../src/lib/tools";

test("Features exposes every live title, description and destination without scripts", async ({ browser, baseURL }) => {
  const page = await browser.newPage({ javaScriptEnabled: false, baseURL });
  try {
    await page.goto("/features");
    const cards = await page.locator("main a.card").evaluateAll(links =>
      links.map(link => [
        link.getAttribute("href"),
        link.querySelector("h3")?.textContent,
        link.querySelector("p")?.textContent,
        link.querySelector("span")?.textContent,
      ])
    );
    expect(cards).toEqual(liveTools().map(tool =>
      [`/tools/${tool.slug}`, tool.title, tool.description, "Try it →"]
    ));
  } finally {
    await page.close();
  }
});

test("home search keeps registry order, limits suggestions, and submits the first live match", async ({ page }) => {
  await page.goto("/");
  await page.locator("[data-app-ready=true]").waitFor({ state: "attached" });
  const input = page.getByRole("searchbox", { name: "Search tools" });
  const panel = page.getByRole("search").locator("..");
  const labels = panel.locator('button[type="button"] > span:first-child');
  for (const query of ["p", "  PDF ", "merge pdf", "color"]) {
    const matches = liveTools().filter(t =>
      [t.title, t.short, t.description, ...t.keywords].join(" ").toLowerCase().includes(query.trim().toLowerCase())
    );
    await input.fill(query);
    await expect(labels).toHaveText(matches.slice(0, 6).map(t => t.title));
  }
  await input.press("Escape");
  await expect(labels).toHaveCount(0);
  await input.fill("no-result-5c");
  await expect(panel.getByText(/No tools match/)).toBeVisible();
  await input.fill("merge pdf");
  await input.press("Enter");
  // router.push commit can exceed the default 5s window in WebKit/Firefox under
  // full-suite load (traces show /tools/merge-pdf renders), so allow a wider
  // bounded window.
  await expect(page).toHaveURL(/\/tools\/merge-pdf$/, { timeout: 20_000 });
});
