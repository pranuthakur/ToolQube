"use client";

import { GuidedInput, InputGuidance, InlineValidationMessage, MediaDurationDisplay, SuccessFeedback, RecommendedRangeHint, segment } from "./media-guidance";

import { useRef, useState } from "react";
import { UploadZone } from "@/components/upload-zone";
import { ResultCard } from "@/components/result-card";
import { downloadBlob } from "@/lib/utils";
import { mediaPlayerRef } from "@/lib/local-media";
import { inspectVideo, withLocalVideo } from "@/lib/local-video";
import { exportVideoGif, exportVideoSegment, GIF_MAX_SECONDS, probeVideoBlob, supportedVideoMime, supportsVideoExport, VIDEO_EXPORT_MAX_SECONDS, VIDEO_EXPORT_MAX_PIXELS, type VideoTransform } from "@/lib/video-450";
import { defaultSegmentEnd } from "@/lib/video-segment";
import { Actions, Field, ToolError, useObjectUrl, useOperation } from "./expansion-shared";

const accept = { "video/mp4": [".mp4", ".m4v"], "video/webm": [".webm"], "video/ogg": [".ogv"] };
type Mode = "trim" | "crop" | "resize" | "transform" | "gif";
type Rect = { x: number; y: number; w: number; h: number };
type Output = { blob: Blob; name: string; note?: string };

const TRANSFORMS: { value: VideoTransform; label: string }[] = [
  { value: "none", label: "None" }, { value: "flipH", label: "Flip horizontal" },
  { value: "flipV", label: "Flip vertical" }, { value: "rot90", label: "Rotate 90° clockwise" },
  { value: "rot180", label: "Rotate 180°" }, { value: "rot270", label: "Rotate 270° clockwise" },
];
const ASPECTS: { label: string; ratio: number | null }[] = [
  { label: "Free", ratio: null }, { label: "16:9", ratio: 16 / 9 }, { label: "9:16", ratio: 9 / 16 },
  { label: "1:1", ratio: 1 }, { label: "4:3", ratio: 4 / 3 }, { label: "3:4", ratio: 3 / 4 },
];

function VideoExportTool({ mode }: { mode: Mode }) {
  const [file, setFile] = useState<File | null>(null);
  const [metadata, setMetadata] = useState<{ duration: number; width: number; height: number } | null>(null);
  const [start, setStart] = useState("0");
  const [end, setEnd] = useState("");
  const [crop, setCrop] = useState<Rect | null>(null);
  const [aspect, setAspect] = useState<number | null>(null);
  const [resizeW, setResizeW] = useState("");
  const [resizeH, setResizeH] = useState("");
  const [keepAspect, setKeepAspect] = useState(true);
  const [transformState, setTransformStateRaw] = useState<VideoTransform>("none");
  const [fps, setFps] = useState("8");
  const [gifW, setGifW] = useState("320");
  const [includeAudio, setIncludeAudio] = useState(true);
  const [progress, setProgress] = useState("");
  const output = useOperation<Output>();
  const metaOp = useOperation<void>();
  const localUrl = useObjectUrl(file);
  const resultUrl = useObjectUrl(output.result?.blob ?? null);
  const drag = useRef<{ id: number; startX: number; startY: number; previous: Rect | null } | null>(null);

  const duration = metadata?.duration ?? 0;
  const range = segment(start, end, duration);
  const limit = mode === "gif" ? GIF_MAX_SECONDS : VIDEO_EXPORT_MAX_SECONDS;
  const rangeError = range.length && range.length > limit ? "Select up to " + limit + " seconds." : "";
  const invalidSize = metadata && keepAspect && (resizeW || resizeH) && !(resizeW && resizeH) &&
    (resizeW ? Number(resizeW) * metadata.height / metadata.width : Number(resizeH) * metadata.width / metadata.height);
  const sizeError = invalidSize && (Math.round(invalidSize / 2) * 2 < 16 || Math.round(invalidSize / 2) * 2 > (resizeW ? 1080 : 1920))
    ? "The other dimension falls outside 16–1920 px wide or 16–1080 px tall. Adjust the size." : "";
  const mime = typeof MediaRecorder !== "undefined" ? supportedVideoMime() : null;
  const exportSupported = supportsVideoExport() && mode !== "gif";

  function reset() {
    drag.current = null;
    output.reset(); metaOp.reset(); setFile(null); setMetadata(null); setStart("0"); setEnd(""); setCrop(null);
    setAspect(null); setResizeW(""); setResizeH(""); setKeepAspect(true); setTransformStateRaw("none");
    setFps("8"); setGifW("320"); setIncludeAudio(true); setProgress("");
  }

  function load(next: File) {
    reset(); setFile(next);
    void metaOp.run((signal) => withLocalVideo(next, signal, async (video) => {
      const info = inspectVideo(video, next);
      setMetadata({ duration: info.durationSeconds, width: info.width, height: info.height });
      setEnd(defaultSegmentEnd(info.durationSeconds));
    }));
  }

  function segmentBounds(): { start: number; end: number } {
    const s = Number(start);
    const e = end.trim() === "" ? duration : Number(end);
    if (!Number.isFinite(s) || !Number.isFinite(e) || s < 0 || e <= s) throw new Error("Enter a valid start before end, both within the video.");
    if (e > duration + 0.05) throw new Error("End exceeds the video duration.");
    return { start: s, end: e };
  }

  /* ---- crop drag handling (normalized 0–1 fractions of the displayed frame) ---- */
  function containerPoint(event: React.PointerEvent) {
    const rect = event.currentTarget.parentElement!.getBoundingClientRect();
    return { x: Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width)), y: Math.min(1, Math.max(0, (event.clientY - rect.top) / rect.height)) };
  }
  function onPointerDown(event: React.PointerEvent) {
    if (!metadata || busy || !event.isPrimary || event.button !== 0) return;
    try { (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId); } catch {}
    const p = containerPoint(event);
    drag.current = { id: event.pointerId, startX: p.x, startY: p.y, previous: crop };
    output.reset();
  }
  function onPointerMove(event: React.PointerEvent) {
    if (drag.current?.id !== event.pointerId || !metadata) return;
    const p = containerPoint(event);
    let w = Math.abs(p.x - drag.current.startX), h = Math.abs(p.y - drag.current.startY);
    if (aspect !== null && w > 0.001 && h > 0.001) {
      const pixelRatio = (w * metadata.width) / (h * metadata.height);
      if (pixelRatio > aspect) w = (h * metadata.height * aspect) / metadata.width;
      else h = (w * metadata.width) / (aspect * metadata.height);
    }
    const x = drag.current.startX - (p.x < drag.current.startX ? w : 0);
    const y = drag.current.startY - (p.y < drag.current.startY ? h : 0);
    setCrop({ x, y, w, h });
  }
  function finishDrag(event: React.PointerEvent) {
    if (drag.current?.id !== event.pointerId) return;
    if (event.type === "pointerup") onPointerMove(event);
    else setCrop(drag.current.previous);
    drag.current = null;
  }

  async function process() {
    if (!file) return;
    setProgress("");
    void output.run(async (signal) => {
      return withLocalVideo(file, signal, async (video) => {
        if (mode === "gif") {
          const { start: s, end: e } = segmentBounds();
          const w = Number(gifW);
          if (!Number.isInteger(w) || w < 16 || w > 640) throw new Error("GIF width must be 16–640 pixels.");
          const rate = Number(fps);
          if (!Number.isFinite(rate) || rate < 1 || rate > 15) throw new Error("Frame rate must be 1–15 fps.");
          if (e - s > GIF_MAX_SECONDS) throw new Error("GIF exports are limited to " + GIF_MAX_SECONDS + " seconds.");
          const blob = await exportVideoGif(video, { start: s, end: e, fps: rate, width: w, onProgress: (f) => setProgress(Math.round(f * 100) + "%") }, signal);
          return { blob, name: "video-" + w + "w.gif" } satisfies Output;
        }
        if (!exportSupported) throw new Error("This browser cannot encode video locally (" + (mime ?? "no supported codec") + "). Try Chrome, Edge or Safari.");
        const bounds = mode === "trim" ? segmentBounds() : { start: 0, end: Math.min(duration, VIDEO_EXPORT_MAX_SECONDS) };
        if (mode !== "trim" && duration > VIDEO_EXPORT_MAX_SECONDS) {
          throw new Error("This export is limited to " + VIDEO_EXPORT_MAX_SECONDS + " seconds. Use Video Trimmer to select a shorter segment first.");
        }
        let outCrop: Rect | undefined;
        let width: number | undefined, height: number | undefined;
        if (mode === "crop") {
          if (!crop || crop.w < 0.05 || crop.h < 0.05) throw new Error("Drag a crop area over the preview first.");
          outCrop = crop;
        }
        if (mode === "resize") {
          const w = resizeW.trim() ? Number(resizeW) : 0;
          const h = resizeH.trim() ? Number(resizeH) : 0;
          if (w || h) {
            if (keepAspect && metadata) {
              if (w && !h) { width = w; height = Math.max(2, Math.round((w * metadata.height) / metadata.width / 2) * 2); }
              else if (h && !w) { height = h; width = Math.max(2, Math.round((h * metadata.width) / metadata.height / 2) * 2); }
              else { width = w; height = h; }
            } else { width = w || undefined; height = h || undefined; }
          }
        }
        const transform = mode === "transform" ? transformState : "none" as VideoTransform;
        const { blob, mime: outMime, hasAudio } = await exportVideoSegment(video, {
          start: bounds.start, end: bounds.end, transform,
          crop: outCrop ? { x: outCrop.x, y: outCrop.y, w: outCrop.w, h: outCrop.h } : undefined,
          width, height, includeAudio, trim: mode === "trim",
          onProgress: (p) => setProgress(p.message + (p.fraction > 0 ? " " + Math.round(p.fraction * 100) + "%" : "")),
        }, signal);
        // Verify the exported file decodes with expected properties.
        const probed = await probeVideoBlob(blob, signal);
        const ext = outMime.includes("mp4") ? "mp4" : "webm";
        const notes = [
          "Exported " + probed.width + " × " + probed.height + " · " + probed.duration.toFixed(2) + " s · " + outMime.split(";")[0],
          hasAudio ? "Audio preserved." : "Audio could not be preserved in this browser; the export is video-only.",
        ];
        return { blob, name: mode + "-output." + ext, note: notes.join(" ") } satisfies Output;
      });
    });
  }

  const changeTransform = (v: string) => { output.reset(); setTransformStateRaw(v as VideoTransform); };

  const ready = !!file && !!metadata;
  const busy = output.busy || metaOp.busy;

  return <div className="grid gap-4">
    <UploadZone accept={accept} autoSavePdf={false} multiple={false} onFiles={([next]) => load(next)} title="Drop a video here"
      subtitle="MP4, WebM or Ogg with browser-supported codecs. Up to 128 MiB, two hours and 8.3 megapixels." />
    <form className="card grid gap-4 p-4 sm:p-6" onSubmit={(event) => { event.preventDefault(); process(); }}>
      {metaOp.busy && <p role="status">Reading video metadata…</p>}
      <ToolError message={metaOp.error || output.error} />
      {file && <p className="break-all font-semibold">{file.name}</p>}
      {localUrl && metadata && <div
        className="relative mx-auto w-full select-none overflow-hidden rounded-xl bg-black"
        style={{ aspectRatio: metadata.width + " / " + metadata.height, maxHeight: "24rem",
          maxWidth: mode === "crop" ? (24 * metadata.width / metadata.height) + "rem" : undefined }}>
        <video ref={mediaPlayerRef} controls preload="metadata" className="h-full w-full object-contain" src={localUrl} aria-label="Source video" />
        {/* Native controls consume pointerdown in Firefox. Leave the transport bar
            exposed and capture the drag across it using the full video bounds. */}
        {mode === "crop" && <div aria-hidden="true" className="absolute inset-x-0 top-0 cursor-crosshair touch-none"
          style={{ bottom: "min(3rem, 25%)" }} onPointerDown={onPointerDown} onPointerMove={onPointerMove}
          onPointerUp={finishDrag} onPointerCancel={finishDrag} onLostPointerCapture={finishDrag} />}
        {mode === "crop" && crop && <div className="pointer-events-none absolute border-2 border-white bg-black/30"
          style={{ left: crop.x * 100 + "%", top: crop.y * 100 + "%", width: crop.w * 100 + "%", height: crop.h * 100 + "%" }} />}
      </div>}
      {ready && <>
        <MediaDurationDisplay duration={duration} length={mode === "trim" || mode === "gif" ? range.length : undefined} />
        <p className="text-sm tabular-nums">{metadata!.width} × {metadata!.height} px</p>
        {mode === "gif" && <RecommendedRangeHint duration={duration} apply={() => {
          output.reset(); setProgress(""); setStart("0"); setEnd(String(Math.min(duration, 10))); setFps("8"); setGifW("320");
        }} />}
        {mode === "resize" && <InputGuidance>Use even dimensions. With aspect ratio off, enter both sizes to override automatic sizing.</InputGuidance>}
        {mode !== "gif" && mode !== "trim" && duration > VIDEO_EXPORT_MAX_SECONDS && <InlineValidationMessage>Trim the video to 60 seconds or less first.</InlineValidationMessage>}
      </>}
      {mode !== "gif" && !exportSupported && ready &&
        <p role="alert" className="text-sm font-semibold">This browser cannot encode video locally{mime ? " in a supported format" : ""}. Video exports need Chrome, Edge or Safari with MediaRecorder support.</p>}
      {ready && <div className="grid gap-3 sm:grid-cols-2">
        {(mode === "trim" || mode === "gif") && <>
          <Field label="Start (seconds)"><GuidedInput className="input w-full" type="number" min="0" max={duration} step="any" error={range.startError} value={start}
            onChange={(e) => { output.reset(); setStart(e.target.value); }} /></Field>
          <Field label="End (seconds)"><GuidedInput className="input w-full" type="number" min="0" max={duration} step="any" error={range.endError || rangeError} value={end}
            onChange={(e) => { output.reset(); setEnd(e.target.value); }} /></Field>
        </>}
        {mode === "crop" && <div className="flex flex-wrap items-end gap-2 sm:col-span-2">
          <Field label="Aspect preset"><select className="input" value={aspect ?? "free"} onChange={(e) => {
            output.reset();
            const v = e.target.value === "free" ? null : Number(e.target.value);
            setAspect(v);
          }}>{ASPECTS.map((a) => <option key={a.label} value={a.ratio ?? "free"}>{a.label}</option>)}</select></Field>
          <p className="pb-2 text-xs text-[var(--desc)]">Drag on the preview to select the crop area.</p>
        </div>}
        {mode === "resize" && <>
          <Field label="Width (px, optional)"><GuidedInput className="input w-full" type="number" min="16" max="1920" step="2" optional error={resizeW ? sizeError : ""} value={resizeW}
            onChange={(e) => { output.reset(); setResizeW(e.target.value); }} /></Field>
          <Field label="Height (px, optional)"><GuidedInput className="input w-full" type="number" min="16" max="1080" step="2" optional error={resizeH ? sizeError : ""} value={resizeH}
            onChange={(e) => { output.reset(); setResizeH(e.target.value); }} /></Field>
          <label className="flex items-center gap-2 text-sm sm:col-span-2"><input type="checkbox" checked={keepAspect}
            onChange={(e) => { output.reset(); setKeepAspect(e.target.checked); }} /> Keep aspect ratio when only one dimension is set</label>
        </>}
        {mode === "transform" && <Field label="Transformation"><select className="input w-full" value={transformState} onChange={(e) => changeTransform(e.target.value)}>
          {TRANSFORMS.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
        </select></Field>}
        {mode === "gif" && <>
          <Field label="Width (16–640 px)"><GuidedInput className="input w-full" type="number" min="16" max="640" step="1" value={gifW}
            onChange={(e) => { output.reset(); setGifW(e.target.value); }} /></Field>
          <Field label="Frame rate (1–15 fps)"><GuidedInput className="input w-full" type="number" min="1" max="15" step="1" value={fps}
            onChange={(e) => { output.reset(); setFps(e.target.value); }} /></Field>
        </>}
        {mode !== "gif" && <label className="flex items-center gap-2 text-sm sm:col-span-2"><input type="checkbox" checked={includeAudio}
          onChange={(e) => { output.reset(); setIncludeAudio(e.target.checked); }} /> Include audio (when the browser supports it; otherwise the export is video-only)</label>}
      </div>}
      {output.busy && progress && <p role="status" className="text-sm tabular-nums">{progress}</p>}
      {ready && mode !== "gif" && !exportSupported && <button type="button" className="btn btn-soft justify-self-start px-4 py-2" onClick={reset}>Reset</button>}
      {ready && (mode === "gif" || exportSupported) &&
        <Actions label={mode === "trim" ? "Trim video" : mode === "crop" ? "Crop video" : mode === "resize" ? "Resize video" : mode === "transform" ? "Apply transform" : "Convert to GIF"} busy={busy} reset={reset} />}
      {ready && (mode === "gif" || exportSupported) &&
        <p className="text-xs text-[var(--desc)]">{mode === "gif" ? "GIF segments can be up to " + GIF_MAX_SECONDS + " seconds. GIFs have no audio." : "Local video exports run in real time, up to " + VIDEO_EXPORT_MAX_SECONDS + " s and " + VIDEO_EXPORT_MAX_PIXELS / 1e6 + " MP. Codec support depends on your browser."}</p>}
      {mode !== "gif" && resultUrl && <video ref={mediaPlayerRef} controls playsInline preload="metadata" className="max-h-80 w-full rounded-xl bg-black" src={resultUrl} aria-label="Exported video" />}
      {output.result && <>
        <SuccessFeedback>Export ready.</SuccessFeedback>
        {output.result.note && <p className="text-sm text-[var(--desc)]">{output.result.note}</p>}
        <ResultCard blob={output.result.blob} filename={output.result.name} preview={mode === "gif"} />
        <button type="button" className="btn btn-soft justify-self-start px-4 py-2" onClick={() => downloadBlob(output.result!.blob, output.result!.name)}>Download {output.result.name}</button>
      </>}
    </form>
  </div>;
}

export const VideoTrimmer = () => <VideoExportTool mode="trim" />;
export const VideoCropper = () => <VideoExportTool mode="crop" />;
export const VideoResizer = () => <VideoExportTool mode="resize" />;
export const VideoRotatorFlipper = () => <VideoExportTool mode="transform" />;
export const VideoToGif = () => <VideoExportTool mode="gif" />;
