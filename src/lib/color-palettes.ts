export type Harmony = "Complementary" | "Analogous" | "Triadic" | "Monochromatic";

function hexChannel(value: number) { return value.toString(16).padStart(2, "0"); }

export function generatePalette(hex: string, harmony: Harmony) {
  if (!/^#[a-f\d]{6}$/i.test(hex)) throw new Error("Enter a six-digit HEX color.");
  const base = [1, 3, 5].map((offset) => parseInt(hex.slice(offset, offset + 2), 16));
  const [r, g, b] = base.map((channel) => channel / 255);
  const max = Math.max(r, g, b), min = Math.min(r, g, b), delta = max - min;
  const lightness = (max + min) / 2;
  const saturation = delta ? delta / (1 - Math.abs(2 * lightness - 1)) : 0;
  const wrap = (hue: number) => (hue % 360 + 360) % 360;
  const baseHue = delta ? wrap(60 * (max === r ? (g - b) / delta : max === g ? (b - r) / delta + 2 : (r - g) / delta + 4)) : 0;
  const offsets = { Complementary: [0, 180], Analogous: [-30, 0, 30], Triadic: [0, 120, 240], Monochromatic: [0, 0, 0, 0, 0] };
  return offsets[harmony].map((offset, index) => {
    const hue = wrap(baseHue + offset);
    const l = harmony === "Monochromatic" ? [lightness * 0.35, lightness * 0.7, lightness, lightness + (1 - lightness) * 0.35, lightness + (1 - lightness) * 0.7][index] : lightness;
    const channel = (n: number) => {
      const k = (n + hue / 30) % 12;
      return Math.round(255 * (l - saturation * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1))));
    };
    const rgb = [channel(0), channel(8), channel(4)];
    const round = (value: number) => Number(value.toFixed(2));
    return { hex: "#" + rgb.map(hexChannel).join("").toUpperCase(), rgb, hsl: [round(hue), round(saturation * 100), round(l * 100)] };
  });
}
