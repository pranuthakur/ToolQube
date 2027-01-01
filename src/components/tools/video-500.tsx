"use client";

import { GuidedInput, InputGuidance, InlineValidationMessage, MediaDurationDisplay, SuccessFeedback, segment } from "./media-guidance";

import { useRef, useState } from "react";
import { UploadZone } from "@/components/upload-zone";
import { ResultCard } from "@/components/result-card";
import { downloadBlob } from "@/lib/utils";
import { mediaPlayerRef } from "@/lib/local-media";
import { createCanvas } from "@/lib/local-media";
import { inspectVideo, seekVideo, withLocalVideo } from "@/lib/local-video";
import {
  aspectCanvas, ASPECT_RATIOS, detectBlackFrames, exportVideoProcessed, extractVideoAudio,
  painterAspectRatio, painterBorderPadding, painterBrightnessContrast, painterBlur,
  painterFreezeFrame, painterImageWatermark, painterSaturation, painterTextWatermark,
  paddedDimensions, probeVideoBlob, supportedVideoMime, supportsVideoExport, VIDEO_EXPORT_MAX_SECONDS,
  type Align9, type AspectPreset, type FramePainter, type WatermarkPosition,
} from "@/lib/video-500";
import { encodeWavChannels } from "@/lib/audio-450";
import { defaultSegmentEnd } from "@/lib/video-segment";
import { Actions, Field, Output, Select, ToolError, useObjectUrl, useOperation } from "./expansion-shared";

const accept = { "video/mp4": [".mp4", ".m4v"], "video/webm": [".webm"], "video/ogg": [".ogv"] };
type Mode = "speed" | "mute" | "extract-audio" | "watermark" | "blackframes" | "brightness" | "saturation" | "blur" | "border" | "aspect" | "loop" | "freeze";
type Rect = { x: number; y: number; w: number; h: number };
type VideoOut = { blob: Blob; name: string; note?: string };

const SPEEDS = ["0.25", "0.5", "0.75", "1.5", "2", "4"];
const POSITIONS: WatermarkPosition[] = ["top-left", "top", "top-right", "left", "center", "right", "bottom-left", "bottom", "bottom-right"];
const ASPECTS: AspectPreset[] = ["original", "16:9", "9:16", "1:1", "4:5", "4:3"];
const ALIGNS: Align9[] = ["top-left", "top", "top-right", "left", "center", "right", "bottom-left", "bottom", "bottom-right"];

function VideoFxTool({ mode }: { mode: Mode }) {
  const [file, setFile] = useState<File | null>(null);
  const [meta, setMeta] = useState<{ duration: number; width: number; height: number } | null>(null);
  const [start, setStart] = useState("0");
  const [end, setEnd] = useState("");
  const [includeAudio, setIncludeAudio] = useState(mode !== "mute" && mode !== "freeze");
  const [progress, setProgress] = useState("");
  // mode-specific state
  const [rate, setRate] = useState("1.5");
  const [wmKind, setWmKind] = useState<"text" | "image">("text");
  const [wmText, setWmText] = useState("Sample Watermark");
  const [wmImage, setWmImage] = useState<ImageBitmap | null>(null);
  const [wmOpacity, setWmOpacity] = useState("0.7");
  const [wmSize, setWmSize] = useState("48");
  const [wmWidth, setWmWidth] = useState("20");
  const [wmPos, setWmPos] = useState<WatermarkPosition>("bottom-right");
  const [bright, setBright] = useState("1");
  const [contrast, setContrast] = useState("1");
  const [saturation, setSaturation] = useState("1");
  const [blurRadius, setBlurRadius] = useState("8");
  const [blurRegion, setBlurRegion] = useState<Rect | null>(null);
  const [padding, setPadding] = useState("40");
  const [border, setBorder] = useState("8");
  const [bgColor, setBgColor] = useState("#000000");
  const [borderColor, setBorderColor] = useState("#ffffff");
  const [aspect, setAspect] = useState<AspectPreset>("16:9");
  const [fitMode, setFitMode] = useState<"fit" | "fill">("fit");
  const [align, setAlign] = useState<Align9>("center");
  const [loopCount, setLoopCount] = useState("3");
  const [freezeTime, setFreezeTime] = useState("1");
  const [freezeDuration, setFreezeDuration] = useState("3");
  const [blackThreshold, setBlackThreshold] = useState("12");
  const output = useOperation<VideoOut>();
  const metaOp = useOperation<void>();
  const reportOp = useOperation<string>();
  const localUrl = useObjectUrl(file);
  const resultUrl = useObjectUrl(output.result?.blob ?? null);
  const drag = useRef<{ startX: number; startY: number } | null>(null);

  const duration = meta?.duration ?? 0;
  const range = segment(start, end, duration);
  const expected = range.length === undefined ? undefined : mode === "loop"
    ? range.length * Number(loopCount) : mode === "speed" ? range.length / Number(rate) : range.length;
  const rangeError = expected && expected > VIDEO_EXPORT_MAX_SECONDS
    ? "Output exceeds 60 seconds. Shorten the segment or adjust the settings." : "";
  const audioUnsupported = mode === "extract-audio" && (typeof MediaRecorder === "undefined" ||
    !["audio/webm;codecs=opus", "audio/webm", "audio/mp4"].some(type => MediaRecorder.isTypeSupported(type)) ||
    !("captureStream" in HTMLVideoElement.prototype));
  const mime = typeof MediaRecorder !== "undefined" ? supportedVideoMime() : null;
  const exportSupported = supportsVideoExport() && mode !== "extract-audio" && mode !== "blackframes";
  const isAnalysis = mode === "blackframes" || mode === "extract-audio";

  function reset() {
    output.reset(); metaOp.reset(); reportOp.reset();
    setFile(null); setMeta(null); setStart("0"); setEnd(""); setIncludeAudio(mode !== "mute" && mode !== "freeze");
    setRate("1.5"); setLoopCount("3"); setFreezeTime("1"); setFreezeDuration("3");
    setProgress(""); setBlurRegion(null); setWmImage((img) => { img?.close(); return null; });
  }

  function load(next: File) {
    reset(); setFile(next);
    void metaOp.run((signal) => withLocalVideo(next, signal, async (video) => {
      const info = inspectVideo(video, next);
      setMeta({ duration: info.durationSeconds, width: info.width, height: info.height });
      setEnd(defaultSegmentEnd(info.durationSeconds));
    }));
  }

  function bounds(): { start: number; end: number } {
    const s = Number(start);
    const e = end.trim() === "" ? duration : Number(end);
    if (!Number.isFinite(s) || !Number.isFinite(e) || s < 0 || e <= s) throw new Error("Enter a valid start before end.");
    if (e > duration + 0.05) throw new Error("End exceeds the video duration.");
    return { start: s, end: e };
  }

  /* blur region drag (normalized coords) */
  function containerPoint(event: React.PointerEvent) {
    const rect = (event.currentTarget as HTMLElement).getBoundingClientRect();
    return { x: Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width)), y: Math.min(1, Math.max(0, (event.clientY - rect.top) / rect.height)) };
  }
  function onPointerDown(event: React.PointerEvent) {
    if (mode !== "blur" || !meta) return;
    (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
    const p = containerPoint(event);
    drag.current = { startX: p.x, startY: p.y };
  }
  function onPointerMove(event: React.PointerEvent) {
    if (mode !== "blur" || !drag.current) return;
    const p = containerPoint(event);
    const x = Math.min(drag.current.startX, p.x), y = Math.min(drag.current.startY, p.y);
    const w = Math.abs(p.x - drag.current.startX), h = Math.abs(p.y - drag.current.startY);
    if (w > 0.01 && h > 0.01) setBlurRegion({ x, y, w, h });
  }
  function onPointerUp() { drag.current = null; }

  async function pickImage(list: File[]) {
    const next = list[0];
    if (!next) return;
    try {
      const bitmap = await createImageBitmap(next);
      setWmImage((old) => { old?.close(); return bitmap; });
    } catch { /* ignore undecodable images */ }
  }

  async function process() {
    if (!file) return;
    setProgress("");
    if (mode === "blackframes") {
      void reportOp.run((signal) => withLocalVideo(file, signal, async (video) => {
        const report = await detectBlackFrames(video, signal, { threshold: Number(blackThreshold) || 12 });
        const lines = [
          "Black frame analysis",
          "Duration: " + report.duration.toFixed(2) + " s · samples: " + report.samples + " · threshold luma < " + report.threshold,
          "Dark frames: " + report.darkFrames.length + " (" + Math.round(report.coverage * 100) + "% of samples)",
          "",
          ...report.darkFrames.slice(0, 100).map((f) => f.time.toFixed(2) + " s — luma " + f.luma),
          ...(report.darkFrames.length > 100 ? ["… and " + (report.darkFrames.length - 100) + " more"] : []),
        ];
        return lines.join("\n");
      }));
      return;
    }
    if (mode === "extract-audio") {
      void output.run((signal) => withLocalVideo(file, signal, async (video) => {
        const b = bounds();
        const result = await extractVideoAudio(video, signal, b.start, b.end);
        if (!result.hasAudio) throw new Error("No audio track was captured. Check that the video has audio or try another browser.");
        return { blob: result.blob, name: "video-audio.wav", note: "Extracted " + result.duration.toFixed(2) + " s of audio as 16-bit PCM WAV." } satisfies VideoOut;
      }));
      return;
    }
    void output.run((signal) => withLocalVideo(file, signal, async (video) => {
      const b = mode === "freeze" ? { start: 0, end: duration } : bounds();
      let paint: FramePainter = (ctx, v) => { ctx.drawImage(v, 0, 0, ctx.canvas.width, ctx.canvas.height); };
      const opts: Parameters<typeof exportVideoProcessed>[1] = {
        start: b.start, end: b.end,
        includeAudio: mode === "mute" || mode === "freeze" ? false : includeAudio,
        onProgress: (f, m) => setProgress(m + " " + Math.round(f * 100) + "%"),
      };
      let note = "";
      const ext = mime?.includes("mp4") ? "mp4" : "webm";

      if (mode === "speed") {
        const r = Number(rate);
        opts.playbackRate = r;
        note = r + "× speed — audio pitch shifts with tempo (disclosed, not corrected). Expected duration ≈ " + (b.end - b.start) / r + " s.";
      } else if (mode === "mute") {
        note = "Audio track removed — the export contains video only.";
      } else if (mode === "watermark") {
        if (wmKind === "text") {
          if (!wmText.trim()) throw new Error("Enter watermark text.");
          paint = painterTextWatermark({ text: wmText, position: wmPos, opacity: Number(wmOpacity), fontSize: Number(wmSize), color: "#ffffff" });
        } else {
          if (!wmImage) throw new Error("Choose a watermark image first.");
          paint = painterImageWatermark({ image: wmImage, position: wmPos, opacity: Number(wmOpacity), widthRatio: Number(wmWidth) / 100 });
        }
      } else if (mode === "brightness") {
        paint = painterBrightnessContrast(Number(bright), Number(contrast));
      } else if (mode === "saturation") {
        paint = painterSaturation(Number(saturation));
      } else if (mode === "blur") {
        paint = painterBlur(Number(blurRadius), blurRegion ?? undefined);
        note = "Blur is a visual effect, not guaranteed irreversible privacy redaction.";
      } else if (mode === "border") {
        const dims = paddedDimensions(video.videoWidth, video.videoHeight, Number(padding), Number(border));
        opts.width = dims.width; opts.height = dims.height;
        paint = painterBorderPadding(Number(padding), Number(border), bgColor, borderColor);
      } else if (mode === "aspect") {
        const dims = aspectCanvas(aspect, video.videoWidth, video.videoHeight);
        opts.width = dims.width; opts.height = dims.height;
        paint = painterAspectRatio(fitMode, align, bgColor);
        note = "Canvas " + dims.width + " × " + dims.height + " (" + aspect + ", " + fitMode + ").";
      } else if (mode === "loop") {
        opts.loopCount = Number(loopCount);
        opts.start = b.start; opts.end = b.end;
        note = "Segment repeated " + loopCount + "×.";
      } else if (mode === "freeze") {
        const t = Number(freezeTime);
        const d = Number(freezeDuration);
        if (!Number.isFinite(t) || t < 0 || t >= duration) throw new Error("Choose a timestamp inside the video.");
        if (!Number.isFinite(d) || d <= 0 || d > VIDEO_EXPORT_MAX_SECONDS) throw new Error("Freeze duration must be 0–" + VIDEO_EXPORT_MAX_SECONDS + " s.");
        await seekVideo(video, t, signal);
        const { canvas, context } = createCanvas(video.videoWidth, video.videoHeight);
        context.drawImage(video, 0, 0);
        const frozen = canvas;
        paint = painterFreezeFrame(frozen);
        opts.freezeAt = t;
        opts.wallClockSeconds = d;
        opts.start = 0; opts.end = duration;
        opts.playbackRate = 1;
        note = "Freeze frame at " + t.toFixed(2) + " s for " + d + " s.";
      }

      const result = await exportVideoProcessed(video, opts, paint, signal);
      const probed = await probeVideoBlob(result.blob, signal);
      const audioNote = result.hasAudio ? "Audio preserved." : "No audio track in the export (removed, unavailable, or not supported).";
      return {
        blob: result.blob,
        name: mode + "-output." + ext,
        note: [note, "Exported " + probed.width + " × " + probed.height + " · " + probed.duration.toFixed(2) + " s.", audioNote].filter(Boolean).join(" "),
      } satisfies VideoOut;
    }));
  }

  const ready = !!file && !!meta;
  const busy = output.busy || metaOp.busy || reportOp.busy;
  const needsSegment = ["speed", "loop", "extract-audio"].includes(mode);
  const exportLabel = {
    speed: "Change speed", mute: "Remove audio", "extract-audio": "Extract audio",
    watermark: "Add watermark", blackframes: "Detect black frames", brightness: "Adjust picture",
    saturation: "Adjust saturation", blur: "Apply blur", border: "Add border & padding",
    aspect: "Convert aspect ratio", loop: "Create loop", freeze: "Generate freeze video",
  }[mode];

  return <div className="grid gap-4">
    <UploadZone accept={accept} autoSavePdf={false} multiple={false} onFiles={([next]) => load(next)} title="Drop a video here"
      subtitle="MP4, WebM or Ogg with browser-supported codecs. Up to 128 MiB, two hours and 8.3 megapixels." />
    <form className="card grid gap-4 p-4 sm:p-6" onSubmit={(event) => { event.preventDefault(); process(); }}>
      {metaOp.busy && <p role="status">Reading video metadata…</p>}
      <ToolError message={metaOp.error || output.error || reportOp.error} />
      {file && <p className="break-all font-semibold">{file.name}</p>}
      {localUrl && meta && <div
        className="relative w-full touch-none select-none overflow-hidden rounded-xl bg-black"
        style={{ aspectRatio: meta.width + " / " + meta.height, maxHeight: "24rem" }}
        onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp}>
        <video ref={mediaPlayerRef} controls preload="metadata" className="h-full w-full object-contain" src={localUrl} aria-label="Source video" />
        {mode === "blur" && blurRegion && <div className="pointer-events-none absolute border-2 border-dashed border-white"
          style={{ left: blurRegion.x * 100 + "%", top: blurRegion.y * 100 + "%", width: blurRegion.w * 100 + "%", height: blurRegion.h * 100 + "%" }} />}
      </div>}
      {ready && <>
        <MediaDurationDisplay duration={duration} length={needsSegment ? range.length : undefined} expected={(mode === "loop" && Number.isInteger(Number(loopCount)) && Number(loopCount) >= 2 && Number(loopCount) <= 20) || mode === "speed" ? expected : undefined} />
        <p className="text-sm tabular-nums">{meta!.width} × {meta!.height} px</p>
        {audioUnsupported && <InlineValidationMessage>This browser cannot capture audio from video. Try a browser with media capture and audio recording support.</InlineValidationMessage>}
        {mode === "extract-audio" && !audioUnsupported && <InputGuidance>Choose a video with an audio track. The selected audio is saved as WAV.</InputGuidance>}
        {!needsSegment && !isAnalysis && mode !== "freeze" && duration > VIDEO_EXPORT_MAX_SECONDS && <InlineValidationMessage>Trim the video to 60 seconds or less first.</InlineValidationMessage>}
      </>}
      {ready && !exportSupported && !isAnalysis &&
        <p role="alert" className="text-sm font-semibold">This browser cannot encode video locally{mime ? " in a supported format" : ""}. Exports need Chrome, Edge or Safari with MediaRecorder support.</p>}
      {ready && <div className="grid gap-3 sm:grid-cols-2">
        {needsSegment && <>
          <Field label="Start (seconds)"><GuidedInput className="input w-full" type="number" min="0" max={duration} step="any" error={range.startError} value={start}
            onChange={(e) => { output.reset(); setStart(e.target.value); }} /></Field>
          <Field label="End (seconds)"><GuidedInput className="input w-full" type="number" min="0" max={duration} step="any" error={range.endError || rangeError} value={end}
            onChange={(e) => { output.reset(); setEnd(e.target.value); }} /></Field>
        </>}
        {mode === "speed" && <Field label="Speed"><select className="input w-full" value={rate} onChange={(e) => { output.reset(); setRate(e.target.value); }}>
          {SPEEDS.map((s) => <option key={s} value={s}>{s}×</option>)}
        </select></Field>}
        {mode === "watermark" && <>
          <Field label="Watermark type"><select className="input w-full" value={wmKind} onChange={(e) => { output.reset(); setWmKind(e.target.value as "text" | "image"); }}>
            <option value="text">Text</option><option value="image">Image</option>
          </select></Field>
          <Field label="Position"><select className="input w-full" value={wmPos} onChange={(e) => { output.reset(); setWmPos(e.target.value as WatermarkPosition); }}>
            {POSITIONS.map((p) => <option key={p} value={p}>{p}</option>)}
          </select></Field>
          {wmKind === "text" && <>
            <Field label="Text"><input className="input w-full" maxLength={80} value={wmText} onChange={(e) => { output.reset(); setWmText(e.target.value); }} /></Field>
            <Field label="Font size (px at 720p)"><GuidedInput className="input w-full" type="number" min="8" max="200" step="1" value={wmSize}
              onChange={(e) => { output.reset(); setWmSize(e.target.value); }} /></Field>
          </>}
          {wmKind === "image" && <Field label="Image (PNG/JPEG/WebP)"><input className="input w-full" type="file" accept="image/png,image/jpeg,image/webp"
            onChange={(e) => { output.reset(); void pickImage(e.target.files ? [...e.target.files] : []); }} /></Field>}
          {wmKind === "image" && <Field label="Width (% of frame)"><GuidedInput className="input w-full" type="number" min="2" max="80" step="1" value={wmWidth}
            onChange={(e) => { output.reset(); setWmWidth(e.target.value); }} /></Field>}
          <Field label="Opacity (0.05–1)"><GuidedInput className="input w-full" type="number" min="0.05" max="1" step="0.05" value={wmOpacity}
            onChange={(e) => { output.reset(); setWmOpacity(e.target.value); }} /></Field>
        </>}
        {mode === "brightness" && <>
          <Field label="Brightness (0–2)"><GuidedInput className="input w-full" type="number" min="0" max="2" step="0.05" value={bright}
            onChange={(e) => { output.reset(); setBright(e.target.value); }} /></Field>
          <Field label="Contrast (0–2)"><GuidedInput className="input w-full" type="number" min="0" max="2" step="0.05" value={contrast}
            onChange={(e) => { output.reset(); setContrast(e.target.value); }} /></Field>
        </>}
        {mode === "saturation" && <Field label="Saturation (0 = grayscale, 1 = normal, 2 = vivid)"><GuidedInput className="input w-full" type="number" min="0" max="2" step="0.05" value={saturation}
          onChange={(e) => { output.reset(); setSaturation(e.target.value); }} /></Field>}
        {mode === "blur" && <>
          <Field label="Blur radius (px)"><GuidedInput className="input w-full" type="number" min="1" max="40" step="1" value={blurRadius}
            onChange={(e) => { output.reset(); setBlurRadius(e.target.value); }} /></Field>
          <p className="pb-2 text-xs text-[var(--desc)] sm:col-span-2">{blurRegion ? "Region selected — drag again to change, or export for full-frame blur by clearing below." : "Drag on the preview to blur only a region; leave unset for full-frame blur."}
            {blurRegion && <button type="button" className="btn btn-soft ml-2 px-2 py-0.5 text-xs" onClick={() => { output.reset(); setBlurRegion(null); }}>Clear region</button>}</p>
        </>}
        {mode === "border" && <>
          <Field label="Padding (px)"><GuidedInput className="input w-full" type="number" min="0" max="400" step="1" value={padding}
            onChange={(e) => { output.reset(); setPadding(e.target.value); }} /></Field>
          <Field label="Border (px)"><GuidedInput className="input w-full" type="number" min="0" max="100" step="1" value={border}
            onChange={(e) => { output.reset(); setBorder(e.target.value); }} /></Field>
          <Field label="Background color"><input className="input w-full" type="color" value={bgColor}
            onChange={(e) => { output.reset(); setBgColor(e.target.value); }} /></Field>
          <Field label="Border color"><input className="input w-full" type="color" value={borderColor}
            onChange={(e) => { output.reset(); setBorderColor(e.target.value); }} /></Field>
        </>}
        {mode === "aspect" && <>
          <Field label="Target aspect ratio"><select className="input w-full" value={aspect} onChange={(e) => { output.reset(); setAspect(e.target.value as AspectPreset); }}>
            {ASPECTS.map((a) => <option key={a} value={a}>{a === "original" ? "Original (" + (meta ? meta.width / meta.height : 0).toFixed(2) + ")" : a + " (" + ASPECT_RATIOS[a as keyof typeof ASPECT_RATIOS].toFixed(2) + ")"}</option>)}
          </select></Field>
          <Field label="Mode"><select className="input w-full" value={fitMode} onChange={(e) => { output.reset(); setFitMode(e.target.value as "fit" | "fill"); }}>
            <option value="fit">Fit (letterbox, whole frame visible)</option><option value="fill">Fill (cover, edges cropped)</option>
          </select></Field>
          <Field label="Alignment"><select className="input w-full" value={align} onChange={(e) => { output.reset(); setAlign(e.target.value as Align9); }}>
            {ALIGNS.map((a) => <option key={a} value={a}>{a}</option>)}
          </select></Field>
          <Field label="Background color"><input className="input w-full" type="color" value={bgColor}
            onChange={(e) => { output.reset(); setBgColor(e.target.value); }} /></Field>
        </>}
        {mode === "loop" && <Field label="Repetitions (2–20)"><GuidedInput className="input w-full" type="number" min="2" max="20" step="1" value={loopCount}
          onChange={(e) => { output.reset(); setLoopCount(e.target.value); }} /></Field>}
        {mode === "freeze" && <>
          <Field label="Frame timestamp (s)"><GuidedInput className="input w-full" type="number" min="0" max={duration} step="any" error={Number(freezeTime) >= duration ? "Choose a frame before the video ends." : ""} value={freezeTime}
            onChange={(e) => { output.reset(); setFreezeTime(e.target.value); }} /></Field>
          <Field label="Freeze duration (s, max 60)"><GuidedInput className="input w-full" type="number" min="0.5" max={VIDEO_EXPORT_MAX_SECONDS} step="any" value={freezeDuration}
            onChange={(e) => { output.reset(); setFreezeDuration(e.target.value); }} /></Field>
        </>}
        {mode === "blackframes" && <Field label="Darkness threshold (luma 0–255)"><GuidedInput className="input w-full" type="number" min="1" max="64" step="1" value={blackThreshold}
          onChange={(e) => { reportOp.reset(); setBlackThreshold(e.target.value); }} /></Field>}
        {!["mute", "freeze", "blackframes", "extract-audio"].includes(mode) &&
          <label className="flex items-center gap-2 text-sm sm:col-span-2"><input type="checkbox" checked={includeAudio}
            onChange={(e) => { output.reset(); setIncludeAudio(e.target.checked); }} /> Include audio (when the browser supports it)</label>}
        {mode === "speed" && <p className="text-xs text-[var(--desc)] sm:col-span-2">Speed changes tempo and pitch together — the export sounds chipmunked or slowed, matching the video.</p>}
        {mode === "blur" && <p className="text-xs text-[var(--desc)] sm:col-span-2">Blur is a visual effect and is not guaranteed to be irreversible privacy redaction.</p>}
      </div>}
      {output.busy && progress && <p role="status" className="text-sm tabular-nums">{progress}</p>}
      {ready && (audioUnsupported || (!isAnalysis && !exportSupported)) &&
        <button type="button" className="btn btn-soft justify-self-start px-4 py-2" onClick={reset}>Reset</button>}
      {ready && !audioUnsupported && (isAnalysis || exportSupported) && <Actions label={exportLabel} busy={busy} reset={reset} />}
      {resultUrl && mode !== "extract-audio" && <video ref={mediaPlayerRef} controls playsInline preload="metadata" className="max-h-80 w-full rounded-xl bg-black" src={resultUrl} aria-label="Exported video" />}
      {output.result && <>
        <SuccessFeedback>Export ready.</SuccessFeedback>
        {output.result.note && <p className="text-sm text-[var(--desc)]">{output.result.note}</p>}
        {mode === "extract-audio" && resultUrl && <audio ref={mediaPlayerRef} controls className="w-full" src={resultUrl} aria-label="Extracted audio" />}
        <ResultCard blob={output.result.blob} filename={output.result.name} preview={false} />
        <button type="button" className="btn btn-soft justify-self-start px-4 py-2" onClick={() => downloadBlob(output.result!.blob, output.result!.name)}>Download {output.result.name}</button>
      </>}
      {reportOp.result && <Output value={reportOp.result} filename="black-frames.txt" />}
    </form>
  </div>;
}

export const VideoSpeedChanger = () => <VideoFxTool mode="speed" />;
export const VideoAudioRemover = () => <VideoFxTool mode="mute" />;
export const VideoAudioExtractor = () => <VideoFxTool mode="extract-audio" />;
export const VideoWatermark = () => <VideoFxTool mode="watermark" />;
export const VideoBlackFrameDetector = () => <VideoFxTool mode="blackframes" />;
export const VideoBrightnessContrast = () => <VideoFxTool mode="brightness" />;
export const VideoSaturationAdjuster = () => <VideoFxTool mode="saturation" />;
export const VideoBlurTool = () => <VideoFxTool mode="blur" />;
export const VideoBorderPadding = () => <VideoFxTool mode="border" />;
export const VideoAspectRatioConverter = () => <VideoFxTool mode="aspect" />;
export const VideoLoopMaker = () => <VideoFxTool mode="loop" />;
export const VideoFreezeFrameGenerator = () => <VideoFxTool mode="freeze" />;
