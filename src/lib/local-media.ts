export function waitForMedia(element: HTMLMediaElement, event: string, signal: AbortSignal, start: () => void, timeout = 7000) {
  return new Promise<void>((resolve, reject) => {
    if (signal.aborted) { reject(signal.reason); return; }
    const cleanup = () => {
      clearTimeout(timer);
      element.removeEventListener(event, ready);
      element.removeEventListener("error", failed);
      signal.removeEventListener("abort", abort);
    };
    const ready = () => { cleanup(); resolve(); };
    const failed = () => { cleanup(); reject(new Error("The browser could not decode this media file.")); };
    const abort = () => { cleanup(); reject(signal.reason); };
    const timer = setTimeout(() => { cleanup(); reject(new Error("Media decoding or seeking timed out.")); }, timeout);
    element.addEventListener(event, ready, { once: true });
    element.addEventListener("error", failed, { once: true });
    signal.addEventListener("abort", abort, { once: true });
    try { start(); } catch (error) { cleanup(); reject(error); }
  });
}

function detachMedia(element: HTMLMediaElement) {
  element.pause();
  element.removeAttribute("src");
  element.load();
}

export function mediaPlayerRef(element: HTMLMediaElement | null) {
  if (element) return () => detachMedia(element);
}

export function releaseMedia(element: HTMLMediaElement, url: string) {
  detachMedia(element);
  URL.revokeObjectURL(url);
}

export function createCanvas(width: number, height: number) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Canvas rendering is unavailable.");
  return { canvas, context };
}

export function canvasBlob(canvas: HTMLCanvasElement, mime = "image/png") {
  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((blob) => blob && blob.type === mime ? resolve(blob) : reject(new Error("Could not encode the selected image format.")), mime, 0.9);
  });
}
