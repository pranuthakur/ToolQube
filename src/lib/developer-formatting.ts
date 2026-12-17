export const SOURCE_LIMIT = 32_768;

export function formatJson(source: string, indent = 2): string {
  JSON.parse(source); // Validate without reserializing numeric literals or duplicate keys.
  const tokens = source.match(/"(?:[^"\\]|\\[\s\S])*"|[{}\[\],:]|[^\s{}\[\],:]+/g) ?? [];
  if (!indent) return tokens.join("");
  let depth = 0;
  const line = () => "\n" + " ".repeat(depth * indent);
  return tokens.map((token, index) => {
    const previous = tokens[index - 1];
    if (token === "}" || token === "]") {
      depth--;
      return (previous === "{" || previous === "[" ? "" : line()) + token;
    }
    const prefix = previous === "," || previous === "{" || previous === "[" ? line() : "";
    if (token === "{" || token === "[") {
      if (++depth > 128) throw new Error("JSON nesting exceeds 128 levels.");
    }
    return prefix + token + (token === ":" ? " " : "");
  }).join("");
}

export async function formatSource(kind: "js" | "css" | "html" | "sql", source: string, indent: number, dialect: string, casing: string) {
  if (kind === "sql") {
    const { formatDialect, sql, postgresql, mysql, sqlite } = await import("sql-formatter");
    const languages = { sql, postgresql, mysql, sqlite };
    return formatDialect(source, {
      dialect: languages[dialect as keyof typeof languages] ?? sql,
      tabWidth: indent,
      keywordCase: casing === "lower" ? "lower" : casing === "preserve" ? "preserve" : "upper",
    });
  }
  const { format } = await import("prettier/standalone");
  const plugins = kind === "js" ? [await import("prettier/plugins/babel"), await import("prettier/plugins/estree")]
    : kind === "css" ? [await import("prettier/plugins/postcss")] : [await import("prettier/plugins/html")];
  return format(source, {
    parser: kind === "js" ? "babel" : kind,
    plugins,
    tabWidth: indent,
    embeddedLanguageFormatting: "off",
    htmlWhitespaceSensitivity: "strict",
  });
}

export function decodeBase64(value: string, urlSafe: boolean) {
  const alphabet = urlSafe ? /^[A-Za-z0-9_-]+={0,2}$/ : /^[A-Za-z0-9+/]+={0,2}$/;
  if (!alphabet.test(value) || value.length % 4 === 1 || (value.includes("=") && value.length % 4 !== 0)) {
    throw new Error("Invalid Base64 characters, length or padding.");
  }
  const standard = value.replace(/-/g, "+").replace(/_/g, "/");
  const binary = atob(standard);
  if (btoa(binary).replace(/=+$/, "") !== standard.replace(/=+$/, "")) throw new Error("Invalid Base64 padding bits.");
  return new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(Uint8Array.from(binary, (c) => c.charCodeAt(0)));
}

export function encodeBase64(value: string, urlSafe: boolean) {
  const binary = Array.from(new TextEncoder().encode(value), (b) => String.fromCharCode(b)).join("");
  const result = btoa(binary);
  return urlSafe ? result.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "") : result;
}

export function decodeJwt(token: string, now = Date.now()) {
  const parts = token.split(".");
  if (parts.length !== 3 || !/^[A-Za-z0-9_-]*$/.test(parts[2])) throw new Error("Expected a three-part compact JWT.");
  const decode = (part: string) => {
    if (part.includes("=")) throw new Error("JWT segments must be unpadded Base64url.");
    const json = decodeBase64(part, true);
    const value = JSON.parse(json);
    if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Expected a JSON object in the JWT.");
    return { json: formatJson(json), value };
  };
  const header = decode(parts[0]);
  const payload = decode(parts[1]);
  const claims = ["iat", "nbf", "exp"].flatMap((key) => {
    if (!Object.hasOwn(payload.value, key)) return [];
    const seconds = payload.value[key];
    const date = typeof seconds === "number" ? new Date(seconds * 1000) : new Date(NaN);
    if (!Number.isFinite(date.getTime())) return [key + ": invalid timestamp"];
    const status = key === "exp" ? (now >= seconds * 1000 ? " (expired)" : " (not expired)") : "";
    return [key + ": " + date.toISOString() + status];
  });
  return ["Header", header.json, "Payload", payload.json, ...(claims.length ? ["Timestamp claims (UTC)", ...claims] : [])].join("\n");
}

export function compareVersions(left: string, right: string) {
  const parse = (input: string) => {
    const match = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-([\da-zA-Z-]+(?:\.[\da-zA-Z-]+)*))?(?:\+[\da-zA-Z-]+(?:\.[\da-zA-Z-]+)*)?$/.exec(input);
    const pre = match?.[4]?.split(".") ?? [];
    if (!match || pre.some((part) => /^0\d+$/.test(part))) throw new Error("Enter valid Semantic Versioning 2.0 versions.");
    return { core: match.slice(1, 4).map(BigInt), pre };
  };
  const a = parse(left);
  const b = parse(right);
  const compare = (x: string | bigint, y: string | bigint) => x === y ? 0 : x < y ? -1 : 1;
  for (let index = 0; index < 3; index++) {
    const result = compare(a.core[index], b.core[index]);
    if (result) return result;
  }
  if (!a.pre.length || !b.pre.length) return compare(BigInt(!a.pre.length), BigInt(!b.pre.length));
  for (let index = 0; index < Math.min(a.pre.length, b.pre.length); index++) {
    const x = a.pre[index], y = b.pre[index];
    if (x === y) continue;
    const xn = /^\d+$/.test(x), yn = /^\d+$/.test(y);
    return xn && yn ? compare(BigInt(x), BigInt(y)) : xn !== yn ? (xn ? -1 : 1) : compare(x, y);
  }
  return compare(BigInt(a.pre.length), BigInt(b.pre.length));
}

export const HASH_LIMIT = 32 * 1024 * 1024;
export async function generateHash(algorithm: string, data: ArrayBuffer) {
  if (!["SHA-1", "SHA-256", "SHA-384", "SHA-512"].includes(algorithm) || data.byteLength > HASH_LIMIT) {
    throw new Error("Choose a supported hash algorithm and input within 32 MiB.");
  }
  return Array.from(new Uint8Array(await crypto.subtle.digest(algorithm, data)), (byte) => byte.toString(16).padStart(2, "0")).join("");
}
