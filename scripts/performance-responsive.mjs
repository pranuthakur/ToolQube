// node scripts/performance-responsive.mjs [optional route(s)]
// Resize the live document so controls and preview state survive breakpoint changes.
import { chromium } from "playwright";
import { mkdir, writeFile } from "node:fs/promises";
import sharp from "sharp";
import { liveSections, liveTools } from "../src/lib/tools.ts";

const baseURL = process.env.TOOLQUBE_BASE_URL || "http://localhost:3100";
const out = "qa/results/performance/responsive";
await mkdir(out, { recursive: true });
const tools = "merge-pdf image-resizer image-compressor word-counter csv-to-json docx-to-text json-formatter audio-trimmer video-trimmer mortgage-calculator pomodoro-timer css-flexbox-generator".split(" ");
for (const slug of tools) if (!liveTools().some(t => t.slug === slug)) throw Error(slug);
const routes = ["/", "/tools", "/features", "/about", ...liveSections().map(s => "/categories/"+s), ...tools.map(s => "/tools/"+s)];
const widths = [360,390,430,768,1024,1280,1440,1920];
const selected = process.argv.slice(2);
const browser = await chromium.launch();
const report = { browser: browser.version(), widths, checks: [], errors: [] };

async function inspect(theme) {
  await document.fonts.ready;
  await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  const root = document.querySelector("dialog[open]") || document.documentElement;
  const active = document.activeElement, style = getComputedStyle(active);
  const focus = active.matches(":focus-visible") &&
    ((style.outlineStyle !== "none" && parseFloat(style.outlineWidth)>0) || style.boxShadow !== "none");
  const issues = [], small = [], covered = [];
  if (!document.documentElement.classList.contains(theme)) issues.push("theme");
  if (root.scrollWidth > root.clientWidth+1) issues.push("overflow "+(root.scrollWidth-root.clientWidth)+"px");
  if (!matchMedia("(prefers-reduced-motion: reduce)").matches || parseFloat(style.transitionDuration)>0.001) issues.push("motion");
  for (const el of root.querySelectorAll("button,input:not([type=file]),select,textarea,audio,video,[role=button]")) {
    const b=el.getBoundingClientRect();
    if (b.width<2 || b.height<2 || getComputedStyle(el).visibility==="hidden") continue;
    const id = (el.getAttribute("aria-label") || el.textContent.trim() || el.id || el.tagName).slice(0,45);
    if (el.matches("button,[role=button]") && Math.min(b.width,b.height)<24) small.push(id);
    // Intentional scrollable pill rows can extend past the viewport.
    let scrollable=false;
    for (let p=el.parentElement; p && p!==root; p=p.parentElement) {
      const overflow=getComputedStyle(p).overflowX;
      if (["auto","scroll"].includes(overflow) && p.scrollWidth>p.clientWidth) {scrollable=true;break;}
      if (["hidden","clip"].includes(overflow)) {
        const bounds=p.getBoundingClientRect();
        if (b.left<bounds.left-2 || b.right>bounds.right+2) {issues.push("clipped "+id);break;}
      }
    }
    if (scrollable) continue;
    if (b.left< -2 || b.right>innerWidth+2) issues.push("offscreen "+id);
    if (el.matches("button") && el.scrollWidth>el.clientWidth+2) issues.push("button text "+id);
    const x=b.left+b.width/2, y=b.top+b.height/2;
    if (y>0 && y<innerHeight && !el.disabled && getComputedStyle(el).pointerEvents!=="none") {
      const top=document.elementFromPoint(x,y);
      if (top && !el.contains(top) && !top.contains(el)) covered.push(id);
    }
  }
  return {focus, issues, small, covered};
}

// Two seconds of deterministic mono PCM.
const wav=Buffer.alloc(32044);
wav.write("RIFF"); wav.writeUInt32LE(wav.length-8,4); wav.write("WAVEfmt ",8);
for(const [offset,value] of [[16,16],[20,1],[22,1],[24,8000],[28,16000],[32,2],[34,16],[40,32000]]) wav.writeUInt16LE(value,offset);
wav.write("data",36);
for(let i=44;i<wav.length;i+=2) wav.writeInt16LE((i%32<16?1:-1)*12000,i);

async function verify(page,route,theme) {
  const button = name => page.getByRole("button",{name,exact:true});
  const upload = page.locator('input[type="file"]');
  const shot = route.slice(1).replaceAll("/","-") || "home";
  async function scan(state, capture=false) {
    for (const width of widths) {
      await page.setViewportSize({width,height:width<768?844:900});
      const row={route,theme,width,state,...await page.evaluate(inspect,theme)};
      if (state==="initial" && !row.focus) row.issues.push("keyboard focus");
      report.checks.push(row);
      if ((capture && [390,1280].includes(width)) || row.issues.length) {
        await page.screenshot({path:out+"/"+[shot,state,theme,width].join("-")+".jpg",quality:82});
      }
    }
  }
  await page.setViewportSize({width:360,height:844});
  const res=await page.goto(route,{waitUntil:"domcontentloaded"});
  if (res.status()!==200) throw Error("HTTP "+res.status());
  await page.locator('[data-app-ready=true]').waitFor({state:"attached"});
  if (route.startsWith("/tools/")) await page.locator('[data-tool-ready=true]').waitFor({state:"attached"});
  await page.locator("html."+theme).waitFor({state:"attached"});
  await page.keyboard.press("Tab");
  await scan("initial",["/","/tools","/categories/image"].includes(route));
  if (route==="/" || route==="/tools" || route==="/categories/image") {
    await page.locator('main input[aria-label^="Search"]').first().fill("image resizer");
    if (route==="/") await page.getByRole("button",{name:/Image Resizer/}).first().waitFor();
    else await page.locator('main [aria-live="polite"]').filter({hasText:"image resizer"}).first().waitFor();
    await scan("search",route==="/");
  }
  if (route==="/tools/image-resizer") {
    const buffer=await sharp({create:{width:800,height:600,channels:3,background:"#BC5636"}}).png().toBuffer();
    await upload.setInputFiles({name:"fixture.png",mimeType:"image/png",buffer});
    await page.locator("#resize-w").fill("400");
    await scan("settings");
    await button("Resize image").click();
    await button("Preview Result").click();
    await page.getByRole("dialog").getByAltText("Generated image").waitFor();
    await scan("preview",true);
    await page.keyboard.press("Escape");
    await page.getByRole("dialog").waitFor({state:"hidden"});
  }
  if (route==="/tools/audio-trimmer" || route==="/tools/video-trimmer") {
    const audio=route.includes("audio");
    await upload.setInputFiles(audio?{name:"fixture.wav",mimeType:"audio/wav",buffer:wav}:"qa/mission400-colors.webm");
    await page.getByLabel("Start (seconds)").fill("0.25");
    if (audio) await button("Generate WAV").click();
    await page.locator(audio?"audio[controls]":"video[controls]").first().scrollIntoViewIfNeeded();
    await scan("media",!audio);
  }
}

try {
  for (const theme of ["light","dark"]) {
    const page=await browser.newPage({baseURL, colorScheme:theme, reducedMotion:"reduce"});
    await page.addInitScript(t=>localStorage.setItem("theme",t),theme);
    for (const route of routes.filter(r=>!selected.length || selected.includes(r))) {
      try { await verify(page,route,theme); }
      catch (err) { report.errors.push({route,theme,error:err.message}); }
    }
    await page.close();
    await writeFile(out+(selected.length?"/subset.json":"/report.json"),JSON.stringify(report,null,2)+"\n");
  }
} finally { await browser.close(); }
const failures=report.checks.filter(row=>row.issues.length);
console.log(report.checks.length,"checks",failures.length,"geometry, focus or motion failures",report.errors);
if (report.errors.length || failures.length || !report.checks.length) process.exitCode=1;
