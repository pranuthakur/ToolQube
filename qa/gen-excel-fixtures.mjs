// Generates fixtures for the PDF→Excel QA spec.
// Run: node qa/gen-excel-fixtures.mjs
import { PDFDocument, StandardFonts } from "pdf-lib";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const OUT = path.join(path.dirname(fileURLToPath(import.meta.url)), "fixtures");

/* ---------- 1. table PDF: 2 pages, positioned text columns ---------- */
async function makeTablePdf() {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);

  const drawTable = (page, title, headers, rows) => {
    const { width } = page.getSize();
    let y = page.getHeight() - 70;
    page.drawText(title, { x: 50, y, size: 16, font: bold });
    y -= 30;
    const colX = [50, 200, 320, 430];
    const colW = [140, 110, 100, 120];
    // header row
    headers.forEach((h, i) => page.drawText(h, { x: colX[i], y, size: 11, font: bold }));
    y -= 22;
    for (const r of rows) {
      r.forEach((c, i) => page.drawText(String(c), { x: colX[i], y, size: 10, font }));
      y -= 18;
    }
  };

  // page 1 — sales table
  const p1 = doc.addPage([612, 792]);
  drawTable(p1, "Q1 Sales Report", ["Region", "Units", "Revenue", "Rep"], [
    ["North", "1,240", "$48,200", "A. Rao"],
    ["South", "980", "$37,450", "J. Kim"],
    ["East", "1,105", "$41,900", "M. Diaz"],
    ["West", "1,430", "$52,300", "S. Patel"],
  ]);

  // page 2 — different table
  const p2 = doc.addPage([612, 792]);
  drawTable(p2, "Inventory", ["SKU", "Item", "Qty", "Price"], [
    ["A-100", "Widget", "340", "$12.50"],
    ["A-101", "Gadget", "85", "$44.00"],
    ["B-200", "Sprocket", "512", "$3.75"],
  ]);

  const bytes = await doc.save();
  fs.writeFileSync(path.join(OUT, "excel-table.pdf"), bytes);
  console.log("wrote excel-table.pdf", bytes.length, "bytes");
}

/* ---------- 2. encrypted PDF (Standard security handler, V=1 R=2, RC4-40) ---------- */
const PAD = Buffer.from("28BF4E5E4E758A4164004E56FFFA01082E2E00B6D0683E802F0CA9FE6453697A", "hex");

function padPwd(pwd) {
  const b = Buffer.from(pwd, "latin1");
  const out = Buffer.alloc(32);
  const n = Math.min(b.length, 32);
  b.copy(out, 0, 0, n);
  if (n < 32) PAD.copy(out, n, 0, 32 - n);
  return out;
}

function rc4(key, data) {
  const S = Array.from({ length: 256 }, (_, i) => i);
  let j = 0;
  for (let i = 0; i < 256; i++) {
    j = (j + S[i] + key[i % key.length]) & 0xff;
    [S[i], S[j]] = [S[j], S[i]];
  }
  const out = Buffer.alloc(data.length);
  let a = 0; j = 0;
  for (let k = 0; k < data.length; k++) {
    a = (a + 1) & 0xff;
    j = (j + S[a]) & 0xff;
    [S[a], S[j]] = [S[j], S[a]];
    out[k] = data[k] ^ S[(S[a] + S[j]) & 0xff];
  }
  return out;
}

const md5 = (...parts) => crypto.createHash("md5").update(Buffer.concat(parts)).digest();

function makeEncryptedPdf() {
  const userPwd = "user1234";
  const ownerPwd = "owner5678";
  const P = -4; // signed 32-bit LE
  const id0 = crypto.randomBytes(16);

  const userPad = padPwd(userPwd);
  const ownerPad = padPwd(ownerPwd);
  const oKey = md5(ownerPad).subarray(0, 5);
  const O = rc4(oKey, userPad);

  const pBuf = Buffer.alloc(4);
  pBuf.writeInt32LE(P, 0);
  const fileKey = md5(userPad, O, pBuf, id0).subarray(0, 5);
  const U = rc4(fileKey, PAD);

  // object key for object 5 (contents stream string)
  const objNum = 5, genNum = 0;
  const objHdr = Buffer.alloc(5);
  objHdr.writeUIntLE(objNum, 0, 3);
  objHdr.writeUIntLE(genNum, 3, 2);
  const objKey = md5(fileKey, objHdr).subarray(0, Math.min(fileKey.length + 5, 16));

  const plain = "Secret PDF text for QA";
  const enc = rc4(objKey, Buffer.from(plain, "latin1"));
  const encHex = enc.toString("hex").toUpperCase();

  const stream = `BT /F1 18 Tf 72 720 Td <${encHex}> Tj ET`;

  const objects = [
    `<< /Type /Catalog /Pages 2 0 R >>`,
    `<< /Type /Pages /Kids [3 0 R] /Count 1 >>`,
    `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>`,
    `<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>`,
    `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`,
    `<< /Filter /Standard /V 1 /R 2 /Length 40 /O <${O.toString("hex").toUpperCase()}> /U <${U.toString("hex").toUpperCase()}> /P ${P} >>`,
  ];

  let pdf = "%PDF-1.4\n";
  const offsets = [0];
  objects.forEach((body, i) => {
    offsets.push(Buffer.byteLength(pdf, "latin1"));
    pdf += `${i + 1} 0 obj\n${body}\nendobj\n`;
  });
  const xrefPos = Buffer.byteLength(pdf, "latin1");
  pdf += `xref\n0 ${objects.length + 1}\n`;
  pdf += "0000000000 65535 f \n";
  for (let i = 1; i <= objects.length; i++) {
    pdf += `${String(offsets[i]).padStart(10, "0")} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R /Encrypt 6 0 R /ID [<${id0.toString("hex").toUpperCase()}> <${id0.toString("hex").toUpperCase()}>] >>\n`;
  pdf += `startxref\n${xrefPos}\n%%EOF`;

  fs.writeFileSync(path.join(OUT, "encrypted.pdf"), Buffer.from(pdf, "latin1"));
  console.log("wrote encrypted.pdf", Buffer.byteLength(pdf), "bytes");
}

await makeTablePdf();
makeEncryptedPdf();
