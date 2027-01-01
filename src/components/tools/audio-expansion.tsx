"use client";

import { GuidedInput, InputGuidance, MediaDurationDisplay, SuccessFeedback, segment } from "./media-guidance";

import { useState } from "react";
import { UploadZone } from "@/components/upload-zone";
import { ResultCard } from "@/components/result-card";
import { decodeAudio, encodeWav, renderWaveform } from "@/lib/local-audio";
import { mediaPlayerRef } from "@/lib/local-media";
import { Actions, Field, ToolError, useObjectUrl, useOperation } from "./expansion-shared";

const accept = {
  "audio/wav": [".wav"], "audio/mpeg": [".mp3"], "audio/ogg": [".ogg", ".oga"],
  "audio/flac": [".flac"], "audio/mp4": [".m4a"], "audio/aac": [".aac"],
};
const defaults = { start: "0", end: "", gain: "100", fadeIn: "1", fadeOut: "1" };
type Mode = "trim" | "volume" | "fade" | "waveform";
type Result = { blob: Blob; name: string; clipped?: number };

function AudioTool({ mode }: { mode: Mode }) {
  const [file, setFile] = useState<File | null>(null);
  const [settings, setSettings] = useState(defaults);
  const decoded = useOperation<AudioBuffer>();
  const output = useOperation<Result>();
  const buffer = decoded.result;
  const outputUrl = useObjectUrl(output.result?.blob ?? null);
  function reset() {
    decoded.reset(); output.reset(); setFile(null); setSettings(defaults);
  }
  function load(next: File) {
    reset(); setFile(next); void decoded.run((signal) => decodeAudio(next, signal));
  }
  function process() {
    if (!buffer) return;
    void output.run(async () => {
      if (mode === "waveform") return { blob: await renderWaveform(buffer), name: "waveform.png" };
      const end = mode === "trim" && settings.end !== "" ? Number(settings.end) : buffer.duration;
      const result = encodeWav(buffer, {
        start: mode === "trim" ? Number(settings.start) : 0, end,
        gain: mode === "volume" ? Number(settings.gain) / 100 : 1,
        fadeIn: mode === "fade" ? Number(settings.fadeIn) : 0, fadeOut: mode === "fade" ? Number(settings.fadeOut) : 0,
      });
      return { ...result, name: "audio-" + mode + ".wav" };
    });
  }
  const duration = buffer?.duration ?? 0;
  const range = segment(settings.start, settings.end, duration, true);
  const fadeError = Number(settings.fadeIn) + Number(settings.fadeOut) > duration + 1e-9
    ? "Combined fades must fit within " + duration + " seconds." : "";
  function numberField(key: keyof typeof defaults, label: string, max: number, placeholder?: string) {
    return <Field label={label}><GuidedInput className="input w-full" type="number" min="0" max={max} step="any" optional={key === "end"}
      error={key === "start" ? range.startError : key === "end" ? range.endError : key === "fadeOut" ? fadeError : ""}
      placeholder={placeholder} value={settings[key]} onChange={(event) => {
        output.reset();
        const value = event.target.value;
        setSettings((previous) => ({ ...previous, [key]: value }));
      }} /></Field>;
  }
  return <div className="grid gap-4">
      <UploadZone accept={accept} autoSavePdf={false} multiple={false} onFiles={([next]) => load(next)} title="Drop an audio file here"
      subtitle="Up to 16 MiB and 90 seconds. Mono or stereo. Codec support depends on your browser." />
    <form className="card grid gap-4 p-4 sm:p-6" onSubmit={(event) => { event.preventDefault(); process(); }}>
      {file && <p className="break-all font-semibold">{file.name}</p>}
      {decoded.busy && <p role="status">Decoding audio…</p>}
      <ToolError message={decoded.error || output.error} />
      {buffer && <>
        <MediaDurationDisplay audio duration={duration} length={mode === "trim" ? range.length : undefined} />
        {mode === "trim" && <InputGuidance>Leave the end blank to include the rest of the audio.</InputGuidance>}
        <p className="text-sm tabular-nums">{buffer.sampleRate.toLocaleString()} Hz · {buffer.numberOfChannels === 1 ? "Mono" : "Stereo"}</p>
        {mode !== "waveform" && <div className="grid gap-3 sm:grid-cols-2">
          {mode === "trim" && <>{numberField("start", "Start (seconds)", buffer.duration)}{numberField("end", "End (seconds)", buffer.duration, String(duration))}</>}
          {mode === "volume" && numberField("gain", "Gain (%)", 400)}
          {mode === "fade" && <>{numberField("fadeIn", "Fade in (seconds)", buffer.duration)}{numberField("fadeOut", "Fade out (seconds)", buffer.duration)}</>}
        </div>}
        <Actions label={mode === "waveform" ? "Generate waveform" : "Generate WAV"} busy={output.busy} reset={reset} />
      </>}
      {file && !buffer && <button type="button" className="btn btn-soft justify-self-start px-4 py-2" onClick={reset}>{decoded.busy ? "Cancel" : "Reset"}</button>}
      {output.result && <>
        <SuccessFeedback>Result ready.</SuccessFeedback>
        {Boolean(output.result.clipped) && <p role="alert">Clipping occurred in {output.result.clipped?.toLocaleString()} samples. Reduce gain to avoid distortion.</p>}
        {outputUrl && (mode === "waveform"
          ? <img src={outputUrl} alt="Audio waveform showing the minimum and maximum sample in each time bin" className="h-auto w-full rounded-xl" />
          : <audio ref={mediaPlayerRef} controls preload="metadata" className="w-full" src={outputUrl} aria-label="Processed audio" />)}
        <ResultCard blob={output.result.blob} filename={output.result.name} />
      </>}
    </form>
  </div>;
}

export const AudioTrimmer = () => <AudioTool mode="trim" />;
export const AudioVolume = () => <AudioTool mode="volume" />;
export const AudioFade = () => <AudioTool mode="fade" />;
export const AudioWaveform = () => <AudioTool mode="waveform" />;
