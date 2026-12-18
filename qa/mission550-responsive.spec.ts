import { expect, test } from "@playwright/test";
import { gotoTool } from "./readiness";

const slugs = [
  "json-mock-data-generator", "openapi-specification-inspector", "dockerfile-inspector", "docker-compose-validator",
  "sql-create-table-generator", "sql-query-parameterizer", "jwt-generator", "jwt-signature-verifier",
  "user-agent-parser", "audio-noise-gate", "audio-dc-offset-remover", "audio-phase-inverter",
  "audio-stereo-balance-adjuster", "audio-stereo-width-adjuster", "audio-echo-generator", "audio-reverb-tool",
  "audio-frequency-spectrum-analyzer", "audio-bpm-estimator", "video-merger", "video-splitter",
  "video-fade-in-out", "video-channel-mixer", "video-color-temperature-adjuster", "video-sharpening-tool",
  "video-pixelation-tool", "video-timestamp-overlay", "video-luminance-analyzer", "video-safe-area-overlay-generator",
  "video-scene-change-detector", "mortgage-calculator", "loan-prepayment-calculator", "savings-goal-calculator",
  "break-even-calculator", "profit-margin-markup-calculator", "tip-bill-split-calculator", "ratio-proportion-calculator",
  "body-fat-estimator", "pace-calculator", "electricity-cost-calculator", "pomodoro-timer",
  "world-clock-time-zone-planner", "business-days-calculator", "calendar-event-file-generator", "secure-passphrase-generator",
  "file-signature-inspector", "bulk-file-renamer", "css-flexbox-generator", "css-grid-generator",
  "css-filter-generator", "accessible-color-pair-generator",
];
const widths = [360, 390, 430, 768, 1024, 1280, 1440, 1920];

test.describe.configure({ mode: "parallel" });
test.use({ reducedMotion: "reduce" });

for (const slug of slugs) {
  test(slug + " fits all target widths in light and dark mode", async ({ page }) => {
    await gotoTool(page, slug);
    const root = page.locator("[data-tool-root]");
    const control = root.locator('button:visible:not([disabled]), input:visible:not([disabled]), select:visible:not([disabled]), textarea:visible:not([disabled]), [tabindex="0"]:visible').first();
    await expect(control).toBeVisible();
    await control.focus();
    await expect(control).toBeFocused();
    await page.keyboard.press("Tab");
    const keyboard = await root.evaluate((element) => {
      const focus = document.activeElement;
      if (!focus || !element.contains(focus)) return false;
      const style = getComputedStyle(focus);
      return style.outlineStyle !== "none" || style.boxShadow !== "none" || focus.matches(":focus-visible");
    });
    expect(keyboard, slug + " keyboard focus").toBe(true);
    for (const theme of ["light", "dark"]) {
      await page.setViewportSize({ width: 1280, height: 900 });
      const dark = theme === "dark";
      if (await page.locator("html").evaluate((element) => element.classList.contains("dark")) !== dark) {
        await page.getByRole("button", { name: "Switch to " + theme + " mode" }).click();
      }
      await expect(page.locator("html")).toHaveClass(dark ? /\bdark\b/ : /\blight\b/);
      for (const width of widths) {
        await page.setViewportSize({ width, height: 900 });
        const bounds = await root.evaluate((element) => {
          const width = document.documentElement.clientWidth;
          const controls = Array.from(element.querySelectorAll("button, input, textarea, select"));
          const clipped = controls.filter((node) => {
            const box = node.getBoundingClientRect();
            return box.width > 2 && box.height > 2 && getComputedStyle(node).visibility !== "hidden" &&
              (box.left < -1 || box.right > width + 1);
          });
          return { overflow: document.documentElement.scrollWidth - width, clipped: clipped.map((item) => item.textContent || item.getAttribute("type")) };
        });
        expect(bounds, slug + " " + theme + " at " + width + "px").toEqual({ overflow: 0, clipped: [] });
      }
    }
  });
}

test("a generated CSS result dialog fits small and wide screens in both themes", async ({ page }) => {
  await gotoTool(page, "css-grid-generator");
  for (const theme of ["dark", "light"]) {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.getByRole("button", { name: "Switch to " + theme + " mode" }).click();
    await page.getByRole("button", { name: "Preview Result" }).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    await expect(page.getByRole("button", { name: "Close Preview", exact: true })).toBeFocused();
    for (const width of [360, 430, 1920]) {
      await page.setViewportSize({ width, height: 900 });
      const boundary = await dialog.boundingBox();
      expect(boundary?.x).toBeGreaterThanOrEqual(0);
      expect(boundary!.x + boundary!.width).toBeLessThanOrEqual(width);
    }
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
  }
});
