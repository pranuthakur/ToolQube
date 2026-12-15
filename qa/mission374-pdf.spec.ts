import { expect, test } from "@playwright/test";
import { PDFArray, PDFDict, PDFDocument, PDFHexString, PDFName, PDFString, StandardFonts } from "pdf-lib";
import { pdf374 } from "../src/lib/pdf-mission374";

const n = (key: string) => PDFName.of(key);
async function sample(text = "sample") {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const page = doc.addPage([612, 792]);
  page.drawText(text, { x: 32, y: 700, font });
  return { doc, bytes: Uint8Array.from(await doc.save()).buffer };
}
const json = (result: { preview?: string }) => JSON.parse(result.preview ?? "{}");

test("named destination inspector resolves supported name-tree and legacy entries", async () => {
  const { doc, bytes } = await sample();
  const page = doc.getPage(0);
  const tree = doc.context.obj({ Names: doc.context.obj([PDFString.of("start"), doc.context.obj([page.ref, n("Fit")])]) });
  doc.catalog.set(n("Names"), doc.context.obj({ Dests: tree }));
  doc.catalog.set(n("Dests"), doc.context.obj({ appendix: doc.context.obj([page.ref, n("FitH")]) }));
  const input = Uint8Array.from(await doc.save()).buffer;
  const result = await pdf374(input, "destinations.pdf", "namedDestinations", { format: "csv" });
  expect(result.name).toContain(".csv");
  expect(result.preview).toContain("start");
  expect(result.preview).toContain("appendix");
  expect(result.preview).toContain("true");
  expect(bytes.byteLength).toBeGreaterThan(0);
});

test("link destination editor preserves link geometry and rejects unsafe URL schemes", async () => {
  const { doc } = await sample();
  const second = doc.addPage();
  const page = doc.getPage(0);
  const link = doc.context.obj({ Type: n("Annot"), Subtype: n("Link"), Rect: [1, 2, 30, 40], A: { S: n("URI"), URI: PDFHexString.fromText("https://old.example/") } });
  page.node.addAnnot(doc.context.register(link));
  const input = Uint8Array.from(await doc.save()).buffer;
  const edited = await pdf374(input, "links.pdf", "editLink", { page: 1, annotationIndex: 0, destinationType: "internal", destinationPage: 2 });
  const result = await PDFDocument.load(await edited.blob.arrayBuffer());
  const annotations = result.context.lookup(result.getPage(0).node.get(n("Annots"))) as PDFArray;
  const annotation = result.context.lookup(annotations.get(0)) as PDFDict;
  expect(annotation.get(n("A"))).toBeUndefined();
  const destination = result.context.lookup(annotation.get(n("Dest"))) as PDFArray;
  expect(destination.get(0).toString()).toBe(result.getPage(1).ref.toString());
  expect((result.context.lookup(annotation.get(n("Rect"))) as PDFArray).size()).toBe(4);
  await expect(pdf374(input, "links.pdf", "editLink", { page: 1, annotationIndex: 0, destinationType: "external", url: "javascript:alert(1)" })).rejects.toThrow(/http and https/);
  const external = await pdf374(input, "links.pdf", "editLink", { page: 1, annotationIndex: 0, destinationType: "external", url: "https://new.example/path" });
  expect(external.name).toContain("links-edited");
});

test("viewer preferences editor retains existing print preferences", async () => {
  const { doc } = await sample();
  doc.catalog.set(n("ViewerPreferences"), doc.context.obj({ Duplex: n("DuplexFlipLongEdge"), PrintScaling: n("None") }));
  const input = Uint8Array.from(await doc.save()).buffer;
  const result = await pdf374(input, "view.pdf", "viewerPreferences", { pageLayout: "TwoColumnLeft", pageMode: "UseOutlines", HideToolbar: true, FitWindow: true });
  const edited = await PDFDocument.load(await result.blob.arrayBuffer());
  const preferences = edited.context.lookup(edited.catalog.get(n("ViewerPreferences"))) as PDFDict;
  expect(edited.catalog.get(n("PageLayout"))?.toString()).toBe("/TwoColumnLeft");
  expect(edited.catalog.get(n("PageMode"))?.toString()).toBe("/UseOutlines");
  expect(edited.context.lookup(preferences.get(n("Duplex")))?.toString()).toBe("/DuplexFlipLongEdge");
  expect(edited.context.lookup(preferences.get(n("HideToolbar")))?.toString()).toBe("true");
});

test("AcroForm comparator reports changed, missing, added and unsupported values", async () => {
  const a = await PDFDocument.create(); a.addPage(); a.getForm().createTextField("profile.name").setText("Ada"); a.getForm().createCheckBox("profile.active").check();
  const b = await PDFDocument.create(); b.addPage(); b.getForm().createTextField("profile.name").setText("Grace"); b.getForm().createTextField("new.field").setText("value");
  const result = await pdf374(Uint8Array.from(await a.save()).buffer, "a.pdf", "compareFields", { second: Uint8Array.from(await b.save()).buffer });
  const report = json(result);
  expect(report.fields).toContainEqual(expect.objectContaining({ name: "profile.name", status: "changed", firstValue: "Ada", secondValue: "Grace" }));
  expect(report.fields).toContainEqual(expect.objectContaining({ name: "profile.active", status: "missing" }));
  expect(report.fields).toContainEqual(expect.objectContaining({ name: "new.field", status: "added" }));
  expect(report.xfaSupported).toBe(false);
});

test("page content fingerprints are SHA-256, deterministic, and content-sensitive", async () => {
  const first = await sample("same content"), other = await sample("different content");
  const [a, b, c] = await Promise.all([first.bytes, first.bytes.slice(0), other.bytes].map((bytes) => pdf374(bytes, "sample.pdf", "fingerprints")));
  const hashes = [a, b, c].map((result) => json(result).pages[0].sha256);
  expect(hashes[0]).toMatch(/^[0-9a-f]{64}$/);
  expect(hashes[0]).toBe(hashes[1]);
  expect(hashes[0]).not.toBe(hashes[2]);
  await expect(pdf374(new ArrayBuffer(4), "bad.pdf", "fingerprints")).rejects.toThrow(/8 bytes/);
});
