// Video recorder stress harness. video-splitter records each segment through
// its own MediaRecorder inside one withVideoRecording session, so a three-way
// split produces three recorder passes ("restarts"). This spec verifies the
// recorder stays active and completes every pass when the main thread is
// stalled for VIDEO_STRESS_MS across the first frame/loop boundary, and that
// repeated controlled exports remain stable. Results are printed as JSON lines
// so they can be archived separately from the controlled-run summary.
import { expect, test, type Page } from "@playwright/test";
import { readFile } from "node:fs/promises";
import JSZip from "jszip";
import { gotoTool } from "./readiness";

const fixture = "qa/mission400-colors.webm";
const timestamps = "0.7,1.3"; // three segments, each >= 0.4 s on the ~2 s fixture
const stallMs = Math.max(0, Number(process.env.VIDEO_STRESS_MS ?? 130) || 0);
const controlledRuns = Math.max(1, Number(process.env.VIDEO_SPLITTER_RUNS ?? 30) || 1);

type RecorderEvent = { type: "start" | "stop"; at: number };
type StallRecord = { firedAt: number; duration: number };
type SplitSummary = {
  passes: number; restarts: number[]; window: number; wall: number; stall?: StallRecord;
};

declare global {
  interface Window { __recorderLog?: RecorderEvent[]; __stallRecord?: StallRecord; __splitRecorders?: MediaRecorder[] }
}

async function armRecorder(page: Page, stall: number) {
  await page.addInitScript(({ stallMs }) => {
    if (typeof MediaRecorder === "undefined") return;
    const w = window as unknown as {
      __recorderLog: RecorderEvent[]; __stallArmed: boolean; __stallRecord?: StallRecord;
    };
    w.__recorderLog = [];
    const recorders: MediaRecorder[] = [];
    window.__splitRecorders = recorders;
    const proto = MediaRecorder.prototype as unknown as {
      start: (this: MediaRecorder, ...args: unknown[]) => unknown;
      stop: (this: MediaRecorder, ...args: unknown[]) => unknown;
    };
    const start = proto.start, stop = proto.stop;
    proto.start = function (this: MediaRecorder, ...args: unknown[]) {
      recorders.push(this);
      w.__recorderLog.push({ type: "start", at: performance.now() });
      const result = start.apply(this, args);
      if (stallMs > 0 && !w.__stallArmed) {
        w.__stallArmed = true;
        requestAnimationFrame(() => {
          const firedAt = performance.now();
          const end = firedAt + stallMs;
          while (performance.now() < end) { /* intentional main-thread stall */ }
          w.__stallRecord = { firedAt, duration: performance.now() - firedAt };
        });
      }
      return result;
    };
    proto.stop = function (this: MediaRecorder, ...args: unknown[]) {
      w.__recorderLog.push({ type: "stop", at: performance.now() });
      return stop.apply(this, args);
    };
  }, { stallMs: stall });
}

async function runSplit(page: Page): Promise<{ summary: SplitSummary }> {
  await gotoTool(page, "video-splitter");
  await page.locator('input[type="file"]').setInputFiles(fixture);
  await expect(page.getByText("mission400-colors.webm", { exact: true })).toBeVisible();
  await page.getByLabel("Split timestamps (seconds)").fill(timestamps);
  const wallStart = Date.now();
  await page.getByRole("button", { name: "Split video", exact: true }).click();
  // Three segment downloads plus the ZIP archive.
  await expect(page.getByTestId("result-download")).toHaveCount(4, { timeout: 90_000 });
  const wall = (Date.now() - wallStart) / 1000;
  const [log, stall] = await page.evaluate(() => [window.__recorderLog ?? [], window.__stallRecord] as const);
  const starts = log.filter((event) => event.type === "start");
  const first = starts[0]?.at ?? 0;
  const last = log.at(-1)?.at ?? first;
  return { summary: {
    passes: starts.length,
    restarts: starts.slice(1).map((event) => +(event.at - first).toFixed(6)),
    window: +((last - first) / 1000).toFixed(6),
    wall: +wall.toFixed(4),
    ...(stall ? { stall: { firedAt: +stall.firedAt.toFixed(3), duration: +stall.duration.toFixed(3) } } : {}),
  } };
}

async function expectHealthyResult(page: Page, summary: SplitSummary) {
  expect(summary.passes, "recorder must run one pass per segment").toBe(3);
  await expect(page.locator('[role="alert"]:not(#__next-route-announcer__)')).toHaveCount(0);
  // Firefox can crash resolving a regex label across the whole results page.
  const previews = page.locator('video[aria-label$=" preview"]');
  await expect(previews).toHaveCount(3);
  const durations: number[] = [];
  for (let i = 0; i < 3; i++) {
    const preview = previews.nth(i);
    await expect(preview).toHaveAttribute("aria-label", `video-segment-${i + 1} preview`);
    durations.push(await preview.evaluate((v: HTMLVideoElement) => v.duration));
  }
  console.log("durations", JSON.stringify(durations));
  expect(durations).toHaveLength(3);
  for (const duration of durations) {
    expect(Number.isFinite(duration)).toBe(true);
    expect(duration).toBeGreaterThan(0.3);
    expect(duration).toBeLessThan(1.5);
  }
  expect(durations.reduce((sum, duration) => sum + duration, 0)).toBeGreaterThan(1.5);
  expect(durations.reduce((sum, duration) => sum + duration, 0)).toBeLessThan(2.6);
  const cleanup = await page.evaluate(() => window.__splitRecorders?.map((recorder) =>
    recorder.state === "inactive" && recorder.stream.getTracks().every((track) => track.readyState === "ended")));
  expect(cleanup).toEqual([true, true, true]);
  const [zip] = await Promise.all([
    page.waitForEvent("download"),
    page.getByTestId("result-download").nth(3).click(),
  ]);
  const archive = await JSZip.loadAsync(await readFile(await zip.path()), { checkCRC32: true });
  const files = Object.keys(archive.files).sort();
  expect(files).toHaveLength(3);
  for (const [index, name] of files.entries()) {
    expect(name).toMatch(new RegExp(`^video-segment-${index + 1}\\.(mp4|webm)$`));
    expect((await archive.files[name].async("uint8array")).length).toBeGreaterThan(0);
  }
}

test("video-splitter recorder survives a forced main-thread stall", async ({ page }) => {
  test.setTimeout(180_000);
  await armRecorder(page, stallMs);
  const { summary } = await runSplit(page);
  console.log("stress", JSON.stringify({ stallMs, ...summary }));
  if (stallMs > 0) expect(summary.stall?.duration).toBeGreaterThanOrEqual(stallMs);
  await expectHealthyResult(page, summary);
});

test("video-splitter controlled export loop stays stable", async ({ page }) => {
  test.setTimeout(Math.max(300_000, controlledRuns * 25_000));
  await armRecorder(page, 0);
  const runs: SplitSummary[] = [];
  for (let index = 0; index < controlledRuns; index++) {
    const { summary } = await runSplit(page);
    runs.push(summary);
    console.log("controlled", index + 1, JSON.stringify(summary));
    await expectHealthyResult(page, summary);
  }
  const windows = runs.map((run) => run.window);
  console.log("controlled-summary", JSON.stringify({
    runs: runs.length,
    minWindow: Math.min(...windows),
    maxWindow: Math.max(...windows),
    meanWindow: windows.reduce((sum, value) => sum + value, 0) / windows.length,
  }));
});
