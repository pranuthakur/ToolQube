import { test, expect } from "@playwright/test";

const ROUTES = [
  "/",
  "/tools/merge-pdf",
  "/tools/split-pdf",
  "/tools/organize-pdf",
  "/tools/extract-pages",
  "/tools/rotate-pdf",
  "/tools/compress-pdf",
  "/tools/pdf-to-jpg",
  "/tools/jpg-to-pdf",
  "/tools/image-to-pdf",
  "/tools/watermark-pdf",
  "/tools/page-numbers",
  "/tools/add-images",
];

test("console/network health across homepage + 12 live tools", async ({ page }) => {
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];
  const failedReqs: string[] = [];

  page.on("console", (m) => {
    if (m.type() === "error") consoleErrors.push(m.text());
  });
  page.on("pageerror", (e) => pageErrors.push(e.message));
  page.on("response", (r) => {
    if (r.status() >= 400) failedReqs.push(`${r.status()} ${r.url()}`);
  });
  page.on("requestfailed", (r) => failedReqs.push(`FAILED ${r.url()} ${r.failure()?.errorText}`));

  for (const route of ROUTES) {
    const resp = await page.goto(route, { waitUntil: "networkidle" });
    expect(resp?.status(), route).toBe(200);
    await page.waitForTimeout(400);
    const bodyLen = await page.evaluate(() => document.body.innerText.length);
    expect(bodyLen, `${route} blank?`).toBeGreaterThan(50);
    console.log(`${route}: ${resp?.status()} body=${bodyLen}ch`);
  }

  console.log("CONSOLE ERRORS:", JSON.stringify(consoleErrors));
  console.log("PAGE ERRORS:", JSON.stringify(pageErrors));
  console.log("FAILED REQS:", JSON.stringify(failedReqs));

  // benign pdfjs legacy-build notice allowed; everything else must be clean
  const realConsole = consoleErrors.filter((e) => !/legacy build/i.test(e));
  expect(realConsole).toEqual([]);
  expect(pageErrors).toEqual([]);
  expect(failedReqs).toEqual([]);
});
