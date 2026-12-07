const { chromium } = require('playwright');
const R=(fg,bg)=>{if(!fg||!bg)return 'n/a';const L=(c)=>{const m=c.match(/[\d.]+/g).map(Number);const[r,g,b]=m.slice(0,3).map(v=>{v/=255;return v<=0.03928?v/12.92:Math.pow((v+0.055)/1.055,2.4)});return 0.2126*r+0.7152*g+0.0722*b};const l1=L(fg),l2=L(bg);return ((Math.max(l1,l2)+0.05)/(Math.min(l1,l2)+0.05)).toFixed(2)};
(async()=>{
const b=await chromium.launch();
for(const theme of ['light','dark']){
  const p=await (await b.newContext({viewport:{width:1440,height:900}})).newPage();
  await p.goto('http://localhost:3000/tools/split-pdf',{waitUntil:'networkidle'});
  // upload so .input fields + disabled btn exist
  await p.locator('.dropzone input[type=file]').first().setInputFiles('qa/fixtures/split6.pdf');
  await p.waitForTimeout(1200);
  if(theme==='dark'){await p.evaluate(()=>{localStorage.setItem('theme','dark')});await p.reload({waitUntil:'networkidle'});await p.locator('.dropzone input[type=file]').first().setInputFiles('qa/fixtures/split6.pdf');await p.waitForTimeout(1200);}
  const r=await p.evaluate(()=>{
    const pick=(test,prop='color')=>{for(const e of document.querySelectorAll('*')){if(test((e.className||'').toString(),e)){return getComputedStyle(e)[prop]}}return null};
    const mutedEl=[...document.querySelectorAll('*')].find(e=>e.className?.toString().includes('muted'));
    const dis=[...document.querySelectorAll('button')].find(b=>b.disabled);
    const inp=document.querySelector('.input');
    const dz=document.querySelector('.dropzone');
    const numInp=document.querySelector('input[type=number]');
    return {
      primaryColor: pick(c=>c.includes('btn-primary')), primaryBg: pick(c=>c.includes('btn-primary'),'backgroundBackgroundColor')||pick(c=>c.includes('btn-primary'),'backgroundColor'),
      muted: mutedEl?getComputedStyle(mutedEl).color:null, bodyBg: getComputedStyle(document.body).backgroundColor, bodyColor: getComputedStyle(document.body).color,
      disabledColor: dis?getComputedStyle(dis).color:null, disabledBg: dis?getComputedStyle(dis).backgroundColor:null, disabledOpacity: dis?getComputedStyle(dis).opacity:null,
      inputColor: inp?getComputedStyle(inp).color:null, inputBg: inp?getComputedStyle(inp).backgroundColor:null, inputBorder: inp?getComputedStyle(inp).borderColor:null, inputPlaceholder: inp?getComputedStyle(inp,'::placeholder').color:null,
      numInputBorder: numInp?getComputedStyle(numInp).borderColor:null,
      dropzoneBorder: dz?getComputedStyle(dz).borderColor:null, dropzoneBg: dz?getComputedStyle(dz).backgroundColor:null,
      softBtnColor: pick(c=>c.includes('btn-soft')), softBtnBg: pick(c=>c.includes('btn-soft'),'backgroundColor'),
      focusRing: (()=>{const a=document.querySelector('a.btn-primary, .btn-primary');return a?getComputedStyle(a,':focus-visible').outlineColor:null})(),
    };
  });
  console.log(theme, JSON.stringify(r));
  console.log('  body:',R(r.bodyColor,r.bodyBg),'| muted:',R(r.muted,r.bodyBg),'| primaryBtn:',R(r.primaryColor,r.primaryBg),'| disabledBtn(own bg, op .45):',R(r.disabledColor,r.disabledBg),'| softBtn:',R(r.softBtnColor,r.softBtnBg),'| inputText:',R(r.inputColor,r.inputBg),'| placeholder:',R(r.inputPlaceholder,r.inputBg),'| inputBorder:',R(r.inputBorder,r.bodyBg),'| dzBorder:',R(r.dropzoneBorder,r.bodyBg));
  await p.context().close();
}
await b.close();})()
