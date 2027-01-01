import { expect, test, type Locator, type Page } from "@playwright/test";
import { fx, fxc } from "./media-6b6";

const video = fxc("silent-landscape-3s-corrected.webm");
const audio = fx("quiet-loud-3s.wav");

async function open(page: Page, slug: string, source: string | string[]) {
  await page.goto("/tools/" + slug);
  await page.locator('input[type=file]').first().setInputFiles(source);
  return page.getByRole("spinbutton");
}

async function invalid(input: Locator, value: string) {
  await input.fill(value);
  await expect(input).toHaveAttribute("aria-invalid", "true");
  await expect(input).toHaveAccessibleDescription(/.+/);
}

async function submit(page: Page, name: string) {
  await page.getByRole("button", { name, exact: true }).click();
  await expect(page.getByTestId("result-download").first()).toBeVisible({ timeout: 25000 });
}

test("GIF recommendation respects short clips and corrects invalid settings on request", async ({ page }) => {
  const fields = await open(page, "video-to-gif", video);
  await expect(page.getByText(/try up to 3 seconds/)).toBeVisible();
  await invalid(fields.nth(1), "3.001");
  await invalid(fields.nth(2), "641");
  await invalid(fields.nth(3), "0");
  await page.getByRole("button", { name: "Use recommended settings" }).click();
  await expect(fields.nth(1)).toHaveValue("3");
  await expect(page.locator('[aria-invalid=true]')).toHaveCount(0);
  await submit(page, "Convert to GIF");
  await page.getByRole("button", { name: "Reset", exact: true }).first().click();
  await expect(fields).toHaveCount(0);
});

for (const kind of ["video", "audio"]) {
  test(kind + " trim rejects invalid ranges, clears errors on correction and exports", async ({ page }) => {
    const fields = await open(page, kind + "-trimmer", kind === "video" ? video : audio);
    await invalid(fields.first(), "-1");
    await invalid(fields.first(), "");
    await fields.first().fill("1");
    for (const value of ["1", "0.5", "4"]) await invalid(fields.nth(1), value);
    await fields.nth(1).fill("2.125");
    await expect(page.getByText(/Selected: 1.125 s/)).toBeVisible();
    await expect(page.locator('[aria-invalid=true]')).toHaveCount(0);
    await submit(page, kind === "video" ? "Trim video" : "Generate WAV");
  });
}

test("replacement resets a stale error and retains fractional video precision", async ({ page }) => {
  const fields = await open(page, "video-loop-maker", video);
  await invalid(fields.nth(2), "1.5");
  await page.locator("input[type=file]").first().setInputFiles("qa/media-fixtures-7d2a/segment-3977733.webm");
  await expect(page.getByText("segment-3977733.webm", { exact: true }).first()).toBeVisible();
  const player = page.getByLabel("Source video");
  await expect.poll(() => player.evaluate(e => (e as HTMLVideoElement).duration)).toBeGreaterThan(3.9);
  const duration = await player.evaluate(e => (e as HTMLVideoElement).duration);
  await expect(fields.nth(1)).toHaveValue(String(duration));
  await expect(fields.nth(2)).toHaveValue("3");
  expect(await fields.nth(1).evaluate(e => (e as HTMLInputElement).validity.valid)).toBeTruthy();
});

test("audio fades fit together and compressor fields can be cleared", async ({ page }) => {
  const fields = await open(page, "audio-fade-in-out", audio);
  await invalid(fields.nth(1), "2.5");
  await fields.nth(1).fill("1");
  await submit(page, "Generate WAV");
  await open(page, "audio-compressor", audio);
  await invalid(fields.first(), "");
  await fields.first().fill("-20");
  await submit(page, "Compress audio");
});

test("split points outside the recording no longer silently disappear", async ({ page }) => {
  await open(page, "audio-splitter", audio);
  const points = page.getByLabel(/Split points/);
  await invalid(points, "1, 90");
  await points.fill("1, 2");
  await expect(points).not.toHaveAttribute("aria-invalid", "true");
  await open(page, "video-splitter", video);
  const times = page.getByLabel(/Split timestamps/);
  await invalid(times, "0.1");
  await times.fill("1, 2");
  await expect(times).not.toHaveAttribute("aria-invalid", "true");
  await submit(page, "Split video");
});

test("merge durations and even output sizes", async ({ page }) => {
  const fields = await open(page, "video-merger", [video, fxc("silent-landscape-corrected.webm")]);
  await expect(page.getByText(/Combined duration/)).toBeVisible();
  await invalid(fields.first(), "321");
  await fields.first().fill("320");
  await fields.nth(1).fill("180");
  await page.getByLabel("Export without audio").check();
  await submit(page, "Merge clips");
});

test("silent video gives recovery guidance during extraction", async ({ page }) => {
  await open(page, "video-audio-extractor", video);
  await page.getByRole("button", { name: "Extract audio", exact: true }).click();
  await expect(page.getByText(/No audio track was captured/)).toBeVisible();
});

test("unavailable recording has an explanation", async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(window, "MediaRecorder", { value: undefined }));
  await open(page, "video-audio-extractor", video);
  await expect(page.getByText(/cannot capture audio from video/)).toBeVisible();
});

test("speed estimates follow settings and silence guidance remains optional", async ({ page }) => {
  await open(page, "video-speed-changer", video);
  await page.getByRole("combobox", { name: "Speed", exact: true }).selectOption("2");
  await expect(page.getByText(/Expected output: ≈ 1.5 s/)).toBeVisible();
  await submit(page, "Change speed");
  const fields = await open(page, "audio-silence-remover", fx("bursts-4s.wav"));
  await fields.nth(1).fill("5");
  await expect(page.getByText(/Minimum silence exceeds/)).toBeVisible();
  expect(await fields.nth(1).evaluate(e => (e as HTMLInputElement).validity.valid)).toBeTruthy();
  await fields.nth(1).fill("0.2");
  await submit(page, "Remove silence");
});
