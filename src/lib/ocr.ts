import { fmtSize } from "./file-download";
import { loadTesseract } from "./lazy-deps";
import { models, revision } from "./ocr-models.json";

type Progress = (pct: number, message: string) => void;
type Model = typeof models[number];

async function getModel(model: Model, progress: (bytes: number, cached: boolean) => void) {
  const { code, size, name } = model;
  const url = code === "eng" ? "/tessdata/eng.traineddata.gz" :
    `https://raw.githubusercontent.com/tesseract-ocr/tessdata_fast/${revision}/${code}.traineddata`;
  const valid = (bytes: Uint8Array) => bytes.length === size && (code === "eng"
    ? bytes[0] === 31 && bytes[1] === 139
    : new DataView(bytes.buffer).getInt32(140, true) > 0);
  let cache: Cache | undefined;
  try {
    cache = await caches.open("toolqube-ocr-" + revision);
    const hit = await cache.match(url);
    if (hit) {
      const bytes = new Uint8Array(await hit.arrayBuffer());
      if (valid(bytes)) {
        progress(size, true);
        return bytes;
      }
      await cache.delete(url);
    }
  } catch { /* Storage can be disabled. Recognition still works online. */ }

  progress(0, false);
  try {
    const response = await fetch(url, {
      credentials: "omit", referrerPolicy: "no-referrer", signal: AbortSignal.timeout(120000),
    });
    if (!response.ok || !response.body) throw Error();
    const reader = response.body.getReader();
    const bytes = new Uint8Array(size);
    let offset = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes.set(value, offset);
      offset += value.length;
      progress(offset, false);
    }
    if (offset !== size || !valid(bytes)) throw Error();
    try { await cache?.put(url, new Response(bytes)); } catch { /* Quota exceeded */ }
    return bytes;
  } catch {
    throw Error(`Could not load the ${name} model (${fmtSize(size)}). Check your connection and retry or change your selection. OCR did not run.`);
  }
}

export async function startOcr(selected: Model[], update: Progress) {
  if (!selected.length) throw Error("Choose an OCR language.");
  const total = selected.reduce((sum, m) => sum + m.size, 0);
  const langs: { code: string; data: Uint8Array }[] = [];
  let loaded = 0;
  for (const model of selected) {
    const data = await getModel(model, (bytes, cached) => {
      update(5 + 35 * (loaded + bytes) / total,
        `${cached ? "Cached" : "Loading"} ${model.name} · ${fmtSize(bytes)} / ${fmtSize(model.size)}`);
    });
    langs.push({ code: model.code, data });
    loaded += model.size;
  }
  update(40, "Initializing OCR…");
  const { createWorker } = await loadTesseract();
  // Versioned Cache Storage above is the only source of cached model bytes.
  return new Promise<Awaited<ReturnType<typeof createWorker>>>((resolve, reject) => {
    const fail = () => reject(Error("OCR could not initialize " + selected.map(m => m.name).join(", ") + ". Try fewer languages or reload."));
    createWorker(langs, 1, {
      workerPath: "/tesseract/ocr-worker.js", workerBlobURL: false,
      corePath: "/tesseract-core", cacheMethod: "none", errorHandler: fail,
    }).then(resolve, fail);
  });
}
