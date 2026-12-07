/* ============================================================
   PDFNOVA — app logic
   Client-side PDF tools via pdf-lib (+ pdf.js thumbnails, jszip)
   ============================================================ */
'use strict';

const { PDFDocument, degrees } = PDFLib;
const $  = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];

const fmtSize = b => b > 1048576 ? (b / 1048576).toFixed(1) + ' MB'
                 : b > 1024    ? (b / 1024).toFixed(1) + ' KB'
                 : b + ' B';

function toast(msg) {
  const t = document.createElement('div');
  t.className = 'toast'; t.textContent = msg;
  document.body.appendChild(t);
  setTimeout(() => t.remove(), 3200);
}

function download(blob, name) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

/* ============================================================
   BOOT SEQUENCE
   ============================================================ */
async function boot() {
  const log = $('#boot-log'), fill = $('#boot-fill');
  const lines = [
    'PDFNOVA BIOS v2.4.1 ............ OK',
    'MEMORY CHECK 640K ................ OK',
    'PDF ENGINE ....................... OK',
    'LOADING TOOLKIT .................. OK',
    'READY.',
  ];
  for (let i = 0; i <= 100; i += 5) {
    fill.style.width = i + '%';
    const n = Math.min(lines.length, Math.ceil(i / 20));
    log.textContent = lines.slice(0, n).join('\n');
    await new Promise(r => setTimeout(r, 70));
  }
  setTimeout(() => {
    $('#boot').classList.add('done');
    setTimeout(() => $('#boot').remove(), 600);
  }, 250);
}

/* ============================================================
   CLOCK
   ============================================================ */
setInterval(() => {
  const el = $('#tool-clock');
  if (el) el.textContent = new Date().toLocaleTimeString('en-GB');
}, 1000);

/* footer progress follows scroll */
addEventListener('scroll', () => {
  const h = document.documentElement;
  const p = h.scrollTop / (h.scrollHeight - h.clientHeight || 1);
  $('#footer-progress').style.width = (p * 100) + '%';
}, { passive: true });

/* ============================================================
   ROUTER
   ============================================================ */
const TOOLS = {
  merge: {
    title: 'MERGE PDF', window: 'MERGE.EXE',
    desc: 'Combine multiple PDFs into a single document. Order matters — files merge top to bottom.',
    multi: true,
  },
  split: {
    title: 'SPLIT PDF', window: 'SPLIT.EXE',
    desc: 'Extract a page range, or split every page into its own file (downloaded as a ZIP).',
    multi: false,
  },
  rotate: {
    title: 'ROTATE PDF', window: 'ROTATE.EXE',
    desc: 'Fix crooked scans. Rotate the whole document or pick individual pages.',
    multi: false,
  },
  compress: {
    title: 'COMPRESS PDF', window: 'COMPRESS.EXE',
    desc: 'Rebuild the file with optimized object streams. Often shrinks bloated PDFs significantly.',
    multi: false,
  },
  imgpdf: {
    title: 'IMAGE TO PDF', window: 'IMG2PDF.EXE',
    desc: 'Turn JPG, PNG and WebP images into a polished PDF — reorder, rotate and arrange freely.',
    multi: true,
  },
};

let route = 'home';
let S = null; // per-tool state

function setRoute() {
  const hash = location.hash.replace('#/', '') || 'home';
  const isTool = TOOLS[hash];
  route = isTool ? hash : 'home';

  $$('.page').forEach(p => p.classList.remove('active'));
  $$('.nav-link').forEach(a => a.classList.toggle('active',
    a.dataset.route === (isTool ? route : 'home')));

  if (isTool) {
    $('#page-home').classList.remove('active');
    $('#page-tool').classList.add('active');
    $('#tool-title').textContent = TOOLS[route].title;
    $('#tool-desc').textContent = TOOLS[route].desc;
    const wt = $('#tool-window-title');
    if (wt) wt.textContent = TOOLS[route].window;
    initTool(route);
    window.scrollTo({ top: 0 });
  } else {
    $('#page-tool').classList.remove('active');
    $('#page-home').classList.add('active');
  }
}
addEventListener('hashchange', setRoute);

/* ============================================================
   GENERIC FILE HANDLING
   ============================================================ */
const PDF_RE = f => f.type === 'application/pdf' || /\.pdf$/i.test(f.name);
const IMG_RE = f => /^image\/(jpeg|png|webp)$/.test(f.type) || /\.(jpe?g|png|webp)$/i.test(f.name);

async function readFiles(fileList, match = PDF_RE) {
  const files = [...fileList].filter(match);
  if (!files.length) { toast('⚠ Unsupported file type.'); return []; }
  return Promise.all(files.map(async f => ({
    name: f.name,
    size: f.size,
    type: f.type,
    buf: await f.arrayBuffer(),
    doc: null,
  })));
}

function bindDropzone(zone, input, onFiles, multi = true, match = PDF_RE) {
  zone.addEventListener('click', () => input.click());
  input.addEventListener('change', async () => {
    const files = await readFiles(input.files, match);
    if (files.length) onFiles(files);
    input.value = '';
  });
  ['dragover', 'dragenter'].forEach(ev => zone.addEventListener(ev, e => {
    e.preventDefault(); zone.classList.add('dragover');
  }));
  ['dragleave', 'drop'].forEach(ev => zone.addEventListener(ev, e => {
    e.preventDefault(); zone.classList.remove('dragover');
  }));
  zone.addEventListener('drop', async e => {
    const files = await readFiles(e.dataTransfer.files, match);
    if (files.length) onFiles(files);
  });
}

const UPLOAD_ICON = `<svg viewBox="0 0 24 24" width="30" height="30" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/></svg>`;

function dzHTML(title, sub, multi) {
  return `
    <div class="tdz">
      <div class="tdz-icon">${UPLOAD_ICON}</div>
      <div class="tdz-title">${title}</div>
      <div class="tdz-sub">${sub} ${multi ? '<em>— add more files anytime</em>' : ''}</div>
    </div>
    <input type="file" class="file-input" accept="application/pdf" ${multi ? 'multiple' : ''} hidden>`;
}

function showPreview(files, extra = '') {
  $('#tool-preview').classList.remove('hidden');
  $('#preview-content').innerHTML =
    `<div class="file-list">${files.map((f, i) => `
      <div class="file-row">
        <span class="f-icon">📄</span>
        <span class="f-name">${f.name}</span>
        <span class="f-meta">${fmtSize(f.size)} · ${f.pages ?? ''}</span>
        <button class="f-remove" data-i="${i}">✕</button>
      </div>`).join('')}</div>${extra}`;
  $$('#preview-content .f-remove').forEach(b =>
    b.addEventListener('click', () => {
      S.files.splice(+b.dataset.i, 1);
      REFRESH[route]?.();
    }));
}

function setStatus(msg) { $('#tool-status').textContent = msg; }
function setHint(msg) { $('#btn-hint').textContent = msg; }

function progress(on) {
  $('#tool-progress').classList.toggle('hidden', !on);
  $('#tool-result').classList.add('hidden');
  if (on) { $('#progress-fill').style.width = '0%'; $('#progress-pct').textContent = '0%'; }
}
function setProgress(pct, msg) {
  $('#progress-fill').style.width = pct + '%';
  $('#progress-pct').textContent = Math.round(pct) + '%';
  if (msg) $('#progress-msg').textContent = msg;
}

function showResult(blob, name, meta) {
  const url = URL.createObjectURL(blob);
  const dl = $('#result-download');
  dl.href = url; dl.download = name;
  $('#result-name').textContent = name;
  $('#result-meta').textContent = meta;
  $('#tool-result').classList.remove('hidden');
  dl.onclick = () => setTimeout(() => URL.revokeObjectURL(url), 5000);
}

const tick = () => new Promise(r => setTimeout(r, 30));

/* ============================================================
   THEME (light / dark)
   ============================================================ */
const THEME_KEY = 'pdfnova-theme';
const root = document.documentElement;
const themeMQ = window.matchMedia('(prefers-color-scheme: dark)');

function syncThemeToggle() {
  const btn = $('#theme-toggle');
  if (btn) btn.setAttribute('aria-label',
    root.dataset.theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode');
}

const themeToggle = $('#theme-toggle');
if (themeToggle) {
  themeToggle.addEventListener('click', () => {
    const next = root.dataset.theme === 'dark' ? 'light' : 'dark';
    root.dataset.theme = next;
    try { localStorage.setItem(THEME_KEY, next); } catch (e) {}
    syncThemeToggle();
  });
}

/* Follow system theme only until the user makes a manual choice */
themeMQ.addEventListener('change', e => {
  let saved = null;
  try { saved = localStorage.getItem(THEME_KEY); } catch (err) {}
  if (saved !== 'light' && saved !== 'dark') {
    root.dataset.theme = e.matches ? 'dark' : 'light';
  }
});
syncThemeToggle();

/* ============================================================
   TOOL: MERGE
   ============================================================ */
function initMerge() {
  S = { files: [] };
  const multi = TOOLS.merge.multi;
  $('#tool-input').innerHTML = dzHTML('DROP PDF FILES HERE', 'click to browse', multi);
  const zone = $('.tdz', $('#tool-input'));
  const input = $('.file-input', $('#tool-input'));
  bindDropzone(zone, input, files => {
    if (!multi) S.files = files; else S.files.push(...files);
    S.files.forEach(async f => { f.pages = (await PDFDocument.load(f.buf)).getPageCount(); });
    refreshMerge();
  }, multi);
  renderMergeOptions();
  refreshMerge();
}
function renderMergeOptions() {
  $('#tool-options').classList.add('hidden');
}
function refreshMerge() {
  if (!S.files.length) {
    $('#tool-preview').classList.add('hidden');
    $('#btn-process').disabled = true;
    setHint('load at least 2 files');
    setStatus('IDLE.');
    return;
  }
  showPreview(S.files);
  $('#btn-process').disabled = S.files.length < 2;
  setHint(S.files.length < 2 ? 'add one more file to merge' : `${S.files.length} files ready`);
  setStatus(`${S.files.length} FILE(S) LOADED.`);
}
async function runMerge() {
  progress(true); setStatus('MERGING...');
  try {
    const out = await PDFDocument.create();
    for (let i = 0; i < S.files.length; i++) {
      setProgress((i / S.files.length) * 90, `MERGING ${S.files[i].name}...`);
      const src = await PDFDocument.load(S.files[i].buf, { ignoreEncryption: true });
      const pages = await out.copyPages(src, src.getPageIndices());
      pages.forEach(p => out.addPage(p));
      await tick();
    }
    setProgress(95, 'SAVING...');
    const bytes = await out.save();
    const blob = new Blob([bytes], { type: 'application/pdf' });
    setProgress(100, 'DONE.');
    showResult(blob, 'merged.pdf', `${S.files.length} files → ${fmtSize(bytes.length)}`);
    setStatus('MERGE COMPLETE.');
  } catch (e) {
    progress(false);
    toast('⚠ ' + (e.message || 'Could not merge — a file may be encrypted or corrupt.'));
    setStatus('ERROR.');
  }
}

/* ============================================================
   TOOL: SPLIT
   ============================================================ */
function initSplit() {
  S = { files: [], mode: 'range', from: 1, to: 1 };
  $('#tool-input').innerHTML = dzHTML('DROP A PDF HERE', 'click to browse', false);
  const zone = $('.tdz', $('#tool-input'));
  const input = $('.file-input', $('#tool-input'));
  bindDropzone(zone, input, async files => {
    S.files = files.slice(0, 1);
    const doc = await PDFDocument.load(S.files[0].buf, { ignoreEncryption: true });
    S.doc = doc; S.count = doc.getPageCount();
    S.from = 1; S.to = S.count;
    refreshSplit();
  }, false);
  renderSplitOptions();
  refreshSplit();
}
function renderSplitOptions() {
  $('#tool-options').classList.remove('hidden');
  $('#tool-options').innerHTML = `
    <div class="opt-row">
      <span class="opt-label">MODE</span>
      <div class="opt-btns" id="split-modes">
        <button class="opt-btn active" data-m="range">RANGE</button>
        <button class="opt-btn" data-m="all">EVERY PAGE (ZIP)</button>
      </div>
    </div>
    <div class="opt-row" id="split-range-row">
      <span class="opt-label">PAGES</span>
      <input class="opt-input" id="split-from" type="number" min="1" value="1">
      <span class="opt-note">to</span>
      <input class="opt-input" id="split-to" type="number" min="1" value="1">
      <span class="opt-note" id="split-count-note"></span>
    </div>`;
  $$('#split-modes .opt-btn').forEach(b => b.addEventListener('click', () => {
    S.mode = b.dataset.m;
    $$('#split-modes .opt-btn').forEach(x => x.classList.toggle('active', x === b));
    $('#split-range-row').style.display = S.mode === 'range' ? '' : 'none';
  }));
  $('#split-from').addEventListener('input', e => { S.from = +e.target.value || 1; syncSplit(); });
  $('#split-to').addEventListener('input', e => { S.to = +e.target.value || 1; syncSplit(); });
}
function syncSplit() {
  if (!S.count) return;
  S.from = Math.min(Math.max(1, S.from), S.count);
  S.to = Math.min(Math.max(1, S.to), S.count);
  $('#split-from').value = S.from; $('#split-to').value = S.to;
  $('#split-count-note').textContent = `of ${S.count} pages → extracts ${Math.max(0, S.to - S.from + 1)}`;
  $('#btn-process').disabled = S.mode === 'range' && S.to < S.from;
}
async function refreshSplit() {
  if (!S.files.length) {
    $('#tool-preview').classList.add('hidden');
    $('#tool-options').classList.add('hidden');
    $('#btn-process').disabled = true;
    setHint('load a PDF first');
    setStatus('IDLE.');
    return;
  }
  const f = S.files[0];
  f.pages = S.count + ' pages';
  showPreview([f]);
  $('#tool-options').classList.remove('hidden');
  syncSplit();
  setStatus(`${f.name} — ${S.count} PAGES.`);
}
async function runSplit() {
  const f = S.files[0];
  progress(true); setStatus('SPLITTING...');
  try {
    const src = S.doc ?? await PDFDocument.load(f.buf, { ignoreEncryption: true });
    if (S.mode === 'range') {
      const out = await PDFDocument.create();
      const idx = [];
      for (let i = S.from - 1; i < Math.min(S.to, S.count); i++) idx.push(i);
      const pages = await out.copyPages(src, idx);
      pages.forEach(p => out.addPage(p));
      setProgress(80, 'SAVING...');
      const bytes = await out.save();
      const base = f.name.replace(/\.pdf$/i, '');
      setProgress(100, 'DONE.');
      showResult(new Blob([bytes], { type: 'application/pdf' }),
        `${base}_p${S.from}-${S.to}.pdf`, `pages ${S.from}–${S.to} · ${fmtSize(bytes.length)}`);
      setStatus('SPLIT COMPLETE.');
    } else {
      if (typeof JSZip === 'undefined') throw new Error('zip lib missing');
      const zip = new JSZip();
      const base = f.name.replace(/\.pdf$/i, '');
      for (let i = 0; i < S.count; i++) {
        setProgress((i / S.count) * 90, `EXTRACTING PAGE ${i + 1}/${S.count}...`);
        const out = await PDFDocument.create();
        const [p] = await out.copyPages(src, [i]);
        out.addPage(p);
        zip.file(`${base}_page-${String(i + 1).padStart(3, '0')}.pdf`, await out.save());
        await tick();
      }
      setProgress(95, 'ZIPPING...');
      const blob = await zip.generateAsync({ type: 'blob' });
      setProgress(100, 'DONE.');
      showResult(blob, `${base}_split.zip`, `${S.count} pages · ${fmtSize(blob.size)}`);
      setStatus('SPLIT COMPLETE.');
    }
  } catch (e) {
    progress(false);
    toast('⚠ ' + (e.message || 'Split failed.'));
    setStatus('ERROR.');
  }
}

/* ============================================================
   TOOL: ROTATE
   ============================================================ */
function initRotate() {
  S = { files: [], rotations: {}, mode: 'all', angle: 90, thumbs: {}, picked: new Set() };
  $('#tool-input').innerHTML = dzHTML('DROP A PDF HERE', 'click to browse', false);
  const zone = $('.tdz', $('#tool-input'));
  const input = $('.file-input', $('#tool-input'));
  bindDropzone(zone, input, async files => {
    S.files = files.slice(0, 1);
    S.picked = new Set(); S.thumbs = {}; S.rotations = {};
    const doc = await PDFDocument.load(S.files[0].buf, { ignoreEncryption: true });
    S.doc = doc; S.count = doc.getPageCount();
    S.mode = 'all'; S.angle = 90;
    $$('#rot-modes .opt-btn').forEach(x => x.classList.toggle('active', x.dataset.m === 'all'));
    $$('#rot-angles .opt-btn').forEach(x => x.classList.toggle('active', +x.dataset.a === -90));
    refreshRotate();
  }, false);
  renderRotateOptions();
  refreshRotate();
}
function renderRotateOptions() {
  $('#tool-options').classList.remove('hidden');
  $('#tool-options').innerHTML = `
    <div class="opt-row">
      <span class="opt-label">TARGET</span>
      <div class="opt-btns" id="rot-modes">
        <button class="opt-btn active" data-m="all">ALL PAGES</button>
        <button class="opt-btn" data-m="pick">PICK PAGES</button>
      </div>
    </div>
    <div class="opt-row">
      <span class="opt-label">ANGLE</span>
      <div class="opt-btns" id="rot-angles">
        <button class="opt-btn" data-a="90">+90°</button>
        <button class="opt-btn active" data-a="-90">−90°</button>
        <button class="opt-btn" data-a="180">180°</button>
      </div>
    </div>`;
  $$('#rot-modes .opt-btn').forEach(b => b.addEventListener('click', () => {
    S.mode = b.dataset.m;
    $$('#rot-modes .opt-btn').forEach(x => x.classList.toggle('active', x === b));
    refreshRotate();
  }));
  $$('#rot-angles .opt-btn').forEach(b => b.addEventListener('click', () => {
    S.angle = +b.dataset.a;
    $$('#rot-angles .opt-btn').forEach(x => x.classList.toggle('active', x === b));
  }));
}
function thumbHTML(i) {
  const rot = S.rotations[i] || 0;
  return `<div class="page-thumb ${S.picked?.has(i) ? 'selected' : ''}" data-i="${i}">
    <div class="thumb-slot" data-i="${i}"><span class="p-num">${i + 1}</span></div>
    ${rot ? `<span class="p-rot">${rot > 0 ? '+' : ''}${rot}°</span>` : ''}
  </div>`;
}
async function renderThumbs() {
  if (!S.count || S.mode !== 'pick') return;
  const grid = $('#page-grid');
  if (!grid) return;
  if (!S.picked) S.picked = new Set();
  grid.innerHTML = Array.from({ length: S.count }, (_, i) => thumbHTML(i)).join('');
  $$('.thumb-slot', grid).forEach(slot => {
    const i = +slot.dataset.i;
    if (S.thumbs[i]) { slot.appendChild(S.thumbs[i]); return; }
    renderPageThumb(i, slot);
  });
  $$('.page-thumb', grid).forEach(t => t.addEventListener('click', () => {
    const i = +t.dataset.i;
    S.picked.has(i) ? S.picked.delete(i) : S.picked.add(i);
    t.classList.toggle('selected', S.picked.has(i));
    $('#btn-process').disabled = !S.picked.size;
    setHint(S.picked.size ? `${S.picked.size} pages selected` : 'click pages to select');
    setStatus(`${S.picked.size} page(s) selected.`);
  }));
}
async function renderPageThumb(i, slot) {
  try {
    if (typeof pdfjsLib === 'undefined') throw 0;
    const pdf = await pdfjsLib.getDocument({ data: new Uint8Array(S.files[0].buf) }).promise;
    const page = await pdf.getPage(i + 1);
    const vp = page.getViewport({ scale: 0.35 });
    const c = document.createElement('canvas');
    c.width = vp.width; c.height = vp.height;
    await page.render({ canvasContext: c.getContext('2d'), viewport: vp }).promise;
    slot.appendChild(c);
    S.thumbs[i] = c;
  } catch {
    slot.style.minHeight = '80px';
    slot.style.display = 'grid'; slot.style.placeItems = 'center';
    slot.insertAdjacentHTML('beforeend',
      `<span style="font-weight:600;font-size:13px;color:var(--ink-soft)">Page ${i + 1}</span>`);
  }
}
async function refreshRotate() {
  if (!S.files.length) {
    $('#tool-preview').classList.add('hidden');
    $('#tool-options').classList.add('hidden');
    $('#btn-process').disabled = true;
    setHint('load a PDF first');
    setStatus('IDLE.');
    return;
  }
  const f = S.files[0];
  f.pages = S.count + ' pages';
  let extra = '';
  if (S.mode === 'pick') {
    extra = `<div class="page-grid" id="page-grid"></div>`;
  }
  showPreview([f], extra);
  $('#tool-options').classList.remove('hidden');
  const btn = $('#btn-process');
  if (S.mode === 'all') { btn.disabled = false; setHint('applies to every page'); }
  else {
    btn.disabled = !S.picked || !S.picked.size;
    setHint(S.picked?.size ? `${S.picked.size} pages selected` : 'click pages to select');
  }
  setStatus(`${f.name} — ${S.count} PAGES.`);
  if (S.mode === 'pick') renderThumbs();
}
async function runRotate() {
  const f = S.files[0];
  progress(true); setStatus('ROTATING...');
  try {
    const out = await PDFDocument.create();
    const copy = await PDFDocument.load(f.buf, { ignoreEncryption: true });
    const pages = await out.copyPages(copy, copy.getPageIndices());
    const targets = S.mode === 'all'
      ? pages.map((_, i) => i)
      : [...(S.picked || [])].sort((a, b) => a - b);
    for (let k = 0; k < pages.length; k++) {
      setProgress((k / pages.length) * 80, `PROCESSING PAGE ${k + 1}/${pages.length}...`);
      const idx = pages[k];
      if (targets.includes(k)) {
        const cur = idx.getRotation().angle;
        idx.setRotation(degrees(((cur + S.angle) % 360 + 360) % 360));
      }
      out.addPage(idx);
      await tick();
    }
    setProgress(90, 'SAVING...');
    const bytes = await out.save();
    setProgress(100, 'DONE.');
    const base = f.name.replace(/\.pdf$/i, '');
    showResult(new Blob([bytes], { type: 'application/pdf' }),
      `${base}_rotated.pdf`, `${targets.length} pages rotated ${S.angle}° · ${fmtSize(bytes.length)}`);
    setStatus('ROTATE COMPLETE.');
  } catch (e) {
    progress(false);
    toast('⚠ ' + (e.message || 'Rotate failed.'));
    setStatus('ERROR.');
  }
}

/* ============================================================
   TOOL: COMPRESS
   ============================================================ */
function initCompress() {
  S = { files: [] };
  $('#tool-input').innerHTML = dzHTML('DROP A PDF HERE', 'click to browse', false);
  const zone = $('.tdz', $('#tool-input'));
  const input = $('.file-input', $('#tool-input'));
  bindDropzone(zone, input, async files => {
    S.files = files.slice(0, 1);
    refreshCompress();
  }, false);
  $('#tool-options').classList.add('hidden');
  refreshCompress();
}
function refreshCompress() {
  if (!S.files.length) {
    $('#tool-preview').classList.add('hidden');
    $('#btn-process').disabled = true;
    setHint('load a PDF first');
    setStatus('IDLE.');
    return;
  }
  showPreview(S.files);
  $('#btn-process').disabled = false;
  setHint('ready to optimize');
  setStatus(`${S.files[0].name} — ${fmtSize(S.files[0].size)}.`);
}
async function runCompress() {
  const f = S.files[0];
  progress(true); setStatus('OPTIMIZING...');
  try {
    setProgress(20, 'PARSING PDF...');
    const doc = await PDFDocument.load(f.buf, { ignoreEncryption: true });
    setProgress(55, 'REBUILDING OBJECT STREAMS...');
    await tick();
    const bytes = await doc.save({ useObjectStreams: true });
    setProgress(90, 'SAVING...');
    const blob = new Blob([bytes], { type: 'application/pdf' });
    const saved = f.size - bytes.length;
    const pct = f.size ? Math.round((saved / f.size) * 100) : 0;
    setProgress(100, 'DONE.');
    const base = f.name.replace(/\.pdf$/i, '');
    showResult(blob, `${base}_optimized.pdf`,
      `${fmtSize(f.size)} → ${fmtSize(bytes.length)} (${pct > 0 ? '−' : ''}${pct}%)`);
    setStatus(`COMPRESS COMPLETE. ${pct > 0 ? 'SAVED ' + pct + '%' : 'NO SIZE REDUCTION — FILE ALREADY OPTIMAL.'}`);
  } catch (e) {
    progress(false);
    toast('⚠ ' + (e.message || 'Compress failed — file may be encrypted.'));
    setStatus('ERROR.');
  }
}

/* ============================================================
   TOOL: IMAGE TO PDF
   ============================================================ */
const IMG_PAGE_SIZES = {
  a4:     [595.28, 841.89],
  a3:     [841.89, 1190.55],
  letter: [612, 792],
  legal:  [612, 1008],
};
const IMG_MARGINS = { none: 0, small: 36, medium: 72, large: 108 };
const IMG_PT = 0.75; // px → pt at 96dpi

let imgSeq = 0;

function imgFormat(im) {
  const t = (im.type || '').toLowerCase(), n = (im.name || '').toLowerCase();
  if (t.includes('png') || n.endsWith('.png')) return 'png';
  if (t.includes('webp') || n.endsWith('.webp')) return 'webp';
  return 'jpg';
}

function loadImageDims(buf, type, name) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(new Blob([buf], { type: type || 'application/octet-stream' }));
    const el = new Image();
    el.onload = () => { URL.revokeObjectURL(url); resolve({ w: el.naturalWidth, h: el.naturalHeight }); };
    el.onerror = () => { URL.revokeObjectURL(url); reject(new Error('bad image')); };
    el.src = url;
  });
}

/* draw `src` onto canvas at `w`×`h`, optionally rotated, return bytes */
function rasterize(imgEl, w, h, rot, mime, quality) {
  return new Promise((resolve, reject) => {
    const swap = rot % 180 !== 0;
    const c = document.createElement('canvas');
    c.width = swap ? h : w; c.height = swap ? w : h;
    const ctx = c.getContext('2d');
    if (mime === 'image/jpeg') { ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height); }
    ctx.translate(c.width / 2, c.height / 2);
    ctx.rotate(rot * Math.PI / 180);
    ctx.drawImage(imgEl, -w / 2, -h / 2, w, h);
    c.toBlob(b => b ? b.arrayBuffer().then(ab => resolve(new Uint8Array(ab))) : reject(new Error('encode failed')),
      mime, quality);
  });
}

async function embedImage(doc, im) {
  const fmt = imgFormat(im);
  const needRaster = fmt === 'webp' || im.rot !== 0 || (fmt === 'jpg' && S.quality === 'standard');

  if (!needRaster) {
    const bytes = new Uint8Array(im.buf);
    const image = fmt === 'png' ? await doc.embedPng(bytes) : await doc.embedJpg(bytes);
    return { image, wPx: im.w, hPx: im.h };
  }

  const el = new Image();
  el.src = im.url;
  await el.decode();
  const high = S.quality === 'high';
  let mime, q;
  if (fmt === 'png') { mime = 'image/png'; }
  else if (fmt === 'webp') { mime = high ? 'image/png' : 'image/jpeg'; q = high ? undefined : 0.85; }
  else { mime = 'image/jpeg'; q = high ? 0.95 : 0.85; }

  const bytes = await rasterize(el, im.w, im.h, im.rot, mime, q);
  const image = mime === 'image/png' ? await doc.embedPng(bytes) : await doc.embedJpg(bytes);
  const swap = im.rot % 180 !== 0;
  return { image, wPx: swap ? im.h : im.w, hPx: swap ? im.w : im.h };
}

/* ---------- imgpdf UI ---------- */
function initImgPdf() {
  S = { images: [], pageSize: 'a4', orientation: 'auto', scaling: 'fit', margin: 'medium', quality: 'high', perPage: true };
  $('#tool-input').innerHTML = dzHTML('DROP IMAGES HERE', 'JPG · JPEG · PNG · WEBP supported — click to browse', true)
    .replace('accept="application/pdf"', 'accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp"');
  const zone = $('.tdz', $('#tool-input'));
  const input = $('.file-input', $('#tool-input'));
  bindDropzone(zone, input, async files => {
    for (const f of files) {
      try {
        const dims = await loadImageDims(f.buf, f.type, f.name);
        const url = URL.createObjectURL(new Blob([f.buf], { type: f.type || 'application/octet-stream' }));
        S.images.push({ id: ++imgSeq, name: f.name, size: f.size, type: f.type, buf: f.buf, url, rot: 0, w: dims.w, h: dims.h });
      } catch { toast(`⚠ Could not read ${f.name}`); }
    }
    refreshImgPdf();
  }, true, IMG_RE);
  renderImgOptions();
  refreshImgPdf();
}

function renderImgOptions() {
  $('#tool-options').classList.remove('hidden');
  const sel = (id, label, opts) => `
    <div class="opt-row">
      <span class="opt-label">${label}</span>
      <select class="opt-input opt-select" id="${id}">
        ${opts.map(([v, t]) => `<option value="${v}">${t}</option>`).join('')}
      </select>
    </div>`;
  $('#tool-options').innerHTML = `
    <div class="opt-row">
      <span class="opt-label">PAGE SIZE</span>
      <select class="opt-input opt-select" id="ip-size">
        <option value="a4">A4</option><option value="a3">A3</option>
        <option value="letter">Letter</option><option value="legal">Legal</option>
        <option value="fit">Fit to Image</option>
      </select>
      <select class="opt-input opt-select" id="ip-orient">
        <option value="auto">Auto</option><option value="portrait">Portrait</option>
        <option value="landscape">Landscape</option>
      </select>
    </div>
    <div class="opt-row">
      <span class="opt-label">SCALING</span>
      <select class="opt-input opt-select" id="ip-scaling">
        <option value="fit">Fit to Page</option><option value="cover">Fill Page</option>
        <option value="original">Original Size</option>
      </select>
      <select class="opt-input opt-select" id="ip-margin">
        <option value="none">No Margin</option><option value="small">Small</option>
        <option value="medium" selected>Medium</option><option value="large">Large</option>
      </select>
      <select class="opt-input opt-select" id="ip-quality">
        <option value="high">High Quality</option><option value="standard">Standard (smaller)</option>
      </select>
    </div>
    <div class="opt-row">
      <span class="opt-label">LAYOUT</span>
      <div class="opt-btns" id="ip-perpage">
        <button class="opt-btn active" data-v="1">EACH IMAGE OWN PAGE</button>
        <button class="opt-btn" data-v="0">PACK MULTIPLE / PAGE</button>
      </div>
    </div>`;
  $('#ip-size').value = S.pageSize;
  $('#ip-orient').value = S.orientation;
  $('#ip-scaling').value = S.scaling;
  $('#ip-margin').value = S.margin;
  $('#ip-quality').value = S.quality;
  const bind = (id, key) => $('#' + id).addEventListener('change', e => { S[key] = e.target.value; });
  bind('ip-size', 'pageSize'); bind('ip-orient', 'orientation');
  bind('ip-scaling', 'scaling'); bind('ip-margin', 'margin'); bind('ip-quality', 'quality');
  $$('#ip-perpage .opt-btn').forEach(b => b.addEventListener('click', () => {
    S.perPage = b.dataset.v === '1';
    $$('#ip-perpage .opt-btn').forEach(x => x.classList.toggle('active', x === b));
  }));
}

function effDims(im) {
  return im.rot % 180 ? { w: im.h, h: im.w } : { w: im.w, h: im.h };
}

function renderImgGrid() {
  $('#preview-content').innerHTML = `<div class="img-grid">${S.images.map((im, i) => {
    const d = effDims(im);
    return `<div class="img-card" draggable="true" data-i="${i}">
      <div class="img-thumb"><img src="${im.url}" alt="${im.name}" style="transform:rotate(${im.rot}deg)"></div>
      <div class="img-meta">
        <span class="img-name" title="${im.name}">${im.name}</span>
        <span class="img-dim">${d.w} × ${d.h}px · ${fmtSize(im.size)}${im.rot ? ' · ' + im.rot + '°' : ''}</span>
      </div>
      <div class="img-controls">
        <button class="img-btn" data-act="rot" data-i="${i}" title="Rotate 90°">⟳</button>
        <button class="img-btn img-del" data-act="del" data-i="${i}" title="Remove">✕</button>
      </div>
    </div>`;
  }).join('')}</div>`;

  let dragIdx = null;
  $$('.img-card').forEach(card => {
    card.addEventListener('dragstart', e => {
      dragIdx = +card.dataset.i;
      e.dataTransfer.effectAllowed = 'move';
      setTimeout(() => card.classList.add('dragging'), 0);
    });
    card.addEventListener('dragend', () => {
      dragIdx = null;
      $$('.img-card').forEach(c => c.classList.remove('dragging', 'drag-over'));
    });
    card.addEventListener('dragover', e => {
      e.preventDefault();
      card.classList.add('drag-over');
    });
    card.addEventListener('dragleave', () => card.classList.remove('drag-over'));
    card.addEventListener('drop', e => {
      e.preventDefault();
      if (dragIdx === null || dragIdx === +card.dataset.i) return;
      const [moved] = S.images.splice(dragIdx, 1);
      S.images.splice(+card.dataset.i, 0, moved);
      renderImgGrid();
    });
  });

  $$('#preview-content [data-act]').forEach(b => b.addEventListener('click', e => {
    e.stopPropagation();
    const i = +b.dataset.i, im = S.images[i];
    if (b.dataset.act === 'rot') { im.rot = (im.rot + 90) % 360; renderImgGrid(); }
    if (b.dataset.act === 'del') {
      URL.revokeObjectURL(im.url);
      S.images.splice(i, 1);
      refreshImgPdf();
    }
  }));
}

function refreshImgPdf() {
  const has = S.images.length > 0;
  $('#tool-preview').classList.toggle('hidden', !has);
  $('#tool-options').classList.toggle('hidden', !has);
  $('#btn-process').disabled = !has;
  setHint(has ? `${S.images.length} image(s) — drag cards to reorder` : 'load images first');
  setStatus(has ? `${S.images.length} IMAGE(S) LOADED.` : 'IDLE.');
  if (has) {
    $('#preview-label').textContent = 'YOUR IMAGES';
    renderImgGrid();
  }
}

function pageSizeFor(group) {
  const m = IMG_MARGINS[S.margin];
  const d = { w: group[0].wPx, h: group[0].hPx };
  if (S.pageSize === 'fit') {
    return { w: d.w * IMG_PT + m * 2, h: d.h * IMG_PT + m * 2, m };
  }
  let [w, h] = IMG_PAGE_SIZES[S.pageSize];
  const isLandscape = S.orientation === 'landscape' ||
    (S.orientation === 'auto' && group.length === 1 && d.w > d.h);
  if (isLandscape && w < h) [w, h] = [h, w];
  if (S.orientation === 'portrait' && w > h) [w, h] = [h, w];
  return { w, h, m };
}

function drawInto(page, entry, x, y, w, h, forceFit = false) {
  const { image, wPx, hPx } = entry;
  let k;
  if (forceFit || S.scaling === 'fit') k = Math.min(w / wPx, h / hPx);
  else if (S.scaling === 'original') k = IMG_PT;
  else k = Math.max(w / wPx, h / hPx);
  const dw = wPx * k, dh = hPx * k;
  page.drawImage(image, {
    x: x + (w - dw) / 2, y: y + (h - dh) / 2,
    width: dw, height: dh,
  });
}

async function runImgPdf() {
  const n = S.images.length;
  progress(true); setStatus('CONVERTING...');
  const oldAgain = $('#btn-again'); if (oldAgain) oldAgain.remove();
  try {
    setProgress(4, 'VALIDATING IMAGES...');
    const doc = await PDFDocument.create();
    const entries = [];
    for (let i = 0; i < n; i++) {
      setProgress(4 + (i / n) * 55, `EMBEDDING ${S.images[i].name}...`);
      const e = await embedImage(doc, S.images[i]);
      entries.push({ ...e, im: S.images[i] });
      await tick();
    }

    const groups = S.perPage ? entries.map(e => [e]) : [];
    if (!S.perPage) {
      for (let i = 0; i < entries.length; i += 4) groups.push(entries.slice(i, i + 4));
    }

    setProgress(66, 'BUILDING PAGES...');
    for (let g = 0; g < groups.length; g++) {
      const grp = groups[g];
      setProgress(66 + (g / groups.length) * 26, `LAYING OUT PAGE ${g + 1}/${groups.length}...`);
      const { w: pw, h: ph, m } = pageSizeFor(grp);
      const page = doc.addPage([pw, ph]);
      const ax = m, ay = m, aw = pw - 2 * m, ah = ph - 2 * m;
      if (grp.length === 1) {
        drawInto(page, grp[0], ax, ay, aw, ah);
      } else {
        const cols = Math.ceil(Math.sqrt(grp.length));
        const rows = Math.ceil(grp.length / cols);
        const cw = aw / cols, ch = ah / rows;
        grp.forEach((e, i) => {
          const cx = ax + (i % cols) * cw;
          const cy = ay + (rows - 1 - Math.floor(i / cols)) * ch;
          drawInto(page, e, cx + 6, cy + 6, cw - 12, ch - 12, true);
        });
      }
      await tick();
    }

    setProgress(94, 'SAVING PDF...');
    const bytes = await doc.save();
    const blob = new Blob([bytes], { type: 'application/pdf' });
    setProgress(100, 'DONE.');
    showResult(blob, 'PDFNOVA-Images.pdf',
      `${n} image(s) → ${groups.length} page(s) · ${fmtSize(bytes.length)}`);
    const box = $('#tool-result .result-box');
    const again = document.createElement('button');
    again.id = 'btn-again'; again.className = 'btn-ghost btn-sm';
    again.textContent = 'Convert another';
    again.onclick = () => {
      S.images.forEach(im => URL.revokeObjectURL(im.url));
      S.images = [];
      $('#tool-result').classList.add('hidden');
      refreshImgPdf();
    };
    box.appendChild(again);
    setStatus('CONVERSION COMPLETE.');
  } catch (e) {
    progress(false);
    toast('⚠ ' + (e.message || 'Conversion failed.'));
    setStatus('ERROR.');
  }
}

/* ============================================================
   WIRE-UP
   ============================================================ */
const RUNNERS = { merge: runMerge, split: runSplit, rotate: runRotate, compress: runCompress, imgpdf: runImgPdf };
const REFRESH = { merge: refreshMerge, split: refreshSplit, rotate: refreshRotate, compress: refreshCompress, imgpdf: refreshImgPdf };

function initTool(name) {
  ({ merge: initMerge, split: initSplit, rotate: initRotate, compress: initCompress, imgpdf: initImgPdf })[name]();
  $('#btn-process').onclick = RUNNERS[name];
  $('#btn-clear').onclick = () => {
    if (name === 'imgpdf') {
      S.images.forEach(im => URL.revokeObjectURL(im.url));
      S.images = [];
    } else S.files = [];
    REFRESH[name]();
  };
}

/* home quick-drop → choose a tool */
(function initQuickDrop() {
  const zone = $('#quick-drop'), input = $('#quick-input');
  bindDropzone(zone, input, files => {
    if (!files.length) return;
    pendingFiles = files;
    const qs = $('#quick-status');
    if (qs) qs.textContent = `${files.length} FILE(S) RECEIVED — CHOOSE A TOOL.`;
    openToolPicker();
  }, true);
})();

let pendingFiles = null;
function openToolPicker() {
  const names = Object.keys(TOOLS).filter(n =>
    n !== 'imgpdf' || pendingFiles.some(f => IMG_RE(f)));
  const d = document.createElement('div');
  d.className = 'toast';
  d.innerHTML = `<div style="font-weight:700;margin-bottom:12px">Choose a tool for your ${files.length === 1 ? 'file' : files.length + ' files'}</div>
    <div style="display:flex;gap:10px;flex-wrap:wrap">${names.map(n =>
      `<button class="opt-btn" data-t="${n}">${TOOLS[n].title}</button>`).join('')}</div>`;
  document.body.appendChild(d);
  $$('.opt-btn', d).forEach(b => b.addEventListener('click', () => {
    d.remove();
    location.hash = '#/' + b.dataset.t;
    // hand files to the tool after init
    setTimeout(() => {
      if (!S) return;
      const tool = b.dataset.t;
      S.files = pendingFiles.slice(0, TOOLS[tool].multi ? undefined : 1);
      if (tool === 'split' || tool === 'rotate') {
        PDFDocument.load(S.files[0].buf, { ignoreEncryption: true })
          .then(doc => {
            S.doc = doc; S.count = doc.getPageCount();
            if (tool === 'split') { S.from = 1; S.to = S.count; }
            if (tool === 'rotate') { S.picked = new Set(); }
          })
          .catch(() => toast('⚠ Could not read that PDF.'))
          .finally(() => REFRESH[tool]?.());
      } else if (tool === 'merge') {
        S.files.forEach(f =>
          PDFDocument.load(f.buf, { ignoreEncryption: true })
            .then(d => { f.pages = d.getPageCount() + ' pages'; })
            .catch(() => {}));
        REFRESH[tool]?.();
      } else REFRESH[tool]?.();
      pendingFiles = null;
    }, 50);
  }));
  setTimeout(() => d.remove(), 20000);
}

/* pdf.js worker (for rotate thumbnails) */
if (typeof pdfjsLib !== 'undefined') {
  pdfjsLib.GlobalWorkerOptions.workerSrc =
    'https://unpkg.com/pdfjs-dist@3.11.174/build/pdf.worker.min.js';
}

/* boot + router */
boot();
setRoute();
