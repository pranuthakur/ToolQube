import JSZip from "jszip";
import { loadSafeOfficeZip, OFFICE_ZIP_LIMITS } from "@/lib/office-zip";
import { parseSafeXml } from "@/lib/safe-xml";

const XML_PART_LIMIT = 50 * 1024 * 1024;
const PARSED_XML_PART_LIMIT = 15 * 1024 * 1024;

/** Preflight the ZIP centrally, then scan every XML part before a library parser sees it. */
export async function loadCheckedOfficeZip(input: ArrayBuffer | Uint8Array) {
  const pkg = await loadSafeOfficeZip(input);
  let scanned = 0;
  for (const [path, entry] of pkg.files) {
    if (entry.dir || !/\.(?:xml|rels)$/i.test(path)) continue;
    const declared = (entry as unknown as { _data?: { uncompressedSize?: number } })._data?.uncompressedSize;
    if (!Number.isFinite(declared) || declared! < 0 || declared! > XML_PART_LIMIT) throw new Error(`Office XML part “${path.split("/").pop()}” exceeds the 50 MB scan limit.`);
    scanned += declared!;
    if (scanned > OFFICE_ZIP_LIMITS.expandedBytes) throw new Error("Office XML parts exceed the 150 MB scan limit.");
    const xml = await entry.async("string");
    if (/<!\s*(?:DOCTYPE|ENTITY)\b/i.test(xml)) throw new Error(`Office XML part “${path.split("/").pop()}” contains a prohibited DTD or entity declaration.`);
  }
  return pkg;
}

export async function readOfficeXml(zip: JSZip, path: string, optional = false): Promise<Document | null> {
  const entry = zip.file(path);
  if (!entry) {
    if (optional) return null;
    throw new Error(`Office package is missing ${path}.`);
  }
  const size = (entry as unknown as { _data?: { uncompressedSize?: number } })._data?.uncompressedSize;
  if (!Number.isFinite(size) || size! < 0 || size! > PARSED_XML_PART_LIMIT) throw new Error(`Office XML part “${path.split("/").pop()}” exceeds its 15 MB parser limit.`);
  const text = await entry.async("string");
  return parseSafeXml(text, `Office XML part ${path}`);
}
