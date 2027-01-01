"use client";

import { useState } from "react";
import { UploadZone } from "@/components/upload-zone";
import { ResultCard } from "@/components/result-card";
import { encodeWavChannels } from "@/lib/audio-450";
import { estimateTempo, frequencySpectrum, noiseGate, renderReverb, transformAudio } from "@/lib/audio-550";
import { decodeAudio, renderWaveform } from "@/lib/local-audio";
import { mediaPlayerRef } from "@/lib/local-media";
import { Actions, Output, ToolError, useObjectUrl, useOperation } from "./expansion-shared";
import { MediaControl } from "./media-control";
import { initialValues, jsonResult, type Input, type TextResult, type Values } from "./mission-550-shared";

const accept = { "audio/wav": [".wav"], "audio/mpeg": [".mp3"], "audio/ogg": [".ogg", ".oga"], "audio/flac": [".flac"], "audio/mp4": [".m4a"], "audio/aac": [".aac"], "audio/webm": [".webm"] };
const numeric = (name: string, label: string, initial: string, min: number, max: number): Input => ({ name, label, initial, min, max, type: "number" });
const option = (name: string, label: string, choices: string[]): Input => ({ name, label, choices });

function Waveform({ blob, label }: { blob: Blob; label: string }) {
  const url = useObjectUrl(blob);
  return <figure className="grid min-w-0 gap-2"><figcaption className="text-sm font-semibold">{label}</figcaption>
    {/* eslint-disable-next-line @next/next/no-img-element */}
    {url && <img className="w-full rounded-xl" src={url} alt={label + " waveform"} />}
  </figure>;
}

type MediaResult = { blob: Blob; before?: Blob; after?: Blob; mono?: Blob; report?: object };
type Spectrum = ReturnType<typeof frequencySpectrum>;
type AudioResult = MediaResult | (TextResult & { spectrum?: Spectrum });
type Progress = (progress: number) => void;
type Definition = {
  action: string; name: string; fields: Input[]; note: string;
  process: (buffer: AudioBuffer, channels: Float32Array[], values: Values, signal: AbortSignal, progress: Progress) => Promise<AudioResult>;
};

function AudioWorkspace({ definition }: { definition: Definition }) {
  const [file, setFile] = useState<File>();
  const [values, setValues] = useState(() => initialValues(definition.fields));
  const [progress, setProgress] = useState(0);
  const operation = useOperation<AudioResult>();
  const result = operation.result;
  const media = result && "blob" in result ? result : null;
  const url = useObjectUrl(media?.blob ?? null);
  const mono = useObjectUrl(media?.mono ?? null);
  return <form className="card grid min-w-0 gap-4 p-4 sm:p-6" onSubmit={(event) => {
    event.preventDefault();
    setProgress(0);
    void operation.run(async (signal) => {
      if (!file) throw new Error("Choose an audio file.");
      const buffer = await decodeAudio(file, signal);
      const channels = Array.from({ length: buffer.numberOfChannels }, (_, i) => buffer.getChannelData(i));
      return definition.process(buffer, channels, values, signal, setProgress);
    });
  }}>
    <UploadZone accept={accept} multiple={false} autoSavePdf={false} onFiles={(files) => { operation.reset(); setFile(files[0]); }} />
    {file && <p className="break-all text-sm">{file.name}</p>}
    <div className="grid gap-3 sm:grid-cols-2">
      {definition.fields.map((field) => <MediaControl error={field.name === "max" && Number(values.max) <= Number(values.min) ? "Maximum BPM must exceed minimum BPM." : ""} key={field.name} field={field} value={values[field.name]} change={(value) => {
        operation.reset(); setValues((old) => ({ ...old, [field.name]: value }));
      }} />)}
    </div>
    <p className="text-sm text-[var(--desc)]">{definition.note} Choose browser-decodable mono or stereo up to 90 seconds and 16 MiB.</p>
    <Actions label={definition.action} busy={operation.busy} reset={() => { operation.reset(); setFile(undefined); setValues(initialValues(definition.fields)); }} />
    {operation.busy && <progress className="w-full" aria-label="Audio processing progress" max={1} value={progress || undefined} />}
    <ToolError message={operation.error} />
    {media && <>
      {media.before && media.after && <div className="grid gap-3 sm:grid-cols-2"><Waveform label="Original" blob={media.before} /><Waveform label="Processed" blob={media.after} /></div>}
      {media.report && <Output value={JSON.stringify(media.report, null, 2)} />}
      <audio className="w-full" ref={mediaPlayerRef} controls src={url} aria-label="Processed audio" />
      {mono && <FieldPlayback url={mono} />}
      <ResultCard blob={media.blob} filename={definition.name + ".wav"} />
    </>}
    {result && "text" in result && <>
      {result.spectrum && <SpectrumChart spectrum={result.spectrum} />}
      <Output value={result.text} filename={result.filename} copyValue={result.copy} />
    </>}
  </form>;
}

function FieldPlayback({ url }: { url: string }) {
  return <div className="grid gap-2"><p className="text-sm font-semibold">Mono compatibility preview</p>
    <audio className="w-full" ref={mediaPlayerRef} controls src={url} aria-label="Mono compatibility preview" />
  </div>;
}

function SpectrumChart({ spectrum }: { spectrum: Spectrum }) {
  const columns = Array.from({ length: 128 }, (_, i) => {
    const lo = Math.floor(i * spectrum.rows.length / 128);
    const hi = Math.floor((i + 1) * spectrum.rows.length / 128);
    const peak = spectrum.rows.slice(lo, hi).reduce((value, row) => Math.max(value, row.dbfs), -100);
    return Math.min(100, Math.max(1, 100 + peak));
  });
  return <figure className="grid min-w-0 gap-2">
    <figcaption className="text-sm font-semibold">Frequency magnitude, 0–{spectrum.rows.at(-1)?.hz} Hz</figcaption>
    <div aria-hidden="true" className="flex h-32 items-end rounded-xl bg-[var(--elevated)] p-2">
      {columns.map((height, i) => <div key={i} className="flex-1 bg-[#BC5636]" style={{ height: height + "%" }} />)}
    </div>
    <p className="text-sm">Bin spacing {spectrum.resolution.toFixed(2)} Hz. The chart groups bins and clamps the display at −100 dBFS.</p>
    <ul className="text-sm">{spectrum.peaks.map(({ hz, dbfs }) => <li key={hz}>{hz.toFixed(2)} Hz · {dbfs.toFixed(2)} dBFS</li>)}</ul>
  </figure>;
}

async function waveformPair(buffer: AudioBuffer, data: Float32Array[], signal: AbortSignal) {
  const before = await renderWaveform(buffer);
  signal.throwIfAborted();
  data.forEach((samples, i) => buffer.getChannelData(i).set(samples));
  const after = await renderWaveform(buffer);
  signal.throwIfAborted();
  return { before, after };
}

const gate: Definition = {
  action: "Apply noise gate", name: "noise-gated",
  fields: [
    numeric("threshold", "Threshold (dBFS)", "-35", -100, 0), numeric("attack", "Attack (ms)", "2", 0, 2000),
    numeric("hold", "Hold (ms)", "40", 0, 5000), numeric("release", "Release (ms)", "70", 0, 5000),
    numeric("floor", "Attenuation floor (dB)", "-60", -120, 0),
  ],
  note: "A linked peak detector gates both channels together.",
  async process(buffer, channels, values, signal, progress) {
    const data = await noiseGate(channels, buffer.sampleRate, values, signal, progress);
    const comparison = await waveformPair(buffer, data, signal);
    return { blob: encodeWavChannels(data, buffer.sampleRate), ...comparison };
  },
};

const effects = {
  dc: { action: "Remove DC offset", name: "dc-corrected", fields: [{ name: "normalize", label: "Normalize peak to 99%", type: "checkbox" }], note: "Subtracts each channel’s measured average. A common gain reduction protects the PCM export if needed." },
  phase: { action: "Invert polarity", name: "polarity-inverted", fields: [option("channel", "Channel", ["All channels", "First channel", "Second channel"])], note: "Multiplies selected channel samples by −1." },
  balance: { action: "Adjust stereo balance", name: "stereo-balance", fields: [numeric("balance", "Balance (left −100 to right 100)", "0", -100, 100), numeric("left", "Left gain (dB)", "0", -60, 12), numeric("right", "Right gain (dB)", "0", -60, 12)], note: "Adjusts independent channel levels. When a peak exceeds full scale, both channels are reduced proportionally." },
  width: { action: "Adjust stereo width", name: "stereo-width", fields: [numeric("width", "Stereo width (%)", "100", 0, 300)], note: "Changes mid/side balance. Very wide results may cancel in mono. Width does not create missing stereo detail." },
  echo: { action: "Generate echo", name: "audio-echo", fields: [numeric("delay", "Delay (ms)", "250", 10, 2000), numeric("feedback", "Feedback (%)", "35", 0, 85), numeric("wet", "Wet mix (%)", "30", 0, 100), { name: "tail", label: "Extend output tail", type: "checkbox", checked: true }], note: "Feedback is capped at 85% and tail extension at 10 seconds. Wet mix sets the level of delayed audio." },
} satisfies Record<string, Omit<Definition, "process">>;

function effectDefinition(effect: keyof typeof effects): Definition {
  return {
    ...effects[effect],
    async process(buffer, channels, values, signal, progress) {
      const altered = await transformAudio(effect, channels, buffer.sampleRate, values, signal, progress);
      const comparison = effect === "dc" || effect === "phase" ? await waveformPair(buffer, altered.channels, signal) : {};
      const mono = altered.mono ? encodeWavChannels([altered.mono], buffer.sampleRate) : undefined;
      const report = effect === "phase" ? undefined : {
        originalMeans: altered.original.means, resultMeans: altered.corrected.means, resultPeaks: altered.corrected.peaks,
        peakBeforeProtection: altered.rawPeak, gainReductionDb: altered.gain < 1 ? -20 * Math.log10(altered.gain) : 0,
        ...(effect === "width" ? { stereoCorrelation: altered.correlation ?? "undefined for a silent channel" } : {}),
      };
      return { blob: encodeWavChannels(altered.channels, buffer.sampleRate), mono, report, ...comparison };
    },
  };
}

const reverb: Definition = {
  name: "audio-reverb", action: "Apply reverb",
  fields: [numeric("decay", "Decay (seconds)", "1.4", .1, 5), numeric("wet", "Wet mix (%)", "30", 0, 100), numeric("predelay", "Pre-delay (ms)", "20", 0, 500)],
  note: "Uses native convolution with a generated decaying noise impulse. The exported WAV includes the reverb tail.",
  async process(buffer, _channels, values, signal) {
    const rendered = await renderReverb(buffer, values, signal);
    return { blob: encodeWavChannels(rendered.channels, buffer.sampleRate), report: { gainReductionDb: rendered.gainReduction } };
  },
};
const spectrum: Definition = {
  name: "frequency-spectrum", action: "Analyze spectrum",
  fields: [numeric("start", "Window start (seconds)", "0", 0, 90), option("size", "FFT samples", ["4096", "1024", "2048", "8192", "16384"]), option("window", "Analysis window", ["Hann", "Rectangular"])],
  note: "Hann windowing reduces leakage and broadens peaks. Bin spacing is the sample rate divided by FFT length. Stereo magnitudes use mean channel power.",
  async process(buffer, channels, values) {
    const result = frequencySpectrum(channels, buffer.sampleRate, values.start.trim() ? Number(values.start) : NaN, Number(values.size), values.window);
    const csv = "frequency_hz,magnitude_dbfs\n" + result.rows.map(({ hz, dbfs }) => hz.toFixed(6) + "," + dbfs.toFixed(4)).join("\n");
    return { spectrum: result, text: csv, filename: "frequency-spectrum.csv" };
  },
};
const tempo: Definition = {
  name: "tempo-estimate", action: "Estimate BPM",
  fields: [numeric("min", "Minimum BPM", "60", 30, 240), numeric("max", "Maximum BPM", "180", 30, 240)],
  note: "Estimates periodic onset spacing. Half- or double-tempo readings are possible, especially when rhythmic accents are ambiguous.",
  async process(buffer, channels, values, signal, progress) {
    return jsonResult("tempo-estimate", await estimateTempo(channels, buffer.sampleRate, Number(values.min), Number(values.max), signal, progress));
  },
};

export const AudioNoiseGate = () => <AudioWorkspace definition={gate} />;
export const AudioDcOffset = () => <AudioWorkspace definition={effectDefinition("dc")} />;
export const AudioPhase = () => <AudioWorkspace definition={effectDefinition("phase")} />;
export const AudioBalance = () => <AudioWorkspace definition={effectDefinition("balance")} />;
export const AudioWidth = () => <AudioWorkspace definition={effectDefinition("width")} />;
export const AudioEcho = () => <AudioWorkspace definition={effectDefinition("echo")} />;
export const AudioReverb = () => <AudioWorkspace definition={reverb} />;
export const AudioSpectrum = () => <AudioWorkspace definition={spectrum} />;
export const AudioTempo = () => <AudioWorkspace definition={tempo} />;
