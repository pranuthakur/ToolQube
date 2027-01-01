"use client";

import { InputGuidance } from "./media-guidance";

import { captureWidgetCleanup } from "@/lib/pdf-widget-cleanup";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Eraser, FileOutput, Redo2, Undo2 } from "lucide-react";
import { ResultCard } from "@/components/result-card";
import { UploadZone } from "@/components/upload-zone";
import { toast } from "@/lib/toast";
import { PDF_ACCEPT, baseName, fmtSize } from "@/lib/utils";
import { SectionLabel, useProcessor, type PdfFile } from "./shared";
import { Shell } from "./shell";

type PdfInfo = PdfFile & { pages: number; widths: number[]; heights: number[] };
type Rect = { x:number; y:number; w:number; h:number };

async function inspectPdf(file: File): Promise<PdfInfo> {
  const buf=await file.arrayBuffer();
  const { PDFDocument } = await import("@/lib/pdf-doc");
  const { ensurePdfWorker, loadPdfDocument } = await import("@/lib/pdf-view");
  ensurePdfWorker();
  const pdf=await PDFDocument.load(new Uint8Array(buf.slice(0)),{ignoreEncryption:true});
  const doc=await loadPdfDocument(new Uint8Array(buf.slice(0)));
  try{
    const widths=pdf.getPages().map((page)=>page.getWidth()),heights=pdf.getPages().map((page)=>page.getHeight());
    if(doc.numPages!==widths.length)throw new Error("The PDF page structure could not be read consistently.");
    return {id:Date.now(),name:file.name,size:file.size,buf,pages:widths.length,widths,heights};
  }finally{await doc.destroy();}
}

async function renderPdfPage(bytes:ArrayBuffer,pageNumber:number,scale:number):Promise<{canvas:HTMLCanvasElement;url:string}> {
  const { ensurePdfWorker, loadPdfDocument } = await import("@/lib/pdf-view");
  ensurePdfWorker();
  const doc=await loadPdfDocument(new Uint8Array(bytes.slice(0)));
  try{
    const page=await doc.getPage(pageNumber),viewport=page.getViewport({scale});
    const canvas=document.createElement("canvas");canvas.width=Math.ceil(viewport.width);canvas.height=Math.ceil(viewport.height);
    const ctx=canvas.getContext("2d");if(!ctx)throw new Error("PDF preview canvas is unavailable.");
    await page.render({canvasContext:ctx,viewport}).promise;
    return {canvas,url:canvas.toDataURL("image/png")};
  }finally{await doc.destroy();}
}

export function PdfFlattenTool(){
  const [file,setFile]=useState<PdfFile|null>(null),[pages,setPages]=useState(0),[fieldCount,setFieldCount]=useState(0);
  const {progress,result,setResult,busy,run,reset}=useProcessor();
  const addFile=useCallback(async(files:File[])=>{const f=files[0];if(!f)return;try{const info=await inspectPdf(f);const{PDFDocument}=await import("@/lib/pdf-doc");const doc=await PDFDocument.load(new Uint8Array(info.buf.slice(0)),{ignoreEncryption:true,updateMetadata:false});const fields=doc.getForm().getFields().length;setFile({id:info.id,name:info.name,size:info.size,buf:info.buf});setPages(info.pages);setFieldCount(fields);setResult(null);}catch(error){toast(error instanceof Error?error.message:"Could not read this PDF.");}},[setResult]);
  const process=()=>run(async(setP)=>{if(!file)return;const{PDFDocument}=await import("@/lib/pdf-doc");setP(20,"Loading interactive fields…");const doc=await PDFDocument.load(new Uint8Array(file.buf.slice(0)),{ignoreEncryption:true,updateMetadata:false});const form=doc.getForm();const before=form.getFields().length;if(before){const cleanup=captureWidgetCleanup(doc,form.getFields());form.flatten({updateFieldAppearances:true});cleanup();}setP(75,"Saving and verifying…");const bytes=await doc.save();const check=await PDFDocument.load(bytes,{ignoreEncryption:true,updateMetadata:false});const remaining=check.getForm().getFields().length;if(remaining)throw new Error("The output still contains interactive form fields; no result was provided.");setResult({blob:new Blob([bytes as BlobPart],{type:"application/pdf"}),name:baseName(file.name)+"_flattened.pdf",meta:(before?before+" form field(s) flattened":"No AcroForm fields found")+" · "+pages+" pages retained"});});
  const clear=()=>{setFile(null);setPages(0);setFieldCount(0);reset();};
  return <Shell upload={!file?<UploadZone accept={PDF_ACCEPT} multiple={false} onFiles={(f)=>void addFile(f)} title="Choose a PDF to flatten" subtitle="Flatten supported AcroForm fields locally; page annotations remain as-is"/>:<div className="card flex flex-wrap items-center gap-3 p-4"><div className="min-w-0 flex-1"><p className="truncate text-sm font-semibold">{file.name}</p><p className="text-xs text-[var(--muted)]">{fmtSize(file.size)} · {pages} pages · {fieldCount} interactive form fields</p></div><button className="btn btn-ghost px-3 py-2 text-xs" onClick={clear}>Start over</button></div>} preview={file&&<div className="card space-y-3 p-5"><SectionLabel>Flattening coverage</SectionLabel><p className="text-sm">{fieldCount?"Supported AcroForm fields will be flattened to their visible appearance.":"This PDF has no interactive AcroForm fields to flatten."}</p><p className="text-xs text-[var(--muted)]">pdf-lib flattens form fields and keeps page content. It does not flatten comment, highlight, ink, or other standalone annotations; those are preserved as annotations. The output is checked to confirm no AcroForm fields remain.</p></div>} action={{label:"Flatten supported form fields",disabled:!file,busy,onClick:process}} progress={progress} result={result} onReset={clear}/>;
}

const PAGE_SIZES={"A4":[595.28,841.89],Letter:[612,792],A3:[841.89,1190.55]} as const;
type PagePreset=keyof typeof PAGE_SIZES|"custom";

export function PdfPageSizeChangerTool(){
  const [file,setFile]=useState<PdfInfo|null>(null),[preset,setPreset]=useState<PagePreset>("A4"),[orientation,setOrientation]=useState("portrait"),[width,setWidth]=useState(612),[height,setHeight]=useState(792),[fit,setFit]=useState("contain"),[preview,setPreview]=useState("");
  const {progress,result,setResult,busy,run,reset}=useProcessor();
  const outputSize=useMemo(()=>{let size=preset==="custom"?[width,height]:[...PAGE_SIZES[preset]];if(orientation==="landscape")size=[size[1],size[0]];return size;},[preset,width,height,orientation]);
  const addFile=useCallback(async(files:File[])=>{const f=files[0];if(!f)return;try{const info=await inspectPdf(f);setFile(info);setResult(null);const first=await renderPdfPage(info.buf,1,0.45);setPreview(first.url);}catch(error){toast(error instanceof Error?error.message:"Could not read this PDF.");}},[setResult]);
  useEffect(()=>()=>{setPreview("");},[]);
  const process = () => run(async (setP) => {
    if (!file) return;
    const { PDFDocument, degrees } = await import("@/lib/pdf-doc");
    const [w, h] = outputSize;
    if (!Number.isFinite(w) || !Number.isFinite(h) || w < 72 || h < 72 || w > 14400 || h > 14400) {
      throw new Error("Page width and height must be between 72 and 14,400 points.");
    }
    setP(15, "Embedding page content…");
    const source = await PDFDocument.load(file.buf.slice(0));
    const pages = source.getPages();
    const out = await PDFDocument.create();
    const boxes = pages.map((sheet) => {
      if (!sheet.node.Contents()) sheet.pushOperators();
      const { x, y, width, height } = sheet.getCropBox();
      return { left: x, bottom: y, right: x + width, top: y + height };
    });
    const embedded = await out.embedPages(pages, boxes);
    if (embedded.length !== file.pages) throw new Error("The PDF library could not embed every source page.");
    for (const [index, artwork] of embedded.entries()) {
      setP(15 + Math.round(index / embedded.length * 70), "Building page " + (index + 1) + " of " + embedded.length + "…");
      const rotation = ((pages[index].getRotation().angle % 360) + 360) % 360;
      const sideways = rotation === 90 || rotation === 270;
      const visibleWidth = sideways ? artwork.height : artwork.width;
      const visibleHeight = sideways ? artwork.width : artwork.height;
      const factor = Math.min(w / visibleWidth, h / visibleHeight);
      const fittedWidth = fit === "stretch" ? w : visibleWidth * factor;
      const fittedHeight = fit === "stretch" ? h : visibleHeight * factor;
      out.addPage([w, h]).drawPage(artwork, {
        rotate: degrees(-rotation),
        width: sideways ? fittedHeight : fittedWidth,
        height: sideways ? fittedWidth : fittedHeight,
        x: (w - fittedWidth) / 2 + (rotation === 180 || rotation === 270 ? fittedWidth : 0),
        y: (h - fittedHeight) / 2 + (rotation === 90 || rotation === 180 ? fittedHeight : 0),
      });
    }
    setP(90, "Saving and checking the new document…");
    const bytes = await out.save();
    const check = await PDFDocument.load(bytes);
    if (check.getPageCount() !== file.pages) throw new Error("Output verification failed: page count changed.");
    if (check.getPages().some(page => Math.abs(page.getWidth() - w) > 0.1 || Math.abs(page.getHeight() - h) > 0.1)) {
      throw new Error("Output verification failed: page dimensions do not match the chosen size.");
    }
    const previewBuffer = new ArrayBuffer(bytes.byteLength);
    new Uint8Array(previewBuffer).set(bytes);
    const previewPage = await renderPdfPage(previewBuffer, 1, 0.45);
    setPreview(previewPage.url);
    setResult({
      blob: new Blob([bytes as BlobPart], { type: "application/pdf" }),
      name: baseName(file.name) + "_resized.pdf",
      meta: file.pages + " pages · " + w.toFixed(0) + " × " + h.toFixed(0) + " pt · " + fit + " fit",
    });
  });
  const clear=()=>{setFile(null);setPreview("");reset();};
  return <div className="space-y-5">{!file?<UploadZone accept={PDF_ACCEPT} multiple={false} onFiles={(f)=>void addFile(f)} title="Choose a PDF to resize" subtitle="Change page dimensions while preserving vector page artwork locally"/>:<><div className="flex flex-wrap items-center gap-3 rounded-xl border border-[var(--line)] bg-[var(--elevated)] p-4"><div className="min-w-0 flex-1"><p className="truncate font-semibold">{file.name}</p><p className="text-xs text-[var(--muted)]">{fmtSize(file.size)} · {file.pages} pages · source {file.widths[0].toFixed(0)} × {file.heights[0].toFixed(0)} pt</p></div><button className="btn btn-ghost px-3 py-2 text-xs" onClick={clear}>Start over</button></div><div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_320px]"><div className="card space-y-3 p-4"><SectionLabel>{result?"Resized page preview":"Original first-page preview"}</SectionLabel>{preview&&<img src={preview} alt={result?"Resized PDF first page":"Original PDF first page"} className="mx-auto max-h-[60vh] max-w-full object-contain"/>}</div><div className="card space-y-4 p-5"><SectionLabel>New page size</SectionLabel><label className="label-mono block">Preset<select aria-label="Page size preset" className="input mt-2 w-full" value={preset} onChange={(e)=>setPreset(e.target.value as PagePreset)}><option value="A4">A4</option><option value="Letter">US Letter</option><option value="A3">A3</option><option value="custom">Custom</option></select></label><label className="label-mono block">Orientation<select aria-label="Orientation" className="input mt-2 w-full" value={orientation} onChange={(e)=>setOrientation(e.target.value)}><option value="portrait">Portrait</option><option value="landscape">Landscape</option></select></label>{preset==="custom"&&<div className="grid grid-cols-2 gap-3"><label className="label-mono">Width<input aria-label="Custom width" type="number" min="72" max="14400" className="input mt-2 w-full" value={width} onChange={(e)=>setWidth(+e.target.value)}/></label><label className="label-mono">Height<input aria-label="Custom height" type="number" min="72" max="14400" className="input mt-2 w-full" value={height} onChange={(e)=>setHeight(+e.target.value)}/></label></div>}<label className="label-mono block">Content fit<select aria-label="Content fit" className="input mt-2 w-full" value={fit} onChange={(e)=>setFit(e.target.value)}><option value="contain">Fit inside (preserve proportions)</option><option value="stretch">Stretch to fill page</option></select></label><p className="text-xs text-[var(--muted)]">Page artwork is embedded locally. Form fields, links, and annotations are not copied into the resized output; original page content remains vector where supported.</p><button className="btn btn-primary w-full justify-center px-4 py-3" disabled={busy} onClick={process}>{busy?"Resizing…":"Create resized PDF"}</button></div></div>{progress&&<p className="text-xs text-[var(--muted)]">{progress.msg} {progress.pct}%</p>}{result&&<ResultCard blob={result.blob} filename={result.name} meta={result.meta}/>}</>}</div>;
}

export function PdfRedactionTool(){
  const [file,setFile]=useState<PdfInfo|null>(null),[page,setPage]=useState(1),[regions,setRegions]=useState<Record<number,Rect[]>>({}),[scope,setScope]=useState("current"),[range,setRange]=useState("1-1"),[preview,setPreview]=useState(""),[draft,setDraft]=useState<Rect|null>(null),[busy,setBusy]=useState(false),[result,setResult]=useState<{blob:Blob;name:string;meta:string}|null>(null);
  const dragStart=useRef<{x:number;y:number}|null>(null),renderId=useRef(0);
  const currentRegions=regions[page]||[];
  const addFile=useCallback(async(files:File[])=>{const f=files[0];if(!f)return;try{const info=await inspectPdf(f);if(info.pages>100)throw new Error("For safe local raster processing, PDFs are limited to 100 pages.");setFile(info);setPage(1);setRegions({});setRange("1-"+info.pages);setResult(null);}catch(error){toast(error instanceof Error?error.message:"Could not read this PDF.");}},[]);
  useEffect(()=>{
    if(!file)return;const id=++renderId.current;let live=true;setPreview("");
    renderPdfPage(file.buf,page,Math.min(1.35,Math.sqrt(18_000_000/file.widths.reduce((sum,w,i)=>sum+w*file.heights[i],0)))).then((rendered)=>{if(!live||renderId.current!==id)return;setPreview(rendered.url);}).catch((error)=>{if(live)toast(error instanceof Error?error.message:"Could not render the PDF page.");});
    return()=>{live=false;renderId.current++;};
  },[file,page]);
  const point=(e:React.PointerEvent<HTMLDivElement>)=>{const bounds=e.currentTarget.getBoundingClientRect();return{x:Math.max(0,Math.min(1,(e.clientX-bounds.left)/bounds.width)),y:Math.max(0,Math.min(1,(e.clientY-bounds.top)/bounds.height))};};
  const pointerDown=(e:React.PointerEvent<HTMLDivElement>)=>{if(!preview)return;e.currentTarget.setPointerCapture(e.pointerId);const p=point(e);dragStart.current=p;setDraft({x:p.x,y:p.y,w:0,h:0});};
  const pointerMove=(e:React.PointerEvent<HTMLDivElement>)=>{if(!dragStart.current)return;const p=point(e),start=dragStart.current;setDraft({x:Math.min(start.x,p.x),y:Math.min(start.y,p.y),w:Math.abs(p.x-start.x),h:Math.abs(p.y-start.y)});};
  const pointerUp=(e:React.PointerEvent<HTMLDivElement>)=>{if(!dragStart.current)return;const p=point(e),start=dragStart.current,rect={x:Math.min(start.x,p.x),y:Math.min(start.y,p.y),w:Math.abs(p.x-start.x),h:Math.abs(p.y-start.y)};dragStart.current=null;setDraft(null);if(rect.w<0.005||rect.h<0.005)return;setRegions((old)=>({...old,[page]:[...(old[page]||[]),rect]}));setResult(null);};
  const selectedPages=()=>{if(!file)return[];if(scope==="all")return Array.from({length:file.pages},(_,i)=>i+1);if(scope==="current")return[page];const nums=new Set<number>();for(const part of range.split(",")){const values=part.trim().split("-").map((v)=>Number(v));if(!values.length||values.some((v)=>!Number.isInteger(v)))continue;const start=values[0],end=values.length>1?values[1]:start;if(start<1||end<start||end>file.pages)continue;for(let n=start;n<=end;n++)nums.add(n);}return[...nums].sort((a,b)=>a-b);};
  const process=async()=>{
    if(!file)return;const targets=selectedPages();if(!targets.length){toast("Enter a valid page range within this PDF.");return;}
    const sourceMarks=currentRegions;if(!sourceMarks.length){toast("Draw at least one redaction rectangle on the preview first.");return;}
    setBusy(true);setResult(null);
    try{
      const{PDFDocument}=await import("@/lib/pdf-doc"),{loadPdfDocument}=await import("@/lib/pdf-view");
      const totalArea=file.widths.reduce((sum,w,i)=>sum+w*file.heights[i],0),scale=Math.min(1.4,Math.sqrt(18_000_000/totalArea)),source=await loadPdfDocument(new Uint8Array(file.buf.slice(0))),out=await PDFDocument.create();
      try{
        for(let n=1;n<=file.pages;n++){
          const originalPage=await source.getPage(n),viewport=originalPage.getViewport({scale}),canvas=document.createElement("canvas");canvas.width=Math.ceil(viewport.width);canvas.height=Math.ceil(viewport.height);const ctx=canvas.getContext("2d");if(!ctx)throw new Error("PDF rendering is not available.");await originalPage.render({canvasContext:ctx,viewport}).promise;
          let marks:Rect[]=[];
          if(targets.includes(n))marks=scope==="current"?(regions[n]||[]):sourceMarks;
          for(const rect of marks){ctx.fillStyle="#000000";ctx.fillRect(rect.x*canvas.width,rect.y*canvas.height,rect.w*canvas.width,rect.h*canvas.height);}
          const png=await new Promise<Blob>((resolve,reject)=>canvas.toBlob((blob)=>blob?resolve(blob):reject(new Error("A page image could not be encoded.")),"image/png"));const embedded=await out.embedPng(new Uint8Array(await png.arrayBuffer())),pageOut=out.addPage([file.widths[n-1],file.heights[n-1]]);pageOut.drawImage(embedded,{x:0,y:0,width:file.widths[n-1],height:file.heights[n-1]});canvas.width=0;canvas.height=0;
        }
      }finally{await source.destroy();}
      if(!targets.some((n)=>scope==="current"?(regions[n]||[]).length>0:sourceMarks.length>0))throw new Error("No redaction area was applied to the selected pages.");
      const bytes=await out.save(),verify=await loadPdfDocument(new Uint8Array(bytes));
      try{for(let n=1;n<=verify.numPages;n++){const content=await(await verify.getPage(n)).getTextContent();if(content.items.some((item)=>"str" in item&&item.str.trim()))throw new Error("The output still contains selectable text; redaction verification failed.");}}finally{await verify.destroy();}
      setResult({blob:new Blob([bytes as BlobPart],{type:"application/pdf"}),name:baseName(file.name)+"_redacted.pdf",meta:targets.length+" page(s) processed · raster-only output verified to contain no selectable source text"});
    }catch(error){toast(error instanceof Error?error.message:"Could not securely create the redacted PDF.");}
    finally{setBusy(false);}
  };
  const clear=()=>{renderId.current++;setFile(null);setPage(1);setRegions({});setPreview("");setDraft(null);setResult(null);};
  const visibleRects=[...currentRegions,...(draft?[draft]:[])];
  return <div className="space-y-5">{!file?<UploadZone accept={PDF_ACCEPT} multiple={false} onFiles={(f)=>void addFile(f)} title="Choose a PDF for permanent redaction" subtitle="Select sensitive regions; export permanently replaces every page with rasterized pixels"/>:<><div className="card flex flex-wrap items-center gap-3 p-4"><div className="min-w-0 flex-1"><p className="truncate font-semibold">{file.name}</p><p className="text-xs text-[var(--muted)]">{file.pages} pages · select a rectangle on each page, then choose where to apply the current marks</p></div><button className="btn btn-ghost px-3 py-2 text-xs" onClick={clear}>Start over</button></div><div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_290px]"><div className="card min-w-0 space-y-3 p-4"><div className="flex items-center justify-between gap-3"><SectionLabel>Page {page} preview · drag to mark sensitive content</SectionLabel><span className="flex gap-1"><button aria-label="Previous page" className="btn btn-ghost p-2" disabled={page<=1} onClick={()=>setPage(page-1)}><ChevronLeft size={16}/></button><button aria-label="Next page" className="btn btn-ghost p-2" disabled={page>=file.pages} onClick={()=>setPage(page+1)}><ChevronRight size={16}/></button></span></div>{preview?<div className="relative mx-auto w-fit max-w-full touch-none select-none" onPointerDown={pointerDown} onPointerMove={pointerMove} onPointerUp={pointerUp} onPointerCancel={pointerUp} style={{touchAction:"none",cursor:"crosshair"}}><img src={preview} alt={"Redaction preview, page "+page} draggable={false} className="block max-h-[65vh] max-w-full"/><div className="pointer-events-none absolute inset-0">{visibleRects.map((r,i)=><div key={i} className="absolute border-2 border-red-700 bg-black/80" style={{left:(r.x*100)+"%",top:(r.y*100)+"%",width:(r.w*100)+"%",height:(r.h*100)+"%"}}/>)}</div></div>:<div className="h-80 animate-pulse rounded-xl bg-[var(--line)]"/>}<button className="btn btn-soft px-3 py-2 text-xs" disabled={!currentRegions.length} onClick={()=>setRegions((old)=>({...old,[page]:(old[page]||[]).slice(0,-1)}))}><Undo2 size={14}/> Undo last mark ({currentRegions.length})</button></div><div className="card space-y-4 p-5"><SectionLabel>Redaction scope</SectionLabel><label className="label-mono block">Apply marks<select aria-label="Redaction scope" className="input mt-2 w-full" value={scope} onChange={(e)=>setScope(e.target.value)}><option value="current">This page only</option><option value="all">All pages</option><option value="range">Selected page range</option></select></label>{scope==="range"&&<label className="label-mono block">Pages<input aria-label="Selected page range" className="input mt-2 w-full" value={range} onChange={(e)=>setRange(e.target.value)} placeholder="1-3,5"/></label>}<div className="flex gap-2"><button className="btn btn-soft flex-1 justify-center px-2 py-2 text-xs" onClick={()=>setRegions((old)=>({...old,[page]:[]}))}><Eraser size={14}/>Clear page marks</button><button className="btn btn-ghost flex-1 justify-center px-2 py-2 text-xs" onClick={()=>setRegions({})}>Clear all</button></div><p className="text-xs text-[var(--muted)]">Security: each exported page is rebuilt from rendered pixels. All selectable text, links, forms, and original content streams are removed. This makes the black regions permanent but also makes the entire output non-searchable. Inspect every marked page before export.</p>{!currentRegions.length&&<InputGuidance>Drag on the page to mark an area for redaction.</InputGuidance>}<button className="btn btn-primary w-full justify-center px-3 py-3" disabled={busy||!currentRegions.length} onClick={()=>void process()}>{busy?"Rasterizing and verifying…":"Apply permanent redactions"}</button></div></div>{result&&<ResultCard blob={result.blob} filename={result.name} meta={result.meta}/>}</>}</div>;
}
