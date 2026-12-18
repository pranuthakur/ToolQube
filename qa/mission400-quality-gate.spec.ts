import { createHash } from "node:crypto";
import { expect, test, type Locator } from "@playwright/test";
import { liveSections, liveTools, SECTION_ACCENT, SECTION_LABELS } from "../src/lib/tools";
import { gotoTool, waitForAppReady } from "./readiness";

const counts = {
  pdf: 98, image: 119, document: 69, converter: 44, text: 49, developer: 48,
  audio: 29, video: 32, calculator: 28, utility: 20, color: 14,
} as const;

test.use({ reducedMotion: "reduce" });

async function expectWithinViewport(element: Locator) {
  await element.scrollIntoViewIfNeeded();
  const { width, left, right, viewport } = await element.evaluate((node) => {
    const bounds = node.getBoundingClientRect();
    return { width: bounds.width, left: bounds.left, right: bounds.right, viewport: document.documentElement.clientWidth };
  });
  expect(width).toBeGreaterThan(0);
  expect(left).toBeGreaterThanOrEqual(-1);
  expect(right).toBeLessThanOrEqual(viewport + 1);
}

async function expectCategoryIcon(category: Locator, accent: string) {
  const icon = category.locator(".cat-" + accent);
  await expect(icon.locator("svg").first()).toBeVisible();
  const colors = await icon.evaluate((element, key) => {
    const actual = getComputedStyle(element);
    const themed = document.createElement("span");
    themed.style.color = "var(--cat-" + key + "-fg)";
    themed.style.backgroundColor = "var(--cat-" + key + "-bg)";
    element.append(themed);
    try {
      const expected = getComputedStyle(themed);
      return { actual: [actual.color, actual.backgroundColor], expected: [expected.color, expected.backgroundColor] };
    } finally {
      themed.remove();
    }
  }, accent);
  expect(colors.actual).toEqual(colors.expected);
  expect(colors.actual[0]).not.toBe(colors.actual[1]);
  expect(colors.actual[1]).not.toBe("rgba(0, 0, 0, 0)");
}

for (const width of [360, 1440]) {
  for (const theme of ["light", "dark"]) {
    test("all 11 home and directory categories render in " + theme + " at " + width + "px", async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      const sections = liveSections();
      expect(sections).toEqual(Object.keys(counts));
      expect(liveTools()).toHaveLength(550);
      await page.goto("/");
      await waitForAppReady(page);
      const dark = theme === "dark";
      if (await page.locator("html").evaluate((html) => html.classList.contains("dark")) !== dark) {
        await page.getByRole("button", { name: "Switch to " + theme + " mode", exact: true }).click();
      }
      const expectTheme = async () => {
        await expect.poll(() => page.locator("html").evaluate((html) => html.classList.contains("dark"))).toBe(dark);
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
      };
      await expectTheme();
      const cards = page.getByRole("heading", { name: "Explore by category" }).locator("xpath=ancestor::section[1]");
      await expect(cards.getByRole("link")).toHaveCount(11);
      await expect(cards.getByText(/550 live tools across 11 categories/)).toBeVisible();
      for (const key of sections) {
        const section = key as keyof typeof counts;
        const sectionCount: number = counts[section];
        const card = cards.locator('a[href="/tools?cat=' + section + '"]');
        await expect(card.getByRole("heading", { name: SECTION_LABELS[section], exact: true })).toBeVisible();
        await expect(card.getByText(sectionCount + (sectionCount === 1 ? " tool" : " tools"), { exact: true })).toBeVisible();
        await expectWithinViewport(card);
        await expectCategoryIcon(card, SECTION_ACCENT[section]);
      }
      await page.goto("/tools");
      await waitForAppReady(page);
      await expectTheme();
      const strip = page.locator("#categories");
      await expect(strip.getByRole("button")).toHaveCount(12);
      await expect(page.getByText("550 tools · 2 coming soon", { exact: true })).toBeVisible();
      for (const key of sections) {
        const section = key as keyof typeof counts;
        const button = strip.getByRole("button", { name: SECTION_LABELS[section], exact: true });
        expect((await button.textContent())?.trim()).toBe(SECTION_LABELS[section] + counts[section]);
        await expectWithinViewport(button);
        await expectCategoryIcon(button, SECTION_ACCENT[section]);
        await button.click();
        await expect(button).toHaveAttribute("aria-pressed", "true");
        await expect(page.locator('main a[href^="/tools/"]')).toHaveCount(counts[section]);
      }
    });
  }
}

test("successful source, JWT, file hash, QR, and password workflows stay local", async ({ page, context, baseURL }) => {
  const origin = new URL(baseURL!).origin;
  const secret = "local-qa-400-5d1899d1";
  const encode = (value: string) => Buffer.from(value).toString("base64url");
  const jwt = encode('{"typ":"JWT","alg":"none"}') + "." + encode(JSON.stringify({ sub: secret })) + ".";
  const bytes = Buffer.from(secret);
  const violations: string[] = [];
  const sockets: string[] = [];
  // Keep the sentinels in this test even if the browser attempts an outbound request.
  await context.route("**/*", async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const sentBytes = request.postDataBuffer();
    if (url.origin !== origin || !["GET", "HEAD"].includes(request.method()) ||
        request.url().includes(secret) || request.url().includes(jwt) || sentBytes) {
      violations.push(request.method() + " " + url.origin + url.pathname);
      await route.abort();
      return;
    }
    await route.continue();
  });
  page.on("websocket", (socket) => sockets.push(socket.url()));
  const output = page.getByLabel("Output", { exact: true });

  await gotoTool(page, "javascript-beautifier");
  await page.getByLabel("Input", { exact: true }).fill("const local = " + JSON.stringify(secret));
  await page.getByRole("button", { name: "Format", exact: true }).click();
  await expect(output).toContainText(secret);
  await page.getByRole("button", { name: "Preview Result", exact: true }).click();
  await expect(page.getByRole("dialog")).toContainText(secret);
  await page.getByRole("button", { name: "Close Preview", exact: true }).click();

  await gotoTool(page, "jwt-decoder");
  await page.getByLabel("JWT", { exact: true }).fill(jwt);
  await page.getByRole("button", { name: "Decode", exact: true }).click();
  await expect(output).toContainText(secret);

  await gotoTool(page, "hash-generator");
  await page.locator('input[type="file"][data-upload-ready="true"]').setInputFiles({
    name: secret + ".txt", mimeType: "text/plain", buffer: bytes,
  });
  await expect(page.getByText("Hashing " + secret + ".txt", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Generate", exact: true }).click();
  await expect(output).toHaveText(createHash("sha256").update(bytes).digest("hex"));

  await gotoTool(page, "qr-code-generator");
  await page.getByLabel("Text or URL").fill("https://example.invalid/" + secret);
  await page.getByRole("button", { name: "Generate QR code", exact: true }).click();
  await expect(page.getByAltText("Generated QR code")).toBeVisible();
  await expect(page.getByTestId("result-download")).toHaveCount(2);

  await gotoTool(page, "password-generator");
  await page.getByRole("button", { name: "Generate passwords", exact: true }).click();
  const password = page.locator('code[aria-label="Password 1"]');
  await expect(password).toHaveText(/^.{20}$/);
  const text = (await password.textContent())!;
  expect(JSON.stringify(await context.storageState({ indexedDB: true }))).not.toContain(text);
  expect(await page.evaluate((value) => JSON.stringify(sessionStorage).includes(value), text)).toBe(false);
  expect(violations).toEqual([]);
  expect(sockets).toEqual([]);
});

test("hashing rejects an oversized PDF before reading or storing it", async ({ page, context }) => {
  await gotoTool(page, "hash-generator");
  const input = page.locator('input[type="file"][data-upload-ready="true"]');
  const size = await input.evaluate((node: HTMLInputElement) => {
    const block = new Blob([new Uint8Array(1024 * 1024)]);
    const file = new File([...Array<Blob>(32).fill(block), new Uint8Array(1)], "private-oversize.pdf", { type: "application/pdf" });
    const originalRead = File.prototype.arrayBuffer;
    File.prototype.arrayBuffer = function () {
      if (this.name === file.name) node.setAttribute("data-read", "true");
      return originalRead.call(this);
    };
    const transfer = new DataTransfer();
    transfer.items.add(file);
    node.files = transfer.files;
    node.dispatchEvent(new Event("change", { bubbles: true }));
    return file.size;
  });
  expect(size).toBe(32 * 1024 * 1024 + 1);
  await expect(page.getByText("Hashing private-oversize.pdf")).toBeVisible();
  await page.getByRole("button", { name: "Generate", exact: true }).click();
  await expect(page.getByRole("alert").filter({ hasText: "up to 32 MiB" })).toBeVisible();
  expect(await input.getAttribute("data-read")).toBeNull();
  await expect(page.getByLabel("Output", { exact: true })).toHaveCount(0);
  expect(JSON.stringify(await context.storageState({ indexedDB: true }))).not.toContain("private-oversize.pdf");
});
