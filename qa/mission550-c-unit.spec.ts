import { expect, test } from "@playwright/test";
import { fadeOpacity, elapsedStamp, frameDifference, luminanceStats, mixChannels, pixelationRegion, safeAreaGeometry, sharpenPixels } from "../src/lib/video-effects-550";
import { mortgage, mortgageCsv } from "../src/lib/calculators-550";

test("fade envelopes and timestamp labels follow the video timeline", () => {
  expect([0, .25, .5, 3.75, 4].map((time) => fadeOpacity(time, 4, .5, .5))).toEqual([1, .5, 0, .5, 1]);
  expect(elapsedStamp(1.205, 3599, "HH:MM:SS.mmm")).toBe("01:00:00.205");
  expect(elapsedStamp(3, 1.5, "Seconds (decimal)")).toBe("4.500 s");
});
test("channel mixer and sharpen apply known RGBA sample transformations", () => {
  const pixel = Uint8ClampedArray.of(60, 100, 160, 128);
  mixChannels(pixel, [[0, 0, 1], [0, 1, 0], [2, 0, 0]]);
  expect(Array.from(pixel)).toEqual([160, 100, 120, 128]);
  const data = new Uint8ClampedArray(36).fill(50);
  data.set([70, 70, 70, 255], 16);
  const output = new Uint8ClampedArray(36);
  sharpenPixels({ width: 3, height: 3, data, colorSpace: "srgb" }, { width: 3, height: 3, data: output, colorSpace: "srgb" }, .5);
  expect(Array.from(output.slice(16, 20))).toEqual([110, 110, 110, 255]);
});
test("pixelation region bounds and scene difference use exact pixel math", () => {
  const settings = { mode: "Rectangle", block: "8", x: "25", y: "25", w: "50", h: "50" };
  expect(pixelationRegion(settings, 320, 200)).toEqual({ left: 80, top: 50, width: 160, height: 100, block: 8 });
  expect(() => pixelationRegion({ ...settings, x: "80" }, 320, 200)).toThrow();
  expect(frameDifference(Uint8ClampedArray.of(0, 0, 0, 255), Uint8ClampedArray.of(255, 255, 255, 255))).toBe(1);
  expect(frameDifference(Uint8ClampedArray.of(15, 15, 15, 255), Uint8ClampedArray.of(15, 15, 15, 0))).toBe(0);
});
test("luminance percentiles and safe-area geometry use known frame values", () => {
  const rgba = Uint8ClampedArray.of(0, 0, 0, 255, 255, 255, 255, 255);
  expect(luminanceStats(rgba)).toEqual({ mean: 127.5, p10: 0, median: 0, p90: 255, shadowFraction: .5, highlightFraction: .5 });
  expect(safeAreaGeometry(1280, 720, 10, 5)).toEqual({ left: 128, top: 36, width: 1024, height: 648 });
  expect(() => safeAreaGeometry(1920, 1080, 51, 10)).toThrow();
});

test("mortgage agrees with independent payment reference and accounts for escrow", () => {
  const result = mortgage({ price: "125000", down: "25000", tax: "2400", insurance: "600", rate: "4", months: "360" });
  expect(result.regularPayment).toBe(47742);
  expect(result.totalMonthly).toBe(72742);
  expect(result.rows[0]).toMatchObject({ principal: 14409, interest: 33333 });
  expect(result.rows.at(-1)?.balance).toBe(0);
  expect(result.rows.reduce((sum, row) => sum + row.principal, 0)).toBe(10000000);
  expect(mortgageCsv(result)).toContain("1,144.09,333.33,477.42,200.00,50.00,727.42,99855.91");
});
test("mortgage handles cash purchase, zero interest and invalid down payments", () => {
  const inputs = { price: "1200", down: "0", tax: "", insurance: "", rate: "0", months: "12" };
  expect(mortgage(inputs).regularPayment).toBe(10000);
  expect(mortgage({ ...inputs, down: "1200" }).rows).toEqual([]);
  expect(() => mortgage({ ...inputs, down: "1200.01" })).toThrow();
});
