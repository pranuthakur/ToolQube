/* PDF Standard Security Handler (R=2/3/4) — pure-TS implementation.
   RC4 (V=1/2) and AESV2 (AES-128-CBC crypt filters, R=4) supported.
   R=5/6 (AES-256, PDF 2.0) is rejected with a clear error. */

const te = new TextEncoder();

/* ---------------- MD5 (RFC 1321) ---------------- */
function md5(input: Uint8Array): Uint8Array {
  const S = [7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22,
    5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20,
    4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23,
    6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21];
  const K = new Uint32Array(64);
  for (let i = 0; i < 64; i++) K[i] = Math.floor(Math.abs(Math.sin(i + 1)) * 4294967296) >>> 0;
  const bitLen = input.length * 8;
  const total = (((input.length + 8) >> 6) + 1) << 6;
  const padded = new Uint8Array(total);
  padded.set(input);
  padded[input.length] = 0x80;
  const dv = new DataView(padded.buffer);
  dv.setUint32(total - 8, bitLen >>> 0, true);
  dv.setUint32(total - 4, Math.floor(bitLen / 4294967296), true);
  let a0 = 0x67452301, b0 = 0xefcdab89, c0 = 0x98badcfe, d0 = 0x10325476;
  const M = new Uint32Array(16);
  const F = (x: number, y: number, z: number) => (x & y) | (~x & z);
  const G = (x: number, y: number, z: number) => (x & z) | (y & ~z);
  const H = (x: number, y: number, z: number) => x ^ y ^ z;
  const I = (x: number, y: number, z: number) => y ^ (x | ~z);
  const rot = (x: number, c: number) => (x << c) | (x >>> (32 - c));
  for (let off = 0; off < total; off += 64) {
    for (let j = 0; j < 16; j++) M[j] = dv.getUint32(off + j * 4, true);
    let A = a0, B = b0, C = c0, D = d0;
    for (let i = 0; i < 64; i++) {
      let f: number, g: number;
      if (i < 16) { f = F(B, C, D); g = i; }
      else if (i < 32) { f = G(B, C, D); g = (5 * i + 1) % 16; }
      else if (i < 48) { f = H(B, C, D); g = (3 * i + 5) % 16; }
      else { f = I(B, C, D); g = (7 * i) % 16; }
      const tmp = D;
      D = C; C = B;
      B = (B + rot((A + f + K[i] + M[g]) >>> 0, S[i])) >>> 0;
      A = tmp;
    }
    a0 = (a0 + A) >>> 0; b0 = (b0 + B) >>> 0; c0 = (c0 + C) >>> 0; d0 = (d0 + D) >>> 0;
  }
  const out = new Uint8Array(16);
  const odv = new DataView(out.buffer);
  odv.setUint32(0, a0, true); odv.setUint32(4, b0, true);
  odv.setUint32(8, c0, true); odv.setUint32(12, d0, true);
  return out;
}

/* ---------------- RC4 ---------------- */
function rc4(key: Uint8Array, data: Uint8Array): Uint8Array {
  const S = new Uint8Array(256);
  for (let i = 0; i < 256; i++) S[i] = i;
  let j = 0;
  for (let i = 0; i < 256; i++) { j = (j + S[i] + key[i % key.length]) & 0xff; const t = S[i]; S[i] = S[j]; S[j] = t; }
  const out = new Uint8Array(data.length);
  let a = 0, b = 0;
  for (let i = 0; i < data.length; i++) {
    a = (a + 1) & 0xff; b = (b + S[a]) & 0xff;
    const t = S[a]; S[a] = S[b]; S[b] = t;
    out[i] = data[i] ^ S[(S[a] + S[b]) & 0xff];
  }
  return out;
}

/* ---------------- password/key algorithms (R ≤ 4) ---------------- */
const PASSWORD_PADDING = new Uint8Array([
  0x28, 0xbf, 0x4e, 0x5e, 0x4e, 0x75, 0x8a, 0x41, 0x64, 0x00, 0x4e, 0x56, 0xff, 0xfa,
  0x01, 0x08, 0x2e, 0x2e, 0x00, 0xb6, 0xd0, 0x68, 0x3e, 0x80, 0x2f, 0x0c, 0xa9, 0xfe,
  0x64, 0x53, 0x69, 0x7a,
]);

function padPassword(pw: string): Uint8Array {
  const b = te.encode(pw).slice(0, 32);
  const out = new Uint8Array(32);
  out.set(b);
  out.set(PASSWORD_PADDING.subarray(0, 32 - b.length), b.length);
  return out;
}
const xorKey = (key: Uint8Array, i: number) => key.map((b) => b ^ i);

function computeO(userPad: Uint8Array, ownerPad: Uint8Array, keyLen: number, r: number): Uint8Array {
  let digest = md5(ownerPad);
  if (r >= 3) for (let i = 0; i < 50; i++) digest = md5(digest);
  const key = digest.subarray(0, keyLen);
  let data = userPad;
  if (r === 2) return rc4(key, data);
  for (let i = 0; i <= 19; i++) data = rc4(xorKey(key, i), data);
  return data; // exactly 32 bytes
}

/** Recover the padded user password from /O using the owner password (Alg 7). */
function recoverUserPad(O: Uint8Array, ownerPad: Uint8Array, keyLen: number, r: number): Uint8Array | null {
  let digest = md5(ownerPad);
  if (r >= 3) for (let i = 0; i < 50; i++) digest = md5(digest);
  const key = digest.subarray(0, keyLen);
  let data = O.subarray(0, 32);
  if (r === 2) return rc4(key, data);
  for (let i = 19; i >= 0; i--) data = rc4(xorKey(key, i), data);
  return data;
}

function computeFileKey(userPad: Uint8Array, O: Uint8Array, P: number, id0: Uint8Array, lengthBits: number, r: number, encryptMetadata: boolean): Uint8Array {
  const extra = r >= 4 && !encryptMetadata ? 4 : 0;
  const m = new Uint8Array(32 + O.length + 4 + id0.length + extra);
  let p = 0;
  m.set(userPad, p); p += 32;
  m.set(O, p); p += O.length;
  new DataView(m.buffer).setInt32(p, P, true); p += 4;
  m.set(id0, p); p += id0.length;
  if (extra) new DataView(m.buffer).setUint32(p, 0xffffffff, true);
  let digest = md5(m.subarray(0, p));
  if (r >= 3) for (let i = 0; i < 50; i++) digest = md5(digest);
  const keyLen = r === 2 ? 5 : Math.min(16, Math.floor(lengthBits / 8));
  return digest.subarray(0, keyLen);
}

function computeU(fkey: Uint8Array, id0: Uint8Array, r: number): Uint8Array {
  if (r === 2) return rc4(fkey, PASSWORD_PADDING);
  const digest = md5(new Uint8Array([...PASSWORD_PADDING, ...id0]));
  let val = digest;
  for (let i = 0; i <= 19; i++) val = rc4(xorKey(fkey, i), val);
  const out = new Uint8Array(32);
  out.set(val);
  out.set(PASSWORD_PADDING.subarray(0, 16), 16);
  return out;
}

function uMatches(storedU: Uint8Array, fkey: Uint8Array, id0: Uint8Array, r: number): boolean {
  const u = computeU(fkey, id0, r);
  const n = r === 2 ? 32 : 16;
  for (let i = 0; i < n; i++) if (u[i] !== storedU[i]) return false;
  return true;
}

/* ---------------- AES-128-CBC (AESV2) via WebCrypto ---------------- */
async function aesCbc(data: Uint8Array, key: Uint8Array, iv: Uint8Array, enc: boolean): Promise<Uint8Array> {
  const ck = await crypto.subtle.importKey("raw", key as BufferSource, "AES-CBC", false, [enc ? "encrypt" : "decrypt"]);
  const res = enc
    ? await crypto.subtle.encrypt({ name: "AES-CBC", iv: iv as BufferSource }, ck, data as BufferSource)
    : await crypto.subtle.decrypt({ name: "AES-CBC", iv: iv as BufferSource }, ck, data as BufferSource);
  return new Uint8Array(res);
}
function pkcs7Unpad(d: Uint8Array): Uint8Array {
  const n = d[d.length - 1];
  if (n < 1 || n > 16 || n > d.length) throw new Error("Invalid padding");
  for (let i = d.length - n; i < d.length; i++) if (d[i] !== n) throw new Error("Invalid padding");
  return d.subarray(0, d.length - n);
}
function pkcs7Pad(d: Uint8Array): Uint8Array {
  const n = 16 - (d.length % 16);
  const out = new Uint8Array(d.length + n);
  out.set(d); out.fill(n, d.length);
  return out;
}

/* ---------------- latin1 helpers ---------------- */
function latin1Str(u8: Uint8Array): string {
  let s = "";
  const CH = 0x8000;
  for (let i = 0; i < u8.length; i += CH) s += String.fromCharCode(...u8.subarray(i, i + CH));
  return s;
}
function latin1Bytes(s: string): Uint8Array {
  const u = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i) & 0xff;
  return u;
}
function toHex(b: Uint8Array): string { let h = ""; for (const x of b) h += x.toString(16).padStart(2, "0"); return h; }
function hexToBytes(h: string): Uint8Array {
  const out = new Uint8Array(Math.floor(h.length / 2));
  for (let i = 0; i < out.length; i++) out[i] = parseInt(h.slice(i * 2, i * 2 + 2), 16);
  return out;
}

/* ---------------- object scanner ---------------- */
interface PdfObj {
  num: number; gen: number;
  bodyStart: number; bodyEnd: number;   // absolute offsets of content between "obj" and "endobj"
  dictEnd: number;                     // absolute offset where stream data region begins info ends (kw pos or bodyEnd)
  streamStart: number; streamLen: number; // -1/-1 when no stream
  lengthRef?: { num: number; gen: number; direct: boolean };
}
interface TrailerInfo { root?: string; info?: string; id0?: Uint8Array; encrypt?: string; size: number; }

const OBJ_RE = /(\d+)\s+(\d+)\s+obj\b/g;

function dictEndPos(s: string, from: number, limit: number): number {
  let depth = 0;
  for (let i = from; i < limit; i++) {
    if (s[i] === "<" && s[i + 1] === "<") { depth++; i++; }
    else if (s[i] === ">" && s[i + 1] === ">") { depth--; i++; if (depth === 0) return i + 1; }
  }
  return limit;
}

function scanPdf(u8: Uint8Array): { objects: PdfObj[]; trailer: TrailerInfo; str: string } | { error: string } {
  const s = latin1Str(u8);
  if (!s.startsWith("%PDF-")) return { error: "Not a PDF file." };
  const objects: PdfObj[] = [];
  const matches: { num: number; gen: number; objPos: number; bodyStart: number }[] = [];
  OBJ_RE.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = OBJ_RE.exec(s))) matches.push({ num: +m[1], gen: +m[2], objPos: m.index, bodyStart: m.index + m[0].length });
  if (!matches.length) return { error: "No indirect objects found." };

  // trailer dict (classic) — xref-stream-only PDFs unsupported
  let trailerRaw = "";
  const tIdx = s.lastIndexOf("trailer");
  if (tIdx >= 0) {
    const dStart = s.indexOf("<<", tIdx);
    if (dStart >= 0) trailerRaw = s.slice(dStart, dictEndPos(s, dStart, s.length));
  }
  if (!trailerRaw) return { error: "This PDF uses cross-reference streams, which aren't supported for security editing." };
  const getRef = (name: string) => {
    const r = new RegExp(`/${name}\\s+(\\d+)\\s+(\\d+)\\s+R`).exec(trailerRaw);
    return r ? `${+r[1]} ${+r[2]} R` : undefined;
  };
  const trailer: TrailerInfo = { size: 0 };
  trailer.root = getRef("Root");
  trailer.info = getRef("Info");
  trailer.encrypt = getRef("Encrypt");
  const idm = /\/ID\s*\[\s*<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>\s*\]/.exec(trailerRaw);
  if (idm) trailer.id0 = hexToBytes(idm[1]).subarray(0, 16);
  const sm = /\/Size\s+(\d+)/.exec(trailerRaw);
  if (sm) trailer.size = +sm[1];
  if (!trailer.root) return { error: "Could not locate the document catalog." };

  for (let i = 0; i < matches.length; i++) {
    const { num, gen, bodyStart } = matches[i];
    const endIdx = s.indexOf("endobj", bodyStart);
    if (endIdx < 0) return { error: "Could not parse object boundaries." };
    let bodyEnd = endIdx;
    while (bodyEnd > bodyStart && /\s/.test(s[bodyEnd - 1])) bodyEnd--;
    const region = s.slice(bodyStart, bodyEnd);
    const stMatch = /\bstream(\r\n|\n|\r)/.exec(region);
    const o: PdfObj = { num, gen, bodyStart, bodyEnd, dictEnd: bodyEnd, streamStart: -1, streamLen: -1 };
    if (stMatch) {
      const absStreamKw = bodyStart + stMatch.index;
      const kwLen = stMatch[0].length;
      o.dictEnd = absStreamKw;
      o.streamStart = absStreamKw + kwLen;
      const dictRegion = s.slice(bodyStart, absStreamKw);
      const lm = /\/Length\s+(\d+)\s+(\d+)\s+R/.exec(dictRegion);
      const ld = /\/Length\s+(\d+)/.exec(dictRegion);
      if (lm) o.lengthRef = { num: +lm[1], gen: +lm[2], direct: false };
      else if (ld) o.lengthRef = { num: 0, gen: 0, direct: true };
      // resolve length
      if (lm) {
        const lenObj = matches.find((x) => x.num === +lm[1] && x.gen === +lm[2]);
        if (lenObj) {
          const le = s.indexOf("endobj", lenObj.bodyStart);
          const v = parseInt(s.slice(lenObj.bodyStart, le).trim(), 10);
          o.streamLen = Number.isFinite(v) ? v : -1;
        }
      } else if (ld) {
        o.streamLen = +ld[1];
      }
      if (o.streamLen < 0 || o.streamStart + o.streamLen > u8.length) {
        const es = s.indexOf("endstream", o.streamStart);
        if (es < 0) return { error: "Could not determine stream length." };
        o.streamLen = es - o.streamStart;
        while (o.streamLen > 0 && /\s/.test(s[o.streamStart + o.streamLen - 1])) o.streamLen--;
      }
    }
    objects.push(o);
  }
  return { objects, trailer, str: s };
}

/* ---------------- string rewriter (async) ---------------- */
type ByteFn = (b: Uint8Array) => Promise<Uint8Array> | Uint8Array;

async function transformStrings(dictLatin1: string, fn: ByteFn): Promise<string> {
  const parts: string[] = [];
  let i = 0;
  const n = dictLatin1.length;
  while (i < n) {
    const c = dictLatin1[i];
    if (c === "<" && dictLatin1[i + 1] === "<") { parts.push("<<"); i += 2; continue; }
    if (c === "<") {
      const end = dictLatin1.indexOf(">", i + 1);
      if (end < 0) { parts.push(dictLatin1.slice(i)); break; }
      const hex = dictLatin1.slice(i + 1, end).replace(/\s+/g, "");
      const bytes = new Uint8Array(Math.floor(hex.length / 2));
      for (let j = 0; j < bytes.length; j++) bytes[j] = parseInt(hex.slice(j * 2, j * 2 + 2), 16);
      parts.push(`<${toHex(await fn(bytes))}>`);
      i = end + 1;
      continue;
    }
    if (c === "(") {
      let depth = 1, j = i + 1;
      const raw: number[] = [];
      while (j < n && depth > 0) {
        const ch = dictLatin1[j];
        if (ch === "\\") {
          const nx = dictLatin1[j + 1];
          if (nx === undefined) break;
          if (nx >= "0" && nx <= "7") {
            let oct = nx, k = j + 2, cnt = 1;
            while (cnt < 3 && dictLatin1[k] >= "0" && dictLatin1[k] <= "7") { oct += dictLatin1[k]; k++; cnt++; }
            raw.push(parseInt(oct, 8) & 0xff); j = k; continue;
          }
          const escMap: Record<string, number> = { n: 10, r: 13, t: 9, b: 8, f: 12, "(": 40, ")": 41, "\\": 92 };
          raw.push((escMap[nx] ?? nx.charCodeAt(0)) & 0xff);
          j += 2; continue;
        }
        if (ch === "(") depth++;
        else if (ch === ")") { depth--; if (depth === 0) { j++; break; } }
        raw.push(ch.charCodeAt(0) & 0xff);
        j++;
      }
      parts.push(`<${toHex(await fn(new Uint8Array(raw)))}>`);
      i = j;
      continue;
    }
    parts.push(c);
    i++;
  }
  return parts.join("");
}

/* ---------------- crypt filters ---------------- */
type Filter = "Identity" | "V2" | "AESV2";

function objRc4Key(fkey: Uint8Array, num: number, gen: number): Uint8Array {
  const tail = new Uint8Array(5);
  tail[0] = num & 0xff; tail[1] = (num >> 8) & 0xff; tail[2] = (num >> 16) & 0xff;
  tail[3] = gen & 0xff; tail[4] = (gen >> 8) & 0xff;
  const m = new Uint8Array(fkey.length + 5);
  m.set(fkey); m.set(tail, fkey.length);
  return md5(m).subarray(0, Math.min(fkey.length + 5, 16));
}

function makeCrypt(fkey: Uint8Array, num: number, gen: number, filter: Filter, decrypt: boolean): ByteFn {
  return async (bytes) => {
    if (filter === "Identity") return bytes;
    const key = objRc4Key(fkey, num, gen);
    if (filter === "V2") return rc4(key, bytes);
    // AESV2: 16-byte IV prefix + AES-128-CBC + PKCS7
    if (decrypt) {
      if (bytes.length < 32) throw new Error("Truncated encrypted stream");
      const plain = await aesCbc(bytes.subarray(16), key, bytes.subarray(0, 16), false);
      return pkcs7Unpad(plain);
    }
    const iv = crypto.getRandomValues(new Uint8Array(16));
    const enc = await aesCbc(pkcs7Pad(bytes), key, iv, true);
    const out = new Uint8Array(16 + enc.length);
    out.set(iv); out.set(enc, 16);
    return out;
  };
}

/* ---------------- reassembly ---------------- */
function assemblePdf(
  objects: { num: number; gen: number; data: Uint8Array }[],
  trailer: TrailerInfo,
  id0: Uint8Array,
  extraEncryptObj?: { num: number; dict: string }
): Uint8Array {
  const all = [...objects];
  if (extraEncryptObj) all.push({ num: extraEncryptObj.num, gen: 0, data: latin1Bytes(extraEncryptObj.dict) });
  const sorted = all.sort((a, b) => a.num - b.num || a.gen - b.gen);
  const size = Math.max(...sorted.map((o) => o.num)) + 1;
  const chunks: Uint8Array[] = [];
  const offsets = new Map<number, number>();
  let pos = 0;
  const push = (b: Uint8Array | string) => {
    const u = typeof b === "string" ? latin1Bytes(b) : b;
    chunks.push(u); pos += u.length;
  };
  push("%PDF-1.7\n%\xE2\xE3\xCF\xD3\n");
  for (const o of sorted) {
    offsets.set(o.num, pos);
    push(`${o.num} ${o.gen} obj\n`);
    push(o.data);
    push("\nendobj\n");
  }
  const xrefPos = pos;
  push(`xref\n0 ${size}\n0000000000 65535 f \n`);
  for (let n = 1; n < size; n++) {
    const off = offsets.get(n);
    if (off !== undefined) {
      const o = sorted.find((x) => x.num === n)!;
      push(`${String(off).padStart(10, "0")} ${String(o.gen).padStart(5, "0")} n \n`);
    } else push("0000000000 00000 f \n");
  }
  const id1 = crypto.getRandomValues(new Uint8Array(16));
  push(`trailer\n<< /Size ${size} /Root ${trailer.root}` +
    (trailer.info ? ` /Info ${trailer.info}` : "") +
    ` /ID [<${toHex(id0)}><${toHex(id1)}>]` +
    (extraEncryptObj ? ` /Encrypt ${extraEncryptObj.num} 0 R` : "") +
    ` >>\nstartxref\n${xrefPos}\n%%EOF`);
  const total = chunks.reduce((a, c) => a + c.length, 0);
  const out = new Uint8Array(total);
  let p = 0;
  for (const c of chunks) { out.set(c, p); p += c.length; }
  return out;
}

/* ---------------- ENCRYPT ---------------- */
export async function encryptPdf(u8: Uint8Array, userPassword: string, ownerPassword?: string): Promise<Uint8Array> {
  if (!userPassword) throw new Error("Enter a user password.");
  const scan = scanPdf(u8);
  if ("error" in scan) throw new Error(scan.error);
  const { objects, trailer, str } = scan;
  if (trailer.encrypt) throw new Error("This PDF is already encrypted — decrypt it first.");
  if (objects.some((o) => /\/ObjStm|\/Type\s*\/XRef/.test(str.slice(o.bodyStart, Math.min(o.bodyEnd, o.bodyStart + 600))))) {
    throw new Error("This PDF uses compressed object streams, which can't be encrypted in-browser.");
  }
  const id0 = trailer.id0 ?? crypto.getRandomValues(new Uint8Array(16));
  const userPad = padPassword(userPassword);
  const ownerPad = padPassword(ownerPassword || userPassword);
  const O = computeO(userPad, ownerPad, 16, 3);
  const P = -4;
  const fkey = computeFileKey(userPad, O, P, id0, 128, 3, true);
  const U = computeU(fkey, id0, 3);

  const out: { num: number; gen: number; data: Uint8Array }[] = [];
  for (const o of objects) {
    const cryptStr = makeCrypt(fkey, o.num, o.gen, "V2", true);
    const cryptStm = makeCrypt(fkey, o.num, o.gen, "V2", true);
    const dictStr = str.slice(o.bodyStart, o.dictEnd);
    let body = await transformStrings(dictStr, cryptStr);
    if (o.streamStart >= 0) {
      body += str.slice(o.dictEnd, o.streamStart); // "stream\r\n"
      const enc = await cryptStm(u8.slice(o.streamStart, o.streamStart + o.streamLen));
      body += latin1Str(enc);
      body += str.slice(o.streamStart + o.streamLen, o.bodyEnd); // "\nendstream"
    } else {
      body += str.slice(o.dictEnd, o.bodyEnd);
    }
    out.push({ num: o.num, gen: o.gen, data: latin1Bytes(body) });
  }
  const encNum = Math.max(...objects.map((o) => o.num)) + 1;
  const encDict = `<< /Filter /Standard /V 2 /R 3 /Length 128 /P ${P} /O <${toHex(O)}> /U <${toHex(U)}> /EncryptMetadata true >>`;
  return assemblePdf(out, trailer, id0, { num: encNum, dict: encDict });
}

/* ---------------- DECRYPT ---------------- */
interface EncryptDict {
  v: number; r: number; length: number; p: number;
  o: Uint8Array; u: Uint8Array;
  stmF: Filter; strF: Filter; encryptMetadata: boolean;
}

function parseEncryptDict(dictStr: string): EncryptDict | { error: string } {
  const get = (name: string) => {
    const r = new RegExp(`/${name}\\s*(-?\\d+|\\([^)]*\\)|<[^>]*>|\\[.*?\\]|/[A-Za-z0-9]+|true|false)`).exec(dictStr);
    return r ? r[1] : undefined;
  };
  const hexVal = (name: string) => {
    const h = new RegExp(`/${name}\\s*<([0-9A-Fa-f\\s]+)>`).exec(dictStr);
    return h ? hexToBytes(h[1].replace(/\s+/g, "")) : undefined;
  };
  const numVal = (name: string, dflt: number) => {
    const v = get(name);
    return v !== undefined && /^-?\d+$/.test(v) ? parseInt(v, 10) : dflt;
  };
  const nameVal = (name: string) => {
    const v = get(name);
    return v?.startsWith("/") ? v.slice(1) : undefined;
  };
  const v = numVal("V", 0), r = numVal("R", 0);
  if (r >= 5) return { error: "This PDF uses AES-256 encryption (PDF 2.0 / R=5-6), which isn't supported in-browser." };
  if (r < 2 || r > 4) return { error: `Unsupported encryption revision R=${r}.` };
  const O = hexVal("O"), U = hexVal("U");
  if (!O || !U) return { error: "Could not read the encryption dictionary." };
  // crypt filters (V=4): /CFM names the method inside /StdCF
  let stmF: Filter = "V2", strF: Filter = "V2";
  if (v >= 4) {
    const cfm = /\/CFM\s*\/([A-Za-z0-9]+)/.exec(dictStr)?.[1];
    const f: Filter = cfm === "AESV2" ? "AESV2" : cfm === "V2" ? "V2" : "Identity";
    stmF = nameVal("StmF") === "Identity" ? "Identity" : f;
    strF = nameVal("StrF") === "Identity" ? "Identity" : f;
  }
  const encryptMetadata = !/\/EncryptMetadata\s+false/.test(dictStr);
  return {
    v, r, length: numVal("Length", 40), p: numVal("P", 0),
    o: O, u: U, stmF, strF, encryptMetadata,
  };
}

export async function decryptPdf(u8: Uint8Array, password: string): Promise<Uint8Array> {
  const scan = scanPdf(u8);
  if ("error" in scan) throw new Error(scan.error);
  const { objects, trailer, str } = scan;
  if (!trailer.encrypt) throw new Error("This PDF is not encrypted.");
  const encRef = trailer.encrypt.split(" ").map(Number);
  const encObj = objects.find((o) => o.num === encRef[0]);
  if (!encObj) throw new Error("Encryption dictionary not found.");
  const encDictStr = str.slice(encObj.bodyStart, encObj.bodyEnd);
  const parsed = parseEncryptDict(encDictStr);
  if ("error" in parsed) throw new Error(parsed.error);
  const ed = parsed;
  if (!trailer.id0) throw new Error("Missing document ID required for decryption.");
  const id0 = trailer.id0;
  const keyLen = ed.r === 2 ? 5 : Math.min(16, ed.length / 8);

  // try user password, then owner password
  let fkey: Uint8Array | null = null;
  const userPad = padPassword(password);
  const fkUser = computeFileKey(userPad, ed.o, ed.p, id0, ed.length, ed.r, ed.encryptMetadata);
  if (uMatches(ed.u, fkUser, id0, ed.r)) fkey = fkUser;
  if (!fkey) {
    const ownerPad = padPassword(password);
    const rec = recoverUserPad(ed.o, ownerPad, keyLen, ed.r);
    if (rec) {
      const fkOwner = computeFileKey(rec, ed.o, ed.p, id0, ed.length, ed.r, ed.encryptMetadata);
      if (uMatches(ed.u, fkOwner, id0, ed.r)) fkey = fkOwner;
    }
  }
  if (!fkey) throw new Error("Incorrect password.");

  const out: { num: number; gen: number; data: Uint8Array }[] = [];
  const lengthUpdates = new Map<string, number>();
  for (const o of objects) {
    if (o.num === encObj.num) { out.push({ num: o.num, gen: o.gen, data: latin1Bytes(str.slice(o.bodyStart, o.bodyEnd)) }); continue; }
    const cryptStr = makeCrypt(fkey, o.num, o.gen, ed.strF, true);
    const cryptStm = makeCrypt(fkey, o.num, o.gen, ed.stmF, true);
    const dictStr = str.slice(o.bodyStart, o.dictEnd);
    let body = await transformStrings(dictStr, cryptStr);
    if (o.streamStart >= 0) {
      body += str.slice(o.dictEnd, o.streamStart);
      const plain = await cryptStm(u8.slice(o.streamStart, o.streamStart + o.streamLen));
      // AESV2 changes length → patch /Length
      if (plain.length !== o.streamLen) {
        const newLen = plain.length;
        if (o.lengthRef?.direct) {
          body = body.replace(/\/Length\s+\d+/, `/Length ${newLen}`);
        } else if (o.lengthRef && !o.lengthRef.direct) {
          lengthUpdates.set(`${o.lengthRef.num} ${o.lengthRef.gen}`, newLen);
        }
      }
      body += latin1Str(plain);
      body += str.slice(o.streamStart + o.streamLen, o.bodyEnd);
    } else {
      body += str.slice(o.dictEnd, o.bodyEnd);
    }
    out.push({ num: o.num, gen: o.gen, data: latin1Bytes(body) });
  }
  // apply indirect /Length updates
  for (const o of out) {
    const key = `${o.num} ${o.gen}`;
    if (lengthUpdates.has(key)) {
      const txt = latin1Str(o.data);
      const m = txt.match(/^(\s*)(\d+)(\s*)$/);
      if (m) o.data = latin1Bytes(`${m[1]}${lengthUpdates.get(key)}${m[3]}`);
    }
  }
  // drop the Encrypt object and the /Encrypt trailer entry
  const kept = out.filter((o) => o.num !== encObj.num);
  const trailerClean: TrailerInfo = { ...trailer, encrypt: undefined };
  return assemblePdf(kept, trailerClean, id0);
}
