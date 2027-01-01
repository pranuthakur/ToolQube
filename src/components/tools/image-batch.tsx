"use client";

import { JpegHint } from "./image-guidance";

import { InputGuidance, InlineValidationMessage } from "./media-guidance";

import { useCallback, useEffect, useRef, useState } from "react";
import { ImagePlus, Sparkles } from "lucide-react";
import { ResultCard } from "@/components/result-card";
import { UploadZone } from "@/components/upload-zone";
import { toast } from "@/lib/toast";
import { IMG_ALL_ACCEPT, baseName, fmtSize } from "@/lib/utils";
import { canvasToBlob, loadImageFile, type ImgFile } from "./image-utils";
import { SectionLabel } from "./shared";

type Output = { blob: Blob; filename: string; meta: string; original: File };
type Format = "png" | "jpeg" | "webp";
const MAX_PIXELS = 12_000_000;
const MIME: Record<Format, string> = { png: "image/png", jpeg: "image/jpeg", webp: "image/webp" };

function useImageSource() {
  const [image, setImage] = useState<ImgFile | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [result, setResult] = useState<Output | null>(null);
  const current = useRef("");
  const owned = useRef(new Set<string>());
  const generation = useRef(0);
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      generation.current++;
      for (const url of owned.current) URL.revokeObjectURL(url);
      owned.current.clear();
      current.current = "";
    };
  }, []);
  const choose = useCallback(async (files: File[]) => {
    const next = files[0];
    if (!next) return;
    if (next.size > 100 * 1024 * 1024) { toast("Choose an image smaller than 100 MB."); return; }
    const id = ++generation.current;
    const decoded = await loadImageFile(next);
    if (!decoded) { toast("That image could not be decoded."); return; }
    if (decoded.w * decoded.h > 40_000_000) { URL.revokeObjectURL(decoded.url); toast("This image exceeds the safe 40-megapixel limit."); return; }
    if (!alive.current || generation.current !== id) { URL.revokeObjectURL(decoded.url); return; }
    if (current.current && owned.current.delete(current.current)) URL.revokeObjectURL(current.current);
    owned.current.add(decoded.url);
    current.current = decoded.url;
    setImage(decoded);
    setFile(next);
    setResult(null);
  }, []);
  const reset = useCallback(() => {
    generation.current++;
    if (current.current && owned.current.delete(current.current)) URL.revokeObjectURL(current.current);
    current.current = "";
    setImage(null); setFile(null); setResult(null);
  }, []);
  return { image, file, result, setResult, choose, reset };
}

function loadElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("The image preview could not be decoded."));
    img.src = src;
  });
}

function newCanvas(width: number, height: number) {
  if (width < 1 || height < 1 || width * height > MAX_PIXELS) throw new Error("The output exceeds the safe 12-megapixel processing limit. Reduce the scale or use a smaller image.");
  const canvas = document.createElement("canvas");
  canvas.width = width; canvas.height = height;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new Error("Canvas processing is unavailable in this browser.");
  return { canvas, ctx };
}

async function makeOutput(canvas: HTMLCanvasElement, format: Format, file: File, meta: string) {
  let exportCanvas = canvas;
  if (format === "jpeg") {
    exportCanvas = document.createElement("canvas");
    exportCanvas.width = canvas.width; exportCanvas.height = canvas.height;
    const ctx = exportCanvas.getContext("2d");
    if (!ctx) throw new Error("Canvas processing is unavailable in this browser.");
    ctx.fillStyle = "#ffffff"; ctx.fillRect(0, 0, canvas.width, canvas.height); ctx.drawImage(canvas, 0, 0);
  }
  const blob = await canvasToBlob(exportCanvas, MIME[format], format === "jpeg" ? 0.92 : undefined);
  return { blob, filename: baseName(file.name) + "_toolqube." + (format === "jpeg" ? "jpg" : format), meta: meta + " · " + fmtSize(blob.size), original: file };
}

function OutputPreview({ result }: { result: Output }) {
  const [url, setUrl] = useState("");
  useEffect(() => {
    const next = URL.createObjectURL(result.blob); setUrl(next);
    return () => URL.revokeObjectURL(next);
  }, [result.blob]);
  return <div className="card space-y-3 p-4"><SectionLabel>Processed output preview</SectionLabel>{url&&<img src={url} alt="Processed image output" className="mx-auto max-h-[48vh] max-w-full object-contain"/>}</div>;
}

function OutputControls({ result }: { result: Output }) {
  return <><OutputPreview result={result}/><ResultCard blob={result.blob} filename={result.filename} meta={result.meta} original={result.original}/></>;
}

function ImageFrame({ image, onReplace }: { image: ImgFile; onReplace: (files: File[]) => void }) {
  return <div className="card space-y-3 p-4"><div className="flex flex-wrap items-center gap-3"><div className="min-w-0 flex-1"><p className="truncate text-sm font-semibold">{image.name}</p><p className="text-xs text-[var(--muted)]">{image.w} × {image.h} px · {fmtSize(image.size)}</p></div><label className="btn btn-soft cursor-pointer px-3 py-2 text-xs"><ImagePlus size={14}/> Replace image<input className="sr-only" type="file" accept="image/jpeg,image/png,image/webp" onChange={(e)=>{if(e.currentTarget.files)onReplace(Array.from(e.currentTarget.files));e.currentTarget.value="";}}/></label></div><img src={image.url} alt="Uploaded source" className="mx-auto max-h-[48vh] max-w-full object-contain"/></div>;
}

function FormatPicker({ value, onChange, formats = ["png", "jpeg", "webp"] }: { value: Format; onChange: (format: Format) => void; formats?: Format[] }) {
  return <div className="grid min-w-0 gap-1"><label className="label-mono flex items-center gap-3">Output<select aria-label="Output format" className="input py-2" value={value} onChange={(e)=>onChange(e.target.value as Format)}>{formats.map((f)=><option key={f} value={f}>{f === "jpeg" ? "JPG" : f.toUpperCase()}</option>)}</select></label>{value === "jpeg" && <JpegHint white />}</div>;
}

export function ImageUpscalerTool() {
  const source = useImageSource();
  const [scale, setScale] = useState("2");
  const [method, setMethod] = useState("bicubic");
  const [format, setFormat] = useState<Format>("png");
  const [busy, setBusy] = useState(false);
  const outputWidth = Math.round((source.image?.w ?? 0) * Number(scale));
  const outputHeight = Math.round((source.image?.h ?? 0) * Number(scale));
  const tooLarge = outputWidth * outputHeight > MAX_PIXELS;
  const build = async () => {
    if (!source.image || !source.file) return;
    const factor = Number(scale), width = Math.round(source.image.w * factor), height = Math.round(source.image.h * factor);
    if (!Number.isFinite(factor) || factor < 1 || factor > 4 || width * height > MAX_PIXELS) { toast("The chosen scale exceeds the safe output size. Choose a lower scale."); return; }
    setBusy(true);
    try {
      await new Promise((resolve) => requestAnimationFrame(() => resolve(undefined)));
      const image = await loadElement(source.image.url), { canvas, ctx } = newCanvas(width, height);
      ctx.imageSmoothingEnabled = method !== "nearest";
      ctx.imageSmoothingQuality = method === "bilinear" ? "low" : "high";
      ctx.drawImage(image, 0, 0, width, height);
      source.setResult(await makeOutput(canvas, format, source.file, source.image.w + " × " + source.image.h + " → " + width + " × " + height + " px · conventional " + method + " interpolation (not AI super-resolution)"));
    } catch (error) { toast(error instanceof Error ? error.message : "Could not enlarge this image."); }
    finally { setBusy(false); }
  };
  return <div className="space-y-5">{!source.image ? <UploadZone accept={IMG_ALL_ACCEPT} multiple={false} onFiles={(f)=>void source.choose(f)} title="Choose an image to upscale" subtitle="JPG, PNG and WebP · local processing · maximum output 12 megapixels"/> : <><div className="grid gap-4 lg:grid-cols-2"><ImageFrame image={source.image} onReplace={(f)=>void source.choose(f)}/><div className="card space-y-5 p-5"><SectionLabel>Enlarge dimensions</SectionLabel><label className="label-mono block">Scale<select className="input mt-2 w-full" value={scale} onChange={(e)=>setScale(e.target.value)} aria-label="Scale factor" aria-invalid={tooLarge || undefined} aria-describedby={tooLarge ? "scale-error" : undefined}><option value="2">2×</option><option value="4">4×</option><option value="1.5">1.5× custom</option></select></label><InputGuidance>Output: {outputWidth} × {outputHeight} pixels. Enlargement can soften details.</InputGuidance>{tooLarge && <InlineValidationMessage id="scale-error">The output exceeds 12 megapixels. Lower the scale or resize the original first.</InlineValidationMessage>}<label className="label-mono block">Interpolation<select className="input mt-2 w-full" value={method} onChange={(e)=>setMethod(e.target.value)} aria-label="Interpolation method"><option value="nearest">Nearest neighbor</option><option value="bilinear">Bilinear</option><option value="bicubic">High quality browser interpolation</option></select></label><FormatPicker value={format} onChange={setFormat}/><p className="text-xs text-[var(--muted)]">Interpolation increases pixel dimensions; it does not create new scene detail or use an AI model.</p><button className="btn btn-primary w-full justify-center px-4 py-3" disabled={busy || tooLarge} onClick={()=>void build()}>{busy?"Processing…":"Create enlarged image"}</button></div></div><button className="btn btn-ghost px-3 py-2 text-xs" onClick={source.reset}>Start over</button>{source.result&&<OutputControls result={source.result}/>}</>}</div>;
}

function ConvolutionTool({ denoise }: { denoise: boolean }) {
  const source = useImageSource();
  const [strength, setStrength] = useState(denoise ? 40 : 55);
  const [radius, setRadius] = useState(2);
  const [threshold, setThreshold] = useState(8);
  const [format, setFormat] = useState<Format>("png");
  const [busy, setBusy] = useState(false);
  const label = denoise ? "Image Noise Reducer" : "Image Sharpen";
  const process = async () => {
    if (!source.image || !source.file) return;
    if (source.image.w * source.image.h > 6_000_000) { toast("For responsive processing, this filter is limited to 6 megapixels. Resize the image and try again."); return; }
    setBusy(true);
    try {
      await new Promise((resolve) => requestAnimationFrame(() => resolve(undefined)));
      const img = await loadElement(source.image.url), { canvas, ctx } = newCanvas(source.image.w, source.image.h);
      ctx.drawImage(img, 0, 0);
      const original = ctx.getImageData(0,0,canvas.width,canvas.height), output = ctx.createImageData(canvas.width,canvas.height);
      const src = original.data, dst = output.data, w = canvas.width, h = canvas.height;
      if (denoise) {
        const amount = strength / 100;
        for (let y=0;y<h;y++) for(let x=0;x<w;x++) {
          const p=(y*w+x)*4; let r=0,g=0,b=0,weightSum=0;
          for(let dy=-1;dy<=1;dy++) for(let dx=-1;dx<=1;dx++) {
            const nx=Math.min(w-1,Math.max(0,x+dx)),ny=Math.min(h-1,Math.max(0,y+dy)),q=(ny*w+nx)*4;
            const delta=Math.abs(src[q]-src[p])+Math.abs(src[q+1]-src[p+1])+Math.abs(src[q+2]-src[p+2]);
            const weight=(dx===0&&dy===0?2:1)*Math.exp(-delta/(35+amount*180));
            r+=src[q]*weight;g+=src[q+1]*weight;b+=src[q+2]*weight;weightSum+=weight;
          }
          dst[p]=src[p]*(1-amount)+(r/weightSum)*amount;dst[p+1]=src[p+1]*(1-amount)+(g/weightSum)*amount;dst[p+2]=src[p+2]*(1-amount)+(b/weightSum)*amount;dst[p+3]=src[p+3];
        }
      } else {
        const blur = document.createElement("canvas"); blur.width=w;blur.height=h;
        const bctx=blur.getContext("2d",{willReadFrequently:true});if(!bctx)throw new Error("Canvas processing is unavailable.");
        bctx.filter="blur("+radius+"px)";bctx.drawImage(img,0,0);bctx.filter="none";
        const soft=bctx.getImageData(0,0,w,h).data, amount=strength/100*2;
        for(let p=0;p<src.length;p+=4){for(let c=0;c<3;c++){const diff=src[p+c]-soft[p+c];dst[p+c]=Math.abs(diff)<threshold?src[p+c]:Math.max(0,Math.min(255,src[p+c]+diff*amount));}dst[p+3]=src[p+3];}
      }
      ctx.putImageData(output,0,0);
      source.setResult(await makeOutput(canvas,format,source.file,(denoise?"Edge-aware spatial denoising":"Unsharp-mask sharpening")+" · strength "+strength+"% · alpha preserved"));
    } catch(error){toast(error instanceof Error?error.message:"Image processing failed.");}
    finally{setBusy(false);}
  };
  return <div className="space-y-5">{!source.image?<UploadZone accept={IMG_ALL_ACCEPT} multiple={false} onFiles={(f)=>void source.choose(f)} title={"Choose an image for "+label.toLowerCase()} subtitle="JPG, PNG and WebP · local conventional image processing · up to 6 megapixels"/>:<><div className="grid gap-4 lg:grid-cols-2"><ImageFrame image={source.image} onReplace={(f)=>void source.choose(f)}/><div className="card space-y-5 p-5">{source.image.w * source.image.h > 6_000_000 && <InlineValidationMessage>Resize the image to 6 megapixels or less first.</InlineValidationMessage>}<SectionLabel>{denoise?"Edge-aware noise reduction":"Sharpen details"}</SectionLabel><label className="label-mono block">Strength: {strength}%<input className="mt-3 w-full" type="range" min="0" max={denoise?80:100} value={strength} onChange={(e)=>setStrength(+e.target.value)} aria-label="Strength"/></label>{denoise?<p className="text-xs text-[var(--muted)]">A local edge-aware spatial filter smooths similar neighboring colors. It is conventional processing, not AI restoration.</p>:<><label className="label-mono block">Radius: {radius} px<input className="mt-3 w-full" type="range" min="1" max="5" value={radius} onChange={(e)=>setRadius(+e.target.value)} aria-label="Radius"/></label><label className="label-mono block">Noise threshold: {threshold}<input className="mt-3 w-full" type="range" min="0" max="40" value={threshold} onChange={(e)=>setThreshold(+e.target.value)} aria-label="Threshold"/></label></>}<FormatPicker value={format} onChange={setFormat}/><p className="text-xs text-[var(--muted)]">{format !== "jpeg" && "Source alpha is preserved."} Processing is capped at 6 megapixels.</p><button className="btn btn-primary w-full justify-center px-4 py-3" disabled={busy || source.image.w * source.image.h > 6_000_000} onClick={()=>void process()}>{busy?"Processing…":denoise?"Reduce noise":"Sharpen image"}</button></div></div><button className="btn btn-ghost px-3 py-2 text-xs" onClick={source.reset}>Start over</button>{source.result&&<OutputControls result={source.result}/>}</>}</div>;
}

export function ImageSharpenTool(){return <ConvolutionTool denoise={false}/>;}
export function ImageNoiseReducerTool(){return <ConvolutionTool denoise/>;}

function colorRgb(hex:string){const value=hex.replace("#","");return [parseInt(value.slice(0,2),16),parseInt(value.slice(2,4),16),parseInt(value.slice(4,6),16)];}
function samplePixel(image:ImgFile,event:React.MouseEvent<HTMLImageElement>,set:(color:string)=>void){
  const rect=event.currentTarget.getBoundingClientRect(),x=Math.max(0,Math.min(image.w-1,Math.floor((event.clientX-rect.left)/rect.width*image.w))),y=Math.max(0,Math.min(image.h-1,Math.floor((event.clientY-rect.top)/rect.height*image.h)));
  const canvas=document.createElement("canvas");canvas.width=image.w;canvas.height=image.h;const ctx=canvas.getContext("2d");if(!ctx)return;
  const img=event.currentTarget;ctx.drawImage(img,0,0);const p=ctx.getImageData(x,y,1,1).data;set("#"+[p[0],p[1],p[2]].map(v=>v.toString(16).padStart(2,"0")).join(""));
}

function ColorAdjustTool({ remover }: { remover:boolean }){
  const source=useImageSource();const [target,setTarget]=useState("#ffffff"),[replacement,setReplacement]=useState("#ffffff"),[tolerance,setTolerance]=useState(28),[softness,setSoftness]=useState(0),[format,setFormat]=useState<Format>("png"),[busy,setBusy]=useState(false);
  const process=async()=>{
    if(!source.image||!source.file)return;
    if(source.image.w*source.image.h>MAX_PIXELS){toast("This operation is limited to 12 megapixels. Resize the image and try again.");return;}
    setBusy(true);
    try{
      const img=await loadElement(source.image.url),{canvas,ctx}=newCanvas(source.image.w,source.image.h);ctx.drawImage(img,0,0);const data=ctx.getImageData(0,0,canvas.width,canvas.height),d=data.data,t=colorRgb(target),r=colorRgb(replacement),limit=tolerance*4;
      for(let p=0;p<d.length;p+=4){if(d[p+3]===0)continue;const dist=Math.sqrt((d[p]-t[0])**2+(d[p+1]-t[1])**2+(d[p+2]-t[2])**2);if(dist>limit+softness)continue;const mix=softness?Math.max(0,Math.min(1,(limit+softness-dist)/softness)):1;if(remover)d[p+3]=Math.round(d[p+3]*(1-mix));else{for(let c=0;c<3;c++)d[p+c]=Math.round(d[p+c]*(1-mix)+r[c]*mix);}}
      ctx.putImageData(data,0,0);source.setResult(await makeOutput(canvas,format,source.file,(remover?"Color-based transparent background removal":"Color replacement")+" · sampled "+target.toUpperCase()+" · tolerance "+tolerance+" · alpha preserved"));
    }catch(error){toast(error instanceof Error?error.message:"Could not process the image.");}finally{setBusy(false);}
  };
  return <div className="space-y-5">{!source.image?<UploadZone accept={IMG_ALL_ACCEPT} multiple={false} onFiles={(f)=>void source.choose(f)} title={remover?"Choose an image with a solid background":"Choose an image with a color to replace"} subtitle="JPG, PNG and WebP · click the preview to sample a source color · processed locally"/>:<><div className="grid gap-4 lg:grid-cols-2"><div className="card space-y-3 p-4"><SectionLabel>{remover?"Click the image to sample background":"Click the image to sample source color"}</SectionLabel><img src={source.image.url} alt="Click to sample a source color" onClick={(e)=>samplePixel(source.image!,e,setTarget)} className="mx-auto max-h-[48vh] max-w-full cursor-crosshair object-contain"/><p className="text-xs text-[var(--muted)]">{source.image.w} × {source.image.h} px · {fmtSize(source.image.size)}</p></div><div className="card space-y-4 p-5">{source.image.w * source.image.h > MAX_PIXELS && <InlineValidationMessage>Resize the image to 12 megapixels or less first.</InlineValidationMessage>}<SectionLabel>{remover?"Background color matching":"Source and replacement colors"}</SectionLabel><label className="label-mono flex items-center justify-between gap-3">Source color<input aria-label="Source color" type="color" value={target} onChange={(e)=>setTarget(e.target.value)} className="h-10 w-16 cursor-pointer rounded"/></label>{!remover&&<label className="label-mono flex items-center justify-between gap-3">Replacement color<input aria-label="Replacement color" type="color" value={replacement} onChange={(e)=>setReplacement(e.target.value)} className="h-10 w-16 cursor-pointer rounded"/></label>}<label className="label-mono block">Tolerance: {tolerance}<input aria-label="Tolerance" type="range" min="0" max="100" value={tolerance} onChange={(e)=>setTolerance(+e.target.value)} className="mt-3 w-full"/></label><label className="label-mono block">{remover?"Edge softness":"Soft transition"}: {softness}<input aria-label="Softness" type="range" min="0" max="120" value={softness} onChange={(e)=>setSoftness(+e.target.value)} className="mt-3 w-full"/></label><FormatPicker value={format} onChange={setFormat} formats={remover?["png","webp"]:["png","jpeg","webp"]}/>{remover&&<p className="text-xs text-[var(--muted)]">Color matching only: this does not automatically segment complex photographic backgrounds. Use a solid-color or similarly even background for best results.</p>}<button className="btn btn-primary w-full justify-center px-4 py-3" disabled={busy || source.image.w * source.image.h > MAX_PIXELS} onClick={()=>void process()}>{busy?"Processing…":remover?"Remove matching background":"Replace matching color"}</button></div></div><button className="btn btn-ghost px-3 py-2 text-xs" onClick={source.reset}>Start over</button>{source.result&&<OutputControls result={source.result}/>}</>}</div>;
}

export function ImageBackgroundRemoverTool(){return <ColorAdjustTool remover/>;}
export function ImageColorReplacerTool(){return <ColorAdjustTool remover={false}/>;}
