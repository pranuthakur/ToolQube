import * as hb from "harfbuzzjs";
import {
  PDFDocument,
  PDFPage,
  PDFHexString,
  PDFString,
  PDFName,
  beginText,
  endText,
  setFontAndSize,
  setTextMatrix,
  showText,
  setFillingColor,
  RGB,
} from "pdf-lib";

const hex = (n: number) => n.toString(16).padStart(4, "0");
const unicode = (s: string) =>
  s
    .split("")
    .map((c) => hex(c.charCodeAt(0)))
    .join("");

// A glyph ID alone cannot identify the original Unicode after substitution.
// Assign CIDs per (glyph, source sequence), keeping logical order even for
// pre-base vowels. Position every glyph using the shaper's GPOS offsets.
export async function loadFace(name: string, existingPages = false) {
  const response = await fetch("/docx-fonts/" + name + ".ttf");
  if (!response.ok)
    throw Error("Could not load local fonts. Reload ToolQube and try again.");
  const data = await response.arrayBuffer();
  const face = new hb.Face(new hb.Blob(data), 0);
  const font = new hb.Font(face);
  const codes = new Map<string, number>();
  const ids = [0],
    widths = [0],
    mappings: string[] = [];
  // A stamp must never replace an existing page's font or its Unicode map.
  const pages = new Map<PDFPage, PDFName>();
  function shape(text: string, size: number) {
    const buffer = new hb.Buffer();
    buffer.addText(text);
    buffer.guessSegmentProperties();
    hb.shape(font, buffer);
    const g = buffer.getGlyphInfosAndPositions();
    let width = 0;
    const scale = size / face.upem;
    const positions: { cid: number; x: number; y: number }[] = [];
    for (let i = 0; i < g.length;) {
      let end = i + 1;
      while (end < g.length && g[end].cluster === g[i].cluster) end++;
      const source = text.slice(g[i].cluster, g[end]?.cluster ?? text.length);
      for (let j = i; j < end; j++) {
        const glyph = g[j];
        if (!glyph.codepoint)
          throw Error(
            "A character has no local glyph (U+" +
              source.codePointAt(0)?.toString(16).toUpperCase() +
              "). Use Word or LibreOffice to export this document.",
          );
        const chars =
          j === end - 1 ? source.slice(j - i) : source.slice(j - i, j - i + 1);
        const advance = glyph.xAdvance ?? 0;
        const key = glyph.codepoint + ":" + chars + ":" + advance;
        let cid = codes.get(key);
        if (!cid) {
          cid = ids.length;
          if (cid > 65535)
            throw Error(
              "Too many glyph variants. Split the document before conversion.",
            );
          codes.set(key, cid);
          ids.push(glyph.codepoint);
          widths.push(Math.round((advance * 1000) / face.upem));
          mappings.push(
            "<" + hex(cid) + "> <" + unicode(chars || "\u200b") + ">",
          );
        }
        positions.push({
          cid,
          x: width + (glyph.xOffset ?? 0) * scale,
          y: (glyph.yOffset ?? 0) * scale,
        });
        width += advance * scale;
      }
      i = end;
    }
    return {
      width,
      draw(page: PDFPage, x: number, y: number, color: RGB, italic: boolean) {
        const resource = pages.get(page) ?? (existingPages
          ? page.node.newFontDictionaryKey(name)
          : PDFName.of(name));
        pages.set(page, resource);
        page.pushOperators(
          beginText(),
          setFillingColor(color),
          setFontAndSize(resource, size),
        );
        for (const p of positions)
          page.pushOperators(
            setTextMatrix(1, 0, italic ? 0.2 : 0, 1, x + p.x, y + p.y),
            showText(PDFHexString.of(hex(p.cid))),
          );
        page.pushOperators(endText());
      },
    };
  }
  function embed(pdf: PDFDocument) {
    if (!pages.size) return;
    const c = pdf.context;
    const descriptor = c.register(
      c.obj({
        Type: "FontDescriptor",
        FontName: name,
        Flags: 4,
        FontBBox: [-1100, -600, 2500, 1500],
        ItalicAngle: 0,
        Ascent: 1000,
        Descent: -400,
        CapHeight: 714,
        StemV: 90,
        FontFile2: c.register(
          c.flateStream(new Uint8Array(data), { Length1: data.byteLength }),
        ),
      }),
    );
    const gid = new Uint8Array(ids.length * 2);
    const view = new DataView(gid.buffer);
    ids.forEach((id, i) => view.setUint16(i * 2, id));
    const descendant = c.register(
      c.obj({
        Type: "Font",
        Subtype: "CIDFontType2",
        BaseFont: name,
        CIDSystemInfo: {
          Registry: PDFString.of("Adobe"),
          Ordering: PDFString.of("Identity"),
          Supplement: 0,
        },
        FontDescriptor: descriptor,
        CIDToGIDMap: c.register(c.flateStream(gid)),
        W: [0, widths],
      }),
    );
    let cmap =
      "/CIDInit /ProcSet findresource begin\n12 dict begin\nbegincmap\n/CIDSystemInfo << /Registry (Adobe) /Ordering (UCS) /Supplement 0 >> def\n/CMapName /Adobe-Identity-UCS def\n/CMapType 2 def\n1 begincodespacerange\n<0000> <FFFF>\nendcodespacerange\n";
    for (let i = 0; i < mappings.length; i += 100) {
      const part = mappings.slice(i, i + 100);
      cmap +=
        part.length + " beginbfchar\n" + part.join("\n") + "\nendbfchar\n";
    }
    cmap += "endcmap\nCMapName currentdict /CMap defineresource pop\nend\nend";
    const ref = c.register(
      c.obj({
        Type: "Font",
        Subtype: "Type0",
        BaseFont: name,
        Encoding: "Identity-H",
        DescendantFonts: [descendant],
        ToUnicode: c.register(c.flateStream(cmap)),
      }),
    );
    for (const [page, resource] of pages) page.node.setFontDictionary(resource, ref);
  }
  return { shape, embed };
}
