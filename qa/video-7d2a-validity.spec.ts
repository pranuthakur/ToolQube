import { expect, type Page } from "@playwright/test";
import { join } from "node:path";
import { test } from "./phase6b5";
import { click } from "./media-6b6";
import { defaultSegmentEnd } from "../src/lib/video-segment";

const FIX = join(__dirname, "..", "qa", "media-fixtures");
const MP4 = join(FIX, "landscape-av.mp4");
const WEBM = join(__dirname, "media-fixtures-7d2a", "segment-4000000.webm");

const TOOLS = [
  { slug: "video-trimmer", action: "Trim video" },
  { slug: "video-to-gif", action: "Convert to GIF" },
  { slug: "video-speed-changer", action: "Change speed" },
  { slug: "video-audio-extractor", action: "Extract audio" },
  { slug: "video-loop-maker", action: "Create loop" },
];

async function readSegment(page: Page) {
  return page.evaluate(() => {
    const v = document.querySelector('video[aria-label="Source video"]') as HTMLVideoElement | null;
    const inputs = [...document.querySelectorAll<HTMLInputElement>('input[type="number"]')];
    const end = inputs.find((i) => i.closest("label")?.textContent?.includes("End (seconds)"));
    const start = inputs.find((i) => i.closest("label")?.textContent?.includes("Start (seconds)"));
    const form = end?.form;
    return {
      sourceDuration: v ? v.duration : null,
      start: start ? start.value : null,
      end: end ? end.value : null,
      max: end ? end.max : null,
      step: end ? end.step : null,
      valid: end ? end.validity.valid : null,
      rangeOverflow: end ? end.validity.rangeOverflow : null,
      stepMismatch: end ? end.validity.stepMismatch : null,
      validationMessage: end ? end.validationMessage : null,
      formValid: form ? form.checkValidity() : null,
    };
  });
}

async function uploadReady(page: Page, file: string) {
  await page.locator('input[type="file"]').first().setInputFiles(file);
  await page.waitForFunction(() => {
    const v = document.querySelector('video[aria-label="Source video"]') as HTMLVideoElement | null;
    const end = [...document.querySelectorAll<HTMLInputElement>('input[type="number"]')].find((i) => i.closest("label")?.textContent?.includes("End (seconds)"));
    return v && isFinite(v.duration) && v.duration > 0 && end && end.value !== "";
  }, null, { timeout: 60000 });
}

test("HTML5 boundary: full-precision default is valid and the legacy upward value is rejected", async ({ page }) => {
  await page.setContent("<form><input id=\"e\" type=\"number\" step=\"any\"></form>");
  for (const duration of [3.977733, 3.070604, 3.999999, 3.999994, 4, 0.5, 59.9996, 0.0004]) {
    const result = await page.evaluate(({ d, fixed, legacy }) => {
      const input = document.getElementById("e") as HTMLInputElement;
      const measure = (value: string) => {
        input.max = String(d);
        input.value = value;
        return { valid: input.validity.valid, rangeOverflow: input.validity.rangeOverflow, stepMismatch: input.validity.stepMismatch, formValid: input.form ? input.form.checkValidity() : false };
      };
      return { fixed: measure(fixed), legacy: measure(legacy) };
    }, { d: duration, fixed: defaultSegmentEnd(duration), legacy: duration.toFixed(3) });
    expect(result.fixed.valid, `duration ${duration} fixed`).toBe(true);
    expect(result.fixed.rangeOverflow).toBe(false);
    expect(result.fixed.stepMismatch).toBe(false);
    expect(result.fixed.formValid).toBe(true);
    if (Number(duration.toFixed(3)) > duration) {
      expect(result.legacy.valid, `duration ${duration} legacy`).toBe(false);
      expect(result.legacy.rangeOverflow).toBe(true);
      expect(result.legacy.formValid).toBe(false);
    }
  }
});

test("five tools: full-precision defaults, manual valid, invalid rejection and reset", async ({ page, browserName, open }) => {
  const file = browserName === "webkit" ? WEBM : MP4;
  for (const tool of TOOLS) {
    await test.step(`${tool.slug} default and manual`, async () => {
      await open(tool.slug);
      await uploadReady(page, file);
      const initial = await readSegment(page);
      console.log(tool.slug, initial);
      expect(initial.start).toBe("0");
      expect(initial.sourceDuration).toBeGreaterThan(0);
      expect(initial.end).toBe(defaultSegmentEnd(initial.sourceDuration!));
      expect(Number(initial.end)).toBeLessThanOrEqual(initial.sourceDuration!);
      expect(initial.valid).toBe(true);
      expect(initial.rangeOverflow).toBe(false);
      expect(initial.stepMismatch).toBe(false);
      expect(initial.formValid).toBe(true);
      if (browserName !== "webkit") expect(initial.end).not.toBe(initial.sourceDuration!.toFixed(3));

      await click(page, "Reset");
      await uploadReady(page, file);
      await page.getByLabel("Start (seconds)").fill("0");
      // Firefox can report a much shorter duration for this fragmented MP4.
      const midpoint = (await readSegment(page)).sourceDuration! / 2;
      await page.getByLabel("End (seconds)").fill(String(midpoint));
      const manual = await readSegment(page);
      expect(Number(manual.end)).toBe(midpoint);
      expect(manual.valid).toBe(true);
      expect(manual.formValid).toBe(true);
      expect(Number(manual.end)).toBeLessThanOrEqual(manual.sourceDuration!);

      await click(page, "Reset");
      await uploadReady(page, file);
      const duration = (await readSegment(page)).sourceDuration!;
      await page.getByLabel("End (seconds)").fill(String(duration + 1));
      const invalid = await readSegment(page);
      expect(invalid.valid).toBe(false);
      expect(invalid.rangeOverflow).toBe(true);
      expect(invalid.formValid).toBe(false);
      expect(invalid.validationMessage).not.toBe("");
      await click(page, tool.action);
      await page.waitForTimeout(2500);
      await expect(page.getByTestId("result-download")).toHaveCount(0);
    });
  }
});
