"use client";

import { PdfSummary, usePdfInfo, useLatestRead } from "./pdf-guidance";

import { GuidedInput } from "./media-guidance";
import { useImageResult } from "./use-image-processor";

import { useState, useCallback, useEffect, useRef } from "react";
import { usePathname } from "next/navigation";
import { loadJSZip, loadPapa, loadToml } from "@/lib/lazy-deps";
import type { PDFDocument, PDFDict } from "pdf-lib";
import { UploadZone } from "@/components/upload-zone";
import { ResultCard } from "@/components/result-card";
import { useProcessor, type PdfFile } from "./shared";
import { Shell } from "./shell";
import { PDF_ACCEPT, IMG_ACCEPT, baseName } from "@/lib/utils";
import { toast } from "@/lib/toast";


const MAX_PDF = 50 * 1024 * 1024;
const MAX_IMAGE = 25 * 1024 * 1024;
const MAX_TEXT = 1_000_000;
type FileRecord = PdfFile;

function usePdf() {
  const begin = useLatestRead();
  const [file, setFile] = useState<FileRecord | null>(null);
  const add = useCallback(async (files: File[]) => {
    const f = files.find((x) => x.type === "application/pdf" || /\.pdf$/i.test(x.name));
    if (!f) { toast("Choose a PDF file."); return; }
    if (f.size > MAX_PDF) { toast("PDFs are limited to 50 MB."); return; }
    const active = begin();
    const buf = await f.arrayBuffer();
    if (active()) setFile({ id: 1, name: f.name, size: f.size, buf });
  }, [begin]);
  return { file, setFile, add };
}
function useImage() {
  const [file, setFile] = useState<File | null>(null);
  const add = useCallback((files: File[]) => {
    const f = files.find((x) => x.type.startsWith("image/"));
    if (!f) { toast("Choose a supported image."); return; }
    if (f.size > MAX_IMAGE) { toast("Images are limited to 25 MB."); return; }
    setFile(f);
  }, []);
  return { file, setFile, add };
}
function bytesBlob(bytes: Uint8Array, type: string) { return new Blob([bytes.slice().buffer], { type }); }
function UploadPdf({ file, onFiles }: { file: FileRecord | null; onFiles: (fs: File[]) => void }) {
  return <UploadZone accept={PDF_ACCEPT} multiple={false} onFiles={onFiles} title={file ? "Replace PDF" : "Drop a PDF here"} subtitle="Processed locally in your browser" compact={!!file} />;
}
function PdfShell({ invalid, file, onFiles, label, process, preview, options, onReset }: {
  invalid?: boolean; file: FileRecord | null; onFiles: (fs: File[]) => void; label: string;
  process: (f: FileRecord, setP: (pct: number, msg?: string) => void) => Promise<{ blob: Blob; name: string; meta: string }>;
  preview?: React.ReactNode; options?: React.ReactNode; onReset: () => void;
}) {
  const { progress, result, setResult, busy, run, reset } = useProcessor();
  const runIt = () => run(async (setP) => { if (!file) return; setResult(await process(file, setP)); setP(100); });
  return <Shell upload={<UploadPdf file={file} onFiles={onFiles} />} preview={preview} options={options} progress={progress} result={result} action={{ label, disabled: !file || !!invalid, busy, onClick: runIt }} onReset={() => { reset(); onReset(); }} />;
}

export function PdfFormDataImporterTool() {
  const { file, setFile, add } = usePdf(); const [json, setJson] = useState('{\n  "field.name": "Example"\n}'); const [review, setReview] = useState("");
  const process = async (f: FileRecord, setP: (n: number, s?: string) => void) => {
    if (json.length > 200_000) throw new Error("JSON input is limited to 200 KB.");
    let data: unknown; try { data = JSON.parse(json); } catch (e) { throw new Error(`Invalid JSON: ${(e as Error).message}`); }
    if (!data || typeof data !== "object" || Array.isArray(data)) throw new Error("Enter a JSON object keyed by exact AcroForm field names.");
    const { PDFDocument } = await import("@/lib/pdf-doc");
    const pdf = await PDFDocument.load(new Uint8Array(f.buf), { ignoreEncryption: false }); const fields = pdf.getForm().getFields();
    const values = data as Record<string, unknown>; const known = new Map(fields.map((x) => [x.getName(), x]));
    const matched: string[] = [], unmatched: string[] = [];
    for (const [name, value] of Object.entries(values)) {
      const field: any = known.get(name); if (!field) { unmatched.push(name); continue; }
      try {
        if (typeof field.setText === "function" && (typeof value === "string" || typeof value === "number")) field.setText(String(value));
        else if (typeof field.check === "function" && typeof value === "boolean") value ? field.check() : field.uncheck();
        else if (typeof field.select === "function" && (typeof value === "string" || Array.isArray(value))) field.select(value);
        else throw new Error("incompatible value");
        matched.push(name);
      } catch { unmatched.push(`${name} (incompatible value)`); }
    }
    if (!matched.length) throw new Error("No compatible form fields matched the supplied JSON.");
    setReview(`Matched: ${matched.join(", ") || "none"}\nUnmatched: ${unmatched.join(", ") || "none"}`); setP(75, "Saving populated form…");
    return { blob: bytesBlob(await pdf.save(), "application/pdf"), name: `${baseName(f.name)}_filled.pdf`, meta: `${matched.length} fields populated; ${unmatched.length} unmatched. Existing page content preserved.` };
  };
  return <PdfShell file={file} onFiles={add} label="Import form data" process={process} preview={review && <pre className="card whitespace-pre-wrap p-4 text-sm">{review}</pre>} options={<label className="block text-sm">JSON form values<textarea className="input mt-2 min-h-40 w-full font-mono text-sm" value={json} onChange={(e) => setJson(e.target.value)} aria-label="JSON form values" /></label>} onReset={() => { setFile(null); setReview(""); }} />;
}

type OutlineNode = { title: string; page: number; children?: OutlineNode[] };
async function readOutline(pdf: PDFDocument): Promise<OutlineNode[]> {
  const lib = await import("pdf-lib");
  const pages=pdf.getPages().map(p=>p.ref.toString()), ctx=pdf.context, rootRef=pdf.catalog.get(lib.PDFName.of("Outlines"));
  if(!rootRef)return[];
  const root=ctx.lookup(rootRef,lib.PDFDict); let count=0;
  const read=(parent:PDFDict,depth:number):OutlineNode[]=>{if(depth>10)return[];const items:OutlineNode[]=[];let ref=parent.get(lib.PDFName.of("First"));while(ref&&count<500){try{const dict=ctx.lookup(ref,lib.PDFDict);const titleObj=dict.get(lib.PDFName.of("Title"));const title=titleObj?ctx.lookup(titleObj,lib.PDFString).decodeText():"";const destObj=dict.get(lib.PDFName.of("Dest"));let page=1;if(destObj){const dest=ctx.lookup(destObj,lib.PDFArray);const idx=pages.indexOf(dest.get(0).toString());if(idx>=0)page=idx+1;}const children=read(dict,depth+1);if(title){items.push({title,page,...(children.length?{children}:{})});count++;}ref=dict.get(lib.PDFName.of("Next"));}catch{break;}}return items;};
  return read(root,0);
}
async function buildOutline(pdf: PDFDocument, items: OutlineNode[]) {
  const lib = await import("pdf-lib");
  const ctx = pdf.context; const root = ctx.obj({ Type: "Outlines", Count: 0 }) as PDFDict; const rootRef = ctx.register(root);
  const pages = pdf.getPages(); let total = 0;
  const addLevel = (nodes: OutlineNode[], parentRef: any, parentDict: PDFDict) => {
    const refs: any[] = [];
    for (const n of nodes) {
      if (!n.title.trim() || !Number.isInteger(n.page) || n.page < 1 || n.page > pages.length) continue;
      const d = ctx.obj({ Title: lib.PDFString.of(n.title.trim().slice(0, 200)), Parent: parentRef, Dest: ctx.obj([pages[n.page - 1].ref, lib.PDFName.of("Fit")]) }) as PDFDict;
      refs.push(ctx.register(d)); total++;
    }
    refs.forEach((ref, i) => { const d=ctx.lookup(ref, lib.PDFDict); if(i>0)d.set(lib.PDFName.of("Prev"),refs[i-1]); if(i<refs.length-1)d.set(lib.PDFName.of("Next"),refs[i+1]); });
    if (refs.length) { parentDict.set(lib.PDFName.of("First"), refs[0]); parentDict.set(lib.PDFName.of("Last"), refs[refs.length-1]); }
    nodes.forEach((n,i)=> { if(!refs[i]||!n.children?.length)return; const d=ctx.lookup(refs[i],lib.PDFDict); const before=total; addLevel(n.children,refs[i],d); d.set(lib.PDFName.of("Count"),ctx.obj(total-before)); });
    return refs.length;
  };
  addLevel(items, rootRef, root); root.set(lib.PDFName.of("Count"), ctx.obj(total)); pdf.catalog.set(lib.PDFName.of("Outlines"), rootRef);
}
export function PdfBookmarkEditorTool() {
  const [file, setFile] = useState<FileRecord | null>(null); const [json,setJson]=useState('[\n  { "title": "Introduction", "page": 1 },\n  { "title": "Details", "page": 2, "children": [{ "title": "Appendix", "page": 3 }] }\n]');
  const selection = useRef(0);
  const edits = useRef(0);
  const add = useCallback(async (files: File[]) => {
    const f = files.find(item => item.type === "application/pdf" || /\.pdf$/i.test(item.name));
    if (!f) { toast("Choose a PDF file."); return; }
    if (f.size > MAX_PDF) { toast("PDFs are limited to 50 MB."); return; }
    const current = ++selection.current;
    const revision = edits.current;
    setFile(null);
    try {
      const buf = await f.arrayBuffer();
      const { PDFDocument } = await import("@/lib/pdf-doc");
      const outline = await readOutline(await PDFDocument.load(new Uint8Array(buf)));
      if (current !== selection.current) return;
      if (outline.length && revision === edits.current) setJson(JSON.stringify(outline, null, 2));
      setFile({ id: current, name: f.name, size: f.size, buf });
    } catch {
      if (current === selection.current) toast("Could not read this PDF or its bookmarks. Choose a valid PDF.");
    }
  }, []);
  const process=async(f:FileRecord,setP:(n:number,s?:string)=>void)=>{let items:unknown;try{items=JSON.parse(json);}catch(e){throw new Error(`Invalid bookmark JSON: ${(e as Error).message}`);}if(!Array.isArray(items)||items.length>500)throw new Error("Use a JSON array of up to 500 bookmark entries.");const { PDFDocument } = await import("@/lib/pdf-doc");const pdf=await PDFDocument.load(new Uint8Array(f.buf));await buildOutline(pdf,items as OutlineNode[]);setP(80,"Writing bookmark tree…");return{blob:bytesBlob(await pdf.save(),"application/pdf"),name:`${baseName(f.name)}_bookmarks.pdf`,meta:`${pdf.getPageCount()} pages; existing outline replaced with supported internal destinations. External actions are not copied.`};};
  return <PdfShell file={file} onFiles={add} label="Save bookmarks" process={process} options={<label className="block text-sm">Bookmark outline (JSON)<textarea className="input mt-2 min-h-48 w-full font-mono text-sm" aria-label="Bookmark outline JSON" value={json} onChange={e=>{ edits.current++; setJson(e.target.value); }}/></label>} onReset={()=>{ selection.current++; setFile(null); }} />;
}

export function PdfBlankPageInserterTool() {
  const {file,setFile,add}=usePdf();const [position,setPosition]=useState("end");
  const info = usePdfInfo(file?.buf);
  const invalid = position !== "end" && (!Number.isInteger(Number(position)) || Number(position) < 1 || (!!info.total && Number(position) > info.total + 1));
  const error = info.total >= 2000 ? "Use a PDF with fewer than 2,000 pages." : invalid ? "Enter a valid insertion position or end." : "";
  const process=async(f:FileRecord,setP:(n:number,s?:string)=>void)=>{const { PDFDocument } = await import("@/lib/pdf-doc");const pdf=await PDFDocument.load(new Uint8Array(f.buf));const pages=pdf.getPages();if(pages.length>=2000)throw new Error("Insertion is limited to PDFs with fewer than 2,000 pages.");let index=position==="end"?pages.length:Number(position)-1;if(!Number.isInteger(index)||index<0||index>pages.length)throw new Error("Enter an insertion page from 1 through the current page count, or choose End.");const ref=pages[Math.max(0,Math.min(index,pages.length-1))];const size=ref?.getSize()??{width:612,height:792};pdf.insertPage(index,[size.width,size.height]);setP(80,"Saving PDF…");return{blob:bytesBlob(await pdf.save(),"application/pdf"),name:`${baseName(f.name)}_blank-page.pdf`,meta:`Inserted one blank page at position ${index+1}. Original page content retained.`};};
  return <PdfShell file={file} onFiles={add} label="Insert blank page" invalid={!!error} preview={file && <PdfSummary info={info} />} process={process} options={<label className="block text-sm">Insert before page number or at end<GuidedInput error={error} className="input mt-2 w-full" aria-label="Insert before page number or at end" value={position} onChange={e=>setPosition(e.target.value)} placeholder="end"/><span className="mt-1 block text-xs text-[var(--muted)]">Use “end” to append or enter a position starting at 1{info.total ? " through " + (info.total + 1) : ""}.</span></label>} onReset={()=>setFile(null)} />;
}

export function PdfThumbnailExporterTool() {
  const {file,setFile,add}=usePdf();const process=async(f:FileRecord,setP:(n:number,s?:string)=>void)=>{const { ensurePdfWorker, pdfjsLib } = await import("@/lib/pdf-view");ensurePdfWorker();const task=pdfjsLib.getDocument({data:new Uint8Array(f.buf.slice(0))});let doc:any;try{doc=await task.promise;if(doc.numPages>100)throw new Error("Thumbnail export is limited to 100 pages.");const{default:JSZip}=await loadJSZip(),zip=new JSZip();for(let i=1;i<=doc.numPages;i++){setP(10+75*i/doc.numPages,`Rendering page ${i}/${doc.numPages}…`);const page=await doc.getPage(i);const viewport=page.getViewport({scale:Math.min(0.6,1200/Math.max(page.view[2],page.view[3]))});const canvas=document.createElement("canvas");canvas.width=Math.ceil(viewport.width);canvas.height=Math.ceil(viewport.height);const ctx=canvas.getContext("2d");if(!ctx)throw new Error("Canvas rendering is unavailable.");await page.render({canvasContext:ctx,viewport}).promise;const blob=await new Promise<Blob>((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(new Error("Could not encode a page thumbnail.")),"image/jpeg",0.82));zip.file(`page-${String(i).padStart(3,"0")}.jpg`,blob);canvas.width=0;canvas.height=0;page.cleanup();}const blob=await zip.generateAsync({type:"blob",compression:"DEFLATE",compressionOptions:{level:3}});return{blob,name:`${baseName(f.name)}_thumbnails.zip`,meta:`${doc.numPages} JPEG page thumbnails; rendered locally at reduced preview resolution.`};}finally{if(doc)await doc.destroy();else await task.destroy();}};
  return <PdfShell file={file} onFiles={add} label="Export thumbnails" process={process} options={<p className="card p-4 text-sm text-[var(--muted)]">Exports pages as reduced-resolution JPEG previews in a ZIP. Maximum 100 pages and 50 MB input.</p>} onReset={()=>setFile(null)} />;
}

function loadBitmap(file:File){return createImageBitmap(file);}
function canvasDownload(canvas:HTMLCanvasElement,name:string,meta:string){return new Promise<{blob:Blob;name:string;meta:string}>((resolve,reject)=>canvas.toBlob(blob=>blob?resolve({blob,name,meta}):reject(new Error("Could not encode image output.")),"image/png"));}
function ImageBase({title,children,result,onReset}:{title:string;children:React.ReactNode;result:{blob:Blob;name:string;meta:string}|null;onReset:()=>void}){return <div className="space-y-5"><div><h2 className="text-lg font-semibold">{title}</h2><p className="mt-1 text-sm text-[var(--muted)]">Image processing stays in your browser.</p></div>{children}{result&&<ResultCard blob={result.blob} filename={result.name} meta={result.meta} onReset={onReset}/>}</div>;}

export function ImageSpriteSheetSlicerTool() {
  const { file, setFile, add } = useImage();
  const pathname = usePathname();
  const [rows, setRows] = useState(4);
  const [cols, setCols] = useState(4);
  const [cellW, setCellW] = useState(0);
  const [cellH, setCellH] = useState(0);
  const [spacing, setSpacing] = useState(0);
  const [margin, setMargin] = useState(0);
  const [result, setResult] = useState<{ blob: Blob; name: string; meta: string } | null>(null);
  const [preview, setPreview] = useState<string[]>([]);
  const ownedPreviewUrls = useRef(new Set<string>());
  const sliceRun = useRef(0);

  const clearPreviewUrls = useCallback(() => {
    for (const url of ownedPreviewUrls.current) URL.revokeObjectURL(url);
    ownedPreviewUrls.current.clear();
    setPreview([]);
  }, []);

  useEffect(() => {
    sliceRun.current++;
    clearPreviewUrls();
    setResult(null);
  }, [file, clearPreviewUrls]);

  // Next may keep a visited page in its client route cache. Release previews
  // when this tool becomes inactive as well as when React unmounts it.
  useEffect(() => {
    if (pathname !== "/tools/image-sprite-sheet-slicer") {
      sliceRun.current++;
      clearPreviewUrls();
    }
  }, [pathname, clearPreviewUrls]);

  useEffect(() => () => {
    sliceRun.current++;
    for (const url of ownedPreviewUrls.current) URL.revokeObjectURL(url);
    ownedPreviewUrls.current.clear();
  }, []);

  const slice = async () => {
    if (!file) return;
    const run = ++sliceRun.current;
    clearPreviewUrls();
    setResult(null);
    let img: ImageBitmap | undefined;
    const urls: string[] = [];
    try {
      img = await loadBitmap(file);
      if (run !== sliceRun.current) return;
      const w = cellW || Math.floor((img.width - 2 * margin - (cols - 1) * spacing) / cols);
      const h = cellH || Math.floor((img.height - 2 * margin - (rows - 1) * spacing) / rows);
      if (rows * cols > 500 || w < 1 || h < 1 || margin * 2 + cols * w + (cols - 1) * spacing > img.width || margin * 2 + rows * h + (rows - 1) * spacing > img.height) {
        throw new Error("Grid does not fit the image or exceeds 500 sprites.");
      }
      const { default: JSZip } = await loadJSZip();
      const zip = new JSZip();
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          if (run !== sliceRun.current) return;
          const canvas = document.createElement("canvas");
          canvas.width = w;
          canvas.height = h;
          try {
            const context = canvas.getContext("2d");
            if (!context) throw new Error("Canvas unavailable.");
            context.drawImage(img, margin + c * (w + spacing), margin + r * (h + spacing), w, h, 0, 0, w, h);
            const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob(value => value ? resolve(value) : reject(new Error("Sprite encoding failed.")), "image/png"));
            zip.file(`sprite-${String(r * cols + c + 1).padStart(3, "0")}.png`, blob);
            if (urls.length < 16) {
              const url = URL.createObjectURL(blob);
              urls.push(url);
              ownedPreviewUrls.current.add(url);
            }
          } finally {
            canvas.width = 0;
            canvas.height = 0;
          }
        }
      }
      img.close();
      img = undefined;
      const blob = await zip.generateAsync({ type: "blob", compression: "DEFLATE", compressionOptions: { level: 3 } });
      if (run !== sliceRun.current) return;
      setPreview(urls);
      setResult({ blob, name: `${baseName(file.name)}_sprites.zip`, meta: `${rows * cols} transparent PNG sprites, each ${w}×${h}px.` });
    } catch (error) {
      if (run === sliceRun.current) clearPreviewUrls();
      throw error;
    } finally {
      img?.close();
    }
  };

  return <ImageBase title="Image Sprite Sheet Slicer" result={result} onReset={() => {
    sliceRun.current++;
    setFile(null);
    setResult(null);
    clearPreviewUrls();
  }}>
    <UploadZone accept={IMG_ACCEPT} multiple={false} onFiles={add} title={file?.name ?? "Drop a sprite sheet"} subtitle="PNG transparency is preserved" />
    <div className="card grid gap-3 p-4 sm:grid-cols-3">{[["Rows", rows, setRows, 1, 100], ["Columns", cols, setCols, 1, 100], ["Cell width (0 = auto)", cellW, setCellW, 0, 10000], ["Cell height (0 = auto)", cellH, setCellH, 0, 10000], ["Spacing", spacing, setSpacing, 0, 10000], ["Margin", margin, setMargin, 0, 10000]].map(([label, value, set, min, max]: any) => <label key={label} className="text-sm">{label}<input className="input mt-1 w-full" type="number" min={min} max={max} value={value} onChange={event => set(Number(event.target.value))} /></label>)}</div>
    {preview.length > 0 && <div className="grid grid-cols-4 gap-2">{preview.map((url, index) => <img key={url} src={url} alt={`Sprite preview ${index + 1}`} className="checkerboard max-h-32 max-w-full object-contain" />)}</div>}
    <button className="btn btn-primary px-6 py-3" disabled={!file} onClick={() => void slice().catch(error => toast(error instanceof Error ? error.message : "Could not slice the sprite sheet."))}>Slice sprites and download ZIP</button>
  </ImageBase>;
}

export function ImagePixelOutlineTool(){const{file,setFile,add}=useImage();const[thickness,setThickness]=useState(2),[color,setColor]=useState("#000000"),[result,setResult]=useImageResult<{blob:Blob;name:string;meta:string}>(file);const run=async()=>{if(!file)return;const img=await loadBitmap(file);if(img.width*img.height>25_000_000){img.close();throw new Error("Image processing is limited to 25 megapixels.");}const r=Math.max(1,Math.min(32,thickness)),out=document.createElement("canvas"),layer=document.createElement("canvas");out.width=img.width+2*r;out.height=img.height+2*r;layer.width=out.width;layer.height=out.height;const l=layer.getContext("2d");if(!l)throw new Error("Canvas unavailable.");l.drawImage(img,r,r);const src=l.getImageData(r,r,img.width,img.height),dest=l.createImageData(out.width,out.height);for(let y=0;y<img.height;y++)for(let x=0;x<img.width;x++){const i=(y*img.width+x)*4;if(src.data[i+3]===0)continue;for(let dy=-r;dy<=r;dy++)for(let dx=-r;dx<=r;dx++){const ox=x+r+dx,oy=y+r+dy,j=(oy*out.width+ox)*4;if(ox<0||oy<0||ox>=out.width||oy>=out.height||dest.data[j+3])continue;dest.data[j]=parseInt(color.slice(1,3),16);dest.data[j+1]=parseInt(color.slice(3,5),16);dest.data[j+2]=parseInt(color.slice(5,7),16);dest.data[j+3]=255;}}const o=out.getContext("2d");if(!o)throw new Error("Canvas unavailable.");o.putImageData(dest,0,0);o.drawImage(img,r,r);img.close();setResult(await canvasDownload(out,`${baseName(file.name)}_outline.png`,`${out.width}×${out.height}px transparent PNG with ${r}px outline.`));out.width=0;out.height=0;};return <ImageBase title="Image Pixel-Art Outline Generator" result={result} onReset={()=>{setFile(null);setResult(null);}}><UploadZone accept={IMG_ACCEPT} multiple={false} onFiles={add} title={file?.name??"Drop an image with transparency"} subtitle="Creates a pixel-stepped outline around visible pixels"/><div className="card flex flex-wrap items-end gap-4 p-4"><label className="text-sm">Outline thickness<input className="input mt-1 block w-32" type="number" min="1" max="32" value={thickness} onChange={e=>setThickness(Number(e.target.value))}/></label><label className="text-sm">Outline color<input className="input mt-1 block h-10 w-20" type="color" value={color} onChange={e=>setColor(e.target.value)}/></label></div><button className="btn btn-primary px-6 py-3" disabled={!file} onClick={()=>void run().catch(e=>toast(e.message))}>Generate outline</button></ImageBase>;}

function ownTemplateValue(row: unknown, path: string): unknown { let value: unknown=row; for(const key of path.split(".")){if(key==="__proto__"||key==="prototype"||key==="constructor"||!value||typeof value!=="object"||!Object.prototype.hasOwnProperty.call(value,key))return undefined; value=(value as Record<string,unknown>)[key];} return value; }
export function TextTemplateGeneratorTool(){const[template,setTemplate]=useState("Hello {{name}}!"),[data,setData]=useState('[{"name":"Ada"},{"name":"Grace"}]'),[format,setFormat]=useState("json"),[separator,setSeparator]=useState("\n---\n"),[output,setOutput]=useState("");const generate=async()=>{try{if(data.length>MAX_TEXT||template.length>100_000)throw new Error("Template and structured input are limited to 1 MB.");const { default: Papa } = await loadPapa();const rows=format==="json"?JSON.parse(data):Papa.parse<Record<string,string>>(data,{header:true,skipEmptyLines:true}).data;if(!Array.isArray(rows)||rows.length>10000)throw new Error("Input must contain up to 10,000 JSON objects or CSV rows.");const missing=new Set<string>();const out=rows.map((row:unknown)=>template.replace(/\{\{\s*([\w.-]+)\s*\}\}/g,(_m,k)=>{const v=ownTemplateValue(row,k);if(v===undefined||v===null){missing.add(k);return`[missing:${k}]`;}return String(v);}));setOutput(out.join(separator));if(missing.size)toast(`Missing placeholders: ${[...missing].join(", ")}`);}catch(e){toast(e instanceof Error?e.message:"Could not generate template.");}};return <div className="space-y-4"><h2 className="text-lg font-semibold">Text Template Generator</h2><label className="block text-sm">Template<textarea className="input mt-1 min-h-24 w-full" value={template} onChange={e=>setTemplate(e.target.value)}/></label><div className="grid gap-3 sm:grid-cols-2"><label className="text-sm">Structured input<select className="input mt-1 w-full" value={format} onChange={e=>setFormat(e.target.value)}><option value="json">JSON array</option><option value="csv">CSV</option></select></label><label className="text-sm">Output separator<input className="input mt-1 w-full" value={separator} onChange={e=>setSeparator(e.target.value)}/></label></div><label className="block text-sm">JSON or CSV rows<textarea className="input mt-1 min-h-32 w-full font-mono text-sm" value={data} onChange={e=>setData(e.target.value)}/></label><button className="btn btn-primary px-5 py-3" onClick={generate}>Generate preview</button><label className="block text-sm">Generated output<textarea className="input mt-1 min-h-40 w-full" value={output} readOnly/></label>{output&&<><button className="btn btn-secondary px-4 py-2" onClick={()=>void navigator.clipboard.writeText(output)}>Copy output</button><ResultCard preview={false} blob={new Blob([output],{type:"text/plain;charset=utf-8"})} filename="generated-template.txt" meta={`${output.length} characters`} onReset={()=>setOutput("")}/></>}</div>;}

export function TextAnonymizerTool(){const[input,setInput]=useState(""),[custom,setCustom]=useState(""),[replacement,setReplacement]=useState("[REDACTED]"),[output,setOutput]=useState(""),[counts,setCounts]=useState<Record<string,number>>({});const run=()=>{if(input.length>MAX_TEXT){toast("Input is limited to 1,000,000 characters.");return;}const matches:{type:string;re:RegExp}[]=[{type:"Email",re:/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi},{type:"IPv4",re:/\b(?:(?:25[0-5]|2[0-4]\d|1?\d?\d)\.){3}(?:25[0-5]|2[0-4]\d|1?\d?\d)\b/g},{type:"Phone",re:/(?:\+?\d[\d .()-]{6,}\d)/g}];let out=input;const next:Record<string,number>={};for(const m of matches){const found=out.match(m.re)||[];next[m.type]=found.length;out=out.replace(m.re,replacement);}if(custom){const escaped=custom.replace(/[.*+?^${}()|[\]\\]/g,"\\$&");const re=new RegExp(escaped,"g");const found=out.match(re)||[];next.Custom=found.length;out=out.replace(re,replacement);}setCounts(next);setOutput(out);};return <div className="space-y-4"><h2 className="text-lg font-semibold">Text Anonymizer</h2><p className="card p-4 text-sm text-[var(--muted)]">Detects common emails, phone numbers, IPv4 addresses and an optional literal pattern. Detection cannot guarantee complete anonymization.</p><label className="block text-sm">Text to anonymize<textarea className="input mt-1 min-h-40 w-full" value={input} onChange={e=>setInput(e.target.value)} maxLength={MAX_TEXT}/></label><div className="grid gap-3 sm:grid-cols-2"><label className="text-sm">Custom literal pattern (not regex)<input className="input mt-1 w-full" value={custom} onChange={e=>setCustom(e.target.value)}/></label><label className="text-sm">Replacement<input className="input mt-1 w-full" value={replacement} onChange={e=>setReplacement(e.target.value)}/></label></div><button className="btn btn-primary px-5 py-3" onClick={run}>Anonymize locally</button>{output&&<><p className="text-sm">Matches: {Object.entries(counts).map(([k,v])=>`${k} ${v}`).join(" · ")}</p><textarea className="input min-h-40 w-full" aria-label="Anonymized output" value={output} readOnly/><button className="btn btn-secondary px-4 py-2" onClick={()=>void navigator.clipboard.writeText(output)}>Copy output</button><ResultCard preview={false} blob={new Blob([output],{type:"text/plain;charset=utf-8"})} filename="anonymized.txt" meta="Processed locally; review output for remaining identifying information." onReset={()=>{setInput("");setOutput("");setCounts({});}}/></>}</div>;}

function toTomlValue(v:unknown):string{if(typeof v==="string")return JSON.stringify(v);if(typeof v==="boolean"||typeof v==="number"){if(typeof v==="number"&&!Number.isFinite(v))throw new Error("Non-finite numbers are not representable in TOML.");return String(v);}if(v===null)throw new Error("TOML has no null value; replace nulls before conversion.");if(Array.isArray(v)){if(v.some(x=>x!==null&&typeof x==="object"))throw new Error("Arrays of objects are not supported by this JSON-to-TOML converter.");return`[${v.map(toTomlValue).join(", ")}]`;}throw new Error("Unsupported TOML value.");}
function jsonToToml(value:Record<string,unknown>){const lines:string[]=[];const emit=(obj:Record<string,unknown>,path:string[])=>{const scalars=Object.entries(obj).filter(([,v])=>!v||typeof v!=="object"||Array.isArray(v));const tables=Object.entries(obj).filter(([,v])=>v&&typeof v==="object"&&!Array.isArray(v));if(path.length){lines.push(`[${path.map(k=>JSON.stringify(k)).join(".")}]`);}for(const[k,v]of scalars)lines.push(`${JSON.stringify(k)} = ${toTomlValue(v)}`);for(const[k,v]of tables){if(lines.length&&lines[lines.length-1]!=="")lines.push("");emit(v as Record<string,unknown>,[...path,k]);}};emit(value,[]);return lines.join("\n")+"\n";}
export function JsonToTomlTool(){const[input,setInput]=useState('{\n  "title": "Example",\n  "enabled": true,\n  "server": { "port": 8080 }\n}'),[output,setOutput]=useState("");const convert=async()=>{try{const v=JSON.parse(input);if(!v||Array.isArray(v)||typeof v!=="object")throw new Error("Top-level JSON must be an object.");const toml=jsonToToml(v);const { parse: parseToml } = await loadToml();parseToml(toml);setOutput(toml);}catch(e){toast(e instanceof Error?e.message:"Could not convert JSON.");}};return <div className="space-y-4"><h2 className="text-lg font-semibold">JSON to TOML Converter</h2><label className="block text-sm">JSON object<textarea className="input mt-1 min-h-40 w-full font-mono text-sm" value={input} onChange={e=>setInput(e.target.value)}/></label><button className="btn btn-primary px-5 py-3" onClick={convert}>Convert to TOML</button>{output&&<><textarea className="input min-h-40 w-full font-mono text-sm" aria-label="TOML output" value={output} readOnly/><button className="btn btn-secondary px-4 py-2" onClick={()=>void navigator.clipboard.writeText(output)}>Copy TOML</button><ResultCard preview={false} blob={new Blob([output],{type:"text/plain;charset=utf-8"})} filename="converted.toml" meta="Validated by the local TOML parser." onReset={()=>setOutput("")}/></>}</div>;}

function gcd(a:bigint,b:bigint):bigint{a=a<BigInt(0)?-a:a;b=b<BigInt(0)?-b:b;while(b){const t=a%b;a=b;b=t;}return a||BigInt(1);}
export function DecimalToFractionTool(){const[value,setValue]=useState("3.125"),[repeating,setRepeating]=useState(""),[mixed,setMixed]=useState(true),[answer,setAnswer]=useState("");const convert=()=>{const m=value.trim().match(/^([+-]?)(\d+)(?:\.(\d*))?$/);if(!m){toast("Enter a decimal such as -12.375. Repeating digits go in the separate field.");return;}if(repeating&&!/^\d{1,12}$/.test(repeating)){toast("Repeating part must contain 1–12 digits.");return;}const sign=m[1]==="-"?-BigInt(1):BigInt(1),whole=BigInt(m[2]),frac=m[3]||"",a=BigInt(frac||"0"),base=BigInt(10)**BigInt(frac.length);let num:bigint,den:bigint;if(repeating){const rep=BigInt(repeating),cycle=BigInt(10)**BigInt(repeating.length)-BigInt(1);den=base*cycle;num=whole*den+a*cycle+rep;}else{den=base;num=whole*den+a;}num*=sign;const common=gcd(num,den);num/=common;den/=common;const abs=num<BigInt(0)?-num:num;const wholePart=abs/den,rem=abs%den;const signStr=num<BigInt(0)?"-":"";const improper=`${num}/${den}`;const mixedStr=rem?(wholePart===BigInt(0)?improper:`${signStr}${wholePart} ${rem}/${den}`):`${signStr}${wholePart}`;setAnswer(`${mixed?mixedStr:improper}\nSimplification: ${signStr}${abs}/${den} ÷ ${common} = ${improper}`);};return <div className="space-y-4"><h2 className="text-lg font-semibold">Decimal to Fraction Converter</h2><label className="block text-sm">Decimal value<input className="input mt-1 w-full" value={value} onChange={e=>setValue(e.target.value)} inputMode="decimal"/></label><label className="block text-sm">Repeating decimal digits (optional)<input className="input mt-1 w-full" value={repeating} onChange={e=>setRepeating(e.target.value)} placeholder="e.g. 3 for 0.12(3)"/></label><label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={mixed} onChange={e=>setMixed(e.target.checked)}/>Show mixed number</label><button className="btn btn-primary px-5 py-3" onClick={convert}>Convert</button>{answer&&<><textarea className="input min-h-24 w-full font-mono" aria-label="Fraction result" readOnly value={answer}/><button className="btn btn-secondary px-4 py-2" onClick={()=>void navigator.clipboard.writeText(answer.split("\n")[0])}>Copy fraction</button></>}</div>;}
