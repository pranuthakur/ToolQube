/** Text-processing tools for Mission 450 developer utilities: .env validation,
 *  robots.txt analysis, HTTP header parsing, URL component editing and HMAC
 *  signatures. All local; secrets are never persisted. */

export const TEXT_LIMIT = 262_144;

function bounded(source: string, label = "Input") {
  if (source.length > TEXT_LIMIT) throw new Error(label + " exceeds 256 KiB.");
  return source;
}

export interface EnvIssue {
  line: number;
  severity: "error" | "warning";
  message: string;
}

export function validateEnvFile(source: string): { issues: EnvIssue[]; entries: Array<{ key: string; masked: string }> } {
  bounded(source, ".env content");
  const issues: EnvIssue[] = [];
  const entries: Array<{ key: string; masked: string }> = [];
  const seen = new Map<string, number>();
  const lines = source.split(/\r?\n/);
  if (lines.length > 5000) throw new Error(".env files are limited to 5,000 lines.");
  lines.forEach((raw, index) => {
    const line = index + 1;
    const trimmed = raw.trim();
    if (!trimmed || trimmed.startsWith("#")) return;
    const match = /^(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/.exec(raw);
    if (!match) {
      issues.push({ line, severity: "error", message: "Expected KEY=VALUE syntax." });
      return;
    }
    const [, key, rest] = match;
    if (seen.has(key)) issues.push({ line, severity: "warning", message: "Duplicate key \"" + key + "\" (first seen on line " + seen.get(key) + ")." });
    seen.set(key, line);
    let value = rest.trim();
    if (value.startsWith("'") || value.startsWith('"')) {
      const quote = value[0];
      const end = value.indexOf(quote, 1);
      if (end === -1) {
        issues.push({ line, severity: "error", message: "Unterminated quoted value." });
      } else {
        const tail = value.slice(end + 1).trim();
        if (tail && !tail.startsWith("#")) issues.push({ line, severity: "warning", message: "Unexpected characters after closing quote." });
        value = value.slice(1, end);
        if (quote === '"' && /\\[^"\\nrt$]/.test(value)) issues.push({ line, severity: "warning", message: "Unrecognized escape sequence in double-quoted value." });
      }
    } else {
      const hash = value.search(/\s#/);
      const inline = hash === -1 ? value : value.slice(0, hash);
      if (/\s/.test(inline)) issues.push({ line, severity: "warning", message: "Unquoted value contains whitespace; quote it to preserve it." });
      if (hash !== -1 && !/^\s*#/.test(value.slice(hash))) issues.push({ line, severity: "warning", message: "Inline comment may be included in the value; quote the value to be explicit." });
    }
    if (value === "undefined" || value === "null") issues.push({ line, severity: "warning", message: "Literal \"" + value + "\" is stored as text, not a special value." });
    entries.push({ key, masked: value ? "•".repeat(Math.min(value.length, 12)) + (value.length > 12 ? "…" : "") : "(empty)" });
  });
  return { issues, entries };
}

export interface RobotsRule {
  agents: string[];
  rules: Array<{ type: "allow" | "disallow" | "crawl-delay"; path: string; line: number }>;
}

export interface RobotsAnalysis {
  groups: RobotsRule[];
  sitemaps: Array<{ url: string; line: number }>;
  issues: EnvIssue[];
  summary: string[];
}

export function analyzeRobots(source: string): RobotsAnalysis {
  bounded(source, "robots.txt content");
  const issues: EnvIssue[] = [];
  const sitemaps: RobotsAnalysis["sitemaps"] = [];
  const groups: RobotsRule[] = [];
  let current: RobotsRule | null = null;
  const lines = source.split(/\r?\n/);
  if (lines.length > 10_000) throw new Error("robots.txt is limited to 10,000 lines.");
  lines.forEach((raw, index) => {
    const line = index + 1;
    const noComment = raw.replace(/#.*$/, "").trim();
    if (!noComment) return;
    const colon = noComment.indexOf(":");
    if (colon === -1) {
      issues.push({ line, severity: "warning", message: "Line has no field separator (:). Ignored." });
      return;
    }
    const field = noComment.slice(0, colon).trim().toLowerCase();
    const value = noComment.slice(colon + 1).trim();
    if (field === "user-agent") {
      if (!value) { issues.push({ line, severity: "error", message: "user-agent has an empty value." }); return; }
      if (current && current.rules.length) { groups.push(current); current = null; }
      if (!current) current = { agents: [], rules: [] };
      current.agents.push(value);
      return;
    }
    if (field === "sitemap") {
      if (!/^https?:\/\//i.test(value)) issues.push({ line, severity: "warning", message: "Sitemap URL should be an absolute http(s) URL." });
      sitemaps.push({ url: value, line });
      return;
    }
    if (field === "allow" || field === "disallow") {
      if (!current) { current = { agents: ["*"], rules: [] }; issues.push({ line, severity: "warning", message: "Rule appears before any user-agent group; applied to all agents." }); }
      if (field === "disallow" && !value) { current.rules.push({ type: "disallow", path: "", line }); return; }
      if (!value.startsWith("/") && !value.startsWith("*") && value !== "") issues.push({ line, severity: "warning", message: field + " path should start with / or *." });
      current.rules.push({ type: field, path: value, line });
      return;
    }
    if (field === "crawl-delay") {
      if (!current) { current = { agents: ["*"], rules: [] }; }
      if (!/^\d+(\.\d+)?$/.test(value)) issues.push({ line, severity: "error", message: "crawl-delay must be a non-negative number." });
      else current.rules.push({ type: "crawl-delay", path: value, line });
      return;
    }
    issues.push({ line, severity: "warning", message: "Unknown field \"" + field + "\"; ignored by most crawlers." });
  });
  if (current) groups.push(current);
  for (const group of groups) {
    if (group.agents.some((a) => a.toLowerCase() === "*")) {
      const disallows = group.rules.filter((r) => r.type === "disallow" && r.path !== "");
      if (disallows.some((r) => r.path === "/")) issues.push({ line: disallows.find((r) => r.path === "/")!.line, severity: "warning", message: "Disallow: / blocks the entire site for matching agents." });
    }
    const seenPaths = new Set<string>();
    for (const rule of group.rules) {
      if (rule.type === "crawl-delay") continue;
      const key = rule.type + " " + rule.path;
      if (seenPaths.has(key)) issues.push({ line: rule.line, severity: "warning", message: "Duplicate " + rule.type + " rule for \"" + rule.path + "\"." });
      seenPaths.add(key);
    }
  }
  if (!groups.length) issues.push({ line: 1, severity: "warning", message: "No user-agent groups found; crawlers may treat the file as empty." });
  const summary = [
    groups.length + " user-agent group" + (groups.length === 1 ? "" : "s"),
    groups.reduce((n, g) => n + g.rules.filter((r) => r.type !== "crawl-delay").length, 0) + " allow/disallow rules",
    sitemaps.length + " sitemap declaration" + (sitemaps.length === 1 ? "" : "s"),
  ];
  return { groups, sitemaps, issues, summary };
}

export interface HeaderEntry {
  name: string;
  value: string;
  line: number;
}

export function parseHttpHeaders(source: string): { startLine: string; headers: HeaderEntry[]; issues: EnvIssue[] } {
  bounded(source, "Header block");
  const issues: EnvIssue[] = [];
  const lines = source.split(/\r?\n/);
  if (lines.length > 2000) throw new Error("Header blocks are limited to 2,000 lines.");
  while (lines.length && !lines[0].trim()) lines.shift();
  const startLine = lines.shift()?.trim() ?? "";
  if (startLine && !/^(?:[A-Z]+\s+\S+\s+HTTP\/|HTTP\/|[A-Z]+\s+\/)/i.test(startLine)) {
    issues.push({ line: 1, severity: "warning", message: "First line does not look like a request or status line; treated as informational." });
  }
  const headers: HeaderEntry[] = [];
  let last: HeaderEntry | null = null;
  lines.forEach((raw, index) => {
    const line = index + 2;
    if (!raw.trim()) return;
    if (/^[ \t]/.test(raw) && last) {
      last.value += " " + raw.trim();
      issues.push({ line, severity: "warning", message: "Folded continuation line merged into \"" + last.name + "\"." });
      return;
    }
    const colon = raw.indexOf(":");
    if (colon === -1) { issues.push({ line, severity: "error", message: "Missing colon separator." }); return; }
    const name = raw.slice(0, colon).trim();
    const value = raw.slice(colon + 1).trim();
    if (!/^[!#$%&'*+\-.^_`|~0-9A-Za-z]+$/.test(name)) { issues.push({ line, severity: "error", message: "Invalid header field name characters." }); return; }
    if (!value) issues.push({ line, severity: "warning", message: "Empty value for \"" + name + "\"." });
    if (name.toLowerCase() === "host" && /[^\w.:[\]-]/.test(value)) issues.push({ line, severity: "warning", message: "Host value contains unusual characters." });
    last = { name, value, line };
    headers.push(last);
  });
  return { startLine, headers, issues };
}

export function parseUrlComponents(source: string): URL {
  bounded(source, "URL");
  if (source.length > 8192) throw new Error("URLs are limited to 8,192 characters.");
  let url: URL;
  try { url = new URL(source.trim()); }
  catch { throw new Error("Enter an absolute URL including the scheme, for example https://example.com/path."); }
  if (url.protocol !== "http:" && url.protocol !== "https:") throw new Error("Only http and https URLs are supported.");
  return url;
}

export function queryPairs(url: URL) {
  return [...url.searchParams.entries()].map(([key, value], index) => ({ index, key, value }));
}

export function buildUrl(base: URL, edits: { setParams?: Array<{ index: number; key: string; value: string }>; removeIndexes?: number[]; addParams?: Array<{ key: string; value: string }>; hash?: string; path?: string }): string {
  const params = queryPairs(base).filter((p) => !(edits.removeIndexes ?? []).includes(p.index));
  for (const edit of edits.setParams ?? []) {
    if (edit.index >= 0 && edit.index < params.length) params[edit.index] = { index: edit.index, key: edit.key, value: edit.value };
    else params.push({ index: params.length, key: edit.key, value: edit.value });
  }
  for (const extra of edits.addParams ?? []) params.push({ index: params.length, ...extra });
  const rebuilt = new URL(base.origin + (edits.path ?? base.pathname));
  for (const p of params) if (p.key) rebuilt.searchParams.append(p.key, p.value);
  rebuilt.hash = edits.hash ?? base.hash;
  if (base.port) rebuilt.port = base.port;
  if (base.username || base.password) { rebuilt.username = base.username; rebuilt.password = base.password; }
  return rebuilt.toString();
}

export async function hmacSign(algorithm: string, secret: string, message: string, encoding: "hex" | "base64"): Promise<string> {
  bounded(message, "Message");
  if (secret.length > 4096) throw new Error("Secret keys are limited to 4,096 characters.");
  const hash = algorithm.replace("HMAC-", "");
  if (!["SHA-256", "SHA-384", "SHA-512"].includes(hash)) throw new Error("Choose a supported HMAC algorithm.");
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash }, false, ["sign"]);
  const signature = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(message));
  const bytes = new Uint8Array(signature);
  if (encoding === "base64") {
    let binary = "";
    for (const byte of bytes) binary += String.fromCharCode(byte);
    return btoa(binary);
  }
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}
