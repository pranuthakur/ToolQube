/** Audio transformations for Mission 450. All processing is local on decoded
 *  AudioBuffers; exports are 16-bit PCM WAV. Memory is bounded by explicit
 *  duration and byte caps. */

import { encodeWav, MAX_SAMPLE_RATE } from "./local-audio";

export const AUDIO_EXPORT_LIMIT = 96 * 1024 * 1024; // bytes of PCM payload
export const MERGE_FILE_LIMIT = 6;
export const MERGE_TOTAL_SECONDS = 120;
export const SILENCE_MAX_SECONDS = 300;

function wavBytes(channels: number, rate: number, frames: number) {
  return 44 + frames * channels * 2;
}

export function encodeWavChannels(channelData: Float32Array[], sampleRate: number): Blob {
  const channels = channelData.length;
  if (channels < 1 || channels > 2 || !Number.isInteger(sampleRate) || sampleRate < 1 || sampleRate > MAX_SAMPLE_RATE) {
    throw new Error("Only mono or stereo audio at up to 48 kHz is supported.");
  }
  const length = channelData[0]?.length ?? 0;
  if (!length || channelData.some((data) => data.length !== length)) throw new Error("Channel data lengths must match.");
  if (wavBytes(channels, sampleRate, length) > AUDIO_EXPORT_LIMIT) {
    throw new Error("The result exceeds the 96 MiB export limit; shorten the selection.");
  }
  const bytes = new ArrayBuffer(44 + length * channels * 2);
  const view = new DataView(bytes);
  view.setUint32(0, 0x52494646);
  view.setUint32(4, 36 + length * channels * 2, true);
  view.setUint32(8, 0x57415645);
  view.setUint32(12, 0x666d7420);
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, channels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * channels * 2, true);
  view.setUint16(32, channels * 2, true);
  view.setUint16(34, 16, true);
  view.setUint32(36, 0x64617461);
  view.setUint32(40, length * channels * 2, true);
  for (let frame = 0; frame < length; frame++) {
    for (let channel = 0; channel < channels; channel++) {
      const sample = Math.max(-1, Math.min(1, channelData[channel][frame]));
      view.setInt16(44 + (frame * channels + channel) * 2, Math.round(sample * (sample < 0 ? 32768 : 32767)), true);
    }
  }
  return new Blob([bytes], { type: "audio/wav" });
}

/** Linear-interpolation resample used by speed changes and merge normalization. */
export function resampleChannel(data: Float32Array, fromRate: number, toRate: number): Float32Array {
  if (fromRate === toRate) return data.slice();
  const ratio = fromRate / toRate;
  const outLength = Math.max(1, Math.round(data.length / ratio));
  const out = new Float32Array(outLength);
  for (let i = 0; i < outLength; i++) {
    const position = i * ratio;
    const index = Math.floor(position);
    const fraction = position - index;
    const a = data[Math.min(index, data.length - 1)];
    const b = data[Math.min(index + 1, data.length - 1)];
    out[i] = a + (b - a) * fraction;
  }
  return out;
}

export function mergeChannels(parts: Float32Array[][], sampleRate: number): Float32Array[][] {
  const channels = Math.max(...parts.map((p) => p.length));
  const total = parts.reduce((sum, p) => sum + p[0].length, 0);
  const merged: Float32Array[][] = Array.from({ length: channels }, () => [new Float32Array(total)]);
  let offset = 0;
  for (const part of parts) {
    for (let c = 0; c < channels; c++) {
      const source = part[Math.min(c, part.length - 1)] ?? new Float32Array(part[0].length);
      merged[c][0].set(source, offset);
    }
    offset += part[0].length;
  }
  return merged;
}

export function changeSpeed(data: Float32Array, factor: number): Float32Array {
  if (!Number.isFinite(factor) || factor <= 0 || factor > 4) throw new Error("Speed factor must be greater than 0 and at most 4.");
  // factor > 1 speeds up (shorter); resample by treating input as if played faster.
  const outLength = Math.max(1, Math.round(data.length / factor));
  const out = new Float32Array(outLength);
  for (let i = 0; i < outLength; i++) {
    const position = i * factor;
    const index = Math.floor(position);
    const fraction = position - index;
    const a = data[Math.min(index, data.length - 1)];
    const b = data[Math.min(index + 1, data.length - 1)];
    out[i] = a + (b - a) * fraction;
  }
  return out;
}

export function reverseChannel(data: Float32Array): Float32Array {
  const out = new Float32Array(data.length);
  for (let i = 0; i < data.length; i++) out[i] = data[data.length - 1 - i];
  return out;
}

export function normalizeChannel(data: Float32Array, targetDb: number): { data: Float32Array; gainDb: number; peakBefore: number } {
  if (!Number.isFinite(targetDb) || targetDb > 0 || targetDb < -60) throw new Error("Target level must be between -60 and 0 dBFS.");
  let peak = 0;
  for (const sample of data) peak = Math.max(peak, Math.abs(sample));
  if (peak === 0) return { data: data.slice(), gainDb: 0, peakBefore: 0 };
  const target = 10 ** (targetDb / 20);
  const gain = target / peak;
  const out = new Float32Array(data.length);
  for (let i = 0; i < data.length; i++) out[i] = data[i] * gain;
  return { data: out, gainDb: 20 * Math.log10(gain), peakBefore: peak };
}

export function stereoToMono(channels: Float32Array[], mode: "average" | "left" | "right"): Float32Array {
  if (channels.length === 1) throw new Error("This audio is already mono.");
  if (channels.length > 2) throw new Error("Only mono and stereo audio are supported.");
  const length = channels[0].length;
  const out = new Float32Array(length);
  if (mode === "left") out.set(channels[0]);
  else if (mode === "right") out.set(channels[1]);
  else for (let i = 0; i < length; i++) out[i] = (channels[0][i] + channels[1][i]) / 2;
  return out;
}

export function silenceChannels(frames: number, channels: number, sampleRate: number): Float32Array[] {
  if (!Number.isInteger(frames) || frames < 1 || frames > SILENCE_MAX_SECONDS * MAX_SAMPLE_RATE) {
    throw new Error("Duration is limited to " + SILENCE_MAX_SECONDS + " seconds at 48 kHz.");
  }
  return Array.from({ length: channels }, () => new Float32Array(frames));
}

/** Convenience wrapper around the shared WAV encoder for full-buffer edits. */
export function encodeEditedWav(buffer: AudioBuffer, transform: (channels: Float32Array[]) => Float32Array[], sampleRate?: number): { blob: Blob } {
  const channels = Array.from({ length: buffer.numberOfChannels }, (_, i) => buffer.getChannelData(i).slice());
  const rate = sampleRate ?? buffer.sampleRate;
  const out = transform(channels).map((data) => resampleChannel(data, buffer.sampleRate, rate));
  return { blob: encodeWavChannels(out, rate) };
}

export { encodeWav };
