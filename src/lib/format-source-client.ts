import type { formatSource } from "./developer-formatting";

export function formatSourceInWorker(signal: AbortSignal, ...request: Parameters<typeof formatSource>) {
  return new Promise<string>((resolve, reject) => {
    signal.throwIfAborted();
    const worker = new Worker(new URL("./format-source.worker.ts", import.meta.url));
    const stop = () => {
      clearTimeout(timer);
      signal.removeEventListener("abort", onAbort);
      worker.terminate();
    };
    const onAbort = () => { stop(); reject(signal.reason); };
    const timer = setTimeout(() => { stop(); reject(new Error("Formatting exceeded the 10-second limit.")); }, 10_000);
    signal.addEventListener("abort", onAbort, { once: true });
    worker.onmessage = ({ data }: MessageEvent<{ value?: string; error?: string }>) => {
      stop();
      if (data.value === undefined) reject(new Error(data.error || "Formatting failed."));
      else resolve(data.value);
    };
    worker.onerror = () => { stop(); reject(new Error("The browser could not start the formatting worker.")); };
    worker.postMessage(request);
  });
}
