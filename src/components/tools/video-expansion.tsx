"use client";

import { GuidedInput } from "./media-guidance";

import { useState } from "react";
import { UploadZone } from "@/components/upload-zone";
import { ResultCard } from "@/components/result-card";
import { downloadBlob } from "@/lib/utils";
import { canvasBlob, createCanvas, mediaPlayerRef } from "@/lib/local-media";
import { drawFrame, extractFrame, frameDimensions, inspectVideo, MAX_VIDEO_FRAMES, seekVideo, withLocalVideo } from "@/lib/local-video";
import { Actions, Field, Output, Select, ToolError, useObjectUrl, useOperation } from "./expansion-shared";

const accept = { "video/mp4": [".mp4", ".m4v"], "video/webm": [".webm"], "video/ogg": [".ogv"] };
type Mode = "thumbnail" | "frames" | "metadata" | "contact";
type ImageFile = { blob: Blob; name: string };
type Result = ImageFile & { frames?: ImageFile[] };

function FramePreview({ frame }: { frame: ImageFile }) {
  const url = useObjectUrl(frame.blob);
  return <div className="grid gap-2">
    {url && <img src={url} alt={frame.name} className="w-full rounded-xl" />}
    <button type="button" className="btn btn-soft px-3 py-2 text-sm" onClick={() => downloadBlob(frame.blob, frame.name)}>Download {frame.name}</button>
  </div>;
}

function VideoTool({ mode }: { mode: Mode }) {
  const [file, setFile] = useState<File | null>(null);
  const [format, setFormat] = useState("PNG");
  const [time, setTime] = useState("0");
  const [interval, setInterval] = useState("1");
  const [intervalMode, setIntervalMode] = useState("Selected timestamps");
  const [count, setCount] = useState("6");
  const [rows, setRows] = useState("2");
  const [columns, setColumns] = useState("3");
  const [labels, setLabels] = useState(true);
  const metadata = useOperation<ReturnType<typeof inspectVideo>>();
  const output = useOperation<Result>();
  const localUrl = useObjectUrl(metadata.result ? file : null);
  const stillUrl = useObjectUrl(output.result?.frames ? null : output.result?.blob ?? null);
  const duration = metadata.result?.durationSeconds ?? 0;

  function reset() {
    metadata.reset(); output.reset(); setFile(null); setFormat("PNG"); setTime("0"); setInterval("1");
    setIntervalMode("Selected timestamps"); setCount("6"); setRows("2"); setColumns("3"); setLabels(true);
  }
  function load(next: File) {
    reset(); setFile(next); void metadata.run((signal) => withLocalVideo(next, signal, (video) => inspectVideo(video, next)));
  }
  function process() {
    if (mode === "metadata" || !file || !metadata.result) return;
    const mime = format === "PNG" ? "image/png" : "image/jpeg";
    const extension = format === "PNG" ? "png" : "jpg";
    void output.run((signal) => withLocalVideo(file, signal, async (video) => {
      if (mode === "thumbnail") {
        if (!time.trim()) throw new Error("Enter a thumbnail timestamp.");
        return { blob: await extractFrame(video, Number(time), mime, signal), name: "thumbnail." + extension };
      }
      const total = Number(count);
      if (mode === "frames") {
        let times: number[];
        if (intervalMode === "Every interval") {
          const step = Number(interval);
          if (!Number.isFinite(step) || step <= 0) throw new Error("Enter a positive extraction interval.");
          if (!Number.isInteger(total) || total < 1 || total > MAX_VIDEO_FRAMES) throw new Error("Choose a frame limit from 1 to 24.");
          times = Array.from({ length: Math.min(total, Math.ceil(video.duration / step)) }, (_, index) => index * step).filter((stamp) => stamp < video.duration);
        } else {
          const stamps = time.split(",").map((value) => value.trim());
          if (stamps.length > MAX_VIDEO_FRAMES || stamps.some((value) => !/^(?:\d+(?:\.\d+)?|\.\d+)$/.test(value))) {
            throw new Error("Enter up to 24 comma-separated timestamps in seconds.");
          }
          times = [...new Set(stamps.map(Number))];
          if (times.some((value) => !Number.isFinite(value) || value >= video.duration)) throw new Error("All timestamps must be before the video ends.");
        }
        const { default: JSZip } = await import("jszip");
        const zip = new JSZip();
        const frames: ImageFile[] = [];
        for (const [index, stamp] of times.entries()) {
          const name = "frame-" + (index + 1) + "-" + stamp.toFixed(3) + "s." + extension;
          const blob = await extractFrame(video, stamp, mime, signal, 1280);
          frames.push({ name, blob });
          zip.file(name, blob);
        }
        signal.throwIfAborted();
        return { blob: await zip.generateAsync({ type: "blob" }, () => signal.throwIfAborted()), name: "video-frames.zip", frames };
      }
      const rowCount = Number(rows), columnCount = Number(columns);
      if (![total, rowCount, columnCount].every(Number.isInteger) || rowCount < 1 || rowCount > 6 ||
          columnCount < 1 || columnCount > 6 || total < 1 || total > Math.min(MAX_VIDEO_FRAMES, rowCount * columnCount)) {
        throw new Error("Use 1–6 rows and columns with up to 24 thumbnails and enough cells for every thumbnail.");
      }
      const { width, height } = frameDimensions(video, 320, 240);
      const cellHeight = height + (labels ? 26 : 0);
      const { canvas, context } = createCanvas(width * columnCount, cellHeight * rowCount);
      context.fillStyle = "#111827";
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.font = "14px sans-serif";
      for (let index = 0; index < total; index++) {
        const stamp = video.duration * (index + 0.5) / total;
        await seekVideo(video, stamp, signal);
        const x = (index % columnCount) * width, y = Math.floor(index / columnCount) * cellHeight;
        drawFrame(context, video, x, y, width, height);
        if (labels) {
          context.fillStyle = "#ffffff";
          context.fillText(stamp.toFixed(2) + " s", x + 6, y + height + 18, Math.max(1, width - 12));
        }
      }
      return { blob: await canvasBlob(canvas, mime), name: "contact-sheet." + extension };
    }));
  }
  const change = (setter: (value: string) => void) => (value: string) => { output.reset(); setter(value); };
  function number(label: string, value: string, setter: (next: string) => void, min: number, max: number, step: string) {
    return <Field label={label}><GuidedInput className="input w-full" error={mode === "thumbnail" && Number(value) >= duration ? "Choose a timestamp before the video ends." : ""} type="number" min={min} max={max} step={step} value={value}
      onChange={(event) => change(setter)(event.target.value)} /></Field>;
  }
  return <div className="grid gap-4">
      <UploadZone accept={accept} autoSavePdf={false} multiple={false} onFiles={([next]) => load(next)} title="Drop a video here"
      subtitle="MP4, WebM or Ogg with browser-supported codecs. Up to 128 MiB, two hours and 8.3 megapixels." />
    <form className="card grid gap-4 p-4 sm:p-6" onSubmit={(event) => { event.preventDefault(); process(); }}>
      {metadata.busy && <p role="status">Loading video metadata…</p>}
      <ToolError message={metadata.error || output.error} />
      {file && <p className="break-all font-semibold">{file.name}</p>}
      {localUrl && <video ref={mediaPlayerRef} controls preload="metadata" className="max-h-80 w-full rounded-xl bg-black" src={localUrl} aria-label="Source video" />}
      {metadata.result && <p className="text-sm">{duration.toFixed(3)} s · {metadata.result.width} × {metadata.result.height}</p>}
      {mode === "metadata" && metadata.result && <Output value={JSON.stringify(metadata.result, null, 2)} filename="video-metadata.json" />}
      {metadata.result && mode !== "metadata" && <>
        <div className="grid gap-3 sm:grid-cols-2">
          <Select label="Image format" value={format} choices={["PNG", "JPEG"]} change={change(setFormat)} />
          {mode === "thumbnail" && number("Timestamp (seconds)", time, setTime, 0, duration, "any")}
          {mode === "frames" && <>
            <Select label="Extraction mode" value={intervalMode} choices={["Selected timestamps", "Every interval"]} change={change(setIntervalMode)} />
            {intervalMode === "Selected timestamps"
              ? <Field label="Timestamps (seconds, comma-separated)"><GuidedInput className="input w-full" maxLength={360}
                error={time.split(",").length > MAX_VIDEO_FRAMES || time.split(",").some(t => !/^(?:\d+(?:\.\d+)?|\.\d+)$/.test(t.trim()) || Number(t) >= duration)
                  ? "Enter up to 24 comma-separated times from 0 to just before " + duration + " seconds." : ""} value={time} onChange={(event) => change(setTime)(event.target.value)} /></Field>
              : <>{number("Interval (seconds)", interval, setInterval, 0.001, 7200, "any")}{number("Maximum frames", count, setCount, 1, 24, "1")}</>}
          </>}
          {mode === "contact" && <>
            {number("Thumbnails", count, setCount, 1, 24, "1")}
            {number("Rows", rows, setRows, 1, 6, "1")}
            {number("Columns", columns, setColumns, 1, 6, "1")}
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={labels} onChange={(event) => { output.reset(); setLabels(event.target.checked); }} /> Include timestamps</label>
          </>}
        </div>
        <Actions label={mode === "contact" ? "Generate contact sheet" : mode === "frames" ? "Extract frames" : "Extract thumbnail"} busy={output.busy} reset={reset} />
      </>}
      {file && (!metadata.result || mode === "metadata") && <button type="button" className="btn btn-soft justify-self-start px-4 py-2" onClick={reset}>{metadata.busy ? "Cancel" : "Reset"}</button>}
      {stillUrl && <img src={stillUrl} alt={mode === "contact" ? "Contact sheet" : "Extracted thumbnail"} className="h-auto max-w-full rounded-xl" />}
      {output.result?.frames && <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">{output.result.frames.map((frame) => <FramePreview frame={frame} key={frame.name} />)}</div>}
      {output.result && <ResultCard blob={output.result.blob} filename={output.result.name} preview={!output.result.frames} />}
    </form>
  </div>;
}
export const VideoThumbnail = () => <VideoTool mode="thumbnail" />;
export const VideoFrames = () => <VideoTool mode="frames" />;
export const VideoMetadata = () => <VideoTool mode="metadata" />;
export const VideoContactSheet = () => <VideoTool mode="contact" />;
