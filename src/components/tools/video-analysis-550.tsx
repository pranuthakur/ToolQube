"use client";

import { useRef, useState } from "react";
import { ResultCard } from "@/components/result-card";
import { UploadZone } from "@/components/upload-zone";
import { canvasBlob, createCanvas, mediaPlayerRef } from "@/lib/local-media";
import { seekVideo, withLocalVideo } from "@/lib/local-video";
import { numberIn } from "@/lib/mission-550-input";
import { analyzeLuminance, safeAreaGeometry } from "@/lib/video-effects-550";
import { Actions, Output, ToolError, useObjectUrl, useOperation } from "./expansion-shared";
import { MediaControl } from "./media-control";
import { MediaDurationDisplay } from "./media-guidance";
import { Control, initialValues, type Input, type Values } from "./mission-550-shared";

const accept = { "video/mp4": [".mp4", ".m4v"], "video/webm": [".webm"], "video/ogg": [".ogv"], "video/quicktime": [".mov"] };
const number = (name: string, label: string, initial: string, min: number, max: number): Input => ({ name, label, initial, min, max, type: "number" });
const dimensions = { "Landscape (1920 × 1080)": [1920, 1080], "Portrait (1080 × 1920)": [1080, 1920],
  "Square (1080 × 1080)": [1080, 1080], Custom: null } as const;
const guideFields: Input[] = [
  { name: "preset", label: "Frame preset", choices: Object.keys(dimensions) },
  number("width", "Custom width", "1920", 16, 3840), number("height", "Custom height", "1080", 16, 3840),
  number("horizontal", "Horizontal inset (%)", "10", 0, 45), number("vertical", "Vertical inset (%)", "10", 0, 45),
  number("line", "Guide thickness (px)", "6", 1, 32),
  { name: "color", label: "Guide color", type: "color", initial: "#ffb144" },
];

function geometry(values: Values) {
  const preset = dimensions[values.preset as keyof typeof dimensions];
  const [width, height] = preset ?? [numberIn(values.width, 16, 3840, "Width", true), numberIn(values.height, 16, 3840, "Height", true)];
  const area = safeAreaGeometry(width, height, Number(values.horizontal || NaN), Number(values.vertical || NaN));
  const line = numberIn(values.line, 1, 32, "Guide thickness", true);
  if (line * 2 >= Math.min(area.width, area.height)) throw new Error("Reduce line thickness or use a larger guide rectangle.");
  return { width, height, area, line };
}

const analysisFields = [number("count", "Frames to sample", "24", 2, 180)];
export function VideoLuminanceAnalyzer() {
  const [file, setFile] = useState<File>();
  const [fields, setFields] = useState(() => initialValues(analysisFields));
  const [progress, setProgress] = useState(0);
  const player = useRef<HTMLVideoElement | null>(null);
  const url = useObjectUrl(file ?? null);
  const result = useOperation<Awaited<ReturnType<typeof analyzeLuminance>>>();
  const ref = useRef((element: HTMLVideoElement | null) => {
    player.current = element;
    const release = mediaPlayerRef(element);
    return () => { player.current = null; release?.(); };
  }).current;
  const rows = result.result;
  return <form className="card grid min-w-0 gap-4 p-4 sm:p-6" onSubmit={(event) => {
    event.preventDefault(); setProgress(0);
    void result.run((signal) => {
      if (!file) throw new Error("Choose a video.");
      const count = numberIn(fields.count, 2, 180, "Frames to sample", true);
      return withLocalVideo(file, signal, (video) => analyzeLuminance(video, count, signal, setProgress));
    });
  }}>
    <UploadZone accept={accept} multiple={false} autoSavePdf={false} onFiles={(files) => {
      result.reset(); setFile(files[0]);
    }} />
    {file && <p className="break-all text-sm">{file.name}</p>}
    {url && <video ref={ref} src={url} aria-label="Luminance sample preview" className="max-h-96 w-full rounded-xl bg-black" controls playsInline preload="metadata" />}
    <MediaControl field={analysisFields[0]} value={fields.count} change={(count) => { result.reset(); setFields({ count }); }} />
    <p className="text-sm text-[var(--desc)]">Samples displayed Rec. 709 luma on a 0–255 scale. Shadow and highlight fractions use cutoffs of 16 and 239. Values describe sampled frames rather than measured light or HDR luminance.</p>
    <Actions label="Analyze video luma" busy={result.busy} reset={() => { result.reset(); setFile(undefined); setFields(initialValues(analysisFields)); }} />
    <ToolError message={result.error} />
    {result.busy && <progress className="w-full" max={1} value={progress || undefined} aria-label="Luminance analysis progress" />}
    {rows && <>
      <figure className="grid gap-2">
        <figcaption className="text-sm font-semibold">Mean luma across the sampled timeline</figcaption>
        <div aria-hidden="true" className="flex h-24 items-end gap-px rounded-xl bg-[var(--elevated)] p-2">
          {rows.map((row) => <div key={row.seconds} className="flex-1 bg-[#BC5636]" style={{ height: Math.max(1, row.mean / 255 * 100) + "%" }} />)}
        </div>
      </figure>
      <div className="max-h-80 overflow-auto" tabIndex={0} aria-label="Frame luma measurements">
        <table className="w-full text-left text-sm tabular-nums">
          <thead><tr>{["Time", "Mean", "10th", "Median", "90th"].map((label) => <th key={label} scope="col" className="p-2">{label}</th>)}</tr></thead>
          <tbody>{rows.map((row) => <tr key={row.seconds}>
            <td><button className="btn btn-soft px-2 py-1" type="button" onClick={() => { if (player.current) player.current.currentTime = row.seconds; }}>{row.seconds.toFixed(2)} s</button></td>
            <td className="p-2">{row.mean.toFixed(1)}</td><td className="p-2">{row.p10}</td><td className="p-2">{row.median}</td><td className="p-2">{row.p90}</td>
          </tr>)}</tbody>
        </table>
      </div>
      <Output filename="video-luma.csv" value={["seconds,mean,p10,median,p90,shadow_fraction,highlight_fraction",
        ...rows.map((row) => [row.seconds.toFixed(4), row.mean.toFixed(4), row.p10, row.median, row.p90, row.shadowFraction.toFixed(5), row.highlightFraction.toFixed(5)].join(","))].join("\r\n")} />
    </>}
  </form>;
}

const safeField: Input = { name: "timestamp", label: "Reference frame time (s)", initial: "0", min: 0, max: 7200, type: "number" };
export function VideoSafeAreaGuide() {
  const [values, setValues] = useState(() => initialValues([...guideFields, safeField]));
  const [file, setFile] = useState<File>();
  const duration = useOperation<number>();
  const preview = useOperation<Blob>();
  const exportGuide = useOperation<Blob>();
  const url = useObjectUrl(preview.result);
  let shape: ReturnType<typeof geometry> | undefined;
  let error = "";
  try { shape = geometry(values); }
  catch (failure) { error = failure instanceof Error ? failure.message : "Choose valid guide dimensions."; }
  function change(name: string, value: string) {
    exportGuide.reset();
    if (name === "timestamp") preview.reset();
    setValues((previous) => ({ ...previous, [name]: value }));
  }
  return <form className="card grid min-w-0 gap-4 p-4 sm:p-6" onSubmit={(event) => {
    event.preventDefault();
    void exportGuide.run(async (signal) => {
      const { width, height, area, line } = geometry(values);
      const { canvas, context } = createCanvas(width, height);
      context.fillStyle = values.color;
      context.fillRect(area.left, area.top, area.width, line);
      context.fillRect(area.left, area.top + area.height - line, area.width, line);
      context.fillRect(area.left, area.top + line, line, area.height - 2 * line);
      context.fillRect(area.left + area.width - line, area.top + line, line, area.height - 2 * line);
      const blob = await canvasBlob(canvas);
      signal.throwIfAborted();
      return blob;
    });
  }}>
    <div className="grid gap-3 sm:grid-cols-2">{guideFields.filter((field) => values.preset === "Custom" || !["width", "height"].includes(field.name)).map((field) =>
      <Control key={field.name} field={field} value={values[field.name]} change={(value) => change(field.name, value)} />)}</div>
    <UploadZone title="Optional video reference frame" accept={accept} multiple={false} autoSavePdf={false} onFiles={(files) => {
      preview.reset(); setFile(files[0]);
      void duration.run(signal => withLocalVideo(files[0], signal, video => video.duration));
    }} />
    {file && <>
      <p className="break-all text-sm">{file.name}</p>
      {duration.result && <MediaDurationDisplay duration={duration.result} />}
      {duration.result && Number(values.timestamp) >= duration.result &&
        <p role="alert" className="text-sm text-[var(--error)] dark:text-red-300">Choose a reference frame before the video ends.</p>}
      {preview.busy && <p role="status">Sampling the reference frame...</p>}
      <Control field={safeField} value={values.timestamp} change={(value) => change("timestamp", value)} />
      <div className="flex flex-wrap gap-2">
        <button className="btn btn-soft px-4 py-2" type="button" disabled={preview.busy} onClick={() => void preview.run((signal) =>
          withLocalVideo(file, signal, async (video) => {
            const time = numberIn(values.timestamp, 0, video.duration, "Frame time");
            await seekVideo(video, time, signal);
            const scale = Math.min(1, 800 / video.videoWidth, 450 / video.videoHeight);
            const { canvas, context } = createCanvas(Math.max(1, Math.round(video.videoWidth * scale)), Math.max(1, Math.round(video.videoHeight * scale)));
            context.drawImage(video, 0, 0, canvas.width, canvas.height);
            return canvasBlob(canvas);
          })
        )}>Sample frame</button>
        {preview.busy && <button className="btn btn-soft px-4 py-2" type="button" onClick={preview.reset}>Cancel sampling</button>}
      </div>
    </>}
    {shape && <figure className="grid gap-2">
      <figcaption className="text-sm font-semibold">Guide preview · {shape.width} × {shape.height} px</figcaption>
      <div className="relative mx-auto w-full max-w-md overflow-hidden rounded-xl bg-black" aria-label="Safe area guide preview" style={{ aspectRatio: shape.width + "/" + shape.height }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {url && <img src={url} alt="Sampled reference frame" className="absolute inset-0 size-full object-contain" />}
        <div aria-hidden="true" className="absolute border-solid" style={{
          left: shape.area.left / shape.width * 100 + "%", top: shape.area.top / shape.height * 100 + "%",
          width: shape.area.width / shape.width * 100 + "%", height: shape.area.height / shape.height * 100 + "%",
          borderColor: values.color, borderWidth: Math.max(1, Math.round(shape.line / 3)),
        }} />
      </div>
    </figure>}
    <p className="text-sm text-[var(--desc)]">Exports a transparent PNG guide for a video editor. Set margins for your destination. The optional reference frame is previewed locally.</p>
    <Actions label="Generate guide PNG" busy={exportGuide.busy} reset={() => {
      duration.reset(); preview.reset(); exportGuide.reset(); setFile(undefined); setValues(initialValues([...guideFields, safeField]));
    }} />
    <ToolError message={error || preview.error || exportGuide.error} />
    {exportGuide.result && shape && <ResultCard blob={exportGuide.result} filename="video-safe-area-guide.png" />}
  </form>;
}
