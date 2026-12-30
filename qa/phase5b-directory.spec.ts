import { expect, test } from "@playwright/test";
import { liveSections, SECTION_LABELS, TOOLS } from "../src/lib/tools";

for (const width of [390, 1280]) {
  test.describe(`directory at ${width}px`, () => {
    test.use({ viewport: { width, height: 844 }, reducedMotion: "reduce", colorScheme: "dark" });

    test("combined filters preserve order, card identity and keyboard traversal", async ({ page }) => {
      const errors: string[] = [];
      page.on("pageerror", error => errors.push(error.message));
      page.on("console", message => {
        if (message.type() === "error" && /hydration|react error/i.test(message.text())) errors.push(message.text());
      });
      await page.addInitScript(() => localStorage.setItem("theme", "system"));
      await page.goto("/tools");
      await page.locator("[data-app-ready=true]").waitFor({ state: "attached" });
      await expect(page.locator("html")).toHaveClass(/dark/);
      const input = page.getByRole("textbox", { name: "Search tools" });
      const titles = page.locator("main .card h3");
      const links = page.locator("main a.card");
      const last = await links.last().elementHandle();
      const all = page.locator("#categories button").first();
      for (const section of liveSections()) {
        await page.locator("#categories button").filter({ hasText: SECTION_LABELS[section] }).click();
        const entries = TOOLS.filter(t => t.section === section);
        await expect(titles).toHaveText(entries.map(t => t.title));
        const query = entries[0].keywords[0].toLowerCase();
        await input.fill(query);
        await expect(titles).toHaveText(entries.filter(t =>
          [t.title, t.short, t.description, ...t.keywords].join(" ").toLowerCase().includes(query)
        ).map(t => t.title));
        await input.clear();
      }
      await all.click();
      await input.pressSequentially("merge pdf");
      await expect(titles).toHaveText(["Merge PDF"]);
      for (let i = 0; i < 9; i++) await input.press("Backspace");
      await expect(titles).toHaveText(TOOLS.map(t => t.title));
      await input.fill("no-match-5b");
      await expect(titles).toHaveCount(0);
      await page.getByRole("button", { name: "Clear search & filters" }).click();
      await expect(links).toHaveCount(552);
      await expect(page.locator("main .card[aria-disabled=true]")).toHaveCount(0);
      expect(await links.last().evaluate((node, original) => node === original, last)).toBe(true);
      await links.nth((await links.count()) - 2).focus();
      await page.keyboard.press("Tab");
      await expect(links.last()).toBeFocused();
      await expect(links.last()).toBeInViewport();
      expect(await links.last().evaluate(el => el.matches(":focus-visible"))).toBe(true);
      const href = await links.last().getAttribute("href");
      await page.keyboard.press("Enter");
      // Client-side navigation commits can exceed the default 5s window in
      // Firefox/WebKit under full-suite load (traces show the correct
      // destination renders), so allow a wider bounded window.
      await expect(page).toHaveURL(new URL(href!, page.url()).href, { timeout: 30_000 });
      await page.goBack();
      await expect(links.last()).toBeInViewport({ timeout: 20_000 });
      await page.goForward();
      await expect(page).toHaveURL(new URL(href!, page.url()).href, { timeout: 30_000 });
      expect(errors).toEqual([]);
    });

    test("restored links consume a staged PDF after filtering", async ({ page }) => {
      await page.goto("/tools/merge-pdf");
      await page.locator("input[data-upload-ready=true]").setInputFiles("qa/fixtures/merge-a.pdf");
      await expect(page.getByText("merge-a.pdf", { exact: true })).toBeVisible();
      if (width < 768) {
        await page.getByRole("button", { name: "Open menu" }).click();
        await page.locator("#mobile-menu").getByText("All Tools").click();
      } else {
        await page.getByRole("navigation", { name: "Main" }).getByText("All Tools").click();
      }
      await page.getByRole("button", { name: "Open merge-a.pdf in a tool" }).click();
      const input = page.getByRole("textbox", { name: "Search tools" });
      await input.fill("no-match-5b");
      await input.fill("merge pdf");
      await page.locator("main a.card").click();
      await expect(page.getByText("merge-a.pdf", { exact: true })).toBeVisible();
      await expect.poll(() => page.evaluate(() => sessionStorage.getItem("pdfnova-pending-file"))).toBeNull();
    });
  });
}
