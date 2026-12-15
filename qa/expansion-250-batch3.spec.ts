import { expect, test, type Page } from "@playwright/test";
import * as fs from "node:fs/promises";
import * as path from "node:path";
import { gotoTool } from "./readiness";

const OUT = path.join(__dirname, "results", "expansion-250-batch3");
const basePath = path.join(OUT, "base.png");
const texturePath = path.join(OUT, "texture.png");

test.beforeAll(async ({ browser }) => {
  await fs.mkdir(OUT, { recursive: true });
  const page = await browser.newPage();
  const [base, texture] = await page.evaluate(() => {
    const solid = document.createElement("canvas"); solid.width = 100; solid.height = 100;
    const solidContext = solid.getContext("2d")!; solidContext.fillStyle = "#000000"; solidContext.fillRect(0, 0, 100, 100);
    const stripe = document.createElement("canvas"); stripe.width = 4; stripe.height = 1;
    const stripeContext = stripe.getContext("2d")!; stripeContext.fillStyle = "#000000"; stripeContext.fillRect(0, 0, 1, 1); stripeContext.fillStyle = "#ffffff"; stripeContext.fillRect(1, 0, 1, 1); stripeContext.fillStyle = "#000000"; stripeContext.fillRect(2, 0, 1, 1); stripeContext.fillStyle = "#ffffff"; stripeContext.fillRect(3, 0, 1, 1);
    return [solid.toDataURL("image/png").split(",")[1], stripe.toDataURL("image/png").split(",")[1]];
  });
  await page.close();
  await fs.writeFile(basePath, Buffer.from(base, "base64"));
  await fs.writeFile(texturePath, Buffer.from(texture, "base64"));
});

async function ready(page: Page, slug: string) { await gotoTool(page, slug); }
async function upload(page: Page, file: string) {
  const input = page.locator('input[type="file"][data-upload-ready="true"]').first();
  await expect(input).toBeAttached({ timeout: 30_000 });
  await input.setInputFiles(file);
}
async function exportResult(page: Page, action: string) {
  await page.getByRole("button", { name: action, exact: true }).click();
  await expect(page.getByTestId("result-download")).toBeVisible({ timeout: 30_000 });
  const [download] = await Promise.all([page.waitForEvent("download"), page.getByTestId("result-download").click()]);
  const output = path.join(OUT, download.suggestedFilename());
  await download.saveAs(output);
  expect((await fs.stat(output)).size).toBeGreaterThan(0);
  return output;
}
async function imageStats(bytes: Uint8Array) {
  return await import("sharp").then(async ({ default: sharp }) => {
    const { data, info } = await sharp(bytes).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    let changed = 0;
    for (let i = 0; i < data.length; i += 4) if (data[i] || data[i + 1] || data[i + 2]) changed++;
    return { width: info.width, height: info.height, changed };
  });
}

test("watermark tiler creates a changed PNG at the original dimensions", async ({ page }) => {
  await ready(page, "image-watermark-tiler"); await upload(page, basePath);
  await page.getByLabel("Watermark text").fill("QUBE");
  await page.getByLabel("Opacity").fill("100");
  await page.getByLabel("Horizontal spacing").fill("60");
  await page.getByLabel("Vertical spacing").fill("60");
  const output = await exportResult(page, "Apply tiled watermark");
  const stats = await imageStats(await fs.readFile(output));
  expect(stats.width).toBe(100); expect(stats.height).toBe(100); expect(stats.changed).toBeGreaterThan(0);
});

test("texture analyzer reports the measured luminance distribution", async ({ page }) => {
  await ready(page, "image-texture-analyzer"); await upload(page, texturePath);
  const output = await exportResult(page, "Analyze image texture"), csv = await fs.readFile(output, "utf8");
  expect(csv).toContain('"entropyBitsPerPixel","1.0000"');
  expect(csv).toContain('"meanLocalContrast8Bit","255.00"');
  expect(csv).toContain('"edgeDensityPercent","100.00"');
  expect(csv).toContain("fully transparent samples are treated as black");
});

test("column formatter aligns rows using the selected separator", async ({ page }) => {
  await ready(page, "text-column-formatter");
  await page.getByLabel("Input text").fill("a|one\nlonger|two");
  await page.getByLabel("Column separator").fill("|");
  const output = await exportResult(page, "Format columns"), text = await fs.readFile(output, "utf8");
  expect(text).toContain("a"); expect(text).toContain("longer  two");
  expect(text.split("\n")).toHaveLength(2);
});

test("outline generator preserves explicit Markdown heading hierarchy", async ({ page }) => {
  await ready(page, "text-outline-generator");
  await page.getByLabel("Input text").fill("# Guide\n## Setup\n### Requirements\n## Usage");
  const output = await exportResult(page, "Generate outline"), text = await fs.readFile(output, "utf8");
  expect(text).toBe("- Guide\n  - Setup\n    - Requirements\n  - Usage");
});

test("sentence splitter emits locale-aware numbered sentences", async ({ page }) => {
  await ready(page, "text-sentence-splitter");
  await page.getByLabel("Input text").fill("One. Two!");
  await page.getByLabel("Number sentences").check();
  const output = await exportResult(page, "Split sentences"), text = await fs.readFile(output, "utf8");
  expect(text).toBe("1. One.\n2. Two!");
});

test("keyword analyzer reports exact unigram counts and density", async ({ page }) => {
  await ready(page, "text-keyword-density");
  await page.getByLabel("Input text").fill("cat cat dog");
  await page.getByLabel("Stop words (one per line)").fill("");
  const output = await exportResult(page, "Analyze keyword density"), csv = await fs.readFile(output, "utf8");
  expect(csv).toContain('"cat","2","66.6667%"');
  expect(csv).toContain('"dog","1","33.3333%"');
});

test("placeholder extractor counts repeated tokens without evaluating them", async ({ page }) => {
  await ready(page, "text-placeholder-extractor");
  await page.getByLabel("Input text").fill("{{name}} ${account} {field} {{name}}");
  const output = await exportResult(page, "Extract placeholders"), csv = await fs.readFile(output, "utf8");
  expect(csv).toContain('"name","2"'); expect(csv).toContain('"account","1"'); expect(csv).toContain('"field","1"');
});

test("Markdown formatter preserves escaped pipes and valid alignment", async ({ page }) => {
  await ready(page, "text-markdown-table-formatter");
  await page.getByLabel("Markdown table").fill("| Name | Note |\n| --- | :---: |\n| Ada | x\\|y |");
  const output = await exportResult(page, "Format Markdown table"), text = await fs.readFile(output, "utf8");
  expect(text).toMatch(/:-+:/); expect(text).toContain("x\\|y");
  expect(text.split("\n")).toHaveLength(3);
});

test("list comparator reports common values and duplicate counts", async ({ page }) => {
  await ready(page, "text-list-comparator");
  await page.getByLabel("List A").fill("A\nA\nB"); await page.getByLabel("List B").fill("a\nC");
  const output = await exportResult(page, "Compare lists"), csv = await fs.readFile(output, "utf8");
  expect(csv).toContain('"A","common","2","1"');
  expect(csv).toContain('"B","unique to list A","1","0"');
  expect(csv).toContain('"C","unique to list B","0","1"');
});

test("batch replacement applies ordered literal and regex rules", async ({ page }) => {
  await ready(page, "text-find-replace-batch");
  await page.getByLabel("Input text").fill("foo FOO bar");
  await page.getByLabel("Rule 1 pattern").fill("foo"); await page.getByLabel("Rule 1 replacement").fill("x");
  await page.getByLabel("Rule 1 Literal").uncheck(); await page.getByLabel("Rule 1 Ignore case").check();
  const output = await exportResult(page, "Apply ordered replacements"), text = await fs.readFile(output, "utf8");
  expect(text).toBe("x x bar");
});

test("batch regex rejects invalid patterns with a useful error", async ({ page }) => {
  await ready(page, "text-find-replace-batch");
  await page.getByLabel("Input text").fill("sample text");
  await page.getByLabel("Rule 1 pattern").fill("["); await page.getByLabel("Rule 1 Literal").uncheck();
  await page.getByRole("button", { name: "Apply ordered replacements" }).click();
  await expect(page.getByRole("status")).toContainText(/regular expression|character class/i);
  await expect(page.getByLabel("Input text")).toBeEnabled();
});

test("pathological batch regex remains cancellable and terminates its worker", async ({ page }) => {
  await page.addInitScript(() => {
    const stats = { created: 0, terminated: 0 };
    (window as any).__regexStats = stats;
    const OriginalWorker = window.Worker;
    window.Worker = new Proxy(OriginalWorker, { construct(target, args, newTarget) {
      const worker = Reflect.construct(target, args, newTarget) as Worker; stats.created++;
      const terminate = worker.terminate.bind(worker); worker.terminate = () => { stats.terminated++; terminate(); };
      return worker;
    } });
  });
  await ready(page, "text-find-replace-batch");
  await page.getByLabel("Input text").fill(`${"a".repeat(40_000)}!`);
  await page.getByLabel("Rule 1 pattern").fill("^(a+)+$"); await page.getByLabel("Rule 1 Literal").uncheck();
  await page.getByRole("button", { name: "Apply ordered replacements" }).click();
  const cancel = page.getByRole("button", { name: "Cancel processing" });
  await expect(cancel).toBeEnabled({ timeout: 3000 }); await cancel.click();
  await expect(page.getByRole("status")).toContainText("cancelled");
  const stats = await page.evaluate(() => (window as any).__regexStats as { created: number; terminated: number });
  expect(stats.created).toBeGreaterThan(0); expect(stats.terminated).toBe(stats.created);
});

test("Batch 3 tool routes expose metadata and fit a phone viewport", async ({ page }) => {
  const slugs = ["image-watermark-tiler", "image-texture-analyzer", "text-column-formatter", "text-outline-generator", "text-sentence-splitter", "text-keyword-density", "text-placeholder-extractor", "text-markdown-table-formatter", "text-list-comparator", "text-find-replace-batch"];
  await page.setViewportSize({ width: 390, height: 844 });
  for (const slug of slugs) {
    await ready(page, slug); await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", new RegExp(slug));
    const bounds = await page.evaluate(() => ({ width: document.documentElement.clientWidth, scroll: document.documentElement.scrollWidth }));
    expect(bounds.scroll).toBeLessThanOrEqual(bounds.width + 1);
  }
});
