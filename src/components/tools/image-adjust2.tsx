"use client";

import { ImageFacts } from "./image-guidance";

import { useImageProcessor } from "./use-image-processor";

import { useState } from "react";
import { UploadZone } from "@/components/upload-zone";
import { Shell } from "./shell";
import { SectionLabel } from "./shared";
import { IMG_ALL_ACCEPT, baseName } from "@/lib/utils";
import { toast } from "@/lib/toast";
import type { OutFormat } from "./image-utils";
import {
  useSingleImage, loadSource, makeCanvas, pixels, putPixels,
  encodeImg, SliderField, FormatSelect, clamp255,
} from "./imgfx";
import { useImgState, useCanvasTool, previewNode } from "./image-adjust";

const ACCEPT = { title: "Drop an image here", subtitle: "JPG, PNG or WebP — processed locally in your browser" };

/* ============================================================
   COLOR SPACE CONVERTER
   ============================================================ */
const CS_MODES = [
  { id: "gray", label: "Grayscale (luma)" },
  { id: "sepia", label: "Sepia" },
  { id: "invert", label: "Negative (inverted)" },
  { id: "cmyk", label: "CMYK gamut (print-safe)" },
  { id: "hue", label: "Hue channel" },
  { id: "sat", label: "Saturation channel" },
  { id: "val", label: "Value channel" },
] as const;

export function ImageColorSpaceTool() {
  const { img, pick, format, setFormat } = useImgState();
  const [mode, setMode] = useState<string>("gray");

  const render = (src: HTMLImageElement, canvas: HTMLCanvasElement) => {
    const ctx = canvas.getContext("2d")!;
    ctx.drawImage(src, 0, 0, canvas.width, canvas.height);
    const d = pixels(canvas);
    for (let i = 0; i < d.data.length; i += 4) {
      const r = d.data[i], g = d.data[i + 1], b = d.data[i + 2];
      if (mode === "gray") {
        const v = 0.299 * r + 0.587 * g + 0.114 * b;
        d.data[i] = v; d.data[i + 1] = v; d.data[i + 2] = v;
      } else if (mode === "sepia") {
        d.data[i] = clamp255(0.393 * r + 0.769 * g + 0.189 * b);
        d.data[i + 1] = clamp255(0.349 * r + 0.686 * g + 0.168 * b);
        d.data[i + 2] = clamp255(0.272 * r + 0.534 * g + 0.131 * b);
      } else if (mode === "invert") {
        d.data[i] = 255 - r; d.data[i + 1] = 255 - g; d.data[i + 2] = 255 - b;
      } else if (mode === "cmyk") {
        const k = 1 - Math.max(r, g, b) / 255;
        const kk = 1 - k || 1;
        const c = (1 - r / 255 - k) / kk;
        const m = (1 - g / 255 - k) / kk;
        const y = (1 - b / 255 - k) / kk;
        d.data[i] = clamp255(255 * (1 - Math.min(1, c * (1 - k) + k)));
        d.data[i + 1] = clamp255(255 * (1 - Math.min(1, m * (1 - k) + k)));
        d.data[i + 2] = clamp255(255 * (1 - Math.min(1, y * (1 - k) + k)));
      } else {
        const rf = r / 255, gf = g / 255, bf = b / 255;
        const mx = Math.max(rf, gf, bf), mn = Math.min(rf, gf, bf), df = mx - mn;
        let hh = 0;
        if (df) {
          if (mx === rf) hh = (gf - bf) / df + (gf < bf ? 6 : 0);
          else if (mx === gf) hh = (bf - rf) / df + 2;
          else hh = (rf - gf) / df + 4;
          hh /= 6;
        }
        const s = mx ? df / mx : 0;
        const pv = mode === "hue" ? hh * 1530 : mode === "sat" ? s * 255 : mx * 255;
        d.data[i] = pv; d.data[i + 1] = pv; d.data[i + 2] = pv;
      }
    }
    putPixels(canvas, d);
  };
  const preview = previewNode(img, render, [mode]);
  const { progress, result, busy, process, reset } = useCanvasTool(img, format, "colorspace", render, CS_MODES.find((m) => m.id === mode)?.label);

  if (!img) return <UploadZone accept={IMG_ALL_ACCEPT} multiple={false} onFiles={pick} {...ACCEPT} />;
  return (
    <Shell
      upload={<UploadZone accept={IMG_ALL_ACCEPT} multiple={false} onFiles={pick} title="Drop a new image" subtitle="Replaces the current image" compact />}
      preview={preview}
      options={
        <div className="card space-y-4 p-4">
          <SectionLabel>Color space</SectionLabel>
          <select className="input w-full" value={mode} onChange={(e) => setMode(e.target.value)} aria-label="Color space">
            {CS_MODES.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
          </select>
          <FormatSelect value={format} onChange={(v) => setFormat(v as OutFormat)} />
        </div>
      }
      action={{ label: "Convert", disabled: !img, busy, onClick: process }}
      progress={progress} result={result} onReset={reset}
    />
  );
}

/* ============================================================
   LUT FILTER
   ============================================================ */
interface LutPreset { id: string; label: string; desc: string; f: (i: number) => number }
const LUT_PRESETS: LutPreset[] = [
  { id: "fade", label: "Fade", desc: "Lifted blacks, soft contrast", f: (i) => Math.round(40 + (i / 255) * 200) },
  { id: "vivid", label: "Vivid", desc: "S-curve contrast boost", f: (i) => { const x = i / 255; return Math.round(255 / (1 + Math.exp(-12 * (x - 0.5)))); } },
  { id: "warm", label: "Warm", desc: "Golden-hour warmth", f: (i) => i },
  { id: "cool", label: "Cool", desc: "Steel-blue cast", f: (i) => i },
  { id: "matte", label: "Matte", desc: "Flat film look", f: (i) => Math.round(i * 0.85 + 25) },
  { id: "noir", label: "Noir", desc: "Hard B&W contrast", f: (i) => (i < 128 ? 0 : 255) },
];

export function ImageLutTool() {
  const { img, pick, format, setFormat } = useImgState();
  const [preset, setPreset] = useState("fade");
  const [amount, setAmount] = useState(100);

  const render = (src: HTMLImageElement, canvas: HTMLCanvasElement) => {
    const p = LUT_PRESETS.find((x) => x.id === preset)!;
    const lr = new Uint8ClampedArray(256), lg = new Uint8ClampedArray(256), lb = new Uint8ClampedArray(256);
    const warm = preset === "warm", cool = preset === "cool";
    for (let i = 0; i < 256; i++) {
      lr[i] = clamp255(p.f(i) + (warm ? 18 : cool ? -18 : 0));
      lg[i] = clamp255(p.f(i) + (warm ? 6 : cool ? -4 : 0));
      lb[i] = clamp255(p.f(i) + (warm ? -14 : cool ? 16 : 0));
    }
    const ctx = canvas.getContext("2d")!;
    ctx.drawImage(src, 0, 0, canvas.width, canvas.height);
    const d = pixels(canvas);
    const a = amount / 100;
    for (let i = 0; i < d.data.length; i += 4) {
      d.data[i] = clamp255(d.data[i] * (1 - a) + lr[d.data[i]] * a);
      d.data[i + 1] = clamp255(d.data[i + 1] * (1 - a) + lg[d.data[i + 1]] * a);
      d.data[i + 2] = clamp255(d.data[i + 2] * (1 - a) + lb[d.data[i + 2]] * a);
    }
    putPixels(canvas, d);
  };
  const preview = previewNode(img, render, [preset, amount]);
  const { progress, result, busy, process, reset } = useCanvasTool(img, format, "lut", render, LUT_PRESETS.find((p) => p.id === preset)?.label);

  if (!img) return <UploadZone accept={IMG_ALL_ACCEPT} multiple={false} onFiles={pick} {...ACCEPT} />;
  return (
    <Shell
      upload={<UploadZone accept={IMG_ALL_ACCEPT} multiple={false} onFiles={pick} title="Drop a new image" subtitle="Replaces the current image" compact />}
      preview={preview}
      options={
        <div className="card space-y-4 p-4">
          <SectionLabel>LUT filter</SectionLabel>
          <div className="grid gap-2 sm:grid-cols-2">
            {LUT_PRESETS.map((p) => (
              <button
                key={p.id}
                onClick={() => setPreset(p.id)}
                className={`rounded-xl border px-3 py-2 text-left text-sm ${preset === p.id ? "border-[var(--primary)] bg-[rgba(var(--primary-rgb),0.12)]" : "border-[var(--line)]"}`}
              >
                <span className="font-semibold">{p.label}</span>
                <span className="block text-xs text-[var(--muted)]">{p.desc}</span>
              </button>
            ))}
          </div>
          <SliderField label="Intensity" value={amount} min={0} max={100} onChange={setAmount} display={`${amount}%`} />
          <FormatSelect value={format} onChange={(v) => setFormat(v as OutFormat)} />
        </div>
      }
      action={{ label: "Apply LUT", disabled: !img, busy, onClick: process }}
      progress={progress} result={result} onReset={reset}
    />
  );
}

/* ============================================================
   HISTOGRAM VIEWER
   ============================================================ */
export function ImageHistogramTool() {
  const { img, pick } = useSingleImage();
  const [stats, setStats] = useState<{ mean: number; dark: number; bright: number } | null>(null);
  const { progress, result, setResult, busy, run, reset } = useImageProcessor(img);

  const process = () =>
    run(async (setP) => {
      if (!img) return;
      setP(15, "Analyzing pixels…");
      const src = await loadSource(img.url);
      const maxDim = 1200;
      const scale = Math.min(1, maxDim / Math.max(src.naturalWidth, src.naturalHeight));
      const c = makeCanvas(Math.round(src.naturalWidth * scale), Math.round(src.naturalHeight * scale));
      const ctx = c.getContext("2d", { willReadFrequently: true })!;
      ctx.drawImage(src, 0, 0, c.width, c.height);
      const d = pixels(c);
      const bins = [new Uint32Array(256), new Uint32Array(256), new Uint32Array(256), new Uint32Array(256)];
      let total = 0, sum = 0, dark = 0, bright = 0;
      for (let i = 0; i < d.data.length; i += 4) {
        if (d.data[i + 3] < 8) continue;
        total++;
        const lum = 0.299 * d.data[i] + 0.587 * d.data[i + 1] + 0.114 * d.data[i + 2];
        sum += lum;
        if (lum < 64) dark++;
        if (lum > 192) bright++;
        bins[0][d.data[i]]++; bins[1][d.data[i + 1]]++; bins[2][d.data[i + 2]]++; bins[3][Math.round(lum)]++;
      }
      setP(60, "Drawing chart…");
      const W = 960, H = 420, pad = 40;
      const chart = makeCanvas(W, H);
      const cctx = chart.getContext("2d")!;
      cctx.fillStyle = "#fffdf8";
      cctx.fillRect(0, 0, W, H);
      const colors = ["#b85432", "#2e5e4e", "#8a6d3b", "#3a3630"];
      const maxCount = Math.max(...bins.map((b) => Math.max(...b)));
      const plotW = W - pad * 2, plotH = H - pad * 2 - 30;
      bins.forEach((bin, bi) => {
        cctx.fillStyle = colors[bi];
        const bw = plotW / 256;
        for (let v = 0; v < 256; v++) {
          const h = (bin[v] / maxCount) * plotH;
          cctx.globalAlpha = bi === 3 ? 0.9 : 0.45;
          cctx.fillRect(pad + v * bw, pad + plotH - h, Math.max(1, bw - 0.5), h);
        }
      });
      cctx.globalAlpha = 1;
      cctx.fillStyle = "#3a3630";
      cctx.font = "12px monospace";
      cctx.fillText("0", pad, H - 10);
      cctx.fillText("128", pad + plotW / 2 - 12, H - 10);
      cctx.fillText("255", pad + plotW - 20, H - 10);
      cctx.fillText("R", pad, 16); cctx.fillText("G", pad + 16, 16); cctx.fillText("B", pad + 32, 16); cctx.fillText("Luma", pad + 56, 16);
      const blob = await new Promise<Blob>((res, rej) => chart.toBlob((b) => (b ? res(b) : rej(new Error("encode failed"))), "image/png"));
      const mean = total ? sum / total : 0;
      const st = { mean: Math.round(mean), dark: total ? Math.round((dark / total) * 100) : 0, bright: total ? Math.round((bright / total) * 100) : 0 };
      setStats(st);
      setP(95, "Done");
      setResult({
        blob,
        name: `${baseName(img.name)}_histogram.png`,
        meta: `mean luma ${st.mean}/255 · ${st.dark}% dark · ${st.bright}% bright pixels`,
      });
    });

  if (!img) return <UploadZone accept={IMG_ALL_ACCEPT} multiple={false} onFiles={pick} {...ACCEPT} />;
  return (
    <Shell
      upload={<UploadZone accept={IMG_ALL_ACCEPT} multiple={false} onFiles={pick} title="Drop a new image" subtitle="Replaces the current image" compact />}
      preview={
        <div className="card space-y-2 p-4">
          <SectionLabel>Source</SectionLabel>
          <ImageFacts img={img} />
          <img src={img.url} alt="Source" className="mx-auto max-h-48 rounded-lg object-contain" />
          {result && stats && (
            <p className="text-center text-xs text-[var(--muted)]">
              Mean luma {stats.mean} · {stats.dark}% shadows · {stats.bright}% highlights
            </p>
          )}
        </div>
      }
      action={{ label: "Analyze histogram", disabled: !img, busy, onClick: process }}
      progress={progress} result={result} onReset={reset}
    />
  );
}

/* ============================================================
   HISTOGRAM EQUALIZER
   ============================================================ */
export function ImageHistogramEqualizeTool() {
  const { img, pick, format, setFormat } = useImgState();
  const [strength, setStrength] = useState(100);

  const render = (src: HTMLImageElement, canvas: HTMLCanvasElement) => {
    const ctx = canvas.getContext("2d")!;
    ctx.drawImage(src, 0, 0, canvas.width, canvas.height);
    const d = pixels(canvas);
    const n = d.data.length / 4;
    const lum = new Float32Array(n);
    const hist = new Uint32Array(256);
    for (let i = 0, p = 0; i < d.data.length; i += 4, p++) {
      const a = d.data[i + 3];
      const l = a < 8 ? -1 : 0.299 * d.data[i] + 0.587 * d.data[i + 1] + 0.114 * d.data[i + 2];
      lum[p] = l;
      if (l >= 0) hist[Math.min(255, Math.round(l))]++;
    }
    const cdf = new Float32Array(256);
    let acc = 0, cdfMin = -1;
    for (let v = 0; v < 256; v++) {
      acc += hist[v];
      cdf[v] = acc;
      if (cdfMin < 0 && acc > 0) cdfMin = acc;
    }
    const denom = Math.max(1, n - (cdfMin > 0 ? cdfMin : 0));
    const lut = new Float32Array(256);
    for (let v = 0; v < 256; v++) {
      lut[v] = cdfMin < 0 ? v : ((cdf[v] - cdfMin) / denom) * 255;
    }
    const a = strength / 100;
    for (let i = 0, p = 0; i < d.data.length; i += 4, p++) {
      if (lum[p] < 0) continue;
      const old = lum[p];
      const target = lut[Math.min(255, Math.round(old))];
      const ratio = old > 1 ? target / old : 1;
      const mix = 1 + (ratio - 1) * a;
      d.data[i] = clamp255(d.data[i] * mix);
      d.data[i + 1] = clamp255(d.data[i + 1] * mix);
      d.data[i + 2] = clamp255(d.data[i + 2] * mix);
    }
    putPixels(canvas, d);
  };
  const preview = previewNode(img, render, [strength]);
  const { progress, result, busy, process, reset } = useCanvasTool(img, format, "equalized", render, `${strength}% strength`);

  if (!img) return <UploadZone accept={IMG_ALL_ACCEPT} multiple={false} onFiles={pick} {...ACCEPT} />;
  return (
    <Shell
      upload={<UploadZone accept={IMG_ALL_ACCEPT} multiple={false} onFiles={pick} title="Drop a new image" subtitle="Replaces the current image" compact />}
      preview={preview}
      options={
        <div className="card space-y-4 p-4">
          <SectionLabel>Equalization</SectionLabel>
          <SliderField label="Strength" value={strength} min={10} max={100} onChange={setStrength} display={`${strength}%`} />
          <FormatSelect value={format} onChange={(v) => setFormat(v as OutFormat)} />
        </div>
      }
      action={{ label: "Equalize histogram", disabled: !img, busy, onClick: process }}
      progress={progress} result={result} onReset={reset}
    />
  );
}
