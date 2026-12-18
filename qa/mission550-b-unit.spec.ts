import { expect, test } from "@playwright/test";
import { estimateTempo, frequencySpectrum, transformAudio } from "../src/lib/audio-550";
import { videoSegments } from "../src/lib/video-550";

const signal = () => new AbortController().signal;
const ch = (...values: number[]) => Float32Array.from(values);

test("DC correction measures and removes each channel mean", async () => {
  const result = await transformAudio("dc", [ch(.4, .6), ch(-.2, -.4)], 8000, {}, signal());
  expect(result.original.means[0]).toBeCloseTo(.5);
  expect(result.original.means[1]).toBeCloseTo(-.3);
  expect(result.corrected.means.every((mean) => Math.abs(mean) < 1e-6)).toBe(true);
});
test("phase inversion affects just the chosen channel", async () => {
  const result = await transformAudio("phase", [ch(.25, -.5), ch(.125, .5)], 8000, { channel: "Second channel" }, signal());
  expect(Array.from(result.channels[0])).toEqual([.25, -.5]);
  expect(Array.from(result.channels[1])).toEqual([-.125, -.5]);
});
test("balance applies independent gain and protects peaks with a common factor", async () => {
  const result = await transformAudio("balance", [ch(.75), ch(.25)], 8000, { balance: "0", left: "12", right: "12" }, signal());
  expect(result.gain).toBeLessThan(1);
  expect(result.channels[0][0]).toBeCloseTo(1);
  expect(result.channels[1][0]).toBeCloseTo(1 / 3);
});
test("stereo width preserves mid and reports phase cancellation", async () => {
  const result = await transformAudio("width", [ch(.5, -.5), ch(-.5, .5)], 8000, { width: "150" }, signal());
  expect(result.channels[0][0]).toBe(.75);
  expect(Array.from(result.mono!)).toEqual([0, 0]);
  expect(result.correlation).toBe(-1);
});
test("echo reproduces the delays and feedback decay", async () => {
  const data = new Float32Array(240);
  data[0] = .5;
  const result = await transformAudio("echo", [data], 8000, { delay: "10", feedback: "50", wet: "100", tail: "true" }, signal());
  expect(result.channels[0][0]).toBe(0);
  expect(result.channels[0][80]).toBe(.5);
  expect(result.channels[0][160]).toBe(.25);
  expect(result.channels[0][240]).toBe(.125);
});
test("FFT locates a centered sine bin and reports its dBFS amplitude", () => {
  const input = Float32Array.from({ length: 4096 }, (_, i) => .5 * Math.sin(2 * Math.PI * 128 * i / 4096));
  const analysis = frequencySpectrum([input], 8192, 0, 4096, "Hann");
  expect(analysis.resolution).toBe(2);
  expect(analysis.peaks[0].hz).toBe(256);
  expect(analysis.peaks[0].dbfs).toBeCloseTo(-6.0206, 3);
});
test("tempo estimates 120 BPM from a synthetic rhythm and reports no silent estimate", async () => {
  const rate = 8000;
  const input = new Float32Array(rate * 8);
  for (let start = 2000; start < input.length; start += 4000) input.fill(.5, start, start + 80);
  const tempo = await estimateTempo([input], rate, 85, 160, signal());
  expect(tempo.bpm).toBe(120);
  const silent = await estimateTempo([new Float32Array(input.length)], rate, 60, 180, signal());
  expect(silent.bpm).toBeNull();
});
test("video split points preserve exact boundaries and reject tiny or reversed segments", () => {
  expect(videoSegments("1.25, 2.25", 4)).toEqual([{ start: 0, end: 1.25 }, { start: 1.25, end: 2.25 }, { start: 2.25, end: 4 }]);
  expect(() => videoSegments("1.4 1", 4)).toThrow();
  expect(() => videoSegments(".1", 4)).toThrow();
  expect(() => videoSegments("3.8", 4)).toThrow();
});
