import { expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";
import vm from "node:vm";
const source=readFileSync("public/mission350-image-worker.js","utf8");
function run(operation:string,width:number,height:number,values:number[],options:any={}){let callback:any,result:any;const scope:any={self:{postMessage:(m:any)=>{result=m;},onmessage:null},Uint8ClampedArray,Float32Array,Float64Array,Math,Number,Error};vm.runInNewContext(source,scope);callback=scope.self.onmessage;const data=new Uint8ClampedArray(values);callback({data:{id:7,operation,width,height,data,options}});return result;}
const checker=(w:number,h:number)=>{const a:number[]=[];for(let y=0;y<h;y++)for(let x=0;x<w;x++){const v=(x+y)%2?255:0;a.push(v,v,v,255);}return a;};
test("frequency separation creates measurable low and detail layers",()=>{const px=checker(4,4),low=run("frequency",4,4,px,{radius:1,layer:"low"}),high=run("frequency",4,4,px,{radius:1,layer:"high"});expect(low.data).not.toEqual(px);expect(high.data).not.toEqual(px);expect(low.data.length).toBe(64);});
test("guided filter respects bounded output and alpha",()=>{const px=checker(4,4);const out=run("guided",4,4,px,{radius:1,epsilon:.01});expect(out.data.length).toBe(64);expect([...out.data].filter((_,i)=>i%4===3).every(x=>x===255)).toBe(true);});
test("local contrast changes neighborhood detail without changing alpha",()=>{const px=checker(4,4),out=run("localContrast",4,4,px,{radius:1,strength:2});expect(out.data).not.toEqual(px);expect([...out.data].filter((_,i)=>i%4===3)).toEqual(Array(16).fill(255));});
test("Sobel gradient emits edge strength and metrics",()=>{const px=checker(4,4),out=run("gradient",4,4,px);expect(out.stats.maxDifference).toBeGreaterThan(0);expect(out.data.some((x:number,i:number)=>i%4===0&&x>0)).toBe(true);});
test("perfect mirrored symmetry has zero difference score",()=>{const px=[20,20,20,255,40,40,40,255,40,40,40,255,20,20,20,255];const out=run("symmetry",4,1,px,{axis:"vertical"});expect(out.stats.meanDifference).toBe(0);});
test("noise estimator reports channel residuals",()=>{const out=run("noise",4,4,checker(4,4));expect(out.stats.method).toContain("second-difference");expect(out.stats.channelRms).toHaveLength(3);});
test("seam detector reports boundary score and temperature honors region",()=>{const px=checker(4,4),seam=run("seam",4,4,px),temp=run("temperature",4,4,px,{region:{x:0,y:0,w:2,h:2}});expect(seam.stats.comparedPixels).toBeGreaterThan(0);expect(temp.stats.sampledPixels).toBe(4);expect(temp.stats.estimatedKelvin).toBeGreaterThanOrEqual(1667);});
test("worker rejects dimensions above configured bound",()=>{const out=run("gradient",2001,2000,[]);expect(out.error).toContain("4-megapixel");});
