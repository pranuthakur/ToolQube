"use client";

import {
  Children,
  cloneElement,
  useEffect,
  useId,
  useRef,
  useState,
  type InputHTMLAttributes,
  type ReactElement,
  type ReactNode,
} from "react";
import { AlertCircle, CheckCircle2, Info } from "lucide-react";
import { toast } from "@/lib/toast";
import { InlineValidationMessage, InputGuidance, SuccessFeedback } from "./media-guidance";

export { InputGuidance, InlineValidationMessage, SuccessFeedback };

export type Tone = "error" | "warning" | "success" | "info";

export function Alert({ tone = "info", title, children }: {
  tone?: Tone;
  title?: string;
  children?: ReactNode;
}) {
  const styles: Record<Tone, string> = {
    error: "border-[var(--error)]/40 bg-[rgba(var(--error-rgb),0.08)] text-[var(--error)] dark:text-red-300",
    warning: "border-amber-500/40 bg-amber-500/10 text-amber-800 dark:text-amber-300",
    success: "border-emerald-500/40 bg-emerald-500/10 text-emerald-800 dark:text-emerald-300",
    info: "border-[var(--primary)]/30 bg-[rgba(var(--primary-rgb),0.07)] text-orange-900 dark:text-orange-200",
  };
  const icons = { error: AlertCircle, warning: AlertCircle, success: CheckCircle2, info: Info };
  const Icon = icons[tone];
  return (
    <div role={tone === "error" ? "alert" : "status"} className={`grid gap-1 rounded-xl border px-3 py-2 text-sm ${styles[tone]}`}>
      <p className="flex items-start gap-2 font-semibold">
        <Icon size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
        {title}
      </p>
      {children && <div className="pl-5">{children}</div>}
    </div>
  );
}

export function Field({ label, optional, description, error, hint, footer, children }: {
  label: string;
  optional?: boolean;
  description?: string;
  error?: string;
  hint?: string;
  footer?: ReactNode;
  children: ReactElement;
}) {
  const id = useId();
  const describedBy = [
    description ? `${id}-desc` : "",
    hint ? `${id}-hint` : "",
    error ? `${id}-error` : "",
  ].filter(Boolean).join(" ") || undefined;
  const child = Children.only(children) as ReactElement<Record<string, unknown>>;
  const control = cloneElement(child, {
    id: child.props.id ?? id,
    "aria-describedby": describedBy,
    "aria-invalid": error ? true : child.props["aria-invalid"],
  });
  return (
    <div className="grid min-w-0 gap-1.5">
      <label htmlFor={control.props.id as string} className="text-sm font-semibold">
        {label}
        {optional && <span className="ml-1 font-normal text-[var(--muted)]">(optional)</span>}
      </label>
      {description && <p id={`${id}-desc`} className="text-xs text-[var(--muted)]">{description}</p>}
      {control}
      {hint && !error && <p id={`${id}-hint`} className="text-xs text-[var(--muted)]">{hint}</p>}
      {error && <InlineValidationMessage id={`${id}-error`}>{error}</InlineValidationMessage>}
      {footer}
    </div>
  );
}

type BaseProps = {
  label: string;
  description?: string;
  optional?: boolean;
  error?: string;
  hint?: string;
  example?: string;
};

export function TextInput({ label, description, optional, error, hint, example, id, ...props }:
  BaseProps & InputHTMLAttributes<HTMLInputElement>) {
  return (
    <Field label={label} optional={optional} description={description} error={error} hint={hint}
      footer={example && !error ? <p className="text-xs text-[var(--muted)]">Example: {example}</p> : undefined}>
      <input id={id} aria-invalid={error ? true : undefined} {...props} />
    </Field>
  );
}

export function TextAreaField({ label, description, optional, error, hint, example, rows = 4, id, ...props }:
  BaseProps & React.TextareaHTMLAttributes<HTMLTextAreaElement> & { rows?: number }) {
  return (
    <Field label={label} optional={optional} description={description} error={error} hint={hint}
      footer={example && !error ? <p className="text-xs text-[var(--muted)]">Example: {example}</p> : undefined}>
      <textarea id={id} rows={rows} aria-invalid={error ? true : undefined} {...props} />
    </Field>
  );
}

export function NumberField({ label, description, optional, error, hint, example, min, max, step, integer, ...props }:
  BaseProps & Omit<InputHTMLAttributes<HTMLInputElement>, "type" | "min" | "max" | "step"> & {
    min?: number; max?: number; step?: number | "any"; integer?: boolean;
  }) {
  return (
    <TextInput
      label={label}
      description={description}
      optional={optional}
      error={error}
      hint={hint}
      example={example}
      type="number"
      min={min}
      max={max}
      step={integer === false ? step ?? "any" : 1}
      {...props}
    />
  );
}

export function SelectField({ label, description, optional, error, hint, example, children, ...props }:
  BaseProps & React.SelectHTMLAttributes<HTMLSelectElement> & { children: ReactNode }) {
  return (
    <Field label={label} optional={optional} description={description} error={error} hint={hint}
      footer={example && !error ? <p className="text-xs text-[var(--muted)]">Example: {example}</p> : undefined}>
      <select aria-invalid={error ? true : undefined} {...props}>{children}</select>
    </Field>
  );
}

export function CheckboxField({ label, description, error, hint, children, ...props }:
  BaseProps & React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <label className="flex items-start gap-2 text-sm">
      <input type="checkbox" aria-invalid={error ? true : undefined} className="mt-1 h-4 w-4 accent-[var(--primary)]" {...props} />
      <span>
        {label}
        {description && <span className="mt-0.5 block text-xs font-normal text-[var(--muted)]">{description}</span>}
        {error && <span className="mt-1 block"><InlineValidationMessage>{error}</InlineValidationMessage></span>}
        {hint && !error && <span className="mt-0.5 block text-xs text-[var(--muted)]">{hint}</span>}
        {children}
      </span>
    </label>
  );
}

export function EmptyState({ title, text, action }: { title: string; text: string; action?: ReactNode }) {
  return (
    <div className="grid min-h-[160px] place-items-center gap-3 rounded-xl border border-dashed border-[var(--line)] p-6 text-center">
      <Info size={20} className="text-[var(--muted)]" aria-hidden="true" />
      <p className="text-sm font-semibold">{title}</p>
      <p className="max-w-md text-xs text-[var(--muted)]">{text}</p>
      {action}
    </div>
  );
}

export function DisabledHint({ children }: { children: ReactNode }) {
  return <p className="text-xs text-[var(--muted)]">{children}</p>;
}

export function ResultNote({ tone = "success", title, children }: { tone?: Tone; title: string; children?: ReactNode }) {
  return <Alert tone={tone} title={title}>{children}</Alert>;
}

export function parseInteger(raw: string, options: {
  label: string; min?: number; max?: number; integer?: boolean; fallback?: number;
}): { value?: number; error?: string } {
  const trimmed = raw.trim();
  if (!trimmed) return options.fallback === undefined ? { error: `${options.label} is required.` } : { value: options.fallback };
  const value = Number(trimmed);
  if (!Number.isFinite(value)) return { error: `${options.label} must be a number.` };
  if (options.integer !== false && !Number.isInteger(value)) return { error: `${options.label} must be a whole number.` };
  if (options.min !== undefined && value < options.min) return { error: `${options.label} must be at least ${options.min}.` };
  if (options.max !== undefined && value > options.max) return { error: `${options.label} must be at most ${options.max}.` };
  return { value };
}

export function parseDecimal(raw: string, options: {
  label: string; min?: number; max?: number; allowNegative?: boolean; fallback?: number;
}): { value?: number; error?: string } {
  const trimmed = raw.trim();
  if (!trimmed) return options.fallback === undefined ? { error: `${options.label} is required.` } : { value: options.fallback };
  const value = Number(trimmed);
  if (!Number.isFinite(value)) return { error: `${options.label} must be a number.` };
  if (!options.allowNegative && value < 0) return { error: `${options.label} cannot be negative.` };
  if (options.min !== undefined && value < options.min) return { error: `${options.label} must be at least ${options.min}.` };
  if (options.max !== undefined && value > options.max) return { error: `${options.label} must be at most ${options.max}.` };
  return { value };
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function roundTo(value: number, digits: number): number {
  const factor = 10 ** digits;
  return Math.round((value + Number.EPSILON) * factor) / factor;
}

export function formatNumber(value: number, digits = 6): string {
  if (!Number.isFinite(value)) return String(value);
  return value.toLocaleString(undefined, {
    maximumFractionDigits: digits,
    notation: Math.abs(value) >= 1e15 || (value !== 0 && Math.abs(value) < 1e-6) ? "scientific" : "standard",
  });
}

export function formatPercent(value: number, digits = 2): string {
  return `${formatNumber(roundTo(value, digits), digits)}%`;
}

export function validateUrl(raw: string, options: { allowLocal?: boolean; label?: string } = {}): { value?: URL; error?: string } {
  const label = options.label ?? "URL";
  const value = raw.trim();
  if (!value) return { error: `${label} is required.` };
  try {
    const url = new URL(/^[a-zA-Z][a-zA-Z\d+.-]*:/.test(value) ? value : `https://${value}`);
    if (!options.allowLocal && (url.hostname === "localhost" || url.hostname === "127.0.0.1" || url.hostname === "[::1]")) {
      return { error: `${label} must be a public web URL; localhost and loopback addresses are not allowed.` };
    }
    return { value: url };
  } catch {
    return { error: `${label} is not a valid URL. Include the protocol, for example https://example.com/path.` };
  }
}

export function validateEmail(raw: string, label = "Email"): { value?: string; error?: string } {
  const value = raw.trim();
  if (!value) return { error: `${label} is required.` };
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(value)) return { error: `${label} is not a valid email address.` };
  return { value };
}

export function validateHexColor(raw: string): { value?: string; error?: string } {
  const value = raw.trim();
  if (!value) return { error: "Color is required." };
  if (/^#[0-9a-f]{3}$/i.test(value) || /^#[0-9a-f]{6}$/i.test(value) || /^#[0-9a-f]{8}$/i.test(value)) {
    return { value: value.toLowerCase() };
  }
  return { error: "Color must be a 3, 6 or 8 digit HEX value such as #fff or #1a2b3c." };
}

export function parseColorSafe(raw: string): { rgb?: { r: number; g: number; b: number; a: number }; error?: string } {
  const value = raw.trim();
  if (!value) return { error: "Color is required." };
  if (/^#[0-9a-f]{3,8}$/i.test(value)) {
    let hex = value.slice(1);
    if (hex.length === 3 || hex.length === 4) hex = [...hex].map((c) => c + c).join("");
    const r = parseInt(hex.slice(0, 2), 16);
    const g = parseInt(hex.slice(2, 4), 16);
    const b = parseInt(hex.slice(4, 6), 16);
    const a = hex.length === 8 ? parseInt(hex.slice(6, 8), 16) / 255 : 1;
    return { rgb: { r, g, b, a } };
  }
  const rgbMatch = /^rgba?\(\s*([\d.]+%?)\s*[, ]\s*([\d.]+%?)\s*[, ]\s*([\d.]+%?)\s*(?:[,/]\s*([\d.]+%?)\s*)?\)$/i.exec(value);
  if (rgbMatch) {
    const channel = (part: string) => {
      const percent = part.includes("%");
      const n = Number(part.replace("%", "")) / (percent ? 100 : 1);
      return Math.round(clamp(percent ? n * 255 : n, 0, 255));
    };
    const a = rgbMatch[4]
      ? Number(rgbMatch[4].replace("%", "")) / (rgbMatch[4].includes("%") ? 100 : 1)
      : 1;
    if (![rgbMatch[1], rgbMatch[2], rgbMatch[3]].every((part) => Number.isFinite(Number(part.replace("%", ""))))) {
      return { error: "RGB channels must be numbers or percentages between 0% and 100%." };
    }
    if (!Number.isFinite(a) || a < 0 || a > 1) return { error: "Alpha must be between 0 and 1 or 0% and 100%." };
    return { rgb: { r: channel(rgbMatch[1]), g: channel(rgbMatch[2]), b: channel(rgbMatch[3]), a } };
  }
  const hslMatch = /^hsla?\(\s*([\d.]+)(?:deg)?\s*[, ]\s*([\d.]+)%\s*[, ]\s*([\d.]+)%\s*(?:[,/]\s*([\d.]+%?)\s*)?\)$/i.exec(value);
  if (hslMatch) {
    const h = Number(hslMatch[1]);
    const s = Number(hslMatch[2]);
    const l = Number(hslMatch[3]);
    if (![h, s, l].every(Number.isFinite) || h < 0 || h > 360 || s < 0 || s > 100 || l < 0 || l > 100) {
      return { error: "HSL values must be hue 0–360, saturation 0–100% and lightness 0–100%." };
    }
    const a = hslMatch[4]
      ? Number(hslMatch[4].replace("%", "")) / (hslMatch[4].includes("%") ? 100 : 1)
      : 1;
    if (!Number.isFinite(a) || a < 0 || a > 1) return { error: "Alpha must be between 0 and 1 or 0% and 100%." };
    const sn = s / 100, ln = l / 100;
    const c = (1 - Math.abs(2 * ln - 1)) * sn;
    const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
    const m = ln - c / 2;
    let r = 0, g = 0, b = 0;
    if (h < 60) { r = c; g = x; } else if (h < 120) { r = x; g = c; } else if (h < 180) { g = c; b = x; }
    else if (h < 240) { g = x; b = c; } else if (h < 300) { r = x; b = c; } else { r = c; b = x; }
    return { rgb: { r: Math.round((r + m) * 255), g: Math.round((g + m) * 255), b: Math.round((b + m) * 255), a } };
  }
  return { error: "Unrecognized color. Use #rgb/#rgba, #rrggbb/#rrggbbaa, rgb()/rgba(), hsl()/hsla() or a named color supported by your browser." };
}

export function validateRegexPattern(pattern: string, flags = ""): string {
  try {
    new RegExp(pattern, flags);
    return "";
  } catch (error) {
    return `Invalid regular expression: ${(error as Error).message}. Check the pattern and flags before running it.`;
  }
}

export function locateJsonError(text: string): { message: string; line: number; column: number } | null {
  type JsonIssue = { message: string; line: number; column: number };
  const position = (index: number) => {
    let line = 1;
    let column = 1;
    for (let i = 0; i < index && i < text.length; i += 1) {
      if (text[i] === "\n") { line += 1; column = 1; } else column += 1;
    }
    return { line, column };
  };
  const at = (index: number, message: string) => {
    const point = position(index);
    return { message: `${message} at line ${point.line}, column ${point.column}.`, line: point.line, column: point.column };
  };
  let index = 0;
  const skipWhitespace = () => {
    while (index < text.length && /\s/.test(text[index])) index += 1;
  };
  const parseString = (): JsonIssue | null => {
    index += 1;
    while (index < text.length) {
      const char = text[index];
      if (char === "\\") {
        const escaped = text[index + 1];
        if (!escaped || '"\\/bfnrtu'.includes(escaped)) {
          if (escaped === "u") {
            if (!/^[0-9a-fA-F]{4}$/.test(text.slice(index + 2, index + 6))) return at(index, "Invalid unicode escape in a string.");
            index += 6;
          } else index += 2;
          continue;
        }
        return at(index, "Invalid escape sequence in a string.");
      }
      if (char === '"') { index += 1; return null; }
      if (char === "\n" || char === "\r") return at(index, "Unclosed string; strings cannot contain literal line breaks.");
      index += 1;
    }
    return at(index, "Unclosed string.");
  };
  const parseNumber = (): JsonIssue | null => {
    const match = /^-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?/.exec(text.slice(index));
    if (!match) return at(index, "Invalid number.");
    index += match[0].length;
    return null;
  };
  const parseValue = (depth: number): JsonIssue | null => {
    if (depth > 128) return at(index, "JSON nesting exceeds 128 levels.");
    skipWhitespace();
    if (index >= text.length) return at(index, "Unexpected end of JSON input.");
    const char = text[index];
    if (char === "{") return parseObject(depth + 1);
    if (char === "[") return parseArray(depth + 1);
    if (char === '"') return parseString();
    if (char === "-" || (char >= "0" && char <= "9")) return parseNumber();
    for (const literal of ["true", "false", "null"] as const) {
      if (text.startsWith(literal, index)) { index += literal.length; return null; }
    }
    return at(index, `Unexpected character "${char}" where a JSON value was expected.`);
  };
  const parseObject = (depth: number): JsonIssue | null => {
    index += 1;
    skipWhitespace();
    if (text[index] === "}") { index += 1; return null; }
    while (true) {
      skipWhitespace();
      if (text[index] !== '"') return at(index, "Expected a double-quoted property name.");
      const keyError = parseString();
      if (keyError) return keyError;
      skipWhitespace();
      if (text[index] !== ":") return at(index, "Expected ':' after a property name.");
      index += 1;
      const valueError = parseValue(depth);
      if (valueError) return valueError;
      skipWhitespace();
      if (text[index] === ",") {
        index += 1;
        skipWhitespace();
        if (text[index] === "}" || text[index] === "]") return at(index, "Trailing comma is not valid JSON.");
        continue;
      }
      if (text[index] === "}") { index += 1; return null; }
      return at(index, "Expected ',' or '}'.");
    }
  };
  const parseArray = (depth: number): JsonIssue | null => {
    index += 1;
    skipWhitespace();
    if (text[index] === "]") { index += 1; return null; }
    while (true) {
      const valueError = parseValue(depth);
      if (valueError) return valueError;
      skipWhitespace();
      if (text[index] === ",") {
        index += 1;
        skipWhitespace();
        if (text[index] === "]" || text[index] === "}") return at(index, "Trailing comma is not valid JSON.");
        continue;
      }
      if (text[index] === "]") { index += 1; return null; }
      return at(index, "Expected ',' or ']'.");
    }
  };
  const rootError = parseValue(0);
  if (rootError) return rootError;
  skipWhitespace();
  if (index < text.length) return at(index, "Unexpected text after the JSON value.");
  return null;
}

export function describeJsonError(error: unknown, text: string): string {
  const located = locateJsonError(text);
  if (located) return located.message;
  const message = error instanceof Error ? error.message : String(error);
  const position = /position\s+(\d+)/i.exec(message)?.[1];
  if (!position) return message;
  const index = Number(position);
  const before = text.slice(0, index);
  const line = before.split("\n").length;
  const column = index - before.lastIndexOf("\n");
  return `${message} at line ${line}, column ${column}.`;
}

export function parseJsonSafely(text: string): { ok: true; value: unknown } | { ok: false; error: string } {
  if (!text.trim()) return { ok: false, error: "JSON input is required." };
  try {
    return { ok: true, value: JSON.parse(text) };
  } catch (error) {
    return { ok: false, error: describeJsonError(error, text) };
  }
}

export function useTouchedError<T>(validate: (value: T) => string, delay = 400) {
  const [touched, setTouched] = useState(false);
  const [error, setError] = useState("");
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);
  const check = (value: T, immediate = false) => {
    const message = validate(value);
    if (timer.current) clearTimeout(timer.current);
    if (!touched && !immediate) {
      setError("");
      return;
    }
    if (immediate) setError(message);
    else timer.current = setTimeout(() => setError(message), delay);
  };
  return { error, setTouched, check, clear: () => { setTouched(false); setError(""); } };
}

export async function copyTextSafe(text: string, success = "Copied to clipboard.", failure = "Clipboard access is unavailable. Copy the text manually."): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    toast(success);
    return true;
  } catch {
    toast(failure);
    return false;
  }
}

export function downloadTextSafe(filename: string, text: string, type = "text/plain;charset=utf-8"): boolean {
  try {
    const blob = new Blob([text], { type });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = filename;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    return true;
  } catch {
    return false;
  }
}

export function secondsToDuration(totalSeconds: number): string {
  if (!Number.isFinite(totalSeconds)) return "Invalid duration";
  const negative = totalSeconds < 0;
  const seconds = Math.abs(Math.round(totalSeconds));
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = seconds % 60;
  return `${negative ? "-" : ""}${h > 0 ? `${h}:` : ""}${String(m).padStart(h > 0 ? 2 : 1, "0")}:${String(s).padStart(2, "0")}`;
}

export function durationToSeconds(value: string): { seconds?: number; error?: string } {
  const trimmed = value.trim();
  if (!trimmed) return { error: "Duration is required." };
  const match = /^(\d+):([0-5]?\d)(?::([0-5]?\d))?$/.exec(trimmed);
  if (!match) return { error: "Use HH:MM or HH:MM:SS with minutes and seconds from 00 to 59." };
  const h = Number(match[1]);
  const m = Number(match[2]);
  const s = match[3] ? Number(match[3]) : 0;
  return { seconds: h * 3600 + m * 60 + s };
}