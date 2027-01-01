import { expect, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { test } from "./phase6b5";
import { click, downloadBytes, frameFromSample, fxc, gradientEnergy, parseWav, px, rms, sampleFrame, upload } from "./media-6b6";

const active = fxc("marker-audio-6b9c2.webm");
const land = fxc("silent-landscape-corrected.webm");
const cuts = fxc("blackmix-silent-corrected.webm");
const second = fxc("blackmix-corrected.webm");
const result = (p: Page) => p.getByTestId("result-download");
const fill = (p: Page, label: string | RegExp, value: number | string) => p.getByLabel(label).fill(String(value));
const meta = (p: Page) => expect(p.getByText(/\d\.\d{3} s · \d+ × \d+/)).toBeVisible({ timeout: 30000 });
const log = (data: unknown) => console.log("Evidence " + JSON.stringify(data));
const typeOf = (name: string) => name.endsWith(".webm") ? "video/webm" : "video/mp4";
type Output = { name: string; bytes: Buffer };
const source = { name: "source.webm", bytes: readFileSync(land) };

test.beforeEach(async ({ page, browser }) => {
  log({ version: browser.version() });
  page.on("pageerror", e => log({ pageError: e.message }));
  page.on("console", m => { if (m.type() === "error") log({ consoleError: m.text() }); });
});
test.afterEach(async ({ page }, info) => {
  log({ alerts: await page.locator('[role="alert"]').allTextContents() });
  await info.attach("state", { body: await page.screenshot(), contentType: "image/png" });
});
async function output(page: Page, action: string) {
  await expect(result(page)).toHaveCount(0);
  await click(page, action);
  // Failed visibility assertions take full-page accessibility snapshots.
  // Wait through real-time recording before downloadBytes asserts visibility.
  if (action === "Merge clips" && page.context().browser()?.browserType().name() === "firefox") {
    await result(page).waitFor({ state: "visible", timeout: 30000 });
  }
  const file = await downloadBytes(page);
  await test.info().attach(file.name, { body: file.bytes, contentType: file.name.endsWith(".wav") ? "audio/wav" : file.name.endsWith(".csv") ? "text/csv" : typeOf(file.name) });
  log({ download: file.name, bytes: file.bytes.length });
  return file;
}
async function segment(page: Page, start: number, end: number) {
  await fill(page, "Start (seconds)", start);
  await fill(page, "End (seconds)", end);
}

// Decode a separate local copy in presentation order. Record every callback, including
// frames with no marker. The generated 320px fixture moves 68 px/s, from center x=23.5.
async function timeline(page: Page, file: Output, audio: boolean, packetMarkers = false) {
  expect(file.name).toMatch(/\.(webm|mp4)$/);
  const data = await page.evaluate(async ({ encoded, type, audio, packetMarkers }) => {
    const bytes = Uint8Array.from(atob(encoded), c => c.charCodeAt(0));
    const url = URL.createObjectURL(new Blob([bytes], { type }));
    const v = document.createElement("video"), c = document.createElement("canvas");
    c.width = 320; c.height = 180;
    const ctx = c.getContext("2d", { willReadFrequently: true })!;
    const frames: { t: number; marker: number | null; red: number }[] = [];
    try {
      v.muted = true; v.playbackRate = 0.5; v.src = url;
      await new Promise<void>((resolve, reject) => {
        const timer = setTimeout(() => reject(Error("Playback stalled")), 30000);
        v.onended = () => { clearTimeout(timer); resolve(); };
        v.onerror = () => reject(Error(v.error?.message));
        const sample = (image: HTMLVideoElement | VideoFrame, t: number) => {
          ctx.drawImage(image, 0, 0);
          const pixels = ctx.getImageData(0, 70, 320, 40).data;
          let count = 0, sum = 0;
          for (let i = 0; i < pixels.length; i += 4) {
            if (pixels[i] > 175 && pixels[i] > 1.8 * pixels[i+1] && pixels[i] > 1.8 * pixels[i+2]) {
              count++; sum += (i / 4) % 320;
            }
          }
          frames.push({ t, marker: count > 250 ? (sum / count - 23.5) / 68 : null, red: ctx.getImageData(300, 50, 1, 1).data[0] });
        };
        const step: VideoFrameRequestCallback = (_, m) => {
          sample(v, m.mediaTime);
          v.requestVideoFrameCallback(step);
        };
        if (packetMarkers && type === "video/webm") {
          // Firefox can present a newer image between rVFC and drawImage.
          // Pair each VP8 image with its own WebM presentation timestamp.
          const view = new DataView(bytes.buffer);
          const decoder = new VideoDecoder({
            output(frame) {
              try { sample(frame, frame.timestamp / 1e6); } finally { frame.close(); }
            },
            error: reject,
          });
          decoder.configure({ codec: "vp8" });
          let base = 0;
          function vint(pos: number) {
            const length = Math.clz32(bytes[pos]) - 23;
            if (length < 1 || length > 8) throw Error("Invalid WebM integer");
            let value = bytes[pos] & (255 >> length);
            for (let i = 1; i < length; i++) value = value * 256 + bytes[pos+i];
            return { value, next: pos + length };
          }
          function scan(pos: number, end: number) {
            while (pos < end) {
              const tag = vint(pos);
              const size = vint(tag.next);
              const start = size.next;
              pos = Math.min(end, start + size.value);
              // Segment, Cluster and BlockGroup in Firefox MediaRecorder output.
              if ([0x8538067, 0xf43b675, 0x20].includes(tag.value)) scan(start, pos);
              if (tag.value === 0x67) {
                base = 0;
                for (let i = start; i < pos; i++) base = base * 256 + bytes[i];
              }
              if (tag.value !== 0x23 && tag.value !== 0x21) continue;
              const track = vint(start);
              if (track.value !== 1) continue;
              if (bytes[track.next + 2] & 6) throw Error("Unexpected laced video");
              const data = bytes.subarray(track.next + 3, pos);
              decoder.decode(new EncodedVideoChunk({
                data, type: data[0] & 1 ? "delta" : "key",
                timestamp: (base + view.getInt16(track.next)) * 1000,
              }));
            }
          }
          scan(0, bytes.length);
          const playbackEnd = v.onended;
          v.onended = async event => {
            try { await decoder.flush(); decoder.close(); playbackEnd.call(v, event); }
            catch (error) { reject(error); }
          };
          v.play().catch(reject);
          return;
        }
        v.requestVideoFrameCallback(step);
        v.play().catch(reject);
      });
      let sound;
      if (audio) {
        const ac = new OfflineAudioContext(2, 1, 48000);
        const buf = await ac.decodeAudioData(bytes.buffer);
        const pcm = buf.getChannelData(0), windows = [];
        for (let i = 0; i + 4800 <= pcm.length; i += 4800) {
          let power = 0, crossings = 0;
          for (let j = i; j < i+4800; j++) {
            power += pcm[j] ** 2;
            if (j > i && pcm[j-1] < 0 && pcm[j] >= 0) crossings++;
          }
          // Use spectral energy so extra zero crossings from lossy encoding
          // do not masquerade as a frequency shift.
          const energy = (hz: number) => {
            let re = 0, im = 0;
            for (let j = 0; j < 4800; j++) {
              const angle = 2 * Math.PI * hz * j / 48000;
              re += pcm[i+j] * Math.cos(angle); im += pcm[i+j] * Math.sin(angle);
            }
            return (re*re + im*im) * 2 / (4800 * power || 1);
          };
          const bins = [220,440].flatMap(h => [-20,-10,0,10,20].map(delta => ({ hz:h+delta, power:energy(h+delta) })));
          windows.push({ t:i/48000+.05, rms:Math.sqrt(power/4800), crossings, peak:bins.sort((a,b)=>b.power-a.power)[0] });
        }
        sound = { channels: buf.numberOfChannels, duration: buf.duration, windows };
      }
      return { frames, width: v.videoWidth, height: v.videoHeight, duration: v.duration, sound };
    } finally { v.pause(); URL.revokeObjectURL(url); }
  }, { encoded: file.bytes.toString("base64"), type: typeOf(file.name), audio, packetMarkers });
  log(data);
  expect([data.width, data.height]).toEqual([320, 180]);
  expect(data.frames.length).toBeGreaterThan(data.duration * 8);
  expect(data.frames[0].t).toBeLessThan(.1);
  expect(data.duration - data.frames.at(-1)!.t).toBeLessThan(.2);
  return data;
}
function tone(data: Awaited<ReturnType<typeof timeline>>, start: number, end: number, hz: number) {
  const windows = data.sound!.windows.filter(w => w.t > start + .2 && w.t < end - .2);
  expect(windows.length).toBeGreaterThan(5);
  for (const w of windows) {
    expect(w.rms).toBeGreaterThan(.015);
    expect(Math.abs(w.peak.hz - hz)).toBeLessThanOrEqual(20);
    expect(w.peak.power).toBeGreaterThan(.45);
  }
}
test("video-trimmer decodes disjoint ranges with sound on reuse", async ({ page, open }) => {
  await open("video-trimmer");
  await upload(page, active); await meta(page);
  for (const start of [0, 2]) {
    const end = start + 1.5;
    await segment(page, start, end);
    const data = await timeline(page, await output(page, "Trim video"), true);
    // 30fps source, 24fps output. Allow one source and two capture intervals
    // for start/end scheduling, plus one pixel of marker quantization.
    const epsilon = 1/30 + 2/24 + 1/68;
    expect(Math.abs(data.duration - 1.5)).toBeLessThan(epsilon);
    const marks = data.frames.map(f => f.marker);
    expect(marks).not.toContain(null);
    expect(Math.abs(marks[0]! - start)).toBeLessThan(epsilon);
    expect(Math.abs(marks.at(-1)! - end)).toBeLessThan(epsilon);
    for (const f of data.frames) {
      expect(f.marker!).toBeGreaterThanOrEqual(start - 1/30);
      expect(f.marker!).toBeLessThanOrEqual(end + 1/30);
      expect(Math.abs(f.marker! - start - f.t)).toBeLessThan(epsilon);
    }
    tone(data, 0, 1.5, 440);
  }
});

test("video-audio-extractor rejects silent input then extracts stereo PCM matching source", async ({ page, open }) => {
  await open("video-audio-extractor");
  await upload(page, land); await meta(page);
  await click(page, "Extract audio");
  await expect(page.getByRole("alert").filter({ hasText: /no audio/i })).toBeVisible({ timeout: 30000 });
  await expect(result(page)).toHaveCount(0);
  await click(page, "Reset");
  await upload(page, active); await meta(page);
  await segment(page, 0, 3);
  const { name, bytes } = await output(page, "Extract audio");
  expect(name).toMatch(/\.wav$/);
  expect(bytes.toString("ascii",0,4)).toBe("RIFF");
  expect(bytes.toString("ascii",8,12)).toBe("WAVE");
  expect(bytes.readUInt32LE(4)).toBe(bytes.length - 8);
  const wav = parseWav(bytes);
  const sourceAudio = await page.evaluate(async encoded => {
    const ctx = new OfflineAudioContext(2, 1, 44100);
    const b = await ctx.decodeAudioData(Uint8Array.from(atob(encoded), x => x.charCodeAt(0)).buffer);
    const s = b.getChannelData(0).slice(44100, 88200);
    return { channels:b.numberOfChannels, hz:s.filter((x,i)=>i>0 && s[i-1]<0 && x>=0).length };
  }, readFileSync(active).toString("base64"));
  const channels = wav.channels_.map(samples => {
    const windows = [];
    for (let i = 4410; i + 4410 <= samples.length - 4410; i += 4410) {
      const part = samples.slice(i, i+4410);
      windows.push({ rms: rms(part), hz: part.filter((x,j)=>j>0 && part[j-1]<0 && x>=0).length * 10 });
    }
    return windows;
  });
  log({ sourceAudio, rate:wav.sampleRate, duration:wav.duration, channels });
  expect([wav.format,wav.bits,wav.sampleRate,wav.channels]).toEqual([1,16,44100,sourceAudio.channels]);
  expect(Math.abs(sourceAudio.hz - 440)).toBeLessThan(2);
  expect(Math.abs(wav.duration - 3)).toBeLessThan(.15);
  expect(wav.frames * wav.channels * 2 + 44).toBe(bytes.length);
  for (const channel of channels) for (const w of channel) {
    expect(w.rms).toBeGreaterThan(.03);
    expect(Math.abs(w.hz - sourceAudio.hz)).toBeLessThan(15);
  }
});

function checkWebMTimeline(data: Awaited<ReturnType<typeof timeline>>, seconds: number) {
  expect(data.frames.map(f => Math.round(f.t * 1000))).toEqual(
    Array.from({ length: seconds * 30 }, (_, i) => Math.round(i * 1000 / 30))
  );
  expect(Math.abs(data.sound!.duration - data.frames.at(-1)!.t)).toBeLessThan(.1);
}

test("video-loop-maker repeats the selected marker sequence twice then three times with audio", async ({ page, open }) => {
  await open("video-loop-maker");
  await upload(page, active); await meta(page);
  await segment(page, 0, 1.5);
  for (const repeats of [2,3]) {
    await fill(page, /Repetitions/, repeats);
    const exported = await output(page, "Create loop");
    const data = await timeline(page, exported, true, true);
    if (exported.name.endsWith(".webm")) checkWebMTimeline(data, repeats * 1.5);
    const groups = [data.frames.slice(0,1)];
    for (const f of data.frames.slice(1)) {
      if (groups.at(-1)!.at(-1)!.marker! - f.marker! > .75) groups.push([]);
      groups.at(-1)!.push(f);
    }
    expect(groups).toHaveLength(repeats);
    expect(Math.abs(data.duration - repeats*1.5)).toBeLessThan(.2);
    for (const [i, group] of groups.entries()) {
      expect(Math.abs(group[0].t - i*1.5)).toBeLessThan(.2);
      expect(group[0].marker!).toBeLessThan(.15);
      expect(group.at(-1)!.marker!).toBeGreaterThan(1.3);
      expect(group.length).toBeGreaterThan(10);
      for (const f of group) {
        expect(f.marker).not.toBeNull();
        expect(f.marker!).toBeLessThan(1.55);
        expect(Math.abs(f.marker! - (f.t - group[0].t))).toBeLessThan(.2);
      }
      tone(data,i*1.5,(i+1)*1.5,440);
    }
  }
});

async function frame(page: Page, file: Output, seconds: number, width=320, height=180) {
  const sample = await sampleFrame(page, file.bytes, seconds, 512, typeOf(file.name), .5);
  expect([sample.w, sample.h]).toEqual([width, height]);
  return frameFromSample(sample);
}

test("video-blur-tool changing the radius restores fine detail", async ({ page, open }) => {
  await open("video-blur-tool");
  await upload(page, land); await meta(page);
  const detail = gradientEnergy(await frame(page, source, 2));
  const energies: number[] = [];
  for (const radius of [15,1]) {
    await fill(page, /Blur radius/, radius);
    const file = await output(page, "Apply blur");
    const f = await frame(page, file, 2);
    const energy = gradientEnergy(f);
    log({ radius, detail, energy });
    expect(energy).toBeGreaterThan(.1);
    energies.push(energy);
  }
  expect(energies[0]).toBeLessThan(.6*detail);
  expect(energies[1]).toBeGreaterThan(1.5*energies[0]);
  expect(energies[1]).toBeGreaterThan(.6*detail);
});

test("video-border-padding changes all four insets and colors without shifting the inner image", async ({ page, open }) => {
  await open("video-border-padding");
  await upload(page, land); await meta(page);
  const ref = await frame(page, source, 2);
  for (const [pad,border,bg,ring] of [[20,4,"#00ff00","#0000ff"],[8,10,"#ff0000","#00ff00"]] as const) {
    await fill(page, "Padding (px)", pad); await fill(page, "Border (px)", border);
    await fill(page, "Background color", bg); await fill(page, "Border color", ring);
    const inset = pad+border;
    const file = await output(page, "Add border & padding");
    const f = await frame(page, file, 2, 320+2*inset,180+2*inset);
    const bands = Array.from({length:inset+2},(_,i)=>[
      px(f,i,inset+60), px(f,f.w-1-i,inset+60), px(f,inset+200,i), px(f,inset+200,f.h-1-i),
    ]);
    let error = 0;
    for (let y=0;y<180;y++) for (let x=0;x<320;x++) {
      const p = px(f,x+inset,y+inset);
      px(ref,x,y).forEach((v,i)=>{error+=Math.abs(v-p[i]);});
    }
    const mae=error/(320*180*3);
    log({pad,border,bg,ring,bands,mae});
    expect(mae).toBeLessThan(10);
    for (const [i,row] of bands.entries()) {
      const target=i<pad?bg:i<inset?ring:"#20304a";
      for (const rgb of row) for (const [ch,val] of rgb.entries()) {
        expect(Math.abs(val-parseInt(target.slice(1+2*ch,3+2*ch),16))).toBeLessThan(80);
      }
    }
  }
});

test("video-merger reverses distinct clips and the corresponding audio at the splice", async ({ page, open }) => {
  await open("video-merger");
  await upload(page,[active,second]);
  await fill(page,"Output width",320); await fill(page,"Output height",180);
  for (const reverse of [false,true]) {
    if (reverse) await click(page,"Move blackmix-corrected.webm up");
    await expect(page.locator("form ol li").first()).toContainText(reverse?"blackmix-corrected.webm":"marker-audio-6b9c2.webm");
    const merged = await output(page,"Merge clips");
    const data = await timeline(page, merged, true, true);
    // A held opening frame can pass all the point samples, especially on black.
    // Check the actual WebM packet spacing, independent of playback callbacks.
    if (merged.name.endsWith(".webm")) {
      checkWebMTimeline(data, 8);
      const gaps = data.frames.slice(1).map((frame, i) => Math.round((frame.t - data.frames[i].t) * 1000));
      expect(Math.max(...gaps)).toBeLessThan(200);
    }
    expect(Math.abs(data.duration-8)).toBeLessThan(.45);
    for (const [i,marker] of [!reverse,reverse].entries()) {
      const start = i*4;
      for (const offset of [.25,1.5,2.5,3.75]) {
        const t = start+offset;
        const f = data.frames.reduce((a,b)=>Math.abs(a.t-t)<=Math.abs(b.t-t)?a:b);
        expect(Math.abs(f.t-t)).toBeLessThan(1/15);
        if (marker) {
          expect(f.marker).not.toBeNull();
          expect(Math.abs(f.marker!-offset)).toBeLessThan(.2);
        } else {
          expect(f.marker).toBeNull();
          if (offset>1 && offset<3) expect(f.red).toBeGreaterThan(220);
          else expect(f.red).toBeLessThan(20);
        }
      }
      tone(data,start,start+4,marker?440:220);
    }
    const transition = data.frames.find(f=>(f.marker!==null)===reverse);
    expect(Math.abs(transition!.t-4)).toBeLessThan(.2);
  }
});

test("video-timestamp-overlay moves the running clock and applies a new offset", async ({ page, open }) => {
  await open("video-timestamp-overlay");
  await upload(page, land);
  await fill(page,/Text size/,24);
  for (const [position,offset] of [["Top right",0],["Bottom right",60]] as const) {
    await page.getByLabel("Position").selectOption(position);
    await fill(page,"Starting time (seconds)",offset);
    const file = await output(page,"Export timestamped video");
    for (const t of [1.5,2.5]) {
      const f = await frame(page,file,t);
      const ref = await frame(page,source,t);
      const text = "00:0"+(offset/60)+":0"+Math.floor(t);
      const mask = await page.evaluate(({text,top})=>{
        const c=document.createElement("canvas"); c.width=320;c.height=180;
        const ctx=c.getContext("2d")!;
        ctx.font="600 24px monospace"; ctx.textAlign="right"; ctx.textBaseline=top?"top":"bottom";
        ctx.fillText(text,310.4,top?9.6:170.4);
        return Array.from(ctx.getImageData(0,0,320,180).data).filter((_,i)=>i%4===3);
      },{text,top:position==="Top right"});
      let matched=0,visible=0,expected=0,outside=0,error=0;
      for (let y=0;y<180;y++) for (let x=0;x<320;x++) {
        const rgb=px(f,x,y), white=rgb.every(v=>v>160);
        if (y>=45 && y<135) px(ref,x,y).forEach((v,i)=>{error+=Math.abs(v-rgb[i]);});
        if (x<180) continue;
        const intended=position==="Top right"?y<45:y>=135;
        if (!intended) {if(white)outside++;continue;}
        const ink=mask[y*320+x]>150;
        if(ink)expected++;
        if(white)visible++;
        if(ink&&white)matched++;
      }
      const similarity=2*matched/(expected+visible), mae=error/(320*90*3);
      log({position,t,text,expected,visible,matched,outside,similarity,mae});
      expect(visible).toBeGreaterThan(150);
      expect(similarity).toBeGreaterThan(.9);
      expect(outside).toBeLessThan(10);
      expect(mae).toBeLessThan(10);
    }
  }
});

test("video-scene-change-detector replaces two known cuts with a continuous scene and resets", async ({ page, open }) => {
  await open("video-scene-change-detector");
  for (const file of [cuts,land]) {
    await upload(page,file);
    await expect(result(page)).toHaveCount(0);
    await expect(page.getByText(/candidates from/)).toHaveCount(0);
    await fill(page,/Sensitivity threshold/,30);
    await fill(page,/Minimum sample interval/,.25);
    const csv = await output(page,"Detect scene changes");
    expect(csv.name).toMatch(/scene-changes\.csv$/);
    const [header,...lines]=csv.bytes.toString("utf8").trim().split(/\r?\n/);
    expect(header).toBe("timestamp_seconds,mean_rgb_difference");
    const rows=lines.map(l=>l.split(",").map(Number));
    log({file,rows});
    expect(rows.length).toBe(file===cuts?2:0);
    await expect(page.getByRole("button",{name:/% difference/})).toHaveCount(rows.length);
    for(const [i,[t,score]] of rows.entries()) {
      expect(Math.abs(t-[1,3][i])).toBeLessThanOrEqual(.25);
      expect(score).toBeGreaterThan(.8);
    }
  }
  await click(page,"Reset");
  await expect(result(page)).toHaveCount(0);
  await expect(page.getByLabel("Scene preview")).toHaveCount(0);
});

