import { test, btn, copy, evidence } from "./phase6b5";
import { expect, type Locator } from "@playwright/test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createHash } from "node:crypto";
import JSZip from "jszip";
import jsQR from "jsqr";
import qrcode from "qrcode";

const sample = (name: string) => join(process.cwd(), "qa/samples", name);
const png = (bytes: Buffer) => require("pngjs").PNG.sync.read(bytes);
function decode(bytes: Buffer) {
  const { data, width, height } = png(bytes);
  return jsQR(new Uint8ClampedArray(data), width, height)?.data;
}

function ui(root: Locator) {
  const page = root.page();
  const field = (name: string) => root.getByLabel(name, { exact: true });
  const output = field("Output");
  const click = (name: string) => btn(root, name).click();
  const upload = (...names: string[]) =>
    root.locator('input[type="file"]').setInputFiles(names.map(sample));
  const copied = (name: string, expected: string) =>
    copy(page, btn(root, name), expected);
  async function file(name: string) {
    const target =
      name === "barcode-code128.svg"
        ? root.getByRole("link", { name: "Download SVG" })
        : root
            .getByText(name, { exact: true })
            .locator("../..")
            .getByTestId("result-download");
    const [download] = await Promise.all([
      page.waitForEvent("download"),
      target.click(),
    ]);
    expect(download.suggestedFilename()).toBe(name);
    return readFileSync(await download.path());
  }
  async function css(...rules: string[]) {
    for (const rule of rules) await expect(output).toContainText(rule);
    const actual = await output.textContent();
    await copied("Copy output", actual!);
    await evidence({ css: actual });
  }
  const error = (message: RegExp) =>
    expect(root.getByRole("alert").filter({ hasText: message }).first()).toContainText(message);
  return { field, output, click, upload, copied, file, css, error };
}

function contrast(a: string, b: string) {
  function luminance(hex: string) {
    return [0.2126, 0.7152, 0.0722].reduce((sum, weight, i) => {
      const v = parseInt(hex.slice(1 + i * 2, 3 + i * 2), 16) / 255;
      return (
        sum + weight * (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
      );
    }, 0);
  }
  const x = luminance(a),
    y = luminance(b);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

test("utility: password-generator creates strong password with requested length", async ({
  open,
}) => {
  const root = await open("password-generator");
  const { field, click, copied } = ui(root);
  await field("Password length").fill("7");
  expect(
    await field("Password length").evaluate(
      (e) => (e as HTMLInputElement).validity.rangeUnderflow,
    ),
  ).toBe(true);
  await field("Password length").fill("20");
  await field("Number of passwords").fill("2");
  await click("Generate passwords");
  for (const i of [1, 2]) {
    const password = await field("Password " + i).innerText();
    expect(password).toHaveLength(20);
    for (const pattern of [/[A-Z]/, /[a-z]/, /\d/, /[^A-Za-z0-9]/])
      expect(password).toMatch(pattern);
    if (i === 1) await copied("Copy password 1", password);
  }
  await click("Reset");
  await expect(field("Password 1")).toHaveCount(0);
  await evidence({ lengths: [20, 20], classes: 4, reset: true });
});

test("utility: qr-code-generator produces downloadable PNG/SVG", async ({
  open,
}) => {
  const root = await open("qr-code-generator");
  const { field, click, file, error } = ui(root);
  await click("Generate QR code");
  await error(/Enter text/);
  await field("Text or URL").fill("Hello ToolQube");
  await click("Generate QR code");
  const payload = decode(await file("qr-code.png"));
  expect(payload).toBe("Hello ToolQube");
  expect((await file("qr-code.svg")).toString()).toMatch(/<svg[\s\S]*<path/);
  await evidence({ payload, formats: ["PNG", "SVG"] });
});

test("utility: password-strength-checker analyzes password entropy", async ({
  open,
}) => {
  const root = await open("password-strength-checker");
  const { field } = ui(root);
  const input = field(
    "Password (analyzed locally, never stored or sent anywhere)",
  );
  await input.fill("Tr0ub4dor&3");
  const bits = root.getByText(/^Estimated entropy:/);
  await expect(bits).toHaveText("Estimated entropy: 70 bits");
  await input.fill("123456");
  await expect(bits).toHaveText("Estimated entropy: 0 bits");
  await input.fill("");
  await expect(bits).toHaveCount(0);
  await evidence({ estimatedBits: [70, 0] });
});

test("utility: random-number-generator produces random integers in range", async ({
  open,
}) => {
  const root = await open("random-number-generator");
  const { field, click, copied, error } = ui(root);
  await field("Minimum").fill("-2");
  await field("Maximum").fill("2");
  await root.getByLabel(/^Count/).fill("5");
  await field("Unique values only").check();
  await click("Generate");
  const values = root
    .getByText(/^5 numbers generated/)
    .locator("..")
    .locator("span");
  await expect(values).toHaveCount(5);
  const numbers = (await values.allInnerTexts()).map(Number);
  expect([...numbers].sort((a, b) => a - b)).toEqual([-2, -1, 0, 1, 2]);
  await copied("Copy list", numbers.join("\n"));
  await field("Maximum").fill("1");
  await click("Generate");
  await error(/Unique values require a range of at least 5/);
  await evidence({ numbers });
});

test("utility: barcode-generator produces downloadable PNG/SVG barcode", async ({
  open,
}) => {
  const root = await open("barcode-generator");
  const { field, click, file, error } = ui(root);
  await field("Content").fill("123456789012");
  await click("Generate barcode");
  const svg = (await file("barcode-code128.svg")).toString();
  expect(svg).toMatch(/<svg[\s\S]*<rect[\s\S]*123456789012/);
  const { width, height, data } = png(await file("barcode-code128.png"));
  const bars = Array.from({ length: width }, (_, i) =>
    data[(20 * width + i) * 4] < 128 ? "1" : "0",
  ).join("");
  expect(bars.match(/1+/g)).toHaveLength(28); // Start, six digit pairs, check, stop
  await root
    .getByRole("combobox", { name: "Format", exact: true })
    .selectOption("EAN13");
  await field("Content").fill("12");
  await click("Generate barcode");
  await error(/EAN.*digits/);
  await evidence({ width, height, blackBars: 28, content: "123456789012" });
});

test("utility: stopwatch-countdown-timer initializes and displays time", async ({
  open,
}) => {
  const root = await open("stopwatch-countdown-timer");
  const { field, click } = ui(root);
  const timer = root.getByRole("timer");
  await click("Start");
  await expect(timer).toHaveText(/^00:0[1-9]:\d\d$/);
  await click("Lap");
  await click("Pause");
  await expect(root.getByRole("listitem")).toContainText("Lap 1");
  await click("Reset");
  await expect(timer).toHaveText("00:00:00");
  await click("Countdown");
  await field("Countdown duration (seconds)").fill("10");
  await click("Start");
  await expect(timer).toHaveText(/^9\.[0-8]$/);
  await click("Pause");
  const paused = await timer.innerText();
  await click("Reset");
  await expect(timer).toHaveText("10.0");
  await field("Countdown duration (seconds)").fill("1");
  await click("Start");
  await expect(timer).toHaveText("0.0");
  await expect(btn(root, "Start")).toBeEnabled();
  await evidence({ paused, resetSeconds: 10, expired: true });
});

test("utility: qr-code-reader decodes QR code from uploaded image", async ({
  open,
}) => {
  const root = await open("qr-code-reader");
  const { upload, copied } = ui(root);
  const payload = decode(readFileSync(sample("qr-code.png")));
  expect(payload).toBe("Hello ToolQube");
  await upload("qr-code.png");
  await expect(root.getByText("Hello ToolQube", { exact: true })).toBeVisible();
  await copied("Copy decoded text", payload!);
  await evidence({ payload });
});

test("utility: qr-code-reader rejects non-QR image, recovers, replaces without stale results, decodes different payload", async ({
  open,
}) => {
  const root = await open("qr-code-reader");
  const { upload, copied, error } = ui(root);
  // Non-QR image rejected with a clear error.
  await root.locator('input[type="file"]').setInputFiles([{ name: "noise.png", mimeType: "image/png", buffer: readFileSync(join(process.cwd(), "qa/image-samples/noise.png")) }]);
  await error(/No QR code/);
  // Recovery: valid QR image decodes with exact payload.
  await upload("qr-code.png");
  await expect(root.getByText("Hello ToolQube", { exact: true })).toBeVisible({ timeout: 20000 });
  await copied("Copy decoded text", "Hello ToolQube");
  // Replacement with a different valid payload → no stale decoded result.
  const differentPayload = "Different Payload 998877";
  const qrDataUrl = await qrcode.toDataURL(differentPayload, { width: 200 });
  const qrBuffer = Buffer.from(qrDataUrl.split(",")[1], "base64");
  await root.locator('input[type="file"]').setInputFiles([{ name: "different.png", mimeType: "image/png", buffer: qrBuffer }]);
  await expect(root.getByText(differentPayload, { exact: true })).toBeVisible({ timeout: 20000 });
  await expect(root.getByText("Hello ToolQube", { exact: true })).toHaveCount(0);
  await copied("Copy decoded text", differentPayload);
  await evidence({ firstPayload: "Hello ToolQube", secondPayload: differentPayload });
});

test("utility: random-name-picker picks a name from list", async ({ open }) => {
  const root = await open("random-name-picker");
  const { field, click, copied } = ui(root);
  await expect(btn(root, "Pick")).toBeDisabled();
  await field("Names (one per line or comma-separated)").fill(
    "Alice\nBob\nCharlie\nDiana",
  );
  await field("Pick count").fill("2");
  await click("Pick");
  const selected = root
    .getByText("Selected:", { exact: true })
    .locator("..")
    .locator("span")
    .filter({ hasText: /^(Alice|Bob|Charlie|Diana)$/ });
  await expect(selected).toHaveCount(2);
  const picks = await selected.allInnerTexts();
  expect(new Set(picks).size).toBe(2);
  await copied("Copy selected", picks.join("\n"));
  await click("Reset history");
  await expect(selected).toHaveCount(0);
  await evidence({ picks });
});

test("utility: random-team-generator creates balanced teams", async ({
  open,
}) => {
  const root = await open("random-team-generator");
  const { field, click } = ui(root);
  await expect(btn(root, "Generate teams")).toBeDisabled();
  const names = ["Alice", "Bob", "Charlie", "Diana", "Eve", "Frank"];
  await field("Participants (one per line or comma-separated)").fill(
    names.join("\n"),
  );
  await field("Number of teams").fill("2");
  await click("Generate teams");
  for (const action of ["Generate teams", "Shuffle again"]) {
    if (action === "Shuffle again") await click(action);
    const teams = [];
    for (const i of [1, 2]) {
      const team = root
        .getByText("Team " + i + " (3)", { exact: true })
        .locator("..")
        .getByRole("listitem");
      await expect(team).toHaveCount(3);
      teams.push(await team.allInnerTexts());
    }
    expect(teams.flat().sort()).toEqual(names);
    await evidence({ teams });
  }
});

test("utility: decision-wheel spins and selects an option", async ({
  open,
}) => {
  const root = await open("decision-wheel");
  const { field, click } = ui(root);
  await expect(btn(root, "Spin")).toBeDisabled();
  await field("Options (one per line or comma-separated)").fill(
    "Option A\nOption B\nOption C",
  );
  await click("Load options");
  await field("Remove selected entries").check();
  await click("Spin");
  const result = root.getByRole("status");
  await expect(result).toHaveText(/^Result: Option [ABC]$/);
  const winner = (await result.innerText()).slice(8);
  await expect(root.getByRole("listitem")).toHaveCount(2);
  await expect(
    root.getByRole("listitem").filter({ hasText: winner }),
  ).toHaveCount(0);
  await evidence({ winner });
});

test("utility: wifi-qr-code-generator produces QR code for Wi-Fi credentials", async ({
  open,
}) => {
  const root = await open("wifi-qr-code-generator");
  const { field, click, file, error } = ui(root);
  await click("Generate QR");
  await error(/Network name \(SSID\) is required/);
  await field("Network name (SSID)").fill("Test;Network");
  await field("Password").fill("testpass123");
  await root
    .getByRole("combobox", { name: "Security", exact: true })
    .selectOption("WPA");
  await click("Generate QR");
  const payload = decode(await file("wifi-qr.png"));
  expect(payload).toBe("WIFI:T:WPA;S:Test\\;Network;P:testpass123;H:false;");
  expect((await file("wifi-qr.svg")).toString()).toMatch(/<svg[\s\S]*<path/);
  await evidence({ payload });
});

test("utility: vcard-generator produces .vcf file", async ({ open }) => {
  const root = await open("vcard-generator");
  const { field, output, click, copied, file } = ui(root);
  await field("First name").fill("John");
  await field("Last name").fill("Doe");
  await field("City").fill("Paris");
  await field("Email").fill("john@example.com");
  await click("Generate vCard");
  const vcf = (await file("contact.vcf")).toString();
  expect(vcf).toBe(
    "BEGIN:VCARD\r\nVERSION:4.0\r\nFN:John Doe\r\nN:Doe;John;;;\r\nEMAIL:john@example.com\r\nADR;TYPE=WORK:;;;Paris;;;\r\nEND:VCARD\r\n",
  );
  await expect(output).toHaveText(vcf);
  await copied("Copy vCard", vcf);
  await click("Clear");
  await expect(output).toHaveCount(0);
  await evidence({ vcf });
});

test("utility: file-checksum-verifier computes SHA checksum", async ({
  open,
}) => {
  const root = await open("file-checksum-verifier");
  const { field, click, upload, error } = ui(root);
  await upload("checksum-test.txt");
  const hash = createHash("sha256")
    .update(readFileSync(sample("checksum-test.txt")))
    .digest("hex");
  for (const digest of ["0".repeat(64), hash]) {
    await field("Expected checksum").fill(digest);
    await click("Verify checksum");
    await expect(
      root.getByText(
        digest === hash ? /^Match .*verified/ : /^Mismatch .*differs/,
      ),
    ).toBeVisible();
    await expect(
      root.getByText("Actual:", { exact: true }).locator("..").locator("dd"),
    ).toHaveText(hash);
  }
  await field("Expected checksum").fill("xyz");
  await click("Verify checksum");
  await error(/hex digest/);
  await evidence({ hash, mismatch: true });
});

test("utility: pomodoro-timer starts and displays countdown", async ({
  open,
}) => {
  const root = await open("pomodoro-timer");
  const { click } = ui(root);
  const timer = root.getByRole("timer");
  await expect(timer).toHaveText("25:00");
  await click("Start");
  await expect(timer).toHaveText("24:59");
  await click("Pause");
  await click("Reset");
  await expect(timer).toHaveText("25:00");
  await evidence({ countdown: ["25:00", "24:59", "25:00"] });
});

test("utility: world-clock-time-zone-planner displays time zones", async ({
  open,
}) => {
  const root = await open("world-clock-time-zone-planner");
  const { field, output, click, error } = ui(root);
  const date = field("Meeting date and time in source zone");
  await click("Compare meeting times");
  await error(/Enter a date and local time/);
  for (const [day, hour] of [
    ["2026-01-15", "05"],
    ["2026-07-15", "06"],
  ]) {
    await date.fill(day + "T10:00");
    await expect(date).toHaveValue(day + "T10:00");
    await click("Compare meeting times");
    await expect(output).toContainText(
      "America/New_York " + day + " " + hour + ":00:00",
    );
    await expect(output).toContainText(
      "UTC instant: " + day + "T10:00:00.000Z",
    );
    await evidence({ conversion: await output.textContent() });
  }
});

test("utility: business-days-calculator counts business days", async ({
  open,
}) => {
  const root = await open("business-days-calculator");
  const { field, output, click, error } = ui(root);
  await field("Start date").fill("2026-01-01");
  const end = field("End date (count mode)");
  await end.fill("2025-12-31");
  await click("Calculate business days");
  await error(/end date on or after/);
  await end.fill("2026-01-31");
  for (const holidays of ["", "2026-01-01"]) {
    await field("Holiday dates (YYYY-MM-DD)").fill(holidays);
    await click("Calculate business days");
    const days = Array.from(
      { length: 31 },
      (_, i) => new Date(Date.UTC(2026, 0, i + 1)),
    );
    const count = days.filter(
      (d) =>
        ![0, 6].includes(d.getUTCDay()) &&
        d.toISOString().slice(0, 10) !== holidays,
    ).length;
    await expect(output).toHaveText(
      "Business days: " +
        count +
        "\nNon-business days: " +
        (31 - count) +
        "\nResult date: 2026-01-31",
    );
    await evidence({ holidays, result: await output.textContent() });
  }
});

test("utility: calendar-event-file-generator produces .ics file", async ({
  open,
}) => {
  const root = await open("calendar-event-file-generator");
  const { field, output, click, file, error } = ui(root);
  await field("Event title").fill("Meeting");
  await field("Local start").fill("2026-12-01T10:00");
  await field("Local end").fill("2026-12-01T09:00");
  await click("Generate calendar file");
  await error(/end must be after/);
  await field("Local end").fill("2026-12-01T11:00");
  await click("Generate calendar file");
  const ics = (await file("calendar-event.ics")).toString();
  expect(ics).toMatch(
    /^BEGIN:VCALENDAR\r\n[\s\S]*BEGIN:VEVENT\r\n[\s\S]*END:VEVENT\r\nEND:VCALENDAR\s*$/,
  );
  expect(ics.split("\r\n")).toEqual(
    expect.arrayContaining([
      "VERSION:2.0",
      "DTSTART:20261201T100000Z",
      "DTEND:20261201T110000Z",
      "SUMMARY:Meeting",
    ]),
  );
  await expect(output).toHaveText(ics);
  await evidence({ ics });
});

test("utility: secure-passphrase-generator produces memorable passphrase", async ({
  open,
}) => {
  const root = await open("secure-passphrase-generator");
  const { field, output, click, copied } = ui(root);
  await field("Number of words").fill("3");
  expect(
    await field("Number of words").evaluate(
      (e) => (e as HTMLInputElement).validity.rangeUnderflow,
    ),
  ).toBe(true);
  await field("Number of words").fill("4");
  await click("Generate passphrase");
  await expect(output).toHaveText(
    /^[a-z]+(-[a-z]+){3}\s+Estimated entropy: 44\.0 bits$/,
  );
  await copied("Copy output", (await output.innerText()).split("\n")[0]);
  await root
    .getByRole("combobox", { name: "Separator", exact: true })
    .selectOption("Underscore");
  await field("Capitalize each word").check();
  await click("Generate passphrase");
  await expect(output).toHaveText(
    /^[A-Z][a-z]+(_[A-Z][a-z]+){3}\s+Estimated entropy: 44\.0 bits$/,
  );
  await evidence({ words: 4, bits: 44, separators: ["-", "_"] });
});

test("utility: file-signature-inspector inspects file magic bytes", async ({
  open,
}) => {
  const root = await open("file-signature-inspector");
  const { output, click, upload, error } = ui(root);
  await click("Inspect file signature");
  await error(/Choose a file/);
  for (const [name, detected] of [
    ["checksum-test.txt", "Unrecognized header"],
    ["qr-code.png", "PNG image"],
  ]) {
    await upload(name);
    await click("Inspect file signature");
    await expect(output).toContainText(detected);
    const result = JSON.parse((await output.textContent())!);
    const source = readFileSync(sample(name));
    expect(result).toMatchObject({
      filename: name,
      size: source.length,
      detected,
      header: source.subarray(0, 64).toString("hex").match(/../g)!.join(" "),
    });
    await evidence(result);
    await click("Reset");
  }
});

test("utility: bulk-file-renamer renames files with preview", async ({
  open,
}) => {
  const root = await open("bulk-file-renamer");
  const { field, click, upload, file, error } = ui(root);
  await click("Downloadable ZIP");
  await error(/Choose files first/);
  const inputs = ["bulk-rename-1.txt", "bulk-rename-2.txt"];
  await upload(...inputs);
  await field("Find literal text").fill("bulk-rename");
  await field("Replace with").fill("doc");
  const names = ["doc-1.txt", "doc-2.txt"];
  for (const name of names)
    await expect(root.getByRole("cell", { name, exact: true })).toBeVisible();
  await click("Downloadable ZIP");
  const zip = await JSZip.loadAsync(await file("renamed-files.zip"), {
    checkCRC32: true,
  });
  expect(Object.keys(zip.files).sort()).toEqual(names);
  for (const [i, name] of names.entries()) {
    const content = await zip.file(name)!.async("nodebuffer");
    expect(content.equals(readFileSync(sample(inputs[i])))).toBe(true);
    await evidence({
      name,
      sha256: createHash("sha256").update(content).digest("hex"),
    });
  }
});

test("color: color-code-converter converts between formats", async ({
  open,
}) => {
  const root = await open("color-code-converter");
  const { field, copied, error } = ui(root);
  const input = field("Color (HEX, rgb(), hsl() or hsv())");
  await input.fill("not-a-color");
  await error(/Unrecognized color/);
  for (const value of ["#FF0000", "rgb(255, 0, 0)", "hsl(0, 100%, 50%)"]) {
    await input.fill(value);
    await copied("Copy hex", "#ff0000");
    await copied("Copy rgb", "rgb(255, 0, 0)");
    await copied("Copy hsl", "hsl(0, 100.0%, 50.0%)");
  }
  await input.fill("#0000ff80");
  await copied("Copy rgba", "rgba(0, 0, 255, 0.502)");
  await evidence({
    red: ["#ff0000", "rgb(255, 0, 0)", "hsl(0, 100.0%, 50.0%)"],
    blueAlpha: 0.502,
  });
});

test("color: color-contrast-checker calculates WCAG contrast", async ({
  open,
}) => {
  const root = await open("color-contrast-checker");
  const { field, error } = ui(root);
  await field("Background color").fill("#ffffff");
  const fg = field("Foreground color");
  await fg.fill("oops");
  await error(/Unrecognized color/);
  for (const value of ["#000000", "#767676", "#777777", "#ffffff"]) {
    await fg.fill(value);
    const ratio = contrast(value, "#ffffff");
    await expect(
      root.getByText(Number(ratio.toFixed(2)) + ":1", { exact: true }),
    ).toBeVisible();
    const ratings = [4.5, 3, 7, 4.5].map((min) =>
      ratio >= min ? "Pass" : "Fail",
    );
    await expect(root.locator("dl dd")).toHaveText(ratings);
    await evidence({ value, ratio, ratings });
  }
});

test("color: color-palette-generator generates harmonies", async ({ open }) => {
  const root = await open("color-palette-generator");
  const { field, click, copied, file } = ui(root);
  await field("Base color").fill("#ff0000");
  await click("Generate palette");
  const palette = JSON.parse((await file("palette.json")).toString());
  expect(palette).toEqual([
    { hex: "#FF0000", rgb: [255, 0, 0], hsl: [0, 100, 50] },
    { hex: "#00FFFF", rgb: [0, 255, 255], hsl: [180, 100, 50] },
  ]);
  const sheet = (await file("palette.css")).toString();
  expect(sheet).toBe(
    ":root {\n  --palette-1: #FF0000;\n  --palette-2: #00FFFF;\n}\n",
  );
  await copied("Copy palette as CSS", sheet);
  const image = png(await file("palette.png"));
  expect([image.width, image.height]).toEqual([400, 240]);
  for (const [i, entry] of palette.entries())
    expect([...image.data.subarray(i * 800, i * 800 + 3)]).toEqual(entry.rgb);
  await click("Reset");
  await expect(field("Base color")).toHaveValue("#bc5636");
  await evidence({ palette, sheet });
});

test("color: css-gradient-generator produces CSS gradient", async ({
  open,
}) => {
  const root = await open("css-gradient-generator");
  const { field, css, error } = ui(root);
  await field("Stop 1 color value").fill("#ff0000");
  await field("Stop 2 color value").fill("#0000ff");
  await field("Stop 1 position").fill("-1");
  await error(/Stop 1 position must be between 0 and 100/);
  await field("Stop 1 position").fill("0");
  await css("background: linear-gradient(90deg, #ff0000 0%, #0000ff 100%);");
  await root
    .getByRole("combobox", { name: "Type", exact: true })
    .selectOption("radial");
  await css("background: radial-gradient(circle, #ff0000 0%, #0000ff 100%);");
});

test("color: css-box-shadow-generator produces CSS box-shadow", async ({
  open,
}) => {
  const root = await open("css-box-shadow-generator");
  const { field, css, error } = ui(root);
  await field("Color").fill("#00000033");
  await field("Blur (px)").fill("-1");
  await error(/out of range/);
  await field("Blur (px)").fill("10");
  await css("box-shadow: 0px 4px 10px 0px #00000033;");
  await field("Inset").check();
  await css("box-shadow: inset 0px 4px 10px 0px #00000033;");
});

test("color: css-border-radius-generator produces CSS border-radius", async ({
  open,
}) => {
  const root = await open("css-border-radius-generator");
  const { css } = ui(root);
  const corner = root.getByRole("group", { name: "Top left" });
  await corner.getByLabel("Horizontal (px)").fill("200");
  await corner.getByLabel("Vertical (px)").fill("0");
  await css("border-radius: 200px / 0px;");
  await corner.getByLabel("Horizontal (px)").fill("0");
  await css("border-radius: 0px;");
});

test("color: css-glassmorphism-generator produces glassmorphism CSS", async ({
  open,
}) => {
  const root = await open("css-glassmorphism-generator");
  const { field, output, css } = ui(root);
  await field("Backdrop blur (px)").fill("8");
  await field("Border width (px)").fill("2");
  await css(
    "background: rgba(255, 255, 255, 0.12);",
    "backdrop-filter: blur(8px) saturate(180%);",
    "border: 2px solid rgba(255, 255, 255, 0.35);",
    "box-shadow: 0 8px 32px",
  );
  await field("No shadow").check();
  await expect(output).not.toContainText("0 8px 32px");
});

test("color: css-text-shadow-generator produces CSS text-shadow", async ({
  open,
}) => {
  const root = await open("css-text-shadow-generator");
  const { field, output, click, css } = ui(root);
  await field("Text color").fill("#112233");
  await field("Font size (px)").fill("60");
  await field("Layer 1 blur").fill("5");
  await field("Opacity (all layers)").fill("0.25");
  await css("text-shadow: 2px 2px 5px rgba(0, 0, 0, 0.25);");
  await click("Reset");
  await expect(field("Text color")).toHaveValue("#bc5636");
  await expect(field("Font size (px)")).toHaveValue("48");
  await expect(output).toHaveText(
    "text-shadow: 2px 2px 4px rgba(0, 0, 0, 0.5);",
  );
});

test("color: css-transform-generator produces CSS transform", async ({
  open,
}) => {
  const root = await open("css-transform-generator");
  const { field, output, click, css } = ui(root);
  await field("Rotate (deg)").fill("45");
  await field("Scale X").fill("1.5");
  await css(
    "transform: translate(0px, 0px) rotate(45deg) scale(1.5, 1) skew(0deg, 0deg); transform-origin: 50% 50%;",
  );
  await click("Reset");
  await expect(output).toContainText("rotate(0deg) scale(1, 1)");
});

test("color: css-animation-generator produces CSS keyframes", async ({
  open,
}) => {
  const root = await open("css-animation-generator");
  const { field, output, click, css, error } = ui(root);
  await field("Animation name").fill("1bad");
  await error(/Name must start/);
  await field("Animation name").fill("appear");
  await field("Duration (s)").fill("2");
  await field("Iterations").fill("1");
  await css(
    "@keyframes appear { from { opacity: 0; } to { opacity: 1; } }",
    "animation: appear 2s 0s ease 1 normal both;",
  );
  await click("Reset");
  await expect(output).toContainText("animation: fade-in 1s");
});

test("color: css-flexbox-generator produces CSS flexbox", async ({ open }) => {
  const root = await open("css-flexbox-generator");
  const { field, output, click, css } = ui(root);
  await root
    .getByRole("combobox", { name: "Direction", exact: true })
    .selectOption("column");
  await field("Gap (px)").fill("0");
  await css(
    "display: flex;",
    "flex-direction: column;",
    "gap: 0px;",
    "flex-wrap: wrap;",
  );
  await click("Reset");
  await expect(output).toContainText("flex-direction: row;");
});

test("color: css-grid-generator produces CSS grid", async ({ open }) => {
  const root = await open("css-grid-generator");
  const { field, output, click, css, error } = ui(root);
  await root
    .getByRole("textbox", { name: "Column tracks", exact: true })
    .fill("bad");
  await error(/dimension|track/);
  await root
    .getByRole("textbox", { name: "Column tracks", exact: true })
    .fill("1fr 2fr");
  await field("Row gap (px)").fill("20");
  await css(
    "display: grid;",
    "grid-template-columns: 1fr 2fr;",
    "grid-column: span 2;",
    "row-gap: 20px;",
  );
  await click("Reset");
  await expect(output).toContainText("grid-template-columns: 1fr 1fr 1fr;");
});

test("color: css-filter-generator produces CSS filter", async ({ open }) => {
  const root = await open("css-filter-generator");
  const { field, output, click, css } = ui(root);
  await field("Blur (px)").fill("5");
  await field("Brightness (%)").fill("120");
  await css(
    "filter: brightness(120%) contrast(100%) saturate(100%) grayscale(0%) sepia(0%) hue-rotate(0deg) blur(5px);",
  );
  await click("Reset");
  await expect(output).toContainText("brightness(100%)");
  await expect(output).toContainText("blur(0px)");
});

test("color: accessible-color-pair-generator finds accessible pairs", async ({
  open,
}) => {
  const root = await open("accessible-color-pair-generator");
  const { output, css, error } = ui(root);
  const select = root.getByRole("combobox", {
    name: "Minimum contrast",
    exact: true,
  });
  await select.selectOption({ label: "7:1 (AAA text)" });
  await error(/fixed base cannot meet/);
  await select.selectOption({ label: "4.5:1 (AA text)" });
  await css(".color-pair-1 {", "background-color: #bc5636;");
  const pairs = [
    ...(await output.innerText()).matchAll(
      /\.color-pair-\d+\s*\{\s*color: (#[\da-f]{6});\s*background-color: (#[\da-f]{6});\s*\}/gi,
    ),
  ];
  expect(pairs).toHaveLength(2);
  for (const [, fg, bg] of pairs) {
    expect(bg).toBe("#bc5636");
    const ratio = contrast(fg, bg);
    expect(ratio).toBeGreaterThanOrEqual(4.5);
    await expect(
      root.getByText(ratio.toFixed(3) + ":1", { exact: true }),
    ).toBeVisible();
    await evidence({ fg, bg, ratio });
  }
});
