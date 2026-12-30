"use client";

import { useImageProcessor } from "./use-image-processor";

import { useState } from "react";
import { UploadZone } from "@/components/upload-zone";
import { Shell } from "./shell";
import { SectionLabel } from "./shared";
import { IMG_ALL_ACCEPT } from "@/lib/utils";
import type { OutFormat } from "./image-utils";
import {
  useSingleImage, usePreview, loadSource, makeCanvas, pixels, putPixels,
  encodeImg, SliderField, FormatSelect, ColorField, hexToRgb,
} from "./imgfx";
import { useImgState, useCanvasTool, previewNode } from "./image-adjust";

const ACCEPT = { title: "Drop an image here", subtitle: "JPG, PNG or WebP — processed locally in your browser" };

/* ============================================================
   VIGNETTE
   ============================================================ */
export function ImageVignetteTool() {
  const { img, pick, format, setFormat } = useImgState();
  const [strength, setStrength] = useState(60);
  const [radius, setRadius] = useState(70);
  const [color, setColor] = useState("#1a120c");

  const render = (src: HTMLImageElement, canvas: HTMLCanvasElement) => {
    const ctx = canvas.getContext("2d")!;
    ctx.drawImage(src, 0, 0, canvas.width, canvas.height);
    const [r, g, b] = hexToRgb(color);
    const cx = canvas.width / 2, cy = canvas.height / 2;
    const maxR = Math.hypot(cx, cy);
    const inner = (radius / 100) * maxR;
    const d = ctx.createRadialGradient(cx, cy, inner, cx, cy, maxR);
    const a = strength / 100;
    d.addColorStop(0, `rgba(${r},${g},${b},0)`);
    d.addColorStop(1, `rgba(${r},${g},${b},${a})`);
    ctx.fillStyle = d;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  };
  const preview = previewNode(img, render, [strength, radius, color]);
  const { progress, result, busy, process, reset } = useCanvasTool(img, format, "vignette", render, `${strength}% @ ${radius}%`);

  if (!img) return <UploadZone accept={IMG_ALL_ACCEPT} multiple={false} onFiles={pick} {...ACCEPT} />;
  return (
    <Shell
      upload={<UploadZone accept={IMG_ALL_ACCEPT} multiple={false} onFiles={pick} title="Drop a new image" subtitle="Replaces the current image" compact />}
      preview={preview}
      options={
        <div className="card space-y-4 p-4">
          <SectionLabel>Vignette</SectionLabel>
          <div className="grid gap-4 sm:grid-cols-2">
            <SliderField label="Strength" value={strength} min={0} max={100} onChange={setStrength} display={`${strength}%`} />
            <SliderField label="Radius" value={radius} min={20} max={100} onChange={setRadius} display={`${radius}%`} />
          </div>
          <ColorField label="Edge color" value={color} onChange={setColor} />
          <FormatSelect value={format} onChange={(v) => setFormat(v as OutFormat)} />
        </div>
      }
      action={{ label: "Add vignette", disabled: !img, busy, onClick: process }}
      progress={progress} result={result} onReset={reset}
    />
  );
}

/* ============================================================
   HALFTONE
   ============================================================ */
export function ImageHalftoneTool() {
  const { img, pick, format, setFormat } = useImgState();
  const [cell, setCell] = useState(8);
  const [angle, setAngle] = useState(45);
  const [paper, setPaper] = useState("#f5efe4");
  const [ink, setInk] = useState("#2b2620");

  const render = (src: HTMLImageElement, canvas: HTMLCanvasElement) => {
    const ctx = canvas.getContext("2d")!;
    // grayscale source at cell resolution
    const gw = Math.max(1, Math.ceil(canvas.width / cell));
    const gh = Math.max(1, Math.ceil(canvas.height / cell));
    const g = makeCanvas(gw, gh);
    const gctx = g.getContext("2d", { willReadFrequently: true })!;
    gctx.drawImage(src, 0, 0, gw, gh);
    const gd = pixels(g);
    ctx.fillStyle = paper;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = ink;
    const rad = (angle * Math.PI) / 180;
    // rotated dot grid
    ctx.save();
    ctx.translate(canvas.width / 2, canvas.height / 2);
    ctx.rotate(rad);
    const cols = Math.ceil(Math.hypot(canvas.width, canvas.height) / cell) + 2;
    const rows = cols;
    const ox = (-cols * cell) / 2, oy = (-rows * cell) / 2;
    for (let ry = 0; ry < rows; ry++) {
      for (let rx = 0; rx < cols; rx++) {
        // map rotated grid point back to source luminance
        const px = ox + rx * cell + cell / 2;
        const py = oy + ry * cell + cell / 2;
        const sx = Math.round(px * Math.cos(-rad) - py * Math.sin(-rad) + canvas.width / 2);
        const sy = Math.round(px * Math.sin(-rad) + py * Math.cos(-rad) + canvas.height / 2);
        let lum = 255;
        if (sx >= 0 && sy >= 0 && sx < gw && sy < gh) {
          const i = (sy * gw + sx) * 4;
          lum = 0.299 * gd.data[i] + 0.587 * gd.data[i + 1] + 0.114 * gd.data[i + 2];
        }
        const darkness = 1 - lum / 255;
        const r = (cell * 0.48) * Math.sqrt(darkness);
        if (r > 0.3) {
          ctx.beginPath();
          ctx.arc(px, py, r, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
    ctx.restore();
  };
  const preview = previewNode(img, render, [cell, angle, paper, ink]);
  const { progress, result, busy, process, reset } = useCanvasTool(img, format, "halftone", render, `${cell}px cells @ ${angle}°`);

  if (!img) return <UploadZone accept={IMG_ALL_ACCEPT} multiple={false} onFiles={pick} {...ACCEPT} />;
  return (
    <Shell
      upload={<UploadZone accept={IMG_ALL_ACCEPT} multiple={false} onFiles={pick} title="Drop a new image" subtitle="Replaces the current image" compact />}
      preview={preview}
      options={
        <div className="card space-y-4 p-4">
          <SectionLabel>Halftone</SectionLabel>
          <div className="grid gap-4 sm:grid-cols-2">
            <SliderField label="Dot size" value={cell} min={3} max={24} onChange={setCell} display={`${cell}px`} />
            <SliderField label="Screen angle" value={angle} min={0} max={90} onChange={setAngle} display={`${angle}°`} />
          </div>
          <div className="flex flex-wrap gap-4">
            <ColorField label="Paper" value={paper} onChange={setPaper} />
            <ColorField label="Ink" value={ink} onChange={setInk} />
          </div>
          <FormatSelect value={format} onChange={(v) => setFormat(v as OutFormat)} />
        </div>
      }
      action={{ label: "Generate halftone", disabled: !img, busy, onClick: process }}
      progress={progress} result={result} onReset={reset}
    />
  );
}

/* ============================================================
   REFLECTION
   ============================================================ */
export function ImageReflectionTool() {
  const { img, pick, format, setFormat } = useImgState();
  const [gap, setGap] = useState(8);
  const [fade, setFade] = useState(60);
  const [opacity, setOpacity] = useState(40);

  const render = (src: HTMLImageElement, canvas: HTMLCanvasElement) => {
    const ctx = canvas.getContext("2d")!;
    const w = canvas.width, h = canvas.height;
    const topH = Math.floor(h * 0.55);
    const refH = h - topH - gap;
    ctx.drawImage(src, 0, 0, w, topH);
    // reflection
    ctx.save();
    ctx.globalAlpha = opacity / 100;
    ctx.translate(0, topH + gap + refH);
    ctx.scale(1, -1);
    ctx.drawImage(src, 0, 0, w, refH);
    ctx.restore();
    // fade gradient over reflection
    const grad = ctx.createLinearGradient(0, topH + gap, 0, h);
    grad.addColorStop(0, "rgba(255,255,255,0)");
    grad.addColorStop(1, `rgba(255,255,255,${(fade / 100) * 0.95})`);
    ctx.fillStyle = grad;
    ctx.fillRect(0, topH + gap, w, refH);
    // soften top of reflection
    const grad2 = ctx.createLinearGradient(0, topH + gap, 0, topH + gap + refH * 0.4);
    grad2.addColorStop(0, `rgba(255,255,255,${opacity / 100})`);
    grad2.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = grad2;
    ctx.fillRect(0, topH + gap, w, refH * 0.4);
  };
  const preview = previewNode(img, render, [gap, fade, opacity]);
  const { progress, result, busy, process, reset } = useCanvasTool(img, format, "reflection", render, `gap ${gap}px · fade ${fade}%`);

  if (!img) return <UploadZone accept={IMG_ALL_ACCEPT} multiple={false} onFiles={pick} {...ACCEPT} />;
  return (
    <Shell
      upload={<UploadZone accept={IMG_ALL_ACCEPT} multiple={false} onFiles={pick} title="Drop a new image" subtitle="Replaces the current image" compact />}
      preview={preview}
      options={
        <div className="card space-y-4 p-4">
          <SectionLabel>Reflection</SectionLabel>
          <div className="grid gap-4 sm:grid-cols-3">
            <SliderField label="Gap" value={gap} min={0} max={60} onChange={setGap} display={`${gap}px`} />
            <SliderField label="Fade" value={fade} min={0} max={100} onChange={setFade} display={`${fade}%`} />
            <SliderField label="Opacity" value={opacity} min={5} max={100} onChange={setOpacity} display={`${opacity}%`} />
          </div>
          <FormatSelect value={format} onChange={(v) => setFormat(v as OutFormat)} />
        </div>
      }
      action={{ label: "Add reflection", disabled: !img, busy, onClick: process }}
      progress={progress} result={result} onReset={reset}
    />
  );
}

/* ============================================================
   TRANSPARENT PADDING / CANVAS EXPANDER
   ============================================================ */
const ANCHORS = [
  { id: "center", label: "Center" },
  { id: "top", label: "Top" },
  { id: "bottom", label: "Bottom" },
  { id: "left", label: "Left" },
  { id: "right", label: "Right" },
  { id: "tl", label: "Top-left" },
  { id: "tr", label: "Top-right" },
  { id: "bl", label: "Bottom-left" },
  { id: "br", label: "Bottom-right" },
] as const;

export function ImagePaddingTool() {
  const { img, pick, format, setFormat } = useImgState();
  const [padX, setPadX] = useState(50);
  const [padY, setPadY] = useState(50);
  const [unit, setUnit] = useState<"px" | "percent">("px");
  const [anchor, setAnchor] = useState<string>("center");
  const [bg, setBg] = useState("#ffffff");
  const [transparent, setTransparent] = useState(true);

  const render = (src: HTMLImageElement, canvas: HTMLCanvasElement) => {
    const ctx = canvas.getContext("2d")!;
    if (!transparent) {
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, canvas.width, canvas.height);
    }
    const pw = unit === "percent" ? Math.round((src.naturalWidth * padX) / 100) : padX;
    const ph = unit === "percent" ? Math.round((src.naturalHeight * padY) / 100) : padY;
    const w = src.naturalWidth + pw * 2;
    const h = src.naturalHeight + ph * 2;
    // scale preview canvas down to fit while keeping aspect
    const scale = Math.min(canvas.width / w, canvas.height / h);
    const dw = w * scale, dh = h * scale;
    const ox = (canvas.width - dw) / 2, oy = (canvas.height - dh) / 2;
    const ix = pw * scale, iy = ph * scale, iw = src.naturalWidth * scale, ih = src.naturalHeight * scale;
    let dx = ox + ix, dy = oy + iy;
    if (anchor.includes("left")) dx = ox + ix;
    else if (anchor.includes("right")) dx = ox + dw - iw - ix;
    if (anchor === "top") dy = oy + iy;
    else if (anchor === "bottom") dy = oy + dh - ih - iy;
    else if (anchor === "tl") { dx = ox + ix; dy = oy + iy; }
    else if (anchor === "tr") { dx = ox + dw - iw - ix; dy = oy + iy; }
    else if (anchor === "bl") { dx = ox + ix; dy = oy + dh - ih - iy; }
    else if (anchor === "br") { dx = ox + dw - iw - ix; dy = oy + dh - ih - iy; }
    else if (anchor === "center") { dx = ox + (dw - iw) / 2; dy = oy + (dh - ih) / 2; }
    ctx.drawImage(src, dx, dy, iw, ih);
  };
  // custom preview because output size differs from source
  const preview = usePreview(img, render, [padX, padY, unit, anchor, bg, transparent]);
  const { progress, result, setResult, busy, run, reset } = useImageProcessor(img);

  const process = () =>
    run(async (setP) => {
      if (!img) return;
      const src = await loadSource(img.url);
      setP(15, "Expanding canvas…");
      const pw = unit === "percent" ? Math.round((src.naturalWidth * padX) / 100) : padX;
      const ph = unit === "percent" ? Math.round((src.naturalHeight * padY) / 100) : padY;
      const W = src.naturalWidth + pw * 2;
      const H = src.naturalHeight + ph * 2;
      const outFmt: OutFormat = transparent && format === "jpeg" ? "png" : format;
      const canvas = makeCanvas(W, H);
      const ctx = canvas.getContext("2d")!;
      if (!transparent || outFmt === "jpeg") {
        ctx.fillStyle = transparent ? "#ffffff" : bg;
        ctx.fillRect(0, 0, W, H);
      }
      let dx = pw, dy = ph;
      if (anchor === "top") dy = ph;
      else if (anchor === "bottom") dy = H - ph - src.naturalHeight;
      else if (anchor === "left") dx = pw;
      else if (anchor === "right") dx = W - pw - src.naturalWidth;
      else if (anchor === "tl") { dx = pw; dy = ph; }
      else if (anchor === "tr") { dx = W - pw - src.naturalWidth; dy = ph; }
      else if (anchor === "bl") { dx = pw; dy = H - ph - src.naturalHeight; }
      else if (anchor === "br") { dx = W - pw - src.naturalWidth; dy = H - ph - src.naturalHeight; }
      else { dx = (W - src.naturalWidth) / 2; dy = (H - src.naturalHeight) / 2; }
      ctx.drawImage(src, dx, dy);
      setP(80, "Encoding…");
      setResult(await encodeImg(canvas, outFmt, img, "padded"));
      setP(100);
    });

  if (!img) return <UploadZone accept={IMG_ALL_ACCEPT} multiple={false} onFiles={pick} {...ACCEPT} subtitle="Adds transparent or colored space around the image" />;
  return (
    <Shell
      upload={<UploadZone accept={IMG_ALL_ACCEPT} multiple={false} onFiles={pick} title="Drop a new image" subtitle="Replaces the current image" compact />}
      preview={
        img ? (
          <div className="card p-4">
            <SectionLabel>Preview</SectionLabel>
            <canvas ref={preview} className="mx-auto max-h-80 max-w-full rounded-lg border border-[var(--line)]" />
          </div>
        ) : null
      }
      options={
        <div className="card space-y-4 p-4">
          <SectionLabel>Canvas size</SectionLabel>
          <div className="grid gap-4 sm:grid-cols-2">
            <SliderField label={`Horizontal pad (${unit})`} value={padX} min={0} max={unit === "percent" ? 200 : 1000} onChange={setPadX} display={String(padX)} />
            <SliderField label={`Vertical pad (${unit})`} value={padY} min={0} max={unit === "percent" ? 200 : 1000} onChange={setPadY} display={String(padY)} />
          </div>
          <div className="flex flex-wrap gap-4">
            <label className="space-y-1.5 text-sm">
              <span className="text-[var(--muted)]">Unit</span>
              <select className="input block" value={unit} onChange={(e) => setUnit(e.target.value as typeof unit)} aria-label="Unit">
                <option value="px">Pixels</option>
                <option value="percent">Percent of image</option>
              </select>
            </label>
            <label className="space-y-1.5 text-sm">
              <span className="text-[var(--muted)]">Position</span>
              <select className="input block" value={anchor} onChange={(e) => setAnchor(e.target.value)} aria-label="Anchor position">
                {ANCHORS.map((a) => <option key={a.id} value={a.id}>{a.label}</option>)}
              </select>
            </label>
          </div>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={transparent} onChange={(e) => setTransparent(e.target.checked)} className="h-4 w-4 accent-[var(--primary)]" />
            Transparent padding (PNG/WebP)
          </label>
          {!transparent && <ColorField label="Background" value={bg} onChange={setBg} />}
          <FormatSelect value={format} onChange={(v) => setFormat(v as OutFormat)} />
        </div>
      }
      action={{ label: "Expand canvas", disabled: !img, busy, onClick: process }}
      progress={progress} result={result} onReset={reset}
    />
  );
}

/* ============================================================
   CIRCULAR CROP
   ============================================================ */
export function ImageCircularCropTool() {
  const { img, pick, format, setFormat } = useImgState();
  const [mode, setMode] = useState<"fit" | "fill">("fit");
  const [border, setBorder] = useState(0);
  const [borderColor, setBorderColor] = useState("#2b2620");

  const render = (src: HTMLImageElement, canvas: HTMLCanvasElement) => {
    const ctx = canvas.getContext("2d")!;
    const s = Math.min(canvas.width, canvas.height);
    const ox = (canvas.width - s) / 2, oy = (canvas.height - s) / 2;
    ctx.save();
    ctx.beginPath();
    ctx.arc(canvas.width / 2, canvas.height / 2, s / 2, 0, Math.PI * 2);
    ctx.clip();
    if (mode === "fit") {
      const scale = Math.min(s / src.naturalWidth, s / src.naturalHeight);
      const dw = src.naturalWidth * scale, dh = src.naturalHeight * scale;
      ctx.drawImage(src, ox + (s - dw) / 2, oy + (s - dh) / 2, dw, dh);
    } else {
      const scale = Math.max(s / src.naturalWidth, s / src.naturalHeight);
      const dw = src.naturalWidth * scale, dh = src.naturalHeight * scale;
      ctx.drawImage(src, ox + (s - dw) / 2, oy + (s - dh) / 2, dw, dh);
    }
    ctx.restore();
    if (border > 0) {
      ctx.strokeStyle = borderColor;
      ctx.lineWidth = (border / 100) * s;
      ctx.beginPath();
      ctx.arc(canvas.width / 2, canvas.height / 2, s / 2 - ctx.lineWidth / 2, 0, Math.PI * 2);
      ctx.stroke();
    }
  };
  const preview = previewNode(img, render, [mode, border, borderColor]);
  const { progress, result, busy, process, reset } = useCanvasTool(img, format === "jpeg" ? "png" : format, "circle", render, mode);

  if (!img) return <UploadZone accept={IMG_ALL_ACCEPT} multiple={false} onFiles={pick} {...ACCEPT} subtitle="Output is square with transparent corners — PNG recommended" />;
  return (
    <Shell
      upload={<UploadZone accept={IMG_ALL_ACCEPT} multiple={false} onFiles={pick} title="Drop a new image" subtitle="Replaces the current image" compact />}
      preview={preview}
      options={
        <div className="card space-y-4 p-4">
          <SectionLabel>Circular crop</SectionLabel>
          <div className="flex flex-wrap gap-2">
            {([["fit", "Fit (letterbox)"], ["fill", "Fill (crop edges)"]] as const).map(([v, l]) => (
              <button key={v} onClick={() => setMode(v)} className={`btn px-4 py-2 text-sm ${mode === v ? "btn-primary" : "btn-soft"}`}>{l}</button>
            ))}
          </div>
          <SliderField label="Border width" value={border} min={0} max={15} onChange={setBorder} display={border ? `${border}%` : "none"} />
          {border > 0 && <ColorField label="Border color" value={borderColor} onChange={setBorderColor} />}
          <FormatSelect value={format} onChange={(v) => setFormat(v as OutFormat)} />
        </div>
      }
      action={{ label: "Crop circle", disabled: !img, busy, onClick: process }}
      progress={progress} result={result} onReset={reset}
    />
  );
}

/* ============================================================
   SEAMLESS TILE
   ============================================================ */
export function ImageSeamlessTileTool() {
  const { img, pick, format, setFormat } = useImgState();
  const [method, setMethod] = useState<"mirror" | "offset">("mirror");
  const [blend, setBlend] = useState(25);

  const render = (src: HTMLImageElement, canvas: HTMLCanvasElement) => {
    const ctx = canvas.getContext("2d")!;
    const w = canvas.width, h = canvas.height;
    ctx.drawImage(src, 0, 0, w, h);
    const d = pixels(canvas);
    const orig = d.data.slice();
    const B = Math.max(2, Math.round(Math.min(w, h) * (blend / 100)));
    const bw = Math.min(B, Math.floor(w / 3));
    const bh = Math.min(B, Math.floor(h / 3));
    const at = (x: number, y: number, c: number) =>
      orig[(((y % h) + h) % h * w + (((x % w) + w) % w)) * 4 + c];
    const mixPx = (x: number, y: number, tx: number, ty: number, t: number) => {
      const i = (y * w + x) * 4;
      for (let c = 0; c < 3; c++) {
        const target = at(tx, ty, c);
        d.data[i + c] = Math.round(d.data[i + c] * (1 - t) + target * t);
      }
    };
    // horizontal edge bands
    for (let x = 0; x < bw; x++) {
      const t = 1 - x / bw;
      const partner = method === "mirror" ? w - 1 - x : w - bw + x;
      for (let y = 0; y < h; y++) mixPx(x, y, partner, y, t);
    }
    for (let x = w - bw; x < w; x++) {
      const j = x - (w - bw);
      const t = (j + 1) / bw;
      const partner = method === "mirror" ? w - 1 - x : j;
      for (let y = 0; y < h; y++) mixPx(x, y, partner, y, t);
    }
    // vertical edge bands (skip corner overlap already handled horizontally)
    for (let y = 0; y < bh; y++) {
      const t = 1 - y / bh;
      const partner = method === "mirror" ? h - 1 - y : h - bh + y;
      for (let x = bw; x < w - bw; x++) mixPx(x, y, x, partner, t);
    }
    for (let y = h - bh; y < h; y++) {
      const j = y - (h - bh);
      const t = (j + 1) / bh;
      const partner = method === "mirror" ? h - 1 - y : j;
      for (let x = bw; x < w - bw; x++) mixPx(x, y, x, partner, t);
    }
    putPixels(canvas, d);
  };
  const preview = previewNode(img, render, [method, blend]);
  const { progress, result, busy, process, reset } = useCanvasTool(img, format, "tile", render, `${method} · ${blend}% blend`);

  if (!img) return <UploadZone accept={IMG_ALL_ACCEPT} multiple={false} onFiles={pick} {...ACCEPT} subtitle="Blends opposite edges so the image tiles seamlessly" />;
  return (
    <Shell
      upload={<UploadZone accept={IMG_ALL_ACCEPT} multiple={false} onFiles={pick} title="Drop a new image" subtitle="Replaces the current image" compact />}
      preview={preview}
      options={
        <div className="card space-y-4 p-4">
          <SectionLabel>Seamless tile</SectionLabel>
          <div className="flex flex-wrap gap-2">
            {([["mirror", "Mirror edges"], ["offset", "Offset blend"]] as const).map(([v, l]) => (
              <button key={v} onClick={() => setMethod(v)} className={`btn px-4 py-2 text-sm ${method === v ? "btn-primary" : "btn-soft"}`}>{l}</button>
            ))}
          </div>
          <SliderField label="Blend width" value={blend} min={2} max={50} onChange={setBlend} display={`${blend}%`} />
          <FormatSelect value={format} onChange={(v) => setFormat(v as OutFormat)} />
        </div>
      }
      action={{ label: "Make seamless", disabled: !img, busy, onClick: process }}
      progress={progress} result={result} onReset={reset}
    />
  );
}

/* ============================================================
   GLITCH EFFECT (replacement for frame mockup — see report)
   ============================================================ */
export function ImageMockupTool() {
  const { img, pick, format, setFormat } = useImgState();
  const [style, setStyle] = useState<"browser" | "phone" | "polaroid" | "frame">("browser");
  const [frameColor, setFrameColor] = useState("#f4f1ea");
  const [accent, setAccent] = useState("#b85432");
  const [paddingPct, setPaddingPct] = useState(8);
  const [radiusPct, setRadiusPct] = useState(3);
  const [shadow, setShadow] = useState(true);

  const render = (src: HTMLImageElement, canvas: HTMLCanvasElement) => {
    const ctx = canvas.getContext("2d")!;
    const w = canvas.width, h = canvas.height;
    ctx.clearRect(0, 0, w, h);
    const pad = Math.round(Math.min(w, h) * (paddingPct / 100));
    const chrome = style === "browser" ? Math.round(h * 0.09) : style === "phone" ? Math.round(w * 0.03) : 0;
    const bottomExtra = style === "polaroid" ? Math.round(h * 0.12) : 0;
    const frameW = w - pad * 2;
    const frameH = h - pad * 2 - bottomExtra;
    const r = Math.min(frameW, frameH) * (radiusPct / 100);
    // frame body
    ctx.save();
    if (shadow) {
      ctx.shadowColor = "rgba(0,0,0,0.28)";
      ctx.shadowBlur = Math.min(w, h) * 0.04;
      ctx.shadowOffsetY = Math.min(w, h) * 0.015;
    }
    roundRect(ctx, pad, pad, frameW, frameH, style === "phone" ? frameW * 0.12 : r);
    ctx.fillStyle = frameColor;
    ctx.fill();
    ctx.restore();
    // content area inside frame
    const cx = pad + (style === "phone" ? frameW * 0.04 : 0);
    const cy = pad + chrome + (style === "phone" ? frameH * 0.02 : 0);
    const cw = frameW - (style === "phone" ? frameW * 0.08 : 0);
    const ch = frameH - chrome - bottomExtra * 0 - (style === "phone" ? frameH * 0.04 : 0);
    ctx.save();
    roundRect(ctx, cx, cy, cw, ch, Math.max(0, r - 4));
    ctx.clip();
    const s = Math.max(cw / src.naturalWidth, ch / src.naturalHeight);
    const dw = src.naturalWidth * s, dh = src.naturalHeight * s;
    ctx.drawImage(src, cx + (cw - dw) / 2, cy + (ch - dh) / 2, dw, dh);
    ctx.restore();
    // browser chrome bar
    if (style === "browser") {
      ctx.fillStyle = frameColor;
      roundRect(ctx, pad, pad, frameW, chrome, Math.min(r, chrome / 2));
      ctx.fill();
      const dotR = Math.max(3, chrome * 0.16);
      const dx = pad + dotR * 2.2;
      const dy = pad + chrome / 2;
      ["#e0655f", "#e8b04b", "#6fbf73"].forEach((c, i) => {
        ctx.beginPath();
        ctx.arc(dx + i * dotR * 2.6, dy, dotR, 0, Math.PI * 2);
        ctx.fillStyle = c;
        ctx.fill();
      });
      // url pill
      const pw = frameW * 0.4, ph = chrome * 0.42;
      roundRect(ctx, pad + frameW / 2 - pw / 2, dy - ph / 2, pw, ph, ph / 2);
      ctx.fillStyle = "rgba(0,0,0,0.08)";
      ctx.fill();
      ctx.fillStyle = accent;
      roundRect(ctx, pad + frameW / 2 - pw / 2 + 6, dy - ph / 2 + 4, pw * 0.5, ph - 8, (ph - 8) / 2);
      ctx.fill();
    }
    // phone notch
    if (style === "phone") {
      const nw = frameW * 0.3, nh = chrome * 0.9;
      roundRect(ctx, pad + frameW / 2 - nw / 2, pad + frameH * 0.012, nw, nh, nh / 2);
      ctx.fillStyle = "#1c1c1e";
      ctx.fill();
    }
    // polaroid bottom label area accent
    if (style === "polaroid") {
      ctx.fillStyle = frameColor;
      ctx.fillRect(pad, pad + frameH, frameW, bottomExtra);
      ctx.fillStyle = accent;
      const lw = frameW * 0.3, lh = bottomExtra * 0.28;
      roundRect(ctx, pad + frameW / 2 - lw / 2, pad + frameH + (bottomExtra - lh) / 2, lw, lh, lh / 2);
      ctx.fill();
    }
  };
  const preview = previewNode(img, render, [style, frameColor, accent, paddingPct, radiusPct, shadow]);
  const { progress, result, busy, process, reset } = useCanvasTool(img, format, "mockup", render, `style ${style}`);

  if (!img) return <UploadZone accept={IMG_ALL_ACCEPT} multiple={false} onFiles={pick} {...ACCEPT} />;
  return (
    <Shell
      upload={<UploadZone accept={IMG_ALL_ACCEPT} multiple={false} onFiles={pick} title="Drop a new image" subtitle="Replaces the current image" compact />}
      preview={preview}
      options={
        <div className="card space-y-4 p-4">
          <SectionLabel>Frame style</SectionLabel>
          <div className="flex flex-wrap gap-2">
            {([["browser", "Browser window"], ["phone", "Phone"], ["polaroid", "Polaroid"], ["frame", "Plain frame"]] as const).map(([k, l]) => (
              <button key={k} onClick={() => setStyle(k)} className={`rounded-lg border px-3 py-1.5 text-xs font-semibold ${style === k ? "border-[var(--primary)] bg-[rgba(var(--primary-rgb),0.12)] text-[var(--primary)]" : "border-[var(--line)] text-[var(--muted)]"}`}>{l}</button>
            ))}
          </div>
          <div className="grid gap-4 sm:grid-cols-3">
            <ColorField label="Frame color" value={frameColor} onChange={setFrameColor} />
            <ColorField label="Accent" value={accent} onChange={setAccent} />
            <SliderField label="Padding" value={paddingPct} min={0} max={25} onChange={setPaddingPct} display={`${paddingPct}%`} />
            <SliderField label="Corner radius" value={radiusPct} min={0} max={15} onChange={setRadiusPct} display={`${radiusPct}%`} />
          </div>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={shadow} onChange={(e) => setShadow(e.target.checked)} className="h-4 w-4 accent-[var(--primary)]" />
            Drop shadow
          </label>
          <FormatSelect value={format} onChange={(v) => setFormat(v as OutFormat)} />
        </div>
      }
      action={{ label: "Create mockup", disabled: !img, busy, onClick: process }}
      progress={progress} result={result} onReset={reset}
    />
  );
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  const rr = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}
