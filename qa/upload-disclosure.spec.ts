import { expect, test } from "@playwright/test";

for (const slug of ["merge-pdf", "pdf-compare", "image-comparator"]) {
  test(`${slug} keeps the storage notice below each upload control`, async ({ page }) => {
    await page.goto(`/tools/${slug}`);
    const zones = page.locator('.dropzone[data-upload-ready="true"]');
    await expect(zones).toHaveCount(slug === "merge-pdf" ? 1 : 2);
    await page.evaluate(() => document.fonts.ready);
    for (const width of [320, 390, 768, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      for (const zone of await zones.all()) {
        const notice = zone.locator(":scope > p:last-child");
        await expect(notice).toContainText("Eligible PDFs are automatically saved");
        await expect(notice).toContainText("Manage or delete them in Saved Files.");
        const layout = await zone.evaluate((root) => {
          const bounds = root.getBoundingClientRect();
          const children = Array.from(root.children).filter(el => el.tagName !== "INPUT");
          const boxes = children.map(el => el.getBoundingClientRect());
          const last = boxes[boxes.length - 1];
          return {
            contained: children.every((el, i) => el.scrollWidth <= el.clientWidth + 1 &&
              boxes[i].left >= bounds.left && boxes[i].right <= bounds.right &&
              boxes[i].top >= bounds.top && boxes[i].bottom <= bounds.bottom),
            separated: boxes.every((box, i) => !i || box.top > boxes[i - 1].bottom),
            fullWidth: last.width >= boxes[1].width && last.width > 120,
            centered: Math.abs(last.left + last.right - bounds.left - bounds.right) < 2,
          };
        });
        expect(layout, `${width}px`).toEqual({
          contained: true, separated: true, fullWidth: true, centered: true,
        });
      }
    }
  });
}

test("password tools omit the auto-save notice and keep keyboard selection", async ({ page }) => {
  for (const slug of ["protect-pdf", "unlock-pdf"]) {
    await page.goto(`/tools/${slug}`);
    const zone = page.locator('.dropzone[data-upload-ready="true"]');
    await expect(zone).toBeVisible();
    await expect(zone).not.toContainText("Eligible PDFs");
    const chooser = page.waitForEvent("filechooser");
    await zone.press(slug === "protect-pdf" ? "Enter" : "Space");
    expect((await chooser).isMultiple()).toBe(false);
  }
});

test("JPG to PDF keeps all margin choices on screen at 320px", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 900 });
  await page.goto("/tools/jpg-to-pdf");
  await expect(page.locator('.dropzone[data-upload-ready="true"]')).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  const large = page.getByRole("button", { name: "Large", exact: true });
  expect(await large.evaluate(el => el.getBoundingClientRect().right)).toBeLessThanOrEqual(320);
  await large.click();
  await expect(large).toHaveClass(/btn-primary/);
});
