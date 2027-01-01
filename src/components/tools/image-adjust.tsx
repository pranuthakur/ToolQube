"use client";

import { ImageFacts } from "./image-guidance";

import { useImageProcessor, useImageResult } from "./use-image-processor";

import { useState, useMemo } from "react";
import { loadJSZip } from "@/lib/lazy-deps";
import { UploadZone } from "@/components/upload-zone";
import { ResultPreviewAction } from "@/components/result-preview";
import { Shell } from "./shell";
import { useProcessor, SectionLabel } from "./shared";
import { IMG_ALL_ACCEPT, baseName } from "@/lib/utils";
import { toast } from "@/lib/toast";
import type { OutFormat } from "./image-utils";
import {
  useSingleImage, usePreview, loadSource, makeCanvas, pixels, putPixels,
  encodeImg, SliderField, FormatSelect, ColorField, useBlobUrl,
  rgbToHsl, hslToRgb, clamp255, hexToRgb,
} from "./imgfx";

const ACCEPT = { title: "Drop an image here", subtitle: "JPG, PNG or WebP — processed locally in your browser" };

export function useImgState() {
  const { img, pick } = useSingleImage();
  const [format, setFormat] = useState<OutFormat>("png");
  return { img, pick, format, setFormat };
}

/** Shared shell wiring for a single-image canvas tool. */
export function useCanvasTool(
  img: ReturnType<typeof useSingleImage>["img"],
  format: OutFormat | "original",
  suffix: string,
  render: (src: HTMLImageElement, canvas: HTMLCanvasElement) => void,
  metaExtra?: string
) {
  const { progress, result, setResult, busy, run, reset } = useImageProcessor(img);
  const process = () =>
    run(async (setP) => {
      if (!img) return;
      setP(10, "Rendering…");
      const src = await loadSource(img.url);
      const canvas = makeCanvas(src.naturalWidth, src.naturalHeight);
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("Canvas is not available.");
      const outFmt: OutFormat =
        format === "original"
          ? /jpeg|jpg/i.test(img.type) ? "jpeg" : /webp/i.test(img.type) ? "webp" : "png"
          : format;
      if (outFmt === "jpeg") {
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0, 0, canvas.width, canvas.height);
      }
      render(src, canvas);
      setP(80, "Encoding…");
      const out = await encodeImg(canvas, outFmt, img, suffix);
      setResult({ ...out, meta: `${out.meta}${metaExtra ? " · " + metaExtra : ""}` });
      setP(100);
    });
  return { progress, result, busy, process, reset };
}

export function previewNode(
  img: ReturnType<typeof useSingleImage>["img"],
  render: (src: HTMLImageElement, canvas: HTMLCanvasElement) => void,
  deps: unknown[],
  showFacts = true
) {
  // eslint-disable-next-line react-hooks/rules-of-hooks
  const ref = usePreview(img, render, deps);
  if (!img) return null;
  return (
    <div className="card p-4">
      <SectionLabel>Preview</SectionLabel>
      {showFacts && <ImageFacts img={img} />}
      <canvas ref={ref} className="mx-auto max-h-80 max-w-full rounded-lg border border-[var(--line)] object-contain" />
    </div>
  );
}

/* ============================================================
   1 · BRIGHTNESS & CONTRAST
   ============================================================ */
export function ImageBrightnessTool() {
  const { img, pick, format, setFormat } = useImgState();
  const [brightness, setBrightness] = useState(0);
  const [contrast, setContrast] = useState(0);

  const render = (src: HTMLImageElement, canvas: HTMLCanvasElement) => {
    const ctx = canvas.getContext("2d")!;
    ctx.drawImage(src, 0, 0, canvas.width, canvas.height);
    const d = pixels(canvas);
    const b = brightness * 2.55;
    const cf = (259 * (contrast * 2.55 + 255)) / (255 * (259 - contrast * 2.55));
    for (let i = 0; i < d.data.length; i += 4) {
      for (let c = 0; c < 3; c++) {
        const v = d.data[i + c];
        d.data[i + c] = clamp255((v - 128) * cf + 128 + b);
      }
    }
    putPixels(canvas, d);
  };
  const preview = previewNode(img, render, [brightness, contrast]);
  const { progress, result, busy, process, reset } = useCanvasTool(img, format, "adjusted", render, `brightness ${brightness} · contrast ${contrast}`);

  if (!img) return <UploadZone accept={IMG_ALL_ACCEPT} multiple={false} onFiles={pick} {...ACCEPT} />;
  return (
    <Shell
      upload={<UploadZone accept={IMG_ALL_ACCEPT} multiple={false} onFiles={pick} title="Drop a new image" subtitle="Replaces the current image" compact />}
      preview={preview}
      options={
        <div className="card space-y-4 p-4">
          <SectionLabel>Adjustments</SectionLabel>
          <div className="grid gap-4 sm:grid-cols-2">
            <SliderField label="Brightness" value={brightness} min={-100} max={100} onChange={setBrightness} display={`${brightness > 0 ? "+" : ""}${brightness}`} />
            <SliderField label="Contrast" value={contrast} min={-100} max={100} onChange={setContrast} display={`${contrast > 0 ? "+" : ""}${contrast}`} />
          </div>
          <FormatSelect value={format} onChange={(v) => setFormat(v as OutFormat)} />
        </div>
      }
      action={{ label: "Apply adjustments", disabled: !img, busy, onClick: process }}
      progress={progress} result={result} onReset={reset}
    />
  );
}

/* ============================================================
   2 · HUE & SATURATION
   ============================================================ */
export function ImageHueSatTool() {
  const { img, pick, format, setFormat } = useImgState();
  const [hue, setHue] = useState(0);
  const [sat, setSat] = useState(0);

  const render = (src: HTMLImageElement, canvas: HTMLCanvasElement) => {
    const ctx = canvas.getContext("2d")!;
    ctx.drawImage(src, 0, 0, canvas.width, canvas.height);
    const d = pixels(canvas);
    const dh = hue / 360;
    const sm = sat / 100;
    for (let i = 0; i < d.data.length; i += 4) {
      if (d.data[i + 3] === 0) continue;
      let [h, s, l] = rgbToHsl(d.data[i], d.data[i + 1], d.data[i + 2]);
      h = (h + dh + 1) % 1;
      s = Math.min(1, Math.max(0, s * (1 + sm)));
      const [r, g, b] = hslToRgb(h, s, l);
      d.data[i] = r; d.data[i + 1] = g; d.data[i + 2] = b;
    }
    putPixels(canvas, d);
  };
  const preview = previewNode(img, render, [hue, sat]);
  const { progress, result, busy, process, reset } = useCanvasTool(img, format, "hue-sat", render, `hue ${hue}° · sat ${sat > 0 ? "+" : ""}${sat}%`);

  if (!img) return <UploadZone accept={IMG_ALL_ACCEPT} multiple={false} onFiles={pick} {...ACCEPT} />;
  return (
    <Shell
      upload={<UploadZone accept={IMG_ALL_ACCEPT} multiple={false} onFiles={pick} title="Drop a new image" subtitle="Replaces the current image" compact />}
      preview={preview}
      options={
        <div className="card space-y-4 p-4">
          <SectionLabel>Color adjustments</SectionLabel>
          <div className="grid gap-4 sm:grid-cols-2">
            <SliderField label="Hue shift" value={hue} min={-180} max={180} onChange={setHue} display={`${hue > 0 ? "+" : ""}${hue}°`} />
            <SliderField label="Saturation" value={sat} min={-100} max={100} onChange={setSat} display={`${sat > 0 ? "+" : ""}${sat}%`} />
          </div>
          <FormatSelect value={format} onChange={(v) => setFormat(v as OutFormat)} />
        </div>
      }
      action={{ label: "Apply colors", disabled: !img, busy, onClick: process }}
      progress={progress} result={result} onReset={reset}
    />
  );
}

/* ============================================================
   3 · GRADIENT OVERLAY
   ============================================================ */
export function ImageGradientOverlayTool() {
  const { img, pick, format, setFormat } = useImgState();
  const [c1, setC1] = useState("#b85432");
  const [c2, setC2] = useState("#2e5e4e");
  const [angle, setAngle] = useState(90);
  const [opacity, setOpacity] = useState(40);
  const [blend, setBlend] = useState<GlobalCompositeOperation>("overlay");

  const render = (src: HTMLImageElement, canvas: HTMLCanvasElement) => {
    const ctx = canvas.getContext("2d")!;
    ctx.drawImage(src, 0, 0, canvas.width, canvas.height);
    const rad = (angle * Math.PI) / 180;
    const cx = canvas.width / 2, cy = canvas.height / 2;
    const r = Math.hypot(canvas.width, canvas.height) / 2;
    const x1 = cx - Math.cos(rad) * r, y1 = cy - Math.sin(rad) * r;
    const x2 = cx + Math.cos(rad) * r, y2 = cy + Math.sin(rad) * r;
    const g = ctx.createLinearGradient(x1, y1, x2, y2);
    g.addColorStop(0, c1);
    g.addColorStop(1, c2);
    ctx.save();
    ctx.globalAlpha = opacity / 100;
    ctx.globalCompositeOperation = blend;
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.restore();
  };
  const preview = previewNode(img, render, [c1, c2, angle, opacity, blend]);
  const { progress, result, busy, process, reset } = useCanvasTool(img, format, "gradient", render, `${blend} · ${opacity}%`);

  if (!img) return <UploadZone accept={IMG_ALL_ACCEPT} multiple={false} onFiles={pick} {...ACCEPT} />;
  return (
    <Shell
      upload={<UploadZone accept={IMG_ALL_ACCEPT} multiple={false} onFiles={pick} title="Drop a new image" subtitle="Replaces the current image" compact />}
      preview={preview}
      options={
        <div className="card space-y-4 p-4">
          <SectionLabel>Gradient overlay</SectionLabel>
          <div className="flex flex-wrap gap-4">
            <ColorField label="Color 1" value={c1} onChange={setC1} />
            <ColorField label="Color 2" value={c2} onChange={setC2} />
          </div>
          <div className="grid gap-4 sm:grid-cols-3">
            <SliderField label="Angle" value={angle} min={0} max={360} onChange={setAngle} display={`${angle}°`} />
            <SliderField label="Opacity" value={opacity} min={5} max={100} onChange={setOpacity} display={`${opacity}%`} />
            <label className="space-y-1.5 text-sm">
              <span className="text-[var(--muted)]">Blend mode</span>
              <select className="input block w-full" value={blend} onChange={(e) => setBlend(e.target.value as GlobalCompositeOperation)} aria-label="Blend mode">
                {["overlay", "soft-light", "multiply", "screen", "color", "hue", "normal"].map((b) => <option key={b} value={b}>{b}</option>)}
              </select>
            </label>
          </div>
          <FormatSelect value={format} onChange={(v) => setFormat(v as OutFormat)} />
        </div>
      }
      action={{ label: "Apply overlay", disabled: !img, busy, onClick: process }}
      progress={progress} result={result} onReset={reset}
    />
  );
}

/* ============================================================
   4 · ROUNDED CORNERS
   ============================================================ */
export function ImageRoundedCornersTool() {
  const { img, pick, format, setFormat } = useImgState();
  const [radius, setRadius] = useState(24);
  const [fill, setFill] = useState("#ffffff");
  const [keepFill, setKeepFill] = useState(false);

  const render = (src: HTMLImageElement, canvas: HTMLCanvasElement) => {
    const ctx = canvas.getContext("2d")!;
    const r = Math.min(radius, canvas.width / 2, canvas.height / 2);
    if (keepFill) {
      ctx.fillStyle = fill;
      ctx.fillRect(0, 0, canvas.width, canvas.height);
    }
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(0, 0, canvas.width, canvas.height, r);
    ctx.clip();
    ctx.drawImage(src, 0, 0, canvas.width, canvas.height);
    ctx.restore();
  };
  const preview = previewNode(img, render, [radius, fill, keepFill]);
  const { progress, result, busy, process, reset } = useCanvasTool(img, format, "rounded", render, `radius ${radius}px`);

  if (!img) return <UploadZone accept={IMG_ALL_ACCEPT} multiple={false} onFiles={pick} {...ACCEPT} />;
  return (
    <Shell
      upload={<UploadZone accept={IMG_ALL_ACCEPT} multiple={false} onFiles={pick} title="Drop a new image" subtitle="Replaces the current image" compact />}
      preview={preview}
      options={
        <div className="card space-y-4 p-4">
          <SectionLabel>Corner radius</SectionLabel>
          <SliderField label="Radius" value={radius} min={0} max={200} onChange={setRadius} display={`${radius}px`} />
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={keepFill} onChange={(e) => setKeepFill(e.target.checked)} className="h-4 w-4 accent-[var(--primary)]" />
            Fill corners with a color
          </label>
          {keepFill && <ColorField label="Corner fill" value={fill} onChange={setFill} />}
          <FormatSelect value={format} onChange={(v) => setFormat(v as OutFormat)} />
        </div>
      }
      action={{ label: "Round corners", disabled: !img, busy, onClick: process }}
      progress={progress} result={result} onReset={reset}
    />
  );
}

/* ============================================================
   5 · FAVICON GENERATOR
   ============================================================ */
const FAV_SIZES = [16, 32, 48, 180, 192, 512];

export function FaviconGeneratorTool() {
  const { img, pick } = useSingleImage();
  const [bg, setBg] = useState("#ffffff");
  const [padding, setPadding] = useState(10);
  const [shape, setShape] = useState<"square" | "circle" | "rounded">("square");
  const { progress, result, setResult, busy, run, reset } = useImageProcessor(img);

  const process = () =>
    run(async (setP) => {
      if (!img) return;
      const src = await loadSource(img.url);
      setP(10, "Rendering sizes…");
      const { default: JSZip } = await loadJSZip();
      const zip = new JSZip();
      const files: { name: string; size: number }[] = [];
      for (let i = 0; i < FAV_SIZES.length; i++) {
        const s = FAV_SIZES[i];
        setP(10 + (i / FAV_SIZES.length) * 70, `Rendering ${s}×${s}…`);
        const canvas = makeCanvas(s, s);
        const ctx = canvas.getContext("2d")!;
        ctx.fillStyle = bg;
        ctx.fillRect(0, 0, s, s);
        const pad = (s * padding) / 100;
        const iw = s - pad * 2, ih = s - pad * 2;
        const scale = Math.min(iw / src.naturalWidth, ih / src.naturalHeight);
        const dw = src.naturalWidth * scale, dh = src.naturalHeight * scale;
        const dx = (s - dw) / 2, dy = (s - dh) / 2;
        if (shape !== "square") {
          ctx.save();
          ctx.beginPath();
          if (shape === "circle") ctx.arc(s / 2, s / 2, s / 2, 0, Math.PI * 2);
          else ctx.roundRect(0, 0, s, s, s * 0.18);
          ctx.clip();
        }
        ctx.drawImage(src, dx, dy, dw, dh);
        if (shape !== "square") ctx.restore();
        const blob = await new Promise<Blob>((res, rej) => canvas.toBlob((b) => (b ? res(b) : rej(new Error("encode failed"))), "image/png"));
        const name = s === 180 ? "apple-touch-icon.png" : s === 512 ? "icon-512.png" : `favicon-${s}.png`;
        zip.file(name, blob);
        files.push({ name, size: s });
      }
      setP(90, "Packaging ZIP…");
      const blob = await zip.generateAsync({ type: "blob" });
      setResult({
        blob,
        name: `${baseName(img.name)}_favicons.zip`,
        meta: `${files.length} PNG sizes: ${files.map((f) => f.size).join(", ")} px — use favicon-16/32.png for the browser tab`,
      });
      setP(100);
    });

  if (!img) return <UploadZone accept={IMG_ALL_ACCEPT} multiple={false} onFiles={pick} {...ACCEPT} subtitle="Square images work best — PNG with transparency supported" />;
  return (
    <Shell
      upload={<UploadZone accept={IMG_ALL_ACCEPT} multiple={false} onFiles={pick} title="Drop a new image" subtitle="Replaces the current image" compact />}
      preview={<p className="text-sm">Source: <span className="font-semibold">{img.name}</span> · {img.w} × {img.h}</p>}
      options={
        <div className="card space-y-4 p-4">
          <SectionLabel>Favicon style</SectionLabel>
          <div className="flex flex-wrap gap-4">
            <ColorField label="Background" value={bg} onChange={setBg} />
            <label className="space-y-1.5 text-sm">
              <span className="text-[var(--muted)]">Shape</span>
              <select className="input block" value={shape} onChange={(e) => setShape(e.target.value as typeof shape)} aria-label="Shape">
                <option value="square">Square</option>
                <option value="rounded">Rounded</option>
                <option value="circle">Circle</option>
              </select>
            </label>
          </div>
          <SliderField label="Padding" value={padding} min={0} max={40} onChange={setPadding} display={`${padding}%`} />
        </div>
      }
      action={{ label: "Generate favicons", disabled: !img, busy, onClick: process }}
      progress={progress} result={result} onReset={reset}
    />
  );
}

/* ============================================================
   6 · SVG OPTIMIZER
   ============================================================ */
export function SvgOptimizerTool() {
  const [file, setFile] = useState<{ name: string; text: string } | null>(null);
  const [removeComments, setRemoveComments] = useState(true);
  const [collapseWs, setCollapseWs] = useState(true);
  const [removeMetadata, setRemoveMetadata] = useState(true);
  const [pretty, setPretty] = useState(false);
  const [out, setOut] = useState<{ text: string; meta: string } | null>(null);
  const { busy, run } = useProcessor();

  const addFiles = async (files: File[]) => {
    const f = files[0];
    if (!f || (!/\.svg$/i.test(f.name) && f.type !== "image/svg+xml")) {
      toast("Please drop an .svg file.");
      return;
    }
    if (f.size > 5 * 1024 * 1024) { toast("SVG is larger than 5 MB."); return; }
    setFile({ name: f.name, text: await f.text() });
    setOut(null);
  };

  const optimize = () =>
    run(async (setP) => {
      if (!file) return;
      setP(20, "Parsing SVG…");
      let s = file.text;
      const before = s.length;
      if (removeComments) s = s.replace(/<!--[\s\S]*?-->/g, "");
      if (removeMetadata) {
        // strip editor/metadata attributes and elements
        s = s.replace(/\s+(?:sodipodi|inkscape|adobe|serif|sketch|figma|data-name|data-id|data-figma-[\w-]+):[^=\s>]+="[^"]*"/g, "");
        s = s.replace(/<(metadata|sodipodi:namedview|inkscape:perspective)[\s\S]*?<\/\1>/g, "");
        s = s.replace(/<metadata[\s\S]*?<\/metadata>/g, "");
      }
      // drop empty groups
      let prev = "";
      while (prev !== s) { prev = s; s = s.replace(/<g(\s[^>]*)?>\s*<\/g>/g, ""); }
      if (collapseWs) {
        s = s.replace(/>\s+</g, "><");
        s = s.replace(/\s{2,}/g, " ");
        s = s.replace(/\s+>/g, ">").replace(/=\s+"/g, '="').replace(/\s+\/>/g, "/>");
      }
      if (!pretty) s = s.replace(/>\s+</g, "><");
      setP(70, "Validating…");
      // genuine validation: must still parse as XML and contain an <svg> root
      const doc = new DOMParser().parseFromString(s, "image/svg+xml");
      if (doc.querySelector("parsererror") || doc.documentElement?.localName !== "svg") {
        throw new Error("Optimization produced invalid SVG — the file was left unchanged.");
      }
      const after = s.length;
      setP(95, "Done");
      setOut({
        text: s,
        meta: `${(before / 1024).toFixed(1)} KB → ${(after / 1024).toFixed(1)} KB (${before ? Math.round((1 - after / before) * 100) : 0}% smaller)`,
      });
    });

  const output = useMemo(() => out ? new Blob([out.text], { type: "image/svg+xml" }) : null, [out]);
  const filename = file ? `${baseName(file.name)}_optimized.svg` : "";
  const download = () => {
    if (!output) return;
    const url = URL.createObjectURL(output);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  const previewBlob = useMemo(
    () => (file ? new Blob([file.text], { type: "image/svg+xml" }) : null),
    [file]
  );
  const previewUrl = useBlobUrl(previewBlob);

  return (
    <div className="space-y-6">
      <UploadZone
        accept={{ "image/svg+xml": [".svg"] }}
        multiple={false}
        onFiles={(fs) => void addFiles(fs)}
        title="Drop an SVG file"
        subtitle="Vector graphics are minified locally — nothing uploaded"
      />
      {file && (
        <div className="grid gap-4 lg:grid-cols-2">
          <div className="card space-y-4 p-4">
            <SectionLabel>Options</SectionLabel>
            {[
              ["Remove comments", removeComments, setRemoveComments],
              ["Collapse whitespace", collapseWs, setCollapseWs],
              ["Remove editor metadata", removeMetadata, setRemoveMetadata],
            ].map(([label, val, set]) => (
              <label key={label as string} className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={val as boolean} onChange={(e) => (set as (v: boolean) => void)(e.target.checked)} className="h-4 w-4 accent-[var(--primary)]" />
                {label as string}
              </label>
            ))}
            <button className="btn btn-primary w-full px-4 py-2.5 text-sm" disabled={busy} onClick={optimize}>
              {busy ? "Optimizing…" : "Optimize SVG"}
            </button>
            {out && (
              <div className="space-y-2">
                <p className="text-xs text-[var(--muted)]">{out.meta}</p>
                <button className="btn btn-soft w-full px-4 py-2.5 text-sm" onClick={download}>Download optimized SVG</button>
                {output && out.text.length > 2000 && <ResultPreviewAction blob={output} filename={filename} />}
              </div>
            )}
          </div>
          <div className="card space-y-3 p-4">
            <SectionLabel>Preview (original)</SectionLabel>
            <div className="grid place-items-center rounded-xl border border-[var(--line)] bg-[repeating-conic-gradient(#efe6d8_0%_25%,#fffdf8_0%_50%)_0_0/16px_16px] p-4">
              <img src={previewUrl} alt="SVG preview" className="max-h-64 max-w-full" />
            </div>
            <pre className="max-h-40 overflow-auto rounded-lg bg-[var(--surface)] p-3 font-mono text-[11px] text-[var(--muted)]">{out?.text.slice(0, 2000) ?? file.text.slice(0, 2000)}</pre>
          </div>
        </div>
      )}
    </div>
  );
}

/* ============================================================
   7 · IMAGE TO ASCII ART
   ============================================================ */
const ASCII_CHARS = " .:-=+*#%@";

export function AsciiArtTool() {
  const { img, pick } = useSingleImage();
  const [width, setWidth] = useState(100);
  const [charset, setCharset] = useState(ASCII_CHARS);
  const [invert, setInvert] = useState(false);
  const [out, setOut] = useImageResult<{ text: string; cols: number; rows: number }>(img);
  const [busy, setBusy] = useState(false);

  const process = async () => {
    if (!img) return;
    setBusy(true);
    try {
      const src = await loadSource(img.url);
      const cols = Math.min(200, Math.max(20, width));
      // chars are ~2x taller than wide
      const rows = Math.max(1, Math.round((cols * (src.naturalHeight / src.naturalWidth)) / 2));
      const c = makeCanvas(cols, rows);
      const ctx = c.getContext("2d")!;
      ctx.drawImage(src, 0, 0, cols, rows);
      const d = pixels(c);
      const ramp = charset || ASCII_CHARS;
      let text = "";
      for (let y = 0; y < rows; y++) {
        for (let x = 0; x < cols; x++) {
          const i = (y * cols + x) * 4;
          const lum = 0.299 * d.data[i] + 0.587 * d.data[i + 1] + 0.114 * d.data[i + 2];
          let idx = Math.floor((lum / 255) * (ramp.length - 1));
          if (invert) idx = ramp.length - 1 - idx;
          text += ramp[idx];
        }
        text += "\n";
      }
      setOut({ text, cols, rows });
    } catch (e) {
      toast(e instanceof Error ? e.message : "Could not generate ASCII art.");
    } finally {
      setBusy(false);
    }
  };

  const download = () => {
    if (!out) return;
    const blob = new Blob([out.text], { type: "text/plain" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${baseName(img!.name)}_ascii.txt`;
    a.click();
    URL.revokeObjectURL(url);
  };

  if (!img) return <UploadZone accept={IMG_ALL_ACCEPT} multiple={false} onFiles={pick} {...ACCEPT} subtitle="High-contrast images produce the best ASCII art" />;
  return (
    <Shell
      upload={<UploadZone accept={IMG_ALL_ACCEPT} multiple={false} onFiles={pick} title="Drop a new image" subtitle="Replaces the current image" compact />}
      preview={
        <div className="card space-y-3 p-4">
          <SectionLabel>Original</SectionLabel>
          <img src={img.url} alt="Source" className="mx-auto max-h-56 rounded-lg object-contain" />
        </div>
      }
      options={
        <div className="card space-y-4 p-4">
          <SectionLabel>ASCII settings</SectionLabel>
          <SliderField label="Width (characters)" value={width} min={20} max={200} onChange={setWidth} display={`${width} cols`} />
          <label className="block space-y-1.5 text-sm">
            <span className="text-[var(--muted)]">Character ramp</span>
            <input className="input w-full font-mono" value={charset} onChange={(e) => setCharset(e.target.value)} aria-label="Character ramp" />
          </label>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={invert} onChange={(e) => setInvert(e.target.checked)} className="h-4 w-4 accent-[var(--primary)]" />
            Invert (dark on light)
          </label>
        </div>
      }
      action={{ label: "Generate ASCII art", disabled: !img || busy, busy, onClick: process }}
      progress={null}
      result={out ? { blob: new Blob([out.text], { type: "text/plain" }), name: `${baseName(img.name)}_ascii.txt`, meta: `${out.cols} × ${out.rows} characters` } : null}
      onReset={() => setOut(null)}
    />
  );
}

/* ============================================================
   8 · IMAGE TINT
   ============================================================ */
export function ImageTintTool() {
  const { img, pick, format, setFormat } = useImgState();
  const [color, setColor] = useState("#b85432");
  const [strength, setStrength] = useState(60);

  const render = (src: HTMLImageElement, canvas: HTMLCanvasElement) => {
    const ctx = canvas.getContext("2d")!;
    ctx.drawImage(src, 0, 0, canvas.width, canvas.height);
    const [tr, tg, tb] = hexToRgb(color);
    const d = pixels(canvas);
    const a = strength / 100;
    for (let i = 0; i < d.data.length; i += 4) {
      if (d.data[i + 3] === 0) continue;
      // luminance-preserving tint: scale each channel toward the tint hue
      const lum = 0.299 * d.data[i] + 0.587 * d.data[i + 1] + 0.114 * d.data[i + 2];
      const trn = (tr / 255) * lum, tgn = (tg / 255) * lum, tbn = (tb / 255) * lum;
      d.data[i] = clamp255(d.data[i] * (1 - a) + trn * a);
      d.data[i + 1] = clamp255(d.data[i + 1] * (1 - a) + tgn * a);
      d.data[i + 2] = clamp255(d.data[i + 2] * (1 - a) + tbn * a);
    }
    putPixels(canvas, d);
  };
  const preview = previewNode(img, render, [color, strength]);
  const { progress, result, busy, process, reset } = useCanvasTool(img, format, "tinted", render, `${color} @ ${strength}%`);

  if (!img) return <UploadZone accept={IMG_ALL_ACCEPT} multiple={false} onFiles={pick} {...ACCEPT} />;
  return (
    <Shell
      upload={<UploadZone accept={IMG_ALL_ACCEPT} multiple={false} onFiles={pick} title="Drop a new image" subtitle="Replaces the current image" compact />}
      preview={preview}
      options={
        <div className="card space-y-4 p-4">
          <SectionLabel>Tint</SectionLabel>
          <div className="flex flex-wrap items-center gap-4">
            <ColorField label="Tint color" value={color} onChange={setColor} />
            <div className="min-w-40 flex-1">
              <SliderField label="Strength" value={strength} min={0} max={100} onChange={setStrength} display={`${strength}%`} />
            </div>
          </div>
          <FormatSelect value={format} onChange={(v) => setFormat(v as OutFormat)} />
        </div>
      }
      action={{ label: "Apply tint", disabled: !img, busy, onClick: process }}
      progress={progress} result={result} onReset={reset}
    />
  );
}

/* ============================================================
   9 · THRESHOLD (B/W)
   ============================================================ */
export function ImageThresholdTool() {
  const { img, pick, format, setFormat } = useImgState();
  const [level, setLevel] = useState(128);
  const [invert, setInvert] = useState(false);

  const render = (src: HTMLImageElement, canvas: HTMLCanvasElement) => {
    const ctx = canvas.getContext("2d")!;
    ctx.drawImage(src, 0, 0, canvas.width, canvas.height);
    const d = pixels(canvas);
    for (let i = 0; i < d.data.length; i += 4) {
      const lum = 0.299 * d.data[i] + 0.587 * d.data[i + 1] + 0.114 * d.data[i + 2];
      let on = lum >= level;
      if (invert) on = !on;
      const v = on ? 255 : 0;
      d.data[i] = v; d.data[i + 1] = v; d.data[i + 2] = v;
    }
    putPixels(canvas, d);
  };
  const preview = previewNode(img, render, [level, invert]);
  const { progress, result, busy, process, reset } = useCanvasTool(img, format, "threshold", render, `level ${level}${invert ? " · inverted" : ""}`);

  if (!img) return <UploadZone accept={IMG_ALL_ACCEPT} multiple={false} onFiles={pick} {...ACCEPT} />;
  return (
    <Shell
      upload={<UploadZone accept={IMG_ALL_ACCEPT} multiple={false} onFiles={pick} title="Drop a new image" subtitle="Replaces the current image" compact />}
      preview={preview}
      options={
        <div className="card space-y-4 p-4">
          <SectionLabel>Threshold</SectionLabel>
          <SliderField label="Level" value={level} min={0} max={255} onChange={setLevel} display={String(level)} />
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={invert} onChange={(e) => setInvert(e.target.checked)} className="h-4 w-4 accent-[var(--primary)]" />
            Invert (white background)
          </label>
          <FormatSelect value={format} onChange={(v) => setFormat(v as OutFormat)} />
        </div>
      }
      action={{ label: "Apply threshold", disabled: !img, busy, onClick: process }}
      progress={progress} result={result} onReset={reset}
    />
  );
}

/* ============================================================
   10 · POSTERIZE
   ============================================================ */
export function ImagePosterizeTool() {
  const { img, pick, format, setFormat } = useImgState();
  const [levels, setLevels] = useState(4);

  const render = (src: HTMLImageElement, canvas: HTMLCanvasElement) => {
    const ctx = canvas.getContext("2d")!;
    ctx.drawImage(src, 0, 0, canvas.width, canvas.height);
    const d = pixels(canvas);
    const steps = levels - 1;
    for (let i = 0; i < d.data.length; i += 4) {
      for (let c = 0; c < 3; c++) {
        const v = d.data[i + c];
        d.data[i + c] = Math.round(Math.floor((v / 255) * steps) / steps * 255);
      }
    }
    putPixels(canvas, d);
  };
  const preview = previewNode(img, render, [levels]);
  const { progress, result, busy, process, reset } = useCanvasTool(img, format, "posterized", render, `${levels} levels`);

  if (!img) return <UploadZone accept={IMG_ALL_ACCEPT} multiple={false} onFiles={pick} {...ACCEPT} />;
  return (
    <Shell
      upload={<UploadZone accept={IMG_ALL_ACCEPT} multiple={false} onFiles={pick} title="Drop a new image" subtitle="Replaces the current image" compact />}
      preview={preview}
      options={
        <div className="card space-y-4 p-4">
          <SectionLabel>Posterize</SectionLabel>
          <SliderField label="Color levels" value={levels} min={2} max={16} onChange={setLevels} display={`${levels}`} />
          <FormatSelect value={format} onChange={(v) => setFormat(v as OutFormat)} />
        </div>
      }
      action={{ label: "Posterize", disabled: !img, busy, onClick: process }}
      progress={progress} result={result} onReset={reset}
    />
  );
}
