import { expect } from "@playwright/test";
import { test, fill, btn, copy, download, evidence } from "./phase6b5";
const cases = [
  ["http-status-explorer", "zzzz", "No status codes", "404", "Not Found", "429", "Too Many Requests"],
  ["mime-type-explorer", "zzzz", "No matches", ".json", "application/json", ".png", "image/png"],
  ["env-file-validator", "KEY=a\nKEY=b", "duplicate", "ALPHA=ProbeLocal", "ALPHA", "BETA=test", "BETA"],
  [
    "robots-txt-validator",
    "Disallow: /x",
    "agent",
    "User-agent: *\nDisallow: /alpha",
    "/alpha",
    "User-agent: *\nAllow: /beta",
    "/beta",
  ],
  ["css-specificity-calculator", "", "", "#nav .menu > a:hover", "(1, 2, 1)", ".card", "(0, 1, 0)"],
  ["subnet-calculator", "bad", "valid IPv4", "192.0.2.33/24", "192.0.2.0", "198.51.100.7/30", "198.51.100.4"],
];
for (const [slug, bad, msg, a, x, b, y] of cases)
  test(slug + " live recovery", async ({ open }) => {
    const r = await open(slug);
    await fill(r, [bad]);
    if (msg) await expect(r).toContainText(new RegExp(msg, "i"));
    for (const [value, result] of [
      [a, x],
      [a, x],
      [b, y],
    ]) {
      await fill(r, [value]);
      await expect(r).toContainText(result);
      if (slug === "env-file-validator") await expect(r.locator("ul")).not.toContainText("ProbeLocal");
      await evidence({ value, result, actual: (await r.innerText()).slice(0, 500) });
    }
    await expect(r).not.toContainText(x);
    await fill(r, [""]);
    if (slug === "http-status-explorer") {
      await fill(r, ["", "3xx Redirection"]);
      await expect(r).toContainText("301");
    } else await expect(r).not.toContainText(y);
  });
for (const slug of ["csp-builder", "unix-permission-calculator"])
  test(slug + " toggle recovery", async ({ open, page }) => {
    const r = await open(slug),
      policy = slug === "csp-builder";
    for (const on of [true, false, true, false]) {
      let expected = "";
      if (policy) {
        await r.getByLabel("upgrade-insecure-requests", { exact: true }).setChecked(on);
        expected = await r.locator("pre").innerText();
        expect(expected.includes("upgrade-insecure-requests")).toBe(on);
      } else {
        await fill(r, [on ? "7" : "6"]);
        expected = on ? "744 (rwxr--r--)" : "644 (rw-r--r--)";
        await expect(r).toContainText(expected.slice(5, -1));
      }
      await copy(page, btn(r, policy ? "Copy policy" : "Copy permissions"), expected);
      await evidence({ on, expected });
    }
  });
for (const slug of ["url-parser-builder", "http-header-parser"])
  test(slug + " parse and export", async ({ open, page }) => {
    const r = await open(slug),
      url = slug === "url-parser-builder",
      run = btn(r, url ? "Parse URL" : "Parse headers");
    if (!url) await fill(r, ["X: 1\n".repeat(2001)]);
    await run.click();
    await expect(r.getByRole("alert")).toContainText(/\S/);
    for (const n of ["alpha", "alpha", "beta"]) {
      const input = url
        ? "https://example.org/" + n + "?x=1&x=2"
        : "HTTP/1.1 200 OK\nX-Local: " + n + "\nX-Local: two";
      const changed = (await r.locator("input,textarea").first().inputValue()) !== input;
      await fill(r, [input]);
      if (url && changed) await expect(r.locator("dl")).toHaveCount(0);
      await run.click();
      if (url) await btn(r, "Rebuild URL").click();
      const actual = await download(page, r.getByTestId("result-download"));
      if (url) {
        expect(actual).toBe(input);
        await copy(page, btn(r, "Copy output"), actual);
      } else {
        expect(JSON.parse(actual)).toBeTruthy();
        expect(actual).toContain(n);
        expect(actual).toContain("two");
      }
      await evidence({ input, actual });
    }
    await btn(r, "Reset").click();
    await expect(r.getByTestId("result-download")).toHaveCount(0);
  });
test("json-formatter large nested minify and navigation", async ({ page, open }) => {
  const r = await open("json-formatter"),
    data = Array.from({ length: 300 }, (_, i) => ({ i, v: [true, null, "é😀"] }));
  await fill(r, [JSON.stringify(data, null, 2), "Minify"]);
  await btn(r, "Minify").click();
  expect(await download(page, r.getByTestId("result-download"))).toBe(JSON.stringify(data));
  await page.waitForLoadState("networkidle");
  await open("mime-type-explorer");
  await page.waitForLoadState("networkidle");
  await page.goBack();
  await expect(r).toBeVisible();
  await page.waitForLoadState("networkidle");
  await page.goForward();
  await expect(page.locator('[data-tool-root="mime-type-explorer"]')).toBeVisible();
});
