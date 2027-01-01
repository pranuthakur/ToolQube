"use client";

import { GuidedInput, InputGuidance, MediaDurationDisplay, segment } from "./media-guidance";

import { useState } from "react";
import { UploadZone } from "@/components/upload-zone";
import { ResultCard } from "@/components/result-card";
import { decodeAudio } from "@/lib/local-audio";
import { mediaPlayerRef } from "@/lib/local-media";
import {
  applyCompressor, applyEqualizer, BIT_DEPTHS, detectSilence, encodeWavPcm, EQ_PRESETS,
  extractChannel, loopChannels, monoToStereo, removeSilence, resampleBuffer, toneChannels, type BitDepth, type WaveShape,
} from "@/lib/audio-500";
import { encodeWavChannels } from "@/lib/audio-450";
import { Actions, Field, Select, ToolError, useObjectUrl, useOperation } from "./expansion-shared";

const accept = {
  "audio/wav": [".wav"], "audio/mpeg": [".mp3"], "audio/ogg": [".ogg", ".oga"],
  "audio/flac": [".flac"], "audio/mp4": [".m4a"], "audio/aac": [".aac"],
};

type Output = { blob: Blob; name: string; note?: string };

function useDecodedAudio() {
  const [file, setFile] = useState<File | null>(null);
  const [buffer, setBuffer] = useState<AudioBuffer | null>(null);
  const decode = useOperation<AudioBuffer>();
  const output = useOperation<Output>();
  const outputUrl = useObjectUrl(output.result?.blob ?? null);
  function load(list: File[]) {
    decode.reset(); output.reset(); setBuffer(null);
    const next = list[0];
    if (!next) return;
    setFile(next);
    void decode.run(async (signal) => {
      const decoded = await decodeAudio(next, signal);
      setBuffer(decoded);
      return decoded;
    });
  }
  function reset() {
    decode.reset(); output.reset(); setFile(null); setBuffer(null);
  }
  return { file, buffer, decode, output, outputUrl, load, reset, busy: decode.busy || output.busy };
}

function channelsOf(buffer: AudioBuffer) {
  return Array.from({ length: buffer.numberOfChannels }, (_, i) => buffer.getChannelData(i).slice());
}

function SegmentRow({ segment, index }: { segment: { blob: Blob }; index: number }) {
  const url = useObjectUrl(segment.blob);
  return <li className="flex flex-wrap items-center gap-3 rounded-xl bg-[var(--elevated)] p-3">
    <span className="text-sm font-semibold">Segment {index + 1}</span>
    <audio controls preload="none" className="h-9 w-full max-w-xs" src={url} aria-label={"Segment " + (index + 1)} />
    <ResultCard blob={segment.blob} filename={"segment-" + (index + 1) + ".wav"} />
  </li>;
}

/* 13 — Audio Splitter */
export function AudioSplitter() {
  const { file, buffer, decode, output, outputUrl, load, reset, busy } = useDecodedAudio();
  const [points, setPoints] = useState("");
  const [segments, setSegments] = useState<{ start: number; end: number; blob: Blob }[] | null>(null);

  const marks = points.trim().split(/[,\s]+/).map(Number).sort((a, b) => a - b);
  const splitError = buffer && points.trim() && (marks.length > 20 ||
    marks.some((mark, i) => !Number.isFinite(mark) || mark - (marks[i - 1] ?? 0) < 0.05 || buffer.duration - mark < 0.05))
    ? "Enter up to 20 points inside the audio, leaving at least 0.05 seconds per segment." : "";
  function split() {
    if (!buffer) return;
    void output.run(() => {
      const duration = buffer.duration;
      const marks = points.split(/[,\s]+/).map(Number).filter((n) => Number.isFinite(n) && n > 0 && n < duration).sort((a, b) => a - b);
      if (marks.length > 20) throw new Error("At most 20 split points are supported.");
      const bounds: { start: number; end: number }[] = [];
      let cursor = 0;
      for (const mark of marks) {
        if (mark - cursor < 0.05) continue;
        bounds.push({ start: cursor, end: mark });
        cursor = mark;
      }
      if (duration - cursor < 0.05) throw new Error("The last split point leaves no audio — add an earlier point or clear the field.");
      bounds.push({ start: cursor, end: duration });
      if (bounds.length > 24) throw new Error("At most 24 segments are supported.");
      const rate = buffer.sampleRate;
      const channels = channelsOf(buffer);
      const parts = bounds.map(({ start, end }) => {
        const first = Math.round(start * rate);
        const last = Math.round(end * rate);
        return channels.map((data) => data.slice(first, last));
      });
      const blobs = parts.map((part, index) => ({
        start: bounds[index].start,
        end: bounds[index].end,
        blob: encodeWavChannels(part, rate),
      }));
      setSegments(blobs);
      return { blob: blobs[0].blob, name: "segment-1.wav", note: blobs.length + " segments created (" + bounds.map((b) => b.start.toFixed(2) + "–" + b.end.toFixed(2)).join(", ") + " s)." };
    });
  }

  async function downloadAll() {
    if (!segments) return;
    const { default: JSZip } = await import("jszip");
    const zip = new JSZip();
    segments.forEach((segment, index) => zip.file("segment-" + (index + 1) + ".wav", segment.blob));
    const blob = await zip.generateAsync({ type: "blob" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "audio-segments.zip";
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  }

  return <div className="grid gap-4">
    <UploadZone accept={accept} autoSavePdf={false} multiple={false} onFiles={files => { setSegments(null); load(files); }} title="Drop an audio file here"
      subtitle="Up to 16 MiB and 90 seconds. Split points are in seconds." />
    <form className="card grid gap-4 p-4 sm:p-6" onSubmit={(event) => { event.preventDefault(); split(); }}>
      {file && <p className="break-all font-semibold">{file.name}</p>}
      {decode.busy && <p role="status">Decoding audio...</p>}
      {buffer && <p className="text-sm tabular-nums">{buffer.duration.toFixed(3)} s · {buffer.sampleRate.toLocaleString()} Hz · {buffer.numberOfChannels === 1 ? "Mono" : "Stereo"}</p>}
      {buffer && <Field label="Split points (seconds, comma separated)"><GuidedInput optional error={splitError} className="input w-full font-mono" value={points}
        onChange={(e) => { output.reset(); setSegments(null); setPoints(e.target.value); }} placeholder="Seconds, separated by commas" /></Field>}
      <ToolError message={decode.error || output.error} />
      {buffer && <Actions label="Split audio" busy={busy} reset={() => { reset(); setPoints(""); setSegments(null); }} />}
      {segments && <>
        <p className="text-sm font-semibold">{segments.length} segments</p>
        <ul className="grid gap-2">
          {segments.map((segment, index) => <SegmentRow key={index} segment={segment} index={index} />)}
        </ul>
        <button type="button" className="btn btn-primary justify-self-start px-4 py-2" onClick={() => void downloadAll()}>Download all as ZIP</button>
      </>}
      {output.result && !segments && <audio ref={mediaPlayerRef} controls className="w-full" src={outputUrl} aria-label="Preview" />}
    </form>
  </div>;
}

/* 14 — Audio Channel Extractor */
export function AudioChannelExtractor() {
  const { file, buffer, decode, output, outputUrl, load, reset } = useDecodedAudio();
  const [channel, setChannel] = useState("0");
  // Clamp to the loaded file's channel count: a stereo "right" selection must
  // not leak into a subsequently loaded mono file (the select only offers
  // valid options, so the displayed value and the processed index must agree).
  const channelIndex = buffer ? Math.min(Number(channel), buffer.numberOfChannels - 1) : 0;
  return <div className="grid gap-4">
    <UploadZone accept={accept} autoSavePdf={false} multiple={false} onFiles={load} title="Drop an audio file here"
      subtitle="Mono and stereo files up to 16 MiB and 90 seconds." />
    <form className="card grid gap-4 p-4 sm:p-6" onSubmit={(event) => {
      event.preventDefault();
      if (!buffer) return;
      void output.run(() => {
        const channels = extractChannel(channelsOf(buffer), channelIndex);
        const label = channelIndex === 0 ? "left" : "right";
        return { blob: encodeWavChannels(channels, buffer.sampleRate), name: "audio-" + label + "-channel.wav" };
      });
    }}>
      {file && <p className="break-all font-semibold">{file.name}</p>}
      {decode.busy && <p role="status">Decoding audio...</p>}
      {buffer && <>
        <p className="text-sm tabular-nums">{buffer.duration.toFixed(3)} s · {buffer.numberOfChannels === 1 ? "Mono (single channel)" : "Stereo — 2 channels"}</p>
        <Select label="Channel" value={String(channelIndex)} choices={buffer.numberOfChannels === 1 ? ["0"] : ["0", "1"]}
          change={(v) => { output.reset(); setChannel(v); }} />
        {buffer.numberOfChannels === 2 && <p className="text-sm text-[var(--desc)]">Channel 0 is left, channel 1 is right. The export is a mono WAV containing only the selected channel.</p>}
      </>}
      <ToolError message={decode.error || output.error} />
      {buffer && <Actions label="Extract channel" busy={output.busy} reset={reset} />}
      {output.result && <>
        <audio ref={mediaPlayerRef} controls className="w-full" src={outputUrl} aria-label="Extracted channel" />
        <ResultCard blob={output.result.blob} filename={output.result.name} />
      </>}
    </form>
  </div>;
}

/* 15 — Mono to Stereo */
export function MonoToStereoConverter() {
  const { file, buffer, decode, output, outputUrl, load, reset, busy } = useDecodedAudio();
  const [leftGain, setLeftGain] = useState("1");
  const [rightGain, setRightGain] = useState("1");
  return <div className="grid gap-4">
    <UploadZone accept={accept} autoSavePdf={false} multiple={false} onFiles={load} title="Drop a mono audio file here"
      subtitle="Mono files up to 16 MiB and 90 seconds. The same signal is copied to both channels — no spatial information is synthesized." />
    <form className="card grid gap-4 p-4 sm:p-6" onSubmit={(event) => {
      event.preventDefault();
      if (!buffer) return;
      void output.run(() => {
        const channels = monoToStereo(channelsOf(buffer), Number(leftGain), Number(rightGain));
        return { blob: encodeWavChannels(channels, buffer.sampleRate), name: "audio-stereo.wav" };
      });
    }}>
      {file && <p className="break-all font-semibold">{file.name}</p>}
      {decode.busy && <p role="status">Decoding audio...</p>}
      {buffer && <p className="text-sm tabular-nums">{buffer.duration.toFixed(3)} s · {buffer.numberOfChannels === 1 ? "Mono" : "Stereo — this tool needs mono input"}</p>}
      {buffer?.numberOfChannels === 1 && <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Left channel gain (0–2)"><GuidedInput className="input w-full" type="number" min="0" max="2" step="0.05" value={leftGain}
          onChange={(e) => { output.reset(); setLeftGain(e.target.value); }} /></Field>
        <Field label="Right channel gain (0–2)"><GuidedInput className="input w-full" type="number" min="0" max="2" step="0.05" value={rightGain}
          onChange={(e) => { output.reset(); setRightGain(e.target.value); }} /></Field>
      </div>}
      <ToolError message={decode.error || output.error} />
      {buffer?.numberOfChannels === 1 && <Actions label="Convert to stereo" busy={busy} reset={reset} />}
      {output.result && <>
        <audio ref={mediaPlayerRef} controls className="w-full" src={outputUrl} aria-label="Stereo preview" />
        <ResultCard blob={output.result.blob} filename={output.result.name} />
      </>}
    </form>
  </div>;
}

/* 16 — Audio Equalizer */
export function AudioEqualizer() {
  const { file, buffer, decode, output, outputUrl, load, reset, busy } = useDecodedAudio();
  const [preset, setPreset] = useState("Flat");
  const [bands, setBands] = useState({ bass: "0", mid: "0", treble: "0" });
  return <div className="grid gap-4">
    <UploadZone accept={accept} autoSavePdf={false} multiple={false} onFiles={load} title="Drop an audio file here"
      subtitle="Up to 16 MiB and 90 seconds. EQ uses native Web Audio filters." />
    <form className="card grid gap-4 p-4 sm:p-6" onSubmit={(event) => {
      event.preventDefault();
      if (!buffer) return;
      void output.run(async () => {
        const rendered = await applyEqualizer(buffer, { bass: Number(bands.bass), mid: Number(bands.mid), treble: Number(bands.treble) });
        const channels = channelsOf(rendered);
        return { blob: encodeWavChannels(channels, rendered.sampleRate), name: "audio-eq.wav" };
      });
    }}>
      {file && <p className="break-all font-semibold">{file.name}</p>}
      {decode.busy && <p role="status">Decoding audio...</p>}
      {buffer && <>
        <Select label="Preset" value={preset} choices={Object.keys(EQ_PRESETS)} change={(v) => {
          output.reset(); setPreset(v); const eq = EQ_PRESETS[v]; setBands({ bass: String(eq.bass), mid: String(eq.mid), treble: String(eq.treble) });
        }} />
        <div className="grid gap-3 sm:grid-cols-3">
          {(["bass", "mid", "treble"] as const).map((band) => <Field key={band} label={band[0].toUpperCase() + band.slice(1) + " (dB, −24 to +24)"}>
            <GuidedInput className="input w-full" type="number" min="-24" max="24" step="1" value={bands[band]}
              onChange={(e) => { output.reset(); setBands({ ...bands, [band]: e.target.value }); }} />
          </Field>)}
        </div>
        <p className="text-sm text-[var(--desc)]">3-band EQ: bass shelf ~200 Hz, mid peak ~1 kHz, treble shelf ~8 kHz.</p>
      </>}
      <ToolError message={decode.error || output.error} />
      {buffer && <Actions label="Apply EQ" busy={busy} reset={reset} />}
      {output.result && <>
        <audio ref={mediaPlayerRef} controls className="w-full" src={outputUrl} aria-label="Equalized audio" />
        <ResultCard blob={output.result.blob} filename={output.result.name} />
      </>}
    </form>
  </div>;
}

/* 17 — Audio Compressor */
export function AudioCompressor() {
  const { file, buffer, decode, output, outputUrl, load, reset, busy } = useDecodedAudio();
  const [settings, setSettings] = useState({ threshold: "-20", ratio: "4", attack: "10", release: "100", knee: "6", makeup: "0" });
  const set = (key: keyof typeof settings) => (e: React.ChangeEvent<HTMLInputElement>) => {
    output.reset(); setSettings({ ...settings, [key]: e.target.value });
  };
  return <div className="grid gap-4">
    <UploadZone accept={accept} autoSavePdf={false} multiple={false} onFiles={load} title="Drop an audio file here"
      subtitle="Dynamic range compression — reduces loudness differences, not file size. Up to 16 MiB and 90 seconds." />
    <form className="card grid gap-4 p-4 sm:p-6" onSubmit={(event) => {
      event.preventDefault();
      if (!buffer) return;
      void output.run(async () => {
        const rendered = await applyCompressor(buffer, {
          threshold: Number(settings.threshold), ratio: Number(settings.ratio), attack: Number(settings.attack),
          release: Number(settings.release), knee: Number(settings.knee), makeup: Number(settings.makeup),
        });
        return { blob: encodeWavChannels(channelsOf(rendered), rendered.sampleRate), name: "audio-compressed.wav" };
      });
    }}>
      {file && <p className="break-all font-semibold">{file.name}</p>}
      {decode.busy && <p role="status">Decoding audio...</p>}
      {buffer && <div className="grid gap-3 sm:grid-cols-3">
        <div className="grid gap-1 sm:col-span-2">
          <MediaDurationDisplay audio duration={buffer.duration} />
          <InputGuidance>Compression reduces loud peaks. Lower the threshold for more compression. WAV duration stays the same.</InputGuidance>
        </div>
        <Field label="Threshold (dB)"><GuidedInput className="input w-full" type="number" min="-60" max="0" step="1" value={settings.threshold} onChange={set("threshold")} /></Field>
        <Field label="Ratio (1–20)"><GuidedInput className="input w-full" type="number" min="1" max="20" step="0.5" value={settings.ratio} onChange={set("ratio")} /></Field>
        <Field label="Attack (ms)"><GuidedInput className="input w-full" type="number" min="0.1" max="1000" step="0.1" value={settings.attack} onChange={set("attack")} /></Field>
        <Field label="Release (ms)"><GuidedInput className="input w-full" type="number" min="10" max="3000" step="10" value={settings.release} onChange={set("release")} /></Field>
        <Field label="Knee (dB)"><GuidedInput className="input w-full" type="number" min="0" max="40" step="1" value={settings.knee} onChange={set("knee")} /></Field>
        <Field label="Makeup gain (dB)"><GuidedInput className="input w-full" type="number" min="0" max="24" step="0.5" value={settings.makeup} onChange={set("makeup")} /></Field>
      </div>}
      <ToolError message={decode.error || output.error} />
      {buffer && <Actions label="Compress audio" busy={busy} reset={reset} />}
      {output.result && <>
        <audio ref={mediaPlayerRef} controls className="w-full" src={outputUrl} aria-label="Compressed audio" />
        <ResultCard blob={output.result.blob} filename={output.result.name} />
      </>}
    </form>
  </div>;
}

/* 18 — Audio Silence Remover */
export function AudioSilenceRemover() {
  const { file, buffer, decode, output, outputUrl, load, reset, busy } = useDecodedAudio();
  const [threshold, setThreshold] = useState("-45");
  const [minSeconds, setMinSeconds] = useState("0.5");
  const [padding, setPadding] = useState("0.1");
  return <div className="grid gap-4">
    <UploadZone accept={accept} autoSavePdf={false} multiple={false} onFiles={load} title="Drop an audio file here"
      subtitle="Detects and removes quiet regions. Up to 16 MiB and 90 seconds." />
    <form className="card grid gap-4 p-4 sm:p-6" onSubmit={(event) => {
      event.preventDefault();
      if (!buffer) return;
      void output.run(() => {
        const result = removeSilence(channelsOf(buffer), buffer.sampleRate, Number(threshold), Number(minSeconds), Number(padding));
        return {
          blob: encodeWavChannels(result.channels, buffer.sampleRate),
          name: "audio-trimmed.wav",
          note: "Removed " + result.removedSeconds.toFixed(2) + " s of silence across " + result.keptRegions + " kept region(s). Original: " + buffer.duration.toFixed(2) + " s.",
        };
      });
    }}>
      {file && <p className="break-all font-semibold">{file.name}</p>}
      {decode.busy && <p role="status">Decoding audio...</p>}
      {buffer && <div className="grid gap-3 sm:grid-cols-3">
        <div className="grid gap-1 sm:col-span-2">
          <MediaDurationDisplay audio duration={buffer.duration} />
          <InputGuidance>{Number(minSeconds) > buffer.duration ? "Minimum silence exceeds the recording. Choose a shorter interval to detect pauses." : "Lower the threshold to keep quiet sounds. Padding preserves audio around each cut."}</InputGuidance>
        </div>
        <Field label="Threshold (dBFS)"><GuidedInput className="input w-full" type="number" min="-80" max="0" step="1" value={threshold}
          onChange={(e) => { output.reset(); setThreshold(e.target.value); }} /></Field>
        <Field label="Min silence (s)"><GuidedInput className="input w-full" type="number" min="0.05" max="30" step="0.05" value={minSeconds}
          onChange={(e) => { output.reset(); setMinSeconds(e.target.value); }} /></Field>
        <Field label="Padding (s)"><GuidedInput className="input w-full" type="number" min="0" max="2" step="0.05" value={padding}
          onChange={(e) => { output.reset(); setPadding(e.target.value); }} /></Field>
      </div>}
      <ToolError message={decode.error || output.error} />
      {buffer && <Actions label="Remove silence" busy={busy} reset={reset} />}
      {output.result && <>
        {output.result.note && <p className="text-sm text-[var(--desc)]">{output.result.note}</p>}
        <audio ref={mediaPlayerRef} controls className="w-full" src={outputUrl} aria-label="Trimmed audio" />
        <ResultCard blob={output.result.blob} filename={output.result.name} />
      </>}
    </form>
  </div>;
}

/* 19 — Audio Resampler */
export function AudioResampler() {
  const { file, buffer, decode, output, outputUrl, load, reset, busy } = useDecodedAudio();
  const [rate, setRate] = useState("48000");
  return <div className="grid gap-4">
    <UploadZone accept={accept} autoSavePdf={false} multiple={false} onFiles={load} title="Drop an audio file here"
      subtitle="Resamples to the target rate using the browser's audio engine. Up to 16 MiB and 90 seconds." />
    <form className="card grid gap-4 p-4 sm:p-6" onSubmit={(event) => {
      event.preventDefault();
      if (!buffer) return;
      void output.run(async () => {
        const rendered = await resampleBuffer(buffer, Number(rate));
        return {
          blob: encodeWavChannels(channelsOf(rendered), rendered.sampleRate),
          name: "audio-" + rate + "hz.wav",
          note: "Resampled " + buffer.sampleRate.toLocaleString() + " Hz → " + rendered.sampleRate.toLocaleString() + " Hz. Duration preserved at " + rendered.duration.toFixed(3) + " s.",
        };
      });
    }}>
      {file && <p className="break-all font-semibold">{file.name}</p>}
      {decode.busy && <p role="status">Decoding audio...</p>}
      {buffer && <>
        <p className="text-sm tabular-nums">Source: {buffer.sampleRate.toLocaleString()} Hz · {buffer.duration.toFixed(3)} s · {buffer.numberOfChannels === 1 ? "Mono" : "Stereo"}</p>
        <Field label="Target sample rate"><select className="input w-full" value={rate} onChange={(e) => { output.reset(); setRate(e.target.value); }}>
          {[8000, 11025, 16000, 22050, 24000, 32000, 44100, 48000].filter((r) => r !== buffer.sampleRate).map((r) => <option key={r} value={r}>{r.toLocaleString()} Hz</option>)}
        </select></Field>
      </>}
      <ToolError message={decode.error || output.error} />
      {buffer && <Actions label="Resample" busy={busy} reset={reset} />}
      {output.result && <>
        {output.result.note && <p className="text-sm text-[var(--desc)]">{output.result.note}</p>}
        <audio ref={mediaPlayerRef} controls className="w-full" src={outputUrl} aria-label="Resampled audio" />
        <ResultCard blob={output.result.blob} filename={output.result.name} />
      </>}
    </form>
  </div>;
}

/* 20 — Audio Bit Depth Converter */
export function AudioBitDepthConverter() {
  const { file, buffer, decode, output, outputUrl, load, reset, busy } = useDecodedAudio();
  const [depth, setDepth] = useState<BitDepth>(16);
  const [dither, setDither] = useState(true);
  return <div className="grid gap-4">
    <UploadZone accept={accept} autoSavePdf={false} multiple={false} onFiles={load} title="Drop an audio file here"
      subtitle="Converts decoded PCM to 8/16/24/32-bit WAV. Actual sample encoding matches the bit depth — the header is never faked." />
    <form className="card grid gap-4 p-4 sm:p-6" onSubmit={(event) => {
      event.preventDefault();
      if (!buffer) return;
      void output.run(() => {
        const channels = channelsOf(buffer);
        const result = encodeWavPcm(channels, buffer.sampleRate, depth, dither);
        const size = result.blob.size;
        return {
          blob: result.blob,
          name: "audio-" + depth + "bit.wav",
          note: depth + "-bit PCM · " + buffer.sampleRate.toLocaleString() + " Hz · " + (size / 1024 / 1024).toFixed(2) + " MiB" + (result.clipped ? " · " + result.clipped + " samples clipped" : ""),
        };
      });
    }}>
      {file && <p className="break-all font-semibold">{file.name}</p>}
      {decode.busy && <p role="status">Decoding audio...</p>}
      {buffer && <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Output bit depth"><select className="input w-full" value={depth} onChange={(e) => { output.reset(); setDepth(Number(e.target.value) as BitDepth); }}>
          {BIT_DEPTHS.map((d) => <option key={d} value={d}>{d}-bit PCM</option>)}
        </select></Field>
        <label className="flex items-end gap-2 pb-2 text-sm"><input type="checkbox" checked={dither} onChange={(e) => { output.reset(); setDither(e.target.checked); }} /> Apply TPDF dither when reducing depth</label>
      </div>}
      <ToolError message={decode.error || output.error} />
      {buffer && <Actions label="Convert bit depth" busy={busy} reset={reset} />}
      {output.result && <>
        {output.result.note && <p className="text-sm text-[var(--desc)]">{output.result.note}</p>}
        <audio ref={mediaPlayerRef} controls className="w-full" src={outputUrl} aria-label="Converted audio" />
        <ResultCard blob={output.result.blob} filename={output.result.name} />
      </>}
    </form>
  </div>;
}

/* 21 — Audio Loop Maker */
export function AudioLoopMaker() {
  const { file, buffer, decode, output, outputUrl, load, reset, busy } = useDecodedAudio();
  const [start, setStart] = useState("0");
  const [end, setEnd] = useState("");
  const [count, setCount] = useState("4");
  const [crossfade, setCrossfade] = useState("0.1");
  const range = segment(start, end, buffer?.duration ?? 0, true);
  const rate = buffer?.sampleRate ?? 1;
  const frames = Math.round(Number(end || buffer?.duration) * rate) - Math.round(Number(start) * rate);
  const fadeFrames = Math.min(Math.round(Number(crossfade) * rate), Math.floor(frames / 4));
  const expected = (frames * Number(count) - fadeFrames * (Number(count) - 1)) / rate;
  return <div className="grid gap-4">
    <UploadZone accept={accept} autoSavePdf={false} multiple={false} onFiles={load} title="Drop an audio file here"
      subtitle="Repeats a selected segment with optional crossfade. Up to 16 MiB and 90 seconds." />
    <form className="card grid gap-4 p-4 sm:p-6" onSubmit={(event) => {
      event.preventDefault();
      if (!buffer) return;
      void output.run(() => {
        const s = Number(start);
        const e = end.trim() === "" ? buffer.duration : Number(end);
        if (!Number.isFinite(s) || !Number.isFinite(e) || s < 0 || e <= s || e > buffer.duration + 0.05) throw new Error("Enter a valid start before end within the audio.");
        const rate = buffer.sampleRate;
        const first = Math.round(s * rate);
        const last = Math.round(e * rate);
        const segment = channelsOf(buffer).map((data) => data.slice(first, last));
        const looped = loopChannels(segment, Number(count), Number(crossfade), rate);
        const duration = looped[0].length / rate;
        return {
          blob: encodeWavChannels(looped, rate),
          name: "audio-loop.wav",
          note: "Segment " + (e - s).toFixed(2) + " s × " + count + " → " + duration.toFixed(2) + " s" + (Number(crossfade) > 0 ? " with " + crossfade + " s crossfade" : "") + ".",
        };
      });
    }}>
      {file && <p className="break-all font-semibold">{file.name}</p>}
      {decode.busy && <p role="status">Decoding audio...</p>}
      {buffer && <>
        <p className="text-sm">· {buffer.numberOfChannels === 1 ? "Mono" : "Stereo"}</p>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="sm:col-span-2"><MediaDurationDisplay audio duration={buffer.duration} length={range.length}
            expected={range.length && Number(count) >= 2 && Number(count) <= 100 ? expected : undefined} /></div>
          <Field label="Segment start (s)"><GuidedInput className="input w-full" type="number" min="0" max={buffer.duration} step="any" error={range.startError} value={start}
            onChange={(e) => { output.reset(); setStart(e.target.value); }} /></Field>
          <Field label="Segment end (s, blank = end)"><GuidedInput className="input w-full" type="number" min="0" max={buffer.duration} step="any" optional error={range.endError} value={end}
            onChange={(e) => { output.reset(); setEnd(e.target.value); }} /></Field>
          <Field label="Repetitions (2–100)"><GuidedInput className="input w-full" type="number" min="2" max="100" step="1" value={count}
            onChange={(e) => { output.reset(); setCount(e.target.value); }} /></Field>
          <Field label="Crossfade (s, max 25% of segment)"><GuidedInput className="input w-full" type="number" min="0" step="0.01" error={range.length && Number(crossfade) > frames / rate / 4 ? "Crossfade cannot exceed 25% of the segment." : ""} value={crossfade}
            onChange={(e) => { output.reset(); setCrossfade(e.target.value); }} /></Field>
        </div>
      </>}
      <ToolError message={decode.error || output.error} />
      {buffer && <Actions label="Create loop" busy={busy} reset={() => { reset(); setStart("0"); setEnd(""); setCount("4"); setCrossfade("0.1"); }} />}
      {output.result && <>
        {output.result.note && <p className="text-sm text-[var(--desc)]">{output.result.note}</p>}
        <audio ref={mediaPlayerRef} controls className="w-full" src={outputUrl} aria-label="Looped audio" />
        <ResultCard blob={output.result.blob} filename={output.result.name} />
      </>}
    </form>
  </div>;
}

/* 22 — Tone Generator */
export function ToneGenerator() {
  const [shape, setShape] = useState<WaveShape>("sine");
  const [frequency, setFrequency] = useState("440");
  const [duration, setDuration] = useState("2");
  const [amplitude, setAmplitude] = useState("0.3");
  const [fadeIn, setFadeIn] = useState("0.05");
  const [fadeOut, setFadeOut] = useState("0.1");
  const [rate, setRate] = useState("44100");
  const [channels, setChannels] = useState("1");
  const output = useOperation<Output>();
  const url = useObjectUrl(output.result?.blob ?? null);
  return <form className="card grid gap-4 p-4 sm:p-6" onSubmit={(event) => {
    event.preventDefault();
    void output.run(() => {
      const data = toneChannels({
        shape, frequency: Number(frequency), duration: Number(duration), amplitude: Number(amplitude),
        fadeIn: Number(fadeIn), fadeOut: Number(fadeOut), sampleRate: Number(rate), channels: Number(channels),
      });
      return { blob: encodeWavChannels(data, Number(rate)), name: "tone-" + frequency + "hz.wav" };
    });
  }}>
    <div className="grid gap-3 sm:grid-cols-3">
      <Field label="Waveform"><select className="input w-full" value={shape} onChange={(e) => { output.reset(); setShape(e.target.value as WaveShape); }}>
        <option value="sine">Sine</option><option value="square">Square</option><option value="triangle">Triangle</option><option value="sawtooth">Sawtooth</option>
      </select></Field>
      <Field label="Frequency (20–20000 Hz)"><GuidedInput className="input w-full" type="number" min="20" max="20000" step="any" value={frequency}
        onChange={(e) => { output.reset(); setFrequency(e.target.value); }} /></Field>
      <Field label="Duration (s, max 60)"><GuidedInput className="input w-full" type="number" min="0.1" max="60" step="any" value={duration}
        onChange={(e) => { output.reset(); setDuration(e.target.value); }} /></Field>
      <Field label="Amplitude (0–0.5)"><GuidedInput className="input w-full" type="number" min="0.01" max="0.5" step="0.01" value={amplitude}
        onChange={(e) => { output.reset(); setAmplitude(e.target.value); }} /></Field>
      <Field label="Fade in (s)"><GuidedInput className="input w-full" type="number" min="0" step="0.01" value={fadeIn}
        onChange={(e) => { output.reset(); setFadeIn(e.target.value); }} /></Field>
      <Field label="Fade out (s)"><GuidedInput className="input w-full" type="number" min="0" step="0.01" error={Number(fadeIn) + Number(fadeOut) > Number(duration) ? "Combined fades must fit within the tone." : ""} value={fadeOut}
        onChange={(e) => { output.reset(); setFadeOut(e.target.value); }} /></Field>
      <Field label="Sample rate"><select className="input w-full" value={rate} onChange={(e) => { output.reset(); setRate(e.target.value); }}>
        {[8000, 11025, 16000, 22050, 24000, 32000, 44100, 48000].map((r) => <option key={r} value={r}>{r.toLocaleString()} Hz</option>)}
      </select></Field>
      <Field label="Channels"><select className="input w-full" value={channels} onChange={(e) => { output.reset(); setChannels(e.target.value); }}>
        <option value="1">Mono</option><option value="2">Stereo</option>
      </select></Field>
    </div>
    <p className="text-sm text-[var(--desc)]">Amplitude is capped at 0.5 (−6 dBFS) to prevent loud playback. No file is needed.</p>
    <Actions label="Generate tone" busy={output.busy} reset={() => { output.reset(); setShape("sine"); setFrequency("440"); setDuration("2"); setAmplitude("0.3"); setFadeIn("0.05"); setFadeOut("0.1"); setRate("44100"); setChannels("1"); }} />
    <ToolError message={output.error} />
    {output.result && <>
      <audio ref={mediaPlayerRef} controls className="w-full" src={url} aria-label="Generated tone" />
      <ResultCard blob={output.result.blob} filename={output.result.name} />
    </>}
  </form>;
}
