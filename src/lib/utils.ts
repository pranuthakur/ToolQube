export { cn } from "./class-names";

export { fmtSize, downloadBlob } from "./file-download";

export const PDF_ACCEPT = {
  "application/pdf": [".pdf"],
};

export const IMG_ACCEPT = {
  "image/jpeg": [".jpg", ".jpeg"],
  "image/png": [".png"],
  "image/webp": [".webp"],
};

export const IMG_ALL_ACCEPT = {
  "image/jpeg": [".jpg", ".jpeg"],
  "image/png": [".png"],
  "image/webp": [".webp"],
};

export function baseName(name: string): string {
  return name.replace(/\.[^.]+$/, "");
}
