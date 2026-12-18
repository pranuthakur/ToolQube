import { expect, test, type Page } from "@playwright/test";
import { readFile } from "node:fs/promises";
import JSZip from "jszip";
import { gotoTool } from "./readiness";

const output = (page: Page) => page.locator('pre[aria-label="Output"]');
const choose = (page: Page, name: string) => page.getByRole("button", { name, exact: true }).click();
async function download(page: Page) {
  const [file] = await Promise.all([page.waitForEvent("download"), page.getByTestId("result-download").click()]);
  return { name: file.suggestedFilename(), bytes: await readFile((await file.path())!) };
}

test("world clock converts an ambiguous meeting using the chosen occurrence", async ({ page }) => {
  await gotoTool(page, "world-clock-time-zone-planner");
  await page.getByLabel("Source time zone").fill("America/New_York");
  await page.getByLabel("Target time zone").fill("UTC");
  await page.getByLabel("Meeting date and time in source zone").fill("2026-11-01T01:30");
  await page.getByLabel("If a time occurs twice").selectOption("Later occurrence");
  await choose(page, "Compare meeting times");
  await expect(output(page)).toContainText("06:30:00");
  await expect(output(page)).toContainText("later occurrence");
});

test("business-days calculator exports an inclusive date range and holiday labels", async ({ page }) => {
  await gotoTool(page, "business-days-calculator");
  await page.getByLabel("Start date").fill("2026-12-24");
  await page.getByLabel("End date (count mode)").fill("2026-12-28");
  await page.getByLabel("Holiday dates (YYYY-MM-DD)").fill("2026-12-25");
  await choose(page, "Calculate business days");
  await expect(output(page)).toContainText("Business days: 2");
  const file = await download(page);
  expect(file.name).toBe("business-days.csv");
  expect(file.bytes.toString()).toContain("2026-12-25,Fri,Holiday");
});

test("calendar event exports escaped ICS and previews it as text", async ({ page }) => {
  await gotoTool(page, "calendar-event-file-generator");
  await page.getByLabel("Event title").fill("Plan, review");
  await page.getByLabel("Local start").fill("2026-12-24T15:00");
  await page.getByLabel("Local end").fill("2026-12-24T16:00");
  await choose(page, "Generate calendar file");
  await expect(output(page)).toContainText("SUMMARY:Plan\\, review");
  const file = await download(page);
  expect(file.name).toBe("calendar-event.ics");
  expect(file.bytes.toString()).toContain("DTSTART:20261224T150000Z\r\n");
  await choose(page, "Preview Result");
  await expect(page.getByRole("dialog")).toBeVisible();
  await expect(page.getByRole("dialog").getByText(/BEGIN:VCALENDAR/)).toBeVisible();
});

test("passphrase copies only the generated secret and clears it on reset", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await gotoTool(page, "secure-passphrase-generator");
  await page.getByLabel("Append two random digits").check();
  await choose(page, "Generate passphrase");
  await expect(output(page)).toContainText("Estimated entropy: 72.6 bits");
  const phrase = (await output(page).innerText()).split("\n")[0];
  expect(phrase).toMatch(/^(?:[a-z]+-){6}\d{2}$/);
  await choose(page, "Copy output");
  await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toBe(phrase);
  await choose(page, "Reset");
  await expect(output(page)).toHaveCount(0);
});

test("signature inspector reads a mismatched PNG header and exports JSON", async ({ page }) => {
  await gotoTool(page, "file-signature-inspector");
  await page.locator('input[type="file"]').setInputFiles({ name: "false.jpg", mimeType: "image/jpeg", buffer: Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]) });
  await expect(page.getByText("false.jpg", { exact: true })).toBeVisible();
  await choose(page, "Inspect file signature");
  await expect(output(page)).toContainText("possible mismatch");
  const file = await download(page);
  expect(JSON.parse(file.bytes.toString())).toMatchObject({ detected: "PNG image", comparison: "possible mismatch" });
});

test("bulk rename identifies collisions and preserves bytes in safe ZIP entries", async ({ page }) => {
  await gotoTool(page, "bulk-file-renamer");
  const bytes = [Buffer.from([0x00, 0x55, 0x99, 0xff]), Buffer.from([0x80, 0x10, 0x42])];
  await page.locator('input[type="file"]').setInputFiles([
    { name: "Test.bin", mimeType: "application/octet-stream", buffer: bytes[0] },
    { name: "test.bin", mimeType: "application/octet-stream", buffer: bytes[1] },
  ]);
  await expect(page.getByText("Name collision")).toHaveCount(2);
  await page.getByLabel("Prefix").fill("../");
  await page.getByLabel("Add sequential numbers").check();
  await choose(page, "Downloadable ZIP");
  await expect(page.getByTestId("result-download")).toBeVisible();
  const archive = await JSZip.loadAsync((await download(page)).bytes);
  const names = Object.keys(archive.files);
  expect(names).toEqual([".._01-Test.bin", ".._02-test.bin"]);
  for (const [index, name] of names.entries()) expect(await archive.files[name].async("nodebuffer")).toEqual(bytes[index]);
});

test("CSS flexbox live preview and downloaded declarations follow controls", async ({ page }) => {
  await gotoTool(page, "css-flexbox-generator");
  await page.getByRole("combobox", { name: "Direction", exact: true }).selectOption("column");
  await page.getByLabel("Gap (px)").fill("24");
  await expect(output(page)).toContainText("flex-direction: column;");
  await expect(page.getByLabel("Layout preview").locator(".min-h-40")).toHaveCSS("gap", "24px");
  expect((await download(page)).bytes.toString()).toContain("gap: 24px;");
});

test("CSS grid rejects unsafe tracks and renders the span in computed styles", async ({ page }) => {
  await gotoTool(page, "css-grid-generator");
  await page.getByLabel("Column tracks").fill("1fr 1fr 1fr; color: red");
  await expect(page.locator("[data-tool-root]").getByRole("alert")).toBeVisible();
  await page.getByLabel("Column tracks").fill("100px minmax(0, 1fr)");
  await expect(output(page)).toContainText("grid-template-columns: 100px minmax(0, 1fr);");
  await expect(page.getByText("Item 1", { exact: true })).toHaveCSS("grid-column-start", "span 2");
  expect((await download(page)).name).toBe("grid-layout.css");
});

test("CSS filter applies ordered declarations to the local image preview", async ({ page }) => {
  await gotoTool(page, "css-filter-generator");
  const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aLx0AAAAASUVORK5CYII=", "base64");
  await page.locator('input[type="file"]').setInputFiles({ name: "sample.png", mimeType: "image/png", buffer: png });
  await expect(page.getByAltText("Filtered preview")).toBeVisible();
  await page.getByLabel("Grayscale (%)").fill("100");
  await expect(page.getByAltText("Filtered preview")).toHaveCSS("filter", /grayscale\(1\)/);
  expect((await download(page)).bytes.toString()).toContain("grayscale(100%)");
});

test("accessible pair generates validated CSS and handles unreachable AAA for a fixed base", async ({ page }) => {
  await gotoTool(page, "accessible-color-pair-generator");
  await expect(output(page)).toContainText("background-color: #bc5636;");
  expect((await download(page)).name).toBe("accessible-color-pairs.css");
  await page.getByLabel("Base color", { exact: true }).fill("#777777");
  await page.getByLabel("Minimum contrast").selectOption("7:1 (AAA text)");
  await expect(page.locator("[data-tool-root]").getByRole("alert")).toContainText("cannot meet this ratio");
  await expect(page.getByTestId("result-download")).toHaveCount(0);
});
