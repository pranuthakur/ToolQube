"use client";

import { GuidedInput, InputGuidance } from "./media-guidance";

import { useState } from "react";
import { UploadZone } from "@/components/upload-zone";
import { ResultCard } from "@/components/result-card";
import { decodeAudio } from "@/lib/local-audio";
import { mediaPlayerRef } from "@/lib/local-media";
import { changeSpeed, encodeWavChannels, MERGE_FILE_LIMIT, MERGE_TOTAL_SECONDS, mergeChannels, resampleChannel, reverseChannel, silenceChannels, SILENCE_MAX_SECONDS, stereoToMono } from "@/lib/audio-450";
import { Actions, Field, Select, ToolError, useObjectUrl, useOperation } from "./expansion-shared";

const accept = {
  "audio/wav": [".wav"], "audio/mpeg": [".mp3"], "audio/ogg": [".ogg", ".oga"],
  "audio/flac": [".flac"], "audio/mp4": [".m4a"], "audio/aac": [".aac"],
};

type Mode = "merge" | "speed" | "reverse" | "normalize" | "mono" | "silence";

function bufferChannels(buffer: AudioBuffer) {
  return Array.from({ length: buffer.numberOfChannels }, (_, i) => buffer.getChannelData(i).slice());
}

function AudioTool({ mode }: { mode: Mode }) {
  const [files, setFiles] = useState<File[]>([]);
  const [decoded, setDecoded] = useState<AudioBuffer[]>([]);
  const [factor, setFactor] = useState("1.5");
  const [targetDb, setTargetDb] = useState("-1");
  const [mixMode, setMixMode] = useState("average");
  const [duration, setDuration] = useState("5");
  const [rate, setRate] = useState("44100");
  const [channels, setChannels] = useState("2");
  const decodeOp = useOperation<AudioBuffer[]>();
  const output = useOperation<{ blob: Blob; name: string; note?: string }>();
  const outputUrl = useObjectUrl(output.result?.blob ?? null);
  const busy = decodeOp.busy || output.busy;

  const reset = () => {
    decodeOp.reset(); output.reset(); setFiles([]); setDecoded([]); setFactor("1.5"); setTargetDb("-1");
    setMixMode("average"); setDuration("5"); setRate("44100"); setChannels("2");
  };

  async function decodeAll(list: File[]) {
    setDecoded([]);
    await decodeOp.run(async (signal) => {
      const buffers: AudioBuffer[] = [];
      let total = 0;
      for (const file of list) {
        signal.throwIfAborted();
        const buffer = await decodeAudio(file, signal);
        total += buffer.duration;
        if (total > MERGE_TOTAL_SECONDS) throw new Error("Combined audio is limited to " + MERGE_TOTAL_SECONDS + " seconds.");
        buffers.push(buffer);
      }
      setDecoded(buffers);
      return buffers;
    });
  }

  function load(list: File[]) {
    reset();
    if (mode === "silence") return;
    const capped = list.slice(0, mode === "merge" ? MERGE_FILE_LIMIT : 1);
    setFiles(capped);
    if (mode !== "merge" && capped.length > 1) setFiles([capped[0]]);
    void decodeAll(mode === "merge" ? capped : capped.slice(0, 1));
  }

  function process() {
    if (mode === "silence") {
      void output.run(() => {
        const seconds = Number(duration);
        if (!Number.isFinite(seconds) || seconds <= 0 || seconds > SILENCE_MAX_SECONDS) throw new Error("Duration must be 0–" + SILENCE_MAX_SECONDS + " seconds.");
        const sampleRate = Number(rate);
        if (![8000, 11025, 16000, 22050, 24000, 32000, 44100, 48000].includes(sampleRate)) throw new Error("Choose a supported sample rate.");
        const channelCount = Number(channels);
        if (![1, 2].includes(channelCount)) throw new Error("Choose mono or stereo.");
        const frames = Math.round(seconds * sampleRate);
        return { blob: encodeWavChannels(silenceChannels(frames, channelCount, sampleRate), sampleRate), name: "silence-" + seconds + "s.wav" };
      });
      return;
    }
    if (!decoded.length) return;
    void output.run(async () => {
      if (mode === "merge") {
        const targetRate = Math.max(...decoded.map((b) => b.sampleRate));
        const parts = decoded.map((buffer) => {
          const channels = bufferChannels(buffer).map((data) => resampleChannel(data, buffer.sampleRate, targetRate));
          return channels;
        });
        const merged = mergeChannels(parts, targetRate);
        return { blob: encodeWavChannels(merged.map((p) => p[0]), targetRate), name: "merged-audio.wav" };
      }
      const buffer = decoded[0];
      const channels = bufferChannels(buffer);
      const rate = buffer.sampleRate;
      if (mode === "speed") {
        const f = Number(factor);
        if (!Number.isFinite(f) || f <= 0 || f > 4) throw new Error("Speed factor must be greater than 0 and at most 4.");
        const out = channels.map((data) => changeSpeed(data, f));
        return {
          blob: encodeWavChannels(out, rate),
          name: "audio-speed-" + f + "x.wav",
          note: "Speed changes pitch: " + f + "× is " + (f > 1 ? "higher" : "lower") + " pitched. Duration becomes " + (buffer.duration / f).toFixed(3) + " s.",
        };
      }
      if (mode === "reverse") {
        const out = channels.map(reverseChannel);
        return { blob: encodeWavChannels(out, rate), name: "audio-reversed.wav" };
      }
      if (mode === "normalize") {
        const target = Number(targetDb);
        // Shared gain across channels preserves stereo balance and prevents clipping.
        let peak = 0;
        for (const data of channels) for (const sample of data) peak = Math.max(peak, Math.abs(sample));
        const targetLinear = 10 ** (target / 20);
        const gain = peak === 0 ? 1 : targetLinear / peak;
        const out = channels.map((data) => {
          const scaled = new Float32Array(data.length);
          for (let i = 0; i < data.length; i++) scaled[i] = data[i] * gain;
          return scaled;
        });
        const gainDb = peak === 0 ? 0 : 20 * Math.log10(gain);
        return {
          blob: encodeWavChannels(out, rate), name: "audio-normalized.wav",
          note: peak === 0 ? "The input is silent; no gain was applied." : "Applied " + gainDb.toFixed(1) + " dB gain to reach " + target + " dBFS peak.",
        };
      }
      if (mode === "mono") {
        const out = [stereoToMono(channels, mixMode as "average" | "left" | "right")];
        return { blob: encodeWavChannels(out, rate), name: "audio-mono.wav" };
      }
      throw new Error("Unknown mode.");
    });
  }

  const singleReady = mode !== "merge" && decoded.length === 1;
  const mergeReady = mode === "merge" && decoded.length >= 2;
  const ready = mode === "silence" || singleReady || mergeReady;
  const totalSeconds = decoded.reduce((sum, b) => sum + b.duration, 0);

  return <div className="grid gap-4">
    {mode !== "silence" && <UploadZone accept={accept} autoSavePdf={false} multiple={mode === "merge"}
      onFiles={(list) => load(list)} title={mode === "merge" ? "Drop audio files here" : "Drop an audio file here"}
      subtitle={mode === "merge" ? "Up to " + MERGE_FILE_LIMIT + " files, 16 MiB each, combined 120 seconds" : "Up to 16 MiB and 90 seconds. Codec support depends on your browser."} />}
    <form className="card grid gap-4 p-4 sm:p-6" onSubmit={(event) => { event.preventDefault(); process(); }}>
      {mode === "merge" && files.length > 0 && <ul className="grid gap-1 text-sm">
        {files.map((file, index) => <li key={index} className="flex items-center justify-between gap-2 rounded-lg bg-[var(--elevated)] px-3 py-1.5">
          <span className="min-w-0 truncate">{index + 1}. {file.name}</span>
          <button type="button" className="btn btn-soft px-2 py-1 text-xs" onClick={() => {
            const next = files.filter((_, i) => i !== index);
            setFiles(next);
            // Decoded buffers are already aligned with `files`; dropping one
            // entry needs no re-decode. Only a still-running decode must restart.
            if (decoded.length === files.length) setDecoded(decoded.filter((_, j) => j !== index));
            else void decodeAll(next);
          }}>Remove</button>
        </li>)}
      </ul>}
      {decoded.length > 0 && <p className="text-sm tabular-nums">
        {decoded.length === 1 ? decoded[0].duration.toFixed(3) + " s · " + decoded[0].sampleRate.toLocaleString() + " Hz · " + (decoded[0].numberOfChannels === 1 ? "Mono" : "Stereo")
          : decoded.length + " files · " + totalSeconds.toFixed(3) + " s combined"}
      </p>}
      {mode === "merge" && decoded.length === 1 && <InputGuidance>Select at least two audio files together to merge them.</InputGuidance>}
      {mode === "speed" && singleReady && Number(factor) >= 0.25 && Number(factor) <= 4 &&
        <InputGuidance>Expected output: ≈ {Number((totalSeconds / Number(factor)).toPrecision(6))} s. Speed also changes pitch.</InputGuidance>}
      {mode === "speed" && singleReady && <Field label="Speed factor (0.25–4)"><GuidedInput className="input w-full" type="number" min="0.25" max="4" step="any" value={factor}
        onChange={(e) => { output.reset(); setFactor(e.target.value); }} /></Field>}
      {mode === "normalize" && singleReady && <Field label="Target peak level (dBFS, −60 to 0)"><GuidedInput className="input w-full" type="number" min="-60" max="0" step="any" value={targetDb}
        onChange={(e) => { output.reset(); setTargetDb(e.target.value); }} /></Field>}
      {mode === "mono" && singleReady && <Select label="Channel mix" value={mixMode} choices={["average", "left", "right"]}
        change={(v) => { output.reset(); setMixMode(v); }} />}
      {mode === "silence" && <div className="grid gap-3 sm:grid-cols-3">
        <Field label="Duration (seconds)"><GuidedInput className="input w-full" type="number" min="0.1" max={SILENCE_MAX_SECONDS} step="any" value={duration}
          onChange={(e) => { output.reset(); setDuration(e.target.value); }} /></Field>
        <Field label="Sample rate"><select className="input w-full" value={rate} onChange={(e) => { output.reset(); setRate(e.target.value); }}>
          {[8000, 11025, 16000, 22050, 24000, 32000, 44100, 48000].map((r) => <option key={r} value={r}>{r} Hz</option>)}
        </select></Field>
        <Field label="Channels"><select className="input w-full" value={channels} onChange={(e) => { output.reset(); setChannels(e.target.value); }}>
          <option value="1">Mono</option><option value="2">Stereo</option>
        </select></Field>
      </div>}
      <ToolError message={decodeOp.error || output.error} />
      {ready && <Actions label={mode === "silence" ? "Generate silence" : mode === "merge" ? "Merge audio" : "Generate WAV"} busy={busy} reset={reset} />}
      {files.length > 0 && !decoded.length && !busy && <button type="button" className="btn btn-soft justify-self-start px-4 py-2" onClick={reset}>Reset</button>}
      {output.result && <>
        {output.result.note && <p className="text-sm text-[var(--desc)]">{output.result.note}</p>}
        <audio ref={mediaPlayerRef} controls preload="metadata" className="w-full" src={outputUrl} aria-label="Processed audio" />
        <ResultCard blob={output.result.blob} filename={output.result.name} />
      </>}
    </form>
  </div>;
}

export const AudioMerger = () => <AudioTool mode="merge" />;
export const AudioSpeedChanger = () => <AudioTool mode="speed" />;
export const AudioReverser = () => <AudioTool mode="reverse" />;
export const AudioNormalizer = () => <AudioTool mode="normalize" />;
export const StereoToMono = () => <AudioTool mode="mono" />;
export const AudioSilenceGenerator = () => <AudioTool mode="silence" />;
