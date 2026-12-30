import { secureRandomInt } from "./utility-450";

export const MAX_ENTRIES = 5000;

export function parseEntries(text: string): string[] {
  return text.split(/[\n,;]+/).map((s) => s.trim()).filter(Boolean).slice(0, MAX_ENTRIES);
}

function secureShuffle<T>(items: T[]): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = secureRandomInt(0, i);
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

export function pickNames(names: string[], count: number, withoutReplacement: boolean): string[] {
  if (names.length === 0) throw new Error("Enter at least one name.");
  if (withoutReplacement) {
    if (count > names.length) throw new Error("Cannot pick more names than the list contains without replacement.");
    return secureShuffle(names).slice(0, count);
  }
  const picked: string[] = [];
  for (let i = 0; i < count; i++) picked.push(names[secureRandomInt(0, names.length - 1)]);
  return picked;
}

export interface Teams { teams: string[][]; counts: number[] }

export function buildTeams(names: string[], teamCount: number, teamSize?: number): Teams {
  if (names.length === 0) throw new Error("Enter at least one participant.");
  if (!Number.isInteger(teamCount) || teamCount < 2 || teamCount > 100) throw new Error("Teams must be between 2 and 100.");
  const shuffled = secureShuffle(names);
  const groups = teamSize && Number.isFinite(teamSize) && teamSize > 0
    ? chunkTeams(shuffled, teamSize, teamCount)
    : distributeBalanced(shuffled, teamCount);
  return { teams: groups, counts: groups.map((g) => g.length) };
}

function distributeBalanced(items: string[], teamCount: number): string[][] {
  const groups: string[][] = Array.from({ length: teamCount }, () => []);
  items.forEach((item, i) => groups[i % teamCount].push(item));
  return groups;
}

function chunkTeams(items: string[], teamSize: number, maxTeams: number): string[][] {
  const size = Math.max(1, Math.floor(teamSize));
  const groups: string[][] = [];
  for (let i = 0; i < items.length && groups.length < maxTeams; i += size) groups.push(items.slice(i, i + size));
  return groups;
}

export function pickOption(options: string[], removeSelected: boolean): { option: string; index: number; remaining: string[] } {
  if (options.length === 0) throw new Error("Add at least one option first.");
  const index = secureRandomInt(0, options.length - 1);
  const option = options[index];
  const remaining = removeSelected ? options.filter((_, i) => i !== index) : options;
  return { option, index, remaining };
}

export type WifiSecurity = "WPA" | "WEP" | "nopass" | "unknown";

export function wifiPayload(ssid: string, password: string, security: WifiSecurity, hidden: boolean): string {
  if (!ssid.trim()) throw new Error("Network name (SSID) is required.");
  if (security !== "nopass" && security !== "unknown" && !password) throw new Error("Password is required for this security type.");
  const esc = (s: string) => s.replace(/([\\;,:"'])/g, "\\$1");
  const parts = [`T:${security === "unknown" ? "nopass" : security}`, `S:${esc(ssid)}`];
  if (security === "WPA" || security === "WEP") parts.push(`P:${esc(password)}`);
  parts.push(`H:${hidden ? "true" : "false"}`);
  return "WIFI:" + parts.join(";") + ";";
}

export interface VCardInput {
  firstName: string; lastName: string; organization: string; title: string;
  phone: string; email: string; website: string;
  street: string; city: string; region: string; postalCode: string; country: string;
  notes: string;
}

function vcfEscape(value: string): string {
  return value.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
}

function foldLine(line: string): string[] {
  const bytes: string[] = [];
  let current = "";
  for (const ch of line) {
    if ((current + ch).length > 74) { bytes.push(current); current = " "; }
    current += ch;
  }
  bytes.push(current);
  return bytes;
}

export function buildVCard(input: VCardInput): string {
  const fullName = [input.firstName, input.lastName].filter(Boolean).join(" ") || input.organization || "Contact";
  const lines: string[] = ["BEGIN:VCARD", "VERSION:4.0"];
  const add = (key: string, value: string) => { if (value.trim()) lines.push(...foldLine(`${key}:${vcfEscape(value)}`)); };
  add("FN", fullName);
  lines.push(...foldLine(`N:${vcfEscape(input.lastName)};${vcfEscape(input.firstName)};;;`));
  add("ORG", input.organization);
  add("TITLE", input.title);
  add("TEL", input.phone);
  add("EMAIL", input.email);
  const adr = [input.street, input.city, input.region, input.postalCode, input.country];
  if (adr.some(Boolean)) lines.push(...foldLine(`ADR;TYPE=WORK:;;${adr.map(vcfEscape).join(";")}`));
  add("URL", input.website);
  add("NOTE", input.notes);
  lines.push("END:VCARD");
  return lines.join("\r\n") + "\r\n";
}

export const CHECKSUM_ALGORITHMS = ["SHA-1", "SHA-256", "SHA-384", "SHA-512"] as const;
export type ChecksumAlgorithm = (typeof CHECKSUM_ALGORITHMS)[number];
export const CHECKSUM_FILE_LIMIT = 32 * 1024 * 1024;

export function normalizeChecksum(value: string): string {
  return value.trim().toLowerCase().replace(/^(0x|sha-?\d+|hmac-sha\d+[:=])\s*/i, "").replace(/[:\s-]/g, "");
}

export function verifyChecksum(actual: string, expected: string): { match: boolean; normalizedExpected: string; actual: string } {
  const normalized = normalizeChecksum(expected);
  if (!/^[0-9a-f]+$/.test(normalized)) throw new Error("Expected checksum must be a hex digest.");
  const match = normalized === actual.toLowerCase();
  return { match, normalizedExpected: normalized, actual };
}
