import { test, expect } from "@playwright/test";

test("theme switch, persistence across nav + reload", async ({ page }) => {
  const errs: string[] = [];
  page.on("pageerror", (e) => errs.push(e.message));
  page.on("console", (m) => { if (m.type() === "error") errs.push(m.text()); });

  const state = () => page.evaluate(() => ({
    dark: document.documentElement.classList.contains("dark"),
    bg: getComputedStyle(document.body).backgroundColor,
    stored: localStorage.getItem("theme"),
  }));

  // start light
  await page.goto("/");
  await page.evaluate(() => { document.documentElement.classList.remove("dark"); localStorage.setItem("theme", "light"); });
  await page.reload();
  await page.waitForTimeout(400);
  let s = await state();
  console.log("light:", JSON.stringify(s));
  expect(s.dark).toBe(false);
  expect(s.bg).toBe("rgb(245, 235, 221)"); // --bg light
  expect(s.stored).toBe("light");

  // toggle to dark via the actual button
  await page.getByRole("button", { name: /dark mode/i }).click();
  await page.waitForTimeout(400);
  s = await state();
  console.log("after toggle:", JSON.stringify(s));
  expect(s.dark).toBe(true);
  expect(s.bg).toBe("rgb(29, 27, 25)"); // --bg dark
  expect(s.stored).toBe("dark");

  // navigate to 3 tool pages — theme must persist
  for (const r of ["/tools/merge-pdf", "/tools/split-pdf", "/tools/image-to-pdf"]) {
    await page.goto(r);
    await page.waitForTimeout(300);
    s = await state();
    expect(s.dark, `${r} lost dark theme`).toBe(true);
  }
  console.log("dark persisted across 3 tool pages ✅");

  // reload — dark persists
  await page.reload();
  await page.waitForTimeout(400);
  s = await state();
  expect(s.dark).toBe(true);
  expect(s.stored).toBe("dark");
  console.log("dark persisted after reload ✅");

  // back to light
  await page.getByRole("button", { name: /light mode/i }).click();
  await page.waitForTimeout(400);
  s = await state();
  expect(s.dark).toBe(false);
  expect(s.stored).toBe("light");
  await page.reload();
  await page.waitForTimeout(400);
  s = await state();
  expect(s.dark).toBe(false);
  expect(s.bg).toBe("rgb(245, 235, 221)");
  console.log("light persisted after reload ✅");

  expect(errs).toEqual([]);
});
