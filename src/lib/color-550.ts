import { contrastRatio, parseColor, rgbToCss, rgbToHex, rgbToHsl, type Rgb } from "./color-450";
import { numberIn } from "./mission-550-input";

export const DIRECTIONS = ["row", "row-reverse", "column", "column-reverse"];
export const JUSTIFY = ["flex-start", "center", "flex-end", "space-between", "space-around", "space-evenly"];
export const ALIGN = ["stretch", "flex-start", "center", "flex-end", "baseline"];
export const WRAP = ["wrap", "nowrap", "wrap-reverse"];

type Values = Record<string, string>;
function allowed(value: string, choices: string[]) {
  if (!choices.includes(value)) throw new Error("Choose a supported CSS option.");
  return value;
}
function px(raw: string, label: string) { return numberIn(raw, 0, 120, label) + "px"; }
export function flexStyles(values: Values) {
  return {
    display: "flex", flexDirection: allowed(values.direction, DIRECTIONS), justifyContent: allowed(values.justify, JUSTIFY),
    alignItems: allowed(values.align, ALIGN), flexWrap: allowed(values.wrap, WRAP), gap: px(values.gap, "Gap"),
  };
}
function sizeToken(raw: string, fraction: boolean) {
  const token = raw.trim().toLowerCase();
  if (["auto", "min-content", "max-content", "0"].includes(token)) return token;
  const match = /^(\d{1,4}(?:\.\d{1,3})?)(px|%|em|rem|fr|vw|vh)$/.exec(token);
  if (!match || (!fraction && match[2] === "fr")) throw new Error("Use auto, min-content, max-content, 0 or a supported dimension.");
  const value = Number(match[1]), unit = match[2];
  if (value > (unit === "px" ? 2000 : 100) || (unit === "fr" && value === 0)) throw new Error("Track size exceeds its supported range.");
  return value + unit;
}
export function gridTracks(source: string) {
  const input = source.trim();
  if (!input || input.length > 300) throw new Error("Enter 1–12 supported tracks.");
  const token = /(minmax\([^()]*\)|[^\s(),]+)(?:\s+|$)/gi;
  const matches = [...input.matchAll(token)];
  const tracks = matches.map((match) => match[1]);
  if (tracks.length > 12 || matches.map((match) => match[0]).join("") !== input) throw new Error("Enter a space-separated track list.");
  return tracks.map((raw) => {
    if (!/^minmax\(/i.test(raw)) return sizeToken(raw, true);
    const sides = raw.slice(7, -1).split(",");
    if (sides.length !== 2) throw new Error("minmax() requires a minimum and maximum track size.");
    return "minmax(" + sizeToken(sides[0], false) + ", " + sizeToken(sides[1], true) + ")";
  });
}
export function gridStyles(values: Values) {
  const columns = gridTracks(values.columns);
  const rows = gridTracks(values.rows);
  const spanColumns = numberIn(values.spanCols, 1, columns.length, "Item column span", true);
  const spanRows = numberIn(values.spanRows, 1, rows.length, "Item row span", true);
  return { container: {
      display: "grid", gridTemplateColumns: columns.join(" "), gridTemplateRows: rows.join(" "),
      columnGap: px(values.columnGap, "Column gap"), rowGap: px(values.rowGap, "Row gap"),
    },
    item: { gridColumn: "span " + spanColumns, gridRow: "span " + spanRows },
  };
}
export function filterStyle(values: Values) {
  const options = [
    ["brightness", 200, "%"], ["contrast", 200, "%"], ["saturate", 300, "%"], ["grayscale", 100, "%"],
    ["sepia", 100, "%"], ["hue-rotate", 360, "deg"], ["blur", 24, "px"],
  ] as const;
  return options.map(([name, max, unit]) => name + "(" + numberIn(values[name], 0, max, name) + unit + ")").join(" ");
}
export function styleRule(selector: string, declarations: Record<string, string>) {
  return selector + " {\n" + Object.entries(declarations).map(([key, value]) =>
    "  " + key.replace(/[A-Z]/g, (letter) => "-" + letter.toLowerCase()) + ": " + value + ";").join("\n") + "\n}";
}

function colorValues(value: Rgb) {
  const hsl = rgbToHsl(value);
  return { hex: rgbToHex(value), rgb: rgbToCss(value), hsl: "hsl(" + hsl.h.toFixed(1) + " " + hsl.s.toFixed(1) + "% " + hsl.l.toFixed(1) + "%)" };
}

export function accessiblePairs(hex: string, baseRole: string, minimum: number) {
  if (!/^#[\da-f]{6}$/i.test(hex) || ![3, 4.5, 7].includes(minimum) || !["Foreground", "Background"].includes(baseRole)) {
    throw new Error("Choose an opaque base color, its role and a supported contrast ratio.");
  }
  const base = parseColor(hex).rgb;
  function toward(gray: number, fraction: number) {
    return {
      r: Math.round(base.r + (gray - base.r) * fraction), g: Math.round(base.g + (gray - base.g) * fraction),
      b: Math.round(base.b + (gray - base.b) * fraction), a: 1,
    };
  }
  return [0, 255].flatMap((gray) => {
    if (contrastRatio(base, toward(gray, 1)) < minimum) return [];
    let low = 0, high = 1;
    for (let step = 0; step < 26; step++) {
      const fraction = (low + high) / 2;
      if (contrastRatio(base, toward(gray, fraction)) >= minimum) high = fraction;
      else low = fraction;
    }
    const other = toward(gray, high);
    const [foreground, background] = baseRole === "Foreground" ? [base, other] : [other, base];
    return { foreground: colorValues(foreground), background: colorValues(background), ratio: contrastRatio(foreground, background) };
  });
}
