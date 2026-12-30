import type JSZip from "jszip";
import { loadJSZip } from "@/lib/lazy-deps";

export const OFFICE_ZIP_LIMITS = {
  inputBytes: 50 * 1024 * 1024,
  entries: 2_000,
  entryBytes: 50 * 1024 * 1024,
  expandedBytes: 150 * 1024 * 1024,
  suspiciousRatio: 200,
  ratioCheckBytes: 1_000_000,
} as const;

type CentralEntry = { name: string; compressed: number; expanded: number; flags: number; externalAttributes: number };

export interface OfficeReadOptions {
  expandedBytes?: number;
  signal?: AbortSignal;
}

const u32 = (view: DataView, offset: number) => view.getUint32(offset, true);

function reject(reason: string): never {
  throw new Error(reason);
}

function validateEntryName(name: string) {
  const normalized = name.replace(/\/$/, "");
  if (
    !name || name.includes("\\") || name.startsWith("/") || /^[a-z]:/i.test(name) ||
    /[\u0000-\u001f\u007f]/.test(name) ||
    normalized.split("/").some((part) => part === "" || part === "." || part === "..")
  ) reject("Package contains an unsafe entry path.");
}

/**
 * Read ZIP central-directory metadata before JSZip is allowed to inflate any
 * member. Office inputs are small enough that ZIP64 is unnecessary and is
 * rejected explicitly. This also bounds entry-count work before JSZip parses
 * the directory.
 */
function inspectCentralDirectory(bytes: Uint8Array, expandedLimit: number): CentralEntry[] {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const minEocd = Math.max(0, bytes.byteLength - 22 - 0xffff);
  let eocd = -1;
  for (let offset = bytes.byteLength - 22; offset >= minEocd; offset--) {
    if (u32(view, offset) !== 0x06054b50) continue;
    const commentLength = view.getUint16(offset + 20, true);
    if (offset + 22 + commentLength === bytes.byteLength) { eocd = offset; break; }
  }
  if (eocd < 0) reject("The Office package is malformed or unsupported.");

  const disk = view.getUint16(eocd + 4, true);
  const centralDisk = view.getUint16(eocd + 6, true);
  const entriesOnDisk = view.getUint16(eocd + 8, true);
  const entryCount = view.getUint16(eocd + 10, true);
  const centralBytes = u32(view, eocd + 12);
  const centralOffset = u32(view, eocd + 16);
  if (disk !== 0 || centralDisk !== 0 || entriesOnDisk !== entryCount) reject("Multi-disk Office archives are not supported.");
  if (entryCount === 0xffff || centralBytes === 0xffffffff || centralOffset === 0xffffffff) reject("ZIP64 Office archives are not supported within the 50 MB input limit.");
  if (entryCount > OFFICE_ZIP_LIMITS.entries) reject("Office package contains too many entries (maximum 2,000).");
  if (centralOffset + centralBytes > eocd || centralOffset + centralBytes > bytes.byteLength) reject("The Office package has a malformed central directory.");

  const entries: CentralEntry[] = [];
  const names = new Set<string>();
  let offset = centralOffset;
  const end = centralOffset + centralBytes;
  for (let index = 0; index < entryCount; index++) {
    if (offset + 46 > end || u32(view, offset) !== 0x02014b50) reject("The Office package has a malformed central directory.");
    const flags = view.getUint16(offset + 8, true);
    const compressed = u32(view, offset + 20);
    const expanded = u32(view, offset + 24);
    const nameLength = view.getUint16(offset + 28, true);
    const extraLength = view.getUint16(offset + 30, true);
    const commentLength = view.getUint16(offset + 32, true);
    const diskStart = view.getUint16(offset + 34, true);
    const externalAttributes = u32(view, offset + 38);
    const next = offset + 46 + nameLength + extraLength + commentLength;
    if (next > end || diskStart !== 0) reject("The Office package has an invalid entry record.");
    if (flags & 0x0001) reject("Encrypted Office packages are not supported.");
    if (compressed === 0xffffffff || expanded === 0xffffffff) reject("ZIP64 Office entries are not supported within the 50 MB input limit.");

    let name: string;
    try {
      name = new TextDecoder("utf-8", { fatal: !!(flags & 0x0800) }).decode(bytes.subarray(offset + 46, offset + 46 + nameLength));
    } catch {
      reject("The Office package contains an invalid UTF-8 entry name.");
    }
    validateEntryName(name);
    const duplicateKey = name.toLowerCase();
    if (names.has(duplicateKey)) reject("The Office package contains duplicate entry names.");
    names.add(duplicateKey);

    // Unix symbolic links are not expected in Office documents and can carry
    // misleading paths for downstream consumers.
    const unixMode = externalAttributes >>> 16;
    if ((unixMode & 0xf000) === 0xa000) reject("Symbolic links are not supported in Office packages.");

    if (expanded > OFFICE_ZIP_LIMITS.entryBytes) reject("A package entry exceeds the 50 MB expanded entry limit.");
    entries.push({ name, compressed, expanded, flags, externalAttributes });
    offset = next;
  }
  if (offset !== end) reject("The Office package has unsupported central-directory records.");

  let total = 0;
  for (const entry of entries) {
    total += entry.expanded;
    if (total > OFFICE_ZIP_LIMITS.expandedBytes) reject("Expanded Office package exceeds the 150 MB safety limit.");
    if (total > expandedLimit) reject("The expanded Office package exceeds the preview size limit.");
    if (entry.expanded > OFFICE_ZIP_LIMITS.ratioCheckBytes && entry.compressed > 0 && entry.expanded / entry.compressed > OFFICE_ZIP_LIMITS.suspiciousRatio) {
      reject("Package contains an unusually compressed entry and was rejected as a possible ZIP bomb.");
    }
  }
  return entries;
}

export async function loadSafeOfficeZip(input: ArrayBuffer | Uint8Array, options?: OfficeReadOptions) {
  options?.signal?.throwIfAborted();
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
  if (bytes.byteLength < 22 || bytes.byteLength > OFFICE_ZIP_LIMITS.inputBytes) {
    reject("Choose a supported Office file from 22 bytes to 50 MB.");
  }
  if (bytes[0] !== 0x50 || bytes[1] !== 0x4b) reject("The uploaded file is not a valid ZIP-based Office document.");

  // This pass uses only the central directory and runs before JSZip parsing or
  // decompression. It rejects oversized declarations before any inflation.
  const expandedLimit = Math.min(options?.expandedBytes ?? OFFICE_ZIP_LIMITS.expandedBytes, OFFICE_ZIP_LIMITS.expandedBytes);
  const declared = inspectCentralDirectory(bytes, expandedLimit);
  // A failed chunk download says nothing about the validity of the file.
  const JSZipCtor = (await loadJSZip()).default;
  let zip: JSZip;
  try {
    zip = await JSZipCtor.loadAsync(bytes, { checkCRC32: false, createFolders: false });
  } catch {
    reject("The Office package is malformed, encrypted or unsupported.");
  }
  options?.signal?.throwIfAborted();

  const files = Object.entries(zip.files);
  if (files.length !== declared.length) reject("The Office package entry count is inconsistent.");
  let expandedBytes = 0;
  for (const [name, file] of files) {
    if (file.dir) continue;
    const data = (file as unknown as { _data?: { uncompressedSize?: number; compressedSize?: number } })._data;
    const size = data?.uncompressedSize;
    const compressed = data?.compressedSize;
    if (!Number.isFinite(size) || size! < 0 || size! > OFFICE_ZIP_LIMITS.entryBytes) {
      reject(`Package entry “${name.split("/").pop() || "entry"}” exceeds the 50 MB expanded entry limit.`);
    }
    expandedBytes += size!;
    if (expandedBytes > OFFICE_ZIP_LIMITS.expandedBytes) reject("Expanded Office package exceeds the 150 MB safety limit.");
    if (expandedBytes > expandedLimit) reject("The expanded Office package exceeds the preview size limit.");
    if (size! > OFFICE_ZIP_LIMITS.ratioCheckBytes && Number.isFinite(compressed) && compressed! > 0 && size! / compressed! > OFFICE_ZIP_LIMITS.suspiciousRatio) {
      reject("Package contains an unusually compressed entry and was rejected as a possible ZIP bomb.");
    }
  }
  if (!files.some(([, file]) => !file.dir)) reject("Office package has no files.");
  return { zip, files, expandedBytes };
}
