/** Audio processing extensions for Mission 500. Pure sample transforms live
 *  here; EQ, compression and resampling use native OfflineAudioContext.
 *  Exports are PCM WAV at selectable bit depths. */

import { AUDIO_EXPORT_LIMIT, encodeWavChannels, resampleChannel } from "./audio-450";
import { MAX_SAMPLE_RATE } from "./local-audio";

export const BIT_DEPTHS = [8, 16, 24, 32] as const;
export type BitDepth = (typeof BIT_DEPTHS)[number];

function checkChannels(channels: Float32Array[]) {
  if (!channels.length || channels.length > 2) throw new Error("Only mono and stereo audio are supported.");
  const length = channels[0].length;
  if (!length || channels.some((c) => c.length !== length)) throw new Error("Channel lengths must match.");
  return length;
}

/* ---------- channel operations ---------- */

export function extractChannel(channels: Float32Array[], index: number): Float32Array[] {
  checkChannels(channels);
  if (!Number.isInteger(index) || index < 0 || index >= channels.length) throw new Error("Choose an available channel.");
  return [channels[index].slice()];
}

export function monoToStereo(mono: Float32Array[], leftGain: number, rightGain: number): Float32Array[] {
  if (mono.length !== 1) throw new Error("Input must be a single mono channel.");
  for (const g of [leftGain, rightGain]) {
    if (!Number.isFinite(g) || g < 0 || g > 2) throw new Error("Channel gains must be between 0 and 2.");
  }
  const length = mono[0].length;
  const left = new Float32Array(length);
  const right = new Float32Array(length);
  for (let i = 0; i < length; i++) { left[i] = mono[0][i] * leftGain; right[i] = mono[0][i] * rightGain; }
  return [left, right];
}

/* ---------- silence detection & removal ---------- */

export interface SilenceRegion { start: number; end: number } // seconds

/** Returns regions where every channel stays below thresholdDb for at least minSeconds. */
export function detectSilence(channels: Float32Array[], sampleRate: number, thresholdDb: number, minSeconds: number): SilenceRegion[] {
  checkChannels(channels);
  if (!Number.isFinite(thresholdDb) || thresholdDb > 0 || thresholdDb < -80) throw new Error("Threshold must be between -80 and 0 dBFS.");
  if (!Number.isFinite(minSeconds) || minSeconds <= 0 || minSeconds > 30) throw new Error("Minimum silence must be 0–30 seconds.");
  const threshold = 10 ** (thresholdDb / 20);
  const length = channels[0].length;
  const minFrames = Math.max(1, Math.round(minSeconds * sampleRate));
  const silent = new Uint8Array(length);
  for (let i = 0; i < length; i++) {
    let loud = false;
    for (const data of channels) if (Math.abs(data[i]) > threshold) { loud = true; break; }
    silent[i] = loud ? 0 : 1;
  }
  const regions: SilenceRegion[] = [];
  let start = -1;
  for (let i = 0; i <= length; i++) {
    const isSilent = i < length && silent[i] === 1;
    if (isSilent && start < 0) start = i;
    if (!isSilent && start >= 0) {
      if (i - start >= minFrames) regions.push({ start: start / sampleRate, end: i / sampleRate });
      start = -1;
    }
  }
  return regions;
}

/** Keeps audio outside detected silence, adding padding seconds around retained parts. */
export function removeSilence(channels: Float32Array[], sampleRate: number, thresholdDb: number, minSeconds: number, paddingSeconds: number): { channels: Float32Array[]; removedSeconds: number; keptRegions: number } {
  const regions = detectSilence(channels, sampleRate, thresholdDb, minSeconds);
  const length = channels[0].length;
  const pad = Math.max(0, Math.round(paddingSeconds * sampleRate));
  const keep: { from: number; to: number }[] = [];
  let cursor = 0;
  for (const region of regions) {
    const from = Math.round(region.start * sampleRate);
    const to = Math.round(region.end * sampleRate);
    if (from - pad > cursor) keep.push({ from: cursor, to: Math.min(from + pad, length) });
    // Resume pad frames before the region ends only when retained audio follows;
    // a region reaching end-of-file leaves nothing to pad.
    cursor = Math.max(cursor, to >= length ? length : to - pad);
  }
  if (cursor < length) keep.push({ from: cursor, to: length });
  const total = keep.reduce((sum, k) => sum + (k.to - k.from), 0);
  const out = channels.map(() => new Float32Array(total));
  let offset = 0;
  for (const k of keep) {
    for (let c = 0; c < channels.length; c++) out[c].set(channels[c].subarray(k.from, k.to), offset);
    offset += k.to - k.from;
  }
  const removed = (length - total) / sampleRate;
  return { channels: out, removedSeconds: Math.max(0, removed), keptRegions: keep.length };
}

/* ---------- resampling (native OfflineAudioContext) ---------- */

export async function resampleBuffer(buffer: AudioBuffer, targetRate: number): Promise<AudioBuffer> {
  if (!Number.isInteger(targetRate) || targetRate < 8000 || targetRate > MAX_SAMPLE_RATE) {
    throw new Error("Choose a sample rate between 8,000 and " + MAX_SAMPLE_RATE.toLocaleString() + " Hz.");
  }
  if (buffer.sampleRate === targetRate) return buffer;
  const Offline = window.OfflineAudioContext;
  const frames = Math.max(1, Math.round(buffer.duration * targetRate));
  const context = new Offline(buffer.numberOfChannels, frames, targetRate);
  const source = context.createBufferSource();
  source.buffer = buffer;
  source.connect(context.destination);
  source.start(0);
  return context.startRendering();
}

/* ---------- EQ (native BiquadFilters) ---------- */

export const EQ_PRESETS: Record<string, { bass: number; mid: number; treble: number }> = {
  "Flat": { bass: 0, mid: 0, treble: 0 },
  "Bass boost": { bass: 8, mid: 0, treble: -2 },
  "Vocal": { bass: -3, mid: 4, treble: 2 },
  "Treble boost": { bass: -2, mid: 0, treble: 8 },
  "Rock": { bass: 5, mid: 2, treble: 6 },
  "Electronic": { bass: 7, mid: -2, treble: 5 },
};

export async function applyEqualizer(buffer: AudioBuffer, bands: { bass: number; mid: number; treble: number }): Promise<AudioBuffer> {
  for (const value of Object.values(bands)) {
    if (!Number.isFinite(value) || value < -24 || value > 24) throw new Error("EQ gains must be between -24 and +24 dB.");
  }
  const Offline = window.OfflineAudioContext;
  const context = new Offline(buffer.numberOfChannels, buffer.length, buffer.sampleRate);
  const source = context.createBufferSource();
  source.buffer = buffer;
  const filters: BiquadFilterNode[] = [];
  const make = (type: BiquadFilterType, frequency: number, gain: number, q = 0.707) => {
    const filter = context.createBiquadFilter();
    filter.type = type;
    filter.frequency.value = frequency;
    filter.gain.value = gain;
    if (q !== 0.707) filter.Q.value = q;
    filters.push(filter);
    return filter;
  };
  // 3-band EQ: low shelf ~200 Hz, peaking mid ~1 kHz, high shelf ~8 kHz.
  source.connect(make("lowshelf", 200, bands.bass));
  filters[filters.length - 1].connect(make("peaking", 1000, bands.mid, 1));
  filters[filters.length - 1].connect(make("highshelf", 8000, bands.treble));
  filters[filters.length - 1].connect(context.destination);
  source.start(0);
  return context.startRendering();
}

/* ---------- compressor (native DynamicsCompressorNode) ---------- */

export async function applyCompressor(buffer: AudioBuffer, settings: {
  threshold: number; ratio: number; attack: number; release: number; knee: number; makeup: number;
}): Promise<AudioBuffer> {
  const { threshold, ratio, attack, release, knee, makeup } = settings;
  if (!Number.isFinite(threshold) || threshold < -60 || threshold > 0) throw new Error("Threshold must be -60 to 0 dB.");
  if (!Number.isFinite(ratio) || ratio < 1 || ratio > 20) throw new Error("Ratio must be 1–20.");
  if (!Number.isFinite(attack) || attack < 0.1 || attack > 1000) throw new Error("Attack must be 0.1–1000 ms.");
  if (!Number.isFinite(release) || release < 10 || release > 3000) throw new Error("Release must be 10–3000 ms.");
  if (!Number.isFinite(knee) || knee < 0 || knee > 40) throw new Error("Knee must be 0–40 dB.");
  if (!Number.isFinite(makeup) || makeup < 0 || makeup > 24) throw new Error("Makeup gain must be 0–24 dB.");
  const Offline = window.OfflineAudioContext;
  const context = new Offline(buffer.numberOfChannels, buffer.length, buffer.sampleRate);
  const source = context.createBufferSource();
  source.buffer = buffer;
  const compressor = context.createDynamicsCompressor();
  compressor.threshold.value = threshold;
  compressor.knee.value = knee;
  compressor.ratio.value = ratio;
  compressor.attack.value = attack / 1000;
  compressor.release.value = release / 1000;
  const makeupNode = context.createGain();
  makeupNode.gain.value = 10 ** (makeup / 20);
  source.connect(compressor);
  compressor.connect(makeupNode);
  makeupNode.connect(context.destination);
  source.start(0);
  return context.startRendering();
}

/* ---------- loop maker ---------- */

export function loopChannels(channels: Float32Array[], repetitions: number, crossfadeSeconds: number, sampleRate: number): Float32Array[] {
  checkChannels(channels);
  if (!Number.isInteger(repetitions) || repetitions < 2 || repetitions > 100) throw new Error("Repetitions must be 2–100.");
  const length = channels[0].length;
  const fade = Math.min(Math.round(crossfadeSeconds * sampleRate), Math.floor(length / 4));
  if (crossfadeSeconds < 0 || crossfadeSeconds > length / sampleRate / 4) throw new Error("Crossfade must fit inside the segment (max 25%).");
  const loopLength = length - fade;
  const total = length + loopLength * (repetitions - 1);
  if (total * channels.length * 4 > AUDIO_EXPORT_LIMIT * 2) throw new Error("The loop exceeds the export memory limit.");
  const out = channels.map(() => new Float32Array(total));
  for (let c = 0; c < channels.length; c++) {
    const src = channels[c];
    const dst = out[c];
    dst.set(src, 0);
    for (let rep = 1; rep < repetitions; rep++) {
      // Each repetition overlaps the previous tail by `fade` samples.
      const base = length + (rep - 1) * loopLength - fade;
      for (let i = 0; i < fade; i++) {
        const t = i / fade;
        dst[base + i] = dst[base + i] * (1 - t) + src[i] * t;
      }
      dst.set(src.subarray(fade, length), base + fade);
    }
  }
  return out;
}

/* ---------- PCM WAV encoder with selectable bit depth ---------- */

function writePcmSample(view: DataView, offset: number, sample: number, bits: BitDepth) {
  const clamped = Math.max(-1, Math.min(1, sample));
  if (bits === 8) {
    view.setUint8(offset, Math.round(clamped * 127 + 128));
  } else if (bits === 16) {
    view.setInt16(offset, Math.round(clamped * (clamped < 0 ? 32768 : 32767)), true);
  } else if (bits === 24) {
    const value = Math.round(clamped * (clamped < 0 ? 8388608 : 8388607));
    view.setUint8(offset, value & 0xff);
    view.setUint8(offset + 1, (value >> 8) & 0xff);
    view.setUint8(offset + 2, (value >> 16) & 0xff);
  } else {
    view.setInt32(offset, Math.round(clamped * (clamped < 0 ? 2147483648 : 2147483647)), true);
  }
}

function bytesPerSample(bits: BitDepth) { return bits / 8; }

export function encodeWavPcm(channels: Float32Array[], sampleRate: number, bits: BitDepth, dither: boolean): { blob: Blob; clipped: number } {
  checkChannels(channels);
  if (!BIT_DEPTHS.includes(bits)) throw new Error("Choose 8, 16, 24 or 32-bit PCM.");
  if (!Number.isInteger(sampleRate) || sampleRate < 8000 || sampleRate > MAX_SAMPLE_RATE) throw new Error("Sample rate must be 8–48 kHz.");
  const length = channels[0].length;
  const bytesPer = bytesPerSample(bits);
  const blockAlign = channels.length * bytesPer;
  const dataSize = length * blockAlign;
  const headerSize = bits === 8 ? 44 : 44; // same header layout for all PCM depths
  const total = headerSize + dataSize;
  if (total > AUDIO_EXPORT_LIMIT) throw new Error("The result exceeds the export size limit.");
  const bytes = new ArrayBuffer(total);
  const view = new DataView(bytes);
  view.setUint32(0, 0x52494646);
  view.setUint32(4, 36 + dataSize, true);
  view.setUint32(8, 0x57415645);
  view.setUint32(12, 0x666d7420);
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, channels.length, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * blockAlign, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, bits, true);
  view.setUint32(36, 0x64617461);
  view.setUint32(40, dataSize, true);

  // TPDF dither at ±1 LSB when reducing precision from float32.
  const lsb = bits === 8 ? 1 / 128 : bits === 16 ? 1 / 32768 : bits === 24 ? 1 / 8388608 : 1 / 2147483648;
  let clipped = 0;
  let state = 0x9e3779b9;
  const rand = () => { state ^= state << 13; state ^= state >>> 17; state ^= state << 5; return (state >>> 0) / 4294967296; };
  for (let frame = 0; frame < length; frame++) {
    for (let c = 0; c < channels.length; c++) {
      let sample = channels[c][frame];
      if (dither) sample += (rand() - rand()) * lsb;
      if (Math.abs(sample) > 1) clipped++;
      writePcmSample(view, headerSize + (frame * channels.length + c) * bytesPer, sample, bits);
    }
  }
  return { blob: new Blob([bytes], { type: "audio/wav" }), clipped };
}

/* ---------- tone generator ---------- */

export type WaveShape = "sine" | "square" | "triangle" | "sawtooth";

export function toneChannels(options: {
  shape: WaveShape; frequency: number; duration: number; amplitude: number;
  fadeIn: number; fadeOut: number; sampleRate: number; channels: number;
}): Float32Array[] {
  const { shape, frequency, duration, amplitude, fadeIn, fadeOut, sampleRate, channels } = options;
  if (!Number.isFinite(frequency) || frequency < 20 || frequency > 20000) throw new Error("Frequency must be 20–20,000 Hz.");
  if (!Number.isFinite(duration) || duration <= 0 || duration > 60) throw new Error("Duration must be 0–60 seconds.");
  if (!Number.isFinite(amplitude) || amplitude <= 0 || amplitude > 0.5) throw new Error("Amplitude must be above 0 and at most 0.5 (-6 dBFS) for safe playback.");
  if (!Number.isFinite(fadeIn) || !Number.isFinite(fadeOut) || fadeIn < 0 || fadeOut < 0 || fadeIn + fadeOut > duration) {
    throw new Error("Fade durations must fit inside the tone duration.");
  }
  if (![1, 2].includes(channels)) throw new Error("Choose mono or stereo.");
  if (![8000, 11025, 16000, 22050, 24000, 32000, 44100, 48000].includes(sampleRate)) throw new Error("Choose a supported sample rate.");
  const frames = Math.round(duration * sampleRate);
  const fadeInFrames = Math.round(fadeIn * sampleRate);
  const fadeOutFrames = Math.round(fadeOut * sampleRate);
  const out: Float32Array[] = [];
  for (let c = 0; c < channels; c++) {
    const data = new Float32Array(frames);
    for (let i = 0; i < frames; i++) {
      const t = i / sampleRate;
      const phase = (frequency * t) % 1;
      let sample: number;
      switch (shape) {
        case "sine": sample = Math.sin(2 * Math.PI * frequency * t); break;
        case "square": sample = phase < 0.5 ? 1 : -1; break;
        case "triangle": sample = phase < 0.5 ? 4 * phase - 1 : 3 - 4 * phase; break;
        case "sawtooth": sample = 2 * phase - 1; break;
      }
      const env = Math.min(
        fadeInFrames ? i / fadeInFrames : 1,
        fadeOutFrames ? (frames - 1 - i) / fadeOutFrames : 1,
        1,
      );
      data[i] = sample * amplitude * Math.max(0, env);
    }
    out.push(data);
  }
  return out;
}

/* ---------- helpers ---------- */

export function channelsToBlob(channels: Float32Array[], sampleRate: number): Blob {
  const result = encodeWavChannels(channels, sampleRate);
  return result;
}

export { resampleChannel };
