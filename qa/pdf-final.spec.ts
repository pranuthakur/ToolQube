import { test, expect, type Page } from "@playwright/test";
import { degrees, PDFDocument } from "pdf-lib";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";
import { readFileSync } from "node:fs";
import { encryptPdf } from "../src/lib/pdf-secure";
import { gotoTool, waitForToolReady } from "./readiness";

const password = "sample-6b2b";
async function fixture(count: number, secure = false) {
  const doc = await PDFDocument.create();
  doc.setTitle("Café – résumé");
  for (let i = 0; i < count; i++) {
    const p = doc.addPage(i % 2 ? [640, 480] : [480, 640]);
    if (i % 3 === 2) p.setRotation(degrees(90));
    p.drawText("Sheet-" + count + "-" + (i + 1) + " Café", { x: 80, y: 200, size: 14 });
    p.drawRectangle({ x: 80, y: 90, width: 90, height: 45, opacity: 0.35 });
    if (count >= 25 && i === 1) for (let j = 0; j < 32; j++)
      p.drawText("Résumé français español ".repeat(4), { x: 60, y: 220 + j * 6, size: 5 });
  }
  const data = await doc.save({ useObjectStreams: false });
  return { name: "sample-" + count + ".pdf", mimeType: "application/pdf",
    buffer: Buffer.from(secure ? await encryptPdf(data, password) : data) };
}
const upload = (page: Page) => page.locator('input[data-upload-ready=true]').first();
const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
const result = (page: Page) => page.getByTestId("result-download");
async function download(page: Page) {
  const [file] = await Promise.all([page.waitForEvent("download"), result(page).click()]);
  return readFileSync(await file.path());
}

for (const slug of ["pdf-crop", "pdf-header-footer", "encrypt-pdf", "decrypt-pdf"]) {
  const crop = slug === "pdf-crop", header = slug === "pdf-header-footer", decrypt = slug === "decrypt-pdf";
  const action = crop ? "Preview crop" : header ? "Preview header and footer" : decrypt ? "Decrypt PDF" : "Encrypt PDF";
  const prepare = crop ? "Export cropped PDF" : "Prepare PDF download";
  const pw = decrypt ? "Password" : "User password";
  test(slug + " discards outdated downloads", async ({ page }) => {
    await gotoTool(page, slug);
    await upload(page).setInputFiles(await fixture(2, decrypt));
    if (!crop && !header) await page.getByLabel(pw, { exact: true }).fill(password);
    await clickAction(page, action);
    if (crop || header) await button(page, prepare).click();
    await expect(result(page)).toBeVisible();
    if (crop) await button(page, "Next page").click();
    else if (header) await page.getByLabel("Header left").fill("Changed");
    else {
      await upload(page).setInputFiles(await fixture(1, decrypt));
      await expect(page.getByText("sample-1.pdf", { exact: true }).first()).toBeVisible();
    }
    await expect(result(page)).toHaveCount(0);
  });
  test(slug + " recovers and completes ten consecutive reuse cycles", async ({ page }) => {
    test.setTimeout(180_000);
    const errors: string[] = [];
    page.on("pageerror", e => errors.push(e.message));
    await gotoTool(page, slug);
    const workers = page.workers().length;
    await page.evaluate(() => {
      const urls = new Map<string, string>();
      const create = URL.createObjectURL, revoke = URL.revokeObjectURL;
      URL.createObjectURL = blob => {
        const url = create(blob);
        if (blob instanceof Blob) urls.set(url, blob.type);
        return url;
      };
      URL.revokeObjectURL = url => { urls.delete(url); revoke(url); };
      Object.assign(window, { downloadTypes: () => Array.from(urls.values()) });
    });
    const types = () => page.evaluate(() => (window as Window & { downloadTypes?: () => string[] }).downloadTypes!());
    const reset = async () => {
      await button(page, "Start over").click();
      await expect(result(page)).toHaveCount(0);
      await expect(upload(page)).toBeAttached();
      await expect(button(page, "Start over")).toHaveCount(0);
    };
    const one = await fixture(1, decrypt), two = await fixture(2, decrypt);
    await upload(page).setInputFiles({ name: "bad.txt", mimeType: "text/plain", buffer: Buffer.from("bad") });
    await expect(page.locator(".toast").filter({ hasText: /unsupported file type/i }).first()).toBeVisible();
    if (crop || header) {
      for (const data of ["", "%PDF-1.7\ntruncated", "garbage"]) {
        await page.locator(".toast").first().waitFor({ state: "hidden" });
        await upload(page).setInputFiles({ ...one, buffer: Buffer.from(data) });
        await expect(page.locator(".toast").first()).toContainText(/empty|could not read/i);
        await expect(result(page)).toHaveCount(0);
      }
      await upload(page).setInputFiles(await fixture(1, true));
      await expect(page.locator(".toast").filter({ hasText: /password/i }).first()).toBeVisible();
    }
    await upload(page).setInputFiles(one);
    if (crop) await page.getByLabel("Top margin").fill("1000");
    else if (header) {
      await page.getByLabel("Apply to all pages").uncheck();
      await page.getByLabel("Page range").fill("2-1");
    } else {
      if (!decrypt) await expect(button(page, action)).toBeDisabled();
      await page.getByLabel(pw, { exact: true }).fill(decrypt ? "incorrect" : "a");
    }
    await clickAction(page, action);
    await expect(page.locator(".toast").filter({ hasText: /printable area|page ranges|incorrect password|at least 4/i }).first()).toBeVisible();
    await expect(result(page)).toHaveCount(0);
    await reset();

    for (const count of [1, 1, 2, 2, 10, 25, 50, 100, 2, 1]) {
      await upload(page).setInputFiles(count === 1 ? one : count === 2 ? two : await fixture(count, decrypt));
      if (header) await page.getByLabel("Header left").fill("Stamp {{page}}");
      if (crop) await page.getByLabel(/Apply these margins/).check();
      if (!header && !crop) {
        const field = page.getByLabel(pw, { exact: true });
        await expect(field).toHaveValue("");
        await field.fill(password);
      }
      await clickAction(page, action);
      if (header || crop) await button(page, prepare).click();
      const bytes = await download(page);
      expect((await types()).at(-1)).toBe("application/pdf");
      expect(bytes.equals(await download(page))).toBe(true);
      expect(bytes.subarray(0, 5).toString()).toBe("%PDF-");
      const encrypted = slug === "encrypt-pdf";
      expect(bytes.includes(Buffer.from("/Encrypt "))).toBe(encrypted);
      const task = getDocument({ data: Uint8Array.from(bytes), password: encrypted ? password : undefined, verbosity: 0 });
      try {
        const doc = await task.promise;
        expect(doc.numPages).toBe(count);
        for (let i = 0; i < count; i++) {
          const p = await doc.getPage(i + 1);
          const m = crop ? 36 : 0;
          expect(p.view).toEqual([m, m, (i % 2 ? 640 : 480) - m, (i % 2 ? 480 : 640) - m]);
          expect(p.rotate).toBe(i % 3 === 2 ? 90 : 0);
          const text = (await p.getTextContent()).items.map(v => "str" in v ? v.str : "").join("");
          expect(text).toContain("Sheet-" + count + "-" + (i + 1) + " Café");
          if (header) expect(text).toContain("Stamp " + (i + 1));
        }
      } finally { await task.destroy(); }
      await reset();
      await expect.poll(() => page.workers().length).toBe(workers);
    }
    await expect.poll(types, { timeout: 12000 }).toEqual([]);
    expect(errors).toEqual([]);
  });
}

for (const slug of ["pdf-crop", "pdf-header-footer"]) {
  test(slug + " ignores duplicate previews and resets during work and navigation", async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", e => errors.push(e.message));
    await gotoTool(page, slug);
    const action = slug === "pdf-crop" ? "Preview crop" : "Preview header and footer";
    const source = await fixture(50);
    const start = async () => {
      await upload(page).setInputFiles(source);
      await expect(button(page, action)).toBeEnabled();
      const clicks = await button(page, action).evaluate(el => {
        const btn = el as HTMLButtonElement;
        let count = 0;
        btn.addEventListener("click", () => count++);
        btn.click();
        return Promise.resolve().then(() => { btn.click(); return count; });
      });
      expect(clicks).toBe(1);
    };
    await start();
    await button(page, "Start over").click();
    await expect(upload(page)).toBeAttached();
    await expect.poll(() => page.workers().length).toBe(0);
    await expect(result(page)).toHaveCount(0);
    await start();
    await gotoTool(page, "merge-pdf");
    await page.goBack();
    await waitForToolReady(page, slug);
    await page.goForward();
    await waitForToolReady(page, "merge-pdf");
    await gotoTool(page, slug);
    await upload(page).setInputFiles(await fixture(1));
    await expect(button(page, action)).toBeEnabled();
    await expect(result(page)).toHaveCount(0);
    expect(errors).toEqual([]);
  });
}

test("rapid PDF replacement keeps the most recent selection", async ({ page }) => {
  await gotoTool(page, "encrypt-pdf");
  await upload(page).setInputFiles(await fixture(100));
  await upload(page).setInputFiles(await fixture(1));
  await expect(page.getByText("sample-1.pdf", { exact: true }).first()).toBeVisible();
  await page.getByLabel("User password", { exact: true }).fill(password);
  await button(page, "Encrypt PDF").click();
  const task = getDocument({ data: Uint8Array.from(await download(page)), password, verbosity: 0 });
  try { expect((await task.promise).numPages).toBe(1); } finally { await task.destroy(); }
});

test("PDF fingerprint exporter enforces 50 MiB and recovers just below it", async ({ page }, info) => {
  const { writeFileSync, truncateSync } = await import("node:fs");
  const path = info.outputPath("boundary.pdf");
  const limit = 50 * 1024 * 1024;
  const sample = await fixture(2);
  writeFileSync(path, sample.buffer);
  truncateSync(path, limit + 1);
  await gotoTool(page, "pdf-page-content-fingerprint-exporter");
  await upload(page).setInputFiles(path);
  await expect(page.locator(".toast").filter({ hasText: /under 50 MB/i }).first()).toBeVisible();
  await expect(result(page)).toHaveCount(0);
  // Pad before the final startxref so offsets and the end marker stay valid.
  const offset = sample.buffer.lastIndexOf("startxref");
  writeFileSync(path, Buffer.concat([sample.buffer.subarray(0, offset),
    Buffer.alloc(limit - 1 - sample.buffer.length, 32), sample.buffer.subarray(offset)]));
  await upload(page).setInputFiles(path);
  await button(page, "Process PDF").click();
  const report = JSON.parse((await download(page)).toString());
  expect(report.pages.map((p: { page: number; widthPoints: number }) => [p.page, p.widthPoints])).toEqual([[1, 480], [2, 640]]);
  expect(report.pages[0].sha256).toMatch(/^[0-9a-f]{64}$/i);
  expect(report.pages[0].sha256).not.toEqual(report.pages[1].sha256);
});

test("Crop preserves a high-resolution image-only page and a blank page", async ({ page }) => {
  await gotoTool(page, "pdf-crop");
  const jpg = await page.evaluate(() => {
    const c = document.createElement("canvas");
    c.width = 2400;
    c.height = 3200;
    const ctx = c.getContext("2d")!;
    ctx.fillStyle = "white";
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.fillStyle = "black";
    ctx.font = "120px sans-serif";
    ctx.fillText("Scan 01", 600, 1700);
    return c.toDataURL("image/jpeg").split(",")[1];
  });
  const doc = await PDFDocument.create();
  const scan = await doc.embedJpg(Buffer.from(jpg, "base64"));
  doc.addPage([480, 640]).drawImage(scan, { x: 0, y: 0, width: 480, height: 640 });
  doc.addPage([640, 480]);
  await upload(page).setInputFiles({ name: "scan.pdf", mimeType: "application/pdf", buffer: Buffer.from(await doc.save()) });
  await clickAction(page, "Preview crop");
  await button(page, "Export cropped PDF").click();
  const task = getDocument({ data: Uint8Array.from(await download(page)), verbosity: 0 });
  try {
    const pdf = await task.promise;
    expect(pdf.numPages).toBe(2);
    const first = await pdf.getPage(1), blank = await pdf.getPage(2);
    expect(first.view).toEqual([36, 36, 444, 604]);
    expect((await first.getOperatorList()).argsArray.some(a => a?.[1] === 2400 && a?.[2] === 3200)).toBe(true);
    expect(blank.view).toEqual([0, 0, 640, 480]);
    expect((await blank.getOperatorList()).fnArray).toHaveLength(0);
  } finally { await task.destroy(); }
});

// The first rendered image changes the vertical position of the preview button.
async function clickAction(page: Page, action: string) {
  if (action.startsWith("Preview ")) {
    await expect(page.getByAltText("Original PDF page 1")).toBeVisible({ timeout: 30_000 });
  }
  await button(page, action).click();
}

const operations = {
  "extract-pages": "Extract 1 page(s)", "rotate-pdf": "Rotate PDF", "split-pdf": "Extract pages",
  "organize-pdf": "Save organized PDF", "merge-pdf": "Merge PDFs",
};
for (const [slug, label] of Object.entries(operations)) {
  async function processFile(page: Page, count: number) {
    const file = await fixture(count);
    await upload(page).setInputFiles(slug === "merge-pdf" ? [file, await fixture(1)] : file);
    if (slug === "extract-pages") await page.locator(".page-thumb").first().click();
    if (slug === "split-pdf") await expect(button(page, "Page range")).toBeVisible();
    await button(page, label).click();
    const task = getDocument({ data: Uint8Array.from(await download(page)), verbosity: 0 });
    try {
      const doc = await task.promise;
      expect(doc.numPages).toBe(slug === "merge-pdf" ? count + 1 : ["extract-pages", "split-pdf"].includes(slug) ? 1 : count);
      const first = await doc.getPage(1);
      expect(first.rotate).toBe(slug === "rotate-pdf" ? 90 : 0);
      expect((await first.getTextContent()).items.map(i => "str" in i ? i.str : "").join("")).toContain("Sheet-" + count + "-1");
    } finally { await task.destroy(); }
  }
  test(slug + " invalidates the previous download on input change", async ({ page }) => {
    await gotoTool(page, slug);
    await processFile(page, 2);
    await upload(page).setInputFiles(await fixture(3));
    await expect(page.locator("[data-tool-root]").getByText(/sample-3\.pdf/).first()).toBeVisible();
    await expect(result(page)).toHaveCount(0);
  });
  if (["extract-pages", "rotate-pdf", "split-pdf"].includes(slug)) {
    test(slug + " reports unreadable thumbnails and recovers", async ({ page }) => {
      await gotoTool(page, slug);
      await upload(page).setInputFiles({ name: "broken.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.7\ntruncated") });
      await expect(page.getByRole("alert").filter({ hasText: /could not read|cannot read/i })).toBeVisible();
      await expect(result(page)).toHaveCount(0);
      await processFile(page, 2);
      await expect(page.getByRole("alert").filter({ hasText: /could not read|cannot read/i })).toHaveCount(0);
    });
  }
}
