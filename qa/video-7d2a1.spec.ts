import { expect } from "@playwright/test";
import { writeFileSync } from "node:fs";
import { test } from "./phase6b5";
import { click, downloadBytes, fx, fxc, probeMedia } from "./media-6b6";

type Segment = { start?: number; end?: number; count?: number; silent?: boolean; marker?: boolean };
const trims: Segment[] = [
  {}, {}, { start: 0.625, end: 2.375, marker: true }, { start: 2.125 }, { silent: true },
  {}, {}, { end: 0.5 }, { end: 2 }, { start: 1.25, end: 2.75 },
];
const loops: Segment[] = [
  {}, {}, { count: 2, end: 1.5, marker: true }, { count: 3, end: 1.5, marker: true },
  { silent: true, count: 4, start: 0.5, end: 1.5 },
  {}, {}, { count: 2 }, { start: 0.75, end: 2.25, count: 4 }, { count: 2, silent: true },
];

for (const [slug, cases, action] of [
  ["video-trimmer", trims, "Trim video"],
  ["video-loop-maker", loops, "Create loop"],
] as const) {
  for (const [index, segment] of cases.entries()) {
    test(`${slug} capture ${String(index + 1).padStart(2, "0")} ${JSON.stringify(segment)}`, async ({ page, open, browserName }, info) => {
      await open(slug);
      // Firefox exposes only the first fragment of the original MediaRecorder MP4.
      const source = segment.silent ? fxc("silent-landscape-corrected.webm")
        : segment.marker || browserName === "firefox" ? fxc("marker-audio-6b9c2.webm")
        : fx("landscape-av.mp4");
      await page.locator('input[type="file"]').first().setInputFiles(source);
      const end = page.getByLabel("End (seconds)");
      await expect(end).toBeVisible();
      const duration = Number(await end.getAttribute("max"));
      expect(duration).toBeGreaterThan(3.9);
      expect(await end.inputValue()).toBe(String(duration));
      expect(await end.evaluate((el: HTMLInputElement) => el.form?.checkValidity())).toBe(true);
      if (segment.start !== undefined) await page.getByLabel("Start (seconds)").fill(String(segment.start));
      if (segment.end !== undefined) await end.fill(String(segment.end));
      if (segment.count) await page.getByLabel(/Repetitions/).fill(String(segment.count));
      const count = slug === "video-trimmer" ? 1 : segment.count ?? 3;
      const start = segment.start ?? 0, stop = segment.end ?? duration;
      const expected = (stop - start) * count;
      const t0 = Date.now();
      const input = { slug, index: index + 1, browserName, source, start, stop, count, expected, silent: !!segment.silent };
      console.log("Begin", JSON.stringify(input));
      await click(page, action);
      const result = page.getByTestId("result-download");
      await expect(result.or(page.getByRole("alert").filter({ hasText: /.+/ })).first()).toBeVisible({ timeout: 35000 });
      const ms = Date.now() - t0;
      await expect(result, (await page.getByRole("alert").allTextContents()).join(" ")).toBeVisible();
      const { bytes, name } = await downloadBytes(page);
      writeFileSync(info.outputPath(name), bytes);
      const decoded = await probeMedia(page, bytes, name.endsWith(".mp4") ? "video/mp4" : "video/webm");
      console.log("Export", JSON.stringify({ ...input, ms, name, decoded }));
      expect(decoded).toMatchObject({ tag: "video", width: 320, height: 180, audioTracks: segment.silent ? 0 : 1 });
      expect(Math.abs(Number(decoded.duration) - expected)).toBeLessThanOrEqual(count === 1 ? 0.15 : 0.2);
      if (segment.marker && count > 1) {
        // The source's red square moves at 68 px/s. A plausible container
        // duration alone did not catch frames leaking across the 1.5s cut.
        const markers = await page.evaluate(async ({ data, type }) => {
          const v = document.createElement("video"), c = document.createElement("canvas");
          c.width = 320; c.height = 180;
          const ctx = c.getContext("2d", { willReadFrequently: true })!;
          const values: number[] = [];
          const url = URL.createObjectURL(new Blob([Uint8Array.from(atob(data), x => x.charCodeAt(0))], { type }));
          try {
            v.muted = true; v.playbackRate = 0.5; v.src = url;
            await new Promise<void>((resolve, reject) => {
              v.onended = () => resolve();
              v.onerror = () => reject(Error("Loop decode failed"));
              const frame = () => {
                ctx.drawImage(v, 0, 0);
                const p = ctx.getImageData(0, 70, 320, 40).data;
                let sum = 0, n = 0;
                for (let i = 0; i < p.length; i += 4) {
                  if (p[i] > 175 && p[i] > 1.8 * p[i+1] && p[i] > 1.8 * p[i+2]) {
                    n++; sum += (i / 4) % 320;
                  }
                }
                values.push(n > 250 ? (sum / n - 23.5) / 68 : NaN);
                v.requestVideoFrameCallback(frame);
              };
              v.requestVideoFrameCallback(frame);
              v.play().catch(reject);
            });
            return values;
          } finally { v.pause(); URL.revokeObjectURL(url); }
        }, { data: bytes.toString("base64"), type: name.endsWith(".mp4") ? "video/mp4" : "video/webm" });
        expect(markers.length).toBeGreaterThan(expected * 8);
        expect(Math.max(...markers)).toBeLessThan(1.55);
        expect(markers.filter((m, i) => i && markers[i-1] - m > 0.75)).toHaveLength(count - 1);
      }
    });
  }

  test(`${slug} reset cancels recording and replacement clears the old segment`, async ({ page, open }) => {
    await open(slug);
    const upload = page.locator('input[type="file"]').first();
    await upload.setInputFiles(fxc("marker-audio-6b9c2.webm"));
    await page.getByLabel("End (seconds)").fill("3.5");
    await click(page, action);
    await expect(page.getByText(/Capturing/).first()).toBeVisible();
    await click(page, "Cancel");
    await expect(page.getByLabel("End (seconds)")).toHaveCount(0);
    await upload.setInputFiles(fxc("silent-landscape-3s-corrected.webm"));
    await expect(page.getByLabel("End (seconds)")).toHaveValue(/^3(?:\.0\d*)?$/);
    await expect(page.getByTestId("result-download")).toHaveCount(0);
  });
}
