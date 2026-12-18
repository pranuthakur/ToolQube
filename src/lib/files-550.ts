import { numberIn } from "./mission-550-input";
import { writeLocalZip } from "./zip-550";

export const FILE_BATCH_LIMIT = 64 * 1024 * 1024;

type HeaderSignature = { label: string; extensions: string[]; match: (data: Uint8Array) => boolean };
const matches = (data: Uint8Array, signature: number[], at = 0) => data.length >= at + signature.length && signature.every((value, index) => data[at + index] === value);
const ascii = (data: Uint8Array, text: string, at = 0) => matches(data, Array.from(text, (char) => char.charCodeAt(0)), at);
const signatures: HeaderSignature[] = [
  { label: "PDF document", extensions: ["pdf"], match: (data) => ascii(data, "%PDF-") },
  { label: "PNG image", extensions: ["png", "apng"], match: (data) => matches(data, [137, 80, 78, 71, 13, 10, 26, 10]) },
  { label: "JPEG image", extensions: ["jpg", "jpeg", "jpe", "jfif"], match: (data) => matches(data, [255, 216, 255]) },
  { label: "GIF image", extensions: ["gif"], match: (data) => ascii(data, "GIF87a") || ascii(data, "GIF89a") },
  { label: "WebP image", extensions: ["webp"], match: (data) => ascii(data, "RIFF") && ascii(data, "WEBP", 8) },
  { label: "WAVE audio", extensions: ["wav", "wave"], match: (data) => (ascii(data, "RIFF") || ascii(data, "RF64")) && ascii(data, "WAVE", 8) },
  { label: "AVI video", extensions: ["avi"], match: (data) => ascii(data, "RIFF") && ascii(data, "AVI ", 8) },
  { label: "TIFF image", extensions: ["tiff", "tif"], match: (data) => matches(data, [73, 73, 42, 0]) || matches(data, [77, 77, 0, 42]) },
  { label: "ISO base media container", extensions: ["mp4", "m4v", "m4a", "mov", "3gp", "avif", "heif", "heic"], match: (data) => ascii(data, "ftyp", 4) },
  { label: "EBML container (WebM or Matroska)", extensions: ["webm", "mkv", "mka"], match: (data) => matches(data, [26, 69, 223, 163]) },
  { label: "ZIP container", extensions: ["zip", "docx", "xlsx", "pptx", "odt", "ods", "odp", "epub", "jar", "apk"], match: (data) => matches(data, [80, 75, 3, 4]) || matches(data, [80, 75, 5, 6]) },
  { label: "Gzip archive", extensions: ["gz", "gzip", "tgz"], match: (data) => matches(data, [31, 139, 8]) },
  { label: "7-Zip archive", extensions: ["7z"], match: (data) => matches(data, [55, 122, 188, 175, 39, 28]) },
  { label: "FLAC audio", extensions: ["flac"], match: (data) => ascii(data, "fLaC") },
  { label: "Ogg container", extensions: ["ogg", "oga", "ogv", "opus", "spx"], match: (data) => ascii(data, "OggS") },
  { label: "OLE compound container", extensions: ["doc", "xls", "ppt", "msi", "msg"], match: (data) => matches(data, [208, 207, 17, 224, 161, 177, 26, 225]) },
  { label: "SQLite database", extensions: ["sqlite", "sqlite3", "db"], match: (data) => ascii(data, "SQLite format 3\0") },
  { label: "DOS MZ signature", extensions: ["exe", "dll", "sys", "scr"], match: (data) => data.length >= 64 && ascii(data, "MZ") },
];

export function fileSignature(data: Uint8Array, filename: string, size: number) {
  if (!data.length) throw new Error("Choose a non-empty file.");
  const kind = signatures.find((signature) => signature.match(data));
  const extension = /\.([a-z0-9]{1,15})$/i.exec(filename)?.[1]?.toLowerCase() ?? "";
  return {
    filename, size, detected: kind?.label ?? "Unrecognized header",
    extension: extension || null,
    comparison: !kind ? "unknown" : !extension ? "missing extension" : kind.extensions.includes(extension) ? "compatible extension" : "possible mismatch",
    header: Array.from(data.slice(0, 64), (byte) => byte.toString(16).padStart(2, "0")).join(" "),
  };
}

type RenameOptions = { prefix: string; suffix: string; search: string; replacement: string; casing: string; numbering: boolean; start: number };
const reserved = /^(?:con|prn|aux|nul|com[1-9¹²³]|lpt[1-9¹²³])(?:\.|$)/i;
function safeLeaf(name: string) {
  let result = name.normalize("NFC").replace(/[/\\<>:"|?*\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g, "_").trim().replace(/[. ]+$/, "");
  if (!result) result = "file";
  if (reserved.test(result)) result = "_" + result;
  if (new TextEncoder().encode(result).length > 220) throw new Error("A generated filename exceeds 220 UTF-8 bytes. Shorten the rename options.");
  return result;
}

export function planRename(names: string[], options: RenameOptions) {
  if (!names.length || names.length > 100) throw new Error("Choose up to 100 files.");
  if ([options.prefix, options.suffix, options.search, options.replacement].some((part) => part.length > 80)) throw new Error("Rename options are limited to 80 characters.");
  const start = options.numbering ? numberIn(options.start, 0, 999999, "Starting number", true) : 0;
  const digits = Math.max(2, String(start + names.length - 1).length);
  const seen = new Map<string, number>();
  const rows = names.map((original, index) => {
    const extensionIndex = original.lastIndexOf(".");
    const extension = extensionIndex > 0 ? original.slice(extensionIndex) : "";
    let stem = extensionIndex > 0 ? original.slice(0, extensionIndex) : original;
    if (options.search) stem = stem.replaceAll(options.search, () => options.replacement);
    if (options.casing === "Lowercase") stem = stem.toLowerCase();
    if (options.casing === "Uppercase") stem = stem.toUpperCase();
    const number = options.numbering ? String(start + index).padStart(digits, "0") + "-" : "";
    const name = safeLeaf(options.prefix + number + stem + options.suffix + extension);
    const key = name.toLowerCase();
    seen.set(key, (seen.get(key) ?? 0) + 1);
    return { original, name, key };
  });
  return rows.map(({ original, name, key }) => ({ original, name, collision: seen.get(key)! > 1 }));
}

export async function renameZip(files: File[], plan: ReturnType<typeof planRename>, signal: AbortSignal, progress?: (fraction: number) => void) {
  if (files.length !== plan.length || plan.some((row) => row.collision)) throw new Error("Resolve filename collisions before exporting.");
  if (files.reduce((sum, file) => sum + file.size, 0) > FILE_BATCH_LIMIT) throw new Error("Files must total 64 MiB or less.");
  const { default: Zip } = await import("jszip");
  signal.throwIfAborted();
  const names = plan.map((row) => safeLeaf(row.name));
  if (new Set(names.map((name) => name.toLowerCase())).size !== names.length) throw new Error("ZIP filenames must be unique.");
  const zip = new Zip();
  files.forEach((file, index) => zip.file(names[index], file));
  return writeLocalZip(zip, FILE_BATCH_LIMIT + 256 * 1024, signal, progress);
}
