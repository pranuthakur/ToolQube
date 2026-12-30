// Snapshot the build inventory and actual HTTP caching. Matches are indicators,
// not authoritative attribution of an entire chunk to a package.
import fs from 'node:fs'
import path from 'node:path'
import {gzipSync} from 'node:zlib'
const phase=process.argv[2]
if(!/^[a-z0-9-]+$/.test(phase||''))throw Error('Specify phase')
const base=process.env.TOOLQUBE_BASE_URL||'http://localhost:3100'
const dir=path.resolve('qa/results/performance',phase)
fs.mkdirSync(dir,{recursive:true})
const root='.next/static/chunks'
const patterns={pdfjs:'pdfjsLib',pdfLib:'pdf-lib',zip:'JSZip',ocr:'Tesseract',motion:'motionValue',xlsx:'SheetJS',terser:'terser',qr:'QRCode',barcode:'JsBarcode',yaml:'YAMLParseError',media:'MediaRecorder',registry:'Image Alpha Premultiplication Converter',seo:'Merge PDF Online — Combine PDF Files'}
const chunks=fs.readdirSync(root).filter(name=>/\.(js|css)$/.test(name)).map(name=>{
const src=fs.readFileSync(path.join(root,name))
return {name,bytes:src.length,gzip:gzipSync(src).length,markers:Object.keys(patterns).filter(k=>src.includes(patterns[k]))}
}).sort((a,b)=>b.bytes-a.bytes)
const home=await(await fetch(base)).text()
const assets=['/','/tools','/sitemap.xml','/robots.txt','/social/home.jpg','/icon-512.png','/pdf.worker.min.mjs','/tessdata/eng.traineddata.gz']
for(const ext of ['js','css','woff2'])assets.push([...home.matchAll(/(?:href|src)="(\/_next\/static\/[^"]+)"/g)].find(m=>m[1].endsWith('.'+ext))[1])
const headers={}
for(const asset of assets){
 const response=await fetch(base+asset,{method:'HEAD'})
 headers[asset]={status:response.status,cache:response.headers.get('cache-control'),etag:!!response.headers.get('etag')}
}
const snapshot={headers,chunks,totalBytes:chunks.reduce((sum,c)=>sum+c.bytes,0),staticRoutes:Object.keys(JSON.parse(fs.readFileSync('.next/prerender-manifest.json','utf8')).routes).length}
fs.writeFileSync(path.join(dir,'delivery.json'),JSON.stringify(snapshot,null,2))
console.log(snapshot.staticRoutes,snapshot.totalBytes,headers)