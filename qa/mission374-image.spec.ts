import { expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const workerSource = readFileSync("public/mission374-image-worker.js", "utf8");
function run(operation: string, width: number, height: number, values: number[], options: Record<string, unknown> = {}, other?: number[]) {
  let result: any;
  const scope: any = { self: { postMessage: (message: any) => { result = message; }, onmessage: null }, Uint8ClampedArray, Math, Number, Error };
  vm.runInNewContext(workerSource, scope);
  scope.self.onmessage({ data: { id: 1, operation, width, height, data: new Uint8ClampedArray(values), other: other ? new Uint8ClampedArray(other) : undefined, options } });
  return result;
}

test("gradient worker creates a spatial mask and multiplies source alpha", () => {
  const source = Array(4).fill([90, 40, 10, 255]).flat();
  const result = run("gradient", 4, 1, source, { mode: "linear", angle: 0, transition: 1 });
  expect([...result.mask].filter((_: number, index: number) => index % 4 === 0)).toEqual([0, 85, 170, 255]);
  expect([...result.masked].filter((_: number, index: number) => index % 4 === 3)).toEqual([0, 85, 170, 255]);
  expect([...result.masked].filter((_: number, index: number) => index % 4 === 0)).toEqual([90, 90, 90, 90]);
});

test("alpha conversion preserves tagged pixel data and handles zero alpha", () => {
  const pixels = [200, 100, 50, 128, 240, 1, 9, 0];
  const premult = run("alpha", 2, 1, pixels, { from: "straight", to: "premultiplied" });
  expect([...premult.data]).toEqual([100, 50, 25, 128, 0, 0, 0, 0]);
  const straight = run("alpha", 2, 1, [...premult.data], { from: "premultiplied", to: "straight" });
  expect([...straight.data]).toEqual([199, 100, 50, 128, 0, 0, 0, 0]);
  expect([...premult.preview]).toEqual([...straight.data]);
});

test("alignment estimates and applies translation, and rejects mismatched pixel buffers", () => {
  const width = 8, height = 4;
  const first: number[] = [];
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) { const value = ((x * 53 + y * 29) % 220) + 20; first.push(value, value, value, 255); }
  const shifted = new Array(width * height * 4).fill(0);
  for (let y = 0; y < height; y++) for (let x = 1; x < width; x++) shifted.splice((y * width + x) * 4, 4, ...first.slice((y * width + x - 1) * 4, (y * width + x) * 4));
  const result = run("align", width, height, first, { maxShift: 3 }, shifted);
  expect(result.stats.estimatedTranslationX).toBe(-1);
  expect(result.stats.appliedTranslationX).toBe(-1);
  expect(result.aligned.length).toBe(width * height * 4);
  expect(result.stats.comparedPixels).toBeGreaterThan(0);
  expect(run("align", width, height, first, {}, [0]).error).toMatch(/equal pixel dimensions/);
});

test("image worker rejects dimensions beyond its pixel cap", () => {
  expect(run("gradient", 2001, 2000, []).error).toMatch(/4 megapixels/);
});
