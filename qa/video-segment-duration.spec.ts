import { expect, test } from "@playwright/test";
import { defaultSegmentEnd } from "../src/lib/video-segment";

const CASES = [
  3.977733, 3.999999, 3.999994, 3.999995, 4, 0.5, 3.113396, 4.074146,
  59.9996, 0.0004, 1.005, 123.456789, 3600, 0.30000000000000004, 0.1 + 0.2,
];

test("default end uses full precision and never exceeds the media duration", () => {
  for (const duration of CASES) {
    const end = defaultSegmentEnd(duration);
    expect(end, `duration ${duration}`).toBe(String(duration));
    expect(Number(end)).toBeLessThanOrEqual(duration);
    expect(Number(end)).toBeCloseTo(duration, 12);
  }
});

test("the legacy toFixed(3) default is invalid only when it rounds upward", () => {
  const upward = [3.977733, 3.999999, 3.070604, 0.0337];
  const downward = [3.999494, 3.113396, 4.074146, 4, 0.5];
  for (const duration of upward) {
    const old = duration.toFixed(3);
    expect(Number(old), `duration ${duration}`).toBeGreaterThan(duration);
    expect(defaultSegmentEnd(duration)).not.toBe(old);
    expect(Number(defaultSegmentEnd(duration))).toBeLessThanOrEqual(duration);
  }
  for (const duration of downward) {
    expect(Number(duration.toFixed(3)), `duration ${duration}`).toBeLessThanOrEqual(duration);
    expect(defaultSegmentEnd(duration)).toBe(String(duration));
  }
});

test("HTML5 accepts the helper default and rejects the legacy upward-rounded value", async ({ page }) => {
  await page.setContent("<form><input id=\"e\" type=\"number\" step=\"any\"></form>");
  const cases = [...new Set([...CASES, 3.977733, 3.070604, 0.0337])].map((duration) => ({
    duration,
    fixed: defaultSegmentEnd(duration),
    legacy: duration.toFixed(3),
  }));
  for (const { duration, fixed, legacy } of cases) {
    const result = await page.evaluate(({ d, fixed, legacy }) => {
      const input = document.getElementById("e") as HTMLInputElement;
      const measure = (value: string) => {
        input.max = String(d);
        input.value = value;
        return {
          value,
          valid: input.validity.valid,
          rangeOverflow: input.validity.rangeOverflow,
          stepMismatch: input.validity.stepMismatch,
          valueMissing: input.validity.valueMissing,
          formValid: input.form ? input.form.checkValidity() : false,
          message: input.validationMessage,
        };
      };
      return { fixed: measure(fixed), legacy: measure(legacy) };
    }, { d: duration, fixed, legacy });
    expect(result.fixed.valid, `duration ${duration} fixed`).toBe(true);
    expect(result.fixed.rangeOverflow, `duration ${duration} rangeOverflow`).toBe(false);
    expect(result.fixed.stepMismatch, `duration ${duration} stepMismatch`).toBe(false);
    expect(result.fixed.formValid, `duration ${duration} form`).toBe(true);
    if (Number(legacy) > duration) {
      expect(result.legacy.valid, `duration ${duration} legacy`).toBe(false);
      expect(result.legacy.rangeOverflow).toBe(true);
      expect(result.legacy.formValid).toBe(false);
    }
  }
});

test("non-finite or unavailable metadata initializes a blank end (full duration)", () => {
  expect(defaultSegmentEnd(NaN)).toBe("");
  expect(defaultSegmentEnd(Infinity)).toBe("");
  expect(defaultSegmentEnd(-Infinity)).toBe("");
  expect(defaultSegmentEnd(0)).toBe("");
  expect(defaultSegmentEnd(-1)).toBe("");
});