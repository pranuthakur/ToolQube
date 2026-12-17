/** Utility logic for Mission 450: password strength estimation, unbiased
 *  secure random integers, barcode generation (jsbarcode) and QR decoding
 *  (jsqr). All local; secrets are never persisted. */

import { randomIndex } from "./secure-random";

export const PASSWORD_LIMIT = 512;

export interface StrengthResult {
  score: number; // 0–4
  label: string;
  entropy: number;
  feedback: string[];
}

const COMMON = new Set(["password", "123456", "qwerty", "letmein", "admin", "welcome", "iloveyou", "dragon", "monkey", "football"]);

export function estimatePasswordStrength(password: string): StrengthResult {
  if (!password) throw new Error("Enter a password to analyze.");
  if (password.length > PASSWORD_LIMIT) throw new Error("Passwords are limited to 512 characters.");
  const feedback: string[] = [];
  const lower = /[a-z]/.test(password), upper = /[A-Z]/.test(password);
  const digit = /\d/.test(password), symbol = /[^a-zA-Z0-9]/.test(password);
  const classes = [lower, upper, digit, symbol].filter(Boolean).length;
  const unique = new Set(password).size;
  const repeated = /(.)\1{2,}/.test(password);
  const sequential = /(?:abc|bcd|cde|def|efg|fgh|ghi|hij|ijk|jkl|klm|lmn|mno|nop|opq|pqr|qrs|rst|stu|tuv|uvw|vwx|wxy|xyz|012|123|234|345|456|567|678|789)/i.test(password);
  const common = COMMON.has(password.toLowerCase()) || COMMON.has(password.toLowerCase().replace(/[^a-z0-9]/g, ""));

  let pool = 0;
  if (lower) pool += 26;
  if (upper) pool += 26;
  if (digit) pool += 10;
  if (symbol) pool += 33;
  const entropy = password.length * Math.log2(Math.max(pool, 1));
  // Penalize predictability: reuse of a small charset or patterns reduces effective entropy.
  const effectiveEntropy = entropy - (repeated ? 8 : 0) - (sequential ? 10 : 0) - (common ? 30 : 0) - Math.max(0, (password.length - unique)) * 2;

  let score = 0;
  if (password.length >= 8) score++;
  if (password.length >= 12) score++;
  if (classes >= 3) score++;
  if (effectiveEntropy >= 60 && !common) score++;
  score = Math.max(0, Math.min(4, score));
  const label = ["Very weak", "Weak", "Fair", "Strong", "Very strong"][score];
  if (password.length < 8) feedback.push("Use at least 8 characters.");
  if (classes < 3) feedback.push("Mix uppercase, lowercase, digits and symbols.");
  if (repeated) feedback.push("Avoid repeated characters.");
  if (sequential) feedback.push("Avoid keyboard sequences like abc or 123.");
  if (common) feedback.push("This resembles a commonly used password.");
  if (unique < Math.min(6, password.length)) feedback.push("Use a wider variety of characters.");
  if (!feedback.length) feedback.push("No obvious weaknesses detected.");
  feedback.push("Entropy is an estimate based on character variety, not a guarantee of security.");
  return { score, label, entropy: Math.max(0, Math.round(effectiveEntropy)), feedback };
}

/** Uniform random integer in [min, max] without modulo bias. */
export function secureRandomInt(min: number, max: number): number {
  if (!Number.isSafeInteger(min) || !Number.isSafeInteger(max) || min > max || max - min > Number.MAX_SAFE_INTEGER) {
    throw new Error("Enter a valid integer range.");
  }
  const span = max - min + 1;
  if (span === 1) return min;
  // Use 32-bit rejection sampling to cover ranges beyond a single byte.
  const bytes = new Uint32Array(1);
  const limit = Math.floor(0x100000000 / span) * span;
  do { crypto.getRandomValues(bytes); } while (bytes[0] >= limit);
  return min + (bytes[0] % span);
}

export function secureRandomBatch(min: number, max: number, count: number, unique: boolean): number[] {
  if (!Number.isInteger(count) || count < 1 || count > 10_000) throw new Error("Generate between 1 and 10,000 numbers.");
  if (unique && max - min + 1 < count) throw new Error("The range cannot provide that many unique values.");
  if (!unique) return Array.from({ length: count }, () => secureRandomInt(min, max));
  const seen = new Set<number>();
  let guard = count * 20 + 100;
  while (seen.size < count && guard-- > 0) seen.add(secureRandomInt(min, max));
  if (seen.size < count) throw new Error("Could not sample enough unique values; try a wider range.");
  return [...seen];
}

export type BarcodeFormat = "CODE128" | "CODE39" | "EAN13" | "EAN8" | "UPC";

export const BARCODE_FORMATS: BarcodeFormat[] = ["CODE128", "CODE39", "EAN13", "EAN8", "UPC"];

export function validateBarcode(format: BarcodeFormat, value: string): string {
  const trimmed = value.trim();
  if (!trimmed) throw new Error("Enter text or digits for the barcode.");
  if (trimmed.length > 80) throw new Error("Barcode content is limited to 80 characters.");
  if (format === "CODE128") {
    // CODE128B covers ASCII 32–127.
    if (!/^[\x20-\x7E]+$/.test(trimmed)) throw new Error("CODE128 supports printable ASCII characters only.");
    return trimmed;
  }
  if (format === "CODE39") {
    // jsbarcode adds the start/stop asterisks itself.
    if (!/^[0-9A-Z\-.$/+% ]+$/.test(trimmed)) throw new Error("CODE39 supports uppercase letters, digits and -.$/+% space.");
    return trimmed;
  }
  const digits = trimmed.replace(/\D/g, "");
  if (digits !== trimmed) throw new Error(format + " accepts digits only.");
  if (format === "EAN13") {
    if (![12, 13].includes(digits.length)) throw new Error("EAN-13 needs 12 or 13 digits (the check digit is verified when 13 are given).");
    return digits;
  }
  if (format === "EAN8") {
    if (![7, 8].includes(digits.length)) throw new Error("EAN-8 needs 7 or 8 digits.");
    return digits;
  }
  if (format === "UPC") {
    if (![11, 12].includes(digits.length)) throw new Error("UPC-A needs 11 or 12 digits.");
    return digits;
  }
  throw new Error("Choose a supported barcode format.");
}

/** Render a barcode to an SVG string via jsbarcode. */
export async function barcodeSvg(format: BarcodeFormat, value: string, options: { width?: number; height?: number; displayValue?: boolean; margin?: number; lineColor?: string; background?: string }): Promise<string> {
  const JsBarcode = (await import("jsbarcode")).default;
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  JsBarcode(svg, validateBarcode(format, value), {
    format,
    width: options.width ?? 2,
    height: options.height ?? 80,
    displayValue: options.displayValue ?? true,
    margin: options.margin ?? 10,
    lineColor: options.lineColor ?? "#000000",
    background: options.background ?? "#ffffff",
    fontOptions: "bold",
  });
  return new XMLSerializer().serializeToString(svg);
}

/** Render a barcode to a PNG blob via a canvas. */
export async function barcodePng(format: BarcodeFormat, value: string, options: { width?: number; height?: number; displayValue?: boolean; lineColor?: string; background?: string }): Promise<Blob> {
  const JsBarcode = (await import("jsbarcode")).default;
  const canvas = document.createElement("canvas");
  JsBarcode(canvas, validateBarcode(format, value), {
    format,
    width: options.width ?? 2,
    height: options.height ?? 80,
    displayValue: options.displayValue ?? true,
    margin: 10,
    lineColor: options.lineColor ?? "#000000",
    background: options.background ?? "#ffffff",
    fontOptions: "bold",
  });
  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((blob) => blob ? resolve(blob) : reject(new Error("PNG encoding failed.")), "image/png");
  });
}

/** Decode a QR code from image pixels using jsQR. Returns the payload or null. */
export async function decodeQr(image: HTMLImageElement | HTMLCanvasElement | ImageData): Promise<string | null> {
  const { default: jsQR } = await import("jsqr");
  let data: ImageData;
  if (image instanceof ImageData) data = image;
  else {
    const canvas = document.createElement("canvas");
    canvas.width = "naturalWidth" in image ? image.naturalWidth : image.width;
    canvas.height = "naturalHeight" in image ? image.naturalHeight : image.height;
    const context = canvas.getContext("2d", { willReadFrequently: true });
    if (!context) throw new Error("Canvas is unavailable.");
    context.drawImage(image, 0, 0);
    data = context.getImageData(0, 0, canvas.width, canvas.height);
  }
  if (data.width * data.height > 16_777_216) throw new Error("Images over 16 megapixels are not supported.");
  const result = jsQR(data.data, data.width, data.height, { inversionAttempts: "attemptBoth" });
  return result?.data ?? null;
}
