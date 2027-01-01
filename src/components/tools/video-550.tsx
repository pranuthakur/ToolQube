"use client";

import { InputGuidance, InlineValidationMessage, MediaDurationDisplay } from "./media-guidance";

import { useCallback, useRef, useState } from "react";
import { UploadZone } from "@/components/upload-zone";
import { ResultCard } from "@/components/result-card";
import { mediaPlayerRef } from "@/lib/local-media";
import { withLocalVideo } from "@/lib/local-video";
import { numberIn } from "@/lib/mission-550-input";
import { MAX_VIDEO_CLIPS, paintFit, sourceSize, videoSegments, withVideoBatch, withVideoRecording, type VideoOutput } from "@/lib/video-550";
import { channelMatrix, detectScenes, elapsedStamp, fadeOpacity, makePixelator, mixChannels, sharpenPixels } from "@/lib/video-effects-550";
import { writeLocalZip } from "@/lib/zip-550";
import { Actions, Output, ToolError, useObjectUrl, useOperation } from "./expansion-shared";
import { MediaControl } from "./media-control";
import { initialValues, type Input, type Values } from "./mission-550-shared";

const accept = { "video/mp4": [".mp4", ".m4v"], "video/webm": [".webm"], "video/ogg": [".ogv"], "video/quicktime": [".mov"] };
const numeric = (name: string, label: string, initial: string, min: number, max: number): Input => ({ name, label, initial, min, max, type: "number" });
const silentField: Input = { name: "silent", label: "Export without audio", type: "checkbox" };

function VideoResult({ output, name }: { output: VideoOutput; name: string }) {
  const url = useObjectUrl(output.blob);
  return <div className="grid min-w-0 gap-3">
    <video className="max-h-96 w-full rounded-xl bg-black" aria-label={name + " preview"} ref={mediaPlayerRef} src={url} controls playsInline preload="metadata" />
    <ResultCard blob={output.blob} filename={name + "." + output.extension}
      meta={output.width + " × " + output.height + " · " + output.duration.toFixed(2) + " s · " + (output.audio ? "With audio track" : "Silent output")} />
  </div>;
}
type VideoResults = { outputs: VideoOutput[]; zip?: Blob };
type TimelineTool = {
  action: string; name: string; fields: Input[]; multiple?: boolean;
  sourcePreview?: boolean; note?: string;
  process: (files: File[], values: Values, signal: AbortSignal, progress: (value: number) => void) => Promise<VideoResults>;
};

function VideoWorkspace({ tool }: { tool: TimelineTool }) {
  const [files, setFiles] = useState<File[]>([]);
  const [values, setValues] = useState(() => initialValues(tool.fields));
  const [progress, setProgress] = useState(0);
  const output = useOperation<VideoResults>();
  const inputUrl = useObjectUrl(tool.sourcePreview ? files[0] ?? null : null);
  const metadata = useOperation<number[]>();
  const durations = metadata.result;
  const total = durations?.reduce((sum, value) => sum + value, 0);
  const errors: Record<string, string> = {};
  if (tool.multiple) {
    for (const key of ["width", "height"]) {
      if (Number(values[key]) % 2) errors[key] = "Use an even number of pixels.";
    }
  }
  if (total && tool === split && values.times) {
    try { videoSegments(values.times, total); }
    catch (error) { if (error instanceof Error) errors.times = error.message; }
  }
  if (total && Number(values.in) + Number(values.out) > total) errors.out = "Combined fades must fit within the video.";
  function move(from: number, to: number) {
    output.reset();
    setFiles((previous) => {
      const next = [...previous];
      const [file] = next.splice(from, 1);
      next.splice(to, 0, file);
      return next;
    });
  }
  return <form className="card grid min-w-0 gap-4 p-4 sm:p-6" onSubmit={(event) => {
    event.preventDefault(); setProgress(0);
    void output.run((signal) => tool.process(files, values, signal, setProgress));
  }}>
    <UploadZone accept={accept} multiple={tool.multiple ?? false} autoSavePdf={false} onFiles={(picked) => {
      output.reset(); setFiles(picked); metadata.reset();
      if (picked.length && picked.length <= MAX_VIDEO_CLIPS) void metadata.run(async signal => {
        const seconds = [];
        for (const file of picked) {
          signal.throwIfAborted();
          seconds.push(await withLocalVideo(file, signal, video => video.duration));
        }
        return seconds;
      });
    }} />
    {metadata.busy && <p role="status">Reading clip durations…</p>}
    {metadata.error && !output.error && <ToolError message={metadata.error} />}
    {tool.multiple && <InputGuidance>Select 2–6 clips together, up to 128 MiB total. The first clip cannot move up and the last cannot move down.</InputGuidance>}
    {tool === split && <InputGuidance>Enter 1–12 increasing times in seconds, separated by commas. Leave at least 0.4 seconds per segment.</InputGuidance>}
    {total !== undefined && <>
      {tool.multiple ? <p role="status">Combined duration: {total} s</p> : <MediaDurationDisplay duration={total} />}
      {(total > 60 || durations?.some(d => d < 0.4)) && <InlineValidationMessage>Use clips of at least 0.4 seconds each and up to 60 seconds total.</InlineValidationMessage>}
    </>}
    {inputUrl && <video className="max-h-80 w-full rounded-xl bg-black" aria-label="Original video" ref={mediaPlayerRef} src={inputUrl} controls playsInline preload="metadata" />}
    {!!files.length && <ol className="grid min-w-0 gap-2">
      {files.map((file, index) => <li className="flex flex-wrap items-center gap-2 rounded-xl bg-[var(--elevated)] p-3" key={index}>
        <span className="min-w-0 flex-1 break-all text-sm">{file.name}</span>
        {tool.multiple && <>
          <button type="button" className="btn btn-soft px-3 py-2" disabled={index === 0} aria-label={"Move " + file.name + " up"} onClick={() => move(index, index - 1)}>Move up</button>
          <button type="button" className="btn btn-soft px-3 py-2" disabled={index === files.length - 1} aria-label={"Move " + file.name + " down"} onClick={() => move(index, index + 1)}>Move down</button>
        </>}
      </li>)}
    </ol>}
    <div className="grid gap-3 sm:grid-cols-2">
      {tool.fields.map((field) => <MediaControl error={errors[field.name]} key={field.name} field={field} value={values[field.name]} change={(value) => {
        output.reset(); setValues((old) => ({ ...old, [field.name]: value }));
      }} />)}
    </div>
    {tool.note && <p className="text-sm text-[var(--desc)]">{tool.note}</p>}
    <p className="text-sm text-[var(--desc)]">Local exports use supported MP4 or WebM codecs. Keep this tab visible during recording. {tool.fields.includes(silentField) && "Select silent output if your browser cannot record audio. Sources without audio stay silent."}</p>
    <Actions label={tool.action} busy={output.busy} reset={() => {
      output.reset(); metadata.reset(); setFiles([]); setValues(initialValues(tool.fields));
    }} />
    {output.busy && <progress max={1} value={progress || undefined} aria-label="Local video export progress" className="w-full" />}
    <ToolError message={output.error} />
    {output.result?.outputs.map((video, index) =>
      <VideoResult key={index} output={video} name={tool.name + (output.result!.outputs.length > 1 ? "-" + (index + 1) : "")} />)}
    {output.result?.zip && <ResultCard blob={output.result.zip} filename={tool.name + ".zip"} preview={false} />}
  </form>;
}

const merge: TimelineTool = {
  action: "Merge clips", name: "merged-video", multiple: true,
  fields: [
    numeric("width", "Output width", "1280", 2, 1920), numeric("height", "Output height", "720", 2, 1080),
    { name: "fit", label: "Clip fit", choices: ["Contain", "Cover", "Stretch"] },
    { name: "padding", label: "Padding color", type: "color", initial: "#000000" }, silentField,
  ],
  async process(files, values, signal, progress) {
    if (files.length < 2 || files.length > MAX_VIDEO_CLIPS) throw new Error("Choose two to six video clips.");
    const width = numberIn(values.width, 2, 1920, "Width", true);
    const height = numberIn(values.height, 2, 1080, "Height", true);
    const silent = values.silent === "true";
    return withVideoRecording(silent, signal, (record) => withVideoBatch(files, signal, async (videos) => ({
      outputs: [await record(videos.map((video) => ({ video, start: 0, end: video.duration })), {
        width, height, silent, progress,
        mergePaint: (context, frame) => paintFit(context, frame, values.fit, values.padding),
        paint: (context, video) => paintFit(context, video, values.fit, values.padding),
      })],
    })));
  },
};

const split: TimelineTool = {
  action: "Split video", name: "video-segment",
  fields: [{ name: "times", label: "Split timestamps (seconds)", limit: 300 }, silentField],
  async process(files, values, signal, progress) {
    if (files.length !== 1) throw new Error("Choose one video to split.");
    const silent = values.silent === "true";
    return withVideoRecording(silent, signal, (record) => withVideoBatch(files, signal, async ([video]) => {
      if (video.duration > 60) throw new Error("Choose a video of no more than 60 seconds.");
      const slices = videoSegments(values.times, video.duration);
      const size = sourceSize(video);
      const outputs: VideoOutput[] = [];
      let bytes = 0;
      for (const [index, slice] of slices.entries()) {
        const result = await record([{ video, ...slice }], {
          ...size, silent, progress: (fraction) => progress((index + fraction) / slices.length),
          paint: (context, element) => paintFit(context, element, "Contain", "#000000"),
        });
        bytes += result.blob.size;
        if (bytes > 64 * 1024 * 1024) throw new Error("Combined segments exceed 64 MiB.");
        outputs.push(result);
      }
      const { default: Zip } = await import("jszip");
      signal.throwIfAborted();
      const archive = new Zip();
      outputs.forEach((result, index) => archive.file("video-segment-" + (index + 1) + "." + result.extension, result.blob));
      const zip = await writeLocalZip(archive, 65 * 1024 * 1024, signal);
      return { outputs, zip };
    }));
  },
};

export const VideoMerger = () => <VideoWorkspace tool={merge} />;
export const VideoSplitter = () => <VideoWorkspace tool={split} />;

type EffectKey = "fade" | "mixer" | "temperature" | "sharpen" | "pixelate" | "timestamp";
const color = (name: string, label: string, initial: string): Input => ({ name, label, initial, type: "color" });
const effects: Record<EffectKey, Omit<TimelineTool, "process">> = {
  fade: { action: "Export faded video", name: "video-fade", fields: [
    numeric("in", "Fade in (seconds)", "0.4", 0, 60), numeric("out", "Fade out (seconds)", "0.4", 0, 60),
    color("color", "Fade color", "#000000"), { name: "audioFade", label: "Fade embedded audio", type: "checkbox" }, silentField,
  ] },
  mixer: { action: "Export remixed video", name: "video-channel-mix", fields: [
    ...["Red", "Green", "Blue"].flatMap((output) => ["Red", "Green", "Blue"].map((input) =>
      numeric(output[0].toLowerCase() + input[0].toLowerCase(), output + " output from " + input.toLowerCase() + " (%)", input === output ? "100" : "0", -200, 200))),
    silentField,
  ], note: "Each output channel combines three input channels. Negative weights subtract a channel. Out-of-range values are clipped, and export is limited to 960 × 540." },
  temperature: { action: "Export color adjustment", name: "video-temperature", fields: [
    numeric("warm", "Temperature (cool −100 to warm 100)", "20", -100, 100), numeric("tint", "Tint (magenta −100 to green 100)", "0", -100, 100), silentField,
  ], note: "Applies approximate RGB channel gains. Values describe a visual adjustment rather than a measured color temperature. Export is limited to 960 × 540." },
  sharpen: { action: "Export sharpened video", name: "video-sharpened", fields: [
    numeric("amount", "Sharpening strength (%)", "30", 0, 100), silentField,
  ], note: "A bounded four-neighbor filter enhances local contrast and can amplify existing noise. Export is limited to 640 × 360." },
  pixelate: { action: "Export pixelated video", name: "video-pixelated", fields: [
    numeric("block", "Block size (px)", "16", 2, 128), { name: "mode", label: "Pixelation area", choices: ["Full frame", "Rectangle"] },
    numeric("x", "Rectangle left (%)", "25", 0, 99), numeric("y", "Rectangle top (%)", "25", 0, 99),
    numeric("w", "Rectangle width (%)", "50", 1, 100), numeric("h", "Rectangle height (%)", "50", 1, 100), silentField,
  ], note: "Rectangle coordinates are percentages of the output canvas. Pixelation is a visual effect and can leave recognizable detail." },
  timestamp: { action: "Export timestamped video", name: "video-timestamp", fields: [
    numeric("offset", "Starting time (seconds)", "0", 0, 359999), { name: "format", label: "Timestamp format", choices: ["HH:MM:SS", "HH:MM:SS.mmm", "Seconds (decimal)"] },
    { name: "position", label: "Position", choices: ["Bottom left", "Bottom right", "Top left", "Top right"] },
    numeric("size", "Text size (px at export resolution)", "26", 8, 160), color("color", "Text color", "#ffffff"), silentField,
  ] },

};

function createEffect(effect: EffectKey): TimelineTool {
  const definition = effects[effect];
  return {
    ...definition, sourcePreview: true,
    async process(files, values, signal, progress) {
      if (files.length !== 1) throw new Error("Choose one video.");
      const silent = values.silent === "true";
      return withVideoRecording(silent, signal, (record) => withVideoBatch(files, signal, async ([video]) => {
        if (video.duration > 60) throw new Error("Choose a video of no more than 60 seconds.");
        let size = sourceSize(video);
        const maximum = effect === "sharpen" ? 640 : effect === "mixer" || effect === "temperature" ? 960 : 1920;
        if (maximum < 1920) {
          const scale = Math.min(1, maximum / size.width, maximum * 0.5625 / size.height);
          size = { width: Math.max(2, Math.floor(size.width * scale / 2) * 2), height: Math.max(2, Math.floor(size.height * scale / 2) * 2) };
        }
        let paintEffect: ((context: CanvasRenderingContext2D, elapsed: number) => void) | undefined;
        let fade: { start: number; end: number } | undefined;
        if (effect === "fade") {
          const fadeIn = numberIn(values.in, 0, video.duration, "Fade in");
          const fadeOut = numberIn(values.out, 0, video.duration, "Fade out");
          if (fadeIn + fadeOut > video.duration) throw new Error("Combined fades must fit within the video.");
          if (values.audioFade === "true" && !silent) fade = { start: fadeIn, end: fadeOut };
          paintEffect = (context, time) => {
            context.save();
            context.globalAlpha = fadeOpacity(time, video.duration, fadeIn, fadeOut);
            context.fillStyle = values.color;
            context.fillRect(0, 0, size.width, size.height);
            context.restore();
          };
        } else if (effect === "mixer" || effect === "temperature") {
          const warm = effect === "temperature" ? numberIn(values.warm, -100, 100, "Temperature") / 100 : 0;
          const tint = effect === "temperature" ? numberIn(values.tint, -100, 100, "Tint") / 100 : 0;
          const matrix = effect === "mixer" ? channelMatrix(values) : [[1 + warm * .25 - tint * .06, 0, 0], [0, 1 + tint * .24, 0], [0, 0, 1 - warm * .25 - tint * .06]];
          paintEffect = (context) => {
            const pixels = context.getImageData(0, 0, size.width, size.height);
            mixChannels(pixels.data, matrix);
            context.putImageData(pixels, 0, 0);
          };
        } else if (effect === "sharpen") {
          const amount = numberIn(values.amount, 0, 100, "Sharpening strength") / 100;
          const target = new ImageData(size.width, size.height);
          paintEffect = (context) => {
            sharpenPixels(context.getImageData(0, 0, size.width, size.height), target, amount);
            context.putImageData(target, 0, 0);
          };
        } else if (effect === "pixelate") {
          paintEffect = makePixelator(values, size.width, size.height);
        } else if (effect === "timestamp") {
          const offset = numberIn(values.offset, 0, 359999, "Starting time");
          const fontSize = Math.min(size.height / 4, numberIn(values.size, 8, 160, "Text size"));
          const right = values.position.endsWith("right");
          const top = values.position.startsWith("Top");
          paintEffect = (context, time) => {
            const margin = Math.max(2, fontSize * .4);
            context.save();
            context.font = "600 " + fontSize + "px monospace";
            context.textAlign = right ? "right" : "left";
            context.textBaseline = top ? "top" : "bottom";
            const x = right ? size.width - margin : margin;
            const y = top ? margin : size.height - margin;
            const text = elapsedStamp(time, offset, values.format);
            context.lineWidth = Math.max(1, fontSize / 10);
            context.strokeStyle = "#000000";
            context.fillStyle = values.color;
            context.strokeText(text, x, y, size.width - margin * 2);
            context.fillText(text, x, y, size.width - margin * 2);
            context.restore();
          };
        }
        return { outputs: [await record([{ video, start: 0, end: video.duration }], {
          ...size, silent, progress, fade,
          paint(context, element, time) {
            paintFit(context, element, "Contain", "#000000");
            paintEffect?.(context, time);
          },
        })] };
      }));
    },
  };
}

export const VideoFade = () => <VideoWorkspace tool={createEffect("fade")} />;
export const VideoChannelMixer = () => <VideoWorkspace tool={createEffect("mixer")} />;
export const VideoColorTemperature = () => <VideoWorkspace tool={createEffect("temperature")} />;
export const VideoSharpen = () => <VideoWorkspace tool={createEffect("sharpen")} />;
export const VideoPixelation = () => <VideoWorkspace tool={createEffect("pixelate")} />;
export const VideoTimestamp = () => <VideoWorkspace tool={createEffect("timestamp")} />;

const sceneFields = [numeric("threshold", "Sensitivity threshold (%)", "20", 1, 90), numeric("interval", "Minimum sample interval (seconds)", "0.25", .2, 10)];
export function VideoSceneDetector() {
  const [file, setFile] = useState<File>();
  const [values, setValues] = useState(() => initialValues(sceneFields));
  const [progress, setProgress] = useState(0);
  const player = useRef<HTMLVideoElement | null>(null);
  const attachPlayer = useCallback((element: HTMLVideoElement | null) => {
    player.current = element;
    const release = mediaPlayerRef(element);
    return () => { player.current = null; release?.(); };
  }, []);
  const url = useObjectUrl(file ?? null);
  const output = useOperation<Awaited<ReturnType<typeof detectScenes>>>();
  return <form className="card grid min-w-0 gap-4 p-4 sm:p-6" onSubmit={(event) => {
    event.preventDefault(); setProgress(0);
    void output.run((signal) => {
      if (!file) throw new Error("Choose a video.");
      const threshold = numberIn(values.threshold, 1, 90, "Sensitivity threshold") / 100;
      const interval = numberIn(values.interval, .2, 10, "Sample interval");
      return withLocalVideo(file, signal, (video) => detectScenes(video, threshold, interval, signal, setProgress));
    });
  }}>
    <UploadZone accept={accept} multiple={false} autoSavePdf={false} onFiles={(files) => { output.reset(); setFile(files[0]); }} />
    {file && <p className="break-all text-sm">{file.name}</p>}
    {url && <video className="max-h-96 w-full rounded-xl bg-black" src={url} controls playsInline preload="metadata" aria-label="Scene preview" ref={attachPlayer} />}
    <div className="grid gap-3 sm:grid-cols-2">{sceneFields.map((field) => <MediaControl key={field.name} field={field} value={values[field.name]}
      change={(value) => { output.reset(); setValues((old) => ({ ...old, [field.name]: value })); }} />)}</div>
    <p className="text-sm text-[var(--desc)]">Heuristic RGB differences across up to 240 sampled frames. Lower thresholds flag more motion and lighting changes. Reported times have sample-interval precision.</p>
    <Actions label="Detect scene changes" busy={output.busy} reset={() => { output.reset(); setFile(undefined); setValues(initialValues(sceneFields)); }} />
    {output.busy && <progress className="w-full" max={1} value={progress || undefined} aria-label="Scene analysis progress" />}
    <ToolError message={output.error} />
    {output.result && <>
      <p role="status" className="text-sm">{output.result.candidates.length} candidates from {output.result.sampledFrames} frames at {output.result.interval.toFixed(2)} s intervals.</p>
      <ul className="grid gap-2">{output.result.candidates.map(({ seconds, score }) =>
        <li key={seconds}><button type="button" className="btn btn-soft px-4 py-2" onClick={() => {
          if (player.current) player.current.currentTime = seconds;
        }}>{seconds.toFixed(2)} s · {(score * 100).toFixed(1)}% difference</button></li>)}</ul>
      <Output filename="scene-changes.csv" value={["timestamp_seconds,mean_rgb_difference",
        ...output.result.candidates.map(({ seconds, score }) => seconds.toFixed(3) + "," + score.toFixed(5))].join("\n")} />
    </>}
  </form>;
}
