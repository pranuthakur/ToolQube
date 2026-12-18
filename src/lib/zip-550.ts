import type JSZip from "jszip";

export function writeLocalZip(archive: JSZip, limit: number, signal: AbortSignal, progress?: (fraction: number) => void) {
  return new Promise<Blob>((resolve, reject) => {
    signal.throwIfAborted();
    const stream = archive.generateInternalStream({ type: "arraybuffer", streamFiles: true, compression: "STORE" });
    const parts: ArrayBuffer[] = [];
    let bytes = 0;
    let closed = false;
    const abort = () => fail(signal.reason);
    function close() {
      if (closed) return false;
      closed = true;
      signal.removeEventListener("abort", abort);
      return true;
    }
    function fail(error: unknown) {
      if (!close()) return;
      stream.pause();
      parts.length = 0;
      reject(error);
    }
    signal.addEventListener("abort", abort, { once: true });
    stream.on("data", (chunk, metadata) => {
      if (closed) return;
      bytes += chunk.byteLength;
      if (bytes > limit) { fail(new Error("ZIP output exceeds the size limit.")); return; }
      parts.push(chunk);
      progress?.(metadata.percent / 100);
    }).on("error", fail).on("end", () => {
      if (close()) resolve(new Blob(parts, { type: "application/zip" }));
    }).resume();
  });
}
