export type TextFormat = "plain" | "json" | "xml" | "html" | "csv" | "tsv" | "markdown" | "code";
export type OfficeFormat = "docx" | "xlsx" | "pptx";

type FileResult = { blob: Blob; filename: string };

export type ResultPreviewDescriptor = FileResult & (
  | { kind: "pdf" | OfficeFormat | "unsupported" }
  | { kind: "text"; format: TextFormat }
  | { kind: "image"; mime: string; original?: Blob; originalMime?: string }
  | { kind: "audio" | "video"; mime: string }
);

export const PREVIEW_FILE_LIMIT = 25 * 1024 * 1024;
export const TEXT_PREVIEW_LIMIT = 256 * 1024;
export const TEXT_COPY_LIMIT = 2 * 1024 * 1024;

const imageTypes: Record<string, string> = {
  png: "image/png", apng: "image/apng", jpg: "image/jpeg", jpeg: "image/jpeg",
  webp: "image/webp", gif: "image/gif", bmp: "image/bmp", avif: "image/avif",
  ico: "image/x-icon",
};
const imageMimes = new Set([...Object.values(imageTypes), "image/vnd.microsoft.icon"]);
const officeMimes: Record<string, OfficeFormat> = {
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "docx",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": "xlsx",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation": "pptx",
};
const textExtensions: Record<string, TextFormat> = {
  txt: "plain", log: "plain", json: "json", xml: "xml", svg: "xml",
  html: "html", htm: "html", csv: "csv", tsv: "tsv", md: "markdown",
  markdown: "markdown", css: "code", js: "code", ts: "code", sql: "code",
  yaml: "code", yml: "code", toml: "code", ini: "code", ndjson: "code",
  jsonl: "code", rtf: "code", ics: "plain",
};
const textMimes: Record<string, TextFormat> = {
  "application/json": "json", "application/xml": "xml", "text/xml": "xml",
  "image/svg+xml": "xml", "text/html": "html", "text/csv": "csv",
  "text/tab-separated-values": "tsv", "text/markdown": "markdown",
  "application/yaml": "code", "application/toml": "code", "text/javascript": "code",
};
const audioTypes: Record<string, string> = {
  mp3: "audio/mpeg", wav: "audio/wav", oga: "audio/ogg", ogg: "audio/ogg",
  m4a: "audio/mp4", flac: "audio/flac",
};
const videoTypes: Record<string, string> = { mp4: "video/mp4", webm: "video/webm", ogv: "video/ogg" };

function extension(filename: string) {
  return /\.([a-z0-9]+)$/i.exec(filename)?.[1]?.toLowerCase() ?? "";
}

function mimeType(blob: Blob) {
  return blob.type.split(";")[0].trim().toLowerCase();
}

function ownValue<T>(mapping: Record<string, T>, key: string) {
  return Object.hasOwn(mapping, key) ? mapping[key] : undefined;
}

function rasterType(blob: Blob, filename: string) {
  const mime = mimeType(blob);
  if (imageMimes.has(mime)) return mime;
  if (!mime || mime === "application/octet-stream") return ownValue(imageTypes, extension(filename));
}

export function describeResult(blob: Blob, filename: string, original?: File): ResultPreviewDescriptor {
  const file = { blob, filename };
  const ext = extension(filename);
  const mime = mimeType(blob);
  const generic = !mime || mime === "application/octet-stream";
  if (mime === "application/pdf" || (generic && ext === "pdf")) return { ...file, kind: "pdf" };

  const office = ownValue(officeMimes, mime);
  if (office) return { ...file, kind: office };
  if (generic && (ext === "docx" || ext === "xlsx" || ext === "pptx")) return { ...file, kind: ext };

  const image = rasterType(blob, filename);
  if (image) {
    const originalMime = original && original.size > 0 && original.size <= PREVIEW_FILE_LIMIT
      ? rasterType(original, original.name)
      : undefined;
    return { ...file, kind: "image", mime: image, original: originalMime ? original : undefined, originalMime };
  }

  const format = ownValue(textMimes, mime)
    ?? (generic || mime.startsWith("text/") ? ownValue(textExtensions, ext) : undefined)
    ?? (mime.startsWith("text/") ? "plain" : undefined);
  if (format) return { ...file, kind: "text", format };

  const audio = Object.values(audioTypes).includes(mime) ? mime : generic ? ownValue(audioTypes, ext) : undefined;
  if (audio) return { ...file, kind: "audio", mime: audio };
  const video = Object.values(videoTypes).includes(mime) ? mime : generic ? ownValue(videoTypes, ext) : undefined;
  if (video) return { ...file, kind: "video", mime: video };
  return { ...file, kind: "unsupported" };
}
