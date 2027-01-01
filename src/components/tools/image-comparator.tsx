"use client";

import { InputGuidance } from "./media-guidance";

import { useEffect, useRef, useState } from "react";
import { GitCompareArrows, ImagePlus } from "lucide-react";
import { ResultCard } from "@/components/result-card";
import { UploadZone } from "@/components/upload-zone";
import { toast } from "@/lib/toast";
import { IMG_ALL_ACCEPT, baseName, fmtSize } from "@/lib/utils";
import { canvasToBlob, loadImageFile, type ImgFile } from "./image-utils";
import { SectionLabel } from "./shared";

type Side = "left" | "right";
type Output = { blob: Blob; filename: string; meta: string };

export function ImageComparatorTool() {
  const [left, setLeft] = useState<ImgFile | null>(null);
  const [right, setRight] = useState<ImgFile | null>(null);
  const owned = useRef(new Set<string>());
  const active = useRef<{ left: ImgFile | null; right: ImgFile | null }>({ left: null, right: null });
  const sequence = useRef({ left: 0, right: 0 });
  const alive = useRef(true);
  const [zoom, setZoom] = useState(100);
  const [layout, setLayout] = useState<"side" | "stack">("side");
  const [mode, setMode] = useState<"normal" | "difference">("normal");
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const drag = useRef<{ x: number; y: number; px: number; py: number } | null>(null);
  const [difference, setDifference] = useState<Output | null>(null);
  const [differenceUrl, setDifferenceUrl] = useState("");

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      sequence.current.left++; sequence.current.right++;
      for (const url of owned.current) URL.revokeObjectURL(url);
      owned.current.clear();
      active.current = { left: null, right: null };
    };
  }, []);
  useEffect(() => {
    if (!difference) { setDifferenceUrl(""); return; }
    const url = URL.createObjectURL(difference.blob); setDifferenceUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [difference]);

  const choose = async (side: Side, files: File[]) => {
    const file = files[0]; if (!file) return;
    if (file.size > 100 * 1024 * 1024) { toast("Choose an image smaller than 100 MB."); return; }
    const id = ++sequence.current[side], decoded = await loadImageFile(file);
    if (!decoded) { toast("That image could not be decoded."); return; }
    if (decoded.w * decoded.h > 40_000_000) { URL.revokeObjectURL(decoded.url); toast("This image exceeds the safe 40-megapixel preview limit."); return; }
    if (!alive.current || sequence.current[side] !== id) { URL.revokeObjectURL(decoded.url); return; }
    const setter = side === "left" ? setLeft : setRight;
    const previous = active.current[side];
    if (previous && owned.current.delete(previous.url)) URL.revokeObjectURL(previous.url);
    active.current[side] = decoded;
    owned.current.add(decoded.url); setter(decoded); setDifference(null); setMode("normal"); setPan({ x: 0, y: 0 });
  };
  const releasePointer = (event: React.PointerEvent<HTMLDivElement>) => {
    if (!drag.current) return;
    setPan({ x: drag.current.px + event.clientX - drag.current.x, y: drag.current.py + event.clientY - drag.current.y });
    drag.current = null;
  };
  const buildDifference = async () => {
    if (!left || !right) return;
    try {
      const width = Math.max(left.w, right.w), height = Math.max(left.h, right.h), scale = Math.min(1, 1200 / width, 1200 / height);
      const w = Math.max(1, Math.round(width * scale)), h = Math.max(1, Math.round(height * scale));
      const canvas = document.createElement("canvas"); canvas.width = w; canvas.height = h;
      const ctx = canvas.getContext("2d", { willReadFrequently: true }); if (!ctx) throw new Error("Canvas processing is unavailable.");
      const a = document.createElement("canvas"), b = document.createElement("canvas"); a.width=b.width=w; a.height=b.height=h;
      const ac=a.getContext("2d",{willReadFrequently:true}),bc=b.getContext("2d",{willReadFrequently:true}); if(!ac||!bc)throw new Error("Canvas processing is unavailable.");
      const [ai,bi]=await Promise.all([new Promise<HTMLImageElement>((resolve,reject)=>{const i=new Image();i.onload=()=>resolve(i);i.onerror=()=>reject(new Error("Could not decode the first image."));i.src=left.url;}),new Promise<HTMLImageElement>((resolve,reject)=>{const i=new Image();i.onload=()=>resolve(i);i.onerror=()=>reject(new Error("Could not decode the second image."));i.src=right.url;})]);
      ac.drawImage(ai,0,0,w,h);bc.drawImage(bi,0,0,w,h);const ad=ac.getImageData(0,0,w,h).data,bd=bc.getImageData(0,0,w,h).data,out=ctx.createImageData(w,h);
      for(let p=0;p<out.data.length;p+=4){out.data[p]=Math.abs(ad[p]-bd[p]);out.data[p+1]=Math.abs(ad[p+1]-bd[p+1]);out.data[p+2]=Math.abs(ad[p+2]-bd[p+2]);out.data[p+3]=255;}
      ctx.putImageData(out,0,0);const blob=await canvasToBlob(canvas,"image/png");setDifference({blob,filename:baseName(left.name)+"_vs_"+baseName(right.name)+"_difference.png",meta:w+" × "+h+" px · per-channel absolute pixel difference"});setMode("difference");
    } catch(error) { toast(error instanceof Error?error.message:"Could not compare these images."); }
  };
  const uploadPanel = (side: Side, image: ImgFile | null) => <div className="card min-w-0 space-y-3 p-4"><div className="flex items-center justify-between gap-3"><SectionLabel>{side === "left" ? "Image A" : "Image B"}</SectionLabel>{image&&<label className="btn btn-soft cursor-pointer px-3 py-2 text-xs"><ImagePlus size={14}/> Replace<input className="sr-only" type="file" accept="image/jpeg,image/png,image/webp" onChange={(e)=>{if(e.currentTarget.files)void choose(side,Array.from(e.currentTarget.files));e.currentTarget.value="";}}/></label>}</div>{image?<><div className="relative flex h-[320px] items-center justify-center overflow-hidden rounded-xl border border-[var(--line)] bg-[var(--elevated)]" onPointerDown={(e)=>{if(e.button!==0)return; e.currentTarget.setPointerCapture(e.pointerId);drag.current={x:e.clientX,y:e.clientY,px:pan.x,py:pan.y};}} onPointerMove={(e)=>{if(drag.current)setPan({x:drag.current.px+e.clientX-drag.current.x,y:drag.current.py+e.clientY-drag.current.y});}} onPointerUp={releasePointer} onPointerCancel={releasePointer} style={{touchAction:"none",cursor:drag.current?"grabbing":"grab"}}><img src={image.url} alt={(side === "left" ? "Image A" : "Image B")+" comparison preview"} draggable={false} className="max-h-full max-w-full select-none object-contain" style={{transform:"translate("+pan.x+"px,"+pan.y+"px) scale("+zoom/100+")",transformOrigin:"center"}}/></div><p className="truncate text-xs text-[var(--muted)]">{image.name} · {image.w} × {image.h} px · {fmtSize(image.size)}</p></>:<UploadZone accept={IMG_ALL_ACCEPT} multiple={false} onFiles={(f)=>void choose(side,f)} title={side === "left" ? "Choose image A" : "Choose image B"} subtitle="JPG, PNG or WebP · stays on this device" compact/>}</div>;

  return <div className="space-y-5"><div className={layout==="side"?"grid gap-4 sm:grid-cols-2":"grid gap-4"}>{uploadPanel("left",left)}{uploadPanel("right",right)}</div>{(!left||!right)&&<InputGuidance>Choose both images to compare them.</InputGuidance>}{left&&right&&<><div className="card flex flex-wrap items-center gap-4 p-4"><label className="label-mono flex min-w-44 flex-1 items-center gap-3">Synchronized zoom: {zoom}%<input aria-label="Synchronized zoom" className="w-full" type="range" min="25" max="300" step="5" value={zoom} onChange={(e)=>setZoom(+e.target.value)}/></label><label className="label-mono">Layout<select aria-label="Comparison layout" className="input ml-2 py-2" value={layout} onChange={(e)=>setLayout(e.target.value as "side"|"stack")}><option value="side">Side by side</option><option value="stack">Stacked</option></select></label><button className="btn btn-soft px-3 py-2 text-xs" onClick={()=>{setMode("normal");setDifference(null);}}>Side-by-side view</button><button className="btn btn-primary px-3 py-2 text-xs" onClick={()=>void buildDifference()}><GitCompareArrows size={14}/> Difference view</button></div>{mode==="difference"&&differenceUrl&&<div className="card space-y-3 p-4"><SectionLabel>Pixel difference (images aligned to the same canvas)</SectionLabel><img src={differenceUrl} alt="Image difference preview" className="mx-auto max-h-[65vh] max-w-full object-contain"/><ResultCard preview={false} blob={difference!.blob} filename={difference!.filename} meta={difference!.meta}/></div>}<p className="text-xs text-[var(--muted)]">Drag either preview to pan both images together. Zoom and pan are synchronized. Difference view scales each image to a shared canvas; it is a visual aid, not a semantic comparison.</p></>}</div>;
}
