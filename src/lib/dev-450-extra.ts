/** Reference/analysis utilities for Mission 450 developer tools: Content
 *  Security Policy building, CSS selector specificity, Unix permission
 *  notation and IPv4 subnet calculation. Pure functions, fully local. */

export const CSP_DIRECTIVES = [
  "default-src", "script-src", "style-src", "img-src", "font-src",
  "connect-src", "media-src", "object-src", "frame-src", "worker-src",
  "manifest-src", "prefetch-src", "base-uri", "form-action",
  "frame-ancestors", "upgrade-insecure-requests", "block-all-mixed-content",
] as const;

const CSP_SOURCES = ["'self'", "'none'", "'unsafe-inline'", "'unsafe-eval'", "'strict-dynamic'", "data:", "blob:", "https:", "http:"];

export function buildCspPolicy(directives: Record<string, string[]>, reportOnly: boolean): { policy: string; warnings: string[] } {
  const warnings: string[] = [];
  const parts: string[] = [];
  for (const name of CSP_DIRECTIVES) {
    const sources = directives[name];
    if (!sources?.length) continue;
    for (const source of sources) {
      if (!CSP_SOURCES.includes(source) && !/^[a-z][a-z0-9+.-]*:|^\*\.?[a-z0-9.-]+|^'nonce-[A-Za-z0-9+/=]+'|^'sha(256|384|512)-[A-Za-z0-9+/=]+'|^'report-sample'$/.test(source)) {
        warnings.push("Unusual source \"" + source + "\" in " + name + "; verify it is intentional.");
      }
    }
    if (sources.includes("'unsafe-inline'") && (name === "script-src" || name === "style-src")) {
      warnings.push(name + " allows 'unsafe-inline', which weakens XSS protection.");
    }
    if (sources.includes("'unsafe-eval'")) warnings.push(name + " allows 'unsafe-eval', which weakens XSS protection.");
    if (sources.includes("http:")) warnings.push(name + " allows insecure http: sources.");
    if (name === "object-src" && sources.length === 1 && sources[0] === "'none'") { /* good */ }
    if (!sources.includes("'none'") && sources.some((s) => s === "*" || s === "https:" || s === "http:" || s === "data:" || s === "blob:")) {
      if (name === "script-src" || name === "object-src" || name === "base-uri" || name === "form-action") {
        warnings.push(name + " is broad; prefer specific hosts or 'self'.");
      }
    }
    parts.push(name + " " + sources.join(" "));
  }
  const special = ["upgrade-insecure-requests", "block-all-mixed-content"].filter((d) => directives[d as keyof typeof directives]?.length);
  for (const flag of special) {
    parts.push(flag);
    delete directives[flag as keyof typeof directives];
  }
  if (!parts.length) warnings.push("The policy is empty; browsers will not restrict anything.");
  if (!reportOnly) {
    const hasDefault = parts.some((p) => p.startsWith("default-src"));
    if (!hasDefault) warnings.push("No default-src directive; directives you did not list fall back to allowing everything.");
    if (!parts.some((p) => p.startsWith("object-src"))) warnings.push("No object-src directive; plugins/embeds are unrestricted.");
    if (!parts.some((p) => p.startsWith("base-uri"))) warnings.push("No base-uri directive; <base> hijacking is unrestricted.");
  }
  return { policy: parts.join("; "), warnings };
}

export interface Specificity {
  selector: string;
  a: number; // IDs
  b: number; // classes, attributes, pseudo-classes
  c: number; // types, pseudo-elements
  total: string;
}

function stripStrings(selector: string) {
  return selector.replace(/"[^"]*"|'[^']*'/g, "");
}

export function selectorSpecificity(selector: string): Specificity {
  const clean = stripStrings(selector.trim());
  if (!clean || clean.length > 1024) throw new Error("Enter a CSS selector of 1–1,024 characters.");
  let a = 0, b = 0, c = 0;
  let i = 0;
  const s = clean;
  while (i < s.length) {
    const ch = s[i];
    if (ch === "#") { a++; i++; while (i < s.length && /[\w-]/.test(s[i])) i++; continue; }
    if (ch === ".") { b++; i++; while (i < s.length && /[\w-]/.test(s[i])) i++; continue; }
    if (ch === "[") {
      b++;
      const close = s.indexOf("]", i);
      i = close === -1 ? s.length : close + 1;
      continue;
    }
    if (ch === ":") {
      if (s.startsWith("::", i)) {
        c++;
        i += 2;
        const name = /^[\w-]+/.exec(s.slice(i))?.[0] ?? "";
        if (name === "before" || name === "after" || name === "first-line" || name === "first-letter") { /* pseudo-element */ }
        i += name.length;
        continue;
      }
      const nameMatch = /^:([\w-]+)\s*(\()?/i.exec(s.slice(i));
      const name = (nameMatch?.[1] ?? "").toLowerCase();
      const functional = Boolean(nameMatch?.[2]);
      if (["not", "is", "has", "where", "matches", "any", "nth-child", "nth-last-child", "nth-of-type", "nth-last-of-type", "lang", "dir", "state", "host", "host-context"].includes(name)) {
        if (functional) {
          const open = s.indexOf("(", i);
          let depth = 0, close = -1;
          for (let j = open; j < s.length; j++) {
            if (s[j] === "(") depth++;
            else if (s[j] === ")") { depth--; if (!depth) { close = j; break; } }
          }
          if (close === -1) throw new Error("Unclosed pseudo-class parenthesis.");
          const inner = s.slice(open + 1, close);
          if (["is", "not", "has", "matches", "any"].includes(name)) {
            const score = (sp: Specificity) => sp.a * 1e6 + sp.b * 1e3 + sp.c;
            const best = Math.max(...splitSelectors(inner).map((part) => score(selectorSpecificity(part))));
            a += Math.floor(best / 1e6);
            b += Math.floor((best % 1e6) / 1e3);
            c += best % 1e3;
          } else if (name !== "where") {
            // nth-*, lang, dir, state, host and friends count as one pseudo-class.
            b++;
          }
          i = close + 1;
          continue;
        }
        b++;
        i += name.length + 1;
        continue;
      }
      b++;
      i += 1 + name.length;
      continue;
    }
    if (/[a-zA-Z]/.test(ch) && (i === 0 || !/[\w-]/.test(s[i - 1]))) {
      const nameMatch = /^[a-zA-Z][\w-]*/.exec(s.slice(i));
      if (nameMatch) { c++; i += nameMatch[0].length; continue; }
    }
    i++;
  }
  return { selector: selector.trim(), a, b, c, total: a + "," + b + "," + c };
}

function splitSelectors(selector: string): string[] {
  const parts: string[] = [];
  let depth = 0, start = 0;
  for (let i = 0; i < selector.length; i++) {
    if (selector[i] === "(" || selector[i] === "[") depth++;
    else if (selector[i] === ")" || selector[i] === "]") depth--;
    else if (selector[i] === "," && depth === 0) { parts.push(selector.slice(start, i)); start = i + 1; }
  }
  parts.push(selector.slice(start));
  return parts.map((p) => p.trim()).filter(Boolean);
}

export function compareSpecificity(left: string, right: string): { left: Specificity[]; right: Specificity[]; winner: string } {
  const ls = splitSelectors(left).map(selectorSpecificity);
  const rs = splitSelectors(right).map(selectorSpecificity);
  const score = (sp: Specificity) => sp.a * 1e6 + sp.b * 1e3 + sp.c;
  const best = (list: Specificity[]) => Math.max(...list.map(score));
  const lb = best(ls), rb = best(rs);
  return { left: ls, right: rs, winner: lb === rb ? "Equal" : lb > rb ? "Left selector" : "Right selector" };
}

export const UNIX_BITS = [
  { key: "read", mask: 4, label: "Read" },
  { key: "write", mask: 2, label: "Write" },
  { key: "execute", mask: 1, label: "Execute" },
] as const;

export function unixPermissions(rwx: { user: number; group: number; other: number }): { octal: string; symbolic: string; special: string } {
  const letters = ["r", "w", "x"];
  let symbolic = "";
  for (const value of [rwx.user, rwx.group, rwx.other]) {
    if (![0, 1, 2, 3, 4, 5, 6, 7].includes(value)) throw new Error("Permission bits must be 0–7.");
    for (const [index, bit] of UNIX_BITS.entries()) symbolic += (value & bit.mask) ? letters[index] : "-";
  }
  const octal = rwx.user + "" + rwx.group + "" + rwx.other;
  const special = (rwx.user & 4 ? "Owner can read. " : "Owner cannot read. ") +
    (rwx.user & 2 ? "Owner can write. " : "Owner cannot write. ") +
    (rwx.user & 1 ? "Owner can execute." : "Owner cannot execute.") +
    (rwx.group & 1 ? " Group members can execute." : "") +
    (rwx.other & 1 ? " Others can execute." : "");
  return { octal, symbolic, special };
}

function ipv4ToInt(ip: string): number {
  const parts = ip.split(".");
  if (parts.length !== 4 || parts.some((p) => !/^\d{1,3}$/.test(p) || Number(p) > 255)) throw new Error("Enter a valid IPv4 address like 192.168.1.10.");
  return parts.reduce((acc, p) => acc * 256 + Number(p), 0);
}

function intToIpv4(value: number): string {
  return [24, 16, 8, 0].map((shift) => (value >>> shift) & 255).join(".");
}

export function subnetInfo(cidr: string): {
  network: string; broadcast: string; firstUsable: string; lastUsable: string;
  subnetMask: string; wildcard: string; usableHosts: number; prefix: number; className: string;
} {
  const match = /^(\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3})\s*\/\s*(\d{1,2})$/.exec(cidr.trim());
  if (!match) throw new Error("Enter a CIDR address like 192.168.1.0/24.");
  const ip = ipv4ToInt(match[1]);
  const prefix = Number(match[2]);
  if (prefix > 32) throw new Error("CIDR prefix must be 0–32.");
  const mask = prefix === 0 ? 0 : (0xFFFFFFFF << (32 - prefix)) >>> 0;
  const network = (ip & mask) >>> 0;
  const broadcast = (network | (~mask >>> 0)) >>> 0;
  const firstUsable = prefix >= 31 ? network : (network + 1) >>> 0;
  const lastUsable = prefix >= 31 ? broadcast : (broadcast - 1) >>> 0;
  const usableHosts = prefix >= 31 ? (prefix === 31 ? 2 : 1) : Math.max(0, (broadcast - network - 1) >>> 0);
  const firstOctet = network >>> 24;
  const className = firstOctet < 128 ? "A" : firstOctet < 192 ? "B" : firstOctet < 224 ? "C" : firstOctet < 240 ? "D (multicast)" : "E (reserved)";
  return {
    network: intToIpv4(network), broadcast: intToIpv4(broadcast),
    firstUsable: intToIpv4(firstUsable), lastUsable: intToIpv4(lastUsable),
    subnetMask: intToIpv4(mask), wildcard: intToIpv4((~mask >>> 0)),
    usableHosts, prefix, className,
  };
}
