import { expect } from "@playwright/test";
import { test, btn, fill, download, evidence } from "./phase6b5";

test("css-beautifier cancellation, worker timeout and download cleanup", async ({ page, open }) => {
  await page.addInitScript(() => {
    const Native = window.Worker,
      live = new Set<Worker>(),
      urls = new Set<string>();
    const audit = { hold: true, started: 0, created: 0, live, urls };
    Reflect.set(window, "auditWorkers", audit);
    window.Worker = class extends Native {
      constructor(url: URL | string, options?: WorkerOptions) {
        super(url, options);
        audit.started++;
        live.add(this);
      }
      postMessage(value: unknown) {
        if (!audit.hold) super.postMessage(value);
      }
      terminate() {
        live.delete(this);
        super.terminate();
      }
    };
    const make = URL.createObjectURL.bind(URL),
      release = URL.revokeObjectURL.bind(URL);
    URL.createObjectURL = (obj) => {
      const url = make(obj);
      urls.add(url);
      audit.created++;
      return url;
    };
    URL.revokeObjectURL = (url) => {
      urls.delete(url);
      release(url);
    };
  });
  const r = await open("css-beautifier"),
    out = r.locator("pre[aria-label=Output]");
  const counts = () =>
    page.evaluate(() => {
      const a = Reflect.get(window, "auditWorkers");
      return { started: a.started, active: a.live.size, created: a.created, urls: a.urls.size };
    });
  await fill(r, [".ProbeLocal{color:red}"]);
  await btn(r, "Format").click();
  await btn(r, "Cancel").click();
  expect((await counts()).active).toBe(0);
  await fill(r, [".ProbeLocal{color:red}"]);
  await btn(r, "Format").click();
  await expect(r.getByRole("alert")).toContainText("10-second limit", { timeout: 15000 });
  expect((await counts()).active).toBe(0);
  await page.evaluate(() => {
    Reflect.get(window, "auditWorkers").hold = false;
  });
  for (let i = 0; i < 3; i++) {
    await fill(r, [".ProbeLocal" + i + "{color:blue}"]);
    await btn(r, "Format").click();
    await expect(out).toContainText(".ProbeLocal" + i);
    expect(await download(page, r.getByTestId("result-download"))).toBe(await out.textContent());
    await btn(r, "Reset").click();
    await expect(out).toHaveCount(0);
  }
  await expect.poll(async () => (await counts()).urls, { timeout: 12000 }).toBe(0);
  const data = await counts();
  expect(data.started).toBeGreaterThanOrEqual(5);
  expect(data.active).toBe(0);
  expect(data.created).toBeGreaterThanOrEqual(3);
  await evidence(data);
});
test("emi-calculator rapid edits, amortization and stale results", async ({ open }) => {
  const r = await open("emi-calculator");
  await fill(r, ["1000", "0", "1"]);
  for (const amount of ["2000", "3000", "1200"]) await fill(r, [amount]);
  await btn(r, "Calculate EMI").click();
  await expect(r.locator("dd")).toHaveText(["100", "12 months", "0", "1,200", "0.0%"]);
  await expect(r.locator("tbody tr")).toHaveCount(12);
  await expect(r.locator("tbody tr").last().locator("td").last()).toHaveText("0");
  await fill(r, [null, ""]);
  await expect(r.locator("dl")).toHaveCount(0);
  await btn(r, "Calculate EMI").click();
  await expect(r.getByRole("alert")).toContainText(/rate/);
});
test("time-duration-calculator switching modes clears stale output", async ({ open }) => {
  const r = await open("time-duration-calculator");
  await btn(r, "Calculate").click();
  await expect(r.locator("dd")).toHaveText("8h 30m 00s");
  await fill(r, ["sum", "1::2"]);
  await expect(r.locator("dd")).toHaveCount(0);
  await btn(r, "Calculate").click();
  await expect(r.getByRole("alert")).toContainText("HH:MM:SS");
  await fill(r, [null, "01:30\n30"]);
  await btn(r, "Calculate").click();
  await expect(r.locator("dd")).toHaveText("0h 02m 00s");
});

test("json-formatter preserves exact literals at the nesting limit and recovers", async ({ open }) => {
  const r = await open("json-formatter"),
    out = r.locator("pre[aria-label=Output]");
  await expect(r.locator("textarea")).toHaveAttribute("maxlength", "32768");
  await fill(r, ["[".repeat(129) + "0" + "]".repeat(129)]);
  await btn(r, "Format").click();
  await expect(r.getByRole("alert")).toContainText("128");
  await fill(r, ["[".repeat(128) + "90071992547409939" + "]".repeat(128)]);
  await btn(r, "Format").click();
  await expect(out).toContainText("90071992547409939");
  await fill(r, ['  {"x":[],"y":{}}  ', "Validate"]);
  await btn(r, "Validate").click();
  await expect(out).toHaveText("Valid JSON");
});
test("javascript-beautifier stable multiline literals, comments and syntax recovery", async ({
  open,
  page,
}) => {
  const r = await open("javascript-beautifier"),
    out = r.locator("pre[aria-label=Output]");
  await fill(r, ["const = ;"]);
  await btn(r, "Format").click();
  await expect(r.getByRole("alert")).toContainText(/\S/);
  const source =
    "// keep\nif(true){globalThis.ProbeLocal=" +
    String.fromCharCode(96) +
    "line 1\nline 2" +
    String.fromCharCode(96) +
    ";}";
  await fill(r, [source, "4"]);
  await btn(r, "Format").click();
  await expect(out).toContainText("line 2");
  const expected = source
    .replace("if(true){", "if (true) {\n    ")
    .replace("Local=", "Local = ")
    .replace(";}", ";\n}\n");
  expect(await out.textContent()).toBe(expected);
  await fill(r, [expected]);
  await btn(r, "Format").click();
  await expect(out).toBeVisible();
  expect(await out.textContent()).toBe(expected);
  expect(await page.evaluate(() => Reflect.get(window, "ProbeLocal"))).toBeUndefined();
});
test("base64-encoder-decoder URL-safe alphabet and round trip", async ({ open }) => {
  const r = await open("base64-encoder-decoder"),
    out = r.locator("pre[aria-label=Output]");
  const value = "a?😀  \nमराठी",
    encoded = Buffer.from(value).toString("base64url");
  await fill(r, [value, "Encode", "URL-safe"]);
  await btn(r, "Encode").click();
  await expect(out).toHaveText(encoded);
  await fill(r, [encoded, "Decode"]);
  await btn(r, "Decode").click();
  await expect(out).toBeVisible();
  expect(await out.textContent()).toBe(value);
});
