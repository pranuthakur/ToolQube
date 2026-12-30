// Phase 6B.6 — browser codec/capability matrix probe.
// Records what each engine can actually decode/encode so unsupported paths
// are documented as capability limits rather than counted as passes.
import { test, expect } from "@playwright/test";
import { readFileSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fx } from "./media-6b6";

const HERE = __dirname;
const OUT = join(HERE, "..", "audit-logs", "pre-release-phase-6b6");

test("media capability probe", async ({ page, browserName }) => {
  mkdirSync(OUT, { recursive: true });
  const report: Record<string, unknown> = { browser: browserName };

  await page.goto("about:blank");
  report.mediaRecorder = await page.evaluate(() => {
    if (typeof MediaRecorder === "undefined") return { supported: false };
    const candidates = [
      "video/mp4;codecs=avc1.42E01E", "video/mp4",
      "video/webm;codecs=vp9", "video/webm;codecs=vp8", "video/webm",
      "audio/webm;codecs=opus", "audio/webm", "audio/mp4",
    ];
    return { supported: true, mime: candidates.filter((m) => MediaRecorder.isTypeSupported(m)) };
  });
  report.canvasCapture = await page.evaluate(() =>
    typeof HTMLCanvasElement !== "undefined" && typeof HTMLCanvasElement.prototype.captureStream === "function");
  report.rvfc = await page.evaluate(() =>
    typeof HTMLVideoElement !== "undefined" && "requestVideoFrameCallback" in HTMLVideoElement.prototype);

  // Video fixture decode check.
  const videos: Record<string, unknown> = {};
  for (const name of ["landscape-av.webm", "landscape-av.mp4", "portrait-av.webm", "square-av.webm", "blackmix-av.webm", "silent-landscape.webm", "tone-as-video.webm"]) {
    const b64 = readFileSync(fx(name)).toString("base64");
    videos[name] = await page.evaluate(async ({ b64, name }) => {
      const raw = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
      const type = name.endsWith(".mp4") ? "video/mp4" : "video/webm";
      const url = URL.createObjectURL(new Blob([raw], { type }));
      try {
        for (const tag of ["video", "audio"] as const) {
          const el = document.createElement(tag);
          el.preload = "auto"; el.muted = true; el.src = url;
          const meta = await new Promise<Record<string, unknown>>((resolve) => {
            el.addEventListener("loadedmetadata", () => resolve({ ok: true }), { once: true });
            el.addEventListener("error", () => resolve({ ok: false }), { once: true });
            setTimeout(() => resolve({ ok: false, timeout: true }), 8000);
          });
          if (!meta.ok) continue;
          const v = el as HTMLVideoElement;
          URL.revokeObjectURL(url);
          return { ok: true, tag, duration: +el.duration.toFixed(3), width: v.videoWidth || 0, height: v.videoHeight || 0 };
        }
        return { ok: false };
      } finally { /* revoked on success */ }
    }, { b64, name });
  }
  report.videoDecode = videos;

  // Audio fixture decode via WebAudio.
  const audios: Record<string, unknown> = {};
  for (const name of ["stereo-44100.wav", "mono-22050.wav", "tone-3s.m4a", "tone-3s.webm", "rate8000-1s.wav"]) {
    const b64 = readFileSync(fx(name)).toString("base64");
    audios[name] = await page.evaluate(async (b64) => {
      try {
        const raw = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
        const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (!Ctx) return { ok: false, reason: "no AudioContext" };
        const ctx = new Ctx();
        try {
          const buf = await ctx.decodeAudioData(raw.buffer.slice(0));
          return { ok: true, duration: +buf.duration.toFixed(3), channels: buf.numberOfChannels, rate: buf.sampleRate };
        } finally { await ctx.close().catch(() => {}); }
      } catch (e) { return { ok: false, reason: e instanceof Error ? e.message : "decode failed" }; }
    }, b64);
  }
  report.audioDecode = audios;

  // GIF decode path used by tests.
  report.gifDecode = await page.evaluate(async () => {
    // minimal valid GIF89a 1x1
    const b64 = "R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7";
    const raw = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
    const blob = new Blob([raw], { type: "image/gif" });
    const out: Record<string, unknown> = {};
    try { const b = await createImageBitmap(blob); out.createImageBitmap = b.width + "x" + b.height; b.close(); }
    catch (e) { out.createImageBitmap = "fail: " + (e instanceof Error ? e.message : "err"); }
    try {
      const img = new Image();
      const u = URL.createObjectURL(blob);
      await new Promise<void>((res, rej) => { img.onload = () => res(); img.onerror = () => rej(new Error("img")); img.src = u; setTimeout(() => rej(new Error("timeout")), 5000); });
      out.imgElement = img.width + "x" + img.height;
      URL.revokeObjectURL(u);
    } catch (e) { out.imgElement = "fail: " + (e instanceof Error ? e.message : "err"); }
    return out;
  });

  writeFileSync(join(OUT, `codec-compatibility-${browserName}.json`), JSON.stringify(report, null, 2));
  await test.info().attach("capability", { body: JSON.stringify(report), contentType: "application/json" });
  expect(report.mediaRecorder).toBeTruthy();
});
