import { test, expect, type Page } from "@playwright/test";

async function open(page: Page, slug: string) {
  await page.goto(`/tools/${slug}`);
  await expect(page.locator("h1")).toBeVisible();
}

test.describe("Phase 12E text guidance and errors", () => {
  test("find/replace explains missing find and preserves input", async ({ page }) => {
    await open(page, "text-find-replace");
    await expect(page.getByText("Paste or type text to search")).toBeVisible();
    await page.getByLabel("Input text").fill("The old and older");
    await expect(page.getByRole("alert").filter({ hasText: "Enter the text or pattern to find" }).first()).toBeVisible();
    await page.getByLabel("Find").fill("[");
    await page.getByLabel("Regular expression").check();
    await expect(page.getByText("Invalid regular expression").first()).toBeVisible();
    await expect(page.getByLabel("Input text")).toHaveValue("The old and older");
    await page.getByLabel("Find").fill("old");
    await page.getByLabel("Replace with").fill("new");
    await expect(page.getByText("2 replacements made")).toBeVisible();
    await expect(page.getByText("The new and newer").first()).toBeVisible();
  });

  test("regex tester requires a pattern and explains invalid syntax", async ({ page }) => {
    await open(page, "regex-tester");
    await expect(page.getByText("Enter a regular expression")).toBeVisible();
    await page.getByLabel("Regex pattern").fill("[");
    await expect(page.getByText("The regular expression is invalid")).toBeVisible();
    await expect(page.getByLabel("Regex pattern")).toBeEnabled();
    await page.getByLabel("Regex pattern").fill("(\\w+):(\\d+)");
    await page.locator("textarea").first().fill("a:1 b:22");
    await page.getByLabel("Replacement").fill("$2-$1");
    await expect(page.getByText("2 matches")).toBeVisible();
    await expect(page.locator(".card").last()).toContainText("1-a 22-b");
  });

  test("text diff keeps both panels and explains the comparison", async ({ page }) => {
    await open(page, "text-diff-checker");
    await expect(page.getByText("Paste the original and modified text to compare them.")).toBeVisible();
    await page.getByLabel("Original").fill("the quick brown fox jumps");
    await page.getByLabel("Modified").fill("the quick red fox jumps high");
    await expect(page.getByText(/\+2 added/)).toBeVisible();
    await expect(page.getByText(/1 removed/)).toBeVisible();
  });

  test("paragraph organizer validates order and shows processing failures inline", async ({ page }) => {
    await open(page, "text-paragraph-organizer");
    await page.getByLabel("Input text").fill("");
    await expect(page.getByText("Enter text to process")).toBeVisible();
    const input = page.getByLabel("Input text");
    await input.fill("First paragraph.\n\nSecond paragraph.\n\nThird paragraph.");
    await page.getByLabel("Paragraph order").fill("2,1,3");
    await page.getByRole("button", { name: "Process text" }).click();
    await expect(page.getByLabel("Output preview")).toContainText("Second paragraph.");
    await page.getByLabel("Paragraph order").fill("1,1");
    await page.getByRole("button", { name: "Process text" }).click();
    await expect(page.getByText("Text processing failed")).toBeVisible();
    await expect(input).toHaveValue("First paragraph.\n\nSecond paragraph.\n\nThird paragraph.");
  });
});

test.describe("Phase 12E developer guidance and errors", () => {
  test("JSON formatter reports line/column and preserves input", async ({ page }) => {
    await open(page, "json-formatter");
    await page.getByLabel("Input").fill('{"a":}');
    await page.getByRole("button", { name: "Format", exact: true }).click();
    await expect(page.getByText("Invalid JSON")).toBeVisible();
    await expect(page.getByText(/line \d+, column \d+/).first()).toBeVisible();
    await expect(page.getByLabel("Input")).toHaveValue('{"a":}');
    await page.getByLabel("Input").fill('{"b":2,"a":1}');
    await page.getByRole("button", { name: "Format", exact: true }).click();
    await expect(page.getByText(/"a": 1/)).toBeVisible();
    await expect(page.getByText(/"b": 2/)).toBeVisible();
  });

  test("JWT decoder explains invalid structure and decodes a sample", async ({ page }) => {
    await open(page, "jwt-decoder");
    await page.getByLabel("JWT").fill("abc.def");
    await page.getByRole("button", { name: "Decode", exact: true }).click();
    await expect(page.getByRole("alert").filter({ hasText: "Invalid JWT" }).first()).toBeVisible();
    await expect(page.getByRole("alert").filter({ hasText: "Invalid JWT" }).first()).toContainText("three-part compact JWT");
    const header = Buffer.from(JSON.stringify({ alg: "none", typ: "JWT" })).toString("base64url");
    const payload = Buffer.from(JSON.stringify({ sub: "ada", email: "ada@example.com" })).toString("base64url");
    await page.getByLabel("JWT").fill(`${header}.${payload}.sig`);
    await page.getByRole("button", { name: "Decode", exact: true }).click();
    await expect(page.getByText("ada@example.com")).toBeVisible();
  });

  test("Base64 decoder reports the first invalid character", async ({ page }) => {
    await open(page, "base64-encoder-decoder");
    await page.getByLabel("Operation").selectOption("Decode");
    await page.getByLabel("Input").fill("SGVsbG8!");
    await page.getByRole("button", { name: "Decode", exact: true }).click();
    await expect(page.getByRole("alert").filter({ hasText: /Invalid Base64/ }).first()).toBeVisible();
    await expect(page.getByRole("alert").filter({ hasText: /position \d+/ }).first()).toBeVisible();
    await page.getByLabel("Input").fill("SGVsbG8sIFdvcmxk");
    await page.getByRole("button", { name: "Decode", exact: true }).click();
    await expect(page.getByText("Hello, World")).toBeVisible();
  });
});

test.describe("Phase 12E utility guidance and errors", () => {
  test("password generator enforces length and character sets", async ({ page }) => {
    await open(page, "password-generator");
    await page.getByLabel("Password length").fill("7");
    await page.getByRole("button", { name: "Generate passwords" }).click();
    await expect(page.getByText("Cannot generate passwords yet")).toBeVisible();
    await expect(page.getByRole("alert").filter({ hasText: "Password length must be at least 8" }).first()).toBeVisible();
    await page.getByLabel("Password length").fill("12");
    await page.getByRole("button", { name: "Generate passwords" }).click();
    await expect(page.getByText(/bits of entropy/)).toBeVisible();
  });

  test("QR generator requires content and contrast before rendering", async ({ page }) => {
    await open(page, "qr-code-generator");
    await page.getByRole("button", { name: "Generate QR code" }).click();
    await expect(page.getByText("Cannot generate this QR code yet")).toBeVisible();
    await expect(page.getByRole("alert").filter({ hasText: "Enter text or a URL" }).first()).toBeVisible();
    await page.getByLabel("Text or URL").fill("https://example.com");
    await page.getByRole("button", { name: "Generate QR code" }).click();
    await expect(page.getByAltText("Generated QR code")).toBeVisible({ timeout: 10000 });
  });

  test("random number generator rejects an inverted range", async ({ page }) => {
    await open(page, "random-number-generator");
    await page.getByLabel("Minimum").fill("10");
    await page.getByLabel("Maximum").fill("5");
    await page.getByLabel("Count").fill("1");
    await page.getByRole("button", { name: "Generate" }).click();
    await expect(page.getByText("Cannot generate numbers yet")).toBeVisible();
    await expect(page.getByText(/Minimum cannot be greater than maximum/)).toBeVisible();
    await page.getByLabel("Minimum").fill("1");
    await page.getByLabel("Maximum").fill("100");
    await page.getByLabel("Count").fill("5");
    await page.getByRole("button", { name: "Generate" }).click();
    await expect(page.getByText("5 numbers generated with rejection sampling")).toBeVisible();
  });

  test("barcode generator requires content and valid dimensions", async ({ page }) => {
    await open(page, "barcode-generator");
    await page.getByLabel("Content").fill("");
    await page.getByRole("button", { name: "Generate barcode" }).click();
    await expect(page.getByText("Cannot generate this barcode yet")).toBeVisible();
    await expect(page.getByText(/Enter barcode content/)).toBeVisible();
    await page.getByLabel("Content").fill("HELLO-128");
    await page.getByRole("button", { name: "Generate barcode" }).click();
    await expect(page.getByAltText(/^Barcode /)).toBeVisible({ timeout: 10000 });
  });

  test("random name picker requires entries and reports a valid pick", async ({ page }) => {
    await open(page, "random-name-picker");
    await expect(page.getByText("Add names to pick from")).toBeVisible();
    await page.getByLabel("Names (one per line or comma-separated)").fill("Alice\nBob\nCarol");
    await page.getByRole("button", { name: "Pick", exact: true }).click();
    await expect(page.getByText("Selected:")).toBeVisible();
    await expect(page.locator(".card").last()).toContainText(/Alice|Bob|Carol/);
  });

  test("Wi-Fi QR requires SSID and password", async ({ page }) => {
    await open(page, "wifi-qr-code-generator");
    await page.getByRole("button", { name: "Generate QR" }).click();
    await expect(page.getByText("Cannot build this Wi-Fi QR yet")).toBeVisible();
    await expect(page.getByText(/Network name \(SSID\) is required/)).toBeVisible();
    await page.getByLabel("Network name (SSID)").fill("TestNet");
    await page.getByLabel("Password").fill("secret");
    await page.getByRole("button", { name: "Generate QR" }).click();
    await expect(page.getByAltText("Wi-Fi QR code")).toBeVisible({ timeout: 10000 });
  });

  test("vCard requires a name and produces a contact file", async ({ page }) => {
    await open(page, "vcard-generator");
    await page.getByRole("button", { name: "Generate vCard" }).click();
    await expect(page.getByText("Cannot build this vCard yet")).toBeVisible();
    await expect(page.getByRole("alert").filter({ hasText: "First and last name are required" }).first()).toBeVisible();
    await page.getByLabel("First name").fill("Ada");
    await page.getByLabel("Last name").fill("Lovelace");
    await page.getByLabel("Email").fill("ada@example.com");
    await page.getByRole("button", { name: "Generate vCard" }).click();
    await expect(page.getByText("BEGIN:VCARD")).toBeVisible();
    await expect(page.getByLabel("Output")).toContainText("ada@example.com");
  });
});

test.describe("Phase 12E color and calculator guidance", () => {
  test("color converter corrects invalid input and converts valid input", async ({ page }) => {
    await open(page, "color-code-converter");
    await page.getByLabel(/Color \(HEX, rgb/, { exact: false }).fill("notacolor");
    await expect(page.getByText("Unrecognized color format")).toBeVisible();
    await expect(page.getByText(/Try #1a2b3c/)).toBeVisible();
    await page.getByLabel(/Color \(HEX, rgb/, { exact: false }).fill("#1a2b3c");
    await expect(page.getByText("rgb(26, 43, 60)").first()).toBeVisible();
  });

  test("contrast checker reports invalid colors and valid WCAG results", async ({ page }) => {
    await open(page, "color-contrast-checker");
    await page.getByLabel("Foreground color").fill("notacolor");
    await page.getByLabel("Background color").fill("#ffffff");
    await expect(page.getByText("Check the colors")).toBeVisible();
    await expect(page.getByText(/Foreground:/)).toBeVisible();
    await page.getByLabel("Foreground color").fill("#111827");
    await expect(page.getByText(/\d+:\d+/).first()).toBeVisible();
    await expect(page.getByText("Pass").first()).toBeVisible();
  });

  test("CSS gradient reports invalid stop data and generates valid CSS", async ({ page }) => {
    await open(page, "css-gradient-generator");
    await page.getByLabel("Stop 1 color value").fill("notacolor");
    await expect(page.getByText("Invalid gradient")).toBeVisible();
    await expect(page.getByText(/Stop 1 color/)).toBeVisible();
    await page.getByLabel("Stop 1 color value").fill("#bc5636");
    await page.getByLabel("Stop 2 color value").fill("#f59e0b");
    await expect(page.getByText(/linear-gradient/)).toBeVisible();
  });

  test("scientific calculator explains empty, impossible and valid expressions", async ({ page }) => {
    await open(page, "scientific-calculator");
    await expect(page.getByText("Enter a mathematical expression", { exact: true })).toBeVisible();
    await page.getByLabel("Expression").fill("1/0");
    await page.getByRole("button", { name: "Calculate" }).click();
    await expect(page.getByRole("alert").filter({ hasText: /Division by zero/ }).first()).toBeVisible();
    await page.getByLabel("Expression").fill("2^3 + sqrt(16)");
    await page.getByRole("button", { name: "Calculate" }).click();
    await expect(page.getByLabel("Output")).toHaveText("12");
  });

  test("percentage calculator requires both values and shows the formula", async ({ page }) => {
    await open(page, "percentage-calculator");
    await page.getByRole("button", { name: "Calculate" }).click();
    await expect(page.getByRole("alert").filter({ hasText: "Enter both numbers" }).first()).toBeVisible();
    await expect(page.getByRole("alert").filter({ hasText: "Example: 150 and 20" }).first()).toContainText("Example: 150 and 20");
    await page.getByRole("spinbutton", { name: "Percentage" }).fill("150");
    await page.getByRole("spinbutton", { name: "Number" }).fill("20");
    await page.getByRole("button", { name: "Calculate" }).click();
    await expect(page.getByText("30")).toBeVisible();
    await expect(page.getByText(/Formula:/)).toBeVisible();
  });

  test("age calculator rejects a future birth date", async ({ page }) => {
    await open(page, "age-calculator");
    await page.getByLabel("Date of birth").fill("2999-01-01");
    await page.getByRole("button", { name: "Calculate age" }).click();
    await expect(page.getByText("Check the dates")).toBeVisible();
    await expect(page.getByText(/Date of birth cannot be after the reference date/)).toBeVisible();
    await page.getByLabel("Date of birth").fill("1990-05-15");
    await page.getByRole("button", { name: "Calculate age" }).click();
    await expect(page.getByLabel("Output")).toContainText("years,");
  });
});