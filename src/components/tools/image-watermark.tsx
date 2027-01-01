"use client";

import { ImageFacts, JpegHint } from "./image-guidance";

import { InputGuidance } from "./media-guidance";

import { useState, useCallback, useEffect, useRef } from "react";
import { UploadCloud, AlertTriangle } from "lucide-react";
import { toast } from "@/lib/toast";
import { cn, fmtSize, baseName } from "@/lib/utils";
import { UploadZone } from "@/components/upload-zone";
import { ResultCard } from "@/components/result-card";
import { ProcessingProgress } from "@/components/processing-progress";
import { SectionLabel, useProcessor } from "./shared";
import {
  loadImageFile, revokeImg, canvasToBlob, MIME_EXT,
  type ImgFile, type OutFormat,
} from "./image-utils";

const IMG_ACCEPT = {
  "image/jpeg": [".jpg", ".jpeg"],
  "image/png": [".png"],
  "image/webp": [".webp"],
};

const POSITIONS: Record<string, [number, number]> = {
  "top-left": [0.08, 0.08], "top-center": [0.5, 0.08], "top-right": [0.92, 0.08],
  "center-left": [0.08, 0.5], "center": [0.5, 0.5], "center-right": [0.92, 0.5],
  "bottom-left": [0.08, 0.92], "bottom-center": [0.5, 0.92], "bottom-right": [0.92, 0.92],
};

const FONTS = [
  { key: "sans", label: "Sans-serif", css: "Arial, Helvetica, sans-serif" },
  { key: "serif", label: "Serif", css: "Georgia, 'Times New Roman', serif" },
  { key: "mono", label: "Monospace", css: "'Courier New', monospace" },
  { key: "script", label: "Script", css: "'Brush Script MT', 'Segoe Script', cursive" },
];

const MAX_PREVIEW = 760;

interface WmState {
  kind: "text" | "image";
  text: string;
  font: string;
  color: string;
  logo: { url: string; img: HTMLImageElement; w: number; h: number } | null;
  pos: string;          // preset key or "custom"
  x: number;            // 0..1 center position (custom)
  y: number;
  sizePct: number;      // % of image width
  opacity: number;      // 0..1
  rotation: number;     // degrees
}

const DEFAULT_WM: WmState = {
  kind: "text", text: "Sample Watermark", font: "sans", color: "#b85432",
  logo: null, pos: "center", x: 0.5, y: 0.5, sizePct: 18, opacity: 0.5, rotation: -30,
};

function anchorOf(wm: WmState): [number, number] {
  if (wm.pos === "custom") return [wm.x, wm.y];
  return POSITIONS[wm.pos] ?? [0.5, 0.5];
}

/** Draw base image + watermark onto ctx at ctx.canvas size. */
function drawComposite(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  wm: WmState,
  outMime: string
) {
  const W = ctx.canvas.width, H = ctx.canvas.height;
  if (outMime === "image/jpeg") {
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, W, H);
  }
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(img, 0, 0, W, H);

  const [ax, ay] = anchorOf(wm);
  const cx = ax * W, cy = ay * H;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate((wm.rotation * Math.PI) / 180);
  ctx.globalAlpha = wm.opacity;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";

  if (wm.kind === "text") {
    const font = FONTS.find((f) => f.key === wm.font) ?? FONTS[0];
    const size = Math.max(8, (wm.sizePct / 100) * W);
    ctx.font = `bold ${size}px ${font.css}`;
    ctx.fillStyle = wm.color;
    ctx.fillText(wm.text || "Watermark", 0, 0);
  } else if (wm.logo) {
    const lw = (wm.sizePct / 100) * W;
    const lh = lw * (wm.logo.h / wm.logo.w);
    ctx.drawImage(wm.logo.img, -lw / 2, -lh / 2, lw, lh);
  }
  ctx.restore();
}

export function ImgWatermarkTool() {
  const [img, setImg] = useState<ImgFile | null>(null);
  const [imgEl, setImgEl] = useState<HTMLImageElement | null>(null);
  const [wm, setWm] = useState<WmState>(DEFAULT_WM);
  const [format, setFormat] = useState<OutFormat>("original");
  const [quality, setQuality] = useState("80");
  const previewRef = useRef<HTMLCanvasElement>(null);
  const { progress, result, setResult, busy, run, reset } = useProcessor();

  const pickImage = useCallback(async (files: File[]) => {
    const f = files.find((x) => /^image\/(jpe?g|png|webp)$/.test(x.type) || /\.(jpe?g|png|webp)$/i.test(x.name));
    if (!f) { toast("⚠ Please drop a JPG, PNG or WebP image."); return; }
    const im = await loadImageFile(f);
    if (!im) { toast("⚠ That file couldn't be read as an image."); return; }
    revokeImg(img);
    const el = new Image();
    el.src = im.url;
    await el.decode();
    setImgEl(el);
    setImg(im);
    setResult(null);
  }, [img, setResult]);

  const pickLogo = useCallback(async (files: File[]) => {
    const f = files[0];
    if (!f) return;
    const url = URL.createObjectURL(f);
    const el = new Image();
    try {
      el.src = url;
      await el.decode();
      setWm((w) => ({
        ...w, kind: "image",
        logo: { url, img: el, w: el.naturalWidth, h: el.naturalHeight },
      }));
    } catch {
      URL.revokeObjectURL(url);
      toast("⚠ That logo couldn't be read as an image.");
    }
  }, []);

  // revoke logo object URL on change/unmount
  const logoUrl = wm.logo?.url;
  useEffect(() => () => { if (logoUrl) URL.revokeObjectURL(logoUrl); }, [logoUrl]);

  // live preview render (downscaled)
  useEffect(() => {
    const c = previewRef.current;
    if (!c || !imgEl || !img) return;
    const scale = Math.min(1, MAX_PREVIEW / img.w);
    c.width = Math.max(1, Math.round(img.w * scale));
    c.height = Math.max(1, Math.round(img.h * scale));
    const ctx = c.getContext("2d");
    if (!ctx) return;
    // scale watermark params are proportional to width — works at any size
    drawComposite(ctx, imgEl, wm, img.type || "image/png");
  }, [img, imgEl, wm]);

  const wmReady = wm.kind === "text" ? wm.text.trim().length > 0 : !!wm.logo;

  const process = () => run(async (setP) => {
    if (!imgEl || !img) return;
    setP(30, "Rendering watermark…");
    const mime = format === "original" ? (img.type || "image/png") : `image/${format}`;
    const c = document.createElement("canvas");
    c.width = img.w; c.height = img.h;
    const ctx = c.getContext("2d");
    if (!ctx) throw new Error("Canvas is not available.");
    drawComposite(ctx, imgEl, wm, mime);
    setP(80, "Encoding…");
    const q = mime === "image/png" ? undefined : parseInt(quality, 10) / 100;
    const blob = await canvasToBlob(c, mime, q);
    const ext = MIME_EXT[mime] ?? "png";
    const saved = img.size - blob.size;
    const pct = img.size ? Math.round((saved / img.size) * 100) : 0;
    setResult({
      blob,
      name: `${baseName(img.name)}_watermarked.${ext}`,
      meta: `${fmtSize(img.size)} → ${fmtSize(blob.size)}${pct !== 0 ? ` (${pct > 0 ? "−" + pct + "%" : "+" + Math.abs(pct) + "%"})` : ""}`,
    });
  });

  const set = (patch: Partial<WmState>) => setWm((w) => ({ ...w, ...patch }));

  return (
    <div className="space-y-6">
      {!img ? (
        <UploadZone
          accept={IMG_ACCEPT}
          multiple={false}
          onFiles={(fs) => void pickImage(fs)}
          title="Drop an image here"
          subtitle="JPG, PNG or WebP — watermark is applied locally"
        />
      ) : (
        <>
          <div className="grid gap-4 lg:grid-cols-[1fr_320px]">
            {/* preview */}
            <div className="card flex items-center justify-center overflow-auto bg-[var(--surface)] p-4">
              <canvas ref={previewRef} className="max-h-[520px] max-w-full rounded-lg shadow-sm" aria-label="Watermark preview" />
            </div>
            {/* controls */}
            <div className="card space-y-4 p-5">
              <div>
                <ImageFacts img={img} />
                <SectionLabel>Watermark type</SectionLabel>
                <div className="flex gap-2">
                  {([["text", "Text"], ["image", "Logo image"]] as const).map(([k, l]) => (
                    <button
                      key={k}
                      type="button"
                      onClick={() => set({ kind: k })}
                      className={cn("btn flex-1 px-3 py-2 text-xs", wm.kind === k ? "btn-primary" : "btn-soft")}
                    >
                      {l}
                    </button>
                  ))}
                </div>
              </div>

              {wm.kind === "text" ? (
                <>
                  <div>
                    <SectionLabel>Text</SectionLabel>
                    <input
                      className="input w-full"
                      value={wm.text}
                      onChange={(e) => set({ text: e.target.value })}
                      aria-label="Watermark text"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <SectionLabel>Font</SectionLabel>
                      <select
                        className="input w-full"
                        value={wm.font}
                        onChange={(e) => set({ font: e.target.value })}
                        aria-label="Watermark font"
                      >
                        {FONTS.map((f) => <option key={f.key} value={f.key}>{f.label}</option>)}
                      </select>
                    </div>
                    <div>
                      <SectionLabel>Color</SectionLabel>
                      <input
                        type="color"
                        className="input h-10 w-full cursor-pointer p-1"
                        value={wm.color}
                        onChange={(e) => set({ color: e.target.value })}
                        aria-label="Watermark color"
                      />
                    </div>
                  </div>
                </>
              ) : (
                <div>
                  <SectionLabel>Logo image</SectionLabel>
                  {wm.logo ? (
                    <div className="flex items-center gap-3">
                      <img src={wm.logo.url} alt="logo" className="h-12 max-w-24 rounded border border-[var(--line)] object-contain" />
                      <button type="button" className="btn btn-ghost px-3 py-1.5 text-xs" onClick={() => setWm((w) => ({ ...w, logo: null }))}>
                        Remove
                      </button>
                    </div>
                  ) : (
                    <UploadZone
                      accept={IMG_ACCEPT}
                      multiple={false}
                      onFiles={(fs) => void pickLogo(fs)}
                      title="Upload logo"
                      subtitle="PNG with transparency works best"
                      compact
                    />
                  )}
                </div>
              )}

              <div>
                <SectionLabel>Position</SectionLabel>
                <div className="grid grid-cols-3 gap-1.5">
                  {Object.keys(POSITIONS).map((k) => (
                    <button
                      key={k}
                      type="button"
                      onClick={() => set({ pos: k })}
                      aria-label={`Position ${k}`}
                      className={cn(
                        "grid h-8 w-full place-items-center rounded-lg border text-[10px] transition-colors",
                        wm.pos === k
                          ? "border-[var(--primary)] bg-[rgba(var(--primary-rgb),0.12)] text-[var(--primary)]"
                          : "border-[var(--line)] text-[var(--muted)] hover:border-[var(--primary)]"
                      )}
                    >
                      {k.replace("-", " ")}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => set({ pos: "custom" })}
                  className={cn("btn mt-2 w-full px-3 py-1.5 text-xs", wm.pos === "custom" ? "btn-primary" : "btn-ghost")}
                >
                  Custom position ({Math.round(wm.x * 100)}%, {Math.round(wm.y * 100)}%)
                </button>
                {wm.pos === "custom" && (
                  <div className="mt-3 space-y-2">
                    <div>
                      <SectionLabel>Horizontal {Math.round(wm.x * 100)}%</SectionLabel>
                      <input type="range" min={0} max={100} value={Math.round(wm.x * 100)} onChange={(e) => set({ x: +e.target.value / 100 })} className="w-full accent-[var(--primary)]" aria-label="Watermark X" />
                    </div>
                    <div>
                      <SectionLabel>Vertical {Math.round(wm.y * 100)}%</SectionLabel>
                      <input type="range" min={0} max={100} value={Math.round(wm.y * 100)} onChange={(e) => set({ y: +e.target.value / 100 })} className="w-full accent-[var(--primary)]" aria-label="Watermark Y" />
                    </div>
                  </div>
                )}
              </div>

              <div className="space-y-3">
                <div>
                  <SectionLabel>Size {wm.sizePct}% of width</SectionLabel>
                  <input type="range" min={4} max={60} value={wm.sizePct} onChange={(e) => set({ sizePct: +e.target.value })} className="w-full accent-[var(--primary)]" aria-label="Watermark size" />
                </div>
                <div>
                  <SectionLabel>Opacity {Math.round(wm.opacity * 100)}%</SectionLabel>
                  <input type="range" min={5} max={100} value={Math.round(wm.opacity * 100)} onChange={(e) => set({ opacity: +e.target.value / 100 })} className="w-full accent-[var(--primary)]" aria-label="Watermark opacity" />
                </div>
                <div>
                  <SectionLabel>Rotation {wm.rotation}°</SectionLabel>
                  <input type="range" min={-180} max={180} value={wm.rotation} onChange={(e) => set({ rotation: +e.target.value })} className="w-full accent-[var(--primary)]" aria-label="Watermark rotation" />
                </div>
              </div>

              <div className="flex items-start gap-2 rounded-lg bg-[rgba(var(--primary-rgb),0.08)] p-3 text-xs text-[var(--muted)]">
                <AlertTriangle size={14} className="mt-0.5 shrink-0 text-[var(--primary)]" />
                PNG and WebP keep transparency; JPG flattens onto white.
              </div>
            </div>
          </div>

          <div className="card flex flex-wrap items-end gap-4 p-5">
            <div>
              <SectionLabel>Output format</SectionLabel>
              {format === "jpeg" && img.type !== "image/jpeg" && <JpegHint />}
              <select className="input" value={format} onChange={(e) => setFormat(e.target.value as OutFormat)} aria-label="Output format">
                <option value="original">Original ({img.type.includes("png") ? "PNG" : img.type.includes("webp") ? "WebP" : "JPG"})</option>
                <option value="jpeg">JPG</option>
                <option value="png">PNG</option>
                <option value="webp">WebP</option>
              </select>
            </div>
            {format !== "png" && (
              <div className="min-w-40 flex-1">
                <SectionLabel>Quality {quality}%</SectionLabel>
                <input type="range" min={10} max={100} value={quality} onChange={(e) => setQuality(e.target.value)} className="w-full accent-[var(--primary)]" aria-label="Quality" />
              </div>
            )}
            <button type="button" className="btn btn-ghost px-4 py-2 text-xs" onClick={() => { revokeImg(img); setImg(null); setImgEl(null); reset(); }}>
              Choose different image
            </button>
          </div>

          <ProcessingProgress pct={progress?.pct ?? null} msg={progress?.msg} />
          {result && <ResultCard blob={result.blob} filename={result.name} meta={result.meta} onReset={() => setResult(null)} />}
          <div>
            {!wmReady && <InputGuidance>{wm.kind === "text" ? "Enter watermark text to continue." : "Choose a logo image to continue."}</InputGuidance>}
            <button className="btn btn-primary px-7 py-3 text-sm" disabled={!wmReady || busy} onClick={process}>
              {busy ? "Processing…" : "Apply watermark"}
            </button>
          </div>
        </>
      )}
    </div>
  );
}
