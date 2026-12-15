import { expect, test, type Page } from "@playwright/test";
import * as fs from "node:fs/promises";
import * as path from "node:path";
import { PDFDocument, PDFName, PDFString } from "pdf-lib";
import { gotoTool } from "./readiness";

const OUT = path.join(__dirname, "results", "expansion-300-batch2"), imagePath = path.join(OUT, "pixels.png"), sigPath = path.join(OUT, "signature.pdf");
const W = 32, H = 32;
const fixturePixels = Array.from({ length: W * H }, (_, i) => {
  const x = i % W, y = Math.floor(i / W), value = x < 16 ? 36 : 210;
  return [value, value, value, 255];
});
fixturePixels[8 * W + 8] = [255, 255, 255, 255];
fixturePixels[0] = [230, 40, 20, 0];

test.beforeAll(async ({ browser }) => {
  await fs.mkdir(OUT, { recursive: true });
  const page = await browser.newPage();
  const png = await page.evaluate(async (pixels) => {
    const canvas = document.createElement("canvas"); canvas.width = 32; canvas.height = 32;
    canvas.getContext("2d")!.putImageData(new ImageData(new Uint8ClampedArray(pixels.flat()), 32, 32), 0, 0);
    return new Promise<string>((resolve, reject) => canvas.toBlob((blob) => blob ? blob.arrayBuffer().then((data) => resolve(btoa(String.fromCharCode(...new Uint8Array(data))))) : reject(new Error("fixture encode failed")), "image/png"));
  }, fixturePixels);
  await fs.writeFile(imagePath, Buffer.from(png, "base64")); await page.close();
  const doc = await PDFDocument.create(), pdfPage = doc.addPage([100, 100]);
  const signature = doc.context.register(doc.context.obj({ Type: PDFName.of("Annot"), Subtype: PDFName.of("Widget"), FT: PDFName.of("Sig"), T: PDFString.of("Approval"), Rect: [0, 0, 0, 0], F: 4, P: pdfPage.ref }));
  pdfPage.node.addAnnot(signature); doc.catalog.set(PDFName.of("AcroForm"), doc.context.register(doc.context.obj({ Fields: [signature], SigFlags: 3 })));
  await fs.writeFile(sigPath, await doc.save());
});

async function upload(page: Page, file: string) {
  const input = page.locator('input[type="file"][data-upload-ready="true"]');
  await expect(input).toBeAttached({ timeout: 20_000 }); await input.setInputFiles(file);
}
async function download(page: Page, button: string) {
  await page.getByRole("button", { name: button, exact: true }).click();
  await expect(page.getByTestId("result-download")).toBeVisible({ timeout: 30_000 });
  const [event] = await Promise.all([page.waitForEvent("download"), page.getByTestId("result-download").click()]);
  const file = path.join(OUT, event.suggestedFilename()); await event.saveAs(file); expect((await fs.stat(file)).size).toBeGreaterThan(40); return file;
}
async function pixels(page: Page, file: string) {
  const base64 = (await fs.readFile(file)).toString("base64");
  return page.evaluate((source) => new Promise<{ width: number; height: number; data: number[] }>((resolve, reject) => {
    const image = new Image(); image.onload = () => { const canvas = document.createElement("canvas"); canvas.width = image.naturalWidth; canvas.height = image.naturalHeight; const ctx = canvas.getContext("2d")!; ctx.drawImage(image, 0, 0); resolve({ width: canvas.width, height: canvas.height, data: Array.from(ctx.getImageData(0, 0, canvas.width, canvas.height).data) }); }; image.onerror = () => reject(new Error("Generated image was not decodable.")); image.src = `data:image/png;base64,${source}`;
  }), base64);
}
async function setRange(page: Page, label: string, value: number) {
  await page.getByLabel(label).evaluate((element, next) => {
    const input = element as HTMLInputElement;
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(input, String(next));
    input.dispatchEvent(new Event("input", { bubbles: true })); input.dispatchEvent(new Event("change", { bubbles: true }));
  }, value);
}

test("signature inspector reports field and does not claim cryptographic validation", async ({ page }) => {
  await gotoTool(page, "pdf-digital-signature-inspector"); await upload(page, sigPath);
  const csv = await fs.readFile(await download(page, "Inspect PDF signatures"), "utf8");
  expect(csv).toContain("Approval"); expect(csv).toContain("signature field"); expect(csv).toContain("cryptographic integrity and certificate trust were not validated");
});

test("color cast analyzer reports channel means without modifying image", async ({ page }) => {
  await gotoTool(page, "image-color-cast-analyzer"); await upload(page, imagePath);
  const file = await download(page, "Analyze color cast"), result = JSON.parse(await fs.readFile(file, "utf8"));
  expect(result.meanRed).toBeCloseTo(result.meanBlue, 1); expect(result.suggestedRedGain).toBeCloseTo(1, 2); expect(result.visiblePixels).toBe(W * H - 1);
});

test("median worker removes an impulse pixel and retains alpha", async ({ page }) => {
  await gotoTool(page, "image-median-filter"); await upload(page, imagePath);
  const output = await pixels(page, await download(page, "Apply median filter"));
  const center = (8 * W + 8) * 4, transparent = 0;
  expect(output.width).toBe(W); expect(output.data[center]).toBe(36); expect(output.data[center + 3]).toBe(255); expect(output.data[transparent + 3]).toBe(0);
});

test("CLAHE changes local contrast while keeping alpha transparent", async ({ page }) => {
  await gotoTool(page, "image-clahe"); await upload(page, imagePath);
  const before = await pixels(page, imagePath), output = await pixels(page, await download(page, "Enhance local contrast"));
  const center = (8 * W + 8) * 4;
  expect(output.width).toBe(W); expect(output.data[3]).toBe(0); expect(output.data[center]).toBe(255);
  expect(output.data).not.toEqual(before.data);
});

test("gamma correction applies independent channel curves and preserves alpha", async ({ page }) => {
  await gotoTool(page, "image-gamma-correction"); await upload(page, imagePath);
  await setRange(page, "Red gamma", 2); await setRange(page, "Blue gamma", 0.5);
  const output = await pixels(page, await download(page, "Apply gamma correction"));
  const p = (10 * W + 5) * 4;
  expect(output.data[p]).toBeGreaterThan(36); expect(output.data[p + 1]).toBe(36); expect(output.data[p + 2]).toBeLessThan(36); expect(output.data[p + 3]).toBe(255);
});

test("Fourier worker creates a decodable centered frequency image", async ({ page }) => {
  await gotoTool(page, "image-fourier-spectrum"); await upload(page, imagePath);
  const output = await pixels(page, await download(page, "Analyze frequency spectrum"));
  expect(output.width).toBeLessThanOrEqual(256); expect(output.height).toBeLessThanOrEqual(256); expect(Math.max(...output.data.filter((_value, index) => index % 4 === 0))).toBeGreaterThan(0);
});

test("radial blur worker preserves dimensions and changes image pixels", async ({ page }) => {
  await gotoTool(page, "image-radial-blur"); await upload(page, imagePath);
  await page.getByLabel("Radial blur mode").selectOption("zoom");
  const before = await pixels(page, imagePath), output = await pixels(page, await download(page, "Apply radial blur"));
  expect(output.width).toBe(W); expect(output.height).toBe(H); expect(output.data).not.toEqual(before.data);
});

test("lens vignette correction brightens corners and retains transparency", async ({ page }) => {
  await gotoTool(page, "image-lens-vignette-correction"); await upload(page, imagePath);
  await setRange(page, "Correction strength", 2);
  const output = await pixels(page, await download(page, "Correct dark corners"));
  const opaqueCorner = (31 * W) * 4;
  expect(output.data[opaqueCorner]).toBeGreaterThan(36); expect(output.data[3]).toBe(0);
});

test("JPEG artifact map highlights block boundaries and reports heuristic metrics", async ({ page }) => {
  await gotoTool(page, "image-jpeg-artifact-analyzer"); await upload(page, imagePath);
  const file = await download(page, "Generate artifact map"), output = await pixels(page, file);
  expect(output.width).toBe(W); expect(output.height).toBe(H);
  await expect(page.getByText(/Mean boundary discontinuity:/)).toBeVisible();
  expect(await page.locator("p").filter({ hasText: "Mean boundary discontinuity:" }).textContent()).toMatch(/boundary discontinuity: [1-9]/);
});

test("defocus estimator exports the sampled gradient method and limitation", async ({ page }) => {
  await gotoTool(page, "image-defocus-estimator"); await upload(page, imagePath);
  const report = JSON.parse(await fs.readFile(await download(page, "Estimate sharpness"), "utf8"));
  expect(report.sampleCount).toBeGreaterThan(0); expect(report.meanEdgeGradient).toBeGreaterThan(0); expect(report.note).toContain("Heuristic edge-gradient estimate");
});

test("mission image worker is terminated after processing", async ({ page }) => {
  await page.addInitScript(() => {
    const NativeWorker = window.Worker; const stats = { created: 0, terminated: 0 };
    Object.defineProperty(window, "__missionWorkerStats", { value: stats });
    window.Worker = class extends NativeWorker {
      constructor(...args: ConstructorParameters<typeof Worker>) { super(...args); stats.created++; }
      terminate() { stats.terminated++; super.terminate(); }
    } as typeof Worker;
  });
  await gotoTool(page, "image-median-filter"); await upload(page, imagePath); await download(page, "Apply median filter");
  const stats = await page.evaluate(() => (window as unknown as { __missionWorkerStats: { created: number; terminated: number } }).__missionWorkerStats);
  expect(stats.created).toBe(1); expect(stats.terminated).toBe(1);
});
