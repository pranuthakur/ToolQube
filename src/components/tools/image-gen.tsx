"use client";

import { ImageFacts } from "./image-guidance";

import { InputGuidance } from "./media-guidance";

import { useImageProcessor } from "./use-image-processor";

import { useEffect, useRef, useState } from "react";
import { loadJSZip } from "@/lib/lazy-deps";
import { UploadZone } from "@/components/upload-zone";
import { Shell } from "./shell";
import { SectionLabel } from "./shared";
import { IMG_ALL_ACCEPT, baseName } from "@/lib/utils";
import { toast } from "@/lib/toast";
import type { OutFormat } from "./image-utils";
import { canvasToBlob, loadImageFile, type ImgFile } from "./image-utils";
import {
  useSingleImage, loadSource, makeCanvas, pixels, putPixels,
  encodeImg, SliderField, FormatSelect, ColorField, hexToRgb, rgbToHsl, hslToRgb, clamp255,
} from "./imgfx";
import { useImgState, useCanvasTool, previewNode } from "./image-adjust";

const ACCEPT = { title: "Drop an image here", subtitle: "JPG, PNG or WebP — processed locally in your browser" };

/** Revoke every staged object URL when the tool unmounts (SPA navigation). */
function useRevokeOnLeave(files: ImgFile[]) {
  const ref = useRef(files);
  ref.current = files;
  useEffect(() => () => { ref.current.forEach((f) => URL.revokeObjectURL(f.url)); }, []);
}

/* ============================================================
   CONTACT SHEET MAKER
   ============================================================ */
interface SheetImg { img: ImgFile; el: HTMLImageElement }

export function ContactSheetTool() {
  const [files, setFiles] = useState<ImgFile[]>([]);
  const [thumb, setThumb] = useState(220);
  const [gap, setGap] = useState(16);
  const [bg, setBg] = useState("#efe6d8");
  const [labels, setLabels] = useState(true);
  const [cols, setCols] = useState(4);
  const { progress, result, setResult, busy, run, reset } = useImageProcessor(files);
  useRevokeOnLeave(files);

  const addFiles = async (fs: File[]) => {
    const imgs = fs.filter((f) => /^image\/(jpe?g|png|webp)$/i.test(f.type) || /\.(jpe?g|png|webp)$/i.test(f.name));
    if (!imgs.length) { toast("Please drop JPG, PNG or WebP images."); return; }
    const loaded: ImgFile[] = [];
    for (const f of imgs.slice(0, 40)) {
      const im = await loadImageFile(f);
      if (im) loaded.push(im);
    }
    if (!loaded.length) { toast("None of those files could be decoded."); return; }
    setFiles((old) => [...old, ...loaded].slice(0, 40));
    setResult(null);
  };

  const removeAt = (i: number) => {
    setFiles((old) => {
      const next = [...old];
      URL.revokeObjectURL(next[i].url);
      next.splice(i, 1);
      return next;
    });
  };

  const process = () =>
    run(async (setP) => {
      if (!files.length) return;
      const els: SheetImg[] = [];
      try {
        for (let i = 0; i < files.length; i++) {
          setP(5 + (i / files.length) * 60, `Loading ${files[i].name}…`);
          els.push({ img: files[i], el: await loadSource(files[i].url) });
        }
        setP(70, "Laying out sheet…");
        const labelH = labels ? 34 : 0;
        const cellW = thumb, cellH = thumb + labelH;
        const c = Math.min(cols, files.length);
        const r = Math.ceil(files.length / c);
        const W = c * cellW + (c + 1) * gap;
        const H = r * cellH + (r + 1) * gap;
        const canvas = makeCanvas(W, H);
        const ctx = canvas.getContext("2d")!;
        ctx.fillStyle = bg;
        ctx.fillRect(0, 0, W, H);
        files.forEach((f, i) => {
          const col = i % c, row = Math.floor(i / c);
          const x = gap + col * (cellW + gap);
          const y = gap + row * (cellH + gap);
          const { el } = els[i];
          const scale = Math.min((cellW - 16) / el.naturalWidth, (thumb - 16) / el.naturalHeight);
          const dw = el.naturalWidth * scale, dh = el.naturalHeight * scale;
          ctx.drawImage(el, x + (cellW - dw) / 2, y + (thumb - dh) / 2, dw, dh);
          if (labels) {
            ctx.fillStyle = "#3a3630";
            ctx.font = "12px sans-serif";
            ctx.textAlign = "center";
            const name = f.name.length > 28 ? f.name.slice(0, 25) + "…" : f.name;
            ctx.fillText(name, x + cellW / 2, y + thumb + 16, cellW - 8);
            ctx.fillStyle = "#8a7f70";
            ctx.font = "10px monospace";
            ctx.fillText(`${el.naturalWidth}×${el.naturalHeight}`, x + cellW / 2, y + thumb + 28, cellW - 8);
          }
        });
        setP(88, "Encoding…");
        const blob = await new Promise<Blob>((res, rej) => canvas.toBlob((b) => (b ? res(b) : rej(new Error("encode failed"))), "image/png"));
        setResult({ blob, name: "contact-sheet.png", meta: `${files.length} photos · ${W} × ${H} px` });
        setP(100);
      } finally {
        // note: els share object URLs with `files` state — do NOT revoke here
      }
    });

  if (!files.length) {
    return (
      <UploadZone accept={IMG_ALL_ACCEPT} multiple onFiles={(fs) => void addFiles(fs)} title="Drop photos here" subtitle="Up to 40 images — arranged into a labeled contact sheet" />
    );
  }
  return (
    <Shell
      upload={<UploadZone accept={IMG_ALL_ACCEPT} multiple onFiles={(fs) => void addFiles(fs)} title="Add more images" subtitle="Dropped files are appended to the sheet" compact />}
      preview={
        <div className="card p-4">
          <div className="mb-2 flex items-center justify-between">
            <SectionLabel>{files.length} images</SectionLabel>
            <button className="btn btn-ghost px-3 py-1 text-xs" onClick={() => { files.forEach((f) => URL.revokeObjectURL(f.url)); setFiles([]); setResult(null); }}>Clear all</button>
          </div>
          <div className="grid grid-cols-4 gap-2 sm:grid-cols-6 md:grid-cols-8">
            {files.map((f, i) => (
              <div key={f.url + i} className="group relative">
                <img src={f.url} alt={f.name} className="h-16 w-full rounded-lg border border-[var(--line)] object-cover" />
                <button onClick={() => removeAt(i)} className="absolute -right-1.5 -top-1.5 hidden h-5 w-5 place-items-center rounded-full bg-[var(--primary)] text-[10px] text-white group-hover:grid" aria-label={`Remove ${f.name}`}>×</button>
              </div>
            ))}
          </div>
        </div>
      }
      options={
        <div className="card space-y-4 p-4">
          <SectionLabel>Sheet layout</SectionLabel>
          <InputGuidance>Images fill the sheet in the order shown. New uploads go at the end.</InputGuidance>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <SliderField label="Thumbnail size" value={thumb} min={80} max={400} onChange={setThumb} display={`${thumb}px`} />
            <SliderField label="Spacing" value={gap} min={0} max={60} onChange={setGap} display={`${gap}px`} />
            <label className="space-y-1.5 text-sm">
              <span className="text-[var(--muted)]">Columns</span>
              <input type="number" min={1} max={8} className="input w-full" value={cols} onChange={(e) => setCols(Math.max(1, Math.min(8, +e.target.value || 4)))} aria-label="Columns" />
            </label>
            <label className="flex items-end gap-2 pb-1 text-sm">
              <input type="checkbox" checked={labels} onChange={(e) => setLabels(e.target.checked)} className="h-4 w-4 accent-[var(--primary)]" />
              Filename labels
            </label>
          </div>
          <ColorField label="Background" value={bg} onChange={setBg} />
        </div>
      }
      action={{ label: "Build contact sheet", disabled: !files.length, busy, onClick: process }}
      progress={progress} result={result} onReset={reset}
    />
  );
}

/* ============================================================
   IMAGE TO ICO
   ============================================================ */
export function ImageIcoTool() {
  const { img, pick } = useSingleImage();
  const [sizes, setSizes] = useState<number[]>([16, 32, 48]);
  const { progress, result, setResult, busy, run, reset } = useImageProcessor(img);
  const allSizes = [16, 24, 32, 48, 64, 128, 256];

  const toggle = (s: number) =>
    setSizes((old) => (old.includes(s) ? (old.length > 1 ? old.filter((x) => x !== s) : old) : [...old, s].sort((a, b) => a - b)));

  const process = () =>
    run(async (setP) => {
      if (!img) return;
      const src = await loadSource(img.url);
      const sorted = [...sizes].sort((a, b) => a - b);
      const pngs: { size: number; buf: Uint8Array }[] = [];
      for (let i = 0; i < sorted.length; i++) {
        const s = sorted[i];
        setP(10 + (i / sorted.length) * 70, `Rendering ${s}×${s}…`);
        const canvas = makeCanvas(s, s);
        const ctx = canvas.getContext("2d")!;
        const scale = Math.min(s / src.naturalWidth, s / src.naturalHeight);
        const dw = src.naturalWidth * scale, dh = src.naturalHeight * scale;
        ctx.drawImage(src, (s - dw) / 2, (s - dh) / 2, dw, dh);
        const blob = await new Promise<Blob>((res, rej) => canvas.toBlob((b) => (b ? res(b) : rej(new Error("encode failed"))), "image/png"));
        pngs.push({ size: s, buf: new Uint8Array(await blob.arrayBuffer()) });
      }
      setP(88, "Building ICO container…");
      // ICONDIR(6) + ICONDIRENTRY(16 each) + PNG payloads
      const headerSize = 6 + pngs.length * 16;
      const total = headerSize + pngs.reduce((a, p) => a + p.buf.length, 0);
      const out = new Uint8Array(total);
      const dv = new DataView(out.buffer);
      dv.setUint16(0, 0, true); // reserved
      dv.setUint16(2, 1, true); // type = icon
      dv.setUint16(4, pngs.length, true);
      let off = headerSize;
      pngs.forEach((p, i) => {
        const e = 6 + i * 16;
        out[e] = p.size >= 256 ? 0 : p.size;
        out[e + 1] = p.size >= 256 ? 0 : p.size;
        out[e + 2] = 0; // palette
        out[e + 3] = 0;
        dv.setUint16(e + 4, 1, true); // planes
        dv.setUint16(e + 6, 32, true); // bpp
        dv.setUint32(e + 8, p.buf.length, true);
        dv.setUint32(e + 12, off, true);
        out.set(p.buf, off);
        off += p.buf.length;
      });
      setResult({
        blob: new Blob([out], { type: "image/x-icon" }),
        name: `${baseName(img.name)}.ico`,
        meta: `ICO with ${pngs.length} PNG frame${pngs.length > 1 ? "s" : ""}: ${sorted.join(", ")} px`,
      });
      setP(100);
    });

  if (!img) return <UploadZone accept={IMG_ALL_ACCEPT} multiple={false} onFiles={pick} {...ACCEPT} subtitle="Produces a real .ico container with PNG-compressed frames" />;
  return (
    <Shell
      upload={<UploadZone accept={IMG_ALL_ACCEPT} multiple={false} onFiles={pick} title="Drop a new image" subtitle="Replaces the current image" compact />}
      preview={<><p className="break-all text-sm">{img.name}</p><ImageFacts img={img} /></>}
      options={
        <div className="card space-y-4 p-4">
          <SectionLabel>Frame sizes inside the .ico</SectionLabel>
          <div className="flex flex-wrap gap-2">
            {allSizes.map((s) => (
              <button key={s} onClick={() => toggle(s)} className={`btn px-3 py-1.5 text-sm ${sizes.includes(s) ? "btn-primary" : "btn-soft"}`}>
                {s}px
              </button>
            ))}
          </div>
        </div>
      }
      action={{ label: "Create .ico", disabled: !img, busy, onClick: process }}
      progress={progress} result={result} onReset={reset}
    />
  );
}

/* ============================================================
   CHANNEL SPLITTER
   ============================================================ */
export function ImageChannelSplitTool() {
  const { img, pick } = useSingleImage();
  const [includeAlpha, setIncludeAlpha] = useState(true);
  const { progress, result, setResult, busy, run, reset } = useImageProcessor(img);

  const process = () =>
    run(async (setP) => {
      if (!img) return;
      const src = await loadSource(img.url);
      const canvas = makeCanvas(src.naturalWidth, src.naturalHeight);
      const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
      ctx.drawImage(src, 0, 0, canvas.width, canvas.height);
      const d = pixels(canvas);
      setP(30, "Splitting channels…");
      // detect meaningful alpha
      let hasAlpha = false;
      for (let i = 3; i < d.data.length; i += 16) {
        if (d.data[i] < 250) { hasAlpha = true; break; }
      }
      const channels: { name: string; idx: number; color: [number, number, number] }[] = [
        { name: "red", idx: 0, color: [255, 0, 0] },
        { name: "green", idx: 1, color: [0, 200, 0] },
        { name: "blue", idx: 2, color: [0, 80, 255] },
      ];
      if (includeAlpha && hasAlpha) channels.push({ name: "alpha", idx: 3, color: [160, 160, 160] });
      const { default: JSZip } = await loadJSZip();
      const zip = new JSZip();
      const base = baseName(img.name);
      for (let ci = 0; ci < channels.length; ci++) {
        const ch = channels[ci];
        setP(30 + (ci / channels.length) * 55, `Extracting ${ch.name}…`);
        const out = makeCanvas(canvas.width, canvas.height);
        const octx = out.getContext("2d")!;
        const od = octx.createImageData(canvas.width, canvas.height);
        for (let i = 0, p = 0; i < d.data.length; i += 4, p += 4) {
          const v = ch.idx === 3 ? d.data[i + 3] : d.data[i + ch.idx];
          od.data[p] = v; od.data[p + 1] = v; od.data[p + 2] = v; od.data[p + 3] = 255;
        }
        octx.putImageData(od, 0, 0);
        const blob = await new Promise<Blob>((res, rej) => out.toBlob((b) => (b ? res(b) : rej(new Error("encode failed"))), "image/png"));
        zip.file(`${base}_${ch.name}.png`, blob);
      }
      setP(92, "Packaging ZIP…");
      const blob = await zip.generateAsync({ type: "blob" });
      setResult({
        blob,
        name: `${base}_channels.zip`,
        meta: `${channels.length} grayscale channel${channels.length > 1 ? "s" : ""}: ${channels.map((c) => c.name).join(", ")}${includeAlpha && !hasAlpha ? " (no alpha found)" : ""}`,
      });
      setP(100);
    });

  if (!img) return <UploadZone accept={IMG_ALL_ACCEPT} multiple={false} onFiles={pick} {...ACCEPT} />;
  return (
    <Shell
      upload={<UploadZone accept={IMG_ALL_ACCEPT} multiple={false} onFiles={pick} title="Drop a new image" subtitle="Replaces the current image" compact />}
      preview={<><p className="break-all text-sm">{img.name}</p><ImageFacts img={img} /></>}
      options={
        <div className="card space-y-3 p-4">
          <SectionLabel>Channels</SectionLabel>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={includeAlpha} onChange={(e) => setIncludeAlpha(e.target.checked)} className="h-4 w-4 accent-[var(--primary)]" />
            Include alpha channel when present
          </label>
        </div>
      }
      action={{ label: "Split channels", disabled: !img, busy, onClick: process }}
      progress={progress} result={result} onReset={reset}
    />
  );
}

/* ============================================================
   CHANNEL MIXER
   ============================================================ */
const CM_CHANNELS = ["Red", "Green", "Blue"] as const;

export function ImageChannelMixerTool() {
  const { img, pick, format, setFormat } = useImgState();
  // out channel rows × input channel cols, percent; identity default
  const [m, setM] = useState<number[][]>([
    [100, 0, 0],
    [0, 100, 0],
    [0, 0, 100],
  ]);

  const set = (r: number, c: number, v: number) =>
    setM((old) => old.map((row, ri) => (ri === r ? row.map((x, ci) => (ci === c ? v : x)) : row)));

  const render = (src: HTMLImageElement, canvas: HTMLCanvasElement) => {
    const ctx = canvas.getContext("2d")!;
    ctx.drawImage(src, 0, 0, canvas.width, canvas.height);
    const d = pixels(canvas);
    for (let i = 0; i < d.data.length; i += 4) {
      const s = [d.data[i], d.data[i + 1], d.data[i + 2]];
      for (let r = 0; r < 3; r++) {
        let v = 0;
        for (let c = 0; c < 3; c++) v += s[c] * (m[r][c] / 100);
        d.data[i + r] = clamp255(v);
      }
    }
    putPixels(canvas, d);
  };
  const preview = previewNode(img, render, [JSON.stringify(m)]);
  const { progress, result, busy, process, reset } = useCanvasTool(img, format, "mixed", render, "channel mixer");

  if (!img) return <UploadZone accept={IMG_ALL_ACCEPT} multiple={false} onFiles={pick} {...ACCEPT} />;
  return (
    <Shell
      upload={<UploadZone accept={IMG_ALL_ACCEPT} multiple={false} onFiles={pick} title="Drop a new image" subtitle="Replaces the current image" compact />}
      preview={preview}
      options={
        <div className="card space-y-4 p-4">
          <SectionLabel>Channel mixer · output ← input %</SectionLabel>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr>
                  <th className="label-mono pb-2 text-left">Out \ In</th>
                  {CM_CHANNELS.map((c) => <th key={c} className="label-mono pb-2 text-center">{c}</th>)}
                </tr>
              </thead>
              <tbody>
                {CM_CHANNELS.map((row, r) => (
                  <tr key={row}>
                    <td className="label-mono py-1 pr-2">{row}</td>
                    {CM_CHANNELS.map((col, c) => (
                      <td key={col} className="py-1 pl-2">
                        <input
                          type="number"
                          min={-200}
                          max={200}
                          step={5}
                          className="input w-20 text-center"
                          value={m[r][c]}
                          onChange={(e) => set(r, c, Math.max(-200, Math.min(200, +e.target.value || 0)))}
                          aria-label={`${row} from ${col}`}
                        />
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="flex flex-wrap gap-2">
            <button className="btn btn-soft px-3 py-1.5 text-xs" onClick={() => setM([[100, 0, 0], [0, 100, 0], [0, 0, 100]])}>Reset</button>
            <button className="btn btn-soft px-3 py-1.5 text-xs" onClick={() => setM([[0, 100, 0], [0, 0, 100], [100, 0, 0]])}>Swap R↔B</button>
            <button className="btn btn-soft px-3 py-1.5 text-xs" onClick={() => setM([[33, 33, 33], [33, 33, 33], [33, 33, 33]])}>Grayscale</button>
          </div>
          <FormatSelect value={format} onChange={(v) => setFormat(v as OutFormat)} />
        </div>
      }
      action={{ label: "Mix channels", disabled: !img, busy, onClick: process }}
      progress={progress} result={result} onReset={reset}
    />
  );
}

/* ============================================================
   PALETTE RECOLORER
   ============================================================ */
export function ImagePaletteRecolorTool() {
  const { img, pick, format, setFormat } = useImgState();
  const [colors, setColors] = useState(6);
  const [target, setTarget] = useState("#b85432");
  const [mode, setMode] = useState<"hue" | "analogous">("hue");
  const [palette, setPalette] = useState<string[] | null>(null);

  const analyze = async () => {
    if (!img) return;
    const src = await loadSource(img.url);
    const scale = Math.min(1, 400 / Math.max(src.naturalWidth, src.naturalHeight));
    const c = makeCanvas(Math.round(src.naturalWidth * scale), Math.round(src.naturalHeight * scale));
    const ctx = c.getContext("2d", { willReadFrequently: true })!;
    ctx.drawImage(src, 0, 0, c.width, c.height);
    const d = pixels(c);
    // uniform quantization buckets
    const buckets = new Map<string, { n: number; r: number; g: number; b: number }>();
    for (let i = 0; i < d.data.length; i += 4) {
      if (d.data[i + 3] < 16) continue;
      const key = `${d.data[i] >> 5},${d.data[i + 1] >> 5},${d.data[i + 2] >> 5}`;
      const b = buckets.get(key) ?? { n: 0, r: 0, g: 0, b: 0 };
      b.n++; b.r += d.data[i]; b.g += d.data[i + 1]; b.b += d.data[i + 2];
      buckets.set(key, b);
    }
    const top = [...buckets.values()].sort((a, b) => b.n - a.n).slice(0, 24);
    const pal = top.map((b) => {
      const r = Math.round(b.r / b.n), g = Math.round(b.g / b.n), bl = Math.round(b.b / b.n);
      return `#${((1 << 24) + (r << 16) + (g << 8) + bl).toString(16).slice(1)}`;
    });
    setPalette(pal);
  };

  const render = (src: HTMLImageElement, canvas: HTMLCanvasElement) => {
    const ctx = canvas.getContext("2d")!;
    ctx.drawImage(src, 0, 0, canvas.width, canvas.height);
    const d = pixels(canvas);
    const [tr, tg, tb] = hexToRgb(target);
    const [th, , tl] = rgbToHsl(tr, tg, tb);
    for (let i = 0; i < d.data.length; i += 4) {
      if (d.data[i + 3] < 16) continue;
      const [h, s, l] = rgbToHsl(d.data[i], d.data[i + 1], d.data[i + 2]);
      let nh: number;
      if (mode === "hue") nh = th;
      else nh = (th + (h - 0.5) * 0.6 + 1) % 1; // analogous spread around target
      const [r, g, b] = hslToRgb(nh, Math.min(1, s * 1.05), Math.min(1, Math.max(0.05, l)));
      d.data[i] = r; d.data[i + 1] = g; d.data[i + 2] = b;
    }
    putPixels(canvas, d);
  };
  const preview = previewNode(img, render, [target, mode]);
  const { progress, result, busy, process, reset } = useCanvasTool(img, format, "recolored", render, `${mode} → ${target}`);

  if (!img) return <UploadZone accept={IMG_ALL_ACCEPT} multiple={false} onFiles={pick} {...ACCEPT} />;
  return (
    <Shell
      upload={<UploadZone accept={IMG_ALL_ACCEPT} multiple={false} onFiles={pick} title="Drop a new image" subtitle="Replaces the current image" compact />}
      preview={
        <div className="space-y-3">
          {preview}
          <div className="card p-4">
            <div className="mb-2 flex items-center justify-between">
              <SectionLabel>Detected palette</SectionLabel>
              <button className="btn btn-soft px-3 py-1 text-xs" onClick={() => void analyze()}>Analyze colors</button>
            </div>
            {palette ? (
              <div className="flex flex-wrap gap-1.5">
                {palette.slice(0, colors).map((c) => (
                  <span key={c} className="inline-flex items-center gap-1 rounded-md border border-[var(--line)] px-1.5 py-0.5 font-mono text-[10px]">
                    <i className="inline-block h-3 w-3 rounded" style={{ background: c }} />{c}
                  </span>
                ))}
              </div>
            ) : <p className="text-xs text-[var(--muted)]">Run “Analyze colors” to extract the dominant palette.</p>}
          </div>
        </div>
      }
      options={
        <div className="card space-y-4 p-4">
          <SectionLabel>Recolor</SectionLabel>
          <div className="flex flex-wrap items-center gap-4">
            <ColorField label="Target color" value={target} onChange={setTarget} />
            <label className="space-y-1.5 text-sm">
              <span className="text-[var(--muted)]">Palette size hint</span>
              <input type="number" min={2} max={12} className="input w-24" value={colors} onChange={(e) => setColors(Math.max(2, Math.min(12, +e.target.value || 6)))} aria-label="Palette size" />
            </label>
            <label className="space-y-1.5 text-sm">
              <span className="text-[var(--muted)]">Mapping</span>
              <select className="input block" value={mode} onChange={(e) => setMode(e.target.value as typeof mode)} aria-label="Mapping">
                <option value="hue">Single hue</option>
                <option value="analogous">Analogous spread</option>
              </select>
            </label>
          </div>
          <FormatSelect value={format} onChange={(v) => setFormat(v as OutFormat)} />
        </div>
      }
      action={{ label: "Recolor image", disabled: !img, busy, onClick: process }}
      progress={progress} result={result} onReset={reset}
    />
  );
}

/* ============================================================
   PRINT SHEET MAKER
   ============================================================ */
export function ImagePrintSheetTool() {
  const { img, pick } = useSingleImage();
  const [copies, setCopies] = useState(4);
  const [cols, setCols] = useState(2);
  const [gap, setGap] = useState(24);
  const [cutMarks, setCutMarks] = useState(true);
  const [bg, setBg] = useState("#ffffff");
  const [format, setFormat] = useState<OutFormat>("png");
  const { progress, result, setResult, busy, run, reset } = useImageProcessor(img);

  const process = () =>
    run(async (setP) => {
      if (!img) return;
      const src = await loadSource(img.url);
      setP(15, "Laying out print sheet…");
      // simulate a 6×4in sheet at ~200px/in for screen-friendly output
      const sheetW = 1200, sheetH = 800, margin = 40;
      const cellW = (sheetW - margin * 2 - gap * (cols - 1)) / cols;
      const rows = Math.ceil(copies / cols);
      const cellH = (sheetH - margin * 2 - gap * (rows - 1)) / rows;
      const canvas = makeCanvas(sheetW, sheetH);
      const ctx = canvas.getContext("2d")!;
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, sheetW, sheetH);
      const scale = Math.min((cellW - 16) / src.naturalWidth, (cellH - 16) / src.naturalHeight);
      const dw = src.naturalWidth * scale, dh = src.naturalHeight * scale;
      for (let i = 0; i < copies; i++) {
        const col = i % cols, row = Math.floor(i / cols);
        const x = margin + col * (cellW + gap) + (cellW - dw) / 2;
        const y = margin + row * (cellH + gap) + (cellH - dh) / 2;
        ctx.drawImage(src, x, y, dw, dh);
        if (cutMarks) {
          ctx.strokeStyle = "#9a8f80";
          ctx.lineWidth = 1;
          ctx.setLineDash([6, 4]);
          const bx = margin + col * (cellW + gap), by = margin + row * (cellH + gap);
          ctx.strokeRect(bx, by, cellW, cellH);
          ctx.setLineDash([]);
        }
      }
      setP(80, "Encoding…");
      setResult(await encodeImg(canvas, format, img, "print-sheet"));
      setP(100);
    });

  if (!img) return <UploadZone accept={IMG_ALL_ACCEPT} multiple={false} onFiles={pick} {...ACCEPT} subtitle="Repeats the image on a printable sheet with optional cut guides" />;
  return (
    <Shell
      upload={<UploadZone accept={IMG_ALL_ACCEPT} multiple={false} onFiles={pick} title="Drop a new image" subtitle="Replaces the current image" compact />}
      preview={<><p className="break-all text-sm">{img.name}</p><ImageFacts img={img} /></>}
      options={
        <div className="card space-y-4 p-4">
          <SectionLabel>Print sheet</SectionLabel>
          <div className="grid gap-4 sm:grid-cols-3">
            <SliderField label="Copies" value={copies} min={1} max={24} onChange={setCopies} display={String(copies)} />
            <SliderField label="Columns" value={cols} min={1} max={4} onChange={setCols} display={String(cols)} />
            <SliderField label="Gap" value={gap} min={0} max={80} onChange={setGap} display={`${gap}px`} />
          </div>
          <div className="flex flex-wrap items-center gap-4">
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={cutMarks} onChange={(e) => setCutMarks(e.target.checked)} className="h-4 w-4 accent-[var(--primary)]" />
              Cut marks
            </label>
            <ColorField label="Sheet color" value={bg} onChange={setBg} />
            <FormatSelect value={format} onChange={(v) => setFormat(v as OutFormat)} />
          </div>
        </div>
      }
      action={{ label: "Make print sheet", disabled: !img, busy, onClick: process }}
      progress={progress} result={result} onReset={reset}
    />
  );
}

/* ============================================================
   BATCH FORMAT CONVERTER
   ============================================================ */
export function ImageBatchConvertTool() {
  const [files, setFiles] = useState<ImgFile[]>([]);
  const [format, setFormat] = useState<OutFormat>("webp");
  const [quality, setQuality] = useState(85);
  const { progress, result, setResult, busy, run, reset } = useImageProcessor(files);
  useRevokeOnLeave(files);

  const addFiles = async (fs: File[]) => {
    const imgs: ImgFile[] = [];
    for (const f of fs.slice(0, 30)) {
      const im = await loadImageFile(f);
      if (im) imgs.push(im);
    }
    if (!imgs.length) { toast("No readable JPG/PNG/WebP images found."); return; }
    if (imgs.length < fs.length) toast("Skipped unreadable images or files beyond the batch limit.");
    setFiles((old) => [...old, ...imgs].slice(0, 30));
    setResult(null);
  };

  const process = () =>
    run(async (setP) => {
      if (!files.length) return;
      const { default: JSZip } = await loadJSZip();
      const zip = new JSZip();
      let done = 0;
      for (const f of files) {
        setP(5 + (done / files.length) * 85, `Converting ${f.name}…`);
        const src = await loadSource(f.url);
        const canvas = makeCanvas(src.naturalWidth, src.naturalHeight);
        const ctx = canvas.getContext("2d")!;
        if (format === "jpeg") {
          ctx.fillStyle = "#ffffff";
          ctx.fillRect(0, 0, canvas.width, canvas.height);
        }
        ctx.drawImage(src, 0, 0, canvas.width, canvas.height);
        const mime = format === "jpeg" ? "image/jpeg" : `image/${format}`;
        const blob = await canvasToBlob(canvas, mime, format === "jpeg" ? quality / 100 : undefined);
        const stem = baseName(f.name), ext = format === "jpeg" ? "jpg" : format;
        let name = stem + "." + ext;
        for (let index = 2; zip.file(name); index++) name = stem + "-" + index + "." + ext;
        zip.file(name, blob);
        canvas.width = canvas.height = 0;
        done++;
      }
      setP(93, "Packaging ZIP…");
      const blob = await zip.generateAsync({ type: "blob" });
      setResult({
        blob,
        name: `batch-${format}.zip`,
        meta: `${files.length} images → ${format === "jpeg" ? "JPG" : format.toUpperCase()}${format === "jpeg" ? ` @ ${quality}%` : ""}`,
      });
      setP(100);
    });

  if (!files.length) {
    return (
      <UploadZone accept={IMG_ALL_ACCEPT} multiple onFiles={(fs) => void addFiles(fs)} title="Drop images to convert" subtitle="Up to 30 files at once — each is re-encoded locally" />
    );
  }
  return (
    <Shell
      upload={<UploadZone accept={IMG_ALL_ACCEPT} multiple onFiles={(fs) => void addFiles(fs)} title="Add more images" subtitle="Dropped files are appended" compact />}
      preview={
        <div className="card p-4">
          <div className="mb-2 flex items-center justify-between">
            <SectionLabel>{files.length} images queued</SectionLabel>
            <button className="btn btn-ghost px-3 py-1 text-xs" onClick={() => { files.forEach((f) => URL.revokeObjectURL(f.url)); setFiles([]); setResult(null); }}>Clear all</button>
          </div>
          <ul className="grid gap-1.5 sm:grid-cols-2">
            {files.map((f, i) => (
              <li key={f.url + i} className="flex items-center justify-between rounded-lg border border-[var(--line)] px-3 py-1.5 text-xs">
                <span className="truncate">{f.name}</span>
                <span className="ml-2 shrink-0 text-[var(--muted)]">{f.w}×{f.h}</span>
                <button onClick={() => { URL.revokeObjectURL(f.url); setFiles((o) => o.filter((_, j) => j !== i)); }} className="ml-2 text-[var(--muted)] hover:text-[var(--primary)]" aria-label={`Remove ${f.name}`}>×</button>
              </li>
            ))}
          </ul>
        </div>
      }
      options={
        <div className="card space-y-4 p-4">
          <SectionLabel>Output</SectionLabel>
          <div className="flex flex-wrap gap-4">
            <FormatSelect value={format} onChange={(v) => setFormat(v as OutFormat)} />
            {format === "jpeg" && (
              <div className="min-w-48 flex-1">
                <SliderField label="JPEG quality" value={quality} min={10} max={100} onChange={setQuality} display={`${quality}%`} />
              </div>
            )}
          </div>
        </div>
      }
      action={{ label: "Convert all", disabled: !files.length, busy, onClick: process }}
      progress={progress} result={result} onReset={reset}
    />
  );
}
