"use client";

import { useCallback, useEffect, useRef, useState } from "react";

export type RegexWorkerRequest =
  | { kind: "tester"; pattern: string; flags: string; text: string; replacement: string }
  | { kind: "replace"; pattern: string; text: string; replacement: string; literal: boolean; wholeWord: boolean; ignoreCase: boolean; all: boolean }
  | { kind: "batch-replace"; text: string; rules: Array<{ pattern: string; replacement: string; literal: boolean; wholeWord: boolean; ignoreCase: boolean; all: boolean }> };

export type RegexWorkerResponse = {
  id?: number;
  kind: RegexWorkerRequest["kind"];
  ok: boolean;
  error?: string;
  matches?: { index: number; text: string; groups: string[] }[];
  count?: number;
  ruleCounts?: number[];
  replaced?: string;
  output?: string;
};

const REGEX_TIMEOUT_MS = 2_500;

/** Run an ordered batch in the same bounded local worker used by the regex tools. */
export function runRegexWorkerRequest(request: RegexWorkerRequest, signal?: AbortSignal): Promise<RegexWorkerResponse> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) { reject(new Error("Regex operation cancelled.")); return; }
    let worker: Worker;
    try { worker = new Worker("/regex-worker.js"); }
    catch { reject(new Error("A browser worker could not be started for safe regex processing.")); return; }
    let finished = false;
    const timer = window.setTimeout(() => finish(new Error("Regex execution exceeded the 2.5 second safety limit and was stopped. Simplify the pattern or shorten the input.")), REGEX_TIMEOUT_MS);
    const finish = (error?: Error, response?: RegexWorkerResponse) => {
      if (finished) return;
      finished = true; window.clearTimeout(timer); signal?.removeEventListener("abort", abort); worker.terminate();
      if (error) reject(error); else if (response) resolve(response); else reject(new Error("The regex worker returned no result."));
    };
    const abort = () => finish(new Error("Regex operation cancelled."));
    signal?.addEventListener("abort", abort, { once: true });
    worker.onmessage = (event: MessageEvent<RegexWorkerResponse>) => finish(undefined, event.data);
    worker.onerror = () => finish(new Error("The regex worker failed. Check the rules and try again."));
    worker.postMessage(request);
  });
}

export function useRegexWorker(request: RegexWorkerRequest | null) {
  const [response, setResponse] = useState<RegexWorkerResponse | null>(null);
  const [pending, setPending] = useState(false);
  const workerRef = useRef<Worker | null>(null);
  const terminateRef = useRef<(() => void) | null>(null);
  const timeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const idRef = useRef(0);

  const cancel = useCallback(() => {
    const worker = workerRef.current;
    if (!worker) return;
    workerRef.current = null;
    terminateRef.current?.();
    terminateRef.current = null;
    if (timeoutRef.current) clearTimeout(timeoutRef.current);
    timeoutRef.current = null;
    setPending(false);
    setResponse({ kind: request?.kind ?? "tester", ok: false, error: "Regex operation cancelled." });
  }, [request?.kind]);

  useEffect(() => {
    if (!request) {
      setResponse(null);
      setPending(false);
      return;
    }

    let worker: Worker;
    try {
      worker = new Worker("/regex-worker.js");
    } catch {
      setResponse({ kind: request.kind, ok: false, error: "A browser worker could not be started for safe regex processing." });
      setPending(false);
      return;
    }

    const id = ++idRef.current;
    let terminated = false;
    const terminateOnce = () => {
      if (terminated) return;
      terminated = true;
      worker.terminate();
    };
    workerRef.current = worker;
    terminateRef.current = terminateOnce;
    setResponse(null);
    setPending(true);
    const finish = (next: RegexWorkerResponse) => {
      if (workerRef.current !== worker) return;
      workerRef.current = null;
      if (timeoutRef.current) clearTimeout(timeoutRef.current);
      timeoutRef.current = null;
      terminateOnce();
      setPending(false);
      setResponse(next);
    };

    worker.onmessage = (event: MessageEvent<RegexWorkerResponse>) => finish(event.data);
    worker.onerror = () => finish({ kind: request.kind, ok: false, error: "The regex worker failed. Check the pattern and try again." });
    timeoutRef.current = setTimeout(() => {
      if (workerRef.current !== worker) return;
      workerRef.current = null;
      terminateOnce();
      timeoutRef.current = null;
      setPending(false);
      setResponse({ kind: request.kind, ok: false, error: "Regex execution exceeded the 2.5 second safety limit and was stopped. Simplify the pattern or shorten the input." });
    }, REGEX_TIMEOUT_MS);
    worker.postMessage({ ...request, id });

    return () => {
      if (timeoutRef.current) clearTimeout(timeoutRef.current);
      timeoutRef.current = null;
      if (workerRef.current === worker) workerRef.current = null;
      if (terminateRef.current === terminateOnce) terminateRef.current = null;
      terminateOnce();
    };
  }, [request]);

  return { response, pending, cancel };
}
