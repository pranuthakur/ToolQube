/** Color utilities for Mission 450: parsing HEX/RGB/HSL/HSV, WCAG contrast
 *  ratios and CSS snippet generators. Pure functions, fully local. */

export interface Rgb { r: number; g: number; b: number; a: number }
export interface Hsl { h: number; s: number; l: number; a: number }
export interface Hsv { h: number; s: number; v: number; a: number }

export function parseColor(input: string): { rgb: Rgb; format: string } {
  const value = input.trim();
  let match: RegExpExecArray | null;
  if ((match = /^#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i.exec(value))) {
    let hex = match[1];
    if (hex.length === 3 || hex.length === 4) hex = [...hex].map((c) => c + c).join("");
    const num = parseInt(hex, 16);
    const hasAlpha = hex.length === 8;
    return {
      format: hasAlpha ? "HEX (with alpha)" : "HEX",
      rgb: {
        r: (num >> (hasAlpha ? 24 : 16)) & 255,
        g: (num >> (hasAlpha ? 16 : 8)) & 255,
        b: (num >> (hasAlpha ? 8 : 0)) & 255,
        a: hasAlpha ? ((num & 255) / 255) : 1,
      },
    };
  }
  if ((match = /^rgba?\(\s*([\d.]+%?)\s*,\s*([\d.]+%?)\s*,\s*([\d.]+%?)\s*(?:,\s*([\d.]+%?)\s*)?\)$/i.exec(value))) {
    const channel = (raw: string) => {
      const n = parseFloat(raw);
      return raw.endsWith("%") ? Math.round(n * 2.55) : Math.round(n);
    };
    const alphaRaw = match[4];
    const alpha = alphaRaw === undefined ? 1 : alphaRaw.endsWith("%") ? parseFloat(alphaRaw) / 100 : parseFloat(alphaRaw);
    if ([match[1], match[2], match[3]].some((c) => channel(c) < 0 || channel(c) > 255) || alpha < 0 || alpha > 1) {
      throw new Error("RGB channels must be 0–255 and alpha 0–1.");
    }
    return { format: match[0].startsWith("rgba") || alphaRaw !== undefined ? "RGBA" : "RGB", rgb: { r: channel(match[1]), g: channel(match[2]), b: channel(match[3]), a: alpha } };
  }
  if ((match = /^hsla?\(\s*(-?[\d.]+)(deg|rad|turn)?\s*,\s*([\d.]+)%\s*,\s*([\d.]+)%\s*(?:,\s*([\d.]+%?)\s*)?\)$/i.exec(value))) {
    let h = parseFloat(match[1]);
    const unit = match[2];
    if (unit === "rad") h = h * 180 / Math.PI;
    if (unit === "turn") h *= 360;
    const s = parseFloat(match[3]) / 100, l = parseFloat(match[4]) / 100;
    const alphaRaw = match[5];
    const a = alphaRaw === undefined ? 1 : alphaRaw.endsWith("%") ? parseFloat(alphaRaw) / 100 : parseFloat(alphaRaw);
    if (s < 0 || s > 1 || l < 0 || l > 1 || a < 0 || a > 1) throw new Error("HSL saturation/lightness must be 0–100% and alpha 0–1.");
    return { format: "HSL", rgb: { ...hslToRgb({ h: ((h % 360) + 360) % 360, s: s * 100, l: l * 100, a }), a } };
  }
  if ((match = /^hsva?\(\s*(-?[\d.]+)(deg|rad|turn)?\s*,\s*([\d.]+)%\s*,\s*([\d.]+)%\s*(?:,\s*([\d.]+%?)\s*)?\)$/i.exec(value))) {
    let h = parseFloat(match[1]);
    const unit = match[2];
    if (unit === "rad") h = h * 180 / Math.PI;
    if (unit === "turn") h *= 360;
    const s = parseFloat(match[3]) / 100, v = parseFloat(match[4]) / 100;
    const alphaRaw = match[5];
    const a = alphaRaw === undefined ? 1 : alphaRaw.endsWith("%") ? parseFloat(alphaRaw) / 100 : parseFloat(alphaRaw);
    if (s < 0 || s > 1 || v < 0 || v > 1 || a < 0 || a > 1) throw new Error("HSV saturation/value must be 0–100% and alpha 0–1.");
    return { format: "HSV", rgb: { ...hsvToRgb({ h: ((h % 360) + 360) % 360, s: s * 100, v: v * 100, a }), a } };
  }
  throw new Error("Enter a color as HEX (#rgb, #rrggbb, #rrggbbaa), rgb()/rgba() or hsl()/hsla()/hsv().");
}

export function rgbToHex({ r, g, b, a }: Rgb): string {
  const hex = [r, g, b].map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, "0")).join("");
  return "#" + (a < 1 ? hex + Math.round(a * 255).toString(16).padStart(2, "0") : hex);
}

export function rgbToCss({ r, g, b, a }: Rgb): string {
  return a < 1 ? `rgba(${r}, ${g}, ${b}, ${Number(a.toFixed(3))})` : `rgb(${r}, ${g}, ${b})`;
}

export function rgbToHsl({ r, g, b, a }: Rgb): Hsl {
  const rn = r / 255, gn = g / 255, bn = b / 255;
  const max = Math.max(rn, gn, bn), min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  const d = max - min;
  const s = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1));
  let h = 0;
  if (d !== 0) {
    if (max === rn) h = 60 * (((gn - bn) / d) % 6);
    else if (max === gn) h = 60 * ((bn - rn) / d + 2);
    else h = 60 * ((rn - gn) / d + 4);
  }
  return { h: (h + 360) % 360, s: s * 100, l: l * 100, a };
}

export function hslToRgb({ h, s, l, a }: Hsl): Rgb {
  const sn = s / 100, ln = l / 100;
  const c = (1 - Math.abs(2 * ln - 1)) * sn;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = ln - c / 2;
  const [r1, g1, b1] = h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x];
  return { r: Math.round((r1 + m) * 255), g: Math.round((g1 + m) * 255), b: Math.round((b1 + m) * 255), a };
}

export function rgbToHsv({ r, g, b, a }: Rgb): Hsv {
  const rn = r / 255, gn = g / 255, bn = b / 255;
  const max = Math.max(rn, gn, bn), min = Math.min(rn, gn, bn);
  const d = max - min;
  const v = max;
  const s = max === 0 ? 0 : d / max;
  let h = 0;
  if (d !== 0) {
    if (max === rn) h = 60 * (((gn - bn) / d) % 6);
    else if (max === gn) h = 60 * ((bn - rn) / d + 2);
    else h = 60 * ((rn - gn) / d + 4);
  }
  return { h: (h + 360) % 360, s: s * 100, v: v * 100, a };
}

export function hsvToRgb({ h, s, v, a }: Hsv): Rgb {
  const sn = s / 100, vn = v / 100;
  const c = vn * sn;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = vn - c;
  const [r1, g1, b1] = h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x];
  return { r: Math.round((r1 + m) * 255), g: Math.round((g1 + m) * 255), b: Math.round((b1 + m) * 255), a };
}

function channelLuminance(channel: number): number {
  const c = channel / 255;
  return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}

export function relativeLuminance({ r, g, b }: Rgb): number {
  return 0.2126 * channelLuminance(r) + 0.7152 * channelLuminance(g) + 0.0722 * channelLuminance(b);
}

export function contrastRatio(fg: Rgb, bg: Rgb): number {
  const l1 = relativeLuminance(fg), l2 = relativeLuminance(bg);
  const lighter = Math.max(l1, l2), darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

export function wcagAssessment(ratio: number) {
  return {
    ratio: Number(ratio.toFixed(2)),
    aaNormal: ratio >= 4.5, aaLarge: ratio >= 3,
    aaaNormal: ratio >= 7, aaaLarge: ratio >= 4.5,
  };
}

export interface GradientStop { color: string; position: number }

export function gradientCss(kind: "linear" | "radial", angle: number, stops: GradientStop[]): string {
  if (stops.length < 2 || stops.length > 8) throw new Error("Provide 2–8 color stops.");
  const sorted = [...stops].sort((a, b) => a.position - b.position);
  if (sorted.some((s) => s.position < 0 || s.position > 100)) throw new Error("Stop positions must be 0–100%.");
  const list = sorted.map((s) => `${s.color} ${s.position}%`).join(", ");
  return kind === "linear"
    ? `background: linear-gradient(${Math.round(angle)}deg, ${list});`
    : `background: radial-gradient(circle, ${list});`;
}

export interface ShadowLayer {
  x: number; y: number; blur: number; spread: number;
  color: string; inset: boolean;
}

export function boxShadowCss(layers: ShadowLayer[]): string {
  if (!layers.length || layers.length > 8) throw new Error("Provide 1–8 shadow layers.");
  const parts = layers.map((l) => {
    if (![l.x, l.y, l.blur, l.spread].every(Number.isFinite)) throw new Error("Shadow offsets must be numbers.");
    if (l.blur < 0 || l.spread < -100 || Math.abs(l.x) > 200 || Math.abs(l.y) > 200) throw new Error("Shadow values are out of range.");
    return `${l.inset ? "inset " : ""}${l.x}px ${l.y}px ${l.blur}px ${l.spread}px ${l.color}`;
  });
  return "box-shadow: " + parts.join(", ") + ";";
}

export interface RadiusCorner { horizontal: number; vertical: number }

export function borderRadiusCss(corners: RadiusCorner[]): string {
  if (corners.length !== 4) throw new Error("Provide four corner values.");
  for (const c of corners) {
    if (!Number.isFinite(c.horizontal) || !Number.isFinite(c.vertical) || c.horizontal < 0 || c.vertical < 0 || c.horizontal > 200 || c.vertical > 200) {
      throw new Error("Corner radii must be 0–200 px.");
    }
  }
  const uniform = corners.every((c) => c.horizontal === corners[0].horizontal && c.vertical === corners[0].vertical);
  if (uniform) {
    const { horizontal, vertical } = corners[0];
    return horizontal === vertical
      ? `border-radius: ${horizontal}px;`
      : `border-radius: ${horizontal}px / ${vertical}px;`;
  }
  const tl = corners[0], tr = corners[1], br = corners[2], bl = corners[3];
  const corner = (c: RadiusCorner) => c.horizontal === c.vertical ? `${c.horizontal}px` : `${c.horizontal}px ${c.vertical}px`;
  return `border-radius: ${corner(tl)} ${corner(tr)} ${corner(br)} ${corner(bl)};`;
}

export interface GlassOptions {
  background: string;      // rgba() color
  blur: number;            // px
  borderColor: string;
  borderWidth: number;     // px
  shadow: string;          // css color or "none"
  saturation?: number;     // %
}

export function glassmorphismCss(options: GlassOptions): { css: string; notes: string[] } {
  const notes: string[] = [];
  if (!/^rgba?\(/.test(options.background)) notes.push("Background should use rgba() so the blur is visible.");
  if (options.blur < 0 || options.blur > 100) throw new Error("Blur must be 0–100 px.");
  if (options.borderWidth < 0 || options.borderWidth > 20) throw new Error("Border width must be 0–20 px.");
  const lines = [
    `background: ${options.background};`,
    `backdrop-filter: blur(${options.blur}px) saturate(${options.saturation ?? 180}%);`,
    `-webkit-backdrop-filter: blur(${options.blur}px) saturate(${options.saturation ?? 180}%);`,
    `border: ${options.borderWidth}px solid ${options.borderColor};`,
    options.shadow !== "none" ? `box-shadow: 0 8px 32px ${options.shadow};` : "",
  ].filter(Boolean);
  if (options.blur > 0) notes.push("backdrop-filter requires a translucent background to be visible.");
  notes.push("Backdrop filters are unsupported in older browsers; the translucent background still applies.");
  return { css: lines.join("\n"), notes };
}
