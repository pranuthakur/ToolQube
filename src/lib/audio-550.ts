import { numberIn } from "./mission-550-input";

export type AudioProgress = (progress: number) => void;
type Settings = Record<string, string>;

export async function audioChunks(length: number, signal: AbortSignal, run: (start: number, end: number) => void, progress?: AudioProgress) {
  const block = 131_072;
  for (let start = 0; start < length; start += block) {
    signal.throwIfAborted();
    const end = Math.min(length, start + block);
    run(start, end);
    progress?.(end / length);
    if (end < length) await new Promise<void>((resolve) => setTimeout(resolve, 0));
  }
}

export async function noiseGate(channels: Float32Array[], rate: number, settings: Settings, signal: AbortSignal, progress?: AudioProgress) {
  const threshold = 10 ** (numberIn(settings.threshold, -100, 0, "Threshold") / 20);
  const floor = 10 ** (numberIn(settings.floor, -120, 0, "Attenuation floor") / 20);
  const attack = Math.round(numberIn(settings.attack, 0, 2000, "Attack") * rate / 1000);
  const release = Math.round(numberIn(settings.release, 0, 5000, "Release") * rate / 1000);
  const hold = Math.round(numberIn(settings.hold, 0, 5000, "Hold") * rate / 1000);
  const output = channels.map((data) => new Float32Array(data.length));
  let gain = floor;
  let remainingHold = 0;
  await audioChunks(channels[0].length, signal, (start, end) => {
    for (let i = start; i < end; i++) {
      let peak = 0;
      for (const channel of channels) peak = Math.max(peak, Math.abs(channel[i]));
      const open = peak >= threshold || remainingHold > 0;
      remainingHold = peak >= threshold ? hold : Math.max(0, remainingHold - 1);
      gain = open
        ? attack ? Math.min(1, gain + (1 - floor) / attack) : 1
        : release ? Math.max(floor, gain - (1 - floor) / release) : floor;
      for (let channel = 0; channel < channels.length; channel++) output[channel][i] = channels[channel][i] * gain;
    }
  }, progress);
  return output;
}

export async function amplitude(channels: Float32Array[], signal: AbortSignal) {
  const means = channels.map(() => 0);
  const peaks = channels.map(() => 0);
  await audioChunks(channels[0].length, signal, (start, end) => {
    channels.forEach((data, channel) => {
      let sum = means[channel];
      let peak = peaks[channel];
      for (let i = start; i < end; i++) {
        sum += data[i];
        peak = Math.max(peak, Math.abs(data[i]));
      }
      means[channel] = sum;
      peaks[channel] = peak;
    });
  });
  return { means: means.map((sum) => sum / channels[0].length), peaks };
}

type Effect = "dc" | "phase" | "balance" | "width" | "echo";
export async function transformAudio(effect: Effect, channels: Float32Array[], rate: number, settings: Settings, signal: AbortSignal, progress?: AudioProgress) {
  const sourceLength = channels[0].length;
  let length = sourceLength;
  let transform: (channel: number, frame: number) => number;
  let mono: Float32Array | undefined;
  let correlation: number | undefined;
  const original = await amplitude(channels, signal);
  const stereo = channels.length === 2;
  if ((effect === "balance" || effect === "width") && !stereo) throw new Error("Choose a stereo source.");
  if (effect === "dc") {
    transform = (channel, frame) => channels[channel][frame] - original.means[channel];
  } else if (effect === "phase") {
    const selected = settings.channel;
    if (!["All channels", "First channel", "Second channel"].includes(selected) || (selected === "Second channel" && !stereo)) throw new Error("Choose a channel present in the source.");
    transform = (channel, frame) => channels[channel][frame] * (selected === "All channels" || channel === (selected === "First channel" ? 0 : 1) ? -1 : 1);
  } else if (effect === "balance") {
    const balance = numberIn(settings.balance, -100, 100, "Balance") / 100;
    const levels = [
      (1 - Math.max(0, balance)) * 10 ** (numberIn(settings.left, -60, 12, "Left gain") / 20),
      (1 + Math.min(0, balance)) * 10 ** (numberIn(settings.right, -60, 12, "Right gain") / 20),
    ];
    transform = (channel, frame) => channels[channel][frame] * levels[channel];
  } else if (effect === "width") {
    const width = numberIn(settings.width, 0, 300, "Width") / 100;
    transform = (channel, frame) => {
      const mid = (channels[0][frame] + channels[1][frame]) / 2;
      const side = (channels[0][frame] - channels[1][frame]) / 2;
      return mid + side * width * (channel === 0 ? 1 : -1);
    };
    mono = new Float32Array(length);
  } else {
    const delay = Math.round(numberIn(settings.delay, 10, 2000, "Delay") * rate / 1000);
    const feedback = numberIn(settings.feedback, 0, 85, "Feedback") / 100;
    const wet = numberIn(settings.wet, 0, 100, "Wet mix") / 100;
    const tail = feedback ? Math.max(1, Math.ceil(Math.log(0.001) / Math.log(feedback))) : 1;
    if (settings.tail === "true" && wet > 0) length += Math.min(rate * 10, delay * tail);
    const history = channels.map(() => new Float32Array(delay));
    transform = (channel, frame) => {
      const dry = channels[channel][frame] ?? 0;
      const ringIndex = frame % delay;
      const tap = history[channel][ringIndex];
      history[channel][ringIndex] = dry + tap * feedback;
      return dry * (1 - wet) + tap * wet;
    };
  }
  const output = channels.map(() => new Float32Array(length));
  await audioChunks(length, signal, (start, end) => {
    for (let c = 0; c < output.length; c++) for (let i = start; i < end; i++) output[c][i] = transform(c, i);
  }, (fraction) => progress?.(fraction * 0.65));
  const raw = await amplitude(output, signal);
  const max = Math.max(...raw.peaks);
  const normalize = effect === "dc" && settings.normalize === "true";
  // Keep channel ratios when reducing peaks to fit the PCM range.
  const gain = max > 0 && (normalize || max > 1) ? (normalize ? 0.99 : 1) / max : 1;
  let leftSquared = 0, rightSquared = 0, cross = 0;
  await audioChunks(length, signal, (start, end) => {
    for (let i = start; i < end; i++) {
      for (const channel of output) channel[i] *= gain;
      if (mono) {
        const left = output[0][i], right = output[1][i];
        mono[i] = (left + right) / 2;
        leftSquared += left * left;
        rightSquared += right * right;
        cross += left * right;
      }
    }
  }, (fraction) => progress?.(0.65 + 0.35 * fraction));
  if (mono && leftSquared && rightSquared) correlation = Math.max(-1, Math.min(1, cross / Math.sqrt(leftSquared * rightSquared)));
  return { channels: output, original, corrected: { peaks: raw.peaks.map((peak) => peak * gain), means: raw.means.map((mean) => mean * gain) }, rawPeak: max, gain, mono, correlation };
}

export async function renderReverb(buffer: AudioBuffer, settings: Settings, signal: AbortSignal) {
  const decay = numberIn(settings.decay, 0.1, 5, "Decay");
  const wet = numberIn(settings.wet, 0, 100, "Wet mix") / 100;
  const predelay = numberIn(settings.predelay, 0, 500, "Pre-delay") / 1000;
  const rate = buffer.sampleRate;
  const decayFrames = Math.round(decay * rate);
  const tailFrames = wet > 0 ? decayFrames + Math.round(predelay * rate) : 0;
  const context = new OfflineAudioContext(buffer.numberOfChannels, buffer.length + tailFrames, rate);
  const source = context.createBufferSource();
  source.buffer = buffer;
  const dry = context.createGain();
  dry.gain.value = 1 - wet;
  source.connect(dry).connect(context.destination);
  if (wet > 0) {
    const impulse = context.createBuffer(buffer.numberOfChannels, decayFrames, rate);
    let pseudo = 679293;
    for (let c = 0; c < impulse.numberOfChannels; c++) {
      const samples = impulse.getChannelData(c);
      await audioChunks(decayFrames, signal, (start, end) => {
        for (let i = start; i < end; i++) {
          pseudo = (Math.imul(pseudo, 1664525) + 1013904223) | 0;
          samples[i] = (pseudo / 2147483648) * Math.exp(-6.9 * i / decayFrames);
        }
      });
    }
    const delay = context.createDelay(1);
    delay.delayTime.value = predelay;
    const convolver = context.createConvolver();
    convolver.buffer = impulse;
    const level = context.createGain();
    level.gain.value = wet;
    source.connect(delay).connect(convolver).connect(level).connect(context.destination);
  }
  signal.throwIfAborted();
  source.start();
  const rendered = await context.startRendering();
  signal.throwIfAborted();
  const channels = Array.from({ length: rendered.numberOfChannels }, (_, i) => rendered.getChannelData(i));
  const peaks = (await amplitude(channels, signal)).peaks;
  const max = Math.max(...peaks);
  if (max > 1) await audioChunks(rendered.length, signal, (start, end) => {
    for (const channel of channels) for (let i = start; i < end; i++) channel[i] /= max;
  });
  return { channels, gainReduction: max > 1 ? 20 * Math.log10(max) : 0 };
}

export function frequencySpectrum(channels: Float32Array[], rate: number, start: number, size: number, windowName: string) {
  if (![1024, 2048, 4096, 8192, 16384].includes(size) || !["Hann", "Rectangular"].includes(windowName)) throw new Error("Choose a supported FFT size and window.");
  const offset = Math.round(numberIn(start, 0, channels[0].length / rate, "Window start") * rate);
  if (offset + size > channels[0].length) throw new Error("Use an earlier start or a smaller FFT window.");
  const power = new Float64Array(size / 2 + 1);
  for (const channel of channels) {
    const real = new Float64Array(size), imaginary = new Float64Array(size);
    let weightSum = 0;
    for (let i = 0, reversed = 0; i < size; i++) {
      const weight = windowName === "Hann" ? 0.5 - 0.5 * Math.cos(2 * Math.PI * i / (size - 1)) : 1;
      real[reversed] = channel[offset + i] * weight;
      weightSum += weight;
      let mask = size >> 1;
      while (mask && (reversed & mask)) { reversed ^= mask; mask >>= 1; }
      reversed ^= mask;
    }
    for (let length = 2; length <= size; length *= 2) {
      const half = length / 2;
      for (let k = 0; k < half; k++) {
        const angle = -2 * Math.PI * k / length;
        const cosine = Math.cos(angle), sine = Math.sin(angle);
        for (let i = k; i < size; i += length) {
          const j = i + half;
          const re = real[j] * cosine - imaginary[j] * sine;
          const im = real[j] * sine + imaginary[j] * cosine;
          real[j] = real[i] - re; imaginary[j] = imaginary[i] - im;
          real[i] += re; imaginary[i] += im;
        }
      }
    }
    for (let i = 0; i < power.length; i++) power[i] += ((i === 0 || i === size / 2 ? 1 : 2) * Math.hypot(real[i], imaginary[i]) / weightSum) ** 2 / channels.length;
  }
  const rows = Array.from(power, (value, index) => ({ hz: index * rate / size, dbfs: 10 * Math.log10(Math.max(1e-16, value)) }));
  const peaks = rows.filter((row, i) => i > 0 && i < rows.length - 1 && row.dbfs > -100 && row.dbfs > rows[i - 1].dbfs && row.dbfs >= rows[i + 1].dbfs)
    .sort((a, b) => b.dbfs - a.dbfs).slice(0, 8);
  return { rows, peaks, resolution: rate / size };
}

export async function estimateTempo(channels: Float32Array[], rate: number, min: number, max: number, signal: AbortSignal, progress?: AudioProgress) {
  numberIn(min, 30, 240, "Minimum tempo");
  numberIn(max, 30, 240, "Maximum tempo");
  if (min >= max || channels[0].length / rate < 4) throw new Error("Use an increasing range and at least four seconds of audio.");
  const step = Math.round(rate / 100);
  const frames = Math.floor(channels[0].length / step);
  const rms = new Float64Array(frames);
  await audioChunks(frames * step, signal, (start, end) => {
    for (const channel of channels) for (let i = start; i < end; i++) rms[Math.floor(i / step)] += channel[i] ** 2 / (step * channels.length);
  }, progress);
  const onset = Array.from(rms, (value, i) => i ? Math.max(0, Math.sqrt(value) - Math.sqrt(rms[i - 1])) : 0);
  const energy = onset.reduce((sum, value) => sum + value * value, 0);
  const active = onset.filter((value) => value > 0.008).length;
  if (energy < 0.0001 || active < 3) return { bpm: null, confidence: "insufficient rhythmic signal", alternatives: [] };
  const cadence = rate / step;
  const candidates: { bpm: number; score: number }[] = [];
  for (let lag = Math.floor(60 * cadence / max); lag <= Math.ceil(60 * cadence / min); lag++) {
    const bpm = 60 * cadence / lag;
    if (bpm < min || bpm > max) continue;
    let score = 0;
    for (let i = lag; i < frames; i++) score += onset[i] * onset[i - lag];
    candidates.push({ bpm: Math.round(bpm * 10) / 10, score: score / energy });
  }
  const peaks = candidates.filter((candidate, i) => candidate.score >= (candidates[i - 1]?.score ?? 0) && candidate.score > (candidates[i + 1]?.score ?? 0))
    .sort((a, b) => b.score - a.score).slice(0, 5);
  if (!peaks.length || peaks[0].score < 0.12) return { bpm: null, confidence: "no clear periodic onset", alternatives: [] };
  return { bpm: peaks[0].bpm, confidence: peaks[0].score > 0.5 && peaks[0].score - (peaks[1]?.score ?? 0) > 0.12 ? "clear candidate" : "ambiguous", alternatives: peaks };
}
