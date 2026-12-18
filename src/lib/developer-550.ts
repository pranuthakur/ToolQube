import { inputText, jsonObject, numberIn } from "./mission-550-input";

export function mockRecords(schema: string, count: number, seed: string) {
  const shape = jsonObject(schema);
  numberIn(count, 1, 1000, "Records", true);
  if (!Object.keys(shape).length || seed.length > 128) throw new Error("Provide at least one field and a seed of at most 128 characters.");
  let state = 2166136261;
  for (let i = 0; i < seed.length; i++) state = Math.imul(state ^ seed.charCodeAt(i), 16777619);
  const sample = seed ? () => {
    state = (state + 0x6d2b79f5) | 0;
    let value = Math.imul(state ^ (state >>> 15), state | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  } : Math.random;
  let fields = 0;
  function plan(node: unknown, depth: number): () => unknown {
    if (++fields > 200 || depth > 10) throw new Error("Schema exceeds 200 fields or 10 levels.");
    if (node === "string") return () => "sample-" + Math.floor(sample() * 1_000_000).toString().padStart(6, "0");
    if (node === "number") return () => Math.floor(sample() * 10000) / 100;
    if (node === "boolean") return () => sample() < 0.5;
    if (node === "date") return () => new Date(Date.UTC(2000, 0, 1) + Math.floor(sample() * 20000) * 86400000).toISOString().slice(0, 10);
    if (Array.isArray(node) && node.length === 1) {
      const item = plan(node[0], depth + 1);
      return () => [item(), item(), item()];
    }
    if (node && typeof node === "object" && !Array.isArray(node)) {
      const entries = Object.entries(node).map(([key, value]) => [inputText(key, 80), plan(value, depth + 1)] as const);
      return () => Object.fromEntries(entries.map(([key, generate]) => [key, generate()]));
    }
    throw new Error("Use string, number, boolean, date, an object, or a single-item array template.");
  }
  // Account for expansion before generating, including nested arrays.
  function weight(node: unknown): number {
    if (Array.isArray(node)) return 2 + 3 * weight(node[0]);
    if (node && typeof node === "object") return 2 + Object.entries(node).reduce((sum, [key, value]) => sum + 6 * key.length + 6 + weight(value), 0);
    return 20;
  }
  const generate = plan(shape, 0);
  if (weight(shape) * count > 1_000_000) throw new Error("Reduce the record count or schema size.");
  return "[\n" + Array.from({ length: count }, () => "  " + JSON.stringify(generate())).join(",\n") + "\n]";
}

export const JWT_ALGORITHMS = ["HS256", "HS384", "HS512"] as const;
type HmacAlgorithm = typeof JWT_ALGORITHMS[number];
const encoder = new TextEncoder();

function base64url(bytes: Uint8Array) {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
}
function decodePart(part: string) {
  if (!/^[A-Za-z0-9_-]+$/.test(part)) throw new Error("Use compact unpadded base64url JWT segments.");
  let bytes: Uint8Array<ArrayBuffer>;
  try { bytes = Uint8Array.from(atob(part.replaceAll("-", "+").replaceAll("_", "/")), (char) => char.charCodeAt(0)); }
  catch { throw new Error("Invalid base64url segment."); }
  if (base64url(bytes) !== part) throw new Error("Invalid base64url encoding.");
  return bytes;
}

async function hmacKey(algorithm: string, secret: string, operation: "sign" | "verify") {
  if (!JWT_ALGORITHMS.includes(algorithm as HmacAlgorithm)) throw new Error("Select a supported HMAC algorithm.");
  const bits = Number(algorithm.slice(2));
  const bytes = encoder.encode(secret);
  if (bytes.length < bits / 8 || bytes.length > 1024) throw new Error("Use a key from " + bits / 8 + " to 1024 UTF-8 bytes.");
  try { return await crypto.subtle.importKey("raw", bytes, { name: "HMAC", hash: "SHA-" + bits }, false, [operation]); }
  finally { bytes.fill(0); }
}

const alternateHeaders = ["crit", "b64", "jwk", "jku", "x5u", "x5c"];
function checkHeader(header: Record<string, unknown>, algorithm: string) {
  if (header.alg !== algorithm) throw new Error("The selected algorithm does not match the token header.");
  if (alternateHeaders.some((key) => Object.hasOwn(header, key))) throw new Error("Key-source and critical-extension headers are unsupported.");
}

export async function signJwt(algorithm: string, secret: string, headerText: string, payloadText: string, issuedAt: boolean, ttl: string, now = Math.floor(Date.now() / 1000)) {
  const customHeader = jsonObject(headerText);
  const header = { typ: "JWT", alg: algorithm, ...customHeader };
  checkHeader(header, algorithm);
  const payload = jsonObject(payloadText);
  if (issuedAt) payload.iat = now;
  if (ttl.trim()) payload.exp = now + numberIn(ttl, 1, 31_536_000, "Lifetime", true);
  for (const claim of ["iat", "exp", "nbf"]) if (Object.hasOwn(payload, claim) && typeof payload[claim] !== "number") throw new Error(claim + " must be a numeric date.");
  const message = [header, payload].map((item) => base64url(encoder.encode(JSON.stringify(item)))).join(".");
  const key = await hmacKey(algorithm, secret, "sign");
  return message + "." + base64url(new Uint8Array(await crypto.subtle.sign("HMAC", key, encoder.encode(message))));
}

export async function verifyJwt(token: string, algorithm: string, secret: string, now = Date.now() / 1000) {
  const parts = inputText(token.trim(), 100_000).split(".");
  if (parts.length !== 3) throw new Error("Use a signed compact JWT with three segments.");
  const decoder = new TextDecoder("utf-8", { fatal: true });
  const header = jsonObject(decoder.decode(decodePart(parts[0])));
  const payload = jsonObject(decoder.decode(decodePart(parts[1])));
  checkHeader(header, algorithm);
  const signature = decodePart(parts[2]);
  const key = await hmacKey(algorithm, secret, "verify");
  const validSignature = await crypto.subtle.verify("HMAC", key, signature, encoder.encode(parts.slice(0, 2).join(".")));
  const { exp, nbf } = payload;
  const expiration = exp === undefined ? "absent" : typeof exp !== "number" ? "invalid" : now >= exp ? "expired" : "current";
  const notBefore = nbf === undefined ? "absent" : typeof nbf !== "number" ? "invalid" : now < nbf ? "too early" : "current";
  return { validSignature, claimChecks: { expiration, notBefore, evaluatedAt: now }, header, payload };
}

export function parseUserAgent(source: string) {
  const agent = inputText(source.trim(), 2048);
  const version = (pattern: RegExp) => pattern.exec(agent)?.[1]?.replaceAll("_", ".") ?? null;
  const browsers = [
    ["Edge", /\b(?:EdgA|EdgiOS|Edg|Edge)\/([\d.]+)/],
    ["Opera", /\b(?:OPR|Opera)\/([\d.]+)/],
    ["Samsung Internet", /\bSamsungBrowser\/([\d.]+)/],
    ["Firefox", /\b(?:FxiOS|Firefox)\/([\d.]+)/],
    ["Chrome", /\b(?:CriOS|Chrome|Chromium)\/([\d.]+)/],
    ["Safari", /\bVersion\/([\d.]+).*Safari\//],
  ] as const;
  const systems = [
    ["Android", /\bAndroid\s*([\d.]*)/],
    ["iOS", /\b(?:iPhone OS |CPU OS )([\d_]+)/],
    ["Windows NT", /\bWindows NT\s*([\d.]*)/],
    ["ChromeOS", /\bCrOS\s+\S+\s+([\d.]+)/],
    ["macOS", /\bMac OS X\s*([\d_.]*)/],
    ["Linux", /\bLinux\b/],
  ] as const;
  const identify = (candidates: typeof browsers | typeof systems) => {
    const match = candidates.find(([, pattern]) => pattern.test(agent));
    return match ? { family: match[0], version: version(match[1]) || null } : null;
  };
  return {
    browser: identify(browsers), system: identify(systems),
    probableDevice: /bot\b|crawler|spider/i.test(agent) ? "automated client" : /iPad|Tablet|Android(?![^)]*Mobile)/i.test(agent) ? "tablet" : /Mobi|iPhone|Android/i.test(agent) ? "mobile" : /Windows|Macintosh|X11|CrOS/i.test(agent) ? "desktop" : "unknown",
    method: "Heuristic token matching",
  };
}
