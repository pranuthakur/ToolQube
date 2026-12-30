"use client";

import { useLayoutEffect, useRef, useState } from "react";
import { useProcessor, type Result } from "./shared";

// Keep a completed export tied to the exact input that produced it, even if
// an older asynchronous job finishes after the next selection.
export function useImageResult<T>(source: unknown) {
  const current = useRef(source);
  const [result, setResult] = useState<T | null>(null);
  useLayoutEffect(() => {
    current.current = source;
    setResult(null);
  }, [source]);
  const publish = (next: T | null) => {
    if (source === current.current) setResult(next);
  };
  return [result, publish] as const;
}

export function useImageProcessor(source: unknown) {
  const processor = useProcessor();
  const [result, setResult] = useImageResult<Result>(source);
  return {
    ...processor, result, setResult,
    reset: () => setResult(null),
    run: (job: Parameters<typeof processor.run>[0]) => {
      setResult(null);
      return processor.run(job);
    },
  };
}
