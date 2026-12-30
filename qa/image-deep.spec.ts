import { test, expect, type Page } from "@playwright/test";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import JSZip from "jszip";
import sharp from "sharp";
import cases from "./image-cases.json";
import { gotoTool } from "./readiness";

const sample = (name: string) => join(__dirname, "image-samples", name);
const root = (page: Page) => page.locator("[data-tool-ready=true]");
const files = (page: Page) => root(page).locator("input[type=file]");
const button = (page: Page, name: string) => root(page).getByRole("button", { name, exact: true }).first();
const results = (page: Page) => root(page).getByTestId("result-download");
async function grab(page: Page, target = results(page).first()) {
  await expect(target).toBeVisible({timeout:15000});
  const [d] = await Promise.all([page.waitForEvent("download"), target.click()]);
  return { name: d.suggestedFilename(), bytes: readFileSync(await d.path()) };
}
async function range(page: Page, value: number, index = 0) {
  await root(page).locator("input[type=range]").nth(index).evaluate((el, n) => {
    const input = el as HTMLInputElement;
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, String(n));
    input.dispatchEvent(new Event("input", { bubbles: true }));
  },value);
}
async function readRaster(bytes: Uint8Array) {
  const {data,info} = await sharp(bytes).ensureAlpha().raw().toBuffer({resolveWithObject:true});
  const pixel = (x:number,y:number) => [...data.subarray((y*info.width+x)*4,(y*info.width+x)*4+4)];
  return { pixel, width:info.width,height:info.height,data };
}

test("batch conversion retains duplicate stems and rejects unreadable members", async ({page})=>{
  await gotoTool(page,"image-batch-convert");
  await files(page).first().setInputFiles([
    {name:"same.png",mimeType:"image/png",buffer:readFileSync(sample("blocks.png"))},
    {name:"same.jpg",mimeType:"image/jpeg",buffer:readFileSync(sample("blocks.jpeg"))},
    {name:"same.png",mimeType:"image/png",buffer:readFileSync(sample("other.png"))},
    {name:"broken.png",mimeType:"image/png",buffer:Buffer.from("bad")},
  ]);
  await expect(root(page).getByText(/3 images queued/i)).toBeVisible();
  await expect(page.locator(".toast").filter({hasText:/skipped|unreadable/i}).first()).toBeVisible();
  await root(page).locator("select").first().selectOption("png");
  await button(page,"Convert all").click();
  const zip=await JSZip.loadAsync((await grab(page)).bytes,{checkCRC32:true});
  expect(Object.keys(zip.files)).toHaveLength(3);
  const widths=[];
  for(const member of Object.values(zip.files)) widths.push((await readRaster(await member.async("nodebuffer"))).width);
  expect(widths.sort()).toEqual([128,128,96]);
  await button(page,"Clear all").click();
  await expect(results(page)).toHaveCount(0);
});

for(const slug of ["image-converter","image-compressor","image-resizer","image-batch-convert"]) {
  test(slug+" refuses a mislabeled browser encoder fallback",async({page})=>{
    await gotoTool(page,slug);
    await files(page).first().setInputFiles(sample("blocks.png"));
    const action=button(page,cases.find(t=>t.slug===slug)!.action);
    await expect(action).toBeEnabled();
    await root(page).locator("select").last().selectOption("webp");
    await page.evaluate(()=>{
      const original=HTMLCanvasElement.prototype.toBlob;
      HTMLCanvasElement.prototype.toBlob=function(cb,type,q){original.call(this,cb,type==="image/webp"?"image/png":type,q)};
    });
    await action.click();
    await expect(page.locator(".toast").filter({hasText:/webp|encoder/i}).first()).toBeVisible();
    await expect(results(page)).toHaveCount(0);
    await root(page).locator("select").last().selectOption("png");
    await action.click();
    let bytes: Uint8Array=(await grab(page)).bytes;
    if(slug==="image-batch-convert")bytes=new Uint8Array(await (await JSZip.loadAsync(bytes)).file("blocks.png")!.async("nodebuffer"));
    expect((await readRaster(bytes)).pixel(24,24)).toEqual([224,32,16,255]);
  });
}

test("worker reset during decoding cannot resurrect a discarded result",async({page})=>{
  await gotoTool(page,"image-frequency-separation");
  await page.evaluate(()=>{
    const decode=window.createImageBitmap.bind(window);
    window.createImageBitmap=(async (...args: Parameters<typeof decode>)=>{
      await new Promise(r=>setTimeout(r,350));return decode(...args);
    }) as typeof decode;
  });
  await files(page).first().setInputFiles(sample("blocks.png"));
  await button(page,"Process image").click();
  await button(page,"Reset").click();
  await page.waitForTimeout(1100);
  await expect(results(page)).toHaveCount(0);
  await files(page).first().setInputFiles(sample("other.png"));
  await button(page,"Process image").click();
  expect((await readRaster((await grab(page)).bytes)).width).toBe(96);
});

for(const {slug,action,replace} of cases){
  if(replace)test(slug+" invalidates the download on replacement",async({page})=>{
    await gotoTool(page,slug);
    await files(page).first().setInputFiles(sample("blocks.png"));
    await button(page,action).click();
    await expect(results(page).first()).toBeVisible({timeout:15000});
    await files(page).first().setInputFiles(sample("other.png"));
    await expect(results(page)).toHaveCount(0,{timeout:1800});
    await button(page,action).click();
    await expect(results(page).first()).toBeVisible({timeout:15000});
    await expect(root(page)).toContainText(/other[._-]/i);
  });
  if(["image-gradient-magnitude-analyzer","image-noise-level-estimator","image-symmetry-analyzer","image-seam-detector","image-false-color","image-gradient-map","image-chroma-key"].includes(slug))
    test(slug+" keeps visible diagnostic pixels and partial alpha",async({page})=>{
      await gotoTool(page,slug);
      await files(page).first().setInputFiles(sample("blocks.png"));
      await button(page,action).click();
      const {pixel}=await readRaster((await grab(page)).bytes);
      expect(pixel(12,12)[3]).toBe(255);
      expect(pixel(64,48)[3]).toBe(128);
      expect(pixel(0,0)[3]).toBe(0);
    });
}

for(const slug of ["image-splitter","image-dpi-changer","image-color-picker","svg-to-png","image-alpha-mask-applicator","image-trim-transparent"]){
  test(slug+" can return to file selection after processing",async({page})=>{
    await gotoTool(page,slug);
    await files(page).first().setInputFiles(sample(slug==="svg-to-png"?"blocks.svg":"blocks.png"));
    if(slug==="image-alpha-mask-applicator"){
      await expect(files(page)).toHaveCount(1);
      await files(page).first().setInputFiles(sample("other.png"));
    }
    if(slug==="image-color-picker")await root(page).locator("canvas").click({position:{x:24,y:24}});
    else {
      await button(page,cases.find(t=>t.slug===slug)!.action).click();
      if(slug==="image-splitter")await button(page,"Download all as ZIP").click();
      await expect(results(page)).toHaveCount(1);
    }
    await expect(button(page,"Start over")).toBeVisible({timeout:2000});
    await button(page,"Start over").click();
    await expect(files(page).first()).toBeAttached({timeout:2000});
    await expect(results(page)).toHaveCount(0);
  });
}
test("splitter retains the original while rebuilding tiles",async({page})=>{
  await gotoTool(page,"image-splitter");
  await files(page).first().setInputFiles(sample("blocks.png"));
  await button(page,"Split into 4 tiles").click();
  await expect(button(page,"Download all as ZIP")).toBeVisible();
  await root(page).locator("select").first().selectOption("3x3");
  await button(page,"Split into 9 tiles").click();
  await expect(root(page).locator("img[alt^='tile-']")).toHaveCount(9);
});
test("DPI editor reports a truncated PNG",async({page})=>{
  await gotoTool(page,"image-dpi-changer");
  await files(page).first().setInputFiles({name:"broken.png",mimeType:"image/png",buffer:readFileSync(sample("blocks.png")).subarray(0,12)});
  await expect(page.locator(".toast").first()).toContainText(/read|decode|invalid/i);
});

test("GIF frames decode past LZW width transitions and retain order",async({page})=>{
  await gotoTool(page,"gif-maker");
  await files(page).first().setInputFiles(["blocks.png","other.png","noise.png"].map(sample));
  await expect(button(page,"Remove frame 3")).toBeVisible();
  await button(page,"Build animated GIF").click();
  const {bytes}=await grab(page);
  const gif=sharp(bytes,{animated:true});
  const meta=await gif.metadata();
  expect(meta.pages).toBe(3);
  expect(meta.delay).toEqual([500,500,500]);
  expect(meta.loop).toBe(0);
  const {data,info}=await gif.ensureAlpha().raw().toBuffer({resolveWithObject:true});
  const offset=(n:number)=>((n*meta.pageHeight!+meta.pageHeight!*.3|0)*info.width+Math.floor(info.width*.4))*4;
  expect(data[offset(0)]).toBeGreaterThan(180);
  expect(data[offset(1)+2]).toBeGreaterThan(155);
  expect(new Set(data.subarray(info.width*meta.pageHeight!*8)).size).toBeGreaterThan(7);
});
for(const slug of ["image-motion-blur","image-local-contrast-enhancer"]){
  test(slug+" leaves uniform opaque regions intact",async({page})=>{
    await gotoTool(page,slug);
    await files(page).first().setInputFiles(sample("blocks.png"));
    await button(page,cases.find(t=>t.slug===slug)!.action).click();
    const {pixel}=await readRaster((await grab(page)).bytes);
    expect(pixel(24,24)).toEqual([224,32,16,255]);
    expect(pixel(96,24)).toEqual([16,192,64,255]);
  });
}

// ---------- reuse / reset coverage for the remaining image tools ----------

const reuseCases:[string,string][]=[
  ["image-guided-filter","Process image"],
  ["image-local-contrast-enhancer","Process image"],
  ["image-color-temperature-estimator","Process image"],
  ["image-gradient-mask-generator","Process images"],
  ["image-alpha-premultiplication-converter","Process images"],
  ["image-upscaler","Create enlarged image"],
  ["image-sharpen","Sharpen image"],
  ["image-noise-reducer","Reduce noise"],
  ["image-annotator","Export annotated image"],
  ["image-border-frame","Export framed image"],
  ["image-meme-generator","Export meme"],
  ["image-perspective-transform","Correct perspective"],
  ["image-background-color","Export background image"],
  ["image-shadow-generator","Export shadow image"],
  ["image-contact-sheet","Build contact sheet"],
];
for(const [slug,action] of reuseCases){
  test(slug+" invalidates the download on replacement",async({page})=>{
    await gotoTool(page,slug);
    const inputs=files(page);
    if(slug==="image-contact-sheet")await inputs.first().setInputFiles([sample("blocks.png"),sample("other.png")]);
    else await inputs.first().setInputFiles(sample("blocks.png"));
    await button(page,action).click();
    await expect(results(page).first()).toBeVisible({timeout:20000});
    if(slug==="image-contact-sheet")await inputs.first().setInputFiles(sample("noise.png"));
    else await inputs.first().setInputFiles(sample("other.png"));
    await expect(results(page)).toHaveCount(0,{timeout:3000});
    await button(page,action).click();
    await expect(results(page).first()).toBeVisible({timeout:20000});
    if(slug==="image-contact-sheet")await expect(root(page)).toContainText("3 photos");
    else await expect(root(page)).toContainText(/other[._-]|noise[._-]/i);
  });
}

test("image-background-remover and image-color-replacer reset before a replacement image",async({page})=>{
  for(const [slug,action] of [["image-background-remover","Remove matching background"],["image-color-replacer","Replace matching color"]] as const){
    await gotoTool(page,slug);
    await files(page).first().setInputFiles(sample("blocks.png"));
    await button(page,action).click();
    await expect(results(page).first()).toBeVisible({timeout:20000});
    await button(page,"Start over").click();
    await expect(results(page)).toHaveCount(0);
    await files(page).first().setInputFiles(sample("other.png"));
    await button(page,action).click();
    await expect(results(page).first()).toBeVisible({timeout:20000});
    await expect(root(page)).toContainText(/other[._-]/i);
  }
});

test("image-alignment-tool invalidates outputs when the second image is replaced",async({page})=>{
  await gotoTool(page,"image-alignment-tool");
  await files(page).nth(0).setInputFiles(sample("blocks.png"));
  await files(page).nth(1).setInputFiles(sample("gray.png"));
  await button(page,"Process images").click();
  await expect(results(page).first()).toBeVisible({timeout:20000});
  await expect(root(page)).toContainText(/gray[._-]/i);
  await files(page).nth(1).setInputFiles(sample("blocks.png"));
  await expect(results(page)).toHaveCount(0,{timeout:3000});
  await button(page,"Process images").click();
  await expect(results(page).first()).toBeVisible({timeout:20000});
  await expect(root(page)).toContainText(/blocks[._-]/i);
});

test("image-watermark resets before a replacement image and reprocesses",async({page})=>{
  await gotoTool(page,"image-watermark");
  await files(page).first().setInputFiles(sample("blocks.png"));
  await button(page,"Apply watermark").click();
  await expect(results(page).first()).toBeVisible({timeout:20000});
  await button(page,"Choose different image").click();
  await expect(results(page)).toHaveCount(0);
  await files(page).first().setInputFiles(sample("other.png"));
  await button(page,"Apply watermark").click();
  await expect(results(page).first()).toBeVisible({timeout:20000});
  await expect(root(page)).toContainText(/other[._-]/i);
});

test("image-exif-remover clears state before a replacement image and reprocesses",async({page})=>{
  await gotoTool(page,"image-exif-remover");
  await files(page).first().setInputFiles(sample("exif-1.jpg"));
  await button(page,"Remove supported metadata").click();
  await expect(results(page).first()).toBeVisible({timeout:20000});
  await button(page,"Choose another image").click();
  await expect(results(page)).toHaveCount(0);
  await files(page).first().setInputFiles(sample("other.png"));
  await button(page,"Remove supported metadata").click();
  await expect(results(page).first()).toBeVisible({timeout:20000});
  await expect(root(page)).toContainText(/other[._-]/i);
});

test("image-comparator discards the difference view when either image is replaced",async({page})=>{
  await gotoTool(page,"image-comparator");
  await files(page).nth(0).setInputFiles(sample("blocks.png"));
  await files(page).nth(1).setInputFiles(sample("other.png"));
  await button(page,"Difference view").click();
  await expect(results(page).first()).toBeVisible({timeout:20000});
  await files(page).nth(0).setInputFiles(sample("noise.png"));
  await expect(results(page)).toHaveCount(0,{timeout:3000});
  await button(page,"Difference view").click();
  await expect(results(page).first()).toBeVisible({timeout:20000});
  await expect(root(page)).toContainText(/noise[._-]/i);
});

test("image-color-palette re-extracts on a replacement image and rejects unreadable input",async({page})=>{
  await gotoTool(page,"image-color-palette");
  await files(page).first().setInputFiles({name:"notes.txt",mimeType:"text/plain",buffer:Buffer.from("not an image")});
  await expect(page.locator(".toast").first()).toBeVisible();
  await files(page).first().setInputFiles(sample("blocks.png"));
  await expect(root(page).locator("text=/^#[0-9A-F]{6}$/").first()).toBeVisible({timeout:10000});
  await button(page,"Clear").click();
  await files(page).first().setInputFiles(sample("other.png"));
  await expect(root(page)).toContainText("other.png");
  await expect(root(page).locator("text=/^#[0-9A-F]{6}$/").first()).toBeVisible({timeout:10000});
});

test("image-to-base64 regenerates output for a replacement image and rejects unreadable input",async({page})=>{
  await gotoTool(page,"image-to-base64");
  await files(page).first().setInputFiles({name:"notes.txt",mimeType:"text/plain",buffer:Buffer.from("not an image")});
  await expect(page.locator(".toast").first()).toBeVisible();
  await files(page).first().setInputFiles(sample("blocks.png"));
  const output=root(page).locator("textarea[aria-label='Encoded output']");
  await expect(output).not.toHaveValue("",{timeout:10000});
  const first=await output.inputValue();
  expect(first.length).toBeGreaterThan(100);
  const [d]=await Promise.all([page.waitForEvent("download"),button(page,"Download .txt").click()]);
  expect(d.suggestedFilename()).toMatch(/\.b64\.txt$/);
  await button(page,"Clear").click();
  await files(page).first().setInputFiles(sample("other.png"));
  await expect(output).not.toHaveValue("",{timeout:10000});
  expect(await output.inputValue()).not.toBe(first);
});

test("gif-maker discards the result when a frame is removed and rebuilds",async({page})=>{
  await gotoTool(page,"gif-maker");
  await files(page).first().setInputFiles([sample("blocks.png"),sample("other.png"),sample("noise.png")]);
  await button(page,"Build animated GIF").click();
  await expect(results(page).first()).toBeVisible({timeout:20000});
  await root(page).locator("[aria-label='Remove frame 3']").click();
  await expect(results(page)).toHaveCount(0,{timeout:3000});
  await button(page,"Build animated GIF").click();
  await expect(results(page).first()).toBeVisible({timeout:20000});
});

test("svg-optimizer rejects non-SVG input and invalidates its output on a new file",async({page})=>{
  await gotoTool(page,"svg-optimizer");
  await files(page).first().setInputFiles(sample("blocks.png"));
  await expect(page.locator(".toast").filter({hasText:/skipped|unsupported|svg/i}).first()).toBeVisible();
  await files(page).first().setInputFiles(sample("blocks.svg"));
  await button(page,"Optimize SVG").click();
  const downloadBtn=root(page).getByRole("button",{name:"Download optimized SVG"});
  await expect(downloadBtn).toBeVisible({timeout:10000});
  await files(page).first().setInputFiles(sample("other.svg"));
  await expect(downloadBtn).toHaveCount(0,{timeout:3000});
  await button(page,"Optimize SVG").click();
  await expect(downloadBtn).toBeVisible({timeout:10000});
});

test("image-redaction clears regions and result on a replacement image",async({page})=>{
  await gotoTool(page,"image-redaction");
  await files(page).first().setInputFiles(sample("blocks.png"));
  const canvas=root(page).locator("canvas").first();
  await expect(canvas).toBeVisible({timeout:10000});
  const box=await canvas.boundingBox();
  expect(box).not.toBeNull();
  await page.mouse.move(box!.x+box!.width*0.3,box!.y+box!.height*0.3);
  await page.mouse.down();
  await page.mouse.move(box!.x+box!.width*0.6,box!.y+box!.height*0.6,{steps:5});
  await page.mouse.up();
  await button(page,"Apply redactions and export").click();
  await expect(results(page).first()).toBeVisible({timeout:20000});
  await files(page).first().setInputFiles(sample("other.png"));
  await expect(results(page)).toHaveCount(0,{timeout:3000});
});
