// Node 24. Run after both performance-audit.mjs sweeps, from the repository root.
// Read the raw LHRs rather than samples.json, which may describe a partial rerun.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { liveSections, liveTools } from "../src/lib/tools.ts";

const root = "qa/results/performance";
const phases = ["baseline", "optimized"];
const profiles = ["mobile", "desktop"];
const tools = "merge-pdf image-resizer image-compressor word-counter csv-to-json docx-to-text json-formatter audio-trimmer video-trimmer mortgage-calculator pomodoro-timer css-flexbox-generator".split(" ");
for (const slug of tools) assert(liveTools().some(t => t.slug === slug), slug);
const routes = ["/", "/tools", "/features", "/about", ...liveSections().map(s => "/categories/"+s), ...tools.map(s => "/tools/"+s)];
const repeated = new Set(["/", "/tools", "/categories/image", "/tools/merge-pdf", "/tools/image-resizer"]);
assert.equal(new Set(routes).size, 27);
const read = file => JSON.parse(fs.readFileSync(file,"utf8"));
const round = n => Number(n.toFixed(6));
const sorted = values => values.filter(Number.isFinite).sort((a,b) => a-b);
const median = values => {
  const a = sorted(values);
  return a.length ? round((a[Math.floor((a.length-1)/2)]+a[Math.floor(a.length/2)])/2) : null;
};
const mapKeys = (obj, fn) => Object.fromEntries(Object.keys(obj).map(k=>[k, fn(k)]));
const conditions = {};
const timestamps = new Set();
const limits = {
  minimum: {accessibility:95, bestPractices:100, seo:100},
  maximum: {lcp:2500, cls:0.1, fcp:1800, tbt:200, ttfb:800},
  mobilePerformance: {home:95, directory:90, category:90, tool:90},
};
function misses(m, route, profile) {
  const floor={...limits.minimum};
  if (profile==="mobile" && !["/features","/about"].includes(route)) {
    const family = route==="/"?"home":route==="/tools"?"directory":route.startsWith("/categories/")?"category":"tool";
    floor.performance=limits.mobilePerformance[family];
  }
  return [
    ...Object.keys(floor).filter(k=>m[k]!=null && m[k]<floor[k]),
    ...Object.keys(limits.maximum).filter(k=>m[k]!=null && m[k]>limits.maximum[k]),
  ];
}

function measure(phase, route, profile, rep) {
  const file=path.join(root,phase,[profile,route.slice(1).replaceAll("/","-")||"home",rep].join("-")+".json");
  const r=read(file);
  const { configSettings:c, environment:env, audits:a }=r;
  assert(!r.runtimeError, file+" failed");
  const url=new URL(r.requestedUrl);
  assert.equal(url.pathname+url.search+url.hash,route,file);
  assert.equal(r.finalDisplayedUrl,r.requestedUrl,file);
  assert.equal(c.formFactor,profile,file);
  assert.equal(c.disableStorageReset,false,file);
  assert(r.fetchTime && !timestamps.has(r.fetchTime),file+" repeated or missing fetchTime");
  timestamps.add(r.fetchTime);
  const settings={
    origin:url.origin, browser:env.hostUserAgent, networkUserAgent:env.networkUserAgent,
    lighthouse:r.lighthouseVersion, method:c.throttlingMethod, throttling:c.throttling,
    screen:c.screenEmulation, formFactor:c.formFactor, storageReset:!c.disableStorageReset,
    categories:c.onlyCategories, blocked:c.blockedUrlPatterns, locale:c.locale,
  };
  conditions[profile]??=settings;
  assert.deepEqual(settings,conditions[profile],file+" inconsistent Lighthouse conditions");
  const score=id=>{
    const n=r.categories[id].score;
    assert(Number.isFinite(n),file+" missing "+id);
    return Math.round(n*100);
  };
  const value=id=>a[id]?.numericValue;
  const items=id=>a[id]?.details?.items || [];
  const network=items("network-requests");
  assert(network.some(n=>n.resourceType==="Document" && n.statusCode===200 && n.url===r.requestedUrl),file+" missing successful document");
  const bytes=type=>network.reduce((sum,n)=>sum+(!type||n.resourceType===type?n.transferSize:0),0);
  const breakdown=items("lcp-breakdown-insight");
  const part=name=>breakdown.find(b=>b.type==="table")?.items.find(s=>s.subpart===name)?.duration;
  const node=breakdown.find(b=>b.type==="node");
  const long=items("long-tasks");
  const metrics={
    performance:score("performance"), accessibility:score("accessibility"), bestPractices:score("best-practices"), seo:score("seo"),
    fcp:value("first-contentful-paint"), lcp:value("largest-contentful-paint"), cls:value("cumulative-layout-shift"),
    tbt:value("total-blocking-time"), speedIndex:value("speed-index"), ttfb:part("timeToFirstByte")??null,
    simulatedTtfb:items("metrics")[0]?.timeToFirstByte??null, observedRenderDelay:part("elementRenderDelay")??null,
    html:bytes("Document"), js:bytes("Script"), css:bytes("Stylesheet"), fonts:bytes("Font"), transfer:bytes(),
    requests:network.length, rscRequests:network.filter(n=>/[?&]_rsc=/.test(n.url)).length,
    mainThread:value("mainthread-work-breakdown"), longTasks:long.length, longestTask:Math.max(0,...long.map(t=>t.duration)),
    observedLongTasks:items("main-thread-tasks").filter(t=>t.duration>50).length,
    dom:value("dom-size-insight")??value("dom-size"),
    unusedJs:items("unused-javascript").reduce((sum,t)=>sum+t.wastedBytes,0),
    benchmarkIndex:env.benchmarkIndex,
  };
  for(const [k,v] of Object.entries(metrics)) assert(v===null||Number.isFinite(v),file+" invalid "+k);
  return {
    metrics, at:r.fetchTime, warnings:r.runWarnings||[],
    lcpElement:node ? {selector:node.selector, label:node.nodeLabel} : null,
  };
}

function summarize(phase,route,profile) {
  const runs=Array.from({length:repeated.has(route)?3:1},(_,i)=>measure(phase,route,profile,i+1));
  const stats=fn=>mapKeys(runs[0].metrics,k=>{
    const values=runs.map(r=>r.metrics[k]);
    return values.includes(null)?null:round(fn(values));
  });
  const middle=stats(median);
  return {
    runs:runs.length, median:middle,
    ...(runs.length>1?{min:stats(v=>Math.min(...v)),max:stats(v=>Math.max(...v))}:{}),
    targetMisses:misses(middle,route,profile),
    unavailable:Object.keys(middle).filter(k=>middle[k]===null),
    samples:runs.map(({at,lcpElement,warnings})=>({at,lcpElement,...(warnings.length?{warnings}:{})})),
  };
}

function interactions(phase) {
  const file=path.join(root,phase,"interactions.json");
  if (!fs.existsSync(file)) return null;
  const raw=read(file);
  assert.equal(raw.phase,phase,file);
  return {
    browser:raw.browser, baseURL:raw.baseURL, conditions:raw.conditions, failures:raw.failures,
    scenarios:raw.scenarios.map(s=>{
      const groups=Map.groupBy(s.steps,t=>t.title.replace(/ \d+$/,""));
      return {
        name:s.name, route:s.route, viewport:s.viewport, errors:s.errors,
        steps:[...groups].map(([action,steps])=>({
          action, runs:steps.length, medianWallMs:median(steps.map(t=>t.wallMs)),
          reportedEvents:steps.filter(t=>Number.isFinite(t.maxEventMs)).length,
          medianMaxEventMs:median(steps.map(t=>t.maxEventMs)),
        })),
        traffic:s.traffic.filter(t=>t.requests || !/ \d+$/.test(t.step)),
        ...(s.snapshots.length?{snapshots:s.snapshots}:{}),
      };
    }),
  };
}

const pages=[];
for (const profile of profiles) for (const route of routes) {
  const [baseline,optimized]=phases.map(phase=>summarize(phase,route,profile));
  const delta=mapKeys(baseline.median,k=>baseline.median[k]===null || optimized.median[k]===null
    ? null : round(optimized.median[k]-baseline.median[k]));
  pages.push({profile,route,baseline,optimized,delta});
}
assert.equal(timestamps.size,148,"Expected 74 distinct Lighthouse reports per phase");
assert.equal(conditions.mobile.origin,conditions.desktop.origin);
assert.equal(conditions.mobile.browser,conditions.desktop.browser);
const paired=Object.fromEntries(phases.map(phase=>[phase,interactions(phase)]));
if (paired.baseline && paired.optimized) {
  for(const k of ["browser","baseURL","conditions"]) assert.equal(paired.baseline[k],paired.optimized[k],"Different interaction "+k);
}
const result={
  conditions, limits,
  conventions:[
    "Optimized minus baseline. Scores are points out of 100. Times are ms, transfers and unused JS are bytes, CLS is unitless. Single samples have no range.",
    "Five key routes have three fresh-context runs per profile and phase. Each metric is aggregated independently. Benchmark index reports host variability.",
    "TTFB and element render delay use the observed LCP breakdown. Simulated TTFB is separate. TBT comes directly from the Lighthouse total-blocking-time audit.",
    "Long tasks and longest task use the Lighthouse long-tasks audit. Observed long tasks count raw trace tasks above 50 ms. Script work is not an isolated hydration measurement.",
    "Target misses use medians. The performance score goal applies only to the specified mobile routes. No field INP or Core Web Vitals compliance is inferred.",
  ],
  pages, interactions:paired,
};
const tables=profiles.map(profile=>{
  const lines=[
    "### "+(profile==="mobile"?"Mobile":"Desktop"),
    "",
    "| Route | Performance | LCP ms | TBT ms | CLS | JS KiB | Requests | Main thread ms |",
    "|---|---:|---:|---:|---:|---:|---:|---:|",
  ];
  for(const {route,baseline,optimized} of pages.filter(p=>p.profile===profile)){
    const cells=["performance","lcp","tbt","cls","js","requests","mainThread"].map(k=>
      [baseline,optimized].map(({median:m})=>k==="cls"?m[k].toFixed(3):k==="js"?(m[k]/1024).toFixed(1):Math.round(m[k])).join(" → "));
    lines.push("| "+[route,...cells].join(" | ")+" |");
  }
  return lines.join("\n");
});
fs.writeFileSync("docs/seo-performance-comparison.json",JSON.stringify(result,null,2)+"\n");
fs.writeFileSync(path.join(root,"comparison.md"),"Baseline → optimized. Home, directory, Image category, Merge PDF and Image Resizer show medians of three runs per profile. Other routes have one run per profile.\n\n"+tables.join("\n\n")+"\n");
console.log(pages.length,"route/profile comparisons,",timestamps.size,"Lighthouse runs.");
for(const phase of phases) console.log(phase,"interaction failures",paired[phase]?.failures.length??"not collected");
