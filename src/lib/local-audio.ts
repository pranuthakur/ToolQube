import { canvasBlob, createCanvas, releaseMedia, waitForMedia } from "./local-media";

export const AUDIO_FILE_LIMIT = 16 * 1024 * 1024;
const MAX_SECONDS = 90;
export const MAX_SAMPLE_RATE = 48_000;
let activeDecode: Promise<AudioBuffer> | null = null;

export async function decodeAudio(file: File, signal: AbortSignal) {
  if (!file.size || file.size > AUDIO_FILE_LIMIT) throw new Error("Choose a non-empty audio file up to 16 MiB.");
  const audio = document.createElement("audio");
  audio.preload = "metadata";
  const url = URL.createObjectURL(file);
  try {
    await waitForMedia(audio, "loadedmetadata", signal, () => { audio.src = url; });
    if (!Number.isFinite(audio.duration) || audio.duration <= 0 || audio.duration > MAX_SECONDS) {
      throw new Error("Audio must have a known duration from 0 to 90 seconds.");
    }
  } finally { releaseMedia(audio, url); }

  // decodeAudioData cannot be cancelled once started. Release cancelled waiters
  // immediately while allowing only one file read and native decode at a time.
  while (activeDecode) {
    signal.throwIfAborted();
    const pending = activeDecode;
    await new Promise<void>((resolve, reject) => {
      const abort = () => reject(signal.reason);
      const done = () => {
        signal.removeEventListener("abort", abort);
        resolve();
      };
      signal.addEventListener("abort", abort, { once: true });
      void pending.then(done, done);
    });
  }
  signal.throwIfAborted();
  const decode = readAndDecodeAudio(file, signal);
  activeDecode = decode;
  try { return await decode; }
  finally { activeDecode = null; }
}

async function readAndDecodeAudio(file: File, signal: AbortSignal) {
  const bytes = await file.arrayBuffer();
  signal.throwIfAborted();
  const header = new DataView(bytes);
  const wav = header.byteLength >= 28 && header.getUint32(0) === 0x52494646 && header.getUint32(8) === 0x57415645;
  let rate = 44_100;
  if (wav) {
    for (let offset = 12; offset + 8 <= header.byteLength;) {
      const length = header.getUint32(offset + 4, true);
      if (length > header.byteLength - offset - 8) break;
      if (header.getUint32(offset) === 0x666d7420 && length >= 16) {
        const channels = header.getUint16(offset + 10, true);
        const sampleRate = header.getUint32(offset + 12, true);
        if (channels < 1 || channels > 2) throw new Error("Only mono and stereo are supported.");
        if (sampleRate >= 8_000 && sampleRate <= MAX_SAMPLE_RATE) rate = sampleRate;
        break;
      }
      offset += 8 + length + (length % 2);
    }
  }
  const context = new OfflineAudioContext(2, 1, rate);
  let decoded: AudioBuffer;
  try { decoded = await context.decodeAudioData(bytes); }
  catch { throw new Error("This audio codec or file is unsupported in this browser."); }
  signal.throwIfAborted();
  if (decoded.duration > MAX_SECONDS || decoded.numberOfChannels > 2 || decoded.numberOfChannels < 1) {
    throw new Error("Decoded audio exceeds the 90-second mono/stereo limit.");
  }
  return decoded;
}

type AudioSettings = { start: number; end: number; gain: number; fadeIn: number; fadeOut: number };

export function encodeWav(buffer: AudioBuffer, settings: AudioSettings) {
  const { start, end, gain, fadeIn, fadeOut } = settings;
  if (!Object.values(settings).every(Number.isFinite) || start < 0 || end <= start || end > buffer.duration ||
      gain < 0 || gain > 4 || fadeIn < 0 || fadeOut < 0 || fadeIn + fadeOut > end - start + 1e-9 ||
      buffer.numberOfChannels < 1 || buffer.numberOfChannels > 2) throw new Error("Check the trim boundaries, gain and fade durations.");
  const rate = buffer.sampleRate;
  const channels = buffer.numberOfChannels;
  const first = Math.round(start * rate), length = Math.round(end * rate) - first;
  if (length < 1 || length > MAX_SECONDS * MAX_SAMPLE_RATE) throw new Error("Select a supported range of at least one sample.");
  const size = length * channels * 2;
  const bytes = new ArrayBuffer(44 + size);
  const view = new DataView(bytes);
  view.setUint32(0, 0x52494646); // RIFF
  view.setUint32(4, 36 + size, true);
  view.setUint32(8, 0x57415645); // WAVE
  view.setUint32(12, 0x666d7420); // fmt
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, channels, true);
  view.setUint32(24, rate, true);
  view.setUint32(28, rate * channels * 2, true);
  view.setUint16(32, channels * 2, true);
  view.setUint16(34, 16, true);
  view.setUint32(36, 0x64617461); // data
  view.setUint32(40, size, true);
  const samples = Array.from({ length: channels }, (_, i) => buffer.getChannelData(i));
  let clipped = 0;
  for (let frame = 0; frame < length; frame++) {
    const envelope = Math.min(1, fadeIn ? frame / (fadeIn * rate) : 1, fadeOut ? (length - 1 - frame) / (fadeOut * rate) : 1);
    for (let channel = 0; channel < channels; channel++) {
      const sample = samples[channel][first + frame] * gain * envelope;
      if (Math.abs(sample) > 1) clipped++;
      const limited = Math.max(-1, Math.min(1, sample));
      view.setInt16(44 + (frame * channels + channel) * 2, Math.round(limited * (limited < 0 ? 32768 : 32767)), true);
    }
  }
  return { blob: new Blob([bytes], { type: "audio/wav" }), clipped };
}

export function renderWaveform(buffer: AudioBuffer) {
  const width = Math.min(1200, buffer.length);
  const band = 160;
  const { canvas, context } = createCanvas(width, band * buffer.numberOfChannels);
  context.fillStyle = "#111827";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.fillStyle = "#f9a8d4";
  for (let channel = 0; channel < buffer.numberOfChannels; channel++) {
    const data = buffer.getChannelData(channel);
    const baseline = band * (channel + 0.5);
    for (let x = 0; x < width; x++) {
      let low = 1, high = -1;
      const end = Math.floor((x + 1) * data.length / width);
      for (let i = Math.floor(x * data.length / width); i < end; i++) {
        low = Math.min(low, data[i]); high = Math.max(high, data[i]);
      }
      const scale = band * 0.45;
      context.fillRect(x, baseline - high * scale, 1, Math.max(1, (high - low) * scale));
    }
  }
  return canvasBlob(canvas);
}
