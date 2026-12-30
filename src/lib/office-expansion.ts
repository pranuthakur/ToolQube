import type JSZip from "jszip";
import { loadSafeOfficeZip, OFFICE_ZIP_LIMITS } from "@/lib/office-zip";
import { parseSafeXml } from "@/lib/safe-xml";

const W = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
const CT = "http://schemas.openxmlformats.org/package/2006/content-types";
const REL = "http://schemas.openxmlformats.org/package/2006/relationships";
const DOCX_MIME = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
const XML_PART_LIMIT = 15 * 1024 * 1024;
const MAX_REPLACE_FIND = 2_000;
const MAX_REPLACE_TEXT = 10_000;

type Progress = (percent: number, message?: string) => void;
export type OfficeOutput = { blob: Blob; name: string; meta: string; preview?: string };

function officeXmlText(node: Element, includeDeleted = false) {
  const pieces: string[] = [];
  const walk = (element: Element) => {
    for (const child of Array.from(element.children)) {
      if (child.namespaceURI !== W) continue;
      if (child.localName === "t" || (includeDeleted && child.localName === "delText")) pieces.push(child.textContent ?? "");
      else if (child.localName === "tab") pieces.push("\t");
      else if (child.localName === "br" || child.localName === "cr") pieces.push("\n");
      else walk(child);
    }
  };
  walk(node);
  return pieces.join("");
}

function officeParagraphText(node: Element) {
  const paragraphs = Array.from(node.getElementsByTagNameNS(W, "p"));
  return paragraphs.length ? paragraphs.map((paragraph) => officeXmlText(paragraph)).join("\n") : officeXmlText(node);
}

async function loadDocx(input: ArrayBuffer) {
  const { zip, files, expandedBytes } = await loadSafeOfficeZip(input);
  if (zip.file("word/vbaProject.bin")) throw new Error("Macro-enabled Word documents are not supported. Macros are never executed.");
  if (!zip.file("[Content_Types].xml") || !zip.file("word/document.xml")) throw new Error("This ZIP does not contain the required DOCX package parts.");
  return { zip, files, expandedBytes };
}

async function readXmlPart(zip: JSZip, path: string, optional = false): Promise<Document | null> {
  const entry = zip.file(path);
  if (!entry) {
    if (optional) return null;
    throw new Error(`DOCX package is missing ${path}.`);
  }
  const metadata = (entry as unknown as { _data?: { uncompressedSize?: number } })._data;
  const size = metadata?.uncompressedSize;
  if (!Number.isFinite(size) || size! < 0 || size! > XML_PART_LIMIT) throw new Error(`The DOCX ${path} exceeds its 15 MB XML-part limit.`);
  let text: string;
  try { text = await entry.async("string"); }
  catch { throw new Error(`The DOCX ${path} could not be safely decompressed.`); }
  return parseSafeXml(text, `The DOCX ${path}`);
}

function saveXmlPart(zip: JSZip, path: string, document: Document) {
  zip.file(path, new XMLSerializer().serializeToString(document));
}

async function generateDocx(zip: JSZip, progress: Progress): Promise<Blob> {
  const blob = await zip.generateAsync({ type: "blob", mimeType: DOCX_MIME, compression: "DEFLATE", compressionOptions: { level: 3 } }, (metadata) => {
    progress(60 + Math.round(metadata.percent * 0.35), "Rebuilding the Office package…");
  });
  if (blob.size > OFFICE_ZIP_LIMITS.expandedBytes) throw new Error("Generated DOCX exceeds the 150 MB output safety limit.");
  return blob;
}

function textGroups(paragraph: Element): Element[][] {
  const groups: Element[][] = [];
  let current: Element[] = [];
  const flush = () => { if (current.length) groups.push(current); current = []; };
  const walk = (element: Element) => {
    for (const child of Array.from(element.children)) {
      if (child.namespaceURI !== W) continue;
      const name = child.localName;
      if (name === "t") { current.push(child); continue; }
      if (["rPr", "pPr", "proofErr", "bookmarkStart", "bookmarkEnd", "commentRangeStart", "commentRangeEnd"].includes(name)) continue;
      if (["r", "hyperlink", "smartTag", "customXml", "sdt", "sdtContent", "ins", "moveTo"].includes(name)) { walk(child); continue; }
      // Tabs, breaks, fields and drawings divide text runs and must not be
      // collapsed into one replacement segment.
      flush();
    }
  };
  walk(paragraph); flush();
  return groups;
}

function replaceParagraphText(document: Document, find: string, replacement: string) {
  let count = 0, changedGroups = 0;
  for (const paragraph of Array.from(document.getElementsByTagNameNS(W, "p"))) {
    for (const group of textGroups(paragraph)) {
      const source = group.map((node) => node.textContent ?? "").join("");
      if (!source.includes(find)) continue;
      let replaced = "";
      let cursor = 0;
      while (true) {
        const next = source.indexOf(find, cursor);
        if (next < 0) { replaced += source.slice(cursor); break; }
        replaced += source.slice(cursor, next) + replacement;
        count++; cursor = next + find.length;
      }
      if (replaced === source) continue;
      group[0].textContent = replaced;
      const firstText = group[0].textContent ?? "";
      if (/^\s|\s$/.test(firstText)) group[0].setAttributeNS("http://www.w3.org/XML/1998/namespace", "xml:space", "preserve");
      for (const node of group.slice(1)) node.textContent = "";
      changedGroups++;
    }
  }
  return { count, changedGroups };
}

export async function replaceDocxText(input: ArrayBuffer, fileName: string, find: string, replacement: string, progress: Progress): Promise<OfficeOutput> {
  if (!find || find.length > MAX_REPLACE_FIND) throw new Error("Find text must contain 1 to 2,000 characters.");
  if (replacement.length > MAX_REPLACE_TEXT) throw new Error("Replacement text is limited to 10,000 characters.");
  const { zip, files } = await loadDocx(input);
  const paths = files.map(([path]) => path).filter((path) => /^word\/(?:document|header\d*|footer\d*|footnotes|endnotes)\.xml$/i.test(path));
  if (!paths.includes("word/document.xml")) throw new Error("The DOCX document part is missing.");
  let count = 0, groups = 0, parts = 0;
  for (const [index, path] of paths.entries()) {
    const document = await readXmlPart(zip, path);
    const result = replaceParagraphText(document!, find, replacement);
    count += result.count; groups += result.changedGroups;
    if (result.count) { saveXmlPart(zip, path, document!); parts++; }
    progress(10 + Math.round((index + 1) / paths.length * 45), `Scanning ${path} (${index + 1}/${paths.length})…`);
  }
  if (!count) throw new Error("No matching text was found in supported document, header, footer, footnote or endnote parts.");
  const blob = await generateDocx(zip, progress);
  return { blob, name: `${fileName.replace(/\.docx$/i, "")}-replaced.docx`, meta: `${count} literal replacement(s) in ${groups} text group(s) across ${parts} XML part(s). In a match spanning split runs, replacement text takes the first run's formatting; unsupported fields, drawing text and non-listed parts are left unchanged.` };
}

function localAttr(element: Element, name: string) {
  return Array.from(element.attributes).find((attribute) => attribute.localName === name)?.value ?? "";
}

function associatedCommentText(document: Document) {
  const active = new Set<string>(), texts = new Map<string, string[]>();
  const walk = (element: Element) => {
    for (const child of Array.from(element.children)) {
      if (child.namespaceURI !== W) continue;
      if (child.localName === "commentRangeStart") { active.add(localAttr(child, "id")); continue; }
      if (child.localName === "commentRangeEnd") { active.delete(localAttr(child, "id")); continue; }
      if (child.localName === "t" || child.localName === "delText") {
        for (const id of active) { const list = texts.get(id) ?? []; list.push(child.textContent ?? ""); texts.set(id, list); }
      } else if (child.localName === "tab" || child.localName === "br" || child.localName === "cr") {
        for (const id of active) { const list = texts.get(id) ?? []; list.push(child.localName === "tab" ? "\t" : "\n"); texts.set(id, list); }
      } else walk(child);
    }
  };
  walk(document.documentElement);
  return new Map([...texts.entries()].map(([id, parts]) => [id, parts.join("")]));
}

function csvCell(value: unknown) { return `"${String(value ?? "").replaceAll('"', '""')}"`; }
function csv(rows: unknown[][]) { return rows.map((row) => row.map(csvCell).join(",")).join("\r\n"); }

export async function extractDocxComments(input: ArrayBuffer, fileName: string, progress: Progress): Promise<OfficeOutput> {
  const { zip } = await loadDocx(input);
  progress(20, "Reading comment records…");
  const commentsDocument = await readXmlPart(zip, "word/comments.xml", true);
  const document = await readXmlPart(zip, "word/document.xml");
  const associated = associatedCommentText(document!);
  const comments = commentsDocument ? Array.from(commentsDocument.getElementsByTagNameNS(W, "comment")) : [];
  const records = comments.map((comment) => ({
    id: localAttr(comment, "id"), author: localAttr(comment, "author"), initials: localAttr(comment, "initials"), date: localAttr(comment, "date"),
    commentText: officeParagraphText(comment), associatedText: associated.get(localAttr(comment, "id")) ?? "",
    association: associated.has(localAttr(comment, "id")) ? "matched comment range" : "no supported range text found",
  }));
  const output = csv([["id", "author", "initials", "date", "commentText", "associatedText", "association"], ...records.map((row) => Object.values(row))]);
  const blob = new Blob([output], { type: "text/csv;charset=utf-8" });
  return { blob, name: `${fileName.replace(/\.docx$/i, "")}-comments.csv`, meta: `${records.length} comments · range association is included only where explicit comment range markers are present`, preview: output };
}

function removeCommentReferenceNodes(document: Document) {
  const names = new Set(["commentRangeStart", "commentRangeEnd", "commentReference"]);
  for (const element of Array.from(document.getElementsByTagNameNS(W, "*"))) {
    if (names.has(element.localName)) element.parentNode?.removeChild(element);
  }
  for (const element of Array.from(document.getElementsByTagNameNS(W, "*"))) {
    for (const attribute of Array.from(element.attributes)) if (attribute.localName === "commentId") element.removeAttributeNode(attribute);
  }
}

export async function removeDocxComments(input: ArrayBuffer, fileName: string, progress: Progress): Promise<OfficeOutput> {
  const { zip, files } = await loadDocx(input);
  progress(20, "Removing comment parts and references…");
  const storyPaths = files.map(([path]) => path).filter((path) => /^word\/(?:document|header\d*|footer\d*|footnotes|endnotes)\.xml$/i.test(path));
  for (const [index, path] of storyPaths.entries()) {
    const story = await readXmlPart(zip, path);
    removeCommentReferenceNodes(story!); saveXmlPart(zip, path, story!);
    progress(20 + Math.round((index + 1) / Math.max(1, storyPaths.length) * 20), `Removing markers from ${path}…`);
  }

  const relPath = "word/_rels/document.xml.rels";
  const relationships = await readXmlPart(zip, relPath, true);
  let removedRelationships = 0;
  if (relationships) {
    const rels = Array.from(relationships.getElementsByTagNameNS(REL, "Relationship"));
    for (const relation of rels) {
      if (!relation) continue;
      const type = (relation.getAttribute("Type") ?? "").toLowerCase();
      const target = (relation.getAttribute("Target") ?? "").split("/").pop()?.toLowerCase() ?? "";
      if (type.endsWith("/comments") || type.endsWith("/commentsextended") || type.endsWith("/commentsids") || type.endsWith("/people") || /^(comments[^/]*|people)\.xml$/.test(target)) {
        relation.parentNode?.removeChild(relation); removedRelationships++;
      }
    }
    saveXmlPart(zip, relPath, relationships);
  }
  const contentTypes = await readXmlPart(zip, "[Content_Types].xml");
  const overrides = Array.from(contentTypes!.getElementsByTagNameNS(CT, "Override"));
  let removedOverrides = 0;
  for (const override of overrides) {
    if (!override) continue;
    const part = (override.getAttribute("PartName") ?? "").toLowerCase();
    if (/^\/word\/(?:comments[^/]*|people)\.xml$/.test(part)) { override.parentNode?.removeChild(override); removedOverrides++; }
  }
  saveXmlPart(zip, "[Content_Types].xml", contentTypes!);
  let removedParts = 0;
  for (const [path] of files) {
    if (/^word\/(?:comments[^/]*|people)\.xml$/i.test(path)) { zip.remove(path); removedParts++; }
  }
  const blob = await generateDocx(zip, progress);
  return { blob, name: `${fileName.replace(/\.docx$/i, "")}-comments-removed.docx`, meta: `Removed ${removedParts} comment-related part(s), ${removedRelationships} relationship(s), ${removedOverrides} content-type declaration(s), and document comment markers. Other package content is retained.` };
}

export async function inspectDocxRevisions(input: ArrayBuffer, fileName: string, progress: Progress): Promise<OfficeOutput> {
  const { zip } = await loadDocx(input);
  const document = await readXmlPart(zip, "word/document.xml");
  const revisionNames = ["ins", "del", "moveFrom", "moveTo"];
  const records: Array<Record<string, string>> = [];
  for (const name of revisionNames) {
    for (const revision of Array.from(document!.getElementsByTagNameNS(W, name))) {
      records.push({ kind: name === "ins" ? "insertion" : name === "del" ? "deletion" : name === "moveFrom" ? "moved-from" : "moved-to", id: localAttr(revision, "id"), author: localAttr(revision, "author"), date: localAttr(revision, "date"), text: officeXmlText(revision, name === "del" || name === "moveFrom") });
    }
  }
  progress(70, "Preparing revision inventory…");
  const output = csv([["kind", "id", "author", "date", "text"], ...records.map((row) => Object.values(row))]);
  return { blob: new Blob([output], { type: "text/csv;charset=utf-8" }), name: `${fileName.replace(/\.docx$/i, "")}-tracked-changes.csv`, meta: `${records.length} supported revision marker(s) in word/document.xml. This is a limited package inspection and does not claim full Microsoft Word revision compatibility.`, preview: output };
}

export { DOCX_MIME };
