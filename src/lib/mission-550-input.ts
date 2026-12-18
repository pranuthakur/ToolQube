export const INPUT_LIMIT = 32_768;

export function inputText(value: string, limit = INPUT_LIMIT) {
  if (!value.trim() || value.length > limit) throw new Error("Enter input up to " + limit.toLocaleString() + " characters.");
  return value;
}

export function boundedObject(value: unknown): Record<string, unknown> {
  let visited = 0;
  function inspect(node: unknown, depth: number) {
    if (++visited > 10_000 || depth > 24) throw new Error("Input exceeds the structure limit.");
    if (typeof node === "number" && !Number.isFinite(node)) throw new Error("Use finite numbers.");
    if (node && typeof node === "object") {
      for (const key of Object.keys(node)) {
        if (["__proto__", "constructor", "prototype"].includes(key)) throw new Error("Input contains a reserved key.");
        inspect((node as Record<string, unknown>)[key], depth + 1);
      }
    }
  }
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Enter a top-level object.");
  inspect(value, 0);
  return value as Record<string, unknown>;
}

export function jsonObject(text: string) {
  inputText(text);
  let value: unknown;
  try { value = JSON.parse(text); }
  catch { throw new Error("Enter valid JSON."); }
  return boundedObject(value);
}

export function numberIn(value: string | number, min: number, max: number, label: string, integer = false) {
  const n = typeof value === "number" ? value : value.trim() ? Number(value) : NaN;
  if (!Number.isFinite(n) || n < min || n > max || (integer && !Number.isInteger(n))) {
    throw new Error(label + " must be " + (integer ? "a whole number" : "a number") + " from " + min + " to " + max + ".");
  }
  return n;
}
