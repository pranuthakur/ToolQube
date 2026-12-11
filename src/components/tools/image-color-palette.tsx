"use client";

import { useCallback, useEffect, useState } from "react";
import { Check, Copy, Eraser } from "lucide-react";
import { UploadZone } from "@/components/upload-zone";
import { toast } from "@/lib/toast";
import { IMG_ALL_ACCEPT } from "@/lib/utils";
import { loadImageFile, revokeImg, type ImgFile } from "./image-utils";
import { SectionLabel } from "./shared";

type Color = { hex: string; rgb: string; count: number };

async function extract(img: ImgFile, wanted: number): Promise<Color[]> {
  const image = new Image(); image.src = img.url; await image.decode();
  const canvas = document.createElement("canvas");
  const scale = Math.min(1, 160 / Math.max(img.w, img.h));
  canvas.width = Math.max(1, Math.round(img.w * scale)); canvas.height = Math.max(1, Math.round(img.h * scale));
  const ctx = canvas.getContext("2d"); if (!ctx) return [];
  ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
  const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
  const bins = new Map<string, { r: number; g: number; b: number; count: number }>();
  for (let i = 0; i < data.length; i += 16) {
    const a = data[i + 3]; if (a < 32) continue;
    const r = Math.round(data[i] / 16) * 16, g = Math.round(data[i + 1] / 16) * 16, b = Math.round(data[i + 2] / 16) * 16;
    const key = `${r},${g},${b}`; const old = bins.get(key);
    if (old) { old.count++; old.r += data[i]; old.g += data[i + 1]; old.b += data[i + 2]; }
    else bins.set(key, { r: data[i], g: data[i + 1], b: data[i + 2], count: 1 });
  }
  return [...bins.values()].sort((a, b) => b.count - a.count).slice(0, wanted).map((c) => {
    const r = Math.round(c.r / c.count), g = Math.round(c.g / c.count), b = Math.round(c.b / c.count);
    return { hex: `#${[r, g, b].map((v) => v.toString(16).padStart(2, "0")).join("")}`.toUpperCase(), rgb: `rgb(${r}, ${g}, ${b})`, count: c.count };
  });
}

export function ImageColorPaletteTool() {
  const [img, setImg] = useState<ImgFile | null>(null); const [colors, setColors] = useState<Color[]>([]); const [count, setCount] = useState(6); const [copied, setCopied] = useState("");
  const pick = useCallback(async (files: File[]) => { const f = files[0]; if (!f) return; const next = await loadImageFile(f); if (!next) { toast("⚠ That image could not be read."); return; } revokeImg(img); setImg(next); }, [img]);
  useEffect(() => { if (img) void extract(img, count).then(setColors).catch(() => setColors([])); }, [img, count]);
  const copy = async (value: string, key: string) => { try { await navigator.clipboard.writeText(value); setCopied(key); toast("📋 Copied to clipboard."); setTimeout(() => setCopied(""), 1200); } catch { toast("⚠ Clipboard is unavailable."); } };
  const clear = () => { revokeImg(img); setImg(null); setColors([]); };
  return <div className="space-y-6">
    {!img ? <UploadZone accept={IMG_ALL_ACCEPT} multiple={false} onFiles={(f) => void pick(f)} title="Drop an image here" subtitle="JPG, PNG or WebP — transparent pixels are ignored" /> : <>
      <div className="card flex flex-wrap items-center gap-4 p-4"><img src={img.url} alt={img.name} className="h-20 w-20 rounded-lg object-cover" /><div className="min-w-0 flex-1"><p className="truncate font-semibold">{img.name}</p><p className="text-xs text-[var(--muted)]">{img.w} × {img.h} · palette extracted locally</p></div><label className="label-mono">Colors <select className="input ml-2 py-2" value={count} onChange={(e) => setCount(+e.target.value)}>{[3, 4, 5, 6, 8, 10, 12].map((n) => <option key={n}>{n}</option>)}</select></label><button className="btn btn-ghost px-3 py-2 text-xs" onClick={clear}><Eraser size={14} /> Clear</button></div>
      <div className="card space-y-4 p-5"><div className="flex flex-wrap items-center gap-3"><SectionLabel>Dominant colors</SectionLabel><button className="btn btn-soft ml-auto px-3 py-2 text-xs" onClick={() => void copy(colors.map((c) => `${c.hex} ${c.rgb}`).join("\n"), "all")}><Copy size={14} /> {copied === "all" ? "Copied" : "Copy palette"}</button></div><div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{colors.map((c) => <div key={c.hex} className="overflow-hidden rounded-xl border border-[var(--line)]"><div className="h-20" style={{ backgroundColor: c.hex }} /><div className="flex items-center justify-between gap-2 p-3"><div><p className="font-mono text-sm font-semibold">{c.hex}</p><p className="font-mono text-xs text-[var(--muted)]">{c.rgb}</p></div><button className="btn btn-ghost px-2 py-2" aria-label={`Copy ${c.hex}`} onClick={() => void copy(`${c.hex} ${c.rgb}`, c.hex)}>{copied === c.hex ? <Check size={14} /> : <Copy size={14} />}</button></div></div>)}</div><p className="text-xs text-[var(--muted)]">Colors are calculated from visible pixels using local canvas sampling. Results are representative, not a color-management proof.</p></div>
    </>}
  </div>;
}
