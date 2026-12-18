import { expect, test } from "@playwright/test";
import { gotoTool } from "./readiness";

test("video cancellation tears down the recorder, canvas stream, audio context and local URLs", async ({ page, baseURL }) => {
  const unexpected: string[] = [];
  page.on("request", (request) => {
    if (!/^https?:/.test(request.url())) return;
    if (new URL(request.url()).origin !== new URL(baseURL!).origin || request.method() !== "GET") unexpected.push(request.url());
  });
  await page.addInitScript(() => {
    const urls = new Set<string>();
    const tracks = new Set<MediaStreamTrack>();
    const contexts = new Set<AudioContext>();
    const create = URL.createObjectURL.bind(URL);
    const revoke = URL.revokeObjectURL.bind(URL);
    URL.createObjectURL = (blob) => { const result = create(blob); urls.add(result); return result; };
    URL.revokeObjectURL = (url) => { urls.delete(url); revoke(url); };
    const capture = HTMLCanvasElement.prototype.captureStream;
    HTMLCanvasElement.prototype.captureStream = function (rate?: number) {
      const stream = capture.call(this, rate);
      stream.getTracks().forEach((track) => tracks.add(track));
      return stream;
    };
    const destination = AudioContext.prototype.createMediaStreamDestination;
    AudioContext.prototype.createMediaStreamDestination = function () {
      contexts.add(this);
      const node = destination.call(this);
      node.stream.getTracks().forEach((track) => tracks.add(track));
      return node;
    };
    const recorders = new Set<MediaRecorder>();
    const start = MediaRecorder.prototype.start;
    MediaRecorder.prototype.start = function (interval?: number) { start.call(this, interval); recorders.add(this); };
    Reflect.set(window, "tq550Resources", () => ({
      urls: urls.size, activeTracks: [...tracks].filter((t) => t.readyState !== "ended").length,
      contexts: [...contexts].filter((c) => c.state !== "closed").length,
      recorders: [...recorders].filter((r) => r.state !== "inactive").length,
    }));
  });
  const resources = () => page.evaluate(() => Reflect.get(window, "tq550Resources")());
  await gotoTool(page, "video-fade-in-out");
  await page.locator('input[type="file"]').setInputFiles("qa/mission400-colors.webm");
  await expect(page.getByText("mission400-colors.webm", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Export faded video" }).click();
  await expect.poll(async () => (await resources()).recorders).toBe(1);
  await page.getByRole("button", { name: "Cancel", exact: true }).click();
  await expect.poll(resources).toEqual({ urls: 0, activeTracks: 0, contexts: 0, recorders: 0 });
  await expect(page.getByTestId("result-download")).toHaveCount(0);
  expect(unexpected).toEqual([]);
});
