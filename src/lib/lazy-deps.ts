// Cached lazy loaders for heavy client-side libraries.
// Each loader memoizes the dynamic import() promise so concurrent callers
// share a single chunk download and a failed load can be retried.

type Loader<T> = () => Promise<T>;

export function memoize<T>(loader: Loader<T>): () => Promise<T> {
  let p: Promise<T> | undefined;
  return () => {
    p ??= loader().catch((e) => {
      p = undefined;
      throw new Error("Could not load a processing component. Check your connection and try again. If it still fails, reload the page.", { cause: e });
    });
    return p;
  };
}

export const loadJSZip = memoize(() => import("jszip"));
export const loadXLSX = memoize(() => import("xlsx"));
export const loadPapa = memoize(() => import("papaparse"));
export const loadTesseract = memoize(() => import("tesseract.js"));
export const loadToml = memoize(() => import("smol-toml"));
