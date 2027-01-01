import {
  PDFDocument, PDFDict, PDFName, PDFString, PDFHexString, PDFRawStream,
  decodePDFRawStream,
} from "pdf-lib";

const key = PDFName.of;
// CC0, https://github.com/saucecontrol/Compact-ICC-Profiles/blob/master/profiles/sRGB-v2-micro.icc
const srgb = "AAAByGxjbXMCEAAAbW50clJHQiBYWVogB+IAAwAUAAkADgAdYWNzcE1TRlQAAAAAc2F3c2N0cmwAAAAAAAAAAAAAAAAAAPbWAAEAAAAA0y1oYW5knZEAPUCAsD1AdCyBnqUijgAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAJZGVzYwAAAPAAAABfY3BydAAAAQwAAAAMd3RwdAAAARgAAAAUclhZWgAAASwAAAAUZ1hZWgAAAUAAAAAUYlhZWgAAAVQAAAAUclRSQwAAAWgAAABgZ1RSQwAAAWgAAABgYlRSQwAAAWgAAABgZGVzYwAAAAAAAAAFdVJHQgAAAAAAAAAAAAAAAHRleHQAAAAAQ0MwAFhZWiAAAAAAAADzVAABAAAAARbJWFlaIAAAAAAAAG+gAAA48gAAA49YWVogAAAAAAAAYpYAALeJAAAY2lhZWiAAAAAAAAAkoAAAD4UAALbEY3VydgAAAAAAAAAqAAAAfAD4AZwCdQODBMkGTggSChgMYg70Ec8U9hhqHC4gQySsKWoufjPrObM/1kZXTTZUdlwXZB1shnVWfo2ILJI2nKunjLLbvpnKx9dl5Hfx+f//";

function metadata(doc: PDFDocument) {
  function property(name: string, value?: string, container?: "Alt" | "Seq") {
    if (!value) return "";
    let text = value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/\r/g, "&#13;");
    if (container) {
      const lang = container === "Alt" ? ' xml:lang="x-default"' : "";
      text = `<rdf:${container}><rdf:li${lang}>${text}</rdf:li></rdf:${container}>`;
    }
    return `<${name}>${text}</${name}>`;
  }
  return new TextEncoder().encode(`<?xpacket begin="\uFEFF" id="W5M0MpCehiHzreSzNTczkc9d"?>
<x:xmpmeta xmlns:x="adobe:ns:meta/">
 <rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">
  <rdf:Description rdf:about="" xmlns:pdfaid="http://www.aiim.org/pdfa/ns/id/"
    xmlns:pdf="http://ns.adobe.com/pdf/1.3/" xmlns:dc="http://purl.org/dc/elements/1.1/"
    xmlns:xmp="http://ns.adobe.com/xap/1.0/">
   <pdfaid:part>1</pdfaid:part><pdfaid:conformance>B</pdfaid:conformance>
   ${property("dc:title", doc.getTitle(), "Alt")}
   ${property("dc:creator", doc.getAuthor(), "Seq")}
   ${property("dc:description", doc.getSubject(), "Alt")}
   ${property("pdf:Keywords", doc.getKeywords())}
   ${property("pdf:Producer", doc.getProducer())}
   ${property("xmp:CreatorTool", doc.getCreator())}
   ${property("xmp:CreateDate", doc.getCreationDate()?.toISOString())}
   ${property("xmp:ModifyDate", doc.getModificationDate()?.toISOString())}
  </rdf:Description>
 </rdf:RDF>
</x:xmpmeta>
<?xpacket end="w"?>`);
}

// Only an identity mapping lets us derive CIDs directly from TrueType glyph IDs.
function addIdentityCIDSets(doc: PDFDocument) {
  for (const [, font] of doc.context.enumerateIndirectObjects()) {
    if (!(font instanceof PDFDict) || font.get(key("Subtype")) !== key("CIDFontType2") ||
        font.get(key("CIDToGIDMap")) !== key("Identity") ||
        !/^\/[A-Z]{6}\+/.test(String(font.get(key("BaseFont"))))) continue;
    const descriptor = font.lookupMaybe(key("FontDescriptor"), PDFDict);
    if (!descriptor || descriptor.has(key("CIDSet"))) continue;
    const file = descriptor.lookup(key("FontFile2"));
    if (!(file instanceof PDFRawStream)) continue;
    const data = decodePDFRawStream(file).decode();
    const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
    if (data.length < 12 || view.getUint32(0) !== 0x00010000) continue;
    const end = 12 + view.getUint16(4) * 16;
    if (end > data.length) continue;
    for (let i = 12; i < end; i += 16) {
      if (view.getUint32(i) !== 0x6d617870) continue; // maxp
      const offset = view.getUint32(i + 8);
      if (offset + 6 > data.length) break;
      const count = view.getUint16(offset + 4);
      const bits = new Uint8Array(Math.ceil(count / 8));
      for (let id = 0; id < count; id++) bits[id >> 3] |= 128 >> (id % 8);
      descriptor.set(key("CIDSet"), doc.context.register(doc.context.flateStream(bits)));
      break;
    }
  }
}

export async function preparePdfA(input: ArrayBuffer) {
  const doc = await PDFDocument.load(input);
  const { context, catalog } = doc;
  doc.setProducer("ToolQube");
  catalog.set(key("Metadata"), context.register(context.stream(metadata(doc), {
    Type: "Metadata", Subtype: "XML",
  })));
  if (!context.trailerInfo.ID) {
    const id = PDFHexString.of(crypto.randomUUID().replaceAll("-", ""));
    context.trailerInfo.ID = context.obj([id, id]);
  }
  if (!catalog.has(key("OutputIntents"))) {
    const bytes = Uint8Array.from(atob(srgb), c => c.charCodeAt(0));
    const profile = context.register(context.flateStream(bytes, { N: 3 }));
    const intent = context.obj({
      Type: "OutputIntent", S: "GTS_PDFA1",
      OutputConditionIdentifier: PDFString.of("sRGB IEC61966-2.1"),
      DestOutputProfile: profile,
    });
    catalog.set(key("OutputIntents"), context.obj([context.register(intent)]));
  }
  addIdentityCIDSets(doc);
  return { bytes: await doc.save({ useObjectStreams: false }), pages: doc.getPageCount() };
}
